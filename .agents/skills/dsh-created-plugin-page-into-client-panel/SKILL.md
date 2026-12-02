---
name: dsh-created-plugin-page-into-client-panel
description: "Port a platform-generated @dsh-local/view-<uuid> page into a plugin's client half as a registered right-sidebar tab."
derived_from: autolearn
evidence: ["session-05254555-7325-402a-80ea-2219797cc0c2", "session-0cc21b84-bd07-4a0d-9e7f-7abdb396bf00"]
---

<!-- autolearn-generated: this skill may be superseded by a later autolearn pass -->

## When to use

Use when a right-sidebar page exists only as a platform-generated bundle (id `@dsh-local/view-<uuid>`, source in `<profile>/created-plugins/`) and the user wants this package to own it. Not for `src/` host-half work, and not for editing vendored third-party skills.

## Phase 1: Establish ownership before porting

1. Read the bundle's `package.json` `name`; a leading `@dsh-local/view-` means the page came from the platform store package `packages/experimental/creation-recommendations` (`RESERVED_PREFIX = '@dsh-local/view-'`), not from `src/host/dsh`.
2. Do not conclude the plugin half is unloaded from a 404 on `/plugins/<pkg>/lib/client.js`: chunk URLs are generated from `entry.id + rev`, so that path 404s for working plugins too.
3. Read the client type declarations for the two services the page needs (`sidebarRight`, `sidebarRightTabs`) and for the keyed slots `sidebar.right.pane.tab` and `sidebar.right.pane.tab.title` (the chip seat is `.tab.title`, never `.pane.title`).

## Phase 2: Port the bundle into `client/panel/`

1. Copy each bundle module into `client/panel/` as TS/TSX: `parse.ts`, `paths.ts`, `remote.ts`, `register.ts`, `styles.ts`, `types.ts`, `ui.tsx`.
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
