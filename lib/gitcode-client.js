import { BridgeError } from './errors.js';

const READ_RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new BridgeError('REQUEST_ABORTED', 'GitCode request was cancelled.'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(new BridgeError('REQUEST_ABORTED', 'GitCode request was cancelled.'));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function parseRetryAfter(value) {
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 30_000);
  const at = Date.parse(value);
  if (Number.isFinite(at)) return Math.min(Math.max(0, at - Date.now()), 30_000);
  return undefined;
}

function normalizeTime(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  const ms = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
}

function normalizeComment(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const id = raw.id ?? raw.comment_id;
  if (id === undefined || id === null || String(id).trim() === '') return undefined;
  const createdAt = normalizeTime(raw.created_at ?? raw.createdAt) ?? new Date(0).toISOString();
  const updatedAt = normalizeTime(raw.updated_at ?? raw.updatedAt) ?? createdAt;
  const user = raw.user ?? raw.author;
  const login = user !== null && typeof user === 'object'
    ? (user.login ?? user.username ?? user.name ?? '')
    : '';
  const webUrl = raw.html_url ?? raw.web_url;
  return {
    id: String(id),
    body: typeof raw.body === 'string' ? raw.body : '',
    createdAt,
    updatedAt,
    authorLogin: typeof login === 'string' ? login : String(login),
    ...(typeof webUrl === 'string' && webUrl !== '' ? { webUrl } : {}),
  };
}

function normalizeCommentList(json) {
  let list;
  if (Array.isArray(json)) list = json;
  else if (json !== null && typeof json === 'object') {
    if (Array.isArray(json.data)) list = json.data;
    else if (Array.isArray(json.comments)) list = json.comments;
  }
  if (!Array.isArray(list)) {
    throw new BridgeError('GITCODE_BAD_RESPONSE', 'GitCode returned an unexpected comments response.');
  }
  const comments = [];
  for (const raw of list) {
    const comment = normalizeComment(raw);
    if (comment !== undefined) comments.push(comment);
  }
  return comments;
}

function summarizeErrorBody(json, rawText) {
  if (json !== null && typeof json === 'object') {
    const value = json.message ?? json.error_message ?? json.error ?? json.details;
    if (typeof value === 'string' && value.trim() !== '') return value;
  }
  return typeof rawText === 'string' ? rawText : '';
}

/**
 * GitCode REST client for Issue comments. Reads retry transient failures;
 * writes are attempted once so an ambiguous response cannot create duplicates.
 */
export class GitCodeClient {
  constructor({
    apiBaseUrl,
    timeoutMs = 20_000,
    maxRetries = 2,
    retryBaseMs = 500,
    fetchImpl = globalThis.fetch,
  }) {
    if (typeof fetchImpl !== 'function') throw new TypeError('A fetch implementation is required');
    this.apiBaseUrl = apiBaseUrl.replace(/\/+$/, '');
    this.timeoutMs = timeoutMs;
    this.maxRetries = maxRetries;
    this.retryBaseMs = retryBaseMs;
    this.fetchImpl = fetchImpl;
  }

  buildUrl(room, suffix = '', query) {
    const base = `${this.apiBaseUrl}/repos/${encodeURIComponent(room.owner)}/${encodeURIComponent(room.repo)}/issues/${encodeURIComponent(room.number)}${suffix}`;
    const url = new URL(base);
    if (query !== undefined) {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
      }
    }
    return url.toString();
  }

  async getIssue(room, { token, signal } = {}) {
    return this.request(room, {
      method: 'GET', suffix: '', token, signal, retry: true, credentialName: 'GitCode token',
    });
  }

  async getComments(room, { token, page = 1, perPage = 50, order = 'asc', since, signal } = {}) {
    const json = await this.request(room, {
      method: 'GET',
      suffix: '/comments',
      query: { page, per_page: perPage, order, since },
      token,
      signal,
      retry: true,
      credentialName: 'GitCode token',
    });
    return normalizeCommentList(json);
  }

  async createComment(room, { token, body, signal } = {}) {
    if (typeof body !== 'string' || body.length === 0) {
      throw new BridgeError('INVALID_MESSAGE', 'The comment body must be a non-empty string.');
    }
    const json = await this.request(room, {
      method: 'POST',
      suffix: '/comments',
      body: { body },
      token,
      signal,
      retry: false,
      credentialName: 'GitCode token',
    });
    const comment = normalizeComment(json);
    if (comment === undefined) {
      throw new BridgeError(
        'GITCODE_BAD_RESPONSE',
        'GitCode returned an unreadable comment response; the comment may or may not have been posted. Check the room before retrying.',
        { ambiguous: true },
      );
    }
    return comment;
  }

  async request(room, { method, suffix, query, body, token, signal, retry, credentialName }) {
    const url = this.buildUrl(room, suffix, query);
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await this.requestOnce({ url, method, body, token, signal, write: method !== 'GET', credentialName });
      } catch (error) {
        if (!(error instanceof BridgeError) || error.code === 'REQUEST_ABORTED') throw error;
        if (!retry || attempt >= this.maxRetries || !error.retryable || signal?.aborted) throw error;
        const wait = error.retryAfterMs ?? Math.min(this.retryBaseMs * (2 ** attempt), 30_000);
        await sleep(wait, signal);
      }
    }
  }

  async requestOnce({ url, method, body, token, signal, write, credentialName }) {
    const controller = new AbortController();
    let timedOut = false;
    const onAbort = () => controller.abort();
    if (signal !== undefined) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);
    const headers = {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    };
    const init = { method, headers, signal: controller.signal };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    let response;
    let rawText;
    try {
      response = await this.fetchImpl(url, init);
      rawText = await response.text();
    } catch (error) {
      if (timedOut) {
        throw new BridgeError(
          'GITCODE_TIMEOUT',
          `GitCode did not answer within ${this.timeoutMs} ms${write ? '; the comment may or may not have been posted. Check the room before retrying.' : '.'}`,
          { ambiguous: write, retryable: !write },
        );
      }
      if (signal?.aborted || error?.name === 'AbortError') {
        throw new BridgeError('REQUEST_ABORTED', 'GitCode request was cancelled.');
      }
      const cause = error?.cause?.code ?? error?.code ?? '';
      const suffix = cause ? ` (${String(cause).slice(0, 80)})` : '';
      throw new BridgeError(
        'GITCODE_NETWORK',
        `Could not reach GitCode${write ? '; the comment may or may not have been posted. Check the room before retrying.' : '.'}${suffix}`,
        { ambiguous: write, retryable: !write },
      );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }

    let json;
    let parsed = true;
    try {
      json = rawText === '' ? undefined : JSON.parse(rawText);
    } catch {
      parsed = false;
    }
    if (!response.ok) {
      throw this.httpError(response, json, rawText, token, write, credentialName);
    }
    if (!parsed) {
      throw new BridgeError(
        'GITCODE_BAD_RESPONSE',
        `GitCode returned non-JSON content${write ? '; the comment may or may not have been posted. Check the room before retrying.' : '.'}`,
        { ambiguous: write },
      );
    }
    return json;
  }

  httpError(response, json, rawText, token, write, credentialName) {
    const status = response.status;
    const retryAfterMs = parseRetryAfter(response.headers?.get?.('retry-after'));
    const detail = this.sanitize(summarizeErrorBody(json, rawText).replace(/\s+/g, ' ').trim(), token).slice(0, 240);
    const tail = detail === '' ? '' : ` GitCode said: ${detail}`;
    const ambiguous = write && (status === 429 || status >= 500);
    let code;
    let message;
    if (status === 401) {
      code = 'GITCODE_UNAUTHORIZED';
      message = `GitCode rejected the configured ${credentialName} (HTTP 401). Update the credential or environment variable named in tokenEnv.`;
    } else if (status === 403) {
      code = 'GITCODE_FORBIDDEN';
      message = 'GitCode refused access to this Issue room (HTTP 403). Check the token has Issues read/write permission for the configured repository.';
    } else if (status === 404) {
      code = 'GITCODE_ROOM_NOT_FOUND';
      message = 'GitCode could not find this Issue room (HTTP 404). Check the region room owner, repository, and Issue number.';
    } else if (status === 429) {
      code = 'GITCODE_RATE_LIMITED';
      message = `GitCode rate-limited the request (HTTP 429)${write ? '; the comment may or may not have been posted. Check the room before retrying.' : '.'}`;
    } else if (status >= 500) {
      code = 'GITCODE_UNAVAILABLE';
      message = `GitCode is temporarily unavailable (HTTP ${status})${write ? '; the comment may or may not have been posted. Check the room before retrying.' : '.'}`;
    } else {
      code = `GITCODE_HTTP_${status}`;
      message = `GitCode refused the request (HTTP ${status})${write ? '; the comment may or may not have been posted. Check the room before retrying.' : '.'}`;
    }
    return new BridgeError(code, `${message}${tail}`, {
      ambiguous,
      retryable: !write && READ_RETRY_STATUSES.has(status),
      ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
      status,
    });
  }

  sanitize(value, token) {
    let result = String(value);
    if (typeof token === 'string' && token !== '') result = result.split(token).join('[redacted]');
    return result;
  }
}

export { normalizeComment, normalizeCommentList };
