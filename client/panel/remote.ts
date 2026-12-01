/**
 * The panel's data path: read the three sources for one Session through the product's
 * `remote.workspaceFiles` namespace — `read` for one file, `list` for one directory, both scoped by
 * the tab's Session and both cancelled by the tab's own signal.
 *
 * The namespace is typed structurally here on purpose: its generated types live in the Host's
 * typert protocol package, which a profile bundle does not depend on. The shape is the one the
 * Remote serves (`RemoteResult<T>` = `{ ok }` or `{ ok: false, error }`), so a host-side change
 * would surface as a compile error at the adapter in `register.ts`, not as a silent guess.
 */

import { INDEX_PATH, MEMORY_PATH, SKILLS_DIR, TASKS_DIR } from "./paths.ts";
import { groupEntries, parseIndex, parseMemory, parseSkill, parseTask, rootOfMemory } from "./parse.ts";
import type { Loaded, MemoryEntry, PanelState, SkillRow, TaskRow } from "./types.ts";

/** How many files the panel opens at once; a skill directory can hold dozens. */
const READ_CONCURRENCY = 6;

/** One Remote failure: the stable code plus the Host's message. */
export interface RemoteFailure {
	readonly code: string;
	readonly message: string;
}

/** One successful file read; `eof: false` means the page cap cut the document. */
export interface RemoteFile {
	readonly text: string;
	readonly absolutePath: string;
	readonly eof?: boolean;
}

/** One listing row. */
export interface RemoteListingEntry {
	readonly name: string;
	readonly type: string;
}

/** One successful directory listing. */
export interface RemoteListing {
	readonly entries: readonly RemoteListingEntry[];
}

/** The `read`/`list` pair the page needs; see the module comment on why it is structural. */
export interface WorkspaceFiles {
	read(
		sessionId: string,
		path: string,
		range: Record<string, never>,
		signal: AbortSignal,
	): Promise<{ ok: true; value: RemoteFile } | { ok: false; error: RemoteFailure }>;
	list(
		sessionId: string,
		path: string,
		signal: AbortSignal,
	): Promise<{ ok: true; value: RemoteListing } | { ok: false; error: RemoteFailure }>;
}

/** A successful read, normalized: one page of text plus where it came from. */
interface ReadOk {
	readonly ok: true;
	readonly text: string;
	readonly absolutePath: string;
	/** True when the Host's page cap cut the file. */
	readonly truncated: boolean;
}

/** A failed read, normalized to the code plus message. */
interface ReadFail {
	readonly ok: false;
	readonly code: string;
	readonly message: string;
}

/**
 * Read one UTF-8 file.
 * @param files - the workspace file Remote.
 * @param sessionId - authorizing Session.
 * @param path - workspace-relative path.
 * @param signal - cancellation.
 * @returns the file, or the failure code.
 */
async function readFile(
	files: WorkspaceFiles,
	sessionId: string,
	path: string,
	signal: AbortSignal,
): Promise<ReadOk | ReadFail> {
	const result = await files.read(sessionId, path, {}, signal);
	if (!result.ok) return { ok: false, code: result.error.code, message: result.error.message };
	return {
		ok: true,
		text: result.value.text,
		absolutePath: result.value.absolutePath,
		// One page is the default; a document past it must not look complete.
		truncated: result.value.eof === false,
	};
}

/**
 * Read up to {@link READ_CONCURRENCY} files at once, keeping the input order.
 * @param paths - the paths to read.
 * @param load - one path's reader.
 * @returns the results in order.
 */
async function readTogether<T>(
	paths: readonly string[],
	load: (path: string) => Promise<T>,
): Promise<T[]> {
	const results: T[] = [];
	for (let start = 0; start < paths.length; start += READ_CONCURRENCY) {
		const chunk = paths.slice(start, start + READ_CONCURRENCY);
		results.push(...(await Promise.all(chunk.map(load))));
	}
	return results;
}

/**
 * Read every skill's `SKILL.md`.
 * @param files - the workspace file Remote.
 * @param sessionId - authorizing Session.
 * @param signal - cancellation.
 * @returns the rows; `ok: false` means the directory itself is unreadable.
 */
export async function loadSkills(
	files: WorkspaceFiles,
	sessionId: string,
	signal: AbortSignal,
): Promise<Loaded<SkillRow>> {
	const listing = await files.list(sessionId, SKILLS_DIR, signal);
	if (!listing.ok) return { ok: false, code: listing.error.code, rows: [] };
	const names = listing.value.entries
		.filter((entry) => entry.type === "directory")
		.map((entry) => entry.name)
		.sort((left, right) => left.localeCompare(right));
	const rows = await readTogether(names, async (name) => {
		const file = await readFile(files, sessionId, `${SKILLS_DIR}/${name}/SKILL.md`, signal);
		return file.ok
			? parseSkill(name, file.text)
			: { name, description: "", managed: false, missing: true };
	});
	return { ok: true, rows };
}

/**
 * Read every task document.
 * @param files - the workspace file Remote.
 * @param sessionId - authorizing Session.
 * @param signal - cancellation.
 * @returns the rows; `ok: false` means the directory read failed for a reason other than absence.
 */
export async function loadTasks(
	files: WorkspaceFiles,
	sessionId: string,
	signal: AbortSignal,
): Promise<Loaded<TaskRow>> {
	const listing = await files.list(sessionId, TASKS_DIR, signal);
	if (!listing.ok) {
		// A project without a tasks directory is the ordinary case: an empty
		// list, not a failure. Anything else is a real read failure.
		return { ok: listing.error.code === "workspace-file/not-found", code: listing.error.code, rows: [] };
	}
	const names = listing.value.entries
		.filter((entry) => entry.type === "file" && entry.name.endsWith(".md"))
		.map((entry) => entry.name)
		.sort((left, right) => left.localeCompare(right));
	const rows = await readTogether(names, async (name) => {
		const file = await readFile(files, sessionId, `${TASKS_DIR}/${name}`, signal);
		return file.ok
			? parseTask(name.slice(0, -3), file.text)
			: { slug: name.slice(0, -3), missing: true, title: "读取失败", openTasks: 0 };
	});
	return { ok: true, rows };
}

/**
 * Read the three sources for one Session.
 * @param files - the workspace file Remote.
 * @param sessionId - authorizing Session.
 * @param signal - cancellation.
 * @returns the page state.
 */
export async function loadProject(
	files: WorkspaceFiles,
	sessionId: string,
	signal: AbortSignal,
): Promise<PanelState> {
	const [memory, index] = await Promise.all([
		readFile(files, sessionId, MEMORY_PATH, signal),
		readFile(files, sessionId, INDEX_PATH, signal),
	]);
	if (!memory.ok) {
		return memory.code === "workspace-file/not-found"
			? { phase: "absent", code: memory.code }
			: { phase: "failed", detail: `${memory.code}: ${memory.message}` };
	}
	const sections = parseMemory(memory.text);
	const titles = index.ok ? parseIndex(index.text) : new Map();
	const entries: MemoryEntry[] = [];
	for (const section of sections) {
		for (const entry of section.entries) {
			const known = entry.id === undefined ? undefined : titles.get(entry.id);
			entries.push({
				...entry,
				label: known === undefined || known.title === undefined ? entry.label : known.title,
			});
		}
	}
	// Entry ids are short sha256 prefixes, so two entries can share one (the
	// journal keeps both). The marks key on the id because that is what the
	// `/memory doubt <id>` verb takes, so a collision has to be visible.
	const counts = new Map<string, number>();
	for (const entry of entries) {
		if (entry.id === undefined) continue;
		counts.set(entry.id, (counts.get(entry.id) ?? 0) + 1);
	}
	const duplicateIds = [...counts.entries()].filter(([, count]) => count > 1).map(([id]) => id);
	const marked = entries.map((entry) =>
		entry.id !== undefined && (counts.get(entry.id) ?? 0) > 1 ? { ...entry, duplicated: true } : entry,
	);
	const [skills, tasks] = await Promise.all([
		loadSkills(files, sessionId, signal),
		loadTasks(files, sessionId, signal),
	]);
	return {
		phase: "ready",
		root: rootOfMemory(memory.absolutePath),
		sections: groupEntries(sections, marked),
		entries: marked,
		duplicateIds,
		truncated: memory.truncated,
		skills,
		tasks,
	};
}
