import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createFetchAdapter, isTlsTrustError } from '../lib/fetch-transport.js';
import { nodeHttpFetch } from '../lib/node-http-fetch.js';

function codedError(code) {
  return Object.assign(new Error(`network failure: ${code}`), { code });
}

test('TLS trust detection recognizes Chromium and Node chain failures but not generic errors', () => {
  assert.equal(isTlsTrustError(codedError('SELF_SIGNED_CERT_IN_CHAIN')), true);
  assert.equal(isTlsTrustError(new Error('net::ERR_CERT_AUTHORITY_INVALID')), true);
  assert.equal(isTlsTrustError({ cause: { code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' } }), true);
  assert.equal(isTlsTrustError({ errors: [{ code: 'CERT_UNTRUSTED' }] }), true);
  assert.equal(isTlsTrustError(codedError('ECONNRESET')), false);
  assert.equal(isTlsTrustError(new Error('This operation was aborted')), false);
  assert.equal(isTlsTrustError(undefined), false);
});

test('fetch adapter falls back to Node only for a TLS chain rejection and reports it once', async () => {
  const calls = [];
  const warnings = [];
  let prepared = 0;
  let fallback = true;
  const adapter = createFetchAdapter({
    netFetch: async (input, init) => {
      calls.push({ via: 'net', input, method: init.method });
      if (fallback) throw codedError('SELF_SIGNED_CERT_IN_CHAIN');
      return { via: 'net-ok' };
    },
    nodeFetch: async (input, init) => {
      calls.push({ via: 'node', input, method: init.method });
      return { via: 'node-ok' };
    },
    logger: { warn: message => warnings.push(message) },
    prepareNodeFallback: () => { prepared += 1; return true; },
  });

  assert.deepEqual(await adapter('https://api.gitcode.com/test', { method: 'POST' }), { via: 'node-ok' });
  assert.deepEqual(await adapter('https://api.gitcode.com/again', { method: 'GET' }), { via: 'node-ok' });
  assert.deepEqual(calls.map(call => call.via), ['net', 'node', 'net', 'node']);
  assert.equal(prepared, 1);
  assert.equal(warnings.length, 1);

  fallback = false;
  assert.deepEqual(await adapter('https://api.gitcode.com/ok', { method: 'GET' }), { via: 'net-ok' });
});

test('fetch adapter does not duplicate non-TLS failures or hide an unavailable Node fallback', async () => {
  let nodeCalls = 0;
  const generic = createFetchAdapter({
    netFetch: async () => { throw codedError('ECONNRESET'); },
    nodeFetch: async () => { nodeCalls += 1; return { ok: true }; },
    prepareNodeFallback: () => true,
  });
  await assert.rejects(() => generic('https://api.gitcode.com/'), error => error.code === 'ECONNRESET');
  assert.equal(nodeCalls, 0);

  const unavailable = createFetchAdapter({
    netFetch: async () => { throw codedError('SELF_SIGNED_CERT_IN_CHAIN'); },
    nodeFetch: async () => { nodeCalls += 1; return { ok: true }; },
    prepareNodeFallback: () => false,
  });
  await assert.rejects(() => unavailable('https://api.gitcode.com/'), error => error.code === 'SELF_SIGNED_CERT_IN_CHAIN');
  assert.equal(nodeCalls, 0);

  const nodeOnly = createFetchAdapter({
    nodeFetch: async () => ({ via: 'node-only' }),
  });
  assert.deepEqual(await nodeOnly('https://api.gitcode.com/'), { via: 'node-only' });
});

test('Node HTTP fallback preserves status, headers, and POST body for the GitCode client', async () => {
  let received;
  const server = http.createServer((request, response) => {
    const chunks = [];
    request.on('data', chunk => chunks.push(chunk));
    request.on('end', () => {
      received = { method: request.method, headers: request.headers, body: Buffer.concat(chunks).toString('utf8') };
      response.writeHead(201, { 'content-type': 'application/json', 'retry-after': '2' });
      response.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address();
    const response = await nodeHttpFetch(`http://127.0.0.1:${port}/api`, {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' },
      body: '{"body":"hello"}',
    });
    assert.equal(response.status, 201);
    assert.equal(response.ok, true);
    assert.equal(response.headers.get('retry-after'), '2');
    assert.equal(response.headers.get('missing'), null);
    assert.deepEqual(JSON.parse(await response.text()), { ok: true });
    assert.equal(received.method, 'POST');
    assert.equal(received.headers.authorization, 'Bearer test-token');
    assert.equal(received.headers['content-length'], '16');
    assert.equal(received.body, '{"body":"hello"}');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
