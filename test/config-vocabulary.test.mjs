/**
 * The config vocabulary: one spelling per fact across the card, the command and the stored profile.
 *
 * Batch H renamed seven keys so each mirrors the command path that changes it (pi's
 * `vocabulary-conventions.md` rule). The ruling for this repo is **no compatibility reader** (option
 * b): the platform persists these keys into each profile's own `cordis.patch.yml`, dsh cannot rewrite
 * that file, so an alias would never retire. The consequence is the point of this file — an old name
 * is now an *unknown* key, and `resolvePluginConfig` throws on it, so the profile edit and the host
 * restart have to happen in the same step.
 *
 * The data flow this pins, in order: `cordis.patch.yml` → the Loader entry's config →
 * `resolvePluginConfig` → `PluginConfig` → the four `apply()` calls → the card's field table and the
 * patches the `/handoff` verbs write back. Every layer has to agree, because a key written back that
 * the schema does not know is the same `unknown config key` throw a stale profile produces — except
 * it is self-inflicted and would only surface on the *next* read.
 *
 * Run `pnpm test`, which builds `lib/` first and then runs `node --test`.
 */

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { apply as applyAutolearn } from "../lib/project-autolearn/index.js";
import { apply as applyContext } from "../lib/project-context/index.js";
import { apply as applyHandoff } from "../lib/project-handoff/index.js";
import { settingPatch } from "../lib/project-handoff/command.js";
import { apply as applyMemory } from "../lib/project-memory/index.js";
import { DEFAULT_CONFIG, resolvePluginConfig } from "../lib/shared/config.js";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

/** pi's rename table at `ca71fd3`; the new name wins nowhere because there is no reader (option b). */
const RENAMED_KEYS = {
	autoConsolidate: "memoryEnabled",
	autoLearn: "autolearnEnabled",
	handoffTargetTokens: "handoffBudgetSummaryTokens",
	handoffKeepTokens: "handoffBudgetRecentTokens",
	handoffAdaptive: "handoffThreshold",
	handoffLanguage: "handoffLang",
};

/**
 * A key this repo retired outright, with no alias — same rule as the renames above, a different
 * cause. `handoffThinking` and its `/handoff thinking` verb existed only to steer the handoff's
 * auxiliary summary call; when that call was deleted the key had no reader and no meaning left, so
 * it is gone from every face (config, settings schema, client card, both dictionaries, the verb
 * table). It is asserted as *absent* rather than merely deleted from these tests, because a reader
 * left behind compiles and passes until someone stores the key and wonders why nothing changes.
 */
const RETIRED_KEY = "handoffThinking";

/**
 * The two shapes at issue. `PROFILE_SHAPES` is what both profiles must persist **after** the rename;
 * `STALE_PROFILE_SHAPES` is what they persist **today** — the retired spellings, which must keep failing
 * until the user edits both files. That edit is part of the deploy step, not a nicety: the settings
 * namespace's owner throws, so its card disappears, and the three sibling entries (which carry no config
 * of their own) fall back to `DEFAULT_CONFIG` in the meantime. See the ruling's §7.
 */
const PROFILE_SHAPES = {
	desktop: { maxMemoryChars: 40_000, handoffThreshold: "0.4", handoffBudgetRecentTokens: 0, handoffPendingQuestion: "wait" },
	web: { maxMemoryChars: 40_000, handoffBudgetRecentTokens: 0, handoffPendingQuestion: "wait" },
};

/** The desktop and web config blocks as read from the two profiles on 2026-10-05, before the edit. */
const STALE_PROFILE_SHAPES = {
	desktop: { maxMemoryChars: 40_000, handoffAdaptive: true, handoffKeepTokens: 0, handoffPendingQuestion: "wait" },
	web: { maxMemoryChars: 40_000, handoffKeepTokens: 0, handoffPendingQuestion: "wait" },
};

const PLUGINS = {
	"project-context": applyContext,
	"project-memory": applyMemory,
	"project-autolearn": applyAutolearn,
	"project-handoff": applyHandoff,
};

/** Every `.ts`/`.tsx` file under one directory, so an unfinished rename cannot hide in a comment. */
function sourceFiles(dir) {
	const out = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) out.push(...sourceFiles(full));
		else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) out.push(full);
	}
	return out;
}

/**
 * A ctx that answers exactly what the four `apply()` calls reach for during registration.
 *
 * Every one of them resolves the config *before* it touches the ctx, which is why a stub is enough
 * here: the paths under test are the config resolution and the registration that follows it, not any
 * lifecycle work (that is `top-level-gate.test.mjs`' job).
 */
function stubCtx() {
	const noop = () => undefined;
	const ctx = {
		on: () => noop,
		effect: (callback) => callback(),
		inject: (_deps, callback) => (typeof callback === "function" ? callback(ctx) : noop),
		get: () => undefined,
		commands: { register: () => noop },
		systemPrompt: { context: () => noop },
		logger: { info: noop, warn: noop, error: noop, debug: noop },
	};
	return ctx;
}

/** The four card schemas, loaded once so the synchronous cases can read them. */
const settings = await import("../lib/shared/settings.js");

/**
 * Every key the four cards declare, as one object.
 *
 * Batch AC split the single settings schema into four; a case that means "the whole settings surface"
 * (a renamed key, a written-back key) has to ask all four rather than the one that used to hold them.
 * @returns the union of the four schemas' keys.
 */
function allSettingsKeys(settings) {
	return [
		...Object.keys(settings.SharedSettingsSchema({})),
		...Object.keys(settings.MemorySettingsSchema({})),
		...Object.keys(settings.AutolearnSettingsSchema({})),
		...Object.keys(settings.HandoffSettingsSchema({})),
	];
}

test("every renamed key keeps its value and its type", () => {
	assert.equal(resolvePluginConfig({ memoryEnabled: false }).memoryEnabled, false);
	assert.equal(resolvePluginConfig({ autolearnEnabled: false }).autolearnEnabled, false);
	assert.equal(resolvePluginConfig({ handoffBudgetSummaryTokens: 12_000 }).handoffBudgetSummaryTokens, 12_000);
	assert.equal(resolvePluginConfig({ handoffBudgetRecentTokens: 1_000 }).handoffBudgetRecentTokens, 1_000);
	// The rename target's *type* changed on purpose (batch Z8e merged the switch and the ratio into one
	// spelling), so this one is asserted by the parsed spec rather than by an unchanged primitive.
	assert.deepEqual(resolvePluginConfig({ handoffThreshold: "0.4" }).handoffThreshold, { mode: "ratio", ratio: 0.4 });
	assert.equal(resolvePluginConfig({ handoffLang: "zh" }).handoffLang, "zh");

	// The defaults moved with the names: a missing key still falls back to the same value.
	assert.equal(DEFAULT_CONFIG.memoryEnabled, true);
	assert.equal(DEFAULT_CONFIG.autolearnEnabled, true);
	assert.equal(DEFAULT_CONFIG.handoffBudgetSummaryTokens, 64_000);
	assert.equal(DEFAULT_CONFIG.handoffBudgetRecentTokens, 20_000);
	assert.deepEqual(DEFAULT_CONFIG.handoffThreshold, { mode: "auto" });
	assert.equal(DEFAULT_CONFIG.handoffLang, "auto");
});

test("the retired handoffThinking key is absent from every face", () => {
	assert.equal(Object.keys(DEFAULT_CONFIG).includes(RETIRED_KEY), false, "the default config must not declare it");
	assert.equal(RETIRED_KEY in resolvePluginConfig({}), false, "nor must the resolved config");
	assert.equal(allSettingsKeys(settings).includes(RETIRED_KEY), false, "nor any card's schema");
	// A stored value is an unknown key, not a silent fallback: the settings-namespace owner throws.
	assert.throws(
		() => resolvePluginConfig({ [RETIRED_KEY]: "session" }),
		new RegExp(`unknown config key "${RETIRED_KEY}"`),
		"a stored retired key must throw rather than resolve",
	);
	// The verb went with the key; an unknown argument falls through to the usage reply.
	assert.equal(settingPatch("thinking session"), undefined, "the /handoff thinking verb is retired with the key");
	assert.equal(settingPatch("thinking off"), undefined);
	// The client card and both dictionaries are `.ts` sources under `client/`, so this scan is the
	// card face too — a row, a label or a hint left behind fails here.
	for (const dir of ["src", "client"]) {
		for (const file of sourceFiles(path.join(repoRoot, dir))) {
			assert.equal(
				readFileSync(file, "utf8").includes(RETIRED_KEY),
				false,
				`${path.relative(repoRoot, file)} still spells the retired key ${RETIRED_KEY}`,
			);
		}
	}
});

test("the settings schema exposes the new spellings and none of the old ones", () => {
	const keys = allSettingsKeys(settings);
	const missing = Object.values(RENAMED_KEYS).filter((name) => !keys.includes(name));
	assert.deepEqual(missing, [], "every renamed field must still project a card field");
	for (const old of Object.keys(RENAMED_KEYS)) {
		assert.equal(keys.includes(old), false, `${old} must not survive in the schema`);
	}
});

test("a retired spelling is an unknown key, not a silent fallback to the default", () => {
	// This is the contract of option (b), and it is why the profile edit and the restart are one step:
	// the failure is loud and lands at plugin apply, where nothing catches it.
	for (const [old, value] of [
		["autoConsolidate", true],
		["autoLearn", true],
		["handoffTargetTokens", 64_000],
		["handoffKeepTokens", 0],
		["handoffAdaptive", true],
		["handoffLanguage", "auto"],
	]) {
		assert.throws(
			() => resolvePluginConfig({ [old]: value }),
			new RegExp(`unknown config key "${old}"`),
			`${old} must throw rather than resolve`,
		);
	}
	// The negative control: the guard is the key set, not "any unknown word throws anyway".
	assert.doesNotThrow(() => resolvePluginConfig({ handoffBudgetRecentTokens: 0 }));
});

test("each entry accepts its own card's keys and names the card that owns a foreign one", () => {
	// Batch AC split one schema into four, so an entry's `apply` no longer takes the whole profile shape:
	// it resolves its own card's keys and rejects a key another card owns, naming that card. That is the
	// property this pins — a mis-placed profile line must fail loudly, once, on the entry that read it.
	const CARDS = {
		shared: ["archiveEnabled", "sessionSettledDays", "forceDedupeMs", "maxTokens", "maxOutputTokens", "maxMemoryChars", "taskMode", "provider", "model", "handoffLang"],
		memory: ["memoryEnabled", "consolidateTurns", "consolidateIntervalMs", "memoryOpLog"],
		autolearn: ["autolearnEnabled", "autolearnExpireSkills", "autolearnTurns", "autolearnIntervalMs"],
		handoff: ["handoffEnabled", "handoffThreshold", "handoffBudgetSummaryTokens", "handoffBudgetRecentTokens", "handoffPendingQuestion", "handoffRetireReplaced"],
	};

	for (const [profile, shape] of Object.entries(PROFILE_SHAPES)) {
		// The edit the deploy step owes, pinned here: the shape the files persist *right now* is an
		// unknown-key error, which is why it cannot be deferred past the restart.
		assert.throws(
			() => resolvePluginConfig(STALE_PROFILE_SHAPES[profile]),
			/unknown config key/,
			`${profile}: the pre-edit shape must fail until the file is renamed`,
		);

		const resolved = resolvePluginConfig(shape);
		assert.equal(resolved.maxMemoryChars, 40_000, `${profile}: maxMemoryChars survives`);
		assert.equal(resolved.handoffBudgetRecentTokens, 0, `${profile}: the recent budget survives`);
		assert.equal(resolved.handoffPendingQuestion, "wait", `${profile}: the pending-question gate survives`);
	}

	for (const [name, apply] of Object.entries(PLUGINS)) {
		// The entry id and the card name differ for the publisher: it owns the shared/archive card.
		const card = name === "project-context" ? "shared" : name.replace("project-", "");
		const own = Object.fromEntries(CARDS[card].map((key) => [key, resolvePluginConfig({})[key]]));
		assert.doesNotThrow(() => apply(stubCtx(), own), `${name} accepts its own card's keys`);
		// The positive control: the same ctx and call site do surface a foreign card's key, naming it.
		const foreign = card === "handoff" ? "maxTokens" : "handoffThreshold";
		assert.throws(
			() => apply(stubCtx(), { [foreign]: resolvePluginConfig({})[foreign] }),
			/belongs to the .* card/,
			`${name} must refuse ${foreign}, which another card owns`,
		);
		// A retired name still throws on every entry.
		assert.throws(() => apply(stubCtx(), { handoffKeepTokens: 0 }), /unknown config key "handoffKeepTokens"/, `${name} would reject a profile that was not renamed`);
	}
});

test("every key the handoff verbs write back is a schema key", () => {
	// The write path and the read path have to agree: a patch key the schema does not know would throw
	// on the next read, which is the same failure as a stale profile but self-inflicted and deferred.
	const verbs = [
		"on",
		"off",
		"threshold auto",
		"threshold 0.5",
		"threshold 50%",
		"budget summary 64k",
		"budget recent 0",
		"pending defer",
		"pending wait",
		"lang auto",
		"lang zh",
		"lang en",
	];
	const written = new Set();
	for (const verb of verbs) {
		const patch = settingPatch(verb)?.patch;
		for (const key of Object.keys(patch ?? {})) written.add(key);
	}
	assert.ok(written.size > 0, "the fixture must reach at least one setter");
	// Compare against the schema the Host projects, not `DEFAULT_CONFIG`: the two sets happen to be
	// identical today, but the contract is "the card's namespace declares it", and a key could be added
	// to one without the other.
	const schemaKeys = allSettingsKeys(settings);
	for (const key of written) {
		assert.ok(schemaKeys.includes(key), `${key} is written back but is not a key the settings schema declares`);
	}
});

test("no source file still spells a retired key", () => {
	// A half-done rename is the failure this pins: a reader left on an old name compiles, and its test
	// keeps passing until someone passes the new key and wonders why nothing changed.
	const old = Object.keys(RENAMED_KEYS);
	for (const dir of ["src", "client"]) {
		for (const file of sourceFiles(path.join(repoRoot, dir))) {
			const text = readFileSync(file, "utf8");
			for (const name of old) {
				assert.equal(
					text.includes(name),
					false,
					`${path.relative(repoRoot, file)} still spells the retired key ${name}`,
				);
			}
		}
	}
});
