// 2026-11-29 catalog-as-prompt re-measurement, after the title rule fix (`a5923ba`).
//
// Question: the earlier measurement (`2026-11-29-index-retrieval-quality`) said shipping the whole
// catalog instead of the inline `Pitfalls` section would save ~17 K characters per turn. That was
// measured while titles were cut at `.` / `：` and 26% were shorter than 12 code points. Titles are
// now whole clauses, so the catalog is bigger. Re-measure the line cost, the recall, and the title
// variants on the same real store.
//
// Read-only: derives everything from MEMORY.md with the shipped lib; writes nothing.
// Usage: node probe.mjs [projectRoot]
// Exit 0 = every control held; 1 = a control failed (numbers still print).

import fs from "node:fs";
import path from "node:path";

const root = process.argv[2] ?? "/mnt/Data/Projects/dsh-project-context";
const lib = (relative) => import(path.join(root, "lib", relative));
const { searchMemory, retrievalTitle, retrievalTokens, RETRIEVAL_FIND_LIMIT } = await lib("project-memory/retrieval.js");
const { sectionsFromMarkdown } = await lib("project-memory/sections.js");
const { entryTid, stripEntryTid } = await lib("project-memory/retirement.js");
const { MEMORY_SECTIONS } = await lib("project-memory/memory-schema.js");

const cp = (text) => [...text].length;
const doc = fs.readFileSync(path.join(root, ".agents/memory/MEMORY.md"), "utf8");
const stored = JSON.parse(fs.readFileSync(path.join(root, ".agents/memory/index.json"), "utf8"));
const sections = sectionsFromMarkdown(doc);
const entries = [];
for (const spec of MEMORY_SECTIONS) {
	for (const raw of sections[spec.heading.toLowerCase()]) {
		const body = stripEntryTid(raw).trim();
		if (body === "") continue;
		entries.push({ id: entryTid(raw) ?? "", section: spec.heading, body, title: retrievalTitle(body) });
	}
}

// The shipped ranking, replayed so a rank past `RETRIEVAL_FIND_LIMIT` is visible. C1 keeps it honest.
function replay(query) {
	const wanted = retrievalTokens(query);
	const ranked = [];
	entries.forEach((entry, order) => {
		const title = new Set(retrievalTokens(entry.title));
		const body = new Set(retrievalTokens(entry.body));
		let score = 0;
		for (const token of wanted) {
			if (title.has(token)) score += 2;
			else if (body.has(token)) score += 1;
		}
		if (score > 0) ranked.push({ ...entry, score, order });
	});
	ranked.sort((left, right) => right.score - left.score || left.order - right.order);
	return ranked;
}

const results = [];
const control = (name, ok, detail) => {
	results.push(ok);
	console.log(`[${ok ? "PASS" : "FAIL"}] ${name} — ${detail}`);
};

const CASES = [
	["记忆撞上限怎么办", ["e7f"]],
	["超限归档瘦身", ["a47"]],
	["handoff 什么时候自动触发", ["dd3"]],
	["索引文件要不要提交", ["—absent from the document—"]],
	["变异怎么证明有效", ["f80"]],
	["profile 的 pin 怎么抬", ["6fc"]],
	["模型能不能自己查记忆", ["cbd"]],
	["注入是整篇还是按段", ["a44"]],
	["工作树干净但文件 mtime 很新", ["485"]],
	["子代理会不会被交接掉", ["c81"]],
	["归档会话的索引行怎么补", ["6df"]],
	["配置键改名会怎样", ["efa"]],
];

// C1: the local replay reproduces the shipped top-5, or every rank below is fiction.
let agree = 0;
for (const [query] of CASES) {
	const shipped = (await searchMemory(root, query)).hits.map((hit) => hit.id).join(",");
	const replayed = replay(query).slice(0, RETRIEVAL_FIND_LIMIT).map((entry) => entry.id).join(",");
	if (shipped === replayed) agree += 1;
}
control("C1 the replay reproduces the shipped top-5 on every case", agree === CASES.length, `${agree}/${CASES.length}`);

// C2: a query nobody wrote matches nothing.
const zero = await searchMemory(root, "zzqxjv");
control("C2 an absent word matches no entry", zero.state === "ok" && zero.total === 0, `${zero.state} total=${zero.total}`);

// C3: the catalog on disk and the parsed document describe the same entries.
control("C3 catalog count equals parsed entry count", stored.entries.length === entries.length, `${stored.entries.length} vs ${entries.length}`);

// C4: a verbatim sentence ranks its own entry first.
const verbatim = "根 `/mnt/Data/Projects/dsh-project-context` 是一个 npm 包";
const first = replay(verbatim)[0];
control("C4 a verbatim sentence ranks its own entry first", first?.id === "916", `${first?.id}`);

// A. cost of the catalog line with whole titles, and of the cap / soft-boundary variants.
const HARD = /[。．；;！？!?\n]/;
function titleWith(body, cap, soft) {
	const flat = body.replace(/\s+/g, " ").trim();
	const chars = [...flat];
	const head = chars.slice(0, cap).join("");
	let inCode = false;
	for (let i = 0; i < head.length; i += 1) {
		const char = head[i];
		if (char === "`") { inCode = !inCode; continue; }
		if (inCode) continue;
		if (HARD.test(char)) return head.slice(0, i).trim();
		if (char === "." && (head[i + 1] === undefined || /\s/.test(head[i + 1]))) return head.slice(0, i).trim();
	}
	if (chars.length <= cap) return flat;
	if (soft) {
		inCode = false;
		for (let i = Math.min(cap, chars.length) - 1; i >= Math.floor(cap * 0.37); i -= 1) {
			const char = chars[i];
			if (char === "`") { inCode = !inCode; continue; }
			if (inCode) continue;
			if (/[，,、]/.test(char)) return chars.slice(0, i).join("").trim();
		}
	}
	return head;
}
const lineOf = (titles) => entries.map((entry, index) => `${entry.id}·${titles[index]}`).join("；");
const stats = (titles) => ({
	line: cp(lineOf(titles)),
	sum: titles.reduce((total, title) => total + cp(title), 0),
	short: titles.filter((title) => cp(title) < 12).length,
});

console.log("\n=== A. catalog line cost (id·title joined by ；) ===");
const whole = entries.map((entry) => entry.title);
console.log(`whole titles            line ${cp(lineOf(whole))} ch | title sum ${stats(whole).sum} | short<12 ${stats(whole).short}`);
for (const cap of [80, 60, 40]) {
	for (const soft of [false, true]) {
		const titles = entries.map((entry) => titleWith(entry.body, cap, soft));
		const changed = titles.filter((title, index) => title !== whole[index]).length;
		const s = stats(titles);
		console.log(`cap ${cap} soft=${soft ? "on " : "off"} line ${String(s.line).padStart(5)} ch | title sum ${String(s.sum).padStart(5)} | short<12 ${s.short} | changed ${String(changed).padStart(3)}`);
	}
}
const storedSum = stored.entries.reduce((total, entry) => total + cp(entry.title), 0);
const storedShort = stored.entries.filter((entry) => cp(entry.title) < 12).length;
console.log(`stored index.json       title sum ${storedSum} | short<12 ${storedShort}/${stored.entries.length} | samples ${stored.entries.slice(1, 4).map((entry) => JSON.stringify(cp(entry.title) < 20 ? entry.title : entry.title.slice(0, 12))).join(" ")}`);

// B. recall of the shipped ranking: the rank of the entry a reader would call the answer.
console.log("\n=== B. rank of the answer entry (shipped ranking) ===");
let hit5 = 0;
for (const [query, expected] of CASES) {
	const ranked = replay(query);
	const ids = ranked.map((entry) => entry.id);
	const ranks = expected.map((id) => (ids.includes(id) ? ids.indexOf(id) + 1 : "absent"));
	if (ranks.some((rank) => typeof rank === "number" && rank <= 5)) hit5 += 1;
	const top = ranked.slice(0, 5).map((entry, index) => `${index + 1}.${entry.id}`).join(" ");
	console.log(`  ${query}  expected=${expected.join("/")} rank=${ranks.join("/")} | top5: ${top}`);
}
console.log(`  answer in top-5: ${hit5}/${CASES.length}`);

console.log(`\nRESULT: ${results.filter((ok) => !ok).length} control(s) failed`);
process.exit(results.every(Boolean) ? 0 : 1);
