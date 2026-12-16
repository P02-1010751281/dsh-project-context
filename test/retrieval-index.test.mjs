/**
 * The retrieval layer: the derived entry catalog (option A) and the keyword ranking `/memory find`
 * applies (option B).
 *
 * What this pins:
 *  - the catalog is a pure function of the document: one row per entry, the document's own ids, a
 *    title capped at 80 code points, and the same bytes on every rebuild;
 *  - a catalog older than the document (or one that does not parse) is "stale", never trusted, and
 *    the prompt line disappears with it instead of describing a document that is no longer there;
 *  - the three zero states of `/memory find` are different facts with different sentences, in both
 *    languages, and the printed rows are capped while the total is not;
 *  - a document outside the four-section grammar has no catalog at all — the case 406-12's
 *    `MEMORY.md` is in today — and says so instead of printing an empty hit list;
 *  - the real command registration reaches the catalog, so a green pure core cannot hide a handler
 *    that never wires it.
 *
 * Run `pnpm test`, which builds `lib/` first and then runs `node --test`.
 */

import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { apply as applyMemoryEntry } from "../lib/project-memory/index.js";
import { resolvePluginConfig } from "../lib/shared/config.js";
import {
	RETRIEVAL_FIND_LIMIT,
	RETRIEVAL_INDEX_PATH,
	RETRIEVAL_LINE_MAX_CHARS,
	RETRIEVAL_TITLE_CHARS,
	catalogFromDocument,
	catalogStateSync,
	ensureCatalog,
	freshCatalogSync,
	parseCatalog,
	rebuildCatalog,
	retrievalIndexFile,
	retrievalLineSync,
	retrievalTitle,
	retrievalTokens,
	searchMemory,
	serializeCatalog,
} from "../lib/project-memory/retrieval.js";
import { memoryFindReply, memoryFindUsage } from "../lib/project-memory/report.js";
import { renderMemoryDocument } from "../lib/project-memory/sections.js";
import { stampEntryIds } from "../lib/project-memory/retirement.js";
import { memoryFile } from "../lib/shared/paths.js";
import { portsOf } from "./host-ports.mjs";
import { cardApplied } from "./card-config.mjs";

const CAP = 45_000;

/** Four sections with 2 / 3 / 3 / 4 entries = 12, small enough to stay clear of every budget. */
const FIXTURE = {
	project: ["uses dsh", "single package"],
	invariants: ["the journal is the authority", "tier C refuses loss", "one name per fact"],
	pitfalls: ["tsc tagged templates", "handoff fires only at turn end", "the catalog is derived"],
	index: ["docs/README.md", "src/shared/config.ts", "pnpm test", "lib/"],
};

/** The fixture with entry ids stamped, exactly as a pass would leave it. */
function stamped() {
	return stampEntryIds(FIXTURE, new Set()).sections;
}

/** A project root with the memory directory present, holding `text` as MEMORY.md. */
async function project(text, prefix = "dsh-retrieval-") {
	const root = await mkdtemp(path.join(tmpdir(), prefix));
	await mkdir(path.join(root, ".agents", "memory"), { recursive: true });
	if (text !== undefined) await writeFile(memoryFile(root), text, "utf8");
	return root;
}

/** Push the catalog's mtime behind the document's so the next state read is "stale". */
async function ageCatalogBehindDocument(root) {
	const past = new Date(Date.now() - 5_000);
	await utimes(retrievalIndexFile(root), past, past);
}

test("a label-first opening derives as the label, which is what the write-path rule asks for", () => {
	// The rule asks every entry to open with `<subject>·<point>。`; the derived title has to be exactly
	// that label, so the deriver stops at the label's own full stop instead of running into the detail.
	assert.equal(retrievalTitle("记忆超限·改指针段省钱。正文从第二句开始，含 `maxMemoryChars` 与指针段。"), "记忆超限·改指针段省钱");
	// The 20-character shape is the discipline; the 80-code-point cap stays the mechanical bound for a
	// label that ignores it.
	assert.equal([...retrievalTitle(`${"长".repeat(90)}。正文`)].length, RETRIEVAL_TITLE_CHARS);
});

test("the catalog derives one row per entry, keeping the document's ids and section order", async () => {
	const root = await project(renderMemoryDocument(stamped(), CAP).text);
	const text = await readFile(memoryFile(root), "utf8");
	const catalog = catalogFromDocument(text);

	assert.ok(catalog, "a four-section bullet document yields a catalog");
	assert.equal(catalog.version, 2);
	assert.equal(catalog.entries.length, 12, "2 + 3 + 3 + 4 entries");
	assert.deepEqual(
		[...new Set(catalog.entries.map((entry) => entry.section))],
		["Project", "Invariants", "Pitfalls", "Index"],
		"rows follow the document's own section order",
	);
	for (const entry of catalog.entries) {
		assert.match(entry.id, /^[0-9a-f]{3}$/, `every entry keeps its stamped id (${entry.id})`);
		assert.equal(entry.tier, "core", "a document-only catalog has no archive rows");
		assert.ok([...entry.title].length <= 80, `title stays inside 80 code points: ${entry.title.length}`);
		assert.ok(entry.chars > 0, "chars is the body's own length");
	}
	// The title is a clause, not a wall: the fixture's entries all carry a boundary far inside 80.
	assert.equal(retrievalTitle("the journal is the authority. and then more prose"), "the journal is the authority");
	// A body with no boundary at all is cut at the cap, not stored whole.
	assert.equal([...retrievalTitle("长".repeat(200))].length, 80, "a boundary-free title is cut at 80 code points");
});

test("a dot inside a token never ends a title", () => {
	// A version and a path carry dots that are not sentence ends; cutting there turned titles into "pinned at 0".
	assert.equal(retrievalTitle("pinned at 0.2.2-rc.5 today, and the next line matters"), "pinned at 0.2.2-rc.5 today, and the next line matters");
	assert.equal(retrievalTitle("see docs/retrieval-index-design.md for the rule"), "see docs/retrieval-index-design.md for the rule");
	// The rule is "a dot plus whitespace", so a real sentence end still closes the clause.
	assert.equal(retrievalTitle("the journal is the authority. and then more prose"), "the journal is the authority");
});

test("a code span is one token, never a clause end", () => {
	// Cutting inside `` `cordis.patch.yml` `` produced the title "`cordis", which answers nothing.
	assert.equal(
		retrievalTitle("`cordis.patch.yml` maps each host id to the package path"),
		"`cordis.patch.yml` maps each host id to the package path",
	);
	// A separator between two settings is inside the span: the scan skips code, it does not only rely on whitespace.
	assert.equal(
		retrievalTitle("配置 `maxMemoryChars: 54000; maxOutputTokens: 49152` 的写法"),
		"配置 `maxMemoryChars: 54000; maxOutputTokens: 49152` 的写法",
	);
	// A dot inside a span is skipped, so the first boundary found is the ASCII sentence end after "now".
	assert.equal(retrievalTitle("run `a.b` now. then stop"), "run `a.b` now");
});

test("a colon introduces a clause instead of ending one", () => {
	// "安装面：…" used to be cut down to "安装面", hiding every fact the entry carried.
	assert.equal(retrievalTitle("安装面：`~/.dsh/profiles` 钉 git pin"), "安装面：`~/.dsh/profiles` 钉 git pin");
});

test("the same document serializes to the same bytes, and the stored catalog parses back", async () => {
	const root = await project(renderMemoryDocument(stamped(), CAP).text);
	const text = await readFile(memoryFile(root), "utf8");
	const first = serializeCatalog(catalogFromDocument(text));
	const second = serializeCatalog(catalogFromDocument(text));

	assert.equal(first, second, "a rebuild is deterministic");
	assert.deepEqual(parseCatalog(first), catalogFromDocument(text), "the parse round-trips");
	assert.equal(parseCatalog("not json"), undefined, "a corrupt file is not a catalog");
	assert.equal(parseCatalog('{"version":3,"entries":[]}'), undefined, "an unknown version is not a catalog");
	assert.equal(parseCatalog('{"version":1,"entries":[]}'), undefined, "a v1 catalog from before the tier field is not a catalog");
	assert.equal(parseCatalog('{"version":1,"entries":[{"id":1}]}'), undefined, "a malformed row is not a catalog");
	assert.equal(parseCatalog('{"version":2,"entries":[{"id":"abc","section":"Index","title":"t","chars":1}]}'), undefined, "a row without a tier is malformed");
});

test("a catalog older than the document is stale; a rebuild makes it fresh again", async () => {
	const root = await project(renderMemoryDocument(stamped(), CAP).text);
	assert.equal(catalogStateSync(root), "missing", "no catalog yet");
	assert.equal(freshCatalogSync(root), undefined);
	assert.equal(await ensureCatalog(root), true, "ensure builds the missing catalog");

	assert.equal(catalogStateSync(root), "ok");
	assert.equal(freshCatalogSync(root)?.entries.length, 12);
	assert.equal(await ensureCatalog(root), false, "a fresh catalog is not rebuilt");

	await ageCatalogBehindDocument(root);
	assert.equal(catalogStateSync(root), "stale", "the document is newer than the catalog");
	assert.equal(freshCatalogSync(root), undefined);
	assert.equal(await ensureCatalog(root), true, "ensure repairs the stale catalog");
	assert.equal(catalogStateSync(root), "ok");
});

test("a corrupt catalog is treated as stale rather than trusted", async () => {
	const root = await project(renderMemoryDocument(stamped(), CAP).text);
	await rebuildCatalog(root);
	await writeFile(retrievalIndexFile(root), "{ not a catalog", "utf8");
	assert.equal(catalogStateSync(root), "stale", "a catalog that does not parse must be rebuilt");
	assert.equal(freshCatalogSync(root), undefined);
	assert.equal(await ensureCatalog(root), true, "and ensure rebuilds it");
	assert.equal(catalogStateSync(root), "ok");
});

test("a document outside the four-section grammar has no catalog at all", async () => {
	// 406-12's MEMORY.md today: a preamble blockquote and two prose paragraphs make the document
	// opaque, so neither the catalog nor `/memory find` may pretend to describe it.
	const opaque = "# Project Memory\n\n> a pointer line\n\n## Project\n\n- one\n\nsome prose\n\n## Invariants\n- two\n\n## Pitfalls\n- three\n\n## Index\n- four\n";
	const root = await project(opaque);
	assert.equal(catalogFromDocument(opaque), undefined, "an opaque document yields no catalog");
	assert.equal(await rebuildCatalog(root), false, "and no catalog is written");
	assert.equal(catalogStateSync(root), "missing", "with no document to describe, there is no catalog");

	// A catalog that exists while the document is opaque is stale-adjacent: say the document is the
	// problem, not that the query missed.
	await writeFile(memoryFile(root), renderMemoryDocument(stamped(), CAP).text, "utf8");
	await rebuildCatalog(root);
	await writeFile(memoryFile(root), opaque, "utf8");
	const older = new Date(Date.now() - 5_000);
	await utimes(memoryFile(root), older, older);
	assert.equal(catalogStateSync(root), "unparseable", "a fresh catalog over an opaque document names the document");
	const outcome = await searchMemory(root, "one");
	assert.equal(outcome.state, "unparseable");
});

test("the injected line names the catalog, stays inside the budget, and disappears without one", async () => {
	const root = await project(renderMemoryDocument(stamped(), CAP).text);
	assert.equal(retrievalLineSync(root, "zh"), "", "no catalog, no line");

	await rebuildCatalog(root);
	const zh = retrievalLineSync(root, "zh");
	const en = retrievalLineSync(root, "en");
	assert.ok(zh.includes(RETRIEVAL_INDEX_PATH), zh);
	assert.ok(zh.includes("12 条"), "the line names the entry count");
	assert.ok(en.includes("12 entries"), en);
	assert.ok([...zh].length <= RETRIEVAL_LINE_MAX_CHARS, `zh line stays inside the budget: ${[...zh].length}`);
	assert.ok([...en].length <= RETRIEVAL_LINE_MAX_CHARS, `en line stays inside the budget: ${[...en].length}`);
	assert.ok(!zh.includes("the journal is the authority"), "entry bodies never enter the prompt through the line");

	await ageCatalogBehindDocument(root);
	assert.equal(retrievalLineSync(root, "zh"), "", "a stale catalog degrades the prompt instead of lying");
});

test("the catalog line names both readers, not only the user's command", async () => {
	// The line is prompt context, so the model is a reader too: naming only `/memory find` — a command
	// only the user can type — advertises a lever the reader cannot pull.
	const root = await project(renderMemoryDocument(stamped(), CAP).text);
	await rebuildCatalog(root);

	const zh = retrievalLineSync(root, "zh");
	const en = retrievalLineSync(root, "en");
	assert.ok(zh.includes("/memory find"), "the user's command stays named");
	assert.ok(zh.includes("模型可直接读取"), zh);
	assert.ok(zh.includes("MEMORY.md"), "the model is pointed at the bodies as well");
	assert.ok(en.includes("/memory find"), en);
	assert.ok(en.includes("the model reads this file"), en);
	assert.ok(en.includes("MEMORY.md"), en);
	assert.ok([...zh].length <= RETRIEVAL_LINE_MAX_CHARS, `zh line stays inside the budget: ${[...zh].length}`);
	assert.ok([...en].length <= RETRIEVAL_LINE_MAX_CHARS, `en line stays inside the budget: ${[...en].length}`);
});

test("search ranks a title match above a body-only match and prints at most five rows", async () => {
	// Seven entries carry the term, one of them in its leading clause; the total must stay honest
	// while the printed rows are capped.
	const sections = {
		// The term sits past the 80-character title prefix, so these are body-only hits.
		project: Array.from({ length: 6 }, () => `${"x".repeat(90)} cap`),
		invariants: ["cap is the leading clause. and then more"],
		pitfalls: [],
		index: [],
	};
	const root = await project(renderMemoryDocument(stampEntryIds(sections, new Set()).sections, CAP).text);
	await rebuildCatalog(root);

	const outcome = await searchMemory(root, "cap");
	assert.equal(outcome.state, "ok");
	assert.equal(outcome.total, 7, "the total counts every hit");
	assert.equal(outcome.hits.length, RETRIEVAL_FIND_LIMIT, "the printed rows are capped");
	assert.match(outcome.hits[0].title, /^cap is the leading clause/, "a title hit ranks first");
	assert.equal(outcome.hits[0].section, "Invariants");
});

test("a query is text, never a pattern, and an unmatched query is a measured zero", async () => {
	const root = await project(renderMemoryDocument(stamped(), CAP).text);
	await rebuildCatalog(root);

	assert.equal((await searchMemory(root, ".*")).total, 0, "regex metacharacters are not interpreted");
	assert.equal((await searchMemory(root, "no-such-term-anywhere")).total, 0);
	assert.equal((await searchMemory(root, "the journal")).total, 2, "a multi-token query matches entries carrying either token");
	assert.deepEqual(retrievalTokens("Handoff-Pressure 记忆"), ["handoff", "pressure", "记忆"], "ASCII words plus whole CJK runs");
	assert.deepEqual(retrievalTokens("记忆体"), ["记忆", "忆体"], "a CJK run is bigrammed");
	assert.deepEqual(retrievalTokens("a"), [], "one-character ASCII words are not indexed");
});

test("the three zero states are different facts, in both languages", () => {
	const missing = memoryFindReply({ state: "missing" }, "x", "zh");
	const stale = memoryFindReply({ state: "stale" }, "x", "en");
	const unparseable = memoryFindReply({ state: "unparseable" }, "x", "zh");
	const empty = memoryFindReply({ state: "ok", total: 0, hits: [] }, "nope", "en");
	const hit = memoryFindReply({ state: "ok", total: 7, hits: [{ id: "abc", section: "Index", tier: "core", title: "a title", chars: 10 }] }, "x", "en");

	assert.match(missing.text, /目录尚未建立/);
	assert.match(stale.text, /catalog is stale/);
	assert.match(unparseable.text, /四段语法/);
	assert.match(empty.text, /no matches for "nope"/);
	assert.equal(hit.kind, "success");
	assert.match(hit.text.split("\n")[0], /^Memory find: 7 match\(es\); showing the first 1:$/, "the first line carries the uncapped total");
	assert.equal(hit.text.split("\n")[1], "- core · Index · abc · a title");
	assert.match(memoryFindUsage("zh"), /^用法：\/memory find <关键词>/);
	assert.match(memoryFindUsage("en"), /^Usage: \/memory find <keyword>/);
});

/** One fake host around the real entry composition, so the command handler runs as registered. */
function fakeHost(root, id = "session-find") {
	const commands = new Map();
	const ctx = {
		logger: { info() {}, warn() {}, error() {} },
		get: () => undefined,
		llm: {},
		on: () => () => undefined,
		commands: { register: (command) => commands.set(command.name, command) },
		systemPrompt: { context: () => undefined },
		effect: (fn) => fn(),
		fiber: { config: undefined },
	};
	const agent = {
		session: {
			id,
			header: { cwd: root, createdAt: Date.now() },
			snapshotEvents: () => [],
			deriveMessages: () => [],
			deriveEventMessage: () => null,
			requestHeader: () => undefined,
		},
	};
	return { ctx, commands, agent };
}

const applyMemory = cardApplied(applyMemoryEntry, "memory");

test("the real command registration reaches the catalog, and resolves the language at the handler", async () => {
	const root = await project(renderMemoryDocument(stamped(), CAP).text);
	await rebuildCatalog(root);
	const { ctx, commands, agent } = fakeHost(root);
	applyMemory(ctx, { memoryEnabled: true });

	const command = commands.get("memory");
	assert.ok(command, "the entry registered /memory");
	const signal = new AbortController().signal;

	const hit = await command.handler({ agent, rawInput: "find handoff", signal });
	assert.equal(hit.kind, "success");
	assert.match(hit.text, /^Memory find: 1 match\(es\); showing the first 1:/, hit.text);
	assert.match(hit.text, /handoff fires only at turn end/);

	const usage = await command.handler({ agent, rawInput: "find", signal });
	assert.equal(usage.kind, "error", "a missing query is a usage error, not an empty search");
	assert.match(usage.text, /^Usage: \/memory find <keyword>/);

	const chineseSession = {
		...agent.session,
		// `conversationMessages` falls back to `deriveMessages()` when the event log is empty, and the
		// language detector reads `source.kind` off each message.
		deriveMessages: () => [{ role: "user", source: { kind: "user" }, content: [{ type: "text", text: "记忆检索" }] }],
	};
	const zh = await command.handler({ agent: { ...agent, session: chineseSession }, rawInput: "find 记忆", signal });
	assert.ok(zh.text.startsWith("记忆检索："), `the receipt follows the session's language: ${zh.text}`);
});

test("a landed consolidation rebuilds the catalog from the bytes it wrote", async () => {
	// The wiring under test is the pass's: a green core with no rebuild would leave the catalog
	// describing the previous document, and this case is the only one that can see it.
	const root = await project(renderMemoryDocument(stamped(), CAP).text);
	const calls = [];
	const ctx = {
		get: () => undefined,
		logger: { info() {}, warn() {} },
		llm: {
			stream(options) {
				calls.push(options);
				const prompt = options.messages[0].content.map((block) => block.text ?? "").join("\n");
				const shown = /<existing-memory>\n([\s\S]*?)\n<\/existing-memory>/.exec(prompt)[1];
				return (async function* generate() {
					yield { type: "text-delta", text: JSON.stringify({ memory_markdown: shown, context: { title: "t", summary: "s", key_points: [], open_tasks: [] } }) };
				})();
			},
		},
	};
	const agent = {
		options: { provider: "test-provider", model: "test-model" },
		session: { id: "session-catalog-rebuild", header: { cwd: root, createdAt: Date.now() }, snapshotEvents: () => [], deriveMessages: () => [], requestHeader: () => undefined },
	};
	const config = resolvePluginConfig({ maxTokens: 8192, maxOutputTokens: 32_768, consolidateTurns: 1 });

	await utimes(retrievalIndexFile(root), new Date(0), new Date(0)).catch(() => undefined);
	const { consolidateProject } = await import("../lib/project-memory/index.js");
	const report = await consolidateProject(portsOf(ctx), config, agent, { force: true, silent: true });

	assert.equal(report.status, "updated", JSON.stringify(report));
	assert.equal(calls.length, 1, "fixture: the pass really called the model");
	const catalog = freshCatalogSync(root);
	assert.ok(catalog, "the landed write rebuilt the catalog");
	assert.equal(catalog.entries.length, 12, "from the document the pass wrote");
	const stored = JSON.parse(await readFile(retrievalIndexFile(root), "utf8"));
	assert.equal(stored.entries.length, 12);
});
