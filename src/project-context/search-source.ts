/**
 * The **shim** behind `/context find`: `.agents/memory` on disk → the core's {@link SearchDoc} corpus.
 *
 * This is the only file in the search path that knows the archive layout, which files are documents
 * and how a line number is counted. `search.ts` folds those DTOs and stays host- and fs-free.
 *
 * What it mirrors:
 *  - `<memory>/MEMORY.md` — one line per `- ` entry (the four policy sections);
 *  - `<memory>/CONTEXT.md` — its sections and Open tasks;
 *  - `<memory>/tasks/<slug>.md` — one document per task;
 *  - `<memory>/session-logs/<id>/meta.json` — the session's title / task / kind / date, read as the
 *    file's own lines so `path:line` points at the line that matched;
 *  - `<memory>/session-logs/<id>/{HANDOFF.md,session.jsonl}` — the handoff document and the canonical
 *    transcript, restricted to the most recent sessions (the archive can be large; the window is what
 *    bounds one query's read). The transcript enters the corpus as its event text, anchored on the
 *    JSONL's own line numbers; no rendering is read or required.
 *
 * Removal condition: none of its own — the layout is the contract shared with pi, not a host API. It
 * changes only when the archive moves off `.agents/memory`.
 *
 * Deliberately absent: a persistent index, an mtime cache and any write. Each file is added exactly
 * once by this walk, so the corpus needs no dedupe pass of its own.
 */

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { contextFile, memoryFile, tasksDir } from "../shared/project-state.js";
import { listArchivedSessions } from "./archive-source.js";
import { type SearchDoc } from "./search.js";

/** Sessions whose handoff document and transcript are searched; the archive beyond them is metadata only. */
export const DEFAULT_RECENT_SESSIONS = 20;

/** What one query may read. */
export interface SearchCorpus {
	readonly docs: readonly SearchDoc[];
	/** Archived sessions whose metadata entered the corpus. */
	readonly sessions: number;
}

/** A missing or unreadable file is an empty document, never an error the command has to explain. */
async function readText(file: string): Promise<string> {
	try {
		return await readFile(file, "utf8");
	} catch {
		return "";
	}
}

/** The project-relative POSIX path the receipt prints. */
function relativePath(projectRoot: string, file: string): string {
	return path.relative(projectRoot, file).split(path.sep).join("/");
}

/**
 * One canonical `session.jsonl` projected to searchable lines, anchored on the file's own line numbers.
 *
 * Each event's string values become their own searchable lines. Quoting the file's own line would
 * quote a compact JSON object, and the receipt's snippet window would clip a match that sits deep in
 * a long payload; the pretty-printed rendering this used to read was that same JSON at twice the
 * bytes. Line numbers stay the JSONL's, so `path:line` opens the event the text came from.
 */
function transcriptLines(text: string): { lines: string[]; lineNumbers: number[] } {
	const lines: string[] = [];
	const lineNumbers: number[] = [];
	for (const [index, raw] of text.split("\n").entries()) {
		if (raw.trim() === "") continue;
		let event: unknown;
		try {
			event = JSON.parse(raw);
		} catch {
			continue;
		}
		collectStrings(event, index + 1, 0, lines, lineNumbers);
	}
	return { lines, lineNumbers };
}

/**
 * Collect one event's string values, depth-capped: an event is a shallow record, and the cap only
 * guards against a pathological payload. Numbers are skipped on purpose — timestamps and token
 * counts are noise in a text query, and every term the receipt can express is a word.
 */
function collectStrings(value: unknown, line: number, depth: number, lines: string[], lineNumbers: number[]): void {
	if (depth > 8) return;
	if (typeof value === "string") {
		if (value.trim() !== "") {
			lines.push(value);
			lineNumbers.push(line);
		}
		return;
	}
	if (Array.isArray(value)) {
		for (const item of value) collectStrings(item, line, depth + 1, lines, lineNumbers);
		return;
	}
	if (value !== null && typeof value === "object") {
		for (const item of Object.values(value)) collectStrings(item, line, depth + 1, lines, lineNumbers);
	}
}

/** A line worth searching: content, not the blank line the renderers leave between sections. */
function content(line: string): boolean {
	return line.trim() !== "";
}

/**
 * Read one query's corpus.
 *
 * Recency ranks feed the tiebreak only: the project's own documents (memory, context, tasks) are the
 * current state and rank `0`; session documents rank by their place in the newest-first archive list,
 * so two equally good hits prefer the session that happened later.
 * @param projectRoot - the project whose `.agents/memory` is read.
 * @param options - how many recent sessions contribute their transcript and handoff document.
 * @returns the corpus and how many sessions it covered.
 */
export async function readSearchCorpus(projectRoot: string, options: { recentSessions?: number } = {}): Promise<SearchCorpus> {
	const recent = Math.max(0, options.recentSessions ?? DEFAULT_RECENT_SESSIONS);
	const docs: SearchDoc[] = [];
	const add = (file: string, text: string, age: number, keep: (line: string) => boolean): void => {
		const shown = relativePath(projectRoot, file);
		const lines: string[] = [];
		const lineNumbers: number[] = [];
		for (const [index, line] of text.split("\n").entries()) {
			if (!keep(line)) continue;
			lines.push(line);
			lineNumbers.push(index + 1);
		}
		// An empty document would only make the "N documents" count a lie.
		if (lines.length > 0) docs.push({ path: shown, age, lines, lineNumbers });
	};

	add(memoryFile(projectRoot), await readText(memoryFile(projectRoot)), 0, (line) => /^\s*-\s+\S/.test(line));
	add(contextFile(projectRoot), await readText(contextFile(projectRoot)), 0, content);
	for (const entry of await taskFiles(projectRoot)) {
		add(entry, await readText(entry), 0, content);
	}

	/** A document whose lines and line numbers were projected from one file rather than split from it. */
	const addProjected = (file: string, projected: { lines: string[]; lineNumbers: number[] }, age: number): void => {
		const shown = relativePath(projectRoot, file);
		const lines: string[] = [];
		const lineNumbers: number[] = [];
		projected.lines.forEach((line, index) => {
			if (!content(line)) return;
			lines.push(line);
			lineNumbers.push(projected.lineNumbers[index] ?? index + 1);
		});
		if (lines.length > 0) docs.push({ path: shown, age, lines, lineNumbers });
	};

	const sessions = await listArchivedSessions(projectRoot);
	for (const [index, session] of sessions.entries()) {
		const age = index + 1;
		add(path.join(session.dir, "meta.json"), await readText(path.join(session.dir, "meta.json")), age, content);
		if (index >= recent) continue;
		add(path.join(session.dir, "HANDOFF.md"), await readText(path.join(session.dir, "HANDOFF.md")), age, content);
		const transcript = path.join(session.dir, "session.jsonl");
		addProjected(transcript, transcriptLines(await readText(transcript)), age);
	}
	return { docs, sessions: sessions.length };
}

/** Every `*.md` under the tasks directory, sorted so a corpus is stable between reads. */
async function taskFiles(projectRoot: string): Promise<string[]> {
	let entries: string[];
	try {
		entries = await readdir(tasksDir(projectRoot));
	} catch {
		return [];
	}
	return entries
		.filter((entry) => entry.endsWith(".md"))
		.sort()
		.map((entry) => path.join(tasksDir(projectRoot), entry));
}
