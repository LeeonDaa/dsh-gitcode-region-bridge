import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
let definition;
const fakeWindow = { __ModuleLoader__: { load(value) { definition = value; } } };
new Function('window', source)(fakeWindow);
const clientModule = definition.factory(name => {
  if (name === 'react') return {};
  throw new Error(`unexpected client require: ${name}`);
});
const api = clientModule.__test;

const validSaved = {
  identity: { id: 'office-dsh', name: 'Office DSH', region: 'internal' },
  regions: [
    { name: 'internal', room: 'team/mail#1' },
    { name: 'external', room: 'https://gitcode.com/team/mail/issues/2' },
  ],
  tokenEnv: 'GITCODE_TOKEN',
  apiBaseUrl: 'https://api.gitcode.com/api/v5',
  timeoutMs: 20_000,
  maxRetries: 2,
  retryBaseMs: 500,
  initialComments: 50,
  rosterScanComments: 50,
  overlapSeconds: 3,
};

test('client module registers the expected lazy factory and row configuration key', () => {
  assert.equal(definition.id, '@local/dsh-gitcode-region-bridge');
  assert.deepEqual(clientModule.inject, ['slots', 'locale', 'configForms']);
  assert.equal(typeof clientModule.apply, 'function');
  assert.match(source, /ctx\.slots\.inject\('plugins\.row\.config'/);
  assert.match(source, /key: ROW_KEY/);
  assert.match(source, /const ROW_KEY = `\$\{PACKAGE_ID\}#\$\{ROW_ID\}`/);
  assert.match(source, /const ENTRY_ID = 'gitcode-region-bridge'/);
});

test('configuration draft helpers round-trip saved values and build complete settings ops', () => {
  const draft = api.fromSaved(validSaved);
  assert.equal(draft.agentId, 'office-dsh');
  assert.equal(draft.regions[1].room, 'https://gitcode.com/team/mail/issues/2');
  assert.equal(draft.timeoutMs, '20000');
  assert.deepEqual(api.validateDraft(draft), {});

  const empty = api.fromSaved({});
  assert.equal(empty.agentId, '');
  assert.equal(empty.tokenEnv, 'GITCODE_TOKEN');
  assert.deepEqual(empty.regions, []);

  const normalized = api.normalizeDraft({
    ...draft,
    agentId: '  office-dsh  ',
    agentName: '   ',
    homeRegion: ' ',
    regions: draft.regions.map(region => ({ name: ` ${region.name} `, room: ` ${region.room} ` })),
    apiBaseUrl: 'https://api.gitcode.com/api/v5///',
    timeoutMs: ' 1000 ',
  });
  assert.equal(normalized.agentId, 'office-dsh');
  assert.equal(normalized.agentName, 'office-dsh');
  assert.equal(normalized.homeRegion, 'internal');
  assert.equal(normalized.apiBaseUrl, 'https://api.gitcode.com/api/v5');
  assert.equal(normalized.timeoutMs, '1000');
  assert.deepEqual(normalized.regions.map(region => region.name), ['internal', 'external']);

  const ops = api.buildOps(draft);
  assert.equal(ops.length, 11);
  assert.deepEqual(ops.find(op => op.path[0] === 'identity'), {
    op: 'set', path: ['identity'], value: { id: 'office-dsh', name: 'Office DSH', region: 'internal' },
  });
  assert.deepEqual(ops.find(op => op.path[0] === 'regions').value[0], {
    name: 'internal', room: 'team/mail#1', blockedMessageTypes: [],
  });
  assert.equal(typeof ops.find(op => op.path[0] === 'timeoutMs').value, 'number');
  assert.equal(ops.find(op => op.path[0] === 'maxRetries').value, 2);
});

test('client message-type policy helpers round-trip global and per-region blocked types', () => {
  assert.deepEqual(api.MESSAGE_TYPES, ['text', 'file', 'image']);
  assert.deepEqual(api.fromSaved({}).blockedMessageTypes, []);
  assert.deepEqual(api.fromSaved({}).regions, []);
  assert.deepEqual(api.fromSaved({ regions: [{ name: 'x', room: 'a/b#1' }] }).regions[0].blockedMessageTypes, []);

  const draft = api.fromSaved({
    ...validSaved,
    blockedMessageTypes: ['image'],
    regions: [
      { name: 'internal', room: 'team/mail#1', blockedMessageTypes: ['image', 'file', 'bogus'] },
      { name: 'external', room: 'team/mail#2', blockedMessageTypes: ['file'] },
    ],
  });
  assert.deepEqual(draft.blockedMessageTypes, ['image']);
  assert.deepEqual(draft.regions[0].blockedMessageTypes, ['file', 'image'], 'saved order and unknown entries are normalized');
  assert.deepEqual(draft.regions[1].blockedMessageTypes, ['file']);
  assert.deepEqual(api.validateDraft(draft), {});

  assert.deepEqual(api.toggleBlockedType(['image'], 'file'), ['file', 'image']);
  assert.deepEqual(api.toggleBlockedType(['image', 'file'], 'image'), ['file']);
  assert.deepEqual(api.toggleBlockedType([], 'video'), []);

  const ops = api.buildOps({
    ...draft,
    blockedMessageTypes: ['image', 'file'],
    regions: draft.regions.map(region => ({
      ...region, name: ` ${region.name} `, room: ` ${region.room} `,
    })),
  });
  assert.equal(ops.length, 11);
  assert.deepEqual(ops.find(op => op.path[0] === 'blockedMessageTypes'), {
    op: 'set', path: ['blockedMessageTypes'], value: ['file', 'image'],
  });
  assert.deepEqual(ops.find(op => op.path[0] === 'regions').value, [
    { name: 'internal', room: 'team/mail#1', blockedMessageTypes: ['file', 'image'] },
    { name: 'external', room: 'team/mail#2', blockedMessageTypes: ['file'] },
  ]);

  assert.equal(api.validateDraft({ ...draft, blockedMessageTypes: ['video'] }).blockedMessageTypes.key, 'invalidBlockedTypes');
  assert.equal(api.validateDraft({ ...draft, blockedMessageTypes: ['file', 'file'] }).blockedMessageTypes.key, 'invalidBlockedTypes');
  assert.equal(api.validateDraft({ ...draft, blockedMessageTypes: 'file' }).blockedMessageTypes.key, 'invalidBlockedTypes');
  assert.equal(
    api.validateDraft({ ...draft, regions: [{ name: 'internal', room: 'team/mail#1', blockedMessageTypes: ['video'] }] })['regions.0.blockedMessageTypes'].key,
    'invalidBlockedTypes',
  );
});

test('client validation mirrors the host constraints with localized field errors', () => {
  const base = api.fromSaved(validSaved);
  const errorKey = (patch, field = 'agentId') => api.validateDraft({ ...base, ...patch })[field]?.key;

  assert.equal(errorKey({ agentId: 'bad id' }), 'invalidId');
  assert.equal(errorKey({ agentId: '-leading' }), 'invalidId');
  assert.equal(errorKey({ agentName: 'x'.repeat(81) }, 'agentName'), 'invalidName');
  assert.equal(errorKey({ homeRegion: 'missing' }, 'homeRegion'), 'invalidHome');
  assert.equal(errorKey({ tokenEnv: '1BAD' }, 'tokenEnv'), 'invalidTokenEnv');
  assert.equal(errorKey({ apiBaseUrl: 'http://example.com/api/v5' }, 'apiBaseUrl'), 'invalidUrl');
  assert.equal(errorKey({ apiBaseUrl: 'https://user:pass@example.com/api/v5' }, 'apiBaseUrl'), 'invalidUrl');
  assert.equal(errorKey({ apiBaseUrl: 'https://example.com/api/v5?x=1' }, 'apiBaseUrl'), 'invalidUrl');
  assert.equal(errorKey({ apiBaseUrl: 'http://127.0.0.1:47831/api/v5' }, 'apiBaseUrl'), undefined);
  assert.equal(errorKey({ timeoutMs: '999' }, 'timeoutMs'), 'invalidNumber');
  assert.deepEqual(api.validateDraft({ ...base, timeoutMs: '999' }).timeoutMs.params, { min: 1000, max: 120000 });
  assert.equal(errorKey({ maxRetries: '6' }, 'maxRetries'), 'invalidNumber');
  assert.equal(errorKey({ retryBaseMs: '9' }, 'retryBaseMs'), 'invalidNumber');
  assert.equal(errorKey({ initialComments: '101' }, 'initialComments'), 'invalidNumber');
  assert.equal(errorKey({ rosterScanComments: '0' }, 'rosterScanComments'), 'invalidNumber');
  assert.equal(errorKey({ overlapSeconds: '61' }, 'overlapSeconds'), 'invalidNumber');

  const invalidRegion = { ...base, regions: [{ name: 'Bad Name', room: 'team/mail#1' }] };
  assert.equal(api.validateDraft(invalidRegion)['regions.0.name'].key, 'invalidRegionName');
  const duplicateNames = { ...base, regions: [{ name: 'a', room: 'team/mail#1' }, { name: 'a', room: 'team/mail#2' }] };
  assert.equal(api.validateDraft(duplicateNames)['regions.1.name'].key, 'invalidRegionNameDuplicate');
  assert.equal(api.validateDraft({ ...base, regions: [{ name: 'a', room: 'team/mail' }] })['regions.0.room'].key, 'invalidRoom');
  const duplicateRooms = {
    ...base,
    regions: [{ name: 'a', room: 'team/mail#1' }, { name: 'b', room: 'https://gitcode.com/team/mail/issues/1' }],
  };
  assert.equal(api.validateDraft(duplicateRooms)['regions.1.room'].key, 'invalidRoomDuplicate');

  const errors = api.validateDraft({ ...base, agentId: '', timeoutMs: 'x' });
  for (const error of Object.values(errors)) {
    assert.ok(Object.hasOwn(api.dictionaries.zh, error.key), `zh dictionary has ${error.key}`);
    assert.ok(Object.hasOwn(api.dictionaries.en, error.key), `en dictionary has ${error.key}`);
  }
});

test('client dictionaries cover both locales and every direct copy key used by the component', () => {
  const { zh, en } = api.dictionaries;
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort());
  const direct = new Set();
  for (const match of source.matchAll(/\bt\('([^']+)'\)/g)) direct.add(match[1]);
  for (const match of source.matchAll(/formatTemplate\(t,\s*'([^']+)'/g)) direct.add(match[1]);
  for (const key of direct) {
    assert.ok(Object.hasOwn(zh, key), `zh dictionary has direct key ${key}`);
    assert.ok(Object.hasOwn(en, key), `en dictionary has direct key ${key}`);
  }
});
