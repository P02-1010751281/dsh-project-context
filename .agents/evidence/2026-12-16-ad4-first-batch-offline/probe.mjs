// Two-way probe for the AD4 first operation batch (memoryOpLog on, legacy journal).
// Read-only against the real store: every case works on a byte copy under /tmp.
//
// case A (negative control): a reply built on a STALE basis is refused by the basis check and
//   writes nothing — this is the 2026-12-16T06:28:54Z refusal reproduced.
// case B (positive): a reply built on the basis a fresh pass reads now is accepted, and the
//   journal's first `batch` record carries `v: 1` with the single planned op.
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = "/mnt/Data/Projects/dsh-project-context";
const LIB = path.join(ROOT, "lib");
const { loadMemory } = await import(path.join(LIB, "project-memory/load.js"));
const { recordMemoryDocument } = await import(path.join(LIB, "project-memory/memory-store.js"));
const { readMemoryJournal, memoryJournalFile } = await import(path.join(LIB, "project-memory/journal.js"));
const { sectionsFromMarkdown } = await import(path.join(LIB, "project-memory/sections.js"));

const CAP = 64000;

async function freshCopy() {
	const dir = await mkdtemp(path.join(tmpdir(), "ad4-first-batch-"));
	const dst = path.join(dir, ".agents", "memory");
	await mkdir(dst, { recursive: true });
	for (const name of ["MEMORY.md", "memory.jsonl"]) {
		await cp(path.join(ROOT, ".agents", "memory", name), path.join(dst, name));
	}
	return dir;
}

async function errorsOf(root) {
	return (await readFile(path.join(root, ".agents", "memory", "errors.log"), "utf8").catch(() => "")).trim();
}

const probeLine = "- 探针·首笔批次验证临时条目。仅存在于 /tmp 副本。（a01）\n";

// --- case A: stale basis is refused, nothing written ---------------------------------------------
{
	const root = await freshCopy();
	const current = await loadMemory(root, CAP, CAP);
	const staleBasis = current.text.replace("## Project\n", "## Project\n- 陈旧基线探针。（000）\n");
	assert.notEqual(staleBasis, current.text, "the fixture must differ from the store");
	const result = await recordMemoryDocument(root, current.text, CAP, { opLog: true, coreChars: CAP, basisKey: staleBasis });
	assert.equal(result.written, false, "a reply built on a stale basis must not be published");
	assert.match(await errorsOf(root), /the memory changed while this pass's reply was being built/, "the refusal names the basis, not another cause");
	const journal = await readMemoryJournal(memoryJournalFile(root));
	assert.equal(journal.entries.length, 1, "the refusal appended nothing to the journal");
	const renderAfter = await readFile(path.join(root, ".agents", "memory", "MEMORY.md"), "utf8");
	assert.equal(renderAfter, current.text, "the refusal left the render byte-identical");
	console.log("case A ok: stale basis refused, journal + render unchanged");
	await rm(root, { recursive: true, force: true });
}

// --- case B: a fresh basis is accepted, first batch lands with v:1 --------------------------------
{
	const root = await freshCopy();
	const basis = await loadMemory(root, CAP, CAP);
	const doc = basis.text.replace("## Pitfalls\n- ", "## Pitfalls\n" + probeLine + "- ");
	assert.notEqual(doc, basis.text, "the fixture must add one entry");
	const result = await recordMemoryDocument(root, doc, CAP, { opLog: true, coreChars: CAP, basisKey: basis.text });
	assert.deepEqual(result, { written: true, promoted: 0, demoted: 0 }, `the fresh basis must be accepted: ${JSON.stringify(result)}`);
	assert.equal(await errorsOf(root), "", "an accepted batch writes no error line");
	const journal = await readMemoryJournal(memoryJournalFile(root));
	assert.equal(journal.unsupported, 0, "the write introduced no unsupported record");
	assert.equal(journal.damaged, 0, "the write damaged nothing");
	assert.equal(journal.entries.length, 2, "one legacy seed record plus the batch");
	const last = JSON.parse((await readFile(memoryJournalFile(root), "utf8")).trim().split("\n").at(-1));
	assert.deepEqual(Object.keys(last), ["ts", "op", "v", "ops"], "the batch record carries exactly ts/op/v/ops");
	assert.equal(last.op, "batch");
	assert.equal(last.v, 1);
	assert.equal(last.ops.length, 1, "the diff planned exactly one op");
	assert.equal(last.ops[0].op, "add");
	assert.equal(last.ops[0].section, "pitfalls");
	assert.equal(last.ops[0].id, "a01", "the minted id is recorded in the batch");
	const renderAfter = await readFile(path.join(root, ".agents", "memory", "MEMORY.md"), "utf8");
	assert.equal(renderAfter.length, basis.text.length + probeLine.length, "the render grew by exactly the added entry");
	assert.ok(renderAfter.includes("（a01）"), "the render carries the new entry");
	const archive = await readFile(path.join(root, ".agents", "memory", "MEMORY.archive.md"), "utf8").catch(() => undefined);
	assert.ok(archive !== undefined, "the batch write creates the archive view document");
	const sections = sectionsFromMarkdown(renderAfter);
	assert.ok(sections !== undefined, "the rendered core is still a plain four-section document");
	for (const key of ["project", "invariants", "pitfalls", "index"]) {
		assert.ok(sections[key].length > 0, `section ${key} survived`);
	}
	console.log("case B ok: fresh basis accepted, first batch v:1 written, render + archive follow");
	await rm(root, { recursive: true, force: true });
}

const now = await loadMemory(ROOT, CAP, CAP);
console.log("live store: chars=" + now.text.length + " truncated=" + JSON.stringify(now.problem ?? null));
