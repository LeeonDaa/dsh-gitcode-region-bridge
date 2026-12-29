/**
 * curl-based fetch transport for the GitCode region bridge.
 *
 * Local deployment patch: the packaged app's Electron net.fetch accepts the
 * corporate proxy CONNECT and then stalls, because that proxy authenticates with
 * the logon session (SSPI) and the Chromium network stack does not. This machine
 * has no direct egress, so every GitCode request ran into the caller's timeout.
 * This adapter runs the system curl through the ordered egress candidate chain in
 * lib/curl-egress.js (copied from dsh-web-outbound), which does authenticate.
 *
 * It implements the part of the fetch contract the bridge uses: method, request
 * headers, string or byte body, response status, response headers, and aborting
 * through the caller's AbortSignal.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withProxyFallback } from './curl-egress.js';
import { normalizeOptions } from './curl-options.js';

/** Budget for the whole egress chain. The caller's AbortSignal still cuts it short. */
const DEFAULT_TIMEOUT_MS = 60_000;

function headerPairs(headers) {
  if (headers === undefined || headers === null) return [];
  if (typeof headers.forEach === 'function' && typeof headers.get === 'function') {
    const pairs = [];
    headers.forEach((value, name) => pairs.push([name, String(value)]));
    return pairs;
  }
  if (Array.isArray(headers)) return headers.map(([name, value]) => [String(name), String(value)]);
  if (typeof headers === 'object') return Object.entries(headers).map(([name, value]) => [name, String(value)]);
  return [];
}

function bodyBuffer(body) {
  if (body === undefined || body === null) return null;
  if (typeof body === 'string') return Buffer.from(body, 'utf8');
  if (body instanceof Uint8Array) return Buffer.from(body);
  throw new TypeError('gitcode-region-bridge: the curl transport accepts only string and byte request bodies');
}

/** `-D` appends one block per response; the last block is the response the caller gets. */
function parseHeaderDump(text) {
  const blocks = String(text ?? '').split(/\r?\n\r?\n/).filter((block) => block.trim() !== '');
  const lines = (blocks.at(-1) ?? '').split(/\r?\n/).slice(1);
  const pairs = [];
  for (const line of lines) {
    const at = line.indexOf(':');
    if (at <= 0) continue;
    pairs.push([line.slice(0, at).trim(), line.slice(at + 1).trim()]);
  }
  return pairs;
}

/**
 * Build the transport, or null when this host has no usable curl binary so the
 * caller keeps the runtime fetch.
 * @param options - logger for the fallback warning, plus optional curlPath and timeoutMs overrides.
 * @returns a fetch-compatible function, or null.
 */
export function createCurlFetch({ logger, curlPath, timeoutMs } = {}) {
  const env = normalizeOptions({ curlPath, userAgent: 'gitcode-region-bridge/1.3.0 (curl)' });
  if (!env.curlPath || !existsSync(env.curlPath)) {
    logger?.warn?.(`gitcode-region-bridge: curl not found at ${env.curlPath ?? '(unset)'}; keeping the runtime fetch transport.`);
    return null;
  }
  const budget = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS;
  return async function curlFetch(input, init = {}) {
    const url = typeof input === 'string' ? input : String(input?.url ?? input);
    const method = String(init.method ?? 'GET').toUpperCase();
    const pairs = headerPairs(init.headers);
    const payload = bodyBuffer(init.body);
    const dir = mkdtempSync(join(tmpdir(), 'gitcode-bridge-'));
    const bodyFile = join(dir, 'body');
    const responseHeaderFile = join(dir, 'response-headers');
    const requestHeaderFile = join(dir, 'request-headers');
    const payloadFile = join(dir, 'payload');
    try {
      if (payload) writeFileSync(payloadFile, payload, { mode: 0o600 });
      if (pairs.length > 0) {
        // -H @file keeps the Authorization header out of the child process
        // command line (Windows exposes argv to other processes of this user).
        const lines = pairs.map(([name, value]) => {
          if (/[\r\n]/.test(name) || /[\r\n]/.test(value)) {
            throw new TypeError('gitcode-region-bridge: request headers must not contain line breaks');
          }
          return `${name}: ${value}`;
        });
        writeFileSync(requestHeaderFile, `${lines.join('\n')}\n`, { mode: 0o600 });
      }
      const result = await withProxyFallback(
        env,
        url,
        (proxyArgs) => [
          ...proxyArgs,
          '-D',
          responseHeaderFile,
          '-X',
          method,
          ...(pairs.length > 0 ? ['-H', `@${requestHeaderFile}`] : []),
          ...(payload ? ['--data-binary', `@${payloadFile}`] : []),
        ],
        { timeoutMs: budget, bodyFile, signal: init.signal },
      );
      const status = Number(result.httpCode) || 0;
      if (status === 0) {
        throw new Error(`gitcode-region-bridge: curl returned no HTTP status through ${result.via ?? 'the egress chain'}`);
      }
      let body = Buffer.alloc(0);
      try {
        body = readFileSync(bodyFile);
      } catch {
        // curl writes no body file when the response carries no body at all.
      }
      let headers;
      try {
        headers = new Headers(parseHeaderDump(readFileSync(responseHeaderFile, 'utf8')));
      } catch {
        // A missing or unreadable dump leaves the caller with status-only information.
        headers = new Headers();
      }
      const bodyless = method === 'HEAD' || status === 204 || status === 205 || status === 304;
      return new Response(bodyless ? null : body, { status, headers });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
}
