/**
 * Pure readers for the project panel: the memory document, its titles index, a skill's
 * frontmatter, a task's header quote, the paste-ready checklist, and the browser-local decisions.
 *
 * Everything here is a function of its arguments — no React, no `localStorage` read at import time,
 * no Remote — so each rule can be exercised offline against a fixture. The page is read-only with
 * respect to `.agents/`: these readers never write the documents they parse.
 */

import { MARKS_KEY, MEMORY_PATH } from "./paths.ts";
import type { Mark, Marks, MemoryEntry, MemorySection, SkillRow, TaskRow, Verdict } from "./types.ts";

const DOUBT: Verdict = "doubt";
const RETIRE: Verdict = "retire";

/** A memory entry closes with its id in full-width parentheses: `（fc5）`. */
const ENTRY_ID = /（([0-9a-f]{2,4})）\s*$/;

/** A one-line label for an entry body: its first sentence, trimmed to fit a row. */
export function labelOf(body: string): string {
	const stop = body.indexOf("。");
	const head = stop > 0 ? body.slice(0, stop) : body;
	return head.length > 48 ? `${head.slice(0, 48).trimEnd()}…` : head;
}

/**
 * Split `MEMORY.md` into its `##` sections and `- ` entries.
 * @param text - the document as read.
 * @returns the sections in document order, each with its entries.
 */
export function parseMemory(text: string): MemorySection[] {
	const sections: Array<{ name: string; entries: MemoryEntry[] }> = [];
	let current: { name: string; entries: MemoryEntry[] } | undefined;
	for (const line of text.split("\n")) {
		const heading = /^##\s+(.+?)\s*$/.exec(line);
		if (heading !== null) {
			current = { name: heading[1], entries: [] };
			sections.push(current);
			continue;
		}
		if (current === undefined || !line.startsWith("- ")) continue;
		const body = line.slice(2).trim();
		if (body === "") continue;
		const match = ENTRY_ID.exec(body);
		const bare = (match === null ? body : body.slice(0, match.index)).trim();
		if (bare === "") continue;
		const id = match === null ? undefined : match[1];
		current.entries.push({
			id,
			section: current.name,
			text: bare,
			label: labelOf(bare),
		});
	}
	return sections;
}

/** One entry's display titles, as `index.json` states them. */
export interface IndexTitle {
	readonly title?: string;
	readonly section?: string;
}

/**
 * Read the display titles out of `index.json`. A damaged or absent index only
 * costs the titles: every entry still renders from its own body.
 * @param text - the index document.
 * @returns entry id → `{ title, section }`.
 */
export function parseIndex(text: string): Map<string, IndexTitle> {
	const titles = new Map<string, IndexTitle>();
	let parsed: unknown;
	try {
		parsed = JSON.parse(text) as unknown;
	} catch {
		return titles;
	}
	const entries = Array.isArray((parsed as { entries?: unknown } | null)?.entries)
		? ((parsed as { entries: unknown[] }).entries)
		: [];
	for (const entry of entries) {
		if (entry === null || typeof entry !== "object") continue;
		const row = entry as { id?: unknown; title?: unknown; section?: unknown };
		if (typeof row.id !== "string") continue;
		titles.set(row.id, {
			title: typeof row.title === "string" && row.title !== "" ? row.title : undefined,
			section: typeof row.section === "string" ? row.section : undefined,
		});
	}
	return titles;
}

/**
 * Split a `SKILL.md` frontmatter block into its single-line scalar fields.
 * The skill writer only emits `key: value` pairs there (quoted when they contain `:`), so this
 * stays a scalar reader rather than a YAML parser.
 * @param text - the skill document.
 * @returns the scalar fields and the body after the block.
 */
export function frontmatter(text: string): { fields: Record<string, string>; body: string } {
	if (!text.startsWith("---")) return { fields: {}, body: text };
	const end = text.indexOf("\n---", 3);
	if (end < 0) return { fields: {}, body: text };
	const fields: Record<string, string> = {};
	for (const line of text.slice(3, end).split("\n")) {
		const pair = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
		if (pair === null) continue;
		let value = pair[2].trim();
		if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
		fields[pair[1]] = value;
	}
	return { fields, body: text.slice(end + 4) };
}

/**
 * What one skill's file states about itself.
 * @param name - the directory name, which is also the skill's name when frontmatter omits it.
 * @param text - `SKILL.md`.
 * @returns the display row.
 */
export function parseSkill(name: string, text: string): SkillRow {
	const { fields, body } = frontmatter(text);
	return {
		name: fields.name !== undefined && fields.name !== "" ? fields.name : name,
		description: fields.description ?? "",
		// The autolearn marker is the only on-disk fact that separates a learned
		// skill from a hand-written one.
		managed: body.includes("autolearn-generated"),
		missing: false,
	};
}

/**
 * What one task document states in its header quote line.
 * @param slug - the file name without `.md`.
 * @param text - the document.
 * @returns the display row.
 */
export function parseTask(slug: string, text: string): TaskRow {
	const quote = /^>\s*(.+)$/m.exec(text);
	const fields: Record<string, string> = {};
	if (quote !== null) {
		for (const part of quote[1].split("·")) {
			const pair = /^([A-Za-z]+)\s+(.*)$/.exec(part.trim());
			if (pair !== null) fields[pair[1]] = pair[2].trim();
		}
	}
	const heading = /^#\s+(.+)$/m.exec(text);
	return {
		slug,
		status: fields.status,
		lastSeen: fields.lastSeen,
		title:
			fields.title !== undefined && fields.title !== ""
				? fields.title
				: heading === null
					? slug
					: heading[1].replace(/^Project Task:\s*/, ""),
		openTasks: countOpenTasks(text),
	};
}

/** How many `- ` bullets sit under the document's `## Open tasks` heading. */
export function countOpenTasks(text: string): number {
	const lines = text.split("\n");
	const start = lines.findIndex((line) => /^##\s+Open tasks\s*$/.test(line));
	if (start < 0) return 0;
	let count = 0;
	for (let index = start + 1; index < lines.length; index += 1) {
		if (/^##\s+/.test(lines[index])) break;
		if (lines[index].startsWith("- ")) count += 1;
	}
	return count;
}

/** Re-group the merged entries under their sections, dropping sections that lost every entry. */
export function groupEntries(
	sections: readonly MemorySection[],
	entries: readonly MemoryEntry[],
): MemorySection[] {
	const bySection = new Map<string, MemoryEntry[]>();
	for (const entry of entries) {
		const bucket = bySection.get(entry.section);
		if (bucket === undefined) bySection.set(entry.section, [entry]);
		else bucket.push(entry);
	}
	return sections
		.map((section) => ({ name: section.name, entries: bySection.get(section.name) ?? [] }))
		.filter((section) => section.entries.length > 0);
}

/** The workspace root implied by a file's absolute path, when it matches the source layout. */
export function rootOfMemory(absolutePath: string | undefined): string | undefined {
	const suffix = `/${MEMORY_PATH}`;
	if (typeof absolutePath !== "string" || !absolutePath.endsWith(suffix)) return undefined;
	const root = absolutePath.slice(0, -suffix.length);
	return root === "" ? "/" : root;
}

/** The `localStorage` key for one project, falling back to the Session when the root is unknown. */
export function marksKeyFor(root: string | undefined, sessionId: string): string {
	return root === undefined ? `${MARKS_KEY}:session:${sessionId}` : `${MARKS_KEY}:${root}`;
}

/**
 * Read this project's decisions, discarding anything malformed. Storage being
 * unavailable costs persistence, never the page.
 * @param key - `localStorage` key; `undefined` before the project root is known.
 * @returns entry id → `{ verdict, reason, at }`.
 */
export function readMarks(key: string | undefined): Marks {
	const marks: Record<string, Mark> = {};
	if (typeof key !== "string" || typeof localStorage === "undefined") return marks;
	let parsed: unknown;
	try {
		const raw = localStorage.getItem(key);
		if (raw === null) return marks;
		parsed = JSON.parse(raw) as unknown;
	} catch {
		return marks;
	}
	if (parsed === null || typeof parsed !== "object") return marks;
	for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
		if (value === null || typeof value !== "object") continue;
		const row = value as { verdict?: unknown; reason?: unknown; at?: unknown };
		if (row.verdict !== DOUBT && row.verdict !== RETIRE) continue;
		marks[id] = {
			verdict: row.verdict === DOUBT ? DOUBT : RETIRE,
			reason: typeof row.reason === "string" ? row.reason : "",
			at: typeof row.at === "string" ? row.at : undefined,
		};
	}
	return marks;
}

/**
 * Persist this project's decisions.
 * @param key - `localStorage` key; `undefined` before the project root is known.
 * @param marks - the whole decision map.
 * @returns whether the write was accepted.
 */
export function writeMarks(key: string | undefined, marks: Marks): boolean {
	if (typeof key !== "string" || typeof localStorage === "undefined") return false;
	try {
		localStorage.setItem(key, JSON.stringify(marks));
		return true;
	} catch {
		return false;
	}
}

/** Local `YYYY-MM-DD HH:MM` stamp; the checklist is read by a human first. */
export function stampOf(date: Date): string {
	const pad = (value: number): string => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** What the paste-ready checklist needs to know. */
export interface ExportInput {
	readonly root?: string;
	readonly entries: readonly MemoryEntry[];
	readonly marks: Marks;
	readonly now: Date;
}

/**
 * Build the paste-ready checklist: one line per decision, then the handling
 * the two verdicts mean in this project's own vocabulary.
 * @param input - project root, entries in document order, decisions, clock.
 * @returns the exact text the copy control writes.
 */
export function buildExport({ root, entries, marks, now }: ExportInput): string {
	const known = new Set(entries.map((entry) => entry.id).filter((id) => id !== undefined));
	const marked = entries.filter(
		(entry) => entry.id !== undefined && marks[entry.id] !== undefined,
	);
	const doubts = marked.filter((entry) => marks[entry.id as string].verdict === DOUBT);
	const retires = marked.filter((entry) => marks[entry.id as string].verdict === RETIRE);
	const orphans = Object.keys(marks).filter((id) => !known.has(id));
	const lines: string[] = [];
	lines.push("项目记忆决策清单（DSH 项目面板导出；标记只存在于本机，未写入 .agents/memory）");
	lines.push("");
	if (root !== undefined) lines.push(`项目：${root}`);
	lines.push(`导出时间：${stampOf(now)}`);
	lines.push(`共 ${marked.length} 条：质疑 ${doubts.length} · 待退休 ${retires.length}`);
	lines.push("");
	if (marked.length === 0) {
		lines.push("（当前没有任何标记）");
	} else {
		for (const entry of marked) {
			const mark = marks[entry.id as string];
			const reason = mark.reason.trim() === "" ? "（未写理由）" : mark.reason.trim();
			const ambiguous =
				entry.duplicated === true ? "（该 id 在文档里出现多次，请按标签确认是哪一条）" : "";
			lines.push(
				`- [${mark.verdict === DOUBT ? "质疑" : "待退休"}] ${entry.id}（${entry.section}）${entry.label} —— 理由：${reason}${ambiguous}`,
			);
		}
	}
	const duplicated = [...new Set(entries.filter((entry) => entry.duplicated === true).map((entry) => entry.id))];
	if (duplicated.length > 0) {
		lines.push("");
		lines.push(`注意：文档里有 ${duplicated.length} 个条目 id 各出现多次（${duplicated.join("、")}）；标记按 id 生效，请按标签分辨。`);
	}
	lines.push("");
	lines.push("请按标签处理这些决定：");
	lines.push("- 「待退休」：按退休流程把该条目移出 MEMORY.md 并留下墓碑，移出前说明它为什么不再成立。");
	lines.push("- 「质疑」：按 /memory doubt <id> 处理，即撤销该条目的确认、让下一次整理重新判定，不要直接删正文。");
	lines.push("- 处理前逐条核对理由与当前文档，有出入的先说出来。");
	if (orphans.length > 0) {
		lines.push("");
		lines.push(`另有 ${orphans.length} 条标记对应的条目已不在当前文档里（${orphans.join("、")}），可直接忽略或清除。`);
	}
	return lines.join("\n");
}
