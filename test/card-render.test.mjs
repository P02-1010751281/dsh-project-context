/**
 * The client half's render contract: the card really renders every row of its field table through
 * the platform's settings surface.
 *
 * Every other client test in this suite scans the source as text, which can prove a string is absent
 * but never that a control reaches the DOM. This one bundles the card together with the platform's
 * `SettingsForm` / `SettingsValueField` / `Switch` / `Pill`, renders it with `react-dom/server`, and
 * asserts the markup a user would get: one row per table entry, a switch per boolean, a pill per enum
 * option, no control the page did not ask for, and the platform's staged write (one revision-fenced
 * mutation; a refusal that keeps the drafts and does not wedge `saving`).
 *
 * Scope, deliberately: the expectations are derived from `client/card-fields.ts` itself, so this
 * answers "does the card render the table", not "is the table right" — a dropped row is
 * `settings-form.test.mjs`'s job, which compares the table against the Host schema.
 *
 * Two things about the harness are worth knowing before reading the plugins below.
 *
 * 1. `@deepseek-ai/dsh-client-ui-primitives` publishes no runtime dependencies beyond the cordis
 *    peer, so the Shell supplies its imports (`shiki`, `katex`, `micromark`, `simple-icons` and
 *    friends) from its own workspace; this card never renders them. They become inert passthroughs
 *    carrying exactly the names the sources bind (recorded in `stubbedSurfaces`); everything the card
 *    does render stays the real component, and a stub that reached one would fail the render, where a
 *    function is not a valid React child. Since 0.3.0 the package root is an empty Host entry and the
 *    components live behind a `window.__ModuleLoader__` registration, so the harness bundles the
 *    shipped `src/client/index.ts` barrel instead of `lib/index.js`.
 * 2. `react`, `react-dom`, `clsx`, `zustand` and `immer` are devDependencies for this harness alone —
 *    the same undeclared-dependency story, supplied for real rather than stubbed because the form
 *    model and the snapshot store it binds actually run. The browser bundle treats them as externals.
 *
 * Run `pnpm test`.
 */

import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));

/** Specifiers the pinned platform package imports without shipping deps for, and this card never renders. */
const STUBBED = /^(?:@shikijs\/|shiki\/|shiki$|micromark-|mdast-util-|mdast$|katex$|diff$|anser$|simple-icons$|@deepseek-ai\/dsh-util-)/;
const stubbedSurfaces = new Set();

/**
 * The pinned platform package. Since 0.3.0 its root entry is an empty Host entry (`lib/index.js`
 * exports only `apply`) and the component values live in a `window.__ModuleLoader__` registration, so
 * the harness bundles the shipped sources the package's own `src/client/index.ts` barrel re-exports.
 */
const platformPackage = dirname(createRequire(import.meta.url).resolve("@deepseek-ai/dsh-client-ui-primitives/package.json"));
const platformClientDir = join(platformPackage, "src", "client");
const platformBarrel = join(platformClientDir, "index.ts");
/** Every shipped client source, so the stub scan sees imports the barrel itself does not spell out. */
const platformSources = readdirSync(platformClientDir, { recursive: true })
	.filter((name) => name.endsWith(".ts") || name.endsWith(".tsx"))
	.map((name) => readFileSync(join(platformClientDir, name), "utf8"));

/**
 * What the index imports from the surfaces it does not ship deps for — read off the installed bundle
 * rather than restated, so bumping the package re-derives the stub instead of stubbing wrong names.
 * @param sources - the text of every shipped client source.
 * @returns specifier → the names an importer binds from it.
 */
function stubExports(sources) {
	const names = new Map();
	/** @param specifier - a stubbed module. @param name - one export an importer binds. */
	const add = (specifier, name) => {
		if (!names.has(specifier)) names.set(specifier, new Set());
		names.get(specifier).add(name);
	};
	for (const source of sources) {
		for (const match of source.matchAll(/(?:import|export)\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"]/g)) {
			if (!STUBBED.test(match[2])) continue;
			for (const binding of match[1].split(",")) {
				// `x as y` binds `y` locally but needs `x` exported.
				const imported = binding.trim().split(/\s+as\s+/)[0].trim();
				if (/^[A-Za-z_$][\w$]*$/.test(imported)) add(match[2], imported);
			}
		}
		for (const match of source.matchAll(/import\s+([A-Za-z_$][\w$]*)\s*(?:,\s*\{[\s\S]*?\})?\s*from\s*['"]([^'"]+)['"]/g)) {
			if (STUBBED.test(match[2])) add(match[2], "default");
		}
	}
	return names;
}

const stubNames = stubExports(platformSources);

/**
 * An inert passthrough that answers to any name and may be called: the platform's index runs a few of
 * these at module scope (`shiki`'s theme factory) merely by being imported. A component that truly
 * needed one still fails at render, where a function is not a valid React child.
 */
const PASSTHROUGH = [
	"const passthrough = new Proxy(function () {}, {",
	"\tget: (_target, key) => {",
	'\t\tif (key === Symbol.toPrimitive) return () => "stub";',
	'\t\tif (key === "then" || typeof key === "symbol") return undefined;',
	"\t\treturn passthrough;",
	"\t},",
	"\tapply: () => passthrough,",
	"\tconstruct: () => passthrough,",
	"});",
].join("\n");

/** The card imports the package by name; point that at the shipped source barrel bundled here. */
const platformSource = {
	name: "platform-source",
	setup(pluginBuild) {
		pluginBuild.onResolve({ filter: /^@deepseek-ai\/dsh-client-ui-primitives$/ }, () => ({ path: platformBarrel }));
	},
};

const unusedSurfaceStub = {
	name: "unused-surface-stub",
	setup(pluginBuild) {
		pluginBuild.onResolve({ filter: STUBBED }, (args) => ({ path: args.path, namespace: "unused-surface" }));
		pluginBuild.onLoad({ filter: /.*/, namespace: "unused-surface" }, (args) => {
			const bound = stubNames.get(args.path) ?? new Set();
			stubbedSurfaces.add(`${args.path} (${bound.size})`);
			const lines = [PASSTHROUGH];
			if (bound.has("default") || bound.size === 0) lines.push("export default passthrough;");
			for (const name of bound) {
				if (name !== "default") lines.push(`export const ${name} = passthrough;`);
			}
			return { contents: lines.join("\n"), loader: "js" };
		});
	},
};

/** CSS modules and other assets become key-returning stubs; the shell supplies the real sheets. */
const assetStub = {
	name: "asset-stub",
	setup(pluginBuild) {
		pluginBuild.onResolve({ filter: /\.(css|svg|png|woff2?)$/ }, (args) => ({ path: args.path, namespace: "asset-stub" }));
		pluginBuild.onLoad({ filter: /.*/, namespace: "asset-stub" }, () => ({
			contents: 'export default new Proxy({}, { get: (_target, key) => (typeof key === "string" ? key : undefined) })',
			loader: "js",
		}));
	},
};

// A re-export shim only: every scenario below stays plain JavaScript in this file.
const result = await build({
	stdin: {
		contents: [
			'export { createElement } from "react";',
			'export { renderToStaticMarkup } from "react-dom/server";',
			'export { ProjectContextSettingsCard, ProjectContextSettingsCardController } from "./client/settings-card.tsx";',
			'export { CARD_ROWS, CARD_TABLES, ROWS, SECTIONS } from "./client/card-fields.ts";',
		].join("\n"),
		resolveDir: root,
		loader: "tsx",
		sourcefile: "card-render-entry.tsx",
	},
	bundle: true,
	format: "esm",
	platform: "node",
	target: "es2022",
	jsx: "automatic",
	write: false,
	logLevel: "warning",
	metafile: true,
	// esbuild's ESM wrapper routes CJS `require` through `__require`, which needs a real one in
	// scope: React's CJS internals load node builtins that way.
	banner: { js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);' },
	plugins: [platformSource, unusedSurfaceStub, assetStub],
});

const [output] = result.outputFiles ?? [];
assert.ok(output, "esbuild produced no bundle for the card");
const dir = mkdtempSync(join(tmpdir(), "dsh-card-render-"));
const bundlePath = join(dir, "card.mjs");
writeFileSync(bundlePath, output.text);
process.on("exit", () => { rmSync(dir, { recursive: true, force: true }); });

const { MAX_THRESHOLD_RATIO } = await import("../lib/shared/limits.js");

const {
	createElement,
	renderToStaticMarkup,
	ProjectContextSettingsCard,
	ProjectContextSettingsCardController,
	CARD_ROWS,
	CARD_TABLES,
	ROWS,
	SECTIONS,
} = await import(pathToFileURL(bundlePath).href);

/** A section value that carries every field of the table. */
const VALUE = {
	archiveEnabled: true,
	memoryEnabled: true,
	consolidateTurns: 12,
	consolidateIntervalMs: 600000,
	memoryOpLog: false,
	forceDedupeMs: 60000,
	maxTokens: 4096,
	maxOutputTokens: 8192,
	maxMemoryChars: 32000,
	provider: "deepseek",
	model: "deepseek-chat",
	autolearnEnabled: true,
	autolearnTurns: 12,
	autolearnIntervalMs: 600000,
	handoffEnabled: true,
	handoffThreshold: "0.8",
	handoffBudgetSummaryTokens: 64000,
	handoffBudgetRecentTokens: 20000,
	handoffPendingQuestion: "defer",
	handoffLang: "auto",
};

/** The table's shape, read from the source of truth rather than restated here. */
const BOOLEAN_ROWS = ROWS.filter((row) => row.kind === "boolean");
const UNION_ROWS = ROWS.filter((row) => row.kind === "union");
const PLATFORM_KINDS = new Set(["number", "text", "threshold"]);
const PILL_TOTAL = UNION_ROWS.reduce((sum, row) => sum + (row.options?.length ?? 0), 0);

/** The rows the platform's own field draws: nothing hides a row any more, so this is the table. */
const PLATFORM_ROWS = ROWS.filter((row) => PLATFORM_KINDS.has(row.kind));

/** The same, per card: a case that exercises the handoff card must not be measured against the shared one. */
const cardRows = (card) => CARD_ROWS[card];
const cardBooleans = (card) => cardRows(card).filter((row) => row.kind === "boolean");
const cardUnions = (card) => cardRows(card).filter((row) => row.kind === "union");
const cardPills = (card) => cardUnions(card).reduce((sum, row) => sum + (row.options?.length ?? 0), 0);
const cardPlatformRows = (card) => cardRows(card).filter((row) => PLATFORM_KINDS.has(row.kind));
const cardButtons = (card) => cardBooleans(card).length + cardPills(card) + 1;

/** Every clickable control a clean page is allowed: one switch per boolean, one pill per option, one tab per section, one save. */
// No tab strip any more (batch AC §2.6): the buttons on a clean card are exactly one per switch,
// one per pill option, and the save itself. A section count here would have counted tab buttons.
const CLEAN_BUTTONS = BOOLEAN_ROWS.length + PILL_TOTAL + 1;

const occurrences = (haystack, needle) => haystack.split(needle).length - 1;
const tick = () => new Promise((resolve) => { setImmediate(resolve); });

/** @param options - scope overrides. */
function makeScope(options = {}) {
	const calls = [];
	// A refused write that still moved the revision is what a concurrent writer looks like from here.
	let revision = options.revision ?? 7;
	return {
		calls,
		getSnapshot: () => ({
			status: options.status ?? "ready",
			value: options.value ?? VALUE,
			base: {},
			user: options.user ?? {},
			writable: options.writable ?? true,
			revision,
		}),
		subscribe: () => () => {},
		mutate: async (ops, expectedRevision) => {
			calls.push({ ops, expectedRevision });
			const landed = options.accept ?? true;
			if (options.revisionAfterLanded !== undefined && landed) revision = options.revisionAfterLanded;
			if (options.revisionAfterRefused !== undefined && !landed) revision = options.revisionAfterRefused;
			return landed;
		},
	};
}

/** @param scope - the fake section form the card stages over. */
/**
 * @param scope - the bound form scope.
 * @param rows - which card's rows to mount; the shared card unless a case names another.
 */
function mount(scope, rows = ROWS, sections = SECTIONS) {
	const controller = new ProjectContextSettingsCardController(scope, rows);
	const face = controller.inject();
	const store = face.hooks.projectContextSettingsCard;
	const props = {
		...face,
		view: "page",
		t: (key) => key,
		sections,
		useProjectContextSettingsCard: (select) => select(store.getSnapshot()),
	};
	return { controller, face, store, props };
}

/** @param props - render props. @param view - which view to ask for. */
function render(props, view = "page") {
	const html = renderToStaticMarkup(createElement(ProjectContextSettingsCard, { ...props, view }));
	// The platform names each field twice: its input and its message both start with `dsh-pc-<key>`.
	const fieldKeys = [...new Set([...html.matchAll(/id="dsh-pc-([a-zA-Z]+)"/g)].map((match) => match[1]))];
	const pillGroups = [...html.matchAll(/<div class="[^"]*dshPcPills[^"]*">([\s\S]*?)<\/div>/g)];
	return {
		html,
		cardRows: occurrences(html, 'class="dshPcRow"'),
		fieldKeys,
		switchRows: occurrences(html, 'role="switch"'),
		pillGroups: pillGroups.length,
		pills: pillGroups.reduce((sum, group) => sum + occurrences(group[1], "<button"), 0),
		buttons: occurrences(html, "<button"),
		saveLabels: occurrences(html, ">chrome.save<"),
		overriddenLabels: occurrences(html, ">chrome.overridden<"),
		resetLabels: occurrences(html, ">chrome.reset<"),
		saveTag: /<button[^>]*>chrome\.save<\/button>/.exec(html)?.[0],
	};
}

/** Render the served page over a scope built from the options. */
function page(options = {}) {
	const scope = makeScope(options);
	const card = options.card;
	const { controller, props } = mount(
		scope,
		options.rows ?? (card ? cardRows(card) : ROWS),
		card ? CARD_TABLES[card] : SECTIONS,
	);
	const rendered = render(props);
	controller.dispose();
	return { scope, rendered };
}

test("the bundle resolves exactly one React, so the card's hooks cannot be split across copies", (t) => {
	const copies = new Set();
	for (const input of Object.keys(result.metafile.inputs)) {
		const match = /node_modules\/(?:\.pnpm\/)?(react@[^/]+)\//.exec(input);
		if (match) copies.add(match[1]);
	}
	t.diagnostic(`stubbed un-shipped platform surfaces: ${[...stubbedSurfaces].sort().join(", ")}`);
	assert.ok(stubbedSurfaces.size > 0, "the harness documents stubbing these surfaces; losing them means resolution changed");
	assert.deepEqual([...copies], ["react@18.3.1"], "two React copies would make every assertion below fail for the wrong reason");
});

test("the card renders exactly one row per field of its table", () => {
	const { rendered } = page();
	assert.equal(rendered.cardRows, BOOLEAN_ROWS.length + UNION_ROWS.length, "the card wraps its own switch and pill rows");
	assert.equal(rendered.fieldKeys.length, PLATFORM_ROWS.length, "the platform draws the number, ratio and text rows");
	assert.deepEqual(
		[...rendered.fieldKeys].sort(),
		PLATFORM_ROWS.map((row) => row.key).sort(),
		"the platform-drawn rows must be exactly the table's number, ratio and text fields",
	);
	assert.equal(
		rendered.cardRows + rendered.fieldKeys.length,
		ROWS.length,
		"every field of the table the current mode keeps must reach the page once",
	);
});

test("a boolean field is a switch and an enum field is one pill per option", () => {
	const { rendered } = page();
	assert.equal(rendered.switchRows, BOOLEAN_ROWS.length, "one switch per boolean field");
	assert.equal(rendered.pillGroups, UNION_ROWS.length, "one pill group per enum field");
	assert.equal(rendered.pills, PILL_TOTAL, "one pill per declared option");
});

test("the platform owns the frame: one save, and no control the page did not ask for", () => {
	const { rendered } = page();
	assert.equal(rendered.saveLabels, 1, "the form must offer exactly one save control");
	assert.equal(
		rendered.buttons,
		CLEAN_BUTTONS,
		"a clean page holds only the switches, the pills and the save — no private discard control",
	);
	assert.equal(rendered.overriddenLabels, 0, "nothing is overridden on a clean scope");
	assert.equal(rendered.resetLabels, 0, "no reset control on a clean scope");
	assert.match(rendered.saveTag ?? "", /disabled/, "a clean form has nothing to save, so its save starts disabled");
});

test("an unserved namespace renders the notice instead of the form", () => {
	const { rendered } = page({ status: "unavailable" });
	assert.equal(rendered.cardRows + rendered.fieldKeys.length, 0, "no row may render for a namespace nobody serves");
	assert.equal(rendered.buttons, 0, "and no control either");
	assert.ok(rendered.html.includes("chrome.unavailable"), "the notice copy must say the plugin cannot be configured");
});

test("a read-only document still shows every row, with the save disabled", () => {
	const { rendered } = page({ writable: false });
	assert.equal(rendered.cardRows + rendered.fieldKeys.length, ROWS.length, "read-only hides nothing the mode keeps");
	assert.equal(rendered.buttons, CLEAN_BUTTONS, "the rows stay interactive-looking except the save");
	assert.ok(rendered.html.includes("chrome.readOnly"), "the read-only notice must be shown");
	assert.match(rendered.saveTag ?? "", /disabled/, "the save must refuse while the document is read-only");
});

test("the trigger is one row in every mode, and its spelling is what the row shows", async () => {
	// The trigger used to be two rows with a gate: a switch and a fixed ratio that appeared only while the
	// switch was off. They are one fact now, so hiding the row in `auto` would hide the only control.
	for (const stored of ["auto", "0.8", "400000"]) {
		const { rendered } = page({ value: { ...VALUE, handoffThreshold: stored }, card: "handoff" });
		assert.ok(rendered.fieldKeys.includes("handoffThreshold"), `${stored}: the trigger row must render`);
		assert.equal(rendered.fieldKeys.length, cardPlatformRows("handoff").length, `${stored}: one row, no gate`);
	}
	const { controller, face, props } = mount(makeScope(), cardRows("handoff"), CARD_TABLES.handoff);
	face.edit("handoffThreshold", "400k");
	await tick();
	assert.ok(render(props).html.includes('id="dsh-pc-handoffThreshold"'), "editing the row keeps it on the page");
	controller.dispose();
});

test("Reset previews the unset the save would stage, not the user layer's own value", async () => {
	// Reset stages a draft formatted from the (empty) composition layer, so the row goes blank and the save
	// is an unset that re-inherits the schema default (`auto`) — showing the overridden `0.4` there would
	// preview a write the save does not make.
	const scope = makeScope({ user: { handoffThreshold: "0.4" } });
	const { controller, face, props, store } = mount(scope, cardRows("handoff"), CARD_TABLES.handoff);
	face.resetField("handoffThreshold");
	await tick();
	const html = render(props).html;
	assert.ok(html.includes('id="dsh-pc-handoffThreshold"'), "the row stays");
	assert.doesNotMatch(html, /value="0\.4"/, "the overridden value is not what the unset leaves behind");
	assert.equal(store.getSnapshot().invalid, false, "and the blank draft does not block the save");
	face.save();
	await tick();
	assert.equal(
		scope.calls.flatMap((call) => call.ops).some((op) => op.op === "set"),
		false,
		"a reset stages an unset, never a value",
	);
	controller.dispose();
});

test("a budget amount outside the Host's range is refused on the card instead of staged", async () => {
	const tooLow = makeScope();
	const low = mount(tooLow, cardRows("handoff"), CARD_TABLES.handoff);
	low.face.edit("handoffBudgetSummaryTokens", "7999");
	await tick();
	assert.equal(low.store.getSnapshot().invalid, true, "below the schema minimum must block the save");
	assert.match(render(low.props).saveTag ?? "", /disabled/, "and must leave the save disabled");
	low.face.save();
	await tick();
	assert.equal(tooLow.calls.length, 0, "and must never reach the Host");
	low.controller.dispose();

	const tooHigh = makeScope();
	const high = mount(tooHigh, cardRows("handoff"), CARD_TABLES.handoff);
	high.face.edit("handoffBudgetRecentTokens", "200001");
	await tick();
	assert.equal(high.store.getSnapshot().invalid, true, "above the schema maximum must block the save");
	high.face.save();
	await tick();
	assert.equal(tooHigh.calls.length, 0, "and must never reach the Host");
	high.controller.dispose();

	// The bounds are inclusive, and the low end of `recent` is a real value: carry no verbatim tail.
	const ok = makeScope();
	const legal = mount(ok, cardRows("handoff"), CARD_TABLES.handoff);
	legal.face.edit("handoffBudgetRecentTokens", "0");
	await tick();
	legal.face.save();
	await tick();
	assert.deepEqual(
		ok.calls.map((call) => call.ops),
		[[{ op: "set", path: ["handoffBudgetRecentTokens"], value: 0 }]],
		"the schema's inclusive minimum must be accepted",
	);
	legal.controller.dispose();
});

test("a failed save names the cause the card can observe", async () => {
	// The frame reports one `failed` flag for two causes; the document's revision is what separates them.
	const refused = makeScope({ accept: false });
	const rejected = mount(refused, cardRows("memory"), CARD_TABLES.memory);
	rejected.face.edit("consolidateTurns", "20");
	await tick();
	rejected.face.save();
	await tick();
	assert.equal(rejected.store.getSnapshot().saveFailure, "rejected", "an unchanged revision means the value was refused");
	assert.ok(render(rejected.props).html.includes("chrome.saveFailedRejected"), "and the copy must say so");
	rejected.controller.dispose();

	const raced = makeScope({ accept: false, revisionAfterRefused: 9 });
	const conflict = mount(raced, cardRows("memory"), CARD_TABLES.memory);
	conflict.face.edit("consolidateTurns", "20");
	await tick();
	conflict.face.save();
	await tick();
	assert.equal(conflict.store.getSnapshot().saveFailure, "conflict", "a moved revision means another writer won");
	assert.ok(render(conflict.props).html.includes("chrome.saveFailedConflict"), "and the copy must say so");
	conflict.controller.dispose();

	// A save that lands reports no cause at all.
	const ok = makeScope();
	const landed = mount(ok, cardRows("memory"), CARD_TABLES.memory);
	landed.face.edit("consolidateTurns", "20");
	await tick();
	landed.face.save();
	await tick();
	assert.equal(landed.store.getSnapshot().saveFailure, undefined, "an accepted save has no cause");
	assert.equal(render(landed.props).html.includes("chrome.saveFailed"), false, "and no failure copy");
	landed.controller.dispose();
});

test("the threshold row is a text input and the budget rows stay numeric", () => {
	// `numeric` is what makes the platform's field numeric; the threshold must NOT be, because `400k` and
	// `auto` are not numbers. This harness edits through the action, so a wrong input mode would otherwise
	// stay invisible.
	const { rendered } = page({ card: "handoff" });
	for (const key of ["handoffBudgetSummaryTokens", "handoffBudgetRecentTokens"]) {
		const input = new RegExp(`<input[^>]*id="dsh-pc-${key}"[^>]*>`).exec(rendered.html)?.[0] ?? "";
		assert.match(input, /inputmode="numeric"/i, `${key}'s input must be numeric: ${input}`);
	}
	const threshold = /<input[^>]*id="dsh-pc-handoffThreshold"[^>]*>/.exec(rendered.html)?.[0] ?? "";
	assert.ok(threshold.length > 0, "the threshold row must render an input");
	assert.doesNotMatch(threshold, /inputmode="numeric"/i, `the threshold takes spellings, not only digits: ${threshold}`);
});

test("the threshold row folds every spelling the command accepts into the stored one", async () => {
	// The command accepts `auto`, a fraction in three spellings, and an absolute count; a card that passes
	// `40` or `400k` through to a string schema would store a value that re-parses as something else.
	for (const [typed, stored] of [["auto", "auto"], ["0.4", "0.4"], ["40", "0.4"], ["40%", "0.4"], ["400k", "400000"], ["400000", "400000"]]) {
		const scope = makeScope({ value: { ...VALUE } });
		const { controller, face, props, store } = mount(scope, cardRows("handoff"), CARD_TABLES.handoff);
		face.edit("handoffThreshold", typed);
		await tick();
		assert.equal(store.getSnapshot().invalid, false, `${typed} is a draft the card must accept`);
		assert.doesNotMatch(render(props).saveTag ?? "", /disabled/, `${typed} must not block the save`);
		face.save();
		await tick();
		assert.deepEqual(
			scope.calls.map((call) => call.ops),
			[[{ op: "set", path: ["handoffThreshold"], value: stored }]],
			`${typed} must stage ${stored}`,
		);
		controller.dispose();
	}

	// A draft the reader refuses is refused here, rather than staged into a write the Host drops.
	const refused = makeScope({ value: { ...VALUE } });
	const over = mount(refused, cardRows("handoff"), CARD_TABLES.handoff);
	over.face.edit("handoffThreshold", String(MAX_THRESHOLD_RATIO + 0.01));
	await tick();
	assert.equal(over.store.getSnapshot().invalid, true, "a fraction outside the accepted pair must block the save");
	over.face.save();
	await tick();
	assert.equal(refused.calls.length, 0, "and it must never reach the Host");
	over.controller.dispose();
});

test("the card has no tab strip and shows every row at once", () => {
	// Batch AC §2.6 removed `SegmentedTabs`: after the split this card carries nine rows in two headed
	// groups, and the platform's form is already one item per row, so a tab strip only added a click.
	// The property that matters is that every row is in the DOM and visible — no hidden panel can
	// swallow a field the user needs to see.
	const { rendered } = page();
	assert.equal(occurrences(rendered.html, 'role="tablist"'), 0, "no tab list");
	assert.equal(occurrences(rendered.html, 'role="tabpanel"'), 0, "no tab panels");
	assert.equal(occurrences(rendered.html, "dshPcTabs"), 0, "and no tab styling hook");
	const hidden = occurrences(rendered.html, "hidden");
	assert.equal(hidden, 0, "nothing is hidden: every row is on screen");
});
