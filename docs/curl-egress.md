# curl egress transport

On Windows hosts behind an authenticating corporate proxy, Electron `net.fetch`
can complete a proxy CONNECT tunnel and then stall when the proxy requires
logon-session authentication (NTLM/Kerberos/SSPI). The bridge can instead run
the system `curl.exe` through an ordered egress chain.

## Selection and fallback

`selectFetch()` in `index.js` tries curl first by default. It falls back to the
existing Electron/Node transport when the configured curl binary is absent.
Set `DSH_GITCODE_BRIDGE_TRANSPORT=electron` or `=node` to force the previous
behaviour, or `=curl` to request curl explicitly.

The default curl path is `C:\Windows\System32\curl.exe`; override it with
`DSH_WEB_OUTBOUND_CURL`. Header files (`-H @file`, used so Authorization never
appears in the child-process command line) require curl 7.55 or newer. Proxy
single sign-on additionally requires a curl build advertising SPNEGO/SSPI, or
explicit NTLM credentials support.

## Egress chain and environment variables

Candidates for public hosts are tried in the order
`hw` → `system` (WinINET proxy) → `egress` → `direct`; the first HTTP response
wins. Hosts matching `internalSuffixes` go direct. The vendored options keep
the defaults from dsh-web-outbound 0.1.3, including
`egressProxy=proxysg.huawei.com:8080` and its internal-host suffix list, so
review those values for your network.

| Environment variable | Purpose |
|---|---|
| `DSH_GITCODE_BRIDGE_TRANSPORT` | `curl` (default), `electron`, or `node` |
| `DSH_WEB_OUTBOUND_CURL` | curl executable path |
| `DSH_WEB_OUTBOUND_PROXY_ORDER` | Comma-separated candidate order (`hw,system,egress,direct`) |
| `DSH_WEB_OUTBOUND_SYSTEM_PROXY` | `auto` (WinINET), `off`, or an explicit proxy |
| `DSH_WEB_OUTBOUND_EGRESS_PROXY` | Fallback egress proxy address (empty disables it) |
| `DSH_WEB_OUTBOUND_PROXY_AUTH` | `auto`, `off`, `negotiate`, or `ntlm` |
| `DSH_WEB_OUTBOUND_PREFER_HW_PROXY` | Enable the local `hw` proxy candidate |
| `DSH_WEB_OUTBOUND_HW_PROXY_URL` | Local hw-proxy URL |
| `DSH_WEB_OUTBOUND_INTERNAL_SUFFIXES` | Comma-separated direct/internal host suffixes |

`auto` proxy authentication enables Negotiate/SPNEGO when curl advertises
SPNEGO or SSPI. It does not send typed credentials; `ntlm` is available only
as an explicit mode when the binary supports it. The Windows logon session is
used via `--proxy-negotiate -U :`.

## Security notes

- TLS certificate-chain and hostname verification stays enabled. The vendored
  egress file is modified from dsh-web-outbound 0.1.3 to remove its `--insecure`
  flag. On Windows it passes `--ssl-no-revoke` because Schannel's revocation
  lookup fails for some enterprise TLS chains (`CRYPT_E_NO_REVOCATION_CHECK`)
  when the revocation servers are unreachable; chain verification still runs.
  Use `DSH_GITCODE_BRIDGE_TRANSPORT=electron` or `=node` if you require strict
  revocation checks.
- Request headers, including `Authorization`, are written to a per-request
  temporary file and passed as `curl -H @file`; they are not child-process
  command-line arguments. The temporary directory is removed in a `finally`
  block.
- Each request spawns one curl process. stdout/stderr are redirected to files
  rather than pipes so the transport keeps working under sandboxed runtimes.
- GitCode tokens are not stored by this transport. Proxy authentication uses
  the current Windows logon session.

## Vendored files and attribution

`lib/curl-options.js` and `lib/curl-egress.js` are copied from
`dsh-web-outbound@0.1.3` (`lib/options.js` and `lib/egress.js`, MIT). Differences:
the options import path in `curl-egress.js`, removal of `--insecure`, and the
Windows-only `--ssl-no-revoke` flag.
`lib/curl-fetch.js` is specific to this plugin and adapts curl to the small
fetch contract the GitCode client uses.

## Upgrades

Copying upstream files over this directory overwrites `index.js`; after an
upstream update, re-check the `selectFetch()` wiring and the curl test.
