/**
 * Optional Timeline task-tree carry across a handoff.
 *
 * Timeline is an experimental dsh plugin, so this module never imports its package: it reads the
 * plugin's registered `timeline` session projection through the host's generic projection read face
 * and parses the wire view defensively. A missing projection, an unregistered profile (web/ctxdev)
 * or a malformed value means "no task trees" — the handoff never fails because of Timeline.
 *
 * The seed carries a textual summary, not Timeline state: the child is told to recreate the trees
 * with its own `timeline_*` tools. Annotations, reports and history are not carried.
 */

import { type HostPorts, type Session } from "../host/contract.js";
import { type HandoffLanguage, SCAFFOLDING } from "./language.js";

/** One task read from the Timeline wire view (`view.trees[].tasks[]`). */
export interface HandoffTimelineTask {
	readonly id: string;
	readonly parent: string | null;
	readonly title: string;
	readonly status: string;
	readonly note: string;
}

/** One task tree read from the Timeline wire view. */
export interface HandoffTimelineTree {
	readonly title: string;
	readonly description: string;
	readonly tasks: readonly HandoffTimelineTask[];
}

/** Caps that keep the optional Timeline section from crowding out the carried conversation. */
export const TIMELINE_CARRY_MAX_TREES = 4;
export const TIMELINE_CARRY_MAX_TASKS = 50;
export const TIMELINE_CARRY_MAX_CHARS = 6000;

function recordOf(value: unknown): Record<string, unknown> | undefined {
	return typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;
}

function textOf(value: unknown): string | undefined {
	return typeof value === "string" ? value : undefined;
}

/** Collapse whitespace so one task stays on one bullet line. */
function oneLine(value: string): string {
	return value.replace(/\s+/gu, " ").trim();
}

function clipped(value: string, max: number): string {
	if (value.length <= max) return value;
	return `${value.slice(0, max - 1)}…`;
}

/**
 * Parse the Timeline projection's wire view (`view.trees`) into a normalized, render-safe summary.
 *
 * Retired tasks are dropped (they are out of the plan), and a child whose parent was dropped is
 * reparented to the root so the recreated tree stays valid. Invalid entries are skipped rather than
 * throwing: the projection comes from an experimental plugin through an untrusted-at-compile-time key.
 * @param value - the `timeline` projection value, or anything else.
 * @returns every valid live tree and task; the renderer applies the carry caps and counts what it omits.
 */
export function timelineTreesFromProjection(value: unknown): HandoffTimelineTree[] {
	const view = recordOf(value);
	if (view === undefined || !Array.isArray(view.trees)) return [];
	const activeId = textOf(view.activeTreeId);
	const rawTrees = view.trees.map((tree, index) => ({ tree: recordOf(tree), index }));
	if (activeId !== undefined) {
		rawTrees.sort((a, b) => {
			const activeA = textOf(a.tree?.id) === activeId;
			const activeB = textOf(b.tree?.id) === activeId;
			return activeA === activeB ? a.index - b.index : activeA ? -1 : 1;
		});
	}
	const trees: HandoffTimelineTree[] = [];
	for (const { tree } of rawTrees) {
		if (tree === undefined) continue;
		const title = oneLine(textOf(tree.title) ?? "");
		if (title.length === 0) continue;
		if (!Array.isArray(tree.tasks)) continue;
		const rawTasks = tree.tasks
			.map((task) => recordOf(task))
			.filter((task): task is Record<string, unknown> => task !== undefined);
		const live = rawTasks.filter((task) => textOf(task.id) !== undefined && textOf(task.title) !== undefined && textOf(task.status) !== undefined && textOf(task.status) !== "retired");
		const liveIds = new Set(live.map((task) => textOf(task.id) ?? ""));
		const tasks: HandoffTimelineTask[] = live.map((task) => {
			const parent = textOf(task.parent);
			return {
				id: clipped(oneLine(textOf(task.id) ?? ""), 80),
				parent: parent !== undefined && liveIds.has(parent) ? parent : null,
				title: clipped(oneLine(textOf(task.title) ?? ""), 120),
				status: oneLine(textOf(task.status) ?? ""),
				note: clipped(oneLine(textOf(task.note) ?? ""), 120),
			};
		});
		trees.push({
			title: clipped(title, 120),
			description: clipped(oneLine(textOf(tree.description) ?? ""), 160),
			tasks,
		});
	}
	return trees;
}

/**
 * Render the optional Timeline section of the continuation seed.
 * @param trees - parsed task-tree summaries.
 * @param language - the resolved handoff language.
 * @returns the section, or `undefined` when there is nothing to carry.
 */
export function renderTimelineCarry(trees: readonly HandoffTimelineTree[], language: HandoffLanguage): string | undefined {
	if (trees.length === 0) return undefined;
	const text = SCAFFOLDING[language];
	const lines: string[] = [text.continuationTimelineHeading, "", text.continuationTimelineGuidance];
	let used = lines.join("\n").length;
	let omitted = 0;
	const fits = (line: string): boolean => used + 1 + line.length <= TIMELINE_CARRY_MAX_CHARS;
	outer: for (let index = 0; index < trees.length; index++) {
		const tree = trees[index]!;
		if (index >= TIMELINE_CARRY_MAX_TREES) {
			for (const remaining of trees.slice(index)) omitted += remaining.tasks.length;
			break;
		}
		const headerLines = tree.description.length > 0 ? [`### ${tree.title}`, tree.description] : [`### ${tree.title}`];
		for (const line of headerLines) {
			if (!fits(line)) {
				for (const remaining of trees.slice(index)) omitted += remaining.tasks.length;
				break outer;
			}
			lines.push(line);
			used += 1 + line.length;
		}
		for (let taskIndex = 0; taskIndex < tree.tasks.length; taskIndex++) {
			if (taskIndex >= TIMELINE_CARRY_MAX_TASKS) {
				omitted += tree.tasks.length - taskIndex;
				break;
			}
			const task = tree.tasks[taskIndex]!;
			const parent = task.parent === null ? "" : ` (parent: ${clipped(task.parent, 80)})`;
			const note = task.note.length > 0 ? ` — note: ${task.note}` : "";
			const line = `- [${task.status}] ${task.id}${parent}: ${task.title}${note}`;
			if (!fits(line)) {
				omitted += tree.tasks.length - taskIndex;
				for (const later of trees.slice(index + 1)) omitted += later.tasks.length;
				break outer;
			}
			lines.push(line);
			used += 1 + line.length;
		}
	}
	if (omitted > 0) lines.push("", text.continuationTimelineTruncated(omitted));
	return lines.join("\n");
}

/**
 * Read and parse the parent session's Timeline task trees.
 *
 * Fail-open: a missing projection registry, a profile without the Timeline plugin and a malformed
 * projection all yield `[]`; an unexpected throw is logged and also yields `[]` so the handoff
 * itself still proceeds.
 * @param host - the handoff ports.
 * @param session - the session being handed off.
 */
export function handoffTimelineTrees(host: HostPorts, session: Session): HandoffTimelineTree[] {
	try {
		const projections = host.services.projections();
		if (projections === undefined) return [];
		return timelineTreesFromProjection(projections.snapshot(session, ["timeline"]).values.timeline);
	} catch (error: unknown) {
		host.log.warn("dsh-project-context: handoff could not read the Timeline task trees: %s", error instanceof Error ? error.message : String(error));
		return [];
	}
}
