# dsh 0.3.0-rc.2：类型面预检与依赖面差异

只读预检，2026-12-15。上游已发布 `0.3.0-rc.2`（`registry.npmmirror.com` 的 `dist-tags.latest`），
本机 store 里仍只有 `0.3.0-rc.1`（`ls -d /nix/store/*dsh-desktop-0.3*` 只有 rc.1），运行中的宿主
是 `nix-project/ndn4x1z09xhbpy7hzjkqwdnz7l5s3k9k-dsh-desktop-0.3.0-rc.1`。

## 1. 方法

`mk-flat-probe.mjs` 读 pnpm 的 `.pnpm` 存储（每个包在
`<store>/@deepseek-ai+<pkg>@<ver>*/node_modules/@deepseek-ai/<pkg>` 下有独立包根），按每个包的
`exports` 取 `lib/types`，生成两份 tsconfig，分别类型检查 `src/` 与 `client/`。两棵树都用 pnpm 11.27.0
与 `node-linker=hoisted` 装自 `https://registry.npmmirror.com`，`minimumReleaseAge=0`（发布龄策略会拒装 fresh rc）。

先跑控制组，再跑候选，并做两项自证：

- **敏感度控制**：把 `dsh-session` 指到 `dsh-llm` 的声明 → rc=2 / **15 error**，与上一版预检的数字一致 ⇒ 探针能红。
- **解析来源计数**：`--listFilesOnly` 里每条 `@deepseek-ai/*` 声明都必须落在候选树。

探针自身踩过两个坑，都已修好并留在脚本里：

1. `client/` 导入的是 `@deepseek-ai/dsh-client-ui-plugin-manager/client` 等**子路径**，只映射包根会让
   `SlotMap` 的增强消失，控行就红（4 error：`LocaleNamespaceMap`、`plugins.bundle.config`）。补 `./client`
   子路径映射后消失。
2. `dsh-client-store` 是 `@deepseek-ai/dsh` 的间接依赖，前两轮树里没有，声明回落到本仓 `node_modules`
   （3 条）。显式装进两棵树后回落为 0。

## 2. 结果

| leg | 结果 | 解析来源 |
|---|---|---|
| 控制 rc1 / `src` | rc=0，0 error | 86 文件，86 来自候选树，0 回落 |
| 控制 rc1 / `client` | rc=0，0 error | 387 文件，387 来自候选树，0 回落 |
| 候选 rc2 / `src` | rc=0，0 error | 86 文件，86 来自候选树，0 回落 |
| 候选 rc2 / `client` | rc=0，0 error | 387 文件，387 来自候选树，0 回落 |
| 敏感度 | rc=2，15 error | — |

结论：**rc1 → rc2 对本仓的类型面零差异**，四个插件触碰的 API 面没有破坏性变化。

## 3. 依赖面差异（唯一实质变化）

`@deepseek-ai/dsh` 的依赖从 99 个降到 98 个，差的正好是 `@deepseek-ai/dsh-cua-bundle`（rc2 移除）。
本仓不依赖它，故无影响。全部 13 个被本仓 import 的包，`exports` 逐包相同。

声明文件层面只有两处 `diff -rq` 命中，且都不是契约变化：

| 命中 | 实质 |
|---|---|
| `dsh-client-ui-settings/lib/types/client/index.{d.ts,js}.map` | 只有 sourcemap 注释不同 |
| `dsh-session-projection/lib/types/index.d.ts` | 只有一段 JSDoc：`Design authority: … RFC` → `Design rationale: … decision`（路径由 `proposed/` 改 `implemented/`） |

## 4. peer 与 engines

- 本仓 `peerDependencies` 是 `>=0.2.2-rc.5`，`includePrerelease` 下已接受 `0.3.0-rc.2`，**不需要抬下限**。
- rc2 的六个 peer 包（`dsh-agent`/`dsh-commands`/`dsh-llm`/`dsh-session`/`dsh-settings`/`dsh-system-prompt`）
  `engines` 均为空，没有新约束。
- 本仓 `devDependencies` 钉的是精确 `0.3.0-rc.1`（19 个）。抬到 rc2 属**另一件事**：需要重新装
  lockfile、重建 `lib/` 并跑全门禁；本预检不做，见下节。

## 5. 未覆盖

- 没有在真实 `0.3.0-rc.2` 宿主里跑过：本机 store 没有该构建，`/etc/nixos` 的升级属另一个会话。
- 运行时行为（客户端动态包加载、投影 snapshot、与压缩的交互）类型检查证明不了。
- `devDependencies` 仍是 rc1 精确钉。rc2 与 rc1 的类型面既然相同，抬钉的收益是跟随上游修复，
  成本是一次全门禁 + 两侧 profile 重装 + 用户重启。

## 复跑

```bash
# 树（一次性）
<store-pnpm-11>/bin/pnpm add @deepseek-ai/dsh@0.3.0-rc.2 --config.minimumReleaseAge=0   # .npmrc 里 node-linker=hoisted
node mk-flat-probe.mjs <tree>/node_modules/.pnpm out.json client "<specs>"               # 再补 ./client 子路径
./node_modules/.bin/tsc -p out.json
```
