# dsh 0.3.0-rc.1：类型面预检与一处真实断点

只读预检，2026-12-13。候选线来自 npm（`@deepseek-ai/dsh@0.3.0-rc.1`，666 个包），
因为本机 store 里只有 `0.2.2-rc.5`，`dsh --version` 也仍是 `0.2.2-rc.5`——宿主**尚未**升级。

## 1. 方法

`mk-probe.mjs` 从 npm 安装树的 `node_modules/@deepseek-ai/*` 生成 tsconfig（`paths` 指向每个包的
`lib/types`），分别类型检查 `src/` 与 `client/`。先跑控制组（当前钉住的 0.2.2-rc.5，`pnpm typecheck`
rc=0 / 0 error），再跑候选树，并做两件事证明探针没有自欺：

- **解析来源计数**：host 108/108、client 563/563 条 `@deepseek-ai/*` 解析全部落在候选树，
  0 条回落到本仓 `node_modules`；
- **敏感度控制**：把 `dsh-session` 指到 `dsh-llm` 的声明，rc=2 / 15 error ⇒ 探针能红。

`@deepseek-ai/cordis` 必须映射到候选树自己的那份（4.2.0）；不映射时 `Context` 增强消失，
会报一墙假错（`Property 'commands' does not exist on type 'Context'` 等）。

## 2. 结果

| leg | 结果 |
|---|---|
| 控制组：`pnpm typecheck`（devDeps 0.2.2-rc.5） | rc=0，0 error |
| host 半边 vs 0.3.0-rc.1（映射 `dsh-llm/brand` 前） | rc=2，**1 error**：`llm.ts` 的 `ReasoningEffortId` |
| host 半边 vs 0.3.0-rc.1（把子路径显式指到候选的 `brand.d.ts`） | rc=0，0 error |
| client 半边 vs 0.3.0-rc.1 | rc=0，**0 error**（563/563 解析自候选树） |
| 敏感度 | rc=2，15 error |

## 3. 唯一真实断点

`@deepseek-ai/dsh-llm` 在 0.3.0-rc.1 的 `exports` 里删掉了 `./brand`（文件仍在
`lib/types/brand.d.ts`，成员从根入口 `export * from './brand.ts'` 再导出）：

```
$ node --input-type=module -e 'await import("@deepseek-ai/dsh-llm/brand")'
ERR_PACKAGE_PATH_NOT_EXPORTED: Package subpath './brand' is not defined by "exports"
```

`src/host/dsh/llm.ts` 原来 `import { ReasoningEffortId } from "@deepseek-ai/dsh-llm/brand"`：
对着 0.2.2-rc.5 能编译，到 0.3.0-rc.1 是**加载期**失败（插件整条 apply 起不来），类型检查对着旧地板看不见。

修复：改成从包根导入（两条线的根入口都导出同一个 `ReasoningEffortId`，值与类型身份不变）。
回归用例 `test/host-import-surface.test.mjs`：`src/host/` 下任何 `@deepseek-ai/dsh-*` 的子路径导入都变红；
变异已验（把导入改回 `dsh-llm/brand` 后该用例红、其余 894 条绿）。

## 4. 其余面：无破坏

逐包 diff `exports`（19 个我们触到的包）：

| 包 | 变化 | 我们用吗 |
|---|---|---|
| `dsh-llm` | 丢 `./brand` | **用，已修** |
| `dsh-commands` | 丢 `./brand` | 不用 |
| `dsh-session` | 丢 `./fork`、`./surface`、`./locale/*.json` | 不用（`isSurfaceEligibleType` 从根导出，仍在） |
| `dsh-client-ui-primitives` / `dsh-client-ui-slots` | 增 `./client`、`./assets/*`、`./locale/*.json` | 不用 |

根导出符号 diff（38/9/19/17/15/1/16 个符号）：丢掉且我们没用（`SessionPreparation`、
`foldSurface`、`ProjectionCheckpoint*`、`assertUsableApiKey` 等）；`dsh-llm` 新增的一批
`create*Message` 与本包无关。

运行期事件名（`agent/created`、`turn/start`、`turn/end`、`session/disposed`、`tools/pre-execute`、
`agent/pre-step`、`agent/request-error`）在 0.3.0-rc.1 的声明里都还在。

## 5. 依赖门（两套独立判据，都过）

- **peer 门**：本包 dsh 下限 `>=0.2.2-rc.5`，`semver.satisfies("0.3.0-rc.1", ">=0.2.2-rc.5",
  {includePrerelease:true})` = true；`dsh-app-boot` 0.3.0-rc.1 的启动门仍是
  `satisfies(…, {includePrerelease:true})` 且只检查 `@deepseek-ai/dsh` 前缀（`dsh-app-boot` 第 7988/8002 行）。
  `cordis ^4.0.2` 对 4.2.0、`schemastery ^3.18.2` 对 3.20.0 均为 true。
- **node engine**：0.3.0-rc.1 要求 `^24.22.3 || >=26.13.1`，本机 `v24.22.3` 满足。

## 6. 未覆盖

- 没有在真实 0.3.0-rc.1 宿主里跑过（本机 store 无此构建，`/etc/nixos` 的升级仍是未提交的
  `lib.fakeHash` 状态）。类型面 + 加载期解析已验，行为面（命令、投影、压缩交互）要等宿主真的切过去。
- 宿主仍跑 `0.2.2-rc.5`：`devDependencies` 现已抬到 `0.3.0-rc.1`（见附录），但切换宿主是
  `/etc/nixos` 那一件事；运行期行为要等宿主真的切过去才可验。

## Appendix: raised `devDependencies` to 0.3.0-rc.1 (landed 2026-12-13)

All 18 dsh `devDependencies` are at `0.3.0-rc.1`, plus two test-only packages:
`@deepseek-ai/dsh-session-store` (the store moved out of `dsh-session`) and
`@deepseek-ai/dsh-session-data` (the abstract service and `ArraySessionData` the fixture builds on).
Installed with the store's pnpm 11.27.0 against `https://registry.npmmirror.com`;
`minimumReleaseAgeExclude` in `pnpm-workspace.yaml` was regenerated for every dsh package the
lockfile resolves, because pnpm 11's 24-hour release-age policy rejects the fresh rc otherwise.
`peerDependencies` stay at `>=0.2.2-rc.5`: the lower bound is the compatibility promise, not the
line this repo is tested against.

Two test files needed host-packaging adaptation; both are now green:

1. **`test/card-render.test.mjs`** — 0.3.0-rc.1 makes `@deepseek-ai/dsh-client-ui-primitives` an
   `immediately` dynamic plugin: the package root is the Host entry `lib/index.js` (797 bytes,
   exports only `apply`) and the component values live in `lib/client.js`, a
   `window.__ModuleLoader__.load(...)` registration, so bundling the root lost every named export.
   The harness now reads the shipped `src/client/**/*.ts{,x}` sources, bundles the package's own
   `src/client/index.ts` barrel (relative re-exports only, one React instance), resolves the bare
   package specifier to that barrel with an esbuild plugin, and derives the stub export names from
   every client source (recursive, single- and double-quoted imports). `mdast` joins the stubbed
   surface regex because the sources name it directly.
2. **`test/handoff-relabel.test.mjs`** — `SessionStore` moved to `@deepseek-ai/dsh-session-store`,
   and `ctx.sessions.create(id)` is gone. The fixture now mounts an in-memory `SessionDataService`
   subclass (`createData` → `checkSessionLog` → `ArraySessionData`; `open` unreachable) and creates
   each child through the real 0.3.0 chain: `ctx.sessionData.create(buildSessionHeader(id))` →
   `ctx.sessions.prepare(data, { mode: "create" })` → `enter` → `announce`. The property that test
   exists for still holds: an append nested inside another append's publication is refused by the
   store (`session append cannot reenter while another append is being published`), so the deferred
   title write is the only one that lands.

Gates on the new line: `pnpm typecheck` rc=0 (both halves, 0 errors), `pnpm build` rc=0 with
`lib/client.js` reproduced at 83262 bytes (sha256
`38f18e335971f2384408efeef90c3f1d9758ff910546d65a9c1e82d4860594f4`, identical to the 0.2.2-rc.5
build), `pnpm test` 896 pass / 0 fail, `pnpm docs:check` 137/0, `pnpm boundary:check` 129/0, memory
labels 241/241, skill-style 0 violations, and `git diff --exit-code -- lib` empty.

The host still runs `0.2.2-rc.5`; the behavior-side checklist (cordis listener removal, dynamic
client plugin loading, projection snapshot, compaction interaction) remains unverified until the
`/etc/nixos` switch.
