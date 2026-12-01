/**
 * Project panel: the pure readers behind the right-sidebar page.
 *
 * The page itself is a browser bundle, so these tests import the TypeScript module directly
 * (Node's type stripping) and exercise the two rules that can silently mislead a reader: which
 * document lines count as entries, and what the export says about a decision whose entry is gone
 * or duplicated.
 */

import assert from "node:assert/strict";
import test from "node:test";

import {
	buildExport,
	countOpenTasks,
	frontmatter,
	groupEntries,
	labelOf,
	marksKeyFor,
	parseIndex,
	parseMemory,
	parseSkill,
	parseTask,
	readMarks,
	rootOfMemory,
	writeMarks,
} from "../client/panel/parse.ts";

const DOCUMENT = [
	"## Invariants",
	"- 命名·既定命令集。第一条（29f）",
	"- 预算·schema一处定义。第二条（81a）",
	"",
	"## Pitfalls",
	"- 丢失点·五个都在写前写时。第三条（51c）",
	"- 无 id 的条目。",
].join("\n");

test("parseMemory keeps document order and strips the id suffix", () => {
	const sections = parseMemory(DOCUMENT);
	assert.deepEqual(
		sections.map((section) => section.name),
		["Invariants", "Pitfalls"],
	);
	assert.deepEqual(
		sections[0].entries.map((entry) => entry.id),
		["29f", "81a"],
	);
	assert.equal(sections[1].entries[1].id, undefined);
	assert.equal(sections[1].entries[1].text, "无 id 的条目。");
});

test("parseMemory ignores bullets without a section and bullets outside the document", () => {
	const sections = parseMemory("- 段外条目。\n## 只有标题\n- 段内条目。");
	assert.equal(sections.length, 1);
	assert.equal(sections[0].entries.length, 1);
});

test("parseMemory reads the label from the body's first sentence", () => {
	const [entry] = parseMemory("## A\n- 主题·结论。后半句不算（abc）").flatMap((s) => s.entries);
	assert.equal(entry.label, "主题·结论");
});

test("labelOf truncates long first sentences with an ellipsis", () => {
	const label = labelOf(`${"字".repeat(60)}`);
	assert.equal(label.length, 49);
	assert.ok(label.endsWith("…"));
});

test("parseIndex maps ids to titles and keeps a damaged index empty", () => {
	const titles = parseIndex('{"entries":[{"id":"29f","title":"命名"},{"id":"81a"}]}');
	assert.equal(titles.get("29f")?.title, "命名");
	assert.equal(titles.get("81a")?.title, undefined);
	assert.equal(parseIndex("{oops").size, 0);
});

test("frontmatter reads quoted scalars and leaves the body after the block", () => {
	const { fields, body } = frontmatter('---\nname: "a: b"\ndescription: d\n---\nbody');
	assert.equal(fields.name, "a: b");
	assert.equal(fields.description, "d");
	// The shipped page keeps the newline that closes the block; the body is checked with it.
	assert.equal(body, "\nbody");
});

test("parseSkill falls back to the directory name and detects the autolearn marker", () => {
	const learned = parseSkill("x", "---\ndescription: d\n---\n<!-- autolearn-generated -->\n");
	assert.equal(learned.name, "x");
	assert.equal(learned.managed, true);
	const hand = parseSkill("y", "---\nname: y\n---\nplain");
	assert.equal(hand.managed, false);
});

test("parseTask reads the header quote, the heading fallback and the open-task count", () => {
	const row = parseTask(
		"slug",
		"> status active · lastSeen 2026-11-30 · title 标题\n\n# Project Task: 标题\n\n## Open tasks\n- a\n- b\n\n## Other\n- c",
	);
	assert.equal(row.status, "active");
	assert.equal(row.lastSeen, "2026-11-30");
	assert.equal(row.title, "标题");
	assert.equal(row.openTasks, 2);
	assert.equal(parseTask("bare", "# 另一个标题").title, "另一个标题");
});

test("countOpenTasks stops at the next heading and returns 0 without the section", () => {
	assert.equal(countOpenTasks("## Open tasks\n- a\n- b"), 2);
	assert.equal(countOpenTasks("- a\n- b"), 0);
});

test("groupEntries drops sections that lost every entry", () => {
	const sections = parseMemory("## A\n- 一（aa1）\n## B\n- 二（bb2）");
	const grouped = groupEntries(sections, [sections[0].entries[0]]);
	assert.deepEqual(grouped.map((section) => section.name), ["A"]);
});

test("rootOfMemory returns the workspace root only for the source layout", () => {
	assert.equal(rootOfMemory("/work/p/.agents/memory/MEMORY.md"), "/work/p");
	assert.equal(rootOfMemory("/work/p/other.md"), undefined);
	assert.equal(rootOfMemory(undefined), undefined);
});

test("marksKeyFor falls back to the Session when the project root is unknown", () => {
	assert.equal(marksKeyFor("/work/p", "s1"), "dsh-local-project-panel:marks:v1:/work/p");
	assert.equal(marksKeyFor(undefined, "s1"), "dsh-local-project-panel:marks:v1:session:s1");
});

test("readMarks keeps well-formed decisions and discards malformed ones", () => {
	const store = new Map([["k", JSON.stringify({ a: { verdict: "doubt", reason: "r" }, b: { verdict: "nope" } })]]);
	const previous = globalThis.localStorage;
	globalThis.localStorage = {
		getItem: (key) => store.get(key) ?? null,
		setItem: (key, value) => void store.set(key, value),
	};
	try {
		const marks = readMarks("k");
		assert.deepEqual(Object.keys(marks), ["a"]);
		assert.equal(marks.a.verdict, "doubt");
	} finally {
		globalThis.localStorage = previous;
	}
});

test("writeMarks stores the whole map and reports a refused write without throwing", () => {
	const store = new Map();
	const previous = globalThis.localStorage;
	globalThis.localStorage = {
		getItem: (key) => store.get(key) ?? null,
		setItem: (key, value) => void store.set(key, value),
	};
	try {
		assert.equal(writeMarks("k", { a: { verdict: "retire", reason: "r" } }), true);
		assert.equal(JSON.parse(store.get("k")).a.verdict, "retire");
	} finally {
		globalThis.localStorage = previous;
	}
	assert.equal(writeMarks(undefined, {}), false);
});

test("buildExport names every decision, its reason and the project's own handling", () => {
	const entries = parseMemory("## A\n- 一（aa1）\n- 二（bb2）").flatMap((section) => section.entries);
	const text = buildExport({
		root: "/work/p",
		entries,
		marks: {
			aa1: { verdict: "doubt", reason: "理由一" },
			bb2: { verdict: "retire", reason: "" },
		},
		now: new Date("2026-12-01T09:00:00"),
	});
	assert.ok(text.includes("项目：/work/p"));
	assert.ok(text.includes("共 2 条：质疑 1 · 待退休 1"));
	assert.ok(text.includes("- [质疑] aa1（A）一 —— 理由：理由一"));
	assert.ok(text.includes("- [待退休] bb2（A）二 —— 理由：（未写理由）"));
	assert.ok(text.includes("/memory doubt <id>"));
});

test("buildExport reports an empty decision list and orphaned marks separately", () => {
	const entries = parseMemory("## A\n- 一（aa1）").flatMap((section) => section.entries);
	assert.ok(buildExport({ entries, marks: {}, now: new Date() }).includes("（当前没有任何标记）"));
	const orphan = buildExport({
		entries,
		marks: { zz9: { verdict: "doubt", reason: "" } },
		now: new Date(),
	});
	assert.ok(orphan.includes("另有 1 条标记对应的条目已不在当前文档里（zz9）"));
});

test("buildExport marks a duplicated id as ambiguous", () => {
	const entries = [{ id: "aa1", section: "A", text: "一", label: "一", duplicated: true }];
	const text = buildExport({ entries, marks: { aa1: { verdict: "doubt", reason: "" } }, now: new Date() });
	assert.ok(text.includes("该 id 在文档里出现多次"));
});
