/**
 * Does an *authored* title change `/memory find` recall, where a body-prefix title did not?
 *
 * The earlier experiment (`.agents/evidence/2026-11-29-hard-title-schema`) tested titles that were
 * prefixes of the body. The strong-model review called that a blind spot: a prefix can only reweight
 * words the body already has, so it cannot bridge a query whose vocabulary the entry never uses.
 * This probe holds the ranking fixed and swaps only the title text, with titles authored blind by a
 * model that never saw the queries.
 *
 * Read-only: it prints numbers and writes nothing.
 */
import fs from "node:fs";
import path from "node:path";

const root = "/mnt/Data/Projects/dsh-project-context";
const here = path.join(root, ".agents/evidence/2026-11-29-authored-titles");
const lib = (relative) => import(path.join(root, "lib", relative));

const { retrievalTitle, retrievalTokens, searchMemory } = await lib("project-memory/retrieval.js");
const { sectionsFromMarkdown } = await lib("project-memory/sections.js");
const { entryTid, stripEntryTid } = await lib("project-memory/retirement.js");
const { MEMORY_SECTIONS } = await lib("project-memory/memory-schema.js");
const cp = (text) => [...text].length;

// The corpus is frozen at the snapshot the titles were authored from: a consolidation pass rewrites
// MEMORY.md, so measuring against the live file would compare labels for entries that no longer exist.
const snapshot = JSON.parse(fs.readFileSync(path.join(here, "snapshot.json"), "utf8"));
const doc = fs.readFileSync(path.join(root, ".agents/memory/MEMORY.md"), "utf8");
const liveSections = sectionsFromMarkdown(doc);
const liveEntries = [];
for (const spec of MEMORY_SECTIONS) {
	for (const raw of liveSections[spec.heading.toLowerCase()]) {
		const body = stripEntryTid(raw).trim();
		if (!body) continue;
		liveEntries.push({ id: entryTid(raw) ?? "", section: spec.heading, body });
	}
}
const entries = fs.readFileSync(path.join(here, "entries.tsv"), "utf8").split("\n").filter(Boolean).map((line) => {
	const [id, ...rest] = line.split("\t");
	return { id, section: "", body: rest.join("\t") };
});

/** `<id>\t<title>` lines, validated: every entry covered exactly once, no shared title. */
function readTitles(file, options = {}) {
	const allowShared = options.allowShared === true;
	const map = new Map();
	for (const line of fs.readFileSync(file, "utf8").split("\n")) {
		if (!line.trim()) continue;
		const [id, ...rest] = line.split("\t");
		const title = rest.join("\t").trim();
		if (!id || !title) continue;
		if (map.has(id)) throw new Error(`duplicate id in ${file}: ${id}`);
		map.set(id, title);
	}
	const missing = entries.filter((entry) => !map.has(entry.id)).map((entry) => entry.id);
	if (missing.length > 0) throw new Error(`${file} misses ${missing.length} id(s): ${missing.slice(0, 5).join(", ")}`);
	const seen = new Map();
	let shared = 0;
	for (const [id, title] of map) {
		if (seen.has(title)) {
			if (!allowShared) throw new Error(`shared title "${title}" by ${seen.get(title)} and ${id}`);
			shared += 1;
		}
		seen.set(title, id);
	}
	if (shared > 0) console.log(`note: ${shared} shared title(s) tolerated for this run`);
	return map;
}

const authored = readTitles(process.env.TITLES_FILE ?? path.join(here, "authored-titles.tsv"), { allowShared: Boolean(process.env.TITLES_FILE) });
const titles = { derived: entries.map((entry) => retrievalTitle(entry.body)), authored: entries.map((entry) => authored.get(entry.id)) };

/** The shipped ranking rule (`searchMemory`): a title token scores 2, a body token 1, ties keep document order. */
function rank(titleOf, query) {
	const wanted = retrievalTokens(query);
	const ranked = [];
	entries.forEach((entry, order) => {
		const titleTokens = new Set(retrievalTokens(titleOf[order]));
		const bodyTokens = new Set(retrievalTokens(entry.body));
		let score = 0;
		for (const token of wanted) {
			if (titleTokens.has(token)) score += 2;
			else if (bodyTokens.has(token)) score += 1;
		}
		if (score > 0) ranked.push({ id: entry.id, order, score });
	});
	ranked.sort((left, right) => right.score - left.score || left.order - right.order);
	return ranked.map((row) => row.id);
}

function readCases(file) {
	return fs.readFileSync(file, "utf8").split("\n").filter((line) => line.trim()).map((line) => {
		const [query, id] = line.split("\t");
		return { query: query.trim(), id: id?.trim() };
	});
}

const fixed = readCases(path.join(here, "queries-fixed.tsv"));
const blind = fs.existsSync(path.join(here, "queries-blind.tsv")) ? readCases(path.join(here, "queries-blind.tsv")) : [];

// Control 1: the replica must reproduce the shipped command, or every number below measures the probe
// instead of the product.
const liveIds = new Set(liveEntries.map((entry) => entry.id));
const snapshotIds = new Set(entries.map((entry) => entry.id));
const sameCorpus = liveIds.size === snapshotIds.size && [...liveIds].every((id) => snapshotIds.has(id));
let controlMismatch = 0;
if (sameCorpus) for (const one of [...fixed, ...blind]) {
	const shipped = await searchMemory(root, one.query);
	if (shipped.state !== "ok") throw new Error(`catalog not ok for ${one.query}: ${shipped.state}`);
	const shippedIds = shipped.hits.map((hit) => hit.id);
	const replica = rank(titles.derived, one.query).slice(0, 5);
	if (shippedIds.join(",") !== replica.join(",")) {
		controlMismatch += 1;
		console.log(`CONTROL MISMATCH [${one.query}] shipped=${shippedIds.join(",")} replica=${replica.join(",")}`);
	}
}
console.log(sameCorpus
	? `control 1 — replica vs shipped /memory find: ${controlMismatch} mismatch(es) over ${fixed.length + blind.length} queries`
	: `control 1 — skipped: the live document changed since the snapshot (${liveIds.size} live vs ${snapshotIds.size} snapshot ids)`);

// Control 2: a word that occurs nowhere must find nothing, so a hit above is not an accident of
// tokenization. The token is checked against the document itself first (`qqzjx` has no substring hit).
const absentToken = "qqzjxw";
const absentRanksClean = !doc.toLowerCase().includes(absentToken) && rank(titles.authored, absentToken).length === 0;
console.log(`control 2 — an absent word ("${absentToken}") finds nothing: ${absentRanksClean}`);

function report(label, cases) {
	const tally = { derived5: 0, authored5: 0, derived10: 0, authored10: 0, located: 0 };
	const rows = [];
	for (const one of cases) {
		const target = one.id ? entries.find((entry) => entry.id === one.id) : undefined;
		if (!target) {
			rows.push(`  [${one.query}] target id not in document: ${one.id}`);
			continue;
		}
		tally.located += 1;
		const position = (titleOf) => {
			const where = rank(titleOf, one.query).indexOf(target.id);
			return where < 0 ? 99 : where + 1;
		};
		const derived = position(titles.derived);
		const withTitle = position(titles.authored);
		if (derived <= 5) tally.derived5 += 1;
		if (withTitle <= 5) tally.authored5 += 1;
		if (derived <= 10) tally.derived10 += 1;
		if (withTitle <= 10) tally.authored10 += 1;
		// A query token the body never uses is the case an authored title can bridge, and the case a
		// body-prefix title cannot; count them so a flat result is interpretable.
		const wanted = retrievalTokens(one.query);
		const bodyTokens = new Set(retrievalTokens(target.body));
		const titleTokens = new Set(retrievalTokens(authored.get(target.id)));
		const absent = wanted.filter((token) => !bodyTokens.has(token));
		const bridged = absent.filter((token) => titleTokens.has(token));
		rows.push(`  [${one.query}] ${target.id}: derived #${derived} -> authored #${withTitle} (query tokens missing from body: ${absent.length}/${wanted.length}; of those, the authored title supplies ${bridged.length})`);
	}
	console.log(`\n== ${label}: ${tally.located}/${cases.length} located ==`);
	for (const row of rows) console.log(row);
	console.log(`top-5 hit: derived ${tally.derived5}/${tally.located}, authored ${tally.authored5}/${tally.located}; top-10: derived ${tally.derived10}, authored ${tally.authored10}`);
}

report("A. fixed query set (same 11 as the prefix experiment)", fixed);
if (blind.length > 0) report("B. blind query set (written without seeing the titles)", blind);

// D. Is the gain the title's *content* or just its *weight*? The ranking doubles a token found in the
// title; a short title concentrates the entry's own vocabulary into that doubled slot. If raising the
// weight of a derived title reproduces the gain, the lever is scoring, not a stored title.
function rankWeighted(titleOf, query, titleWeight) {
	const wanted = retrievalTokens(query);
	const ranked = [];
	entries.forEach((entry, order) => {
		const titleTokens = new Set(retrievalTokens(titleOf[order]));
		const bodyTokens = new Set(retrievalTokens(entry.body));
		let score = 0;
		for (const token of wanted) {
			if (titleTokens.has(token)) score += titleWeight;
			else if (bodyTokens.has(token)) score += 1;
		}
		if (score > 0) ranked.push({ id: entry.id, order, score });
	});
	ranked.sort((left, right) => right.score - left.score || left.order - right.order);
	return ranked.map((row) => row.id);
}
const allCases = [...fixed, ...blind].filter((one) => entries.some((entry) => entry.id === one.id));
console.log("\n== D. weight sweep, derived titles only (top-5 / top-10 over " + allCases.length + " queries) ==");
for (const weight of [1, 2, 3, 4]) {
	let five = 0;
	let ten = 0;
	for (const one of allCases) {
		const where = rankWeighted(titles.derived, one.query, weight).indexOf(one.id);
		const position = where < 0 ? 99 : where + 1;
		if (position <= 5) five += 1;
		if (position <= 10) ten += 1;
	}
	console.log(`  title weight ${weight}: ${five}/${allCases.length} top-5, ${ten}/${allCases.length} top-10`);
}

// E. Can a *derived* title get the same gain, with no schema and no pass change? The authored title's
// advantage looks like salience, not vocabulary: it names the few tokens that carry the entry. Derive
// those instead — the entry's rarest tokens by document frequency — and re-run the same ranking.
const documentFrequency = new Map();
for (const entry of entries) {
	for (const token of new Set(retrievalTokens(entry.body))) documentFrequency.set(token, (documentFrequency.get(token) ?? 0) + 1);
}
function salientTitle(body, size) {
	const tokens = [...new Set(retrievalTokens(body))];
	tokens.sort((left, right) => (documentFrequency.get(left) ?? 0) - (documentFrequency.get(right) ?? 0) || right.length - left.length);
	return tokens.slice(0, size).join(" ");
}
console.log("\n== E. derived salient tokens as the title (no storage, no pass change) ==");
for (const size of [4, 6, 8]) {
	const salient = entries.map((entry) => salientTitle(entry.body, size));
	let five = 0;
	let ten = 0;
	for (const one of allCases) {
		const where = rank(salient, one.query).indexOf(one.id);
		const position = where < 0 ? 99 : where + 1;
		if (position <= 5) five += 1;
		if (position <= 10) ten += 1;
	}
	console.log(`  ${size} salient tokens: ${five}/${allCases.length} top-5, ${ten}/${allCases.length} top-10 (sample: ${salient[0]})`);
}

// Cost: what the titles would cost the catalog line, and if written into the document, the document.
const catalogLine = (titleOf) => cp(entries.map((entry, index) => `${entry.id}·${titleOf[index]}`).join("；"));
const authoredChars = entries.reduce((sum, entry) => sum + cp(authored.get(entry.id)) + 1, 0);
const derivedChars = entries.reduce((sum, entry) => sum + cp(titles.derived[entries.indexOf(entry)]) + 1, 0);
console.log("\n== C. cost ==");
console.log(JSON.stringify({
	entries: entries.length,
	documentChars: snapshot.documentChars,
	avgAuthoredTitle: (entries.reduce((sum, entry) => sum + cp(authored.get(entry.id)), 0) / entries.length).toFixed(1),
	authoredShortest: Math.min(...entries.map((entry) => cp(authored.get(entry.id)))),
	catalogLineAuthored: catalogLine(titles.authored),
	catalogLineDerivedCap80: catalogLine(titles.derived),
	inDocumentAddedChars: authoredChars,
	derivedTitleChars: derivedChars,
	headroom: snapshot.cap - snapshot.documentChars,
}));
