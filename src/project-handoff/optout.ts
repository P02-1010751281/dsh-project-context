/**
 * Per-project opt-out from automatic handoff.
 *
 * `handoffEnabled` is profile-level: one profile runs every project, so turning it off to keep a
 * workspace that already has its own handoff owner quiet would silence every other project too.
 * The opt-out therefore lives in the project's own `.agents/memory/`, next to the memory it guards,
 * so the decision travels with the project instead of with the profile.
 *
 * Only the **automatic** path consults it. `/handoff` and `/handoff now` are the user's explicit
 * request and keep working; `/handoff status` names the marker so "why did nothing happen" has an
 * answer instead of a silent no-op. Presence is the whole signal — the file's contents are ignored,
 * so a note explaining the choice may live in it.
 */

import { existsSync } from "node:fs";
import path from "node:path";
import type { Session } from "../host/contract.js";
import { getProjectRootSync, memoryDir } from "../shared/project-state.js";

/** File name under `<project>/.agents/memory/` whose presence disables automatic handoff for the project. */
export const HANDOFF_OPTOUT_FILE = "handoff-disabled";

/** The marker's absolute path for one project root. */
export function handoffOptOutFile(projectRoot: string): string {
	return path.join(memoryDir(projectRoot), HANDOFF_OPTOUT_FILE);
}

/**
 * Whether this session's project carries the opt-out marker.
 *
 * Resolved through the project root (`getProjectRootSync`, cached per cwd) rather than the raw cwd,
 * so a session opened in a subdirectory obeys the marker at the same root its memory lives under.
 * Synchronous on purpose: the prompt provider and the `step/start` tick cannot await, and one `stat`
 * per call is the same order of cost as the memory injection's own cached reads.
 * @param session - the session whose project is asked about.
 * @returns true when the project opted out of automatic handoff.
 */
export function handoffOptedOut(session: Session): boolean {
	const projectRoot = getProjectRootSync(session.header.cwd ?? process.cwd());
	return existsSync(handoffOptOutFile(projectRoot));
}
