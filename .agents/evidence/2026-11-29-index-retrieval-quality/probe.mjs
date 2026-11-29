// 2026-11-29 index retrieval quality probe.
//
// Question: can the retrieval catalog (`.agents/memory/index.json`) become the injection surface —
// i.e. ship the catalog / its hits instead of the whole Pitfalls section — without losing recall?
//
// The probe drives the shipped `lib/project-memory/retrieval.js` on the real store, then replays the
// same ranking locally so it can measure counterfactuals (cutoff, bilingual alias expansion) that the
// shipped module cannot express. The local replay is only credible if it reproduces the shipped
// top-5 byte for byte, so that is control C1 and the probe fails when it drifts.
//
// Usage: node probe.mjs [projectRoot]
// Exit 0 = every control held; exit 1 = a control failed (the numbers may still print).

import fs from "node:fs";
import path from "node:path";

const root = process.argv[2] ?? "/mnt/Data/Projects/dsh-project-context";
const lib = (relative) => import(path.join(root, "lib", relative));
const {
	searchMemory,
	retrievalTokens,
	retrievalTitle,
	RETRIEVAL_FIND_LIMIT,
	RETRIEVAL_LINE_MAX_CHARS,
} = await lib("project-memory/retrieval.js");
const { sectionsFromMarkdown } = await lib("project-memory/sections.js");
const { entryTid, stripEntryTid } = await lib("project-memory/retirement.js");
const { MEMORY_SECTIONS } = await lib("project-memory/memory-schema.js");
const { MEMORY_INJECTION, renderProgressiveBody } = await lib("project-memory/injection.js");

const readonly = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const doc = readonly(".agents/memory/MEMORY.md");
const catalog = JSON.parse(readonly(".agents/memory/index.json"));

// Queries are user-style: written the way a person asks, not quoted from a title. Each expectation is
// an entry that a reader of the document would call the answer; several cases accept either of two ids
// because the fact is legitimately split across two entries.
const CASES = [
	["记忆撞上限怎么办", ["e7f"]],
	["超限归档瘦身", ["9a5", "916"]],
	["handoff 什么时候自动触发", ["eef"]],
	["索引文件要不要提交", ["9da"]],
	["变异怎么证明有效", ["63a", "65c"]],
	["profile 的 pin 怎么抬", ["6fc"]],
	["模型能不能自己查记忆", ["cbd"]],
	["注入是整篇还是按段", ["5c3"]],
	["工作树干净但文件 mtime 很新", ["485"]],
	["子代理会不会被交接掉", ["29d", "970"]],
	["归档会话的索引行怎么补", ["228", "6df"]],
	["配置键改名会怎样", ["efa"]],
];

// A prototype alias table, not shipped: the document is Chinese but its identifiers and the user's
// questions are bilingual, and the shipped tokenizer has no bridge between the two vocabularies.
const PAIRS = [
	["记忆", "memory"], ["交接", "handoff"], ["注入", "injection"], ["索引", "index"], ["归档", "archive"],
	["预算", "budget"], ["变异", "mutation"], ["回执", "receipt"], ["会话", "session"], ["整理", "consolidate"],
	["检索", "retrieval"], ["技能", "skill"], ["清理", "purge"], ["任务", "task"], ["提交", "commit"],
	["配置", "config"], ["上限", "cap"], ["裁剪", "clip"], ["保留", "keep"], ["阈值", "threshold"],
	["压缩", "compaction"], ["种子", "seed"], ["插件", "plugin"], ["设置", "settings"], ["目录", "catalog"],
	["条目", "entry"], ["文档", "doc"], ["证据", "evidence"], ["边界", "boundary"], ["模型", "model"],
];
const ZH_TO_EN = new Map(PAIRS);
const EN_TO_ZH = new Map(PAIRS.map(([zh, en]) => [en, zh]));

// The document's own entries, parsed exactly as the catalog derives them: `searchableEntries` strips the
// trailing id, drops an empty body, and takes the title as the body's leading clause.
const sections = sectionsFromMarkdown(doc);
const entries = [];
for (const spec of MEMORY_SECTIONS) {
	for (const raw of sections[spec.heading.toLowerCase()]) {
		const body = stripEntryTid(raw).trim();
		if (body === "") continue;
		entries.push({ id: entryTid(raw) ?? "", body, title: retrievalTitle(body) });
	}
}
const titleTokens = entries.map((entry) => new Set(retrievalTokens(entry.title)));
const bodyTokens = entries.map((entry) => new Set(retrievalTokens(entry.body)));
const documentFrequency = new Map();
for (const tokens of bodyTokens) for (const token of tokens) documentFrequency.set(token, (documentFrequency.get(token) ?? 0) + 1);

/** The shipped ranking, replayed: title tokens weigh 2, body tokens 1, ties keep document order. */
function rank(query, options = {}) {
	const { expand = false, idf = false } = options;
	let wanted = retrievalTokens(query);
	if (expand) {
		const extra = new Set();
		for (const token of wanted) {
			if (ZH_TO_EN.has(token)) extra.add(ZH_TO_EN.get(token));
			if (EN_TO_ZH.has(token)) extra.add(EN_TO_ZH.get(token));
		}
		wanted = [...new Set([...wanted, ...extra])];
	}
	const scored = [];
	for (let index = 0; index < entries.length; index++) {
		let score = 0;
		for (const token of wanted) {
			// IDF is a counterfactual, never the shipped rule: it down-weights the tokens that every entry
			// shares (记忆, 文件, 提交) so a rare word can outrank a common one.
			const weight = idf ? Math.log(1 + entries.length / (documentFrequency.get(token) ?? 1)) : 1;
			if (titleTokens[index].has(token)) score += 2 * weight;
			else if (bodyTokens[index].has(token)) score += 1 * weight;
		}
		if (score > 0) scored.push({ id: entries[index].id, score, order: index });
	}
	scored.sort((left, right) => right.score - left.score || left.order - right.order);
	return scored;
}

const controls = [];
const record = (name, held, detail) => {
	controls.push({ name, held, detail });
	console.log(`[${held ? "PASS" : "FAIL"}] ${name}${detail ? " — " + detail : ""}`);
};

console.log("=== C. controls ===");
// C1: the local replay must reproduce the shipped top-5, or every counterfactual below is fiction.
let replayMismatch = 0;
for (const [query] of CASES) {
	const shipped = await searchMemory(root, query);
	if (shipped.state !== "ok") { replayMismatch++; continue; }
	const shippedIds = shipped.hits.map((hit) => hit.id);
	const localIds = rank(query).slice(0, RETRIEVAL_FIND_LIMIT).map((hit) => hit.id);
	if (shippedIds.join(",") !== localIds.join(",")) {
		replayMismatch++;
		console.log(`  drift on ${query}: shipped ${shippedIds.join(",")} local ${localIds.join(",")}`);
	}
}
record("C1 local replay reproduces the shipped top-5 on every case", replayMismatch === 0, `${CASES.length - replayMismatch}/${CASES.length}`);

// C2: an impossible query must find nothing, so a nonzero recall below cannot come from matching everything.
const voidResult = await searchMemory(root, "zzzznonexistentquerytoken");
record("C2 an absent word matches no entry", voidResult.state === "ok" && voidResult.total === 0, `state=${voidResult.state} total=${voidResult.state === "ok" ? voidResult.total : "n/a"}`);

// C3: the catalog must describe the document it claims to describe.
record("C3 catalog entry count equals the parsed entry count", catalog.entries.length === entries.length, `catalog=${catalog.entries.length} parsed=${entries.length}`);

// C4: a verbatim sentence of one entry must rank first — the easy end of the scale.
const probeEntry = entries.find((entry) => [...entry.body].length > 60);
const verbatim = [...probeEntry.body].slice(10, 40).join("");
const verbatimTop = rank(verbatim)[0];
record("C4 a verbatim sentence ranks its own entry first", verbatimTop?.id === probeEntry.id, `${probeEntry.id} -> ${verbatimTop?.id}`);

console.log("\n=== A. recall on user-style queries ===");
const ARMS = [
	{ name: "current", options: {} },
	{ name: "alias", options: { expand: true } },
	{ name: "idf", options: { idf: true } },
];
const rows = [];
for (const arm of ARMS) {
	for (const cutoff of [5, 10, 20]) {
		let hit = 0;
		const misses = [];
		for (const [query, expected] of CASES) {
			const ranked = rank(query, arm.options);
			const position = ranked.findIndex((candidate) => expected.includes(candidate.id));
			if (position >= 0 && position < cutoff) hit++;
			else misses.push(`${query}@${position < 0 ? "absent" : position + 1}`);
		}
		rows.push({ arm: arm.name, cutoff, hit, total: CASES.length, misses });
		console.log(`${arm.name.padEnd(8)}@${String(cutoff).padStart(2)}: ${hit}/${CASES.length}${misses.length ? "  miss: " + misses.join("  ") : ""}`);
	}
}

console.log("\n=== B. what a hit line would show (the title) ===");
const shortTitles = catalog.entries.filter((entry) => [...entry.title].length < 12);
const median = (values) => [...values].sort((left, right) => left - right)[Math.floor(values.length / 2)];
console.log(`titles shorter than 12 code points: ${shortTitles.length}/${catalog.entries.length} (${Math.round((shortTitles.length / catalog.entries.length) * 100)}%)`);
console.log(`title length median ${median(catalog.entries.map((entry) => [...entry.title].length))} code points, sum ${catalog.entries.reduce((sum, entry) => sum + [...entry.title].length, 0)}`);
for (const entry of shortTitles.slice(0, 10)) console.log(`  ${entry.section} ${entry.id} ${JSON.stringify(entry.title)}`);
// A title that ends mid-token is the failure: the body continues with the very characters a reader needs.
const midToken = catalog.entries.filter((entry) => /[`/.]$/.test(entry.title)).length;
console.log(`titles ending in a backtick, slash or dot (cut inside a token): ${midToken}`);

console.log("\n=== D. per-turn cost of each injection shape ===");
const shape = (keep, pointers) => ({ keep, pointers, heading: MEMORY_INJECTION.heading, instruction: MEMORY_INJECTION.instruction, path: MEMORY_INJECTION.path });
const pointerTo = (headings) => Object.fromEntries(headings.map((heading) => [heading, { zh: "需要时读它。", en: "read it." }]));
const injections = [
	["current (Invariants+Pitfalls inline, Project/Index pointer)", renderProgressiveBody(doc, MEMORY_INJECTION, "zh", root).length],
	["only Invariants inline", renderProgressiveBody(doc, shape(["Invariants"], pointerTo(["Project", "Pitfalls", "Index"])), "zh", root).length],
	["nothing inline (four pointers)", renderProgressiveBody(doc, shape([], pointerTo(["Project", "Invariants", "Pitfalls", "Index"])), "zh", root).length],
	["whole document inline", renderProgressiveBody(doc, shape(["Project", "Invariants", "Pitfalls", "Index"], {}), "zh", root).length],
];
for (const [name, chars] of injections) console.log(`${String(chars).padStart(6)} chars  ${name}`);
const catalogLine = catalog.entries.map((entry) => `${entry.id}·${entry.title}`).join("；");
console.log(`${String(catalogLine.length).padStart(6)} chars  whole catalog in the prompt (id·title, one line)`);
console.log(`${String(RETRIEVAL_LINE_MAX_CHARS).padStart(6)} chars  the shipped catalog line's ceiling (it prints a count, not titles)`);
const twentyHits = rank(CASES[0][0], { expand: true }).slice(0, 20);
const hitLine = twentyHits.reduce((sum, hit) => {
	const entry = catalog.entries.find((candidate) => candidate.id === hit.id);
	return sum + [...(entry?.title ?? "")].length + 12;
}, 0);
console.log(`${String(hitLine).padStart(6)} chars  a 20-hit answer for one query (~12 chars of receipt chrome per line)`);
console.log(`document ${doc.length} chars, catalog ${readonly(".agents/memory/index.json").length} bytes, entries ${entries.length}`);

const failed = controls.filter((control) => !control.held);
console.log(`\nRESULT: ${failed.length === 0 ? "0 controls failed" : `${failed.length} control(s) failed: ${failed.map((control) => control.name).join("; ")}`}`);
if (failed.length > 0) process.exitCode = 1;
