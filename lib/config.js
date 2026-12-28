import { createHash } from 'node:crypto';
import os from 'node:os';
import { BridgeError } from './errors.js';

const REGION_NAME_RE = /^[a-z][a-z0-9_-]{0,31}$/;
const AGENT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const TOKEN_ENV_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const ISSUE_SHORTHAND_RE = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)#(\d+)$/;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** Message types understood by the outbound send policy. */
export const MESSAGE_TYPES = Object.freeze(['text', 'file', 'image']);

function fail(message) {
  throw new BridgeError('INVALID_CONFIG', `gitcode-region-bridge: ${message}`);
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertInteger(raw, field, fallback, min, max) {
  const value = raw[field] ?? fallback;
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    fail(`${field} must be an integer from ${min} to ${max}`);
  }
  return value;
}

/** Validate a region name; region names are local labels, not network addresses. */
export function assertRegionName(value, field = 'region') {
  if (typeof value !== 'string' || !REGION_NAME_RE.test(value)) {
    fail(`${field} must match ${REGION_NAME_RE} (lowercase letters, digits, "_" and "-"; max 32 characters)`);
  }
  return value;
}

/** Validate an agent id. It must be unique across every agent sharing the mailboxes. */
export function assertAgentId(value, field = 'identity.id') {
  if (typeof value !== 'string' || !AGENT_ID_RE.test(value)) {
    fail(`${field} must match ${AGENT_ID_RE} (letters, digits, ".", "_" and "-"; max 64 characters)`);
  }
  return value;
}

/** Normalize a `blockedMessageTypes` list; canonical order keeps saved config stable. */
export function normalizeBlockedMessageTypes(value, field = 'blockedMessageTypes') {
  if (value === undefined) return [];
  if (!Array.isArray(value)) fail(`${field} must be a list of message types: ${MESSAGE_TYPES.join(', ')}`);
  const blocked = new Set();
  for (const item of value) {
    if (typeof item !== 'string' || !MESSAGE_TYPES.includes(item)) {
      fail(`${field} may contain only: ${MESSAGE_TYPES.join(', ')}`);
    }
    if (blocked.has(item)) fail(`${field} lists "${item}" more than once`);
    blocked.add(item);
  }
  return MESSAGE_TYPES.filter(type => blocked.has(type));
}

function safePathPart(value) {
  return value !== '.' && value !== '..' && /^[A-Za-z0-9_.-]+$/.test(value);
}

/**
 * Parse a GitCode Issue room from either a web URL or `owner/repository#number`.
 * @returns {{owner:string,repo:string,number:string,key:string,issueUrl:string}}
 */
export function parseRoom(input, defaultUiBase = 'https://gitcode.com') {
  if (typeof input !== 'string' || input.trim() === '') {
    fail('each region.room must be a GitCode Issue URL or owner/repository#number');
  }
  const raw = input.trim();
  let owner;
  let repo;
  let number;
  let uiBase = defaultUiBase;
  if (/^https?:\/\//i.test(raw)) {
    let url;
    try {
      url = new URL(raw);
    } catch {
      fail(`region.room is not a valid URL: ${raw}`);
    }
    const parts = url.pathname.split('/').filter(Boolean).map(part => {
      try { return decodeURIComponent(part); } catch { return part; }
    });
    const issuesAt = parts.findIndex(part => part === 'issues');
    if (issuesAt < 2 || issuesAt + 1 >= parts.length) {
      fail(`region.room URL must contain /<owner>/<repository>/issues/<number>: ${raw}`);
    }
    owner = parts[issuesAt - 2];
    repo = parts[issuesAt - 1];
    number = parts[issuesAt + 1];
    uiBase = url.origin;
  } else {
    const match = ISSUE_SHORTHAND_RE.exec(raw);
    if (match === null) {
      fail(`region.room must be a GitCode Issue URL or owner/repository#number, got: ${raw}`);
    }
    [, owner, repo, number] = match;
  }
  if (!safePathPart(owner) || !safePathPart(repo)) {
    fail(`region.room has an invalid repository owner or name: ${raw}`);
  }
  if (!/^\d+$/.test(number) || Number(number) < 1 || !Number.isSafeInteger(Number(number))) {
    fail(`region.room has an invalid Issue number: ${raw}`);
  }
  number = String(Number(number));
  const encodedOwner = encodeURIComponent(owner);
  const encodedRepo = encodeURIComponent(repo);
  return {
    owner,
    repo,
    number,
    key: `${owner}/${repo}#${number}`,
    issueUrl: `${uiBase}/${encodedOwner}/${encodedRepo}/issues/${number}`,
  };
}

/** Stable default agent id for this DSH host + profile directory. */
export function defaultAgentId(extra = {}) {
  const hostname = String(extra.hostname ?? os.hostname()).toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24) || 'agent';
  const entropy = String(
    extra.profileDir
    ?? process.env.DSH_PROFILE_DIR
    ?? process.env.DSH_HOME
    ?? os.homedir(),
  );
  const digest = createHash('sha256').update(entropy).digest('hex').slice(0, 8);
  return `dsh-${hostname}-${digest}`;
}

function liveValue(value) {
  if (value !== null && typeof value === 'object' && typeof value.get === 'function') {
    return value.get();
  }
  return value;
}

/**
 * Read a possibly-volatile DSH Config snapshot into a plain object.
 * Schemastery `.volatile()` fields arrive as handles whose `.get()` follows
 * settings edits without restarting the plugin.
 */
export function snapshotConfig(input) {
  const outer = liveValue(input);
  if (!isRecord(outer)) return outer;
  return Object.fromEntries(Object.entries(outer).map(([key, value]) => [key, liveValue(value)]));
}

function parseApiBaseUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    fail(`apiBaseUrl is not a valid URL: ${value}`);
  }
  if (url.username !== '' || url.password !== '') {
    fail('apiBaseUrl must not embed credentials');
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname))) {
    fail('apiBaseUrl must use HTTPS (plain HTTP is allowed only for loopback test servers)');
  }
  if (url.search !== '' || url.hash !== '') {
    fail('apiBaseUrl must not have a query string or fragment');
  }
  return url.toString().replace(/\/+$/, '');
}

/**
 * Resolve the plugin row config into a fully validated shape.
 * @param {unknown} input Raw config from cordis.patch.yml.
 * @param {{hostname?:string, profileDir?:string}} [extra] Test seams for the default identity.
 */
export function resolveConfig(input, extra = {}) {
  const unwrapped = snapshotConfig(input);
  if (unwrapped !== undefined && !isRecord(unwrapped)) fail('config must be a mapping');
  const raw = unwrapped ?? {};

  if (raw.regions !== undefined && !Array.isArray(raw.regions)) fail('regions must be a list');
  const regions = [];
  const regionNames = new Set();
  const roomKeys = new Set();
  for (const [index, candidate] of (raw.regions ?? []).entries()) {
    if (!isRecord(candidate)) fail(`regions[${index}] must be a mapping with name and room`);
    const name = assertRegionName(candidate.name, `regions[${index}].name`);
    if (regionNames.has(name)) fail(`region "${name}" is configured more than once`);
    if (typeof candidate.room !== 'string') fail(`regions[${index}].room must be a string`);
    const room = parseRoom(candidate.room);
    if (roomKeys.has(room.key)) fail(`Issue room ${room.key} is assigned to more than one region`);
    regionNames.add(name);
    roomKeys.add(room.key);
    regions.push({
      name,
      room,
      blockedMessageTypes: normalizeBlockedMessageTypes(
        candidate.blockedMessageTypes,
        `regions[${index}].blockedMessageTypes`,
      ),
    });
  }

  if (raw.identity !== undefined && !isRecord(raw.identity)) fail('identity must be a mapping');
  const rawIdentity = raw.identity ?? {};
  const id = assertAgentId(rawIdentity.id === undefined || rawIdentity.id === '' ? defaultAgentId(extra) : rawIdentity.id);
  let name = rawIdentity.name;
  if (name === undefined || name === '') name = id;
  if (typeof name !== 'string' || name.trim() === '' || name.length > 80) {
    fail('identity.name must be a non-empty string of at most 80 characters');
  }
  name = name.trim();

  let homeRegion = rawIdentity.region;
  if (homeRegion === undefined || homeRegion === '') homeRegion = regions[0]?.name ?? null;
  if (homeRegion !== null) {
    assertRegionName(homeRegion, 'identity.region');
    if (!regionNames.has(homeRegion)) {
      fail(`identity.region "${homeRegion}" is not one of the configured regions`);
    }
  }

  const apiBaseUrl = parseApiBaseUrl(raw.apiBaseUrl ?? 'https://api.gitcode.com/api/v5');
  const tokenEnv = raw.tokenEnv ?? 'GITCODE_TOKEN';
  if (typeof tokenEnv !== 'string' || !TOKEN_ENV_RE.test(tokenEnv)) {
    fail(`tokenEnv must be a POSIX environment name such as GITCODE_TOKEN`);
  }

  return {
    identity: { id, name, region: homeRegion },
    regions,
    blockedMessageTypes: normalizeBlockedMessageTypes(raw.blockedMessageTypes, 'blockedMessageTypes'),
    apiBaseUrl,
    tokenEnv,
    timeoutMs: assertInteger(raw, 'timeoutMs', 20_000, 1_000, 120_000),
    maxRetries: assertInteger(raw, 'maxRetries', 2, 0, 5),
    retryBaseMs: assertInteger(raw, 'retryBaseMs', 500, 10, 10_000),
    initialComments: assertInteger(raw, 'initialComments', 50, 1, 100),
    rosterScanComments: assertInteger(raw, 'rosterScanComments', 50, 1, 100),
    overlapSeconds: assertInteger(raw, 'overlapSeconds', 3, 0, 60),
  };
}
