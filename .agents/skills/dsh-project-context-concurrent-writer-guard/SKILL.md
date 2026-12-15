---
name: dsh-project-context-concurrent-writer-guard
description: "Stage and commit safely while another session may be editing the same dsh-project-context files."
---

## When to use

Stage and commit safely while another session may be editing the same dsh-project-context files.

Purpose: safely edit and commit in /mnt/Data/Projects/dsh-project-context when another dsh agent session may be editing the same files.

Triggers: any edit or commit in this repo when more than one dsh session is known or suspected. Examples: a handoff continuation, a second agent in the same cwd, or a target file mtime newer than your own last write.

Procedure:
1. Detect a concurrent writer. List session dirs under ~/.dsh/sessions/--mnt-Data-Projects-dsh-project-context--/ or the equivalent encoded-cwd directory; compare mtimes. For the files you plan to touch, run `stat -c '%y %n' <paths>`. Treat a session dir or file mtime within a few minutes as active.
2. Before editing, read the current content and `git diff -- <paths>`. Never overwrite an edit you did not make. If a compile error or duplicate definition appears (for example, two implementations of the same function in one module under `src/`), stop; the other writer may still be mid-edit.
3. Enter the idle window: wait until the other writer's target file mtime has stopped changing. In the session logs, waiting until the other session's last write was several minutes old was enough. Re-read the files after the wait.
4. Edit only the files scoped to the current task. After edits, run `pnpm typecheck` and `pnpm test` (run `node -v` first, then prepend that node's bin dir: `PATH="$(dirname "$(command -v node)"):$PATH"` — never a pasted store path or version; both rotate). Run `pnpm build` for any change under `src/` or `client/` — `lib/` is tracked and both halves must carry the rebuild (AGENTS §3).
5. **Scoped commit — the single definition of this rule in the repo; every other skill points here instead of restating it.** Stage exactly the paths this task changed: `git add <exact paths>`, never `git add -A` or `git add .`. Inspect `git diff --cached` to confirm no other session's changes are included. Commit with `git commit -F <msg> -- <paths>` (options before `--`) in English Conventional Commits (`fix:`, `docs:`, `feat:` and the other conventional types).
6. Push only after `git status --short` shows only your files. The runtime files (`.agents/memory/session-logs/`, `.agents/memory/skill-candidates/`, `memory.jsonl`, `thinking-effort-loaded.json`) are **gitignored**, so they never appear there — verify with `git check-ignore -v <path>` instead of expecting them as `??`. An untracked `.agents/skills/<name>/SKILL.md` is **not** transient: a concurrent session writes skills straight into that directory without staging them, so `??` there means a skill is one clone away from being lost (skills cannot be regenerated — their evidence, `session-logs/`, is gitignored). Check it every time: compare `ls -d .agents/skills/*/` with `git ls-files '.agents/skills/**/SKILL.md'` — and read the result as **directory names, not counts**: equal counts can still hide one missing plus one stray. The name comparison catches an **untracked new skill**, the failure this rule exists for; it cannot see a **tracked** SKILL.md deleted from disk (`git ls-files` reads the index, so counts still match), so also read `git status --short` for ` D` entries. Re-run the same name comparison **after** the commit as well, so a skill written into `.agents/skills/` between staging and commit is still caught. Then read any new file (frontmatter present, sections coherent, no credential patterns) and stage it. This happened silently twice on 2026-09-26 (`dsh-artifact-claim-verification` 16:32, `dsh-nix-desktop-launcher-artifact-verify` 17:17). If another session's changes are staged or committed, do not rewrite history; coordinate with the user.
7. Do not restart the user's dsh web or dsh-desktop to make your change live; propose the restart instead. Record open tasks in .agents/memory/CONTEXT.md or .agents/memory/HANDOFF.md, not in skills or commit messages.

Expected outcome: your task's files are committed and pushed without clobbering another live session's work, and the tree is left clean except the normal untracked artifacts.

## Steps
