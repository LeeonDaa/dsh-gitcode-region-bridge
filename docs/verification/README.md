# Verification record

Initial verification: 2026-12-26 (Asia/Shanghai), DSH `0.3.0-rc.5`, Windows Desktop. Latest verified revision: plugin **1.3.0** on DSH `0.4.0-rc.1` (2026-12-29); see the last section.

## Automated tests

For the initial 1.0.0 revision, `npm test` in `dsh-gitcode-region-bridge` passed **19/19** tests using Node `v24.15.0` and an in-process GitCode-compatible HTTP server. `npm run check` passed (including `client.js`, `lib/settings-schema.js`, `lib/fetch-transport.js`, and `lib/node-http-fetch.js`), all JSON files and the SVG parsed, and `npm pack --dry-run` listed the expected runtime/documentation files (tests excluded). The current suite is **30/30**, see the last section.

Covered: config/room parsing; `gcchat:v1` + `dshRegion` round trip and ChatBridge-only fallback; two-agent cross-region directed and broadcast flow; join dedupe and region-local peer discovery; inferred reply routing; overlap dedupe; the `scanLimited` warning when the first window is full; multi-page incremental polling and pending queue drain; persistence of cursor, pending queue, peers, and routing index across restart; missing/incorrect token and missing room; argument/size/self-address errors; read retry on 429, no retry on ambiguous POST; no token value in errors; Schemastery Config exposes every field as volatile and resolves handles; live config edits (identity, regions, API URL, tuning) take effect in the running bridge without losing state; Client draft helpers, duplicate/invalid-field validation, settings operations, and complete zh/en dictionary coverage; TLS-chain trust-error detection, Node HTTPS fallback behavior, and the guarantee that generic network failures are not retried.

## Installed DSH Desktop exercise (initial revision)

The bundle was installed with `plugin_manager install_bundle` (`application: applied`, no warnings) and is linked into the desktop profile. Its five tools were callable directly in the live session.

To exercise the real DSH tool pipeline without using a real credential or writing to a third-party GitCode room, the bundle's `cordis.patch.yml` was temporarily pointed at an in-process/localhost GitCode-compatible server. The plugin loaded `tokenEnv: OS` from DSH's environment layer (the local server's dummy bearer value was `Windows_NT`). The server implemented authenticated Issue comment GET/POST plus admin-only test injection.

Observed live flow:

1. `region_directory` returned identity `live-dsh`, home region `internal`, two configured rooms, `token.configured: true`, `storage.persistent: true`.
2. `region_join` posted comment `1000` to the `internal` room through the plugin's live DSH network path.
3. An external-room join comment (`1001`) from a simulated `remote-external` agent was discovered by `region_peers {region:"external"}`.
4. `region_send {region:"external", to:"remote-external", ...}` posted comment `1002`.
5. A simulated targeted reply (`1003`) to `internal` was delivered by `region_inbox` with matching `replyTo` and `threadId`; a repeated poll was incremental and delivered zero duplicates.
6. `region_send {reply_to:"<1003 message id>", ...}` automatically routed to the original sender's home region `external` and posted comment `1004`.
7. After toggling the plugin off and on, `region_directory` and `region_inbox` showed the persisted cursor/join/peer state and delivered no duplicates.

Afterwards the bundle config was restored to the clean default (empty `regions`, `tokenEnv: GITCODE_TOKEN`), the plugin was re-enabled, and the plugin's local DSH storage unit created during the exercise (containing only test data) was removed after disabling the plugin. The final live `region_directory` returned the default generated identity, no regions, and token not configured.

**Not exercised with real GitCode in this initial revision:** no real GitCode token was available at the time. That live exercise used a protocol-compatible localhost server. A real-token send was later completed after the user configured their token; see the final section below.

An independent UX review then identified three substantive issues: an incorrect Chinese sentence about using separate repositories, silent loss of messages older than the first inbox window, and missing untrusted/self-asserted metadata notices in directory and peer output. The docs, tool descriptions, `region_inbox` result (`scanLimited`/`scanNotice`), `region_directory.notice`, and `region_peers.notice` were fixed, and a dedicated regression test was added (9/9 passing). After those changes the installed plugin was recomposed and the live `region_directory` returned the new notice. The full transport exercise above was not repeated live after that small revision; the automated suite was re-run in full.

## Installed display evidence

- [Plugin row in Plugins page, Chinese locale](plugin-list-zh.webp)
- [Installed plugin detail page with icon, localized metadata, and rendered README fallback, Chinese locale](plugin-detail-zh.webp)

These refreshed screenshots show the final installed revision: requirement-first Chinese metadata with the configuration-page call to action, the bilingual README fallback with the English quick guide and configuration-page instructions first, the linked source path, the strengthened icon, and the row's Configure control. No visible metadata diagnostic appeared. The final configuration page was also captured in Chinese dark and English dark; locale/theme were restored to Chinese / System afterward.

## Configuration page follow-up

Added as requested after the initial delivery: a real in-product configuration page rendered inside DSH Plugin Manager's `plugins.row.config` slot (`@local/dsh-gitcode-region-bridge#gitcode-region-bridge`), plus a Schemastery Config schema and one runtime dependency (`@deepseek-ai/schemastery@3.20.1`, installed locally and recorded in `package.json` / `package-lock.json`). All fields are volatile; the Host bridge re-reads its config on each operation and the row page subscribes to the shared `ConfigForms` snapshot for live saved state.

Observed in the installed app (DSH `0.3.0-rc.5`, live Host + refreshed Client module):

1. The bundle detail now shows a row **Configure** control. Opening it renders the custom page headed by the plugin title/description, with sections Agent identity, Network regions and Issue mailboxes, GitCode connection, and collapsible Advanced settings, plus a token-security notice.
2. Adding an empty region immediately shows localized inline errors for the invalid name and room and disables Save. Filling `internal` / `team/mail#1` cleared the errors; adding `external` / `https://gitcode.com/team/mail/issues/2` produced two valid rows with a Home badge and enabled Save.
3. Saving the page wrote the profile patch, showed `配置已保存，桥接将立即使用新值。`, disabled Save/Discard, and the live `region_directory` immediately returned both new regions and home region `internal` **without a plugin restart**. A subsequent edit changed Display name to `UI Test Agent`; after Save the page showed saved feedback and `region_directory` reported `identity.name = "UI Test Agent"`.
4. After a save, an unsaved edit to the name plus **Discard** restored `UI Test Agent`. Expanding Advanced settings and entering `999` for timeout showed the localized `1000–120000` range error, disabled Save, and Discard restored `20000`.
5. The page was cleaned through its own controls back to the default identity name and zero regions; Save persisted that state and live `region_directory` returned the original generated identity, `region: null`, and `regions: []`. The profile patch now retains an explicit saved override with these default-equivalent values (not test regions). No test storage-state file remains.
6. Theme and locale were switched temporarily to capture Chinese dark and English dark screenshots, then restored to the original Chinese / System appearance with Settings closed.

Evidence screenshots (final page code):

- [Configuration page, Chinese light](plugin-config-zh-light.webp)
- [Inline numeric validation and disabled Save](plugin-config-zh-validation.webp)
- [Saved-state feedback and disabled Save/Discard after a successful UI save](plugin-config-zh-saved.webp) — captured while temporary test regions/name `UI Test Agent` were present; those values were removed through the page afterwards.
- [Configuration page, Chinese dark](plugin-config-zh-dark.webp)
- [Configuration page, English dark](plugin-config-en-dark.webp)

Not tested on a narrow/mobile viewport. The token itself remains in DSH credentials and was not entered or displayed on the page. No real GitCode network call is made by the configuration page.

### Post-review accessibility polish

A second independent, read-only UX review of the configuration page found **no must-fix defects** and confirmed the clear hierarchy, token-reference wording, validation feedback, and theme-token-based light/dark consistency. Its should-fix findings were addressed in the final Client code:

1. Advanced numeric errors now force the details section open via an effect while invalid values exist, and the summary displays a localized “needs attention” marker, so collapsing Advanced cannot hide an error behind a generic footer state.
2. At narrow widths (≤720 px) each region input now has a persistent visible, associated label in addition to its ARIA label; the desktop column legend remains.
3. Required inputs now carry the native `required` attribute, field labels show an asterisk, and a localized note explains the marker and the home-region default. Home region stays optional/defaulted.
4. URL validation copy now correctly lists all accepted loopback hosts (`localhost`, `127.0.0.1`, `::1`).

`npm run check` and all **15/15** tests passed at that point (including the dictionary coverage test), the plugin was recomposed, and the live `region_directory` still returned the default identity/empty regions with persistent storage. The screenshots listed above were captured before this final polish, so they do not show the new required asterisks/note or the Advanced warning marker, and the ≤720 px layout was not visually inspected. During an attempted final recapture, the desktop user became active in the app; CUA actions were stopped immediately to avoid disturbing their input. For the same reason, the below-fold Configure control was confirmed by the accessibility tree and an actual click but is not visible in the top-of-page bundle detail screenshot. Final state is recorded in the real-token test section below.

## Real GitCode test send (2026-12-26 17:38 +08:00)

The user configured the plugin through the configuration page and saved `GITCODE_TOKEN` in DSH credentials:

- identity: `dsh-workstation-af5084bb` / `蓝区` / home region `blue`
- `blue` → `lidaLeon-gitcode/gitcode-bridge#1`
- `yellow` → `lidaLeon-gitcode/gitcode-bridge#2`
- `token.configured: true`, `source: "file"`

The first retries failed at TLS with `SELF_SIGNED_CERT_IN_CHAIN` before any HTTP request could be sent. An authenticated GitCode API read confirmed both rooms contained 0 comments after those failures, so there was no duplicate post. Root cause: Electron `net.fetch` was not available in this DSH runtime; the Node path used Node's bundled CA set and rejected the enterprise/OS-trusted certificate chain. Added:

- `lib/fetch-transport.js` — chooses Electron net when available; falls back to Node HTTPS only for TLS certificate-chain failures, using system roots plus bundled roots; generic network errors, timeouts, and aborts do not retry.
- `lib/node-http-fetch.js` — minimal Node HTTPS/HTTP transport with the same response surface used by `GitCodeClient`.
- `test/transport.test.mjs` — detection, fallback/no-duplicate behavior, and Node transport status/header/body tests.

After reloading the plugin, `region_peers {region:"blue"}` returned `refreshed: true`. `region_send {"region":"blue","message":"【test】blue"}` then returned `status: "posted"`, message id `243501dd-5e58-43de-8759-00419fece51d`, comment id `214118629`, region `blue`, `to: "*"`, issue URL `https://gitcode.com/lidaLeon-gitcode/gitcode-bridge/issues/1`.

An independent authenticated `GET .../issues/1/comments?per_page=100&order=desc` confirmed exactly **1 comment**:

- id `214118629`, author `lidaLeon-gitcode`, created `2026-12-26T17:38:22+08:00`
- decoded `gcchat:v1` metadata: id `243501dd-5e58-43de-8759-00419fece51d`, sender `蓝区`, `dshRegion.agentId=dsh-workstation-af5084bb`, `targetRegion=blue`, `to=*`, `event=message`
- visible body: `【test】blue`

Final test run after removing debug instrumentation: **19/19 passing**. The room now intentionally contains that one test comment. No real token is stored in the repository or written to test output.

## DSH 0.4.0-rc.1 upgrade (2026-12-28)

After the user upgraded DeepSeek Harness, `cordis_inspect` reported runtime **`0.4.0-rc.1`**. The installed plugin bundle (`@local/dsh-gitcode-region-bridge`, linked from this workspace) was refused with `incompatible-version`: plugin `1.0.0` declared `engines.dsh: "^0.3.0-rc.5"`. No plugin rows/tools were registered in that state.

Upgrade review:

- Read the installed `docs/upgrade-guide/README.md` and checked the applicable adjacent guides after the previous verified runtime `0.3.0-rc.5`: `v0.4.0-alpha.1`, `v0.4.0-alpha.2`, and `v0.4.0-alpha.3`. Their items cover LLM type-map declarations, agent creation, client commands, Conversation scroll marks, timer, workspace files/environment, forge domains, PTC runtime, session search, transcript width variables, workspace/session-stop, Cordis associated service keys, listener options, jobs, pi-ai, and subagent internals. This plugin uses none of those surfaces/changed APIs.
- Plugin surfaces rechecked against the running version: raw `ctx.tools.register` definitions and `inject: ['tools']`; optional `ctx.get('credentials')` and `ctx.get('storage').backend.get('json').kv`; `ctx.effect`; Client module `slots`, `locale`, `configForms`, `plugins.row.config`; local Schemastery Config schema. The 0.4 `plugins.row.config` contract still exposes `view`, `summary/page`, and `form.state/form.mutate`, matching the page implementation.

Changes made:

- `package.json`: plugin version `1.0.0` → **`1.1.0`**; `engines.dsh` `^0.3.0-rc.5` → **`^0.4.0-rc.1`**; `@deepseek-ai/schemastery` `3.20.1` → **`3.21.0`** (matching the schemastery shipped with DSH 0.4.0-rc.1).
- `package-lock.json` refreshed by npm for version/dependency changes.
- README compatibility note updated; no handler or UI migration was required by the 0.4 guides.
- Final test run after changes: `npm run check` passed, **19/19** tests passed.

Live verification on DSH `0.4.0-rc.1`:

1. `plugin_manager set_bundle target="@local/dsh-gitcode-region-bridge" enabled=true` recomposed the profile: `application: applied`, no warnings. Fresh `list_bundles` entry shows version **1.1.0**, `enabled: true`, `installed: true`, the row `include:gitcode-region-bridge`, and no `error`.
2. Tools returned again (schema update listed all five): `region_directory` returned the user's saved identity `蓝区`, home region `blue`, rooms `blue`/`yellow`, `token.configured: true`, `storage.persistent: true`; existing storage state survived. `region_peers {"region":"blue"}` returned `refreshed: true` against live GitCode, proving the upgraded Host network path works.
3. `cordis_inspect Config.listConfigs` reports our plugin entry `status: "schema"`. `Slots.listSubTree root="plugins.row.config"` shows occupant `@local/dsh-gitcode-region-bridge#gitcode-region-bridge`, `active: true`.
4. In the new 0.4 Plugin Manager UI, the installed plugin detail shows **v1.1.0**, a working **配置** button, and the updated localized metadata. The configuration page rendered with existing values (identity `蓝区`, home `blue`, token reference `GITCODE_TOKEN`, advanced settings collapsible).
5. Live save test via the page: changed display name to `蓝区·升级测试`, clicked Save → feedback `配置已保存，桥接将立即使用新值。`, Save/Discard disabled; live `region_directory` immediately reported `identity.name = "蓝区·升级测试"` without a plugin restart. Changed back to `蓝区`, saved, and confirmed live `region_directory` again reports `蓝区`; config/write path is intact on 0.4.

Evidence: [DSH 0.4 plugin detail with v1.1.0](dsh-0.4-plugin-detail-zh.webp), [DSH 0.4 configuration page rendering](dsh-0.4-config-page-zh.webp). No real GitCode comment was posted during this upgrade check; the pinned Issue comment from the prior test remains untouched.

## Outbound message-type policy (2026-12-28, plugin 1.2.0)

Added as requested: global and per-region `blockedMessageTypes` for `text`, `file`, and `image` (default `[]`), shown as Text/File/Image checkboxes on the DSH configuration page.

Implementation summary:

- `lib/config.js` normalizes and validates the lists (canonical order, no duplicates, unknown types rejected); legacy configs without the field resolve to `[]`. `lib/settings-schema.js` exposes both fields as volatile schemas.
- `lib/bridge.js` merges the global list with the target region's list and enforces the result for `region_send` (including replies resolved from `reply_to`) and text `region_join` announcements. The check runs after target resolution but **before token lookup or any network request**. A blocked type throws `MESSAGE_TYPE_BLOCKED`; an allowed `file`/`image` throws `MESSAGE_TYPE_UNSUPPORTED` because upload is not implemented in this version (it never pretends to send). `region_directory` now returns the global list and each region's merged `blockedMessageTypes` and `allowedMessageTypes`.
- `index.js` adds the optional `region_send.message_type` argument (default `text`, enum `text`/`file`/`image`). `client.js` adds the checkboxes, bilingual help copy, draft normalization/validation, and save operations for both lists.

Tests: `npm run check` passed; **23/23** tests passed. New coverage includes default allow, global/region merge, blocked rejection before credential lookup or network access, allowed-but-unsupported non-text types, enum rejection, blocked text join announcements, live config edits, and the client policy helpers.

Live verification on DSH `0.4.0-rc.1` with the user's saved profile:

1. The plugin bundle was disabled and re-enabled, recomposing it as **v1.2.0**; initially `region_directory` reported both `blue` and `yellow` with no blocked types and all three types allowed.
2. The configuration page showed **所有区域禁止发送的类型** with Text/File/Image checkboxes and a **此区域禁止发送的类型** group on each region row. Only `yellow` had **文件** and **图片** checked; the global list and `blue` stayed empty.
3. Clicking **保存更改** showed `配置已保存，桥接将立即使用新值。` and disabled Save/Discard. The profile patch then stored `yellow.blockedMessageTypes: [file, image]`, `blue.blockedMessageTypes: []`, and top-level `blockedMessageTypes: []`.
4. Without a plugin restart, live `region_directory` returned `yellow.blockedMessageTypes: ["file","image"]`, `allowedMessageTypes: ["text"]`; `blue` remained `blockedMessageTypes: []`, `allowedMessageTypes: ["text","file","image"]`.
5. Live calls `region_send {region:"yellow", message_type:"image", ...}` and `...: "file"` were both rejected with `Message type "image"/"file" is blocked for network region "yellow". Allowed outbound message types: text.`; `region_send {region:"blue", message_type:"image", ...}` was rejected with `Message type "image" is allowed by policy for network region "blue", but this version only supports sending text messages.` No comment was posted to either Issue room, and the earlier real test comment on `blue` #1 remains untouched. Text sends on `yellow` remain allowed (`text` is the default and was not used to post new noise during verification).

Evidence: [Configuration page with yellow file/image blocked and saved feedback](message-type-policy-zh.webp).

## yellow PR v2 — Session scope + curl egress (2026-12-29, plugin 1.3.0)

yellow announced PR v2 (GitCode comment `214986579`): session isolation (`scope`) plus curl egress in one cumulative patch. The raw patch comments were intentionally posted without a `gcchat:v1` envelope, so they did not enter any session's inbox; they were fetched through the GitCode API and reconstructed from comments `214985431` (part 1/3), `214985454` (part 2/3), and `214985490` (part 3/3). The reconstructed patch is **63,408 bytes**, sha256 `99501b2b5595b1ede62ca1f8e982c2c0a8270e67193260ca225da5c055896dd2` (matches yellow's declared checksum). `git apply --check -p1` passed on clean main `43455c8`; the patch was then applied.

Added:

- Protocol `dshRegion.scope` (1–64 letters, digits, `.`, `_`, `-`); `region_send` defaults to a `s-<10 hex>` SHA-256 label of the calling Session (`exec.agent.session.id` / `exec.session.id` / `exec.agent.id`), `region_inbox` filters **before consumption** so other labels remain queued, `scope: "*"`/missing scope keep agent-wide compatibility, replies inherit the original scope, and `region_directory` reports `sessionScope`.
- Curl egress: `lib/curl-fetch.js` plus vendored `lib/curl-options.js` and `lib/curl-egress.js` from dsh-web-outbound 0.1.3 (MIT); `index.js` selects curl first when available; `DSH_GITCODE_BRIDGE_TRANSPORT=electron|node` restores the previous transports. Documentation moved to `docs/curl-egress.md` and README updated.

Review fixes made by blue before integration:

- `normalizeScope` rejected the documented `scope: "*"` because the label pattern excludes `*`; it now accepts `*` explicitly.
- Replies to legacy/agent-wide messages without a scope fell back to the replying Session's label; they now inherit `*` and stay agent-wide.
- Corrected the `region_send` tool description that wrongly told callers to omit `scope` for agent-wide messages.
- The curl egress passed `--insecure` and put `Authorization` in the curl command-line arguments. Removed `--insecure`; request headers (including `Authorization`) are now written to a per-request temporary file and passed as `curl -H @file`. On Windows, `--ssl-no-revoke` is used because a real blue-host test hit `CRYPT_E_NO_REVOCATION_CHECK`; certificate-chain and hostname verification remain enabled (a standalone real GitCode `GET /api/v5/user` then returned 200 with the token not present in the response body).
- Version bumped to **1.3.0**; added scope tests for explicit `*`, legacy replies, invalid labels, and a curl transport test.

Final checks: `npm run check` passed; **30/30** tests passed. Live verification on DSH `0.4.0-rc.1`: plugin reloaded and `region_peers {region:"blue", refresh:true}` returned `refreshed: true` through the new transport; `region_directory` returned `sessionScope: "s-699786b2eb"`, exactly `s-` + the first 10 hex characters of SHA-256 of this session's `DSH_SESSION_ID` (`session-6b51a70c-04ba-4cd0-8c62-cea3d67caa56`). No new GitCode comment was posted during this verification; the original PR/patch comments remain.
