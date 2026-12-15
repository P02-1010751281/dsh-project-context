---
name: dsh-profile-sha-pin-lib-parity-verify
description: "Repoint a profile pin at a pushed commit and prove installed lib/ parity byte for byte."
derived_from: autolearn
evidence: ["session-41767aa6-c144-4c8d-b6d2-1150bb69bee9", "session-6baddac5-1f84-49f3-b92b-fedcb3b839aa"]
---

## When to use

Repoint a profile pin at a pushed commit and prove installed lib/ parity byte for byte.
- Repoint the dsh desktop/web profile SHA pins at a freshly pushed dsh-project-context commit, install with the profile store's pinned pnpm, and prove byte-parity of the installed lib/ (and the new symbols) against `git show <sha>` so the next host restart loads exactly that commit.

<!-- autolearn-generated: this skill may be superseded by a later autolearn pass -->

# Upgrade a dsh profile's SHA pin and prove lib/ parity

Use when a dsh-project-context change is committed and pushed and the installed dsh profiles must carry it, before the user restarts the host. The changed code is NOT live until the pin is bumped, installed, and the host restarted.

## 1. Read the commit you are installing

```bash
git rev-parse HEAD origin/main    # must be equal; never quote a sha from memory
```

Keep the full sha for the pin line and the short form for the report.

## 2. Find out how each profile installs the package

```bash
grep -n '"dsh-project-context"' ~/.dsh/profiles/*/package.json
```

- `git+ssh://git@ssh.github.com:443/P02-1010751281/dsh-project-context.git#<sha>` → sha pin, editable here.
- `link:/mnt/Data/Projects/dsh-project-context` (`ctxdev`) → follows the tree; never rewrite it.
- `file:./vendor/dsh-project-context-<ver>.tgz` → different path (repack, fix the lockfile integrity line, compare files); do not treat it as a pin bump.

Never assert a profile uses `link:` (or a pin) without reading that `package.json`.

## 3. Rewrite only the sha fragment

Edit the one line in each sha-pinned profile (`desktop`, `web`), keeping the rest byte-identical. Grep for the key to locate it — line numbers drift; do not reuse a number from an earlier read or from a doc.

## 4. Install with the store-pinned pnpm

Run the install per profile directory using the pnpm version the profile store pins (the output names it, e.g. `using pnpm v11.27.0`). The pnpm on `PATH` is a different major and will rewrite `pnpm-lock.yaml`; do not use it. A git dependency is not re-resolved by a plain `pnpm install` — run `pnpm update dsh-project-context` from that profile directory and read the lock entry's `resolution: {commit: <sha>, …}` to confirm the new commit.

## 4b. Reach GitHub when ssh 443 is closed

`fetch`/`push` can die with `Connection closed by 198.18.0.179 port 443` — that address is a proxy fake-IP, not a bad tree. Confirm the remote is unreachable with `git ls-remote origin`, then ride the reachable jump host:

```bash
GIT_SSH_COMMAND='ssh -o BatchMode=yes -o IdentitiesOnly=yes -i ~/.ssh/id_ed25519 -o ControlMaster=no -o ControlPath=none -o ProxyCommand="ssh -o ControlMaster=no -W %h:%p 406-12" -o ConnectTimeout=25' git push origin main
```

A push that prints `Connection closed` may still have landed: judge it by the exit code plus `HEAD` against `origin/main`, never by the message alone. When the default key is refused (`Permission denied (publickey)`), the same jump host is the fix; when the node itself is down, read the mihomo node log instead of retrying.

## 5. Prove the installed bytes are the commit

For every tracked `lib/` file in the commit, compare sha256 against the installed copy and print a count:

```bash
for f in $(git ls-tree -r --name-only <sha> -- lib); do
  a=$(git show <sha>:$f | sha256sum | cut -d' ' -f1)
  b=$(sha256sum ~/.dsh/profiles/<profile>/node_modules/dsh-project-context/$f | cut -d' ' -f1)
  [ "$a" = "$b" ] || echo "MISMATCH $f"
done
echo "checked N"
```

Report it as `N files, 0 mismatches` per profile. Also confirm the lockfile resolution line carries the new commit (`grep -n 'resolution: {commit:' pnpm-lock.yaml`).

When only the client bundle changed, compare `lib/client.js` across the repo copy and every profile by plain sha256; they must be equal. The profiles must install identical bytes to each other.

## 6. Prove the change reached the build

Grep the installed bundle for a symbol or string the commit introduced (e.g. a new exported name in `lib/project-memory/consolidate.js`, a new schema key in the settings schema, a symbol the commit introduced in `lib/client.js` — pick one you just verified exists; `tablist` is gone since Batch AC removed `SegmentedTabs`). `lib/**` is tracked, so it must have been rebuilt and committed before the pin bump — a pin to a commit whose `lib/` was not rebuilt installs stale behaviour.

For a client change, compare `lib/client.js` against the repo copy by plain sha256. There is nothing to strip: `scripts/build-client.mjs` emits no sourcemap, so a `//# sourceMappingURL=` line does not exist (`grep -c sourceMappingURL lib/client.js` is 0).

## 7. Report state honestly

- The resident host still runs the previously loaded commit until it restarts; say so instead of claiming the change is live. Start time is a cheap exclusion only — compare the resident module with `git show <commit>:lib/…` when hot-swapping is possible (`dsh-host-build-restart-verify` §4).
- Restart is user-only: `/etc/nixos/scripts/dsh-desktop-restart.sh` exits 3 from inside a dsh session; only `--dry-run` / `--verify-only` are safe for you, and `--verify-only` can fail for reasons outside this repo (another desktop alive).
- Client changes additionally need `pnpm build` plus a tab hard refresh after the restart.
- An explicit SHA pin never auto-upgrades, so read the pin rather than assuming the host was updated.
