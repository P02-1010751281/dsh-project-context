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
import { type HandoffLanguage } from "./language.js";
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
export declare const TIMELINE_CARRY_MAX_TREES = 4;
export declare const TIMELINE_CARRY_MAX_TASKS = 50;
export declare const TIMELINE_CARRY_MAX_CHARS = 6000;
/**
 * Parse the Timeline projection's wire view (`view.trees`) into a normalized, render-safe summary.
 *
 * Retired tasks are dropped (they are out of the plan), and a child whose parent was dropped is
 * reparented to the root so the recreated tree stays valid. Invalid entries are skipped rather than
 * throwing: the projection comes from an experimental plugin through an untrusted-at-compile-time key.
 * @param value - the `timeline` projection value, or anything else.
 * @returns every valid live tree and task; the renderer applies the carry caps and counts what it omits.
 */
export declare function timelineTreesFromProjection(value: unknown): HandoffTimelineTree[];
/**
 * Render the optional Timeline section of the continuation seed.
 * @param trees - parsed task-tree summaries.
 * @param language - the resolved handoff language.
 * @returns the section, or `undefined` when there is nothing to carry.
 */
export declare function renderTimelineCarry(trees: readonly HandoffTimelineTree[], language: HandoffLanguage): string | undefined;
/**
 * Read and parse the parent session's Timeline task trees.
 *
 * Fail-open: a missing projection registry, a profile without the Timeline plugin and a malformed
 * projection all yield `[]`; an unexpected throw is logged and also yields `[]` so the handoff
 * itself still proceeds.
 * @param host - the handoff ports.
 * @param session - the session being handed off.
 */
export declare function handoffTimelineTrees(host: HostPorts, session: Session): HandoffTimelineTree[];
