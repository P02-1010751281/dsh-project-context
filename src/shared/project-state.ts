/**
 * Shared project-state infrastructure for the dsh-project-context plugins.
 *
 * Ported from pi's `agent/extensions/_shared/project-state.ts`. Storage layout
 * (shared with pi and any other harness speaking the `.agents` convention):
 *
 *   <project>/.agents/skills/<name>/SKILL.md              learned project skills
 *   <project>/.agents/memory/MEMORY.md                    durable project memory
 *   <project>/.agents/memory/CONTEXT.md                   rolling session summary + open tasks
 *   <project>/.agents/memory/tasks/<slug>.md              per-task context; a bound session's document
 *   <project>/.agents/memory/session-logs/<session-id>/   session.jsonl + session.md + meta.json
 *   <project>/.agents/memory/session-logs/INDEX.md        mechanical session index (no model call)
 *   <project>/.agents/memory/errors.log                   swallowed failures
 *
 * Legacy layouts are migrated on session start:
 *   <project>/.pi/{MEMORY.md,CONTEXT.md,session-logs,skills}
 *   <project>/.agents/memory/skills
 *   ~/.omp/agent/memories/<encoded-project>/ (read-only import)
 */

export { diagnosticMessage, logError } from "./error-log.js";
export { fileMtimeMs, invalidateTextCache, pathExists, readOptional, readTextCachedSync, writeAtomic } from "./files.js";
export { ensureMemoryGitignore } from "./gitignore.js";
export { CORE_MEMORY_CHARS, MAX_CONTEXT_CHARS, MAX_CONVERSATION_CHARS, MAX_CORE_CHARS_LIMIT, MAX_LIST_ENTRIES, MAX_LIST_ITEM_CHARS, MAX_MEMORY_CHARS, MAX_MEMORY_CHARS_LIMIT, MAX_SKILL_BODY_CHARS, MAX_SUMMARY_CHARS, MIN_CORE_CHARS, MIN_MEMORY_CHARS } from "./limits.js";
export { migrateProjectState } from "./migrate.js";
export type { MigrationResult } from "./migrate.js";
export { AGENTS_DIR, LEGACY_DIR, MEMORY_SUBDIR, SESSION_LOGS_SUBDIR, SKILLS_SUBDIR, TASKS_SUBDIR, cachedProjectRoot, contextFile, entryDatesFile, errorLogFile, getProjectRoot, getProjectRootSync, legacyOmpDir, legacyPiDir, legacySessionIndexFile, logsDir, memoryArchiveFile, memoryDir, memoryFile, purgeLogFile, retiredArchiveFile, retiredFile, safeSessionId, sessionIndexFile, sessionMetaFileFor, skillsDir, taskFile, tasksDir, trashDir, validSkillName } from "./paths.js";
export { redactSecrets } from "./redact.js";
