/**
 * Where the project panel reads from, and where it keeps its own decisions.
 *
 * The four source paths are workspace-relative and belong to this plugin's own data layout
 * (`.agents/memory/`, `.agents/skills/`); the panel never writes any of them. The marks key is a
 * browser-local key, completed by the project root or the Session id.
 */

/** The consolidated memory document; the panel reads it, never writes it. */
export const MEMORY_PATH = ".agents/memory/MEMORY.md";

/** Display titles for memory entries, by entry id. A damaged index only costs titles. */
export const INDEX_PATH = ".agents/memory/index.json";

/** One directory per skill, each with a `SKILL.md`. */
export const SKILLS_DIR = ".agents/skills";

/** One Markdown document per task. */
export const TASKS_DIR = ".agents/memory/tasks";

/** `localStorage` prefix; the workspace root or the Session id completes the key. */
export const MARKS_KEY = "dsh-local-project-panel:marks:v1";
