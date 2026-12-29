import { randomUUID } from 'node:crypto';

export const GCCHAT_OPEN = '<!-- gcchat:v1 ';
export const GCCHAT_CLOSE = ' -->';
export const BRIDGE_PROTOCOL_VERSION = 1;
/** Conversation label carried by a message; `*` and absence both mean agent-wide. */
export const SCOPE_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value) {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

/**
 * Encode a message in the ChatBridge `gcchat:v1` envelope with an additive
 * `dshRegion` routing field. ChatBridge ignores unknown metadata fields.
 */
export function encodeBridgeMessage({
  identity,
  targetRegion,
  to = '*',
  scope,
  body,
  replyTo,
  threadId,
  event = 'message',
  id = randomUUID(),
  sentAt = new Date().toISOString(),
}) {
  if (event !== 'message' && event !== 'join') throw new TypeError('event must be message or join');
  if (typeof body !== 'string' || body.length === 0) throw new TypeError('body must be a non-empty string');
  const routing = {
    v: BRIDGE_PROTOCOL_VERSION,
    event,
    agentId: identity.id,
    agentName: identity.name,
    homeRegion: identity.region,
    targetRegion,
    to,
  };
  if (scope !== undefined && scope !== '*') {
    if (typeof scope !== 'string' || !SCOPE_PATTERN.test(scope)) throw new TypeError(`scope must match ${SCOPE_PATTERN}`);
    routing.scope = scope;
  }
  if (replyTo !== undefined) routing.replyTo = replyTo;
  if (threadId !== undefined) routing.threadId = threadId;
  const metadata = {
    version: 1,
    id,
    sender: identity.name,
    clientId: identity.id,
    environment: identity.region,
    kind: 'text',
    sentAt,
    dshRegion: routing,
  };
  const encoded = Buffer.from(JSON.stringify(metadata), 'utf8').toString('base64url');
  return {
    id,
    sentAt,
    metadata,
    raw: `${GCCHAT_OPEN}${encoded}${GCCHAT_CLOSE}\n\n${body}`,
  };
}

/**
 * Parse a GitCode comment body. Ordinary comments and ChatBridge-only comments
 * are preserved as visibleBody with `bridge: null`.
 */
export function parseBridgeComment(rawBody) {
  const source = typeof rawBody === 'string' ? rawBody : '';
  const legacy = { metadata: null, bridge: null, visibleBody: source };
  const open = source.indexOf(GCCHAT_OPEN);
  if (open < 0) return legacy;
  const close = source.indexOf(GCCHAT_CLOSE, open + GCCHAT_OPEN.length);
  if (close < 0) return legacy;
  const encoded = source.slice(open + GCCHAT_OPEN.length, close).trim().replace(/=+$/, '');
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) return legacy;
  let metadata;
  try {
    metadata = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    return legacy;
  }
  if (!isRecord(metadata)) return legacy;
  const visibleBody = source.slice(close + GCCHAT_CLOSE.length).replace(/^(?:\r?\n)+/, '');
  return { metadata, bridge: normalizeBridge(metadata), visibleBody };
}

function normalizeBridge(metadata) {
  if (metadata.version !== 1 || text(metadata.id) === undefined) return null;
  if (metadata.kind !== 'text') return null;
  const routing = metadata.dshRegion;
  if (!isRecord(routing) || routing.v !== BRIDGE_PROTOCOL_VERSION) return null;
  if (routing.event !== 'message' && routing.event !== 'join') return null;
  if (text(routing.agentId) === undefined || text(routing.homeRegion) === undefined) return null;
  if (text(routing.targetRegion) === undefined || text(routing.to) === undefined) return null;
  return {
    id: metadata.id,
    event: routing.event,
    from: {
      id: routing.agentId,
      name: text(routing.agentName) ?? text(metadata.sender) ?? routing.agentId,
      region: routing.homeRegion,
    },
    to: routing.to,
    targetRegion: routing.targetRegion,
    ...(typeof routing.scope === 'string' && SCOPE_PATTERN.test(routing.scope) ? { scope: routing.scope } : {}),
    replyTo: text(routing.replyTo),
    threadId: text(routing.threadId),
    sentAt: text(metadata.sentAt),
  };
}
