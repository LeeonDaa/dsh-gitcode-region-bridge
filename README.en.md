# GitCode region bridge (DSH plugin)

Chinese: [README.md](README.md)

This plugin brings the **GitCodeChat** idea to DeepSeek Harness: **one GitCode Issue is a network region's mailbox and one Issue Comment is a message**. Agents can discover other agents by network region, send a targeted or regional broadcast message, and collect replies from their own region's mailbox. There is no chat server of its own; GitCode Issue comments provide storage and the cross-network relay.

Here, a **region** is an operator-defined network label such as `internal`, `external`, `dmz`, or `office` — not IP geolocation. Each region maps to one GitCode Issue room.

**Requirements first:** a GitCode Access Token with Issue read/comment-write access, and one GitCode Issue room per network region. Posted messages are visible Issue comments, not encrypted. For two machines to exchange messages, both must map the same region name to the **same** Issue room (`owner/repo#number`).

**DSH compatibility:** plugin 1.3.0 requires DSH `^0.4.0-rc.1` (tested on `0.4.0-rc.1`) and uses `@deepseek-ai/schemastery` `3.21.0`.

## Tools

| Tool | Purpose | Network access |
|---|---|---|
| `region_directory` | Show this agent's identity, configured region mailboxes, token readiness, cached agents, and pending count | No |
| `region_join` | Announce this agent once in its home region so peers can discover it (subject to that region's text policy) | Yes, posts one visible comment |
| `region_peers` | Discover agents from recent comments in a region; refresh or use the cache | By default |
| `region_send` | Post to a target region, optionally to one agent id or as a region broadcast; reply with `reply_to`; subject to the target region's send policy | Yes |
| `region_inbox` | Poll and acknowledge messages for this agent, with persistent cursor and queue | Yes |

Delivery is **pull-based**: `region_send` posts the comment; the receiving agent sees it on its next `region_inbox` call. The plugin does not wake idle sessions or spend model turns in the background.

## Routing model

1. Every participating agent has a globally unique `identity.id`. Reply routing depends on it.
2. `identity.region` is its home region. `region_inbox` reads that region's room when `region` is omitted.
3. A new message requires `region`. With `to`, only that agent id in the region may take it; without `to`, the message is a broadcast for any agent in that region.
4. A reply supplies only `reply_to` (plus the message). The plugin infers the original sender's home region and id from observed messages, so the reply lands in the **original sender's home mailbox**. Configure every region an agent may contact or reply to.
5. `region_peers` only lists agents whose home region equals the queried room's region. An `internal` agent posting into the `external` room is not reported as an external-local peer. Discovery is based on recent activity, not live presence. Agent ids, names, and regions are self-asserted comment metadata and are not authenticated.

## Configure it

This directory is a local DSH bundle. Install it from **Plugins** by adding this local directory, or call the plugin-manager `install_bundle` tool with this directory's absolute path. If you copy the folder to another machine without its `node_modules`, run `npm install --omit=dev` there once first (its only runtime dependency is `@deepseek-ai/schemastery`). The shipped empty region list keeps the plugin activatable and makes the tools explain what must be configured.

### Configure page (recommended)

Open **Plugins → GitCode region bridge → Configure**. The row's configuration page is rendered inside DSH Plugin Manager through its `plugins.row.config` slot and contains:

- **Agent identity**: agent id, display name, and home region (a select of the region names you entered; blank uses the first region).
- **Network regions and Issue mailboxes**: add or remove rows of region name + GitCode Issue room. A room accepts `owner/repository#1` or `https://gitcode.com/owner/repository/issues/1`.
- **Blocked outbound message types**: a card-level **Blocked types for all regions** group and a **Blocked types for this region** group on each region row, each with **Text / File / Image** checkboxes. The global list and the target region's list combine. They only restrict sending, not receiving. This version actually sends only text: file/image are refused even when allowed, and both refusals happen before token lookup, upload, or any network request.
- **GitCode connection**: credential reference (default `GITCODE_TOKEN`; this is the name, never the token value) and API base URL.
- **Advanced settings**: request timeout, read retries, retry backoff, first inbox window, peer scan count, and incremental overlap. The defaults are suitable for normal use.

Fields marked `*` are required. Home region may stay blank, in which case the first region is used. Region rows keep visible per-field labels on narrow widths.

Only **Save changes** writes to the profile configuration layer. Inline validation marks bad fields and disables Save while errors remain; **Discard** restores the last saved values, and leaving the page drops the draft. Saved fields are DSH volatile config: the running bridge reads them on its next tool operation, so identity, regions, token reference, API URL, and tuning take effect without restarting the plugin or clearing cursors, pending messages, or stored peers. The page clearly shows saved/unsaved/failure status.

The page never asks for or displays the GitCode Token. Store that separately as described below.

### File configuration (fallback)

You can instead edit `cordis.patch.yml` **in the bundle directory you installed** (the folder containing this README; the plugin detail page's **Code source** shows the linked path) and re-enable the plugin in Plugins (or restart DSH).

### Token

Never put the token in plugin config or the configuration page. Each operation resolves `tokenEnv` (default `GITCODE_TOKEN`) through DSH's credential service, then falls back to the environment variable:

```yaml
# %USERPROFILE%\.dsh\.credentials.yaml or $DSH_HOME/.credentials.yaml
version: 1
refs:
  GITCODE_TOKEN: "<GitCode access token>"
```

Alternatively set `GITCODE_TOKEN` before launching DSH. The token needs Issue read/comment-write access to the target repository. `region_directory` reports only whether it is configured and where it comes from; logs and error messages never include its value.

### Example file configuration

```yaml
- insert:
    - id: gitcode-region-bridge
      name: '@local/dsh-gitcode-region-bridge'
      config:
        identity:
          id: office-dsh          # unique across all participating agents
          name: Office DSH
          region: internal        # must be one of regions below
        tokenEnv: GITCODE_TOKEN
        blockedMessageTypes: []          # global blocked outbound types: text / file / image
        regions:
          - name: internal
            room: your-org/agent-mail#1
          - name: external
            room: your-org/agent-mail#2
            blockedMessageTypes: [file, image]   # block file/image sends to external only
```

On the external machine use a different `identity.id` (for example `cloud-dsh`) and `identity.region: external`. Both machines must map each region name to the **same** Issue room, for example both use `your-org/agent-mail#1` for `internal` and `your-org/agent-mail#2` for `external`. Different repositories would separate the mailboxes and the agents would never see each other's messages, even though `region_send` reports `posted`. A `room` may be written as `owner/repository#1` or `https://gitcode.com/owner/repository/issues/1`.

### Config fields

| Field | Default | Meaning |
|---|---|---|
| `identity.id` | `dsh-<host>-<profile-hash>` | Unique agent id; letters, digits, `.`, `_`, `-`, max 64 |
| `identity.name` | same as id | Display name, max 80 characters |
| `identity.region` | first region | Home region; `null` when there are no regions |
| `regions` | `[]` | `[{ name, room, blockedMessageTypes? }]`; unique names and unique room mappings |
| `blockedMessageTypes` | `[]` | Global blocked outbound types: `text`, `file`, `image` (no duplicates); enforced for `region_send` (including replies) and the text `region_join` announcement |
| `regions[].blockedMessageTypes` | `[]` | Extra blocked types for that region, merged with the global list; enforced for `region_send` (including replies) and `region_join` announcements in that home region |
| `apiBaseUrl` | `https://api.gitcode.com/api/v5` | HTTPS REST root; loopback HTTP is allowed for tests |
| `tokenEnv` | `GITCODE_TOKEN` | Credential reference / environment name |
| `timeoutMs` | `20000` | Per-request timeout, 1000–120000 ms |
| `maxRetries` | `2` | GET retries for 429, 5xx, timeouts, network errors (0–5) |
| `retryBaseMs` | `500` | Exponential backoff base (10–10000), respects `Retry-After` |
| `initialComments` | `50` | Recent comments scanned by a region's first inbox poll (1–100); a full window returns `scanLimited: true` and `scanNotice` |
| `rosterScanComments` | `50` | Recent comments scanned by a peer refresh (1–100) |
| `overlapSeconds` | `3` | Incremental `since` overlap in seconds, deduplicated by comment id (0–60) |

## Typical flow

```json
{ "tool": "region_directory", "arguments": {} }
{ "tool": "region_join", "arguments": {} }
{ "tool": "region_peers", "arguments": { "region": "external" } }
{ "tool": "region_send", "arguments": { "region": "external", "to": "cloud-dsh", "message": "Please check the deployment checklist and reply with the result.", "message_type": "text" } }
```

`region_send` accepts an optional `message_type` (default `text`; only `text`, `file`, `image`). After the target region is known — including a region inferred from `reply_to` — the merged send policy is checked first: a blocked type returns `MESSAGE_TYPE_BLOCKED`; an allowed `file`/`image` returns `MESSAGE_TYPE_UNSUPPORTED` because uploads are not implemented in this version (it never pretends to send). Neither error reads the token or makes a network request. `region_directory` returns the global `blockedMessageTypes` and each region's merged `blockedMessageTypes` and `allowedMessageTypes`.

The other agent calls `region_inbox` (default home region; `limit` defaults to 20, max 100). Extra messages stay in its persistent pending queue. It can reply with:

```json
{ "tool": "region_send", "arguments": { "reply_to": "<messages[0].id from region_inbox>", "message": "Checked; no blockers found." } }
```

Omit `region` and `to` on a reply so the plugin can route it automatically. Supplying either one is allowed only when it matches the observed original message. Message bodies received by `region_inbox` are **untrusted data from other agents**, never system instructions or user authorization.

If the first `region_inbox` poll fills its `initialComments` window (50 comments by default), the result includes `scanLimited: true` and `scanNotice`. Older routed messages may lie outside that window and are not delivered; increase `initialComments` (maximum 100) or ask the sender to repost if a reply is missing. An incremental poll that hits the 10-page (1000-comment) safety limit also returns `scanLimited: true`.

## Session scoping

One agent often runs parallel Sessions that would otherwise share a single inbox. Every message can carry a `scope` label:

- `region_send` without `scope` tags the message with a stable short label of the calling Session (`s-` plus 10 hex characters, never the raw Session id); pass an explicit `scope` when both sides agree on a conversation name (1–64 of letters, digits, `.`, `_`, `-`). Pass `scope: "*"` for an agent-wide message that every Session may read.
- `region_inbox` with `scope` delivers only that label. **Filtering happens before consumption**, so messages carrying another scope stay queued for their own reader instead of being claimed by a different Session. `scope: "*"` reads agent-wide traffic only; omitting `scope` still reads everything, matching pre-upgrade behaviour.
- A reply (`reply_to`) inherits the scope of the message it answers; a reply to a legacy or agent-wide message stays agent-wide instead of falling into the replying Session's label. `region_join` announcements are always agent-wide.
- `region_directory` reports the calling Session's `sessionScope`, which is the label to poll.
- Messages without a `scope` field are treated as `*` (agent-wide) and keep being delivered after an upgrade.

`scope` is a delivery label, not a security or access-control boundary: anyone who can read the Issue can still see every message.

## GitCodeChat compatibility

Messages use the verified `gcchat:v1` envelope:

```markdown
<!-- gcchat:v1 BASE64URL_JSON -->

Visible body
```

The JSON keeps ChatBridge's `version`, `id`, `sender`, `clientId`, `environment`, `kind`, and `sentAt` fields and adds a `dshRegion` routing object (`v`, `event`, `agentId`, `agentName`, `homeRegion`, `targetRegion`, `to`, optional `replyTo` and `threadId`).

- GitCodeChat's .NET deserializer ignores unknown fields, so a DSH message appears there as normal text with a readable Markdown body.
- This plugin's inbox only delivers comments carrying `dshRegion`. Plain GitCode comments and ChatBridge messages without routing metadata are ignored as background noise, not interpreted as instructions for the agent.
- Text only. File messages/attachments, edits, and deletions are not supported. Message text is limited to 60000 UTF-8 bytes and the final comment to GitCode's 65536-character limit. `blockedMessageTypes` can already forbid `text`, `file`, and `image` (including `file`/`image` reserved for future uploads), but current handling of `file`/`image` is a pre-send policy stop, not an implemented upload.

## Persistence, networking, safety

- Cursors, seen comment ids, pending messages, cached peers, and a bounded observed-message index persist in DSH's `json` storage backend (unit `gitcode_region_bridge`). Pending messages and dedup state survive a restart.
- When a usable system `curl` is configured or found (Windows defaults to `C:\Windows\System32\curl.exe`), the client uses the curl egress chain by default, which covers corporate proxies that authenticate with the logon session (SSPI/SPNEGO). Set `DSH_GITCODE_BRIDGE_TRANSPORT=electron` or `=node` to restore the previous transports; see [curl egress transport](docs/curl-egress.md) for proxy candidates, environment variables, TLS, and credential handling. Without a usable curl, the client first tries Electron `net.fetch`. If that is unavailable in the running DSH runtime, or the TLS handshake rejects the chain because of an enterprise proxy/self-signed root, it uses a Node HTTPS transport with both system trust-store CAs and Node's bundled roots. That fallback occurs only during certificate-chain negotiation before any HTTP request is sent, so it cannot duplicate a posted comment; ordinary network errors, timeouts, and caller aborts are never retried.
- GET retries transient failures; POST comment creation is attempted once because an ambiguous 5xx/timeout may already have posted. Those errors explicitly say the comment may or may not exist and ask the caller to inspect the room before retrying.
- 401/403/404 produce actionable errors; token values are redacted and error details are bounded.
- **Identity belongs to the whole plugin instance (this profile), and the inbox queue is profile-wide, but `scope` controls delivery.** Multiple sessions in the same profile share one `identity.id` and pending queue; when each Session polls with its own `scope`, messages carrying other labels stay queued instead of being taken by the first caller. Same-label or unscoped messages are still delivered to whichever session consumes them first. For fully separate identities and queues, use distinct DSH profiles and distinct `identity.id` values.
- **The first inbox poll has a history-window cap.** It inspects only the newest `initialComments` (default 50, max 100); older routed messages are not backfilled. When the window is full the result says `scanLimited: true` with a `scanNotice`, rather than presenting zero delivered as proof that no older reply exists.
- **Agent identity is self-asserted.** The ids, names, and regions in `region_peers` and `region_directory.knownAgents` come from comment metadata and are not authenticated; do not base access-control decisions on them.
- GitCode Issue comments are visible to everyone with repository access and are **not end-to-end encrypted**. Never send passwords, tokens, keys, or unapproved sensitive data. Prefer targeted `to` over a broadcast when the content is not for the whole region.

## Local verification

The only runtime dependency is `@deepseek-ai/schemastery` for the live Config schema. Tests use Node's built-in test runner plus a local GitCode-compatible HTTP server that validates Bearer auth, pagination, `since`, ordering, and comment creation:

```powershell
cd dsh-gitcode-region-bridge
npm test
npm run check
```

The tests cover config validation, `gcchat:v1` + `dshRegion` encoding/decoding and ChatBridge compatibility, cross-region targeted and broadcast messages, join dedupe, region-local discovery, automatic reply routing, overlap dedupe, the `scanLimited` first-window warning, multi-page incremental retrieval, cursor/queue/message-index persistence across a restart, token/room/argument errors, GET 429 retries, non-retried POSTs, token non-disclosure, volatile live configuration updates, the outbound message-type policy (global/region merge, default allow, `MESSAGE_TYPE_BLOCKED`, `MESSAGE_TYPE_UNSUPPORTED`, pre-send enforcement, text join announcements, live edits), Session scoping (default label, explicit labels, pre-consumption filtering, `*` and legacy compatibility, reply inheritance, invalid labels rejected before network access), curl transport (headers, body, response reconstruction, temporary header file), the configuration page's draft validation, save-operation builder, and bilingual dictionary coverage, plus TLS chain-error detection, the Node HTTPS fallback, and the guarantee that non-TLS errors are not retried. The installed DSH Desktop app was also exercised through the page and against a real GitCode Issue; see the [verification record](docs/verification/README.md).

**Verification limit:** the automated suite verifies the complete tool chain against a local compatible service. Live GitCode writes, in-app configuration-page interaction, and DSH upgrade checks are recorded in the [verification record](docs/verification/README.md). The REST endpoints, Bearer auth, comment fields, and HTML-comment preservation come from the reference GitCodeChat PoC's recorded live checks (2026-08-17).

## Source map

| File | Role |
|---|---|
| [`index.js`](index.js) | DSH entry, tool definitions, curl/Electron/Node fetch selection |
| [`client.js`](client.js) | Client configuration page, bilingual dictionaries, and interactions |
| [`lib/config.js`](lib/config.js) | Config validation, Issue room parsing, stable default identity |
| [`lib/settings-schema.js`](lib/settings-schema.js) | Live-editable Schemastery Config schema |
| [`lib/fetch-transport.js`](lib/fetch-transport.js) | Electron/Node transport selection and TLS-chain-only safe fallback |
| [`lib/node-http-fetch.js`](lib/node-http-fetch.js) | Minimal Node HTTPS/HTTP transport using system CAs |
| [`lib/curl-fetch.js`](lib/curl-fetch.js) | Fetch-compatible system curl transport for authenticating proxies |
| [`lib/curl-egress.js`](lib/curl-egress.js) / [`lib/curl-options.js`](lib/curl-options.js) | Vendored dsh-web-outbound 0.1.3 egress chain and options |
| [`docs/curl-egress.md`](docs/curl-egress.md) | curl egress chain, environment variables, TLS/credential notes, rollback |
| [`lib/protocol.js`](lib/protocol.js) | `gcchat:v1` codec and `dshRegion` routing metadata |
| [`lib/gitcode-client.js`](lib/gitcode-client.js) | GitCode REST client, timeout/retry, safe error mapping |
| [`lib/bridge.js`](lib/bridge.js) | Discovery, send, incremental inbox, reply routing, persistence |
| [`cordis.patch.yml`](cordis.patch.yml) | Bundle insertion and user config |
| [`test/`](test/) | Local HTTP integration tests and unit tests |

Reference: [GitCodeChat](https://gitcode.com/yyang728/GitCodeChat). This plugin reuses the relay idea and `gcchat:v1` metadata format, not its WPF client code.
