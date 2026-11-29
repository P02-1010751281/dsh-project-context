/**
 * Does "the first sentence is the label" cost characters in a real rewrite?
 *
 * §7 measured the *prepend* form (`label。body`, +2,830..+2,978 chars). This probe measures the other
 * form: rewrite the opening so the label does the work the original opening already did. The question is
 * the net character delta, and whether anything was lost while paying it.
 *
 * Inputs (same directory): `rewrite-input.tsv` = `<id>\t<label>\t<body>`; `rewrite-output.tsv` =
 * `<id>\t<newBody>`. Read-only.
 */
import fs from "node:fs";
import path from "node:path";

const root = "/mnt/Data/Projects/dsh-project-context";
const here = path.join(root, ".agents/evidence/2026-11-29-authored-titles");
const lib = (relative) => import(path.join(root, "lib", relative));
const { retrievalTitle } = await lib("project-memory/retrieval.js");
const cp = (text) => [...text].length;

const inputs = fs.readFileSync(path.join(here, "rewrite-input.tsv"), "utf8").split("\n").filter(Boolean).map((line) => {
	const [id, label, ...rest] = line.split("\t");
	return { id, label, body: rest.join("\t") };
});

const outputs = new Map(
	fs.readFileSync(path.join(here, "rewrite-output.tsv"), "utf8").split("\n").filter(Boolean).map((line) => {
		const [id, ...rest] = line.split("\t");
		return [id, rest.join("\t")];
	}),
);

/** Every backticked token and every number in the body: the literals a rewrite may not drop. */
function literals(body) {
	const found = new Set();
	for (const match of body.matchAll(/`([^`]+)`/g)) found.add(match[1]);
	for (const match of body.matchAll(/\d[\d.,]*/g)) found.add(match[0]);
	return found;
}

let oldTotal = 0;
let newTotal = 0;
let failures = 0;
const rows = [];
for (const entry of inputs) {
	const next = outputs.get(entry.id);
	if (next === undefined) {
		console.log(`MISSING OUTPUT ${entry.id}`);
		failures += 1;
		continue;
	}
	const delta = cp(next) - cp(entry.body);
	oldTotal += cp(entry.body);
	newTotal += cp(next);
	const derived = retrievalTitle(next);
	const labelFirst = next.startsWith(`${entry.label}。`);
	const derivedIsLabel = derived === entry.label;
	const lost = [...literals(entry.body)].filter((token) => !next.includes(token));
	if (!labelFirst || !derivedIsLabel || lost.length > 0) failures += 1;
	rows.push({
		id: entry.id,
		oldChars: cp(entry.body),
		newChars: cp(next),
		delta,
		labelFirst,
		derivedIsLabel,
		lostLiterals: lost.slice(0, 6),
	});
}

rows.sort((left, right) => left.oldChars - right.oldChars);
for (const row of rows) {
	console.log(
		`  [${row.id}] ${String(row.oldChars).padStart(4)} -> ${String(row.newChars).padStart(4)} chars (${row.delta >= 0 ? "+" : ""}${row.delta})` +
		`  labelFirst=${row.labelFirst} derivedIsLabel=${row.derivedIsLabel}` +
		(row.lostLiterals.length > 0 ? `  LOST=${row.lostLiterals.join(", ")}` : ""),
	);
}
const delta = newTotal - oldTotal;
console.log(
	JSON.stringify(
		{
			entries: rows.length,
			failures,
			oldTotal,
			newTotal,
			delta,
			deltaPerEntry: (delta / rows.length).toFixed(1),
			projectedFor234: Math.round((delta / rows.length) * 234),
			headroom: 90,
		},
		null,
		0,
	),
);

// Does replacing 10 openings with label-first text change the queries that were already answerable?
const { retrievalTokens } = await lib("project-memory/retrieval.js");
const all = fs.readFileSync(path.join(here, "entries.tsv"), "utf8").split("\n").filter(Boolean).map((line) => {
	const [id, ...rest] = line.split("\t");
	const replaced = outputs.get(id);
	return { id, body: replaced ?? rest.join("\t") };
});
const cases = ["queries-fixed.tsv", "queries-blind.tsv"].flatMap((file) =>
	fs.readFileSync(path.join(here, file), "utf8").split("\n").filter(Boolean).map((line) => {
		const [query, id] = line.split("\t");
		return { query: query.trim(), id: id.trim() };
	}),
);
function rank(rows, query) {
	const wanted = retrievalTokens(query);
	const ranked = [];
	rows.forEach((row, order) => {
		const titleTokens = new Set(retrievalTokens(retrievalTitle(row.body)));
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
const original = fs.readFileSync(path.join(here, "entries.tsv"), "utf8").split("\n").filter(Boolean).map((line) => {
	const [id, ...rest] = line.split("\t");
	return { id, body: rest.join("\t") };
});
let before = 0;
let after = 0;
const position = (rows, one) => {
	const where = rank(rows, one.query).indexOf(one.id);
	return where < 0 ? 99 : where + 1;
};
for (const one of cases) {
	if (position(original, one) <= 5) before += 1;
	if (position(all, one) <= 5) after += 1;
}
console.log(JSON.stringify({ top5Before: before, top5After: after, queries: cases.length, replaced: outputs.size }));

