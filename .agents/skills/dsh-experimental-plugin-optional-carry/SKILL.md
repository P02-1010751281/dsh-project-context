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
4. Read the plugin's state at runtime through an optional host face instead of importing it: if the experimental plugin registers a session projection (Timeline does, under the `timeline` key), read it through the host's projection registry — `host.services.projections().snapshot(session, ['<key>']).values.<key>` — and map the key in `HOST_PROJECTION_KEYS` in `src/host/dsh/services.ts`; the host service behind the registry is `sessionProjections` (`ctx.get('sessionProjections')`). If the plugin only offers a service, read `ctx.get('<service>')` and guard each member with `typeof svc.<method> === 'function'`.
5. When the projection/service is missing or its shape does not match, write nothing and inject no placeholder value. A missing registry, an unregistered profile and a malformed value all yield `[]` silently; only an unexpected throw logs one named warn line (`dsh-project-context: handoff could not read the …`) and still yields empty, so the handoff never fails because of the experimental plugin.
6. Render the carried state as a plain-text summary in the handoff seed: tree titles, task id and parent, status and note (Timeline's task has `id`/`parent`/`title`/`status`/`note` — no `progress` field), plus one line naming the `timeline_*` tools to rebuild the rest.
7. Keep the seed envelope intact: the six `<handoff>` closers, `isHandoffContinuationText`, and the `- handoff-seed: <12 hex>` line inside the details block.
8. Call the result content carried, not state migration, in the seed text, the receipt and the docs; exact migration waits for a public API.
9. Test both branches with a fake ctx: with the service present the seed carries the summary, with it absent the seed bytes are unchanged. Mutate the guard away and confirm a red test.

## Reference files

- `references/timeline-shape.md`
