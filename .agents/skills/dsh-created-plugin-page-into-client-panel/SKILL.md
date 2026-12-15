---
name: dsh-created-plugin-page-into-client-panel
description: "Decide ownership, port, or fix a right-sidebar panel in a plugin's client half."
derived_from: autolearn
evidence: ["session-05254555-7325-402a-80ea-2219797cc0c2", "session-0cc21b84-bd07-4a0d-9e7f-7abdb396bf00"]
---

<!-- autolearn-generated: this skill may be superseded by a later autolearn pass -->

## When to use

Use when a right-sidebar page, tab, or panel is owned by a platform-generated bundle (`@dsh-local/view-<uuid>`, source in `<profile>/created-plugins/`) — to decide who should own it, to port it into `client/panel/`, or to diagnose a blank tab body. Not for `src/` host-half work, and not for editing vendored third-party skills.

## Phase 0: Ownership triage before any edit

1. Read `client/index.ts` and list every `slots.register` call with its slot name; read `package.json` `exports["./client"]` and `dsh.client.inject`. If the surface is not registered there, another bundle owns it.
2. Locate the owning package: list `~/.dsh/profiles/<profile>/created-plugins/` and `node_modules/@dsh-local/`. A platform personalization page is named `@dsh-local/view-<uuid>`; read its `package.json` (`exports`, `dsh.client.inject`), `lib/index.js`, `cordis.patch.yml` and `lib/client.js` (grep for `sidebarRightTabs.register` / `sidebar.right.pane.tab`). An empty `apply(){}` in `lib/index.js` is the normal browser-only shape.
3. Name the generator: the store package `packages/experimental/creation-recommendations` owns `RESERVED_PREFIX = '@dsh-local/view-'` and `slotSchema = z.enum(['sidebar-right', 'page', 'sidebar-left'])`; each page is its own bundle with one profile dependency, one `dsh.profile.bundles` entry and one `insert` patch line.
4. Refuse invalid liveness evidence: a 404 on `/plugins/<entry>/lib/client.js` or `/plugins/<pkg>/client` does not prove a bundle is unloaded (chunk URLs are built from `entry.id` + `rev`); process start time does not prove it either (modules can be hot-swapped). Use the served-bundle marker count (`dsh-host-build-restart-verify` §8 / `dsh-command-receipt-render-verify`).
5. Placement: a browser-only page needs no host port — `src/host/dsh/` is the host adapter layer only, so a page merged into this package goes into `client/` beside the settings card and the host half stays empty.
6. Measure merge cost before editing: compare `@deepseek-ai/dsh-client-ui-sidebar-right` and `@deepseek-ai/dsh-api-workspace-files` between the repo `devDependencies` pin and the running desktop version; check whether TS sources exist or only a built bundle; report the added `lib/client.js` size and extra `dsh.client.inject` entries.
7. Report and hand the decision back: give three options (merge into `client/`, keep the separate package and fix its loading, remove it), list the checks that must pass before a merge edit, state that no `src/`/`client/` edit was made yet, and retract any earlier conclusion that rested on step-4 evidence.

## Phase 1: Establish ownership before porting

1. Read the bundle's `package.json` `name`; a leading `@dsh-local/view-` means the page came from the platform store package `packages/experimental/creation-recommendations` (`RESERVED_PREFIX = '@dsh-local/view-'`), not from `src/host/dsh`.
2. Do not conclude the plugin half is unloaded from a 404 on `/plugins/<pkg>/lib/client.js`: chunk URLs are generated from `entry.id + rev`, so that path 404s for working plugins too.
3. Read the client type declarations for the two services the page needs (`sidebarRight`, `sidebarRightTabs`) and for the keyed slots `sidebar.right.pane.tab` and `sidebar.right.pane.tab.title` (the chip seat is `.tab.title`, never `.pane.title`).

## Phase 2: Port the bundle into `client/panel/`

1. Copy each bundle module into `client/panel/` as TS/TSX: `parse.ts`, `paths.ts`, `remote.ts`, `register.tsx`, `styles.ts`, `types.ts`, `ui.tsx`.
2. Register the tab type as a package-scoped literal (`dsh-project-context-panel`), never the `@dsh-local/view-…` name.
3. Read file data only through `remote.workspaceFiles`; keep view decisions in `localStorage`; write nothing under `.agents/` and call no model.
4. On dispose, close only tabs whose kind equals the registered tab type.
5. Wire `client/index.ts` with an optional inject, so a missing service costs one page and not the plugin: `ctx.inject(["sidebarRight", "sidebarRightTabs"], …)`.
6. Build panel controls only from `@deepseek-ai/dsh-client-ui-primitives`; put the assertion in `test/client-styles.test.mjs` by scanning `client/` recursively.

## Phase 3: Declare the dependencies

1. Bring every `@deepseek-ai/dsh-*` entry in `devDependencies` and `peerDependencies` to one version, and read that version from `package.json` before writing it.
2. Add each client service package the panel consumes to `devDependencies`, and list the same packages in `package.json` `dsh.client.inject`.
3. Import nothing else from the host on the client side than `react` and `@deepseek-ai/dsh-client-ui-primitives`.
4. Compile client code against the dsh types the installed profile pins, not `main`: an upstream property added later fails `tsc -p tsconfig.client.json`.

## Phase 4: Run the gates

1. `pnpm typecheck`
2. `pnpm build`, then record the new `lib/client.js` byte size.
3. `pnpm test`
4. `pnpm docs:check`
5. `pnpm boundary:check`
6. `pnpm check:memory-labels`

Each command passes only on exit code 0; TAP output is off under a non-TTY, so read the exit code.

## Phase 5: Carry to the installed profiles

1. In each profile that installed the old page, remove the `@dsh-local/view-<uuid>` dependency line, its `dsh.profile.bundles` line, and the `node_modules/@dsh-local/view-<uuid>` link; keep the `created-plugins/` and `.dsh-created-plugins/` source directories.
2. Move the pin to the pushed commit and prove byte parity with skill `dsh-profile-sha-pin-lib-parity-verify`.
3. State that a commit touching only `.agents/` does not change the published bytes, so the profile pin need not move to it.

## Phase 6: Report what stays unverified

1. The host half loads only after a user restart; the client half does not. A Web composition mounts `client-hmr`, which stat-polls every client bundle and reloads the changed entry module in the open page (`entries.reload`), so a replaced `lib/client.js` reaches the running client without a restart — verified by a tab that appeared live. Prove the host half with `dsh-host-build-restart-verify`, and never restart the host yourself.
2. Until that restart, report the rendered tab, the views and the dispose behaviour as unverified, and name the commit the profiles now pin.

## Diagnose a blank panel body

1. Read the registration code under `client/panel/` and list every service the body touches (e.g. `remote.workspaceFiles`, `sidebarRightTabs`). Check whether the body reads a service directly off the context object (`ctx.remote`): the cordis proxy throws `cannot get property "remote" without inject` for a fiber that did not inject it.
2. Confirm the failure mode at the tab seat: a body that throws is abdicated and rendered as an empty cell — a blank body is not evidence of a missing render call. Name the two causes separately before editing: (a) an uninjected namespace read, (b) an uncontained render error.
3. Fix (a): resolve each namespace at registration time with `ctx.inject(["remote", "remote.workspaceFiles"])` into a module-level variable instead of reading it off the context object in the body. When the injected service is absent, keep the page mounted and render a `StateBlock` that names the unavailable service; do not throw.
4. Fix (b): wrap the panel body in an error boundary that turns any render error into a visible `StateBlock`, so a future fault shows text instead of an abdicated cell.
5. Verify: `pnpm typecheck` and `pnpm build` rc 0; `pnpm test` 0 failures; the client half reaches the running page without a host restart (client-hmr), while a `src/` change still needs the user's restart (`dsh-host-build-restart-verify`). Open the tab from the right-sidebar `+` and read the title line, each view's count and the footer; add a regression case that fails when the body reads the namespace off a bare context object; run two mutants (remove the inject; remove the boundary), capture the red test for each, restore from the hash-verified `/tmp` copy per `dsh-plugin-mutation-round`.
6. Land: commit the fix with its regression case; carry profiles with `dsh-plugin-change-pin-carry`. A profile reinstall triggers an hmr reload that closes open panel tabs — reopen the tab to re-inspect.
