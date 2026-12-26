import tls from 'node:tls';

const TLS_TRUST_ERROR_RE = /(?:SELF_SIGNED_CERT_IN_CHAIN|DEPTH_ZERO_SELF_SIGNED_CERT|UNABLE_TO_GET_ISSUER_CERT_LOCALLY|UNABLE_TO_GET_ISSUER_CERT|UNABLE_TO_VERIFY_LEAF_SIGNATURE|CERT_UNTRUSTED|ERR_CERT_AUTHORITY_INVALID|ERR_TLS_CERT_ALTNAME_INVALID|ERR_CERT_COMMON_NAME_INVALID)/;

/**
 * Detect certificate-chain trust failures only. Generic network errors,
 * timeouts, and caller aborts must never trigger a second request attempt.
 */
export function isTlsTrustError(error) {
  const seen = new Set();
  const queue = [error];
  while (queue.length > 0) {
    const item = queue.shift();
    if (typeof item === 'string') {
      if (TLS_TRUST_ERROR_RE.test(item)) return true;
      continue;
    }
    if (typeof item !== 'object' || item === null || seen.has(item)) continue;
    seen.add(item);
    for (const key of ['code', 'name', 'message']) {
      if (typeof item[key] === 'string' && TLS_TRUST_ERROR_RE.test(item[key])) return true;
    }
    for (const key of ['cause', 'error', 'originalError']) {
      if (item[key] !== undefined) queue.push(item[key]);
    }
    if (Array.isArray(item.errors)) queue.push(...item.errors);
  }
  return false;
}

/**
 * Node's global fetch uses its bundled roots. Electron's Chromium stack uses
 * OS trust but can reject a chain an enterprise TLS proxy inserts. Make only
 * the Node fallback trust the system roots as well as the bundled roots.
 */
export function augmentNodeCAsWithSystem() {
  if (typeof tls.getCACertificates !== 'function' || typeof tls.setDefaultCACertificates !== 'function') return false;
  try {
    const bundled = tls.getCACertificates('default');
    const system = tls.getCACertificates('system');
    if (!Array.isArray(bundled) || !Array.isArray(system) || system.length === 0) return false;
    tls.setDefaultCACertificates([...new Set([...bundled, ...system])]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Build the network adapter. Electron net.fetch stays primary (OS proxy and
 * normal system trust). If Chromium rejects a certificate chain during the
 * TLS handshake, no HTTP request has been sent, so falling back to Node fetch
 * with the OS certificate store is safe for both reads and writes.
 */
export function createFetchAdapter({
  netFetch,
  nodeFetch = typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : undefined,
  logger,
  prepareNodeFallback = augmentNodeCAsWithSystem,
}) {
  let reportedFallback = false;
  let nodePrepared = false;
  const diagnostics = {
    primaryAttempts: 0,
    primaryTlsFailures: 0,
    fallbackAttempts: 0,
    fallbackSuccesses: 0,
    fallbackFailures: 0,
    nodeTrustStorePrepared: null,
    lastPrimaryTlsFailure: null,
    lastFallbackFailure: null,
  };
  if (typeof netFetch !== 'function' && typeof nodeFetch === 'function') {
    try {
      nodePrepared = prepareNodeFallback() === true;
    } catch {
      nodePrepared = false;
    }
    diagnostics.nodeTrustStorePrepared = nodePrepared;
  }
  const adapter = async (input, init) => {
    if (typeof netFetch === 'function') {
      diagnostics.primaryAttempts += 1;
      try {
        return await netFetch(input, init);
      } catch (error) {
        if (!isTlsTrustError(error) || typeof nodeFetch !== 'function') throw error;
        diagnostics.primaryTlsFailures += 1;
        diagnostics.lastPrimaryTlsFailure = safeErrorLabel(error);
        if (!nodePrepared) {
          nodePrepared = true;
          nodePrepared = prepareNodeFallback() === true;
        }
        diagnostics.nodeTrustStorePrepared = nodePrepared;
        if (!nodePrepared) throw error;
        if (!reportedFallback) {
          reportedFallback = true;
          logger?.warn?.('gitcode-region-bridge: Electron networking rejected the GitCode certificate chain; using Node fetch with the OS certificate store.');
        }
        diagnostics.fallbackAttempts += 1;
        try {
          const response = await nodeFetch(input, init);
          diagnostics.fallbackSuccesses += 1;
          return response;
        } catch (fallbackError) {
          diagnostics.fallbackFailures += 1;
          diagnostics.lastFallbackFailure = safeErrorLabel(fallbackError);
          throw fallbackError;
        }
      }
    }
    if (typeof nodeFetch !== 'function') {
      throw new Error('gitcode-region-bridge: this DSH runtime has no fetch implementation');
    }
    diagnostics.fallbackAttempts += 1;
    try {
      const response = await nodeFetch(input, init);
      diagnostics.fallbackSuccesses += 1;
      return response;
    } catch (fallbackError) {
      diagnostics.fallbackFailures += 1;
      diagnostics.lastFallbackFailure = safeErrorLabel(fallbackError);
      throw fallbackError;
    }
  };
  adapter.diagnostics = diagnostics;
  return adapter;
}

function safeErrorLabel(error) {
  if (typeof error?.code === 'string' && error.code !== '') return error.code;
  if (typeof error?.cause?.code === 'string' && error.cause.code !== '') return error.cause.code;
  const message = typeof error?.message === 'string' ? error.message : String(error);
  return message.replace(/\s+/g, ' ').slice(0, 160);
}
