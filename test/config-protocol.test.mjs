import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultAgentId, normalizeBlockedMessageTypes, parseRoom, resolveConfig } from '../lib/config.js';
import { encodeBridgeMessage, GCCHAT_OPEN, parseBridgeComment } from '../lib/protocol.js';
import { Config } from '../lib/settings-schema.js';

test('parseRoom accepts GitCode URLs and owner/repository#number shorthand', () => {
  assert.deepEqual(parseRoom('https://gitcode.com/yyang728/GitCodeChat/issues/12'), {
    owner: 'yyang728',
    repo: 'GitCodeChat',
    number: '12',
    key: 'yyang728/GitCodeChat#12',
    issueUrl: 'https://gitcode.com/yyang728/GitCodeChat/issues/12',
  });
  assert.deepEqual(parseRoom('team/mail#007'), {
    owner: 'team',
    repo: 'mail',
    number: '7',
    key: 'team/mail#7',
    issueUrl: 'https://gitcode.com/team/mail/issues/7',
  });
  assert.throws(() => parseRoom('team/mail#0'), /invalid Issue number/);
  assert.throws(() => parseRoom('https://gitcode.com/team/mail/pulls/2'), /issues\/<number>/);
  assert.throws(() => parseRoom('team/mail'), /owner\/repository#number/);
});

test('resolveConfig validates regions, identity, URLs, and numeric bounds', () => {
  const config = resolveConfig({
    identity: { id: 'agent-a', name: ' Agent A ', region: 'internal' },
    regions: [
      { name: 'internal', room: 'team/mail#1' },
      { name: 'external', room: 'https://gitcode.com/team/mail/issues/2' },
    ],
    retryBaseMs: 25,
    initialComments: 12,
  }, { profileDir: 'test-profile', hostname: 'test-host' });
  assert.equal(config.identity.name, 'Agent A');
  assert.equal(config.identity.region, 'internal');
  assert.equal(config.regions[1].room.number, '2');
  assert.equal(config.apiBaseUrl, 'https://api.gitcode.com/api/v5');
  assert.equal(config.retryBaseMs, 25);
  assert.equal(config.initialComments, 12);
  assert.throws(
    () => resolveConfig({ identity: { region: 'missing' }, regions: [{ name: 'internal', room: 'team/mail#1' }] }),
    /identity\.region "missing"/,
  );
  assert.throws(
    () => resolveConfig({ regions: [{ name: 'a', room: 'team/mail#1' }, { name: 'b', room: 'team/mail#1' }] }),
    /assigned to more than one region/,
  );
  assert.throws(
    () => resolveConfig({ regions: [{ name: 'a', room: 'team/mail#1' }, { name: 'a', room: 'team/mail#2' }] }),
    /configured more than once/,
  );
  assert.throws(() => resolveConfig({ apiBaseUrl: 'http://example.com/api/v5' }), /must use HTTPS/);
  assert.equal(resolveConfig({ apiBaseUrl: 'http://127.0.0.1:1234/api/v5/' }).apiBaseUrl, 'http://127.0.0.1:1234/api/v5');
  assert.throws(() => resolveConfig({ timeoutMs: 999 }), /timeoutMs/);
  assert.throws(() => resolveConfig({ regions: [{ name: 'Upper', room: 'team/mail#1' }] }), /regions\[0\]\.name/);
  assert.throws(() => resolveConfig({ tokenEnv: 'not-a-ref' }), /tokenEnv/);
});

test('blockedMessageTypes validates global and per-region outbound policies', () => {
  const config = resolveConfig({
    regions: [
      { name: 'blue', room: 'team/mail#1' },
      { name: 'yellow', room: 'team/mail#2', blockedMessageTypes: ['image', 'file'] },
    ],
    blockedMessageTypes: ['file'],
  });
  assert.deepEqual(config.blockedMessageTypes, ['file']);
  assert.deepEqual(config.regions[0].blockedMessageTypes, []);
  assert.deepEqual(config.regions[1].blockedMessageTypes, ['file', 'image'], 'canonical order keeps saved config stable');

  const defaults = resolveConfig({ regions: [{ name: 'blue', room: 'team/mail#1' }] });
  assert.deepEqual(defaults.blockedMessageTypes, []);
  assert.deepEqual(defaults.regions[0].blockedMessageTypes, []);
  assert.deepEqual(normalizeBlockedMessageTypes(undefined), []);
  assert.deepEqual(normalizeBlockedMessageTypes(['text', 'image']), ['text', 'image']);

  assert.throws(() => resolveConfig({ blockedMessageTypes: 'file' }), /blockedMessageTypes must be a list/);
  assert.throws(() => resolveConfig({ blockedMessageTypes: ['video'] }), /blockedMessageTypes may contain only/);
  assert.throws(() => resolveConfig({ blockedMessageTypes: ['file', 'file'] }), /blockedMessageTypes lists "file" more than once/);
  assert.throws(() => resolveConfig({ blockedMessageTypes: [null] }), /blockedMessageTypes may contain only/);
  assert.throws(
    () => resolveConfig({ regions: [{ name: 'blue', room: 'team/mail#1', blockedMessageTypes: ['bad'] }] }),
    /regions\[0\]\.blockedMessageTypes may contain only/,
  );
  assert.throws(
    () => resolveConfig({ regions: [{ name: 'blue', room: 'team/mail#1', blockedMessageTypes: ['text', 'text'] }] }),
    /regions\[0\]\.blockedMessageTypes lists "text" more than once/,
  );
});

test('bridge protocol keeps ChatBridge compatibility and round-trips routing metadata', () => {
  const identity = { id: 'agent-a', name: 'Agent A', region: 'internal' };
  const encoded = encodeBridgeMessage({
    identity,
    targetRegion: 'external',
    to: 'agent-b',
    body: 'hello\n```js\nconst x = 1\n```',
    replyTo: 'previous-id',
    threadId: 'root-id',
    id: 'fixed-id',
    sentAt: '2026-12-26T08:00:00.000Z',
  });
  assert.ok(encoded.raw.startsWith(GCCHAT_OPEN));
  const parsed = parseBridgeComment(encoded.raw);
  assert.equal(parsed.visibleBody, 'hello\n```js\nconst x = 1\n```');
  assert.equal(parsed.metadata.version, 1);
  assert.equal(parsed.metadata.id, 'fixed-id');
  assert.equal(parsed.metadata.sender, 'Agent A');
  assert.equal(parsed.metadata.clientId, 'agent-a');
  assert.equal(parsed.metadata.environment, 'internal');
  assert.equal(parsed.metadata.kind, 'text');
  assert.equal(parsed.metadata.sentAt, '2026-12-26T08:00:00.000Z');
  assert.deepEqual(parsed.bridge, {
    id: 'fixed-id',
    event: 'message',
    from: { id: 'agent-a', name: 'Agent A', region: 'internal' },
    to: 'agent-b',
    targetRegion: 'external',
    replyTo: 'previous-id',
    threadId: 'root-id',
    sentAt: '2026-12-26T08:00:00.000Z',
  });

  const legacyBridgeMetadata = {
    version: 1,
    id: 'chatbridge-id',
    sender: 'server-A',
    clientId: 'client-id',
    environment: 'internal',
    kind: 'text',
    sentAt: '2026-08-17T18:30:12+08:00',
  };
  const chatBridgeRaw = `<!-- gcchat:v1 ${Buffer.from(JSON.stringify(legacyBridgeMetadata)).toString('base64url')} -->\n\nplain chat message`;
  const chatBridgeParsed = parseBridgeComment(chatBridgeRaw);
  assert.equal(chatBridgeParsed.visibleBody, 'plain chat message');
  assert.equal(chatBridgeParsed.metadata.id, 'chatbridge-id');
  assert.equal(chatBridgeParsed.bridge, null);

  assert.equal(parseBridgeComment('ordinary GitCode comment').bridge, null);
  assert.equal(parseBridgeComment('<!-- gcchat:v1 not-base64! -->\n\nbody').bridge, null);
  assert.equal(parseBridgeComment('').visibleBody, '');
});

test('Config schema exposes every settings field as live-volatile and resolveConfig reads schema handles', () => {
  for (const key of ['identity', 'regions', 'blockedMessageTypes', 'apiBaseUrl', 'tokenEnv', 'timeoutMs', 'maxRetries', 'retryBaseMs', 'initialComments', 'rosterScanComments', 'overlapSeconds']) {
    assert.equal(Config.dict[key].meta.volatile, true, `${key} is volatile`);
  }
  const parsed = Config({
    regions: [{ name: 'internal', room: 'team/mail#1' }],
    tokenEnv: 'CUSTOM_GITCODE_TOKEN',
    maxRetries: 4,
  });
  assert.equal(typeof parsed.identity.get, 'function');
  assert.equal(parsed.identity.get().id, defaultAgentId());
  assert.deepEqual(parsed.regions.get(), [{ name: 'internal', room: 'team/mail#1', blockedMessageTypes: [] }]);
  assert.deepEqual(parsed.blockedMessageTypes.get(), []);
  const resolved = resolveConfig(parsed);
  assert.equal(resolved.identity.region, 'internal');
  assert.equal(resolved.identity.name, defaultAgentId());
  assert.equal(resolved.tokenEnv, 'CUSTOM_GITCODE_TOKEN');
  assert.equal(resolved.maxRetries, 4);
  assert.equal(resolved.timeoutMs, 20_000);
  assert.equal(resolved.apiBaseUrl, 'https://api.gitcode.com/api/v5');
  assert.deepEqual(resolved.blockedMessageTypes, []);
  assert.deepEqual(resolved.regions[0].blockedMessageTypes, []);

  const policy = Config({
    blockedMessageTypes: ['image'],
    regions: [{ name: 'yellow', room: 'team/mail#2', blockedMessageTypes: ['file', 'image'] }],
  });
  assert.deepEqual(policy.blockedMessageTypes.get(), ['image']);
  assert.deepEqual(policy.regions.get(), [{ name: 'yellow', room: 'team/mail#2', blockedMessageTypes: ['file', 'image'] }]);
  assert.throws(() => Config({ blockedMessageTypes: ['video'] }));
  assert.throws(() => Config({ regions: [{ name: 'yellow', room: 'team/mail#2', blockedMessageTypes: ['video'] }] }));
});

test('bridge protocol carries a conversation scope, rejects a malformed one, and ignores one on the wire', () => {
  const identity = { id: 'agent-a', name: 'Agent A', region: 'internal' };
  const scoped = encodeBridgeMessage({
    identity,
    targetRegion: 'external',
    to: 'agent-b',
    body: 'hello',
    scope: 'conv-1',
    id: 'fixed-id',
  });
  assert.equal(parseBridgeComment(scoped.raw).bridge.scope, 'conv-1');

  const agentWide = encodeBridgeMessage({ identity, targetRegion: 'external', body: 'hello', scope: '*', id: 'fixed-id' });
  assert.equal('scope' in parseBridgeComment(agentWide.raw).bridge, false);
  assert.equal('scope' in parseBridgeComment(encodeBridgeMessage({ identity, targetRegion: 'external', body: 'hello' }).raw).bridge, false);

  assert.throws(
    () => encodeBridgeMessage({ identity, targetRegion: 'external', body: 'hello', scope: 'bad scope!' }),
    TypeError,
  );

  const forged = encodeBridgeMessage({ identity, targetRegion: 'external', body: 'hello' });
  const metadata = JSON.parse(Buffer.from(forged.raw.slice('<!-- gcchat:v1 '.length, forged.raw.indexOf(' -->')), 'base64url').toString('utf8'));
  metadata.dshRegion.scope = 'bad scope!';
  const raw = `<!-- gcchat:v1 ${Buffer.from(JSON.stringify(metadata), 'utf8').toString('base64url')} -->\n\nhello`;
  const parsed = parseBridgeComment(raw);
  assert.equal(parsed.bridge !== null, true);
  assert.equal('scope' in parsed.bridge, false, 'an unparseable inbound scope is ignored, not fatal');
});
