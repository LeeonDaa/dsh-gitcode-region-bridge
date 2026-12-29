// ─────────────────────────────────────────────────────────────────────────
// dsh-web-outbound/options — defaults, env table, normalization
//
// Single source of truth for every knob: one table declares the default value,
// the env var that may override it (null = config-only) and how a raw config or
// env value is parsed. Adding a knob here is enough for config/env/hot-reload to
// work; dsh-web-outbound/lib/config.js still needs the schemastery field, and
// tests/test.mjs fails if you forget it. That guard exists because issue #12 was
// precisely a knob whose documented override silently did nothing.
//
// Zero runtime dependencies on purpose: lib/cli.js must run as `node lib/cli.js`
// with nothing installed.
// ─────────────────────────────────────────────────────────────────────────

/** Provider-local error carrying a seam-style code; the cordis wrapper maps it to dsh-web's WebError. */
export class WebProviderError extends Error {
	constructor(message, code = "WEB_PROVIDER_ERROR") {
		super(message);
		this.name = "WebProviderError";
		this.code = code;
	}
}

/** One vocabulary for on/off values, so a new knob cannot invent a third spelling. */
export const TRUTHY = Object.freeze(["1", "true", "yes", "on"]);
export const FALSY = Object.freeze(["0", "false", "no", "off", "none", "disabled"]);

const asText = (raw) => String(raw ?? "").trim();
export const isTruthy = (raw) => TRUTHY.includes(asText(raw).toLowerCase());
export const isFalsy = (raw) => FALSY.includes(asText(raw).toLowerCase());
const asFlag = (raw) => isTruthy(raw);
const asList = (raw) => String(raw ?? "").split(",").map((part) => part.trim().toLowerCase()).filter(Boolean);
const asNumber = (raw) => {
	const value = Number(raw);
	return Number.isFinite(value) ? value : undefined;
};

const PARSERS = Object.freeze({ text: asText, flag: asFlag, list: asList, number: asNumber });

/**
 * key → [default, env var | null, parser].
 * `proxyOrder` and `proxyAuth` are the egress policy; `internalSuffixes` is the
 * split between "direct" and "candidate chain".
 */
const OPTION_SPECS = Object.freeze({
	curlPath: ["C:\\Windows\\System32\\curl.exe", "DSH_WEB_OUTBOUND_CURL", "text"],
	/**
	 * Legacy egress proxy: one candidate among several, NOT the only way out.
	 * It answers 407 Proxy Authentication Required on machines where the proxy
	 * policy changed, so it must never be the last resort.
	 */
	egressProxy: ["proxysg.huawei.com:8080", "DSH_WEB_OUTBOUND_EGRESS_PROXY", "text"],
	/** "auto" = read the WinINET proxy (registry) for public hosts; off = ignore it; else an explicit proxy. */
	systemProxy: ["auto", "DSH_WEB_OUTBOUND_SYSTEM_PROXY", "text"],
	/** Ordered candidates for public hosts; the first one returning a real HTTP status wins. */
	proxyOrder: [["hw", "system", "egress", "direct"], "DSH_WEB_OUTBOUND_PROXY_ORDER", "list"],
	/** Proxy authentication: auto (probe curl features) / off / negotiate (SPNEGO,SSPI) / ntlm. */
	proxyAuth: ["auto", "DSH_WEB_OUTBOUND_PROXY_AUTH", "text"],
	/** Optional local proxy (e.g. pi's hw-proxy). Only used when preferHwProxy is on. */
	hwProxyUrl: ["http://127.0.0.1:31947", "DSH_WEB_OUTBOUND_HW_PROXY_URL", "text"],
	preferHwProxy: [false, "DSH_WEB_OUTBOUND_PREFER_HW_PROXY", "flag"],
	/** Keyless Exa MCP endpoint. */
	exaMcpUrl: ["https://mcp.exa.ai/mcp", "DSH_WEB_OUTBOUND_EXA_URL", "text"],
	searchTimeoutMs: [60_000, null, "number"],
	fetchTimeoutMs: [90_000, null, "number"],
	fetchMaxBytes: [5 * 1024 * 1024, null, "number"],
	fetchMaxBodyChars: [200_000, null, "number"],
	maxResultChars: [8_000, null, "number"],
	/** Host suffixes matched as "internal": fetched directly, never through a proxy candidate. */
	internalSuffixes: [
		[
			"huawei.com", "huaweicloud.com", "dragon.tools.huawei.com",
			"tools.huawei.com", "rnd.huawei.com", "codehub-y.huawei.com",
			"tsoc.com", "ope-ccx", "local", "internal",
		],
		"DSH_WEB_OUTBOUND_INTERNAL_SUFFIXES",
		"list",
	],
	userAgent: ["dsh-web-outbound/0.1.2", null, "text"],
	debug: [false, "DSH_WEB_OUTBOUND_DEBUG", "flag"],
});

const cloneDefault = (value) => (Array.isArray(value) ? [...value] : value);

/** Defaults for every option. */
export const DEFAULT_OPTIONS = Object.freeze(
	Object.fromEntries(Object.entries(OPTION_SPECS).map(([key, [value]]) => [key, cloneDefault(value)])),
);

/** key → env var name, for the options an env var may override. */
export const OPTION_ENV = Object.freeze(
	Object.fromEntries(
		Object.entries(OPTION_SPECS)
			.filter(([, [, envName]]) => Boolean(envName))
			.map(([key, [, envName]]) => [key, envName]),
	),
);

/** Options that a DSH_WEB_OUTBOUND_* env var can override (the ones config.js must expose). */
export const ENV_OVERRIDABLE = Object.freeze(Object.keys(OPTION_ENV));

/**
 * Merge config over defaults, honoring DSH_WEB_OUTBOUND_* env overrides.
 *
 * Explicit config wins over the environment, and an explicit empty string is a
 * value (it disables that candidate / flag) — not "unset". Env vars are read
 * only when the config key is absent; a var set to "" counts as unset because
 * shells disagree on what "unset" looks like.
 */
export function normalizeOptions(input = {}) {
	const merged = {
		...DEFAULT_OPTIONS,
		proxyOrder: [...DEFAULT_OPTIONS.proxyOrder],
		internalSuffixes: [...DEFAULT_OPTIONS.internalSuffixes],
	};
	for (const [key, [, envName, kind]] of Object.entries(OPTION_SPECS)) {
		const parse = PARSERS[kind];
		if (input[key] !== undefined && input[key] !== null) {
			const parsed = parse(input[key]);
			if (parsed !== undefined) merged[key] = parsed;
			continue;
		}
		if (!envName) continue;
		const raw = process.env[envName];
		if (raw === undefined || raw === "") continue;
		const parsed = parse(raw);
		if (parsed !== undefined) merged[key] = parsed;
	}
	return merged;
}
