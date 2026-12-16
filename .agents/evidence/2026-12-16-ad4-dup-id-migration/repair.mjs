// Repair the legacy memory document's duplicate entry ids (spec §9.7: an id is unique inside the
// two views). Three pairs collide here — eaf, 6f0, 228 — because three hex is a 4096-wide space and
// 251 entries hit the birthday bound. The writer keeps an existing stamp verbatim, so the collision
// survived every legacy pass; the first operation-log write refuses it instead
// (`entry id eaf appears in both the core and the archive view`).
//
// Default is a dry run: it prints the stamps it would replace. `--write` records the repaired
// document through the plugin's own write path, under the memory lock, as a legacy whole-document
// replacement (the journal holds no v1 record yet, so that shape is still accepted).
//
// Keep the first occurrence in document order and re-mint the later one, the same rule
// `stampEntryIds` applies to the 4-hex truncation collision: the first stamp is the older
// identity, and `tidFor` derives a deterministic fresh id from the body plus the used set.
const ROOT = "/mnt/Data/Projects/dsh-project-context";
const CAP = 64000;
const KEYS = ["project", "invariants", "pitfalls", "index"];

const { loadMemory, recordMemoryDocument } = await import(`${ROOT}/lib/project-memory/memory-store.js`);
const { sectionsFromMarkdown, renderMemoryDocument } = await import(`${ROOT}/lib/project-memory/sections.js`);
const { entryTid, mintEntryId, stripEntryTid } = await import(`${ROOT}/lib/project-memory/retirement.js`);
const { withMemoryLock } = await import(`${ROOT}/lib/shared/lock.js`);
const { memoryFile } = await import(`${ROOT}/lib/shared/project-state.js`);

const write = process.argv.includes("--write");
const loaded = await loadMemory(ROOT, CAP);
if (loaded.unreadable) throw new Error("the memory store is unreadable");
const sections = sectionsFromMarkdown(loaded.text);
if (sections === undefined) throw new Error("the memory document is not a plain four-section bullet document");

const before = KEYS.flatMap((key) => sections[key]);
const used = new Set();
for (const entry of before) {
	const tid = entryTid(entry);
	if (tid !== undefined) used.add(tid);
}

const seen = new Set();
const out = { project: [], invariants: [], pitfalls: [], index: [] };
const changes = [];
for (const key of KEYS) {
	for (const entry of sections[key]) {
		const tid = entryTid(entry);
		if (tid === undefined) throw new Error(`entry without an id: ${entry.slice(0, 60)}`);
		if (!seen.has(tid)) {
			seen.add(tid);
			out[key].push(entry);
			continue;
		}
		const body = stripEntryTid(entry).trimEnd();
		const fresh = mintEntryId(entry, used);
		used.add(fresh);
		out[key].push(`${body}（${fresh}）`);
		changes.push({ section: key, keptId: tid, newId: fresh, body: body.slice(0, 70) });
	}
}

const rendered = renderMemoryDocument(out, CAP);
const after = KEYS.flatMap((key) => out[key]);
const bodiesOf = (rows) => rows.map((entry) => stripEntryTid(entry).trimEnd());
const idsOf = (rows) => rows.map((entry) => entryTid(entry));
const bodiesEqual = JSON.stringify(bodiesOf(before)) === JSON.stringify(bodiesOf(after));
const finalIds = idsOf(after);
const report = {
	before: { chars: loaded.text.length, entries: before.length },
	changes,
	after: { chars: rendered.text.length, entries: after.length },
	checks: {
		bodiesEqual,
		idsUnique: new Set(finalIds).size === after.length && finalIds.every(Boolean),
		lossy: { sectionDropped: rendered.sectionDropped, droppedItems: rendered.droppedItems, itemTruncated: rendered.itemTruncated },
	},
};
console.log(JSON.stringify(report, null, 2));
if (!bodiesEqual) throw new Error("the repair would change an entry body");
if (new Set(finalIds).size !== after.length) throw new Error("the repair left a duplicate id");
if (rendered.sectionDropped !== 0 || rendered.droppedItems !== 0 || rendered.itemTruncated !== 0) throw new Error("the repair render is lossy");
if (!write) {
	console.log("dry run — pass --write to record the repaired document");
	process.exit(0);
}
const result = await withMemoryLock(memoryFile(ROOT), () => recordMemoryDocument(ROOT, rendered.text, CAP, { opLog: false }));
console.log(JSON.stringify({ write: result }));
