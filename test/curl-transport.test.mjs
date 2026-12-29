import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import test from 'node:test';
import { createCurlFetch } from '../lib/curl-fetch.js';

function findCurl() {
  const candidates = [
    process.env.DSH_WEB_OUTBOUND_CURL,
    process.platform === 'win32'
      ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'curl.exe')
      : undefined,
    '/usr/bin/curl',
    '/usr/local/bin/curl',
  ].filter(Boolean);
  return candidates.find(candidate => existsSync(candidate));
}

test('curl transport forwards request headers and body and rebuilds the HTTP response', async t => {
  const curlPath = findCurl();
  if (!curlPath) {
    t.skip('curl binary unavailable');
    return;
  }
  const curlFetch = createCurlFetch({ curlPath, timeoutMs: 15_000 });
  if (!curlFetch) {
    t.skip('curl transport unavailable');
    return;
  }

  let received;
  const server = http.createServer((request, response) => {
    const chunks = [];
    request.on('data', chunk => chunks.push(chunk));
    request.on('end', () => {
      received = {
        method: request.method,
        headers: request.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      };
      response.writeHead(201, { 'content-type': 'application/json', 'retry-after': '2' });
      response.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address();
    const response = await curlFetch(`http://127.0.0.1:${port}/api`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-token',
        'Content-Type': 'application/json',
        'X-Custom': 'hello',
      },
      body: '{"body":"hello"}',
    });
    assert.equal(response.status, 201);
    assert.equal(response.ok, true);
    assert.equal(response.headers.get('retry-after'), '2');
    assert.deepEqual(JSON.parse(await response.text()), { ok: true });
    assert.equal(received.method, 'POST');
    assert.equal(received.headers.authorization, 'Bearer test-token');
    assert.equal(received.headers['content-type'], 'application/json');
    assert.equal(received.headers['x-custom'], 'hello');
    assert.equal(received.body, '{"body":"hello"}');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
