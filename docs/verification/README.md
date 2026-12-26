# Verification record

Date: 2026-12-26 (Asia/Shanghai). Runtime: DSH `0.3.0-rc.5`, Windows Desktop.

## Automated tests

`npm test` in `dsh-gitcode-region-bridge` passed **15/15** tests using Node `v24.15.0` and an in-process GitCode-compatible HTTP server. `npm run check` passed (including `client.js` and `lib/settings-schema.js`), all JSON files and the SVG parsed, and `npm pack --dry-run` listed the expected runtime/documentation files (tests excluded).

Covered: config/room parsing; `gcchat:v1` + `dshRegion` round trip and ChatBridge-only fallback; two-agent cross-region directed and broadcast flow; join dedupe and region-local peer discovery; inferred reply routing; overlap dedupe; the `scanLimited` warning when the first window is full; multi-page incremental polling and pending queue drain; persistence of cursor, pending queue, peers, and routing index across restart; missing/incorrect token and missing room; argument/size/self-address errors; read retry on 429, no retry on ambiguous POST; no token value in errors; Schemastery Config exposes every field as volatile and resolves handles; live config edits (identity, regions, API URL, tuning) take effect in the running bridge without losing state; Client draft helpers, duplicate/invalid-field validation, settings operations, and complete zh/en dictionary coverage.

## Installed DSH Desktop exercise (initial revision)

The bundle was installed with `plugin_manager install_bundle` (`application: applied`, no warnings) and is linked into the desktop profile. Its five tools were callable directly in the live session.

To exercise the real DSH tool pipeline without using a real credential or writing to a third-party GitCode room, the bundle's `cordis.patch.yml` was temporarily pointed at an in-process/localhost GitCode-compatible server. The plugin loaded `tokenEnv: OS` from DSH's environment layer (the local server's dummy bearer value was `Windows_NT`). The server implemented authenticated Issue comment GET/POST plus admin-only test injection.

Observed live flow:

1. `region_directory` returned identity `live-dsh`, home region `internal`, two configured rooms, `token.configured: true`, `storage.persistent: true`.
2. `region_join` posted comment `1000` to the `internal` room through DSH's Electron `net.fetch`.
3. An external-room join comment (`1001`) from a simulated `remote-external` agent was discovered by `region_peers {region:"external"}`.
4. `region_send {region:"external", to:"remote-external", ...}` posted comment `1002`.
5. A simulated targeted reply (`1003`) to `internal` was delivered by `region_inbox` with matching `replyTo` and `threadId`; a repeated poll was incremental and delivered zero duplicates.
6. `region_send {reply_to:"<1003 message id>", ...}` automatically routed to the original sender's home region `external` and posted comment `1004`.
7. After toggling the plugin off and on, `region_directory` and `region_inbox` showed the persisted cursor/join/peer state and delivered no duplicates.

Afterwards the bundle config was restored to the clean default (empty `regions`, `tokenEnv: GITCODE_TOKEN`), the plugin was re-enabled, and the plugin's local DSH storage unit created during the exercise (containing only test data) was removed after disabling the plugin. The final live `region_directory` returned the default generated identity, no regions, and token not configured.

**Not exercised with real GitCode:** no real GitCode token was available. The live exercise used a protocol-compatible localhost server. Real GitCode REST behavior is based on the reference project's recorded verification (2026-08-17); see the plugin README.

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

`npm run check` and all **15/15** tests passed after this polish (including the dictionary coverage test), the plugin was recomposed, and the live `region_directory` still returned the default identity/empty regions with persistent storage. The screenshots listed above were captured before this final polish, so they do not show the new required asterisks/note or the Advanced warning marker, and the ≤720 px layout was not visually inspected. During an attempted final recapture, the desktop user became active in the app; CUA actions were stopped immediately to avoid disturbing their input. For the same reason, the below-fold Configure control was confirmed by the accessibility tree and an actual click but is not visible in the top-of-page bundle detail screenshot. Current state: plugin active with saved default-equivalent values and no regions, original Chinese / System appearance, Settings closed.
