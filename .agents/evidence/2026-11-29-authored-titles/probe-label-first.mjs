/**
 * Would "the first sentence IS the label" reach authored-title recall — and is 24 characters long?
 *
 * The proposal is a write-path discipline, not a schema: the consolidation pass writes each entry so its
 * first sentence is a short label, and the existing `retrievalTitle` (first sentence, cap 80) then derives
 * that label with no new field. This probe simulates it faithfully: it builds `label。body`, derives the
 * title with the shipped `retrievalTitle`, and runs the same ranking as `probe.mjs`.
 *
 * Read-only. Prints numbers.
 */
import fs from "node:fs";
import path from "node:path";

const root = "/mnt/Data/Projects/dsh-project-context";
const here = path.join(root, ".agents/evidence/2026-11-29-authored-titles");
const lib = (relative) => import(path.join(root, "lib", relative));
const { retrievalTitle, retrievalTokens } = await lib("project-memory/retrieval.js");
const { sectionsFromMarkdown } = await lib("project-memory/sections.js");
const { entryTid, stripEntryTid } = await lib("project-memory/retirement.js");
const { MEMORY_SECTIONS } = await lib("project-memory/memory-schema.js");
const cp = (text) => [...text].length;

// Frozen corpus, like `probe.mjs`: a consolidation pass rewrites MEMORY.md, so joining frozen labels
// to the live file crashes on the ids it no longer has (the review reproduced that exit 1).
const snapshot = JSON.parse(fs.readFileSync(path.join(here, "snapshot.json"), "utf8"));
const entries = fs.readFileSync(path.join(here, "entries.tsv"), "utf8").split("\n").filter(Boolean).map((line) => {
	const [id, ...rest] = line.split("\t");
	return { id, body: rest.join("\t") };
});

const authored = new Map(
	fs.readFileSync(path.join(here, "authored-titles.tsv"), "utf8").split("\n").filter(Boolean).map((line) => {
		const [id, title] = line.split("\t");
		return [id, title.trim()];
	}),
);
const cap = (text, size) => [...text].slice(0, size).join("").replace(/[，,、：:；;。.\s]+$/, "");

const cases = ["queries-fixed.tsv", "queries-blind.tsv"].flatMap((file) =>
	fs.readFileSync(path.join(here, file), "utf8").split("\n").filter(Boolean).map((line) => {
		const [query, id] = line.split("\t");
		return { query: query.trim(), id: id.trim() };
	}),
);

/** Entries with `label。body`, and the title the shipped deriver reads back off them. */
function labelFirst(size) {
	return entries.map((entry) => {
		const label = size === undefined ? authored.get(entry.id) : cap(authored.get(entry.id), size);
		const body = `${label}。${entry.body}`;
		return { id: entry.id, body, title: retrievalTitle(body), label };
	});
}

function rank(rows, query) {
	const wanted = retrievalTokens(query);
	const ranked = [];
	rows.forEach((row, order) => {
		const titleTokens = new Set(retrievalTokens(row.title));
		const bodyTokens = new Set(retrievalTokens(row.body));
		let score = 0;
		for (const token of wanted) {
			if (titleTokens.has(token)) score += 2;
			else if (bodyTokens.has(token)) score += 1;
		}
		if (score > 0) ranked.push({ id: row.id, order, score });
	});
	ranked.sort((left, right) => right.score - left.score || left.order - right.order);
	return ranked.map((row) => row.id);
}

const baseline = entries.map((entry) => ({ id: entry.id, body: entry.body, title: retrievalTitle(entry.body) }));
const recall = (rows) => {
	let five = 0;
	let ten = 0;
	for (const one of cases) {
		const where = rank(rows, one.query).indexOf(one.id);
		const at = where < 0 ? 99 : where + 1;
		if (at <= 5) five += 1;
		if (at <= 10) ten += 1;
	}
	return { five, ten, total: cases.length };
};

console.log("== control: does `retrievalTitle` read the label back? ==");
for (const size of [undefined, 24, 16, 12, 8]) {
	const rows = labelFirst(size);
	const mismatch = rows.filter((row) => row.title !== row.label);
	console.log(`  label cap ${size ?? "none"}: ${rows.length - mismatch.length}/${rows.length} titles equal the label${mismatch.length ? ` (e.g. ${mismatch[0].id}: "${mismatch[0].title}")` : ""}`);
}

console.log("\n== recall (same 21 queries) ==");
const base = recall(baseline);
console.log(`  today: derived first sentence, cap 80          ${base.five}/${base.total} top-5, ${base.ten}/${base.total} top-10`);
for (const size of [undefined, 24, 16, 12, 8]) {
	const rows = labelFirst(size);
	const result = recall(rows);
	const added = rows.reduce((sum, row) => sum + cp(row.label) + 1, 0);
	const avgLabel = (rows.reduce((sum, row) => sum + cp(row.label), 0) / rows.length).toFixed(1);
	console.log(`  label-first, label cap ${String(size ?? "none").padEnd(4)}  ${result.five}/${result.total} top-5, ${result.ten}/${result.total} top-10 (avg label ${avgLabel} chars, +${added} chars prepended; doc would be ${snapshot.documentChars + added}, cap 54000)`);
}

console.log("\n== where the characters sit ==");
const labelChars = entries.reduce((sum, entry) => sum + cp(authored.get(entry.id)), 0);
const firstSentenceChars = entries.reduce((sum, entry) => sum + cp(retrievalTitle(entry.body)), 0);
console.log(JSON.stringify({ authoredLabelChars: labelChars, derivedTitleCharsCap80: firstSentenceChars, documentChars: snapshot.documentChars, headroom: snapshot.cap - snapshot.documentChars, labels: entries.length }));
