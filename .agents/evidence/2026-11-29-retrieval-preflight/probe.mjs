/**
 * Preflight for the retrieval design (docs/retrieval-index-design.md): what option A (entry catalog)
 * would cost, and whether the two real documents can even be parsed into entries today.
 *
 * Read-only. Imports this checkout's built lib so the numbers describe HEAD's code.
 *
 * Usage: node probe.mjs <project-root> <maxMemoryChars> [label]
 *
 * The project root must hold `.agents/memory/{MEMORY,CONTEXT}.md`. Prints only sizes, counts and
 * line numbers — never document content, so the output is safe to commit.
 */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const ROOT = process.argv[2];
const CAP = Number(process.argv[3] ?? 54000);
const LABEL = process.argv[4] ?? ROOT;
if (!ROOT) throw new Error("usage: node probe.mjs <project-root> <maxMemoryChars> [label]");

const lib = (name) => new URL(`../../../lib/project-memory/${name}`, import.meta.url).href;
const { sectionsFromMarkdown } = await import(lib("sections.js"));
const { entryTid, stripEntryTid, stampEntryIds } = await import(lib("retirement.js"));
const { loadMemory } = await import(lib("load.js"));
const { buildMemoryInjection, buildContextInjection, documentHeadings, MEMORY_INJECTION, CONTEXT_INJECTION } = await import(lib("injection.js"));

const SECTIONS = ["project", "invariants", "pitfalls", "index"];
const SEP = "─".repeat(70);
const pct = (n, d) => (d === 0 ? "0" : ((n / d) * 100).toFixed(1));
const bytes = (s) => Buffer.byteLength(s, "utf8");

function proseLines(text) {
	const lines = text.replace(/\r\n?/g, "\n").split("\n");
	const out = [];
	let fence;
	for (let i = 0; i < lines.length; i += 1) {
		const line = lines[i];
		const m = /^\s{0,3}(```|~~~)/.exec(line);
		if (m) {
			if (fence === undefined) fence = m[1];
			else if (line.trim().startsWith(fence)) fence = undefined;
			continue;
		}
		if (fence !== undefined || !line.trim()) continue;
		if (/^#{1,6}\s/.test(line) || line.startsWith("- ")) continue;
		out.push(i + 1);
	}
	return out;
}

function catalogOf(text, label) {
	const sections = sectionsFromMarkdown(text);
	if (sections === undefined) {
		console.log(`${label} catalog: UNPARSEABLE — sectionsFromMarkdown returned undefined`);
		const headings = documentHeadings(text);
		console.log(`${label} heading-level fallback: ${headings.length} heading(s): ${headings.join(" | ")}`);
		return undefined;
	}
	let withoutId = 0;
	const totals = {};
	for (const key of SECTIONS) {
		for (const entry of sections[key]) {
			if (entryTid(entry) === undefined) withoutId += 1;
			totals[key] = (totals[key] ?? 0) + 1;
		}
	}
	const stamped = stampEntryIds(sections, new Set());
	const entries = [];
	for (const key of SECTIONS) {
		for (const entry of stamped.sections[key]) {
			const body = stripEntryTid(entry).trim();
			const title = [...body].slice(0, 80).join("").replace(/\s+/g, " ").trim();
			entries.push({ id: entryTid(entry), section: key, title, chars: [...body].length, body });
		}
	}
	const indexable = entries.map(({ id, section, title, chars }) => ({ id, section, title, chars }));
	const json = JSON.stringify({ version: 1, source: "MEMORY.md", entries: indexable });
	const markdown = entries.map((e) => `- [${e.id}] ${e.section} · ${e.title}`).join("\n") + "\n";
	const boundary = /[。；;：:！？!?\n]/;
	const hasClause = entries.filter((e) => boundary.test([...e.body].slice(0, 80).join(""))).length;
	const title60 = (body) => {
		const cp = [...body];
		const slice = cp.slice(0, 60).join("");
		const at = slice.search(/[。；;：:！？!?\n]/);
		return at > 0 ? slice.slice(0, at) : slice;
	};
	const index60 = JSON.stringify({ version: 1, source: "MEMORY.md", entries: entries.map((e) => ({ id: e.id, section: e.section, title: title60(e.body), chars: e.chars })) });
	console.log(`${label} catalog: entries with a clause boundary inside the first 80 chars ${hasClause}/${entries.length}`);
	console.log(`${label} catalog: index.json with 60-char clause titles ${bytes(index60)} bytes (vs ${bytes(json)})`);
	const chars = entries.map((e) => e.chars);
	chars.sort((a, b) => a - b);
	const median = chars[Math.floor(chars.length / 2)];
	const truncated = entries.filter((e) => [...stripEntryTid(e.title)].length >= 80).length;
	console.log(`${label} catalog: sections ${JSON.stringify(totals)} entries ${entries.length}`);
	console.log(`${label} catalog: entries without a stored id ${withoutId} (stamped ${stamped.added.length} new)`);
	console.log(`${label} catalog: entry chars median ${median} p90 ${chars[Math.floor(chars.length * 0.9)]} max ${chars.at(-1)}; entries >800 chars ${chars.filter((c) => c > 800).length}`);
	console.log(`${label} catalog: titles at the 80-char cap ${truncated}`);
	console.log(`${label} catalog: index.json ${bytes(json)} bytes / index.md ${bytes(markdown)} bytes`);
	const lineZh = `其余 ${entries.length} 条在 \`.agents/memory/MEMORY.md\`（目录：\`.agents/memory/index.md\`，可用 \`/memory find\` 查）。`;
	const lineZhShort = `其余 ${entries.length} 条见 \`.agents/memory/index.md\`（\`/memory find\` 可查）。`;
	console.log(`${label} injected line: long ${[...lineZh].length} chars / short ${[...lineZhShort].length} chars`);
	console.log(`${label} injected line within a 400-char budget: ${[...lineZh].length <= 400 ? "yes" : "NO"}`);
	for (const term of ["handoff", "cap", "记忆", "Pitfalls", "406-12", "git", "锁"]) {
		const lower = term.toLowerCase();
		const titleHits = entries.filter((e) => e.title.toLowerCase().includes(lower));
		const bodyHits = entries.filter((e) => e.body.toLowerCase().includes(lower));
		const lines = (bodyHits.length ? bodyHits : titleHits).slice(0, 5).map((e) => `- ${e.section} · ${e.id} · ${e.title.slice(0, 40)}`);
		console.log(`${label} find "${term}": title hits ${titleHits.length}, body hits ${bodyHits.length}; result first-5 ${[...lines.join("\n")].length} chars; full-text variant first-5 ${bodyHits.slice(0, 5).reduce((n, e) => n + e.chars, 0)} chars`);
	}
	return entries;
}

const memoryPath = `${ROOT}/.agents/memory/MEMORY.md`;
const contextPath = `${ROOT}/.agents/memory/CONTEXT.md`;
const memoryText = readFileSync(memoryPath, "utf8");
const contextText = readFileSync(contextPath, "utf8");

console.log(SEP);
console.log(`${LABEL}  cap ${CAP}`);
console.log(`${LABEL}  MEMORY jsChars ${memoryText.length} codepoints ${[...memoryText].length} bytes ${bytes(memoryText)}`);
console.log(`${LABEL}  MEMORY prose lines outside bullets/fences: ${proseLines(memoryText).length}${proseLines(memoryText).length ? ` (line ${proseLines(memoryText).slice(0, 5).join(", ")})` : ""}`);
catalogOf(memoryText, LABEL);

const folded = await loadMemory(ROOT, CAP);
console.log(`${LABEL}  loadMemory: text ${folded.text.length} chars, cappedDropped ${folded.cappedDroppedChars}, source ${folded.source}, damaged ${folded.damaged ?? 0}`);
const injected = buildMemoryInjection(folded.text, ROOT);
const headings = documentHeadings(injected);
console.log(`${LABEL}  injected MEMORY: ${injected.length} chars, headings [${headings.join(" | ")}], pointer-lines ${injected.split("\n").filter((l) => l.startsWith("- `## ")).length}`);
for (const name of ["Project", "Invariants", "Pitfalls", "Index"]) {
	console.log(`${LABEL}  injected MEMORY mentions "${name}": ${injected.includes(name) ? "yes" : "no"}`);
}

const sliced = contextText.trim().slice(0, 32000);
const contextInjected = buildContextInjection(sliced, ROOT);
console.log(`${LABEL}  CONTEXT: file ${contextText.length} chars, slice ${sliced.length}, hidden ${contextText.length - sliced.length}, injected ${contextInjected.length} chars`);
console.log(`${LABEL}  injected CONTEXT headings [${documentHeadings(contextInjected).join(" | ")}]`);
console.log(`${LABEL}  CONTEXT spec keep ${JSON.stringify(CONTEXT_INJECTION.keep)} pointers ${JSON.stringify(Object.keys(CONTEXT_INJECTION.pointers))}`);
console.log(`${LABEL}  MEMORY spec keep ${JSON.stringify(MEMORY_INJECTION.keep)} pointers ${JSON.stringify(Object.keys(MEMORY_INJECTION.pointers))}`);
console.log(SEP);