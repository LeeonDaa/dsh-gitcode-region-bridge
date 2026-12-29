import assert from 'node:assert/strict';
import http from 'node:http';
import { apply } from '../index.js';

const clone = value => JSON.parse(JSON.stringify(value));

/** In-process stand-in for GitCode's Issue comment REST endpoints. */
export class MockGitCodeServer {
  constructor({ token = 'test-token' } = {}) {
    this.token = token;
    this.rooms = new Map();
    this.comments = new Map();
    this.nextId = 1000;
    this.clock = Date.parse('2026-01-01T00:00:00.000Z');
    this.requests = [];
    this.failures = [];
    this.server = http.createServer((request, response) => {
      this.handle(request, response).catch(error => {
        response.writeHead(500, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ message: String(error?.message ?? error) }));
      });
    });
  }

  async start() {
    await new Promise(resolve => this.server.listen(0, '127.0.0.1', resolve));
    const address = this.server.address();
    this.url = `http://127.0.0.1:${address.port}/api/v5`;
    return this;
  }

  async close() {
    await new Promise(resolve => this.server.close(resolve));
  }

  nextTime() {
    this.clock += 1000;
    return new Date(this.clock).toISOString();
  }

  addRoom(key) {
    const [repository, numberText] = key.split('#');
    const [owner, repo] = repository.split('/');
    this.rooms.set(key, { owner, repo, number: numberText, issueId: this.rooms.size + 1 });
    this.comments.set(key, []);
  }

  addComment(roomKey, body, { login = 'human', createdAt, updatedAt, userId = 55 } = {}) {
    const at = createdAt ?? this.nextTime();
    const comment = {
      id: this.nextId++,
      body,
      user: { login, name: login, id: userId },
      target: { issue: { id: this.rooms.get(roomKey)?.issueId ?? 1, number: Number(roomKey.split('#')[1]) } },
      created_at: at,
      updated_at: updatedAt ?? at,
    };
    this.comments.get(roomKey).push(comment);
    return comment;
  }

  injectFailure({ method, pathIncludes = '', status = 503, times = 1, headers = {}, body = { message: 'injected failure' } }) {
    this.failures.push({ method, pathIncludes, status, remaining: times, headers, body });
  }

  consumeFailure(method, pathname) {
    const entry = this.failures.find(item => item.remaining > 0
      && (item.method === undefined || item.method === method)
      && pathname.includes(item.pathIncludes));
    if (entry === undefined) return undefined;
    entry.remaining -= 1;
    return entry;
  }

  async handle(request, response) {
    const url = new URL(request.url, 'http://127.0.0.1');
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const rawBody = Buffer.concat(chunks).toString('utf8');
    this.requests.push({
      method: request.method,
      pathname: url.pathname,
      query: Object.fromEntries(url.searchParams),
      authorization: request.headers.authorization,
      body: rawBody === '' ? undefined : JSON.parse(rawBody),
    });
    const send = (status, body, headers = {}) => {
      response.writeHead(status, { 'content-type': 'application/json', ...headers });
      response.end(JSON.stringify(body));
    };
    const injected = this.consumeFailure(request.method, url.pathname);
    if (injected !== undefined) return send(injected.status, injected.body, injected.headers);
    if (request.headers.authorization !== `Bearer ${this.token}`) {
      return send(401, { message: '401 Unauthorized: invalid token' });
    }
    const match = /^\/api\/v5\/repos\/([^/]+)\/([^/]+)\/issues\/(\d+)(\/comments)?$/.exec(url.pathname);
    if (match === null) return send(404, { message: 'route not found' });
    const owner = decodeURIComponent(match[1]);
    const repo = decodeURIComponent(match[2]);
    const number = match[3];
    const roomKey = `${owner}/${repo}#${number}`;
    const room = this.rooms.get(roomKey);
    if (room === undefined) return send(404, { message: 'Issue not found' });
    const isComments = match[4] !== undefined;
    if (!isComments && request.method === 'GET') {
      return send(200, {
        id: room.issueId,
        number,
        title: `Mock room ${roomKey}`,
        state: 'open',
        html_url: `https://gitcode.com/${owner}/${repo}/issues/${number}`,
      });
    }
    if (!isComments) return send(405, { message: 'method not allowed' });
    if (request.method === 'GET') {
      let list = [...this.comments.get(roomKey)];
      const since = url.searchParams.get('since');
      if (since !== null) {
        const sinceMs = Date.parse(since);
        list = list.filter(comment => Date.parse(comment.updated_at) >= sinceMs);
      }
      const order = url.searchParams.get('order') === 'desc' ? 'desc' : 'asc';
      list.sort((left, right) => {
        const delta = Date.parse(left.created_at) - Date.parse(right.created_at) || left.id - right.id;
        return order === 'desc' ? -delta : delta;
      });
      const page = Math.max(1, Number(url.searchParams.get('page') ?? 1));
      const perPage = Math.min(100, Math.max(1, Number(url.searchParams.get('per_page') ?? 20)));
      return send(200, list.slice((page - 1) * perPage, page * perPage));
    }
    if (request.method === 'POST') {
      let payload;
      try { payload = JSON.parse(rawBody); } catch { return send(400, { message: 'invalid json' }); }
      if (typeof payload?.body !== 'string' || payload.body.length === 0) {
        return send(422, { message: 'body is required' });
      }
      const comment = this.addComment(roomKey, payload.body, { login: 'bridge-bot', userId: 77 });
      return send(201, comment);
    }
    return send(405, { message: 'method not allowed' });
  }
}

/** JSON KV backend seam matching DSH's `ctx.storage.backend.get('json').kv`. */
export function createMemoryStorage() {
  const units = new Map();
  const openUnits = new Set();
  return {
    units,
    backend: {
      get(name) {
        if (name !== 'json') throw new Error(`unknown backend ${name}`);
        return {
          kv: {
            async open(descriptor) {
              if (openUnits.has(descriptor.name)) throw new Error(`unit ${descriptor.name} is already open`);
              openUnits.add(descriptor.name);
              let closed = false;
              const empty = () => ({
                tables: Object.fromEntries(descriptor.tables.map(table => [table, {}])),
                global: null,
              });
              return {
                async loadAll() {
                  if (closed) throw new Error('closed');
                  return clone(units.get(descriptor.name) ?? empty());
                },
                async putRecord(table, key, value) {
                  if (closed) throw new Error('closed');
                  const state = units.get(descriptor.name) ?? empty();
                  if (state.tables[table] === undefined) throw new Error(`unknown table ${table}`);
                  state.tables[table][key] = clone(value);
                  units.set(descriptor.name, state);
                },
                async deleteRecord(table, key) {
                  if (closed) throw new Error('closed');
                  const state = units.get(descriptor.name) ?? empty();
                  delete state.tables[table]?.[key];
                  units.set(descriptor.name, state);
                },
                async deleteRecords(table, keys) {
                  for (const key of keys) await this.deleteRecord(table, key);
                },
                async close() {
                  closed = true;
                  openUnits.delete(descriptor.name);
                },
              };
            },
          },
        };
      },
    },
  };
}

export function createAgentContext({ storage, credentials }) {
  const disposers = [];
  const tools = new Map();
  const logger = {
    entries: [],
    info(message) { this.entries.push({ level: 'info', message }); },
    warn(message) { this.entries.push({ level: 'warn', message }); },
  };
  const ctx = {
    logger,
    tools: {
      register(tool) {
        assert.equal(tools.has(tool.name), false, `duplicate tool ${tool.name}`);
        tools.set(tool.name, tool);
        const dispose = () => tools.delete(tool.name);
        disposers.push(dispose);
        return dispose;
      },
    },
    effect(factory) {
      const dispose = factory();
      disposers.push(dispose);
      return dispose;
    },
    get(name) {
      if (name === 'storage') return storage;
      if (name === 'credentials') return credentials;
      return undefined;
    },
  };
  return {
    ctx,
    tools,
    logger,
    async dispose() {
      while (disposers.length > 0) await disposers.pop()?.();
      tools.clear();
    },
  };
}

export async function createAgent({
  server,
  id,
  name = id,
  region,
  regions,
  token = 'test-token',
  sessionId = 'test-session',
  storage = createMemoryStorage(),
  tokenEnv = 'REGION_BRIDGE_TEST_TOKEN',
  config = {},
  configTransform,
}) {
  const credentials = {
    async resolve(ref) {
      if (ref === tokenEnv && token !== undefined) return { value: token, source: 'test' };
      return undefined;
    },
  };
  const context = createAgentContext({ storage, credentials });
  const rawConfig = {
    identity: { id, name, ...(region !== undefined ? { region } : {}) },
    regions: regions ?? [
      { name: 'internal', room: 'team/mail#1' },
      { name: 'external', room: 'team/mail#2' },
    ],
    apiBaseUrl: server.url,
    tokenEnv,
    timeoutMs: 3_000,
    maxRetries: 2,
    retryBaseMs: 10,
    initialComments: 50,
    rosterScanComments: 50,
    overlapSeconds: 3,
    ...config,
  };
  await apply(context.ctx, configTransform === undefined ? rawConfig : configTransform(rawConfig));
  return {
    ...context,
    storage,
    token,
    async call(toolName, args = {}) {
      const tool = context.tools.get(toolName);
      assert.ok(tool, `tool ${toolName} is registered`);
      const signal = new AbortController().signal;
      const identity = { id: sessionId, session: { id: sessionId } };
      const value = await tool.execute(args, { signal, agent: identity });
      const rendered = tool.output.render(args, value);
      assert.equal(rendered.length, 1);
      assert.equal(rendered[0].type, 'text');
      return { value, text: rendered[0].text };
    },
  };
}
