/**
 * Shared plugin configuration for the context pair.
 *
 * A key mirrors the thing that changes it: the command path where one exists — `/handoff budget summary`
 * writes `handoffBudgetSummaryTokens` — and otherwise the settings card, which is the only writer of the
 * two capability switches (`memoryEnabled`, `autolearnEnabled`; dsh has no `/memory on|off`). The card,
 * the command and the stored profile then spell one fact one way.
 *
 * Renaming one of these keys is a breaking change rather than a rename: the platform persists them
 * into each profile's own `cordis.patch.yml`, this repo cannot rewrite that file, and the type check
 * below throws on a key it does not know. The seven renames landed 2026-10-05 with no compatibility
 * reader on purpose — an alias nothing can retire is worse than a loud apply-time failure.
 */

import {
	DEFAULT_HANDOFF_SUMMARY_TOKENS,
	MAX_HANDOFF_RECENT_TOKENS,
	MAX_HANDOFF_SUMMARY_TOKENS,
	MIN_HANDOFF_RECENT_TOKENS,
	MIN_HANDOFF_SUMMARY_TOKENS,
} from "./limits.js";
import { MAX_THRESHOLD_RATIO, MIN_THRESHOLD_RATIO } from "./limits.js";
import { CORE_MEMORY_CHARS, MAX_CORE_CHARS_LIMIT, MAX_MEMORY_CHARS, MAX_MEMORY_CHARS_LIMIT, MIN_CORE_CHARS, MIN_MEMORY_CHARS } from "./project-state.js";
import { type ThresholdSpec, parseThresholdSpec, thresholdSpecHelp } from "./threshold-spec.js";

/** Who may create a task and what may change its status; the enum behind `taskMode`. */
export type TaskMode = "assisted" | "delegated" | "manual";

export interface PluginConfig {
	/** Write the per-session archive (session.jsonl / session.md / INDEX.md) on turns and settles. Explicit commands still work when false. */
	archiveEnabled: boolean;
	/** Days without activity before a session counts as settled; a handoff continuation with no human turn older than this is called abandoned. */
	sessionSettledDays: number;
	/** Run the automatic consolidation pass after turns settle. Commands still work when false. */
	memoryEnabled: boolean;
	/** User turns accumulated before an automatic consolidation pass. */
	consolidateTurns: number;
	/** Minimum wall-clock gap between automatic consolidation passes. */
	consolidateIntervalMs: number;
	/** Suppress an almost-immediate duplicate forced pass. */
	forceDedupeMs: number;
	/** Output cap for every auxiliary model call (consolidation, autolearn). */
	maxTokens: number;
	/** Output cap for auxiliary passes whose answer can need more room than `maxTokens`. */
	maxOutputTokens: number;
	/** Cap on the rendered memory document, in characters; an over-cap memory is cut on a line boundary and marked. */
	maxMemoryChars: number;
	/**
	 * Character budget of the injected core view (Batch AD3). In an operation-log store the core view is
	 * rendered and validated against this cap and injected; the archive view has no render cap. The
	 * legacy whole-document store keeps `maxMemoryChars` as its read and render protection.
	 */
	coreChars: number;
	/**
	 * Write memory journal records in the v1 operation-log shape (Batch AD1). Default off: the write
	 * path keeps appending legacy whole-document `replace` records. The read path always understands
	 * v1, and once a journal holds any v1 record a legacy whole-document write is refused.
	 */
	memoryOpLog: boolean;
	/**
	 * How a task may come into existence, and what may change its status.
	 *
	 * `assisted` (the default) and `manual` both refuse a bare slug that names no existing task, so
	 * creating one always carries the user's confirmation; `delegated` accepts the bare slug as the
	 * declaration and creates the file. Status: `manual` never derives a status from age, the other
	 * two do, and only `delegated` auto-archives a task that has been dormant past its horizon.
	 */
	taskMode: TaskMode;
	/** Optional auxiliary-call route override; must be set together with `model`. */
	provider: string;
	/** Optional auxiliary-call route override; must be set together with `provider`. */
	model: string;
	/** Run the low-frequency autolearn (skill distillation) pass after turns settle. */
	autolearnEnabled: boolean;
	/** Accumulated user turns before an automatic autolearn pass. */
	autolearnTurns: number;
	/** Minimum wall-clock gap between automatic autolearn passes. */
	autolearnIntervalMs: number;
	/** Move a learned skill whose cited files are all gone out of the harness's view; runs before the pass, and without it. */
	autolearnExpireSkills: boolean;
	/** Start an automatic handoff when a top-level session approaches its context limit. */
	handoffEnabled: boolean;
	/**
	 * Where the handoff trigger sits — the one fact `/handoff threshold`, the settings card and the
	 * stored profile have to agree on. The stored value is a string (`auto`, `0.4`/`40`/`40%`, or a
	 * token count such as `400k`); {@link parseThresholdSpec} is its only reader, so a fraction that is
	 * out of range stays a refusal instead of silently becoming a count.
	 */
	handoffThreshold: ThresholdSpec;
	/** Adaptive mode: the trigger request the pass reports (no model call reads it). */
	handoffBudgetSummaryTokens: number;
	/** Recent conversation tokens carried into the continuation verbatim (0 = no verbatim tail). */
	handoffBudgetRecentTokens: number;
	/** Automatic handoff when the last assistant message is a question: "defer" waits for the answer, "wait" hands off and carries the question into the continuation. */
	handoffPendingQuestion: "defer" | "wait";
	/** Handoff scaffolding language: "auto" follows the conversation, otherwise "zh" or "en". */
	handoffLang: "auto" | "zh" | "en";
	/**
	 * Archive (dsh's "hide from the workspace list") the session a handoff replaced, after stopping
	 * whatever still runs in it. On by default because a handoff *forks*: the replaced session stays
	 * live and, being active, sorts above its own continuation. Off leaves both sessions visible and
	 * touches none of the old session's running work.
	 */
	handoffRetireReplaced: boolean;
}

export const DEFAULT_CONFIG: PluginConfig = {
	archiveEnabled: true,
	sessionSettledDays: 7,
	memoryEnabled: true,
	consolidateTurns: 6,
	consolidateIntervalMs: 5 * 60 * 1000,
	forceDedupeMs: 15 * 1000,
	maxTokens: 8192,
	maxOutputTokens: 32_768,
	maxMemoryChars: MAX_MEMORY_CHARS,
	coreChars: CORE_MEMORY_CHARS,
	memoryOpLog: false,
	taskMode: "assisted",
	provider: "",
	model: "",
	autolearnEnabled: true,
	autolearnTurns: 20,
	autolearnIntervalMs: 30 * 60 * 1000,
	autolearnExpireSkills: true,
	handoffEnabled: true,
	handoffThreshold: { mode: "auto" },
	handoffBudgetSummaryTokens: DEFAULT_HANDOFF_SUMMARY_TOKENS,
	handoffBudgetRecentTokens: 20_000,
	handoffPendingQuestion: "defer",
	handoffLang: "auto",
	handoffRetireReplaced: true,
};

const CONFIG_KEYS = new Set(Object.keys(DEFAULT_CONFIG));

/**
 * Brand of cosmokit's live config reference, taken from the global symbol registry.
 *
 * schemastery resolves a `volatile` settings field to such a reference instead of the value, and
 * cosmokit brands it with a well-known `Symbol.for(...)` so copies of the library that do not share a
 * module instance still recognize it. Reading through that same global symbol keeps this package's
 * runtime dependency surface unchanged (`schemastery` only).
 */
const VOLATILE_WRITE = Symbol.for("cosmokit.volatile.write");

/** Follow a schemastery `volatile` settings field to its current value; plain values pass through. */
function fieldValue<T>(value: T): T {
	if (typeof value !== "object" || value === null || !(VOLATILE_WRITE in value)) return value;
	const read = (value as { get?: () => unknown }).get;
	return (typeof read === "function" ? read.call(value) : value) as T;
}

/** Validate one raw cordis config object and apply defaults. Throws on unknown keys or bad types. */
export function resolvePluginConfig(raw: unknown): PluginConfig {
	if (raw === undefined || raw === null) return { ...DEFAULT_CONFIG };
	if (typeof raw !== "object" || Array.isArray(raw)) throw new Error("dsh-project-context: config must be an object");

	// The owner entry's config arrives *resolved*, and every field of PluginSettingsSchema is marked
	// volatile so the Host projects a form for it — which makes schemastery hand those fields over as
	// live references rather than values. Follow each one; the reference's value is re-read on every
	// call, so a later settings write is visible without the entry restarting.
	const input = Object.fromEntries(
		Object.entries(raw as Record<string, unknown>).map(([key, value]) => [key, fieldValue(value)]),
	);
	for (const key of Object.keys(input)) {
		if (!CONFIG_KEYS.has(key)) throw new Error(`dsh-project-context: unknown config key "${key}"`);
	}

	const positive = (name: keyof PluginConfig, fallback: number, min: number): number => {
		const value = input[name];
		if (value === undefined) return fallback;
		if (typeof value !== "number" || !Number.isFinite(value) || value < min) {
			throw new Error(`dsh-project-context: ${name} must be a number >= ${min}`);
		}
		return Math.round(value);
	};

	const string = (name: keyof PluginConfig, fallback: string): string => {
		const value = input[name];
		if (value === undefined) return fallback;
		if (typeof value !== "string") throw new Error(`dsh-project-context: ${name} must be a string`);
		return value;
	};

	const boolean = (name: keyof PluginConfig, fallback: boolean): boolean => {
		const value = input[name];
		if (value === undefined) return fallback;
		if (typeof value !== "boolean") throw new Error(`dsh-project-context: ${name} must be a boolean`);
		return value;
	};

	// The merged threshold is stored as a string and parsed by the one reader, so the accepted
	// spellings cannot drift between the profile, the card and the command.
	const threshold = (name: keyof PluginConfig, fallback: ThresholdSpec): ThresholdSpec => {
		const value = input[name];
		if (value === undefined) return fallback;
		// A resolved config is a legal input to this reader — `publishProjectContextSettings` re-resolves the
		// config the entry was applied with — so a spec that is already parsed is returned as it is rather
		// than sent through the string reader and rejected for not being a string.
		if (typeof value === "object" && value !== null && "mode" in value) {
			const spec = value as ThresholdSpec;
			if (spec.mode === "auto") return { mode: "auto" };
			if (spec.mode === "ratio" && typeof spec.ratio === "number" && spec.ratio >= MIN_THRESHOLD_RATIO && spec.ratio <= MAX_THRESHOLD_RATIO) {
				return { mode: "ratio", ratio: spec.ratio };
			}
			if (spec.mode === "tokens" && Number.isSafeInteger(spec.tokens) && spec.tokens >= 1) return { mode: "tokens", tokens: spec.tokens };
			throw new Error(`dsh-project-context: ${name} must be ${thresholdSpecHelp()} (got ${JSON.stringify(value)})`);
		}
		if (typeof value !== "string") throw new Error(`dsh-project-context: ${name} must be ${thresholdSpecHelp()}`);
		const spec = parseThresholdSpec(value);
		if (spec === undefined) throw new Error(`dsh-project-context: ${name} must be ${thresholdSpecHelp()} (got ${JSON.stringify(value)})`);
		return spec;
	};

	const bounded = (name: keyof PluginConfig, fallback: number, min: number, max: number): number => {
		const value = input[name];
		if (value === undefined) return fallback;
		if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
			throw new Error(`dsh-project-context: ${name} must be a number between ${min} and ${max}`);
		}
		return Math.round(value);
	};

	const pendingQuestion = input.handoffPendingQuestion;
	if (pendingQuestion !== undefined && pendingQuestion !== "defer" && pendingQuestion !== "wait") {
		throw new Error('dsh-project-context: handoffPendingQuestion must be "defer" or "wait"');
	}

	const taskMode = input.taskMode;
	if (taskMode !== undefined && taskMode !== "assisted" && taskMode !== "delegated" && taskMode !== "manual") {
		throw new Error('dsh-project-context: taskMode must be "assisted", "delegated", or "manual"');
	}

	const handoffLang = input.handoffLang;
	if (handoffLang !== undefined && handoffLang !== "auto" && handoffLang !== "zh" && handoffLang !== "en") {
		throw new Error('dsh-project-context: handoffLang must be "auto", "zh", or "en"');
	}

	const provider = string("provider", DEFAULT_CONFIG.provider);
	const model = string("model", DEFAULT_CONFIG.model);
	if ((provider.length === 0) !== (model.length === 0)) {
		throw new Error("dsh-project-context: provider and model must be set together");
	}

	return {
		archiveEnabled: boolean("archiveEnabled", DEFAULT_CONFIG.archiveEnabled),
		memoryEnabled: boolean("memoryEnabled", DEFAULT_CONFIG.memoryEnabled),
		consolidateTurns: positive("consolidateTurns", DEFAULT_CONFIG.consolidateTurns, 1),
		consolidateIntervalMs: positive("consolidateIntervalMs", DEFAULT_CONFIG.consolidateIntervalMs, 1000),
		forceDedupeMs: positive("forceDedupeMs", DEFAULT_CONFIG.forceDedupeMs, 0),
		maxTokens: positive("maxTokens", DEFAULT_CONFIG.maxTokens, 256),
		maxOutputTokens: positive("maxOutputTokens", DEFAULT_CONFIG.maxOutputTokens, 256),
		maxMemoryChars: bounded("maxMemoryChars", DEFAULT_CONFIG.maxMemoryChars, MIN_MEMORY_CHARS, MAX_MEMORY_CHARS_LIMIT),
		coreChars: bounded("coreChars", DEFAULT_CONFIG.coreChars, MIN_CORE_CHARS, MAX_CORE_CHARS_LIMIT),
		memoryOpLog: boolean("memoryOpLog", DEFAULT_CONFIG.memoryOpLog),
		sessionSettledDays: bounded("sessionSettledDays", DEFAULT_CONFIG.sessionSettledDays, 1, 365),
		taskMode: taskMode ?? DEFAULT_CONFIG.taskMode,
		provider,
		model,
		autolearnEnabled: boolean("autolearnEnabled", DEFAULT_CONFIG.autolearnEnabled),
		autolearnTurns: positive("autolearnTurns", DEFAULT_CONFIG.autolearnTurns, 1),
		autolearnIntervalMs: positive("autolearnIntervalMs", DEFAULT_CONFIG.autolearnIntervalMs, 1000),
		autolearnExpireSkills: boolean("autolearnExpireSkills", DEFAULT_CONFIG.autolearnExpireSkills),
		handoffEnabled: boolean("handoffEnabled", DEFAULT_CONFIG.handoffEnabled),
		handoffThreshold: threshold("handoffThreshold", DEFAULT_CONFIG.handoffThreshold),
		handoffBudgetSummaryTokens: bounded("handoffBudgetSummaryTokens", DEFAULT_CONFIG.handoffBudgetSummaryTokens, MIN_HANDOFF_SUMMARY_TOKENS, MAX_HANDOFF_SUMMARY_TOKENS),
		handoffBudgetRecentTokens: bounded("handoffBudgetRecentTokens", DEFAULT_CONFIG.handoffBudgetRecentTokens, MIN_HANDOFF_RECENT_TOKENS, MAX_HANDOFF_RECENT_TOKENS),
		handoffPendingQuestion: pendingQuestion ?? DEFAULT_CONFIG.handoffPendingQuestion,
		handoffLang: handoffLang ?? DEFAULT_CONFIG.handoffLang,
		handoffRetireReplaced: boolean("handoffRetireReplaced", DEFAULT_CONFIG.handoffRetireReplaced),
	};
}

/**
 * The four settings cards' key sets, one per owning entry.
 *
 * Each entry exports its own `Config` schema, so the Host projects one form per entry and a save lands in
 * that entry's own fiber. A resolver therefore accepts only its own keys: a key that belongs to another
 * card is a mistake to name loudly (with the card it belongs to), not to ignore — silently accepting it
 * would make a mis-placed profile line look applied while nothing reads it.
 */
export const SHARED_KEYS = [
	"archiveEnabled",
	"sessionSettledDays",
	"forceDedupeMs",
	"maxTokens",
	"maxOutputTokens",
	"maxMemoryChars",
	"coreChars",
	"taskMode",
	"provider",
	"model",
	"handoffLang",
] as const;

export const MEMORY_KEYS = ["memoryEnabled", "consolidateTurns", "consolidateIntervalMs", "memoryOpLog"] as const;

export const AUTOLEARN_KEYS = ["autolearnEnabled", "autolearnExpireSkills", "autolearnTurns", "autolearnIntervalMs"] as const;

export const HANDOFF_KEYS = [
	"handoffEnabled",
	"handoffThreshold",
	"handoffBudgetSummaryTokens",
	"handoffBudgetRecentTokens",
	"handoffPendingQuestion",
	"handoffRetireReplaced",
] as const;

/** Which card owns a key, for the error a mis-placed key earns. */
const CARD_OF_KEY: Readonly<Record<string, string>> = Object.fromEntries([
	...SHARED_KEYS.map((key) => [key, "project-context (shared/archive card)"]),
	...MEMORY_KEYS.map((key) => [key, "project-memory (memory card)"]),
	...AUTOLEARN_KEYS.map((key) => [key, "project-autolearn (skills card)"]),
	...HANDOFF_KEYS.map((key) => [key, "project-handoff (handoff card)"]),
]);

/**
 * Resolve the keys of one card, rejecting any key another card owns.
 *
 * The returned object carries the whole `PluginConfig` shape so callers keep one type, but only this
 * card's keys come from `raw`; the rest are this card's defaults. A caller that reads a key it does not
 * own therefore reads a default, which is why every reader goes through `withShared` for the shared ten
 * rather than through its own entry.
 * @param raw - the entry's config, resolved or live-referenced.
 * @param keys - the keys this card owns.
 * @param card - the card's name, used in the rejection message.
 * @returns the card's keys, filled from `raw` where present and from `DEFAULT_CONFIG` otherwise.
 */
function resolveCard(raw: unknown, keys: readonly string[], card: string): PluginConfig {
	if (raw === undefined || raw === null) return { ...DEFAULT_CONFIG };
	if (typeof raw !== "object" || Array.isArray(raw)) throw new Error("dsh-project-context: config must be an object");
	const input = Object.fromEntries(
		Object.entries(raw as Record<string, unknown>).map(([key, value]) => [key, fieldValue(value)]),
	);
	const owned = new Set(keys);
	for (const key of Object.keys(input)) {
		if (owned.has(key)) continue;
		const owner = CARD_OF_KEY[key];
		if (owner === undefined) throw new Error(`dsh-project-context: unknown config key "${key}"`);
		throw new Error(`dsh-project-context: config key "${key}" belongs to the ${owner}, not to ${card}`);
	}
	return { ...DEFAULT_CONFIG, ...pickCard(input, keys) };
}

/** Read this card's keys out of an already-validated input map. */
function pickCard(input: Record<string, unknown>, keys: readonly string[]): Partial<PluginConfig> {
	const out: Partial<PluginConfig> = {};
	for (const key of keys) {
		const value = input[key];
		if (value === undefined) continue;
		(out as Record<string, unknown>)[key] = validateOne(key, value);
	}
	// `provider`/`model` are a pair across the whole config, not a per-key rule: validating them one key
	// at a time would reject every legal half (`{provider}` alone reads as a broken pair). The pairing
	// runs here, only for the card that owns both, and only when the card actually names either of them.
	if (keys.includes("provider")) {
		const provider = (out.provider ?? DEFAULT_CONFIG.provider) as string;
		const model = (out.model ?? DEFAULT_CONFIG.model) as string;
		const named = input.provider !== undefined || input.model !== undefined;
		if (named && (provider.length === 0) !== (model.length === 0)) {
			throw new Error("dsh-project-context: provider and model must be set together");
		}
	}
	return out;
}

/**
 * Validate a single already-unwrapped value against the one owner of every bound and union.
 *
 * `resolvePluginConfig` owns the type/bound/union checks; a second copy here would be a second place for
 * a bound to drift. It is called on a one-key object, so only this key's rule can fire — except that the
 * reader also enforces `provider`/`model` pairing, which is handled once in {@link pickCard} instead.
 */
function validateOne(key: string, value: unknown): unknown {
	if (key === "provider" || key === "model") {
		if (typeof value !== "string") throw new Error(`dsh-project-context: ${key} must be a string`);
		return value;
	}
	const resolved = resolvePluginConfig({ [key]: value });
	return (resolved as unknown as Record<string, unknown>)[key];
}

/** The shared/archive card's ten keys. Also the only resolver that enforces the provider/model pairing. */
export function resolveSharedConfig(raw: unknown): PluginConfig {
	return resolveCard(raw, SHARED_KEYS, "the shared/archive card");
}

/** The memory card's three keys. */
export function resolveMemoryConfig(raw: unknown): PluginConfig {
	return resolveCard(raw, MEMORY_KEYS, "the memory card");
}

/** The skills card's four keys. */
export function resolveAutolearnConfig(raw: unknown): PluginConfig {
	return resolveCard(raw, AUTOLEARN_KEYS, "the skills card");
}

/** The handoff card's seven keys. */
export function resolveHandoffConfig(raw: unknown): PluginConfig {
	return resolveCard(raw, HANDOFF_KEYS, "the handoff card");
}
