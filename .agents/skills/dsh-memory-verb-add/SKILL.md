---
name: dsh-memory-verb-add
description: "Add a new slash-command verb to a plugin end to end: state change, receipt, tests, docs, mutation, pin carry."
derived_from: autolearn
evidence: ["session-0e121143-4871-43c7-b29b-17a380873a86", "session-9ed2f243-f524-4d61-a2ac-6a86e5b4ebcd"]
---

<!-- autolearn-generated: this skill may be superseded by a later autolearn pass -->

## When to use

Use when a new verb must join a plugin's slash command, such as `/memory doubt <id>` or `/memory retire <id>`. Not for restyling an existing receipt; `dsh-command-receipt-localization` owns that.

## Steps

1. Locate the surface first: `grep -rn "doubt" src/project-memory/ src/shared/` shows the dispatch parser, the handler and the sibling receipts; `grep -rn "Unknown option" src/` shows where unknown verbs are refused.
2. Put the state change in the module that owns the fact, not in the handler: `withdrawConfirmations` sits in `src/project-memory/expiry-source.ts` and deletes only that entry's `confirmed` records in `entries.json` v3.
3. Keep the document untouched: body, entry id, age and fingerprint baseline stay byte-identical after the verb runs.
4. Return a named code when there is nothing to do (`nothing-confirmed`) and report the current state in the same receipt.
5. Write the receipt next to its siblings in `src/project-memory/reconcile.ts`, and resolve the language with `receiptLanguage(session, config)` inside the command handler.
6. Use `counted(language, count, one, many, zh)` from `src/shared/language.ts` for every plural; a literal `confirmation(s)` fails the exact assertions in `test/memory-reconcile.test.mjs`.
7. Keep the first receipt line at 80 display columns or fewer (CJK counts 2) and put the payload on it; add the case to `test/receipt-layout.test.mjs`.
8. Add three tests: the state change with a byte-unchanged control plus a second-entry control, the receipt in both languages, and `the registered /memory command routes '<verb>', and the usage line names it`.
9. Run six gates and require exit code 0 from each: `pnpm typecheck`, `pnpm test`, `pnpm boundary:check`, `pnpm docs:check`, `pnpm check:memory-labels`, `pnpm check:skill-style`.
10. Run one mutation round with `dsh-plugin-mutation-round`: a variant that makes the withdrawal empty must redden both the decision test and the wiring test.
11. Split a touched module before it reaches 900 lines; `RULES.md` 3.2 carries no baseline exemption and `pnpm docs:check` fails with `not declared in RULES.md 3.2`.
12. Update in the docs commit every symbol anchor in `docs/architecture.md`; `pnpm docs:check` verifies the 900-line declaration (RULES 3.2) and the symbol window at `path:line`, not the meaning — there is no baseline count in RULES 3.2 to edit.
13. Commit in two parts: `feat(project-memory): ...` for the verb and `docs(rules): ...` for the registration; run `git add <paths>` on this task's files only, never `git add -A`.
14. Register the change in the `CHANGELOG.md` `未发布` section using the real English test names, then confirm `grep -n '<test name>' test/*.mjs` hits.
15. Carry the commit to both profiles with `dsh-plugin-change-pin-carry`.
16. Bump each profile pin with `pnpm update dsh-project-context` from the store pnpm: `pnpm install --force` and `--resolution-only` only warn about git dependencies and leave the lock on the old sha.
17. Prove the bump by reading `resolution.commit` in `pnpm-lock.yaml` and comparing each installed `lib/` file sha256 against `git show <commit>:lib/...`; the install exit code proves nothing.
