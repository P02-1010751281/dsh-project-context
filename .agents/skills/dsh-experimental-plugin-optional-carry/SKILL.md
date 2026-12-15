---
name: dsh-experimental-plugin-optional-carry
description: "Carry state from an experimental dsh plugin only some profiles load, by optional runtime lookup instead of an import."
derived_from: autolearn
evidence: ["session-990fedea-1486-426b-a142-dec02cf6008e", "session-9cd221b7-dc85-40de-a8cf-51724e4d36dd"]
---

<!-- autolearn-generated: this skill may be superseded by a later autolearn pass -->

## When to use
When a dsh-project-context plugin must read or carry state from an experimental dsh plugin (for example `@deepseek-ai/dsh-timeline`) that is not loaded by every profile. Not for packages pinned in `devDependencies` that every profile installs.

## Steps
1. Prove presence per profile before writing code: `ls <profile>/node_modules/@deepseek-ai/<pkg>` for each profile, and read `dsh.profile.bundles` in each profile `package.json`. Record which profiles load the plugin and which do not.
2. Read the package root exports from the store source (`packages/experimental/<name>/lib/types/index.d.ts`). `Context.<service>` augmentations usually sit in `lib/types/storage.d.ts`, and `./src/*` exists only in the source tree.
3. Never add a static import of the package to `src/`: an install whose `node_modules` lacks it fails at load with `ERR_MODULE_NOT_FOUND`.
4. In the `src/host/dsh/` adapter, read the service at runtime: `const svc = ctx.get('<service>')`, then guard every member you touch with a `typeof svc.<method> === 'function'` check.
5. When the service is missing or its shape does not match, write nothing and inject no placeholder value; log one named line instead.
6. Render the carried state as a plain-text summary in the handoff seed: tree titles, task id and parent, status, progress, note, plus one line naming the `timeline_*` tools to rebuild the rest.
7. Keep the seed envelope intact: the six `<handoff>` closers, `isHandoffContinuationText`, and the `- handoff-seed: <12 hex>` line inside the details block.
8. Call the result content carried, not state migration, in the seed text, the receipt and the docs; exact migration waits for a public API.
9. Test both branches with a fake ctx: with the service present the seed carries the summary, with it absent the seed bytes are unchanged. Mutate the guard away and confirm a red test.

## Reference files

- `references/timeline-shape.md`
