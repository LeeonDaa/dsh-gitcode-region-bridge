import http from 'node:http';
import https from 'node:https';

function headerEntries(headers) {
  if (headers === undefined || headers === null) return [];
  if (typeof headers.entries === 'function') return [...headers.entries()];
  return Object.entries(headers);
}

/**
 * Minimal Node HTTPS/HTTP fetch-shaped transport used only as the Electron
 * certificate-chain fallback. It uses Node's TLS stack with the CAs prepared
 * by `augmentNodeCAsWithSystem()`. GitCode API calls do not need redirects.
 */
export function nodeHttpFetch(input, init = {}) {
  const url = input instanceof URL ? input : new URL(String(input));
  const transport = url.protocol === 'https:' ? https : url.protocol === 'http:' ? http : undefined;
  if (transport === undefined) return Promise.reject(new TypeError(`Unsupported URL protocol: ${url.protocol}`));
  return new Promise((resolve, reject) => {
    const headers = Object.fromEntries(headerEntries(init.headers));
    const body = typeof init.body === 'string' || Buffer.isBuffer(init.body) ? init.body : undefined;
    if (body !== undefined) {
      const length = Buffer.byteLength(body);
      if (!Object.keys(headers).some(name => name.toLowerCase() === 'content-length')) headers['Content-Length'] = String(length);
    }
    const request = transport.request(url, {
      method: init.method ?? 'GET',
      headers,
      signal: init.signal,
    }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('error', reject);
      response.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({
          ok: (response.statusCode ?? 0) >= 200 && (response.statusCode ?? 0) < 300,
          status: response.statusCode ?? 0,
          headers: {
            get: name => {
              const value = response.headers[String(name).toLowerCase()];
              return value === undefined ? null : String(value);
            },
          },
          text: async () => text,
        });
      });
    });
    request.on('error', reject);
    if (body !== undefined) request.write(body);
    request.end();
  });
}
