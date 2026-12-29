// Copied from dsh-web-outbound 0.1.3 (lib/egress.js, MIT) except for the options
// module import below and TLS flags: --insecure is removed, and Windows uses
// --ssl-no-revoke so Schannel can complete chain verification when revocation
// servers are unreachable. Local deployment patch for this profile: this
// machine has no direct egress and its corporate proxy only authenticates with
// the logon session (SSPI), which the packaged Electron net.fetch does not do.
// ─────────────────────────────────────────────────────────────────────────
// dsh-web-outbound/egress — how a request leaves this machine
//
// One reason to change: the network policy on the other side of the wall.
// Search and fetch (lib/providers.js) ask this module for a response; they do
// not know or care whether it came out of the WinINET system proxy, the legacy
// egress proxy, a local hw-proxy or a direct connection.
//
//   Windows schannel curl.exe → (ordered egress candidates) → target
//     · internal *.huawei.com → direct (schannel trusts Windows store, which
//                                already contains the Huawei root CA)
//     · public hosts          → first candidate that returns a real HTTP status
//                                wins: hw-proxy (opt-in) → WinINET system proxy
//                                → egress proxy → direct
//
// Why a chain instead of one default: no single proxy is "the" public egress on
// every machine. The documented default (proxysg.huawei.com:8080) answers 407
// on some hosts and 200 on others within minutes, and the WinINET system proxy
// is the only working egress on machines whose admin already configured one. A
// candidate that yields `000` (CONNECT refused / no response) is a failure,
// never a result — see classifyCurlResult().
//
// Zero runtime dependencies: Node built-ins plus the system curl.exe.
// ─────────────────────────────────────────────────────────────────────────

import { spawn } from "node:child_process";
import { closeSync, openSync, readFileSync, rmSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_OPTIONS, WebProviderError, isFalsy } from "./curl-options.js";

// ── host classification ───────────────────────────────────────────────────

export function isInternalHostname(rawTarget, suffixes) {
	const host = String(rawTarget || "").split(":")[0].replace(/[\[\]]/g, "").toLowerCase();
	if (!host || host === "localhost") return true;
	// literal IPv4: private ranges are internal
	if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
		return /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) || host === "0.0.0.0";
	}
	for (const suffix of suffixes) {
		const s = suffix.replace(/^\./, "").toLowerCase();
		if (!s) continue;
		if (host === s || host.endsWith("." + s)) return true;
	}
	return false;
}

/** Cheap local probe for a same-machine proxy (never leaves the host). */
export function probeLocalPort(url, timeoutMs = 400) {
	return new Promise((resolve) => {
		let u;
		try { u = new URL(url); } catch { return resolve(false); }
		const sock = connect({ host: "127.0.0.1", port: Number(u.port || 80) });
		let done = false;
		const finish = (ok) => { if (!done) { done = true; sock.destroy(); resolve(ok); } };
		sock.setTimeout(timeoutMs, () => finish(false));
		sock.once("connect", () => finish(true));
		sock.once("error", () => finish(false));
	});
}

// ── WinINET system proxy (the egress this machine already uses) ─────────────
//
// Reading `HKCU\…\Internet Settings` is what makes "works in the browser but
// not in the agent" disappear: the browser uses this proxy, the plugin used a
// hardcoded one. PAC (`AutoConfigURL`) is intentionally not evaluated — we take
// the proxy address when Windows stores one and leave script evaluation to a
// future change.

const WININET_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings";

/** Parse `reg query` output into { proxyEnable, proxyServer, proxyOverride, autoConfigUrl }. */
export function parseWininetProxySettings(regText) {
	const values = {};
	for (const line of String(regText ?? "").split(/\r?\n/)) {
		const match = /^\s+(.+?)\s\s+REG_[A-Z_]+\s+(.*)$/.exec(line);
		if (!match) continue;
		values[match[1].trim()] = match[2].trim();
	}
	return {
		proxyEnable: /^(?:0x)?1$/i.test(String(values.ProxyEnable ?? "").trim()),
		proxyServer: values.ProxyServer ?? "",
		proxyOverride: String(values.ProxyOverride ?? "").split(";").map((item) => item.trim()).filter(Boolean),
		autoConfigUrl: values.AutoConfigURL ?? "",
	};
}

/** Wildcard/suffix match against the WinINET bypass list (ProxyOverride). */
export function wininetBypasses(patterns, hostname) {
	const host = String(hostname ?? "").trim().toLowerCase();
	if (!host) return false;
	for (const raw of patterns ?? []) {
		const pattern = String(raw ?? "").trim().toLowerCase();
		if (!pattern) continue;
		if (pattern === "<local>") {
			// "<local>": hosts without a dot (intranet short names).
			if (!host.includes(".")) return true;
			continue;
		}
		if (!pattern.includes("*")) {
			if (host === pattern || host.endsWith("." + pattern)) return true;
			continue;
		}
		const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
		if (new RegExp("^" + escaped + "$").test(host)) return true;
	}
	return false;
}

/** Pick the ProxyServer entry that applies to this URL: a bare "host:port" or a "http=…;https=…" list. */
function wininetProxyServer(settings, protocol) {
	const raw = String(settings?.proxyServer ?? "").trim();
	if (!raw) return null;
	if (!raw.includes("=")) return normalizeProxyAddress(raw) || null;
	const pairs = new Map();
	for (const chunk of raw.split(";")) {
		const at = chunk.indexOf("=");
		if (at < 0) continue;
		pairs.set(chunk.slice(0, at).trim().toLowerCase(), chunk.slice(at + 1).trim());
	}
	const preferred = protocol === "https:" ? ["https", "http"] : ["http", "https"];
	for (const key of preferred) if (pairs.get(key)) return normalizeProxyAddress(pairs.get(key)) || null;
	for (const [key, value] of pairs) {
		if (key === "socks" || !value) continue; // socks needs a -x scheme we do not build; let the next candidate try
		return normalizeProxyAddress(value) || null;
	}
	return null;
}

/**
 * Resolve the system proxy for one target.
 * Returns { proxy, reason } with reason ∈ configured | bypass | disabled | pac | none.
 */
export function selectWininetProxy(settings, targetUrl) {
	if (!settings) return { proxy: null, reason: "none" };
	if (!settings.proxyEnable) return { proxy: null, reason: "disabled" };
	let url;
	try { url = new URL(String(targetUrl)); } catch { return { proxy: null, reason: "none" }; }
	if (wininetBypasses(settings.proxyOverride, url.hostname)) return { proxy: null, reason: "bypass" };
	const proxy = wininetProxyServer(settings, url.protocol);
	if (proxy) return { proxy, reason: "configured" };
	return { proxy: null, reason: settings.autoConfigUrl ? "pac" : "none" };
}

/** Read the system proxy from the registry (Windows only; null elsewhere or on failure). */
export async function readWininetProxySettings() {
	if (process.platform !== "win32") return null;
	const reg = join(process.env.SystemRoot || "C:\\Windows", "System32", "reg.exe");
	const { stdout } = await runProgram(reg, ["query", WININET_KEY], { timeoutMs: 5_000 });
	return stdout ? parseWininetProxySettings(stdout) : null;
}

/** Normalize a proxy address for comparison and for `-x`: no scheme, no path, lowercase. */
export function normalizeProxyAddress(value) {
	let text = String(value ?? "").trim();
	if (!text) return "";
	text = text.replace(/^[a-z0-9+.-]+:\/\//i, "");
	text = text.replace(/\/.*$/, "");
	return text.toLowerCase();
}

// ── transport (file-redirected stdio: no pipe capture, sandbox-proof) ─────

let tmpCounter = 0;
function tmpFile(prefix) {
	tmpCounter += 1;
	return join(tmpdir(), `dwo-${prefix}-${process.pid}-${Date.now()}-${tmpCounter}.txt`);
}

/**
 * Run a program with stdout/stderr redirected to temp files (never pipes, which
 * a process sandbox may refuse). Both helpers in this module go through here.
 * Returns { exitCode, stdout, stderr }; a program that cannot start settles with
 * exitCode -1 and empty output.
 */
function runProgram(exe, args, { timeoutMs = 10_000, signal } = {}) {
	return new Promise((resolve) => {
		const files = [tmpFile("out"), tmpFile("err")];
		let fds;
		let settled = false;
		const finish = (exitCode) => {
			if (settled) return;
			settled = true;
			for (const fd of fds ?? []) { try { closeSync(fd); } catch {} }
			const [stdout, stderr] = files.map((file) => {
				try { return readFileSync(file, "utf8"); } catch { return ""; }
			});
			for (const file of files) { try { rmSync(file); } catch {} }
			resolve({ exitCode, stdout, stderr });
		};
		try {
			fds = files.map((file) => openSync(file, "w"));
		} catch {
			finish(-1);
			return;
		}
		let child;
		try {
			child = spawn(exe, args, { windowsHide: true, stdio: ["ignore", ...fds], signal });
		} catch {
			finish(-1);
			return;
		}
		const timer = timeoutMs > 0 ? setTimeout(() => { try { child.kill(); } catch {} }, timeoutMs) : null;
		const settle = (code) => {
			if (timer) clearTimeout(timer);
			finish(code === null || code === undefined ? -1 : code);
		};
		child.once("error", () => settle(-1));
		child.once("close", (code) => settle(code));
	});
}

// ── proxy authentication capability probe ─────────────────────────────────
//
// Windows curl builds differ in what they can authenticate a proxy with:
// the 8.21.0 shipped on current machines advertises `SPNEGO SSL SSPI` but NOT
// `NTLM`, and passing `--proxy-ntlm` there is an immediate exit 2 ("the
// installed libcurl version does not support this") — i.e. hardcoding it
// replaces a 407 with a different failure. So the mechanism we pass is derived
// from `curl --version`, and defaults to SPNEGO/SSPI: it authenticates with the
// current Windows logon session, so no credential is stored, typed or logged.

const FEATURE_CACHE = new Map();

/** How long the auth-escalation retry may spend on one candidate that demanded credentials. */
const AUTH_ESCALATION_MS = 20_000;

/** Parse `curl --version` into the feature flags we care about. */
export function parseCurlFeatures(versionText) {
	const line = /^Features:(.*)$/m.exec(String(versionText ?? ""))?.[1] ?? "";
	const tokens = line.trim().toLowerCase().split(/\s+/).filter(Boolean);
	const has = (token) => tokens.includes(token);
	return { ntlm: has("ntlm"), spnego: has("spnego"), sspi: has("sspi") };
}

/** Probe (and cache) the curl binary's features. */
export async function probeCurlFeatures(curlPath) {
	const key = String(curlPath ?? "");
	const cached = FEATURE_CACHE.get(key);
	if (cached) return cached;
	const features = parseCurlFeatures((await runProgram(key, ["--version"], { timeoutMs: 10_000 })).stdout);
	FEATURE_CACHE.set(key, features);
	return features;
}

/**
 * Which proxy authentication mode to use.
 *
 * "auto" only enables what can authenticate without a typed credential, i.e.
 * SPNEGO/SSPI. A build that advertises NTLM but not SSPI cannot borrow the
 * logon session (`-U ":"` would send empty credentials), so auto stays off
 * there; `proxyAuth: "ntlm"` is the explicit way to try it. An explicit mode the
 * binary cannot do degrades instead of failing (see above), and "off" always wins.
 */
export function resolveProxyAuthMode(requested, features) {
	const mode = String(requested ?? "").trim().toLowerCase();
	const negotiate = Boolean(features?.spnego || features?.sspi);
	if (isFalsy(mode)) return "off";
	if (mode === "ntlm") return features?.ntlm ? "ntlm" : (negotiate ? "negotiate" : "off");
	return negotiate ? "negotiate" : "off";
}

/** curl args for a mode. The empty user name is what makes SSPI use the current logon session. */
export function proxyAuthArgs(mode) {
	if (mode === "negotiate") return ["--proxy-negotiate", "-U", ":"];
	if (mode === "ntlm") return ["--proxy-ntlm", "-U", ":"];
	return [];
}

/**
 * Resolved auth plan for one request.
 * `env.curlFeatures` is a test seam: it substitutes the probe result without
 * having to own a curl build that advertises a different feature set.
 */
export async function proxyAuthPlan(env) {
	const requested = env.proxyAuth ?? "auto";
	if (isFalsy(requested)) return { mode: "off", args: [] };
	const features = env.curlFeatures ?? await probeCurlFeatures(env.curlPath);
	const mode = resolveProxyAuthMode(requested, features);
	return { mode, args: proxyAuthArgs(mode) };
}

// ── candidate chain ──────────────────────────────────────────────────────

/** Human-readable candidate label for log lines and aggregated errors. */
export function describeCandidate(candidate) {
	if (!candidate || candidate.kind === "direct" || !candidate.proxy) return "direct";
	return `${candidate.kind}(${candidate.proxy})`;
}

/** Split a hostname-or-URL into the pair the selector needs. */
function splitTarget(target) {
	const text = String(target ?? "");
	try {
		const url = new URL(text);
		return { hostname: url.hostname, protocol: url.protocol };
	} catch {
		return { hostname: text, protocol: "https:" };
	}
}

/**
 * System-proxy resolution: explicit config first, WinINET second.
 * `env.readSystemProxy` is a test seam (same role as `env.curlFeatures`).
 */
async function systemProxyFor(env, hostname, protocol) {
	const configured = String(env.systemProxy ?? "").trim();
	if (!configured || isFalsy(configured)) return { proxy: null, reason: "disabled" };
	if (configured.toLowerCase() !== "auto") return { proxy: normalizeProxyAddress(configured), reason: "configured" };
	const read = env.readSystemProxy ?? readWininetProxySettings;
	let settings = null;
	try { settings = await read(); } catch { settings = null; }
	return selectWininetProxy(settings, `${protocol}//${hostname}/`);
}

/** Candidate resolver per proxyOrder entry; an entry this map does not know is ignored. */
const CANDIDATE_RESOLVERS = Object.freeze({
	hw: async (env) => {
		if (!env.preferHwProxy || !env.hwProxyUrl) return null;
		if (!(await probeLocalPort(env.hwProxyUrl))) return null;
		return { kind: "hw", proxy: String(env.hwProxyUrl).trim() };
	},
	system: async (env, { hostname, protocol }) => {
		const selected = await systemProxyFor(env, hostname, protocol);
		return selected.proxy ? { kind: "system", proxy: selected.proxy } : null;
	},
	egress: async (env) => (env.egressProxy ? { kind: "egress", proxy: env.egressProxy } : null),
	direct: async () => ({ kind: "direct", proxy: null }),
});

/**
 * Ordered egress candidates for a target: for public hosts the configured order
 * (hw / system / egress / direct), deduplicated by address (kind is only a label,
 * so two sources naming the same proxy cost one attempt); internal hosts get
 * exactly one candidate — direct.
 */
export async function proxyCandidates(env, target) {
	const split = splitTarget(target);
	const suffixes = env.internalSuffixes ?? DEFAULT_OPTIONS.internalSuffixes;
	if (isInternalHostname(split.hostname, suffixes)) return [{ kind: "direct", proxy: null }];
	const order = Array.isArray(env.proxyOrder) && env.proxyOrder.length ? env.proxyOrder : DEFAULT_OPTIONS.proxyOrder;
	const candidates = [];
	const seen = new Set();
	for (const rawKind of order) {
		const resolve = CANDIDATE_RESOLVERS[String(rawKind ?? "").trim().toLowerCase()];
		if (!resolve) continue;
		const candidate = await resolve(env, split);
		if (!candidate) continue;
		const key = candidate.proxy ? normalizeProxyAddress(candidate.proxy) : "direct";
		if (!key || seen.has(key)) continue;
		seen.add(key);
		candidates.push(candidate);
	}
	return candidates;
}

// ── attempt classification and failure reporting ───────────────────────────

/** First meaningful line of curl's stderr, collapsed and clipped for an error message. */
function firstLine(text, limit = 200) {
	const line = String(text ?? "").split(/\r?\n/).map((item) => item.trim()).filter(Boolean)[0] ?? "";
	return line.length > limit ? line.slice(0, limit) + "…" : line;
}

/**
 * Classify one curl attempt. Success means the *target* answered: a real HTTP
 * status with curl not reporting a failed transfer.
 *
 * `-w "%{http_code}"` writes "000" when there is no response at all, and a
 * non-empty "000" is truthy — which is exactly how a 407 on the CONNECT tunnel
 * used to be mistaken for a good response, short-circuiting every fallback.
 * So: 000 is never a result.
 *
 * A 407 only counts as "proxy wants credentials" when the proxy is the one
 * talking: either it refused the tunnel (status arrives on `http_connect`) or no
 * tunnel was built at all (`http_connect` 000, plain-HTTP request). A 407 behind
 * an established tunnel came from the target and is a normal result.
 */
export function classifyCurlResult(res, { viaProxy = true } = {}) {
	const status = Number(res?.httpCode) || 0;
	const connect = Number(res?.connectCode) || 0;
	const exitCode = Number(res?.exitCode ?? -1);
	// curl's own stderr line already says "curl: (7) …", so prefer it over
	// restating the exit code; fall back to the code when there is no message.
	const detail = firstLine(res?.stderr) || `curl exit ${exitCode}`;
	const suffix = ` (${detail})`;
	const tunnelRefused = connect >= 400 && connect <= 599;
	const proxyChallenged = viaProxy && connect === 0 && status === 407;
	const proxyStatus = tunnelRefused ? connect : (proxyChallenged ? 407 : 0);
	if (proxyStatus) {
		return {
			ok: false,
			kind: proxyStatus === 407 ? "proxy-auth" : "proxy-unavailable",
			status: proxyStatus,
			reason: `proxy replied ${proxyStatus}${suffix}`,
		};
	}
	if (status >= 100 && status <= 599 && (exitCode === 0 || exitCode === 63)) {
		// 63 = CURLE_FILESIZE_EXCEEDED: the transfer was cut on purpose by --max-filesize.
		return { ok: true, kind: "response", status, reason: `HTTP ${status}` };
	}
	if (status >= 100 && status <= 599) {
		return { ok: false, kind: "incomplete", status, reason: `HTTP ${status} but the transfer did not finish${suffix}` };
	}
	return { ok: false, kind: "no-response", status: 0, reason: `no response${suffix}` };
}

/** Aggregated failure code: authentication problems are actionable, so they win. */
function egressFailureCode(failures) {
	if (failures.some((failure) => failure.kind === "proxy-auth")) return "WEB_PROXY_AUTH_REQUIRED";
	if (failures.length > 0 && failures.every((failure) => failure.kind === "proxy-unavailable")) return "WEB_PROXY_UNAVAILABLE";
	return "WEB_PROVIDER_ERROR";
}

/** Name every candidate and why it failed; a generic "network failure" is what made the last incident expensive. */
function describeEgressFailure(url, failures, plan) {
	let host = String(url ?? "");
	try { host = new URL(host).hostname; } catch {}
	const parts = [`egress failed for ${host}: ${failures.map((failure) => `${failure.candidate} → ${failure.reason}`).join("; ")}`];
	if (failures.some((failure) => failure.kind === "proxy-auth")) {
		const used = plan.args.length ? plan.args.filter((arg) => arg.startsWith("--")).join(" ") : "none";
		parts.push(`proxy authentication did not pass (proxyAuth=${plan.mode}, curl auth args=${used}); set DSH_WEB_OUTBOUND_PROXY_AUTH (off|negotiate|ntlm) or DSH_WEB_OUTBOUND_PROXY_ORDER to pick another egress`);
	}
	return parts.join(" | ");
}

/**
 * Run the same curl args once per candidate until one returns a usable result.
 * Returns curl's result plus `via`, the label of the candidate that answered.
 *
 * Proxy authentication is escalated lazily: the first attempt on a candidate
 * carries no auth args, so a keyless proxy costs exactly one request, and a
 * proxy that challenges answers fast with 407. Only then do we retry *that
 * same candidate* with the probe-approved mechanism. Always-on auth args were
 * measured to stall a keyless proxy for the whole connect timeout while the
 * negotiation finds no ticket, which turns a working egress into a slow one.
 */
export async function withProxyFallback(env, url, buildArgs, { timeoutMs, bodyFile, signal, onRoute }) {
	const candidates = await proxyCandidates(env, url);
	const chain = candidates.length ? candidates : [{ kind: "direct", proxy: null }];
	const plan = await proxyAuthPlan(env);
	// Give each attempt what is left of the caller's budget (floor 5s) instead of an
	// equal share: a single working-but-slow egress must still be able to use the
	// whole budget, which is what one candidate alone always did. `capMs` bounds one
	// attempt (the auth escalation) so a stalling handshake cannot eat the chain.
	const deadline = Date.now() + timeoutMs;
	const attempt = async (candidate, label, authArgs, capMs = Infinity) => {
		const budgetMs = Math.min(capMs, Math.max(5_000, deadline - Date.now()));
		// Direct really means direct: without --noproxy, curl would still honor
		// http_proxy/NO_PROXY from the environment (or WinINET on some builds).
		// A configured candidate is the opposite case: an ambient NO_PROXY must not
		// silently turn it into a direct request, so the bypass list is cleared.
		const proxyArgs = candidate.proxy
			? ["-x", candidate.proxy, "--noproxy", "", ...authArgs]
			: ["--noproxy", "*"];
		const finalArgs = [
			"--silent", "--show-error", "--compressed",
			...(process.platform === "win32" ? ["--ssl-no-revoke"] : []),
			"--connect-timeout", String(Math.min(15, Math.max(3, Math.ceil(budgetMs / 1000)))),
			"--max-time", String(Math.ceil(budgetMs / 1000)),
			"--user-agent", env.userAgent,
			...buildArgs(proxyArgs),
			"-o", bodyFile, "-w", "%{http_code} %{http_connect} %{url_effective}", url,
		];
		const { exitCode, stdout, stderr } = await runProgram(env.curlPath, finalArgs, { timeoutMs: budgetMs + 5_000, signal });
		const [httpCode = "", connectCode = "", ...rest] = stdout.trim().split(/\s+/).filter(Boolean);
		const res = { exitCode, httpCode, connectCode, urlEffective: rest.join(" "), stderr: stderr.slice(0, 800) };
		const verdict = classifyCurlResult(res, { viaProxy: Boolean(candidate.proxy) });
		onRoute?.({
			candidate: label,
			ok: verdict.ok,
			status: verdict.status,
			reason: verdict.reason,
			mode: authArgs.length ? plan.mode : "off",
			url,
		});
		return { res, verdict };
	};
	const failures = [];
	for (const candidate of chain) {
		const label = describeCandidate(candidate);
		let { res, verdict } = await attempt(candidate, label, []);
		if (!verdict.ok && verdict.kind === "proxy-auth" && plan.args.length) {
			const challenged = verdict.reason;
			const escalated = await attempt(candidate, label, plan.args, AUTH_ESCALATION_MS);
			res = escalated.res;
			verdict = escalated.verdict.ok
				? escalated.verdict
				: { ...escalated.verdict, reason: `${challenged}; retried with ${plan.mode} → ${escalated.verdict.reason}` };
		}
		if (verdict.ok) return { ...res, via: label };
		failures.push({ candidate: label, ...verdict });
	}
	throw new WebProviderError(describeEgressFailure(url, failures, plan), egressFailureCode(failures));
}
