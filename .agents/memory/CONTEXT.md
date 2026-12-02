# Project Context

Last updated: 2026-12-02T02:40:00.000Z

## Summary

本会话从 session-5a6b8f6f 交接续接，接的是一件未收口的事：右栏「项目面板」标签页能打开但主体空白。根因是两条机制叠加。`client/panel/register.tsx` 的 `workspaceFiles()` 直接读 `ctx.remote`，而 cordis 的 context 代理对没有 inject 该服务的 fiber 会抛 `cannot get property "remote" without inject`；tab seat 对抛错的 body 会 abdicate 该 entry，然后渲染一个无子节点的 `deadCell`，所以页面既空白又没有任何提示。修法把命名空间改由 `ctx.inject(["remote", "remote.workspaceFiles"])` 解析进模块变量（缺服务时页面保留并显示「工作区文件服务不可用」），并新增 `PanelBoundary`，让任何渲染错误变成页面上可见的 StateBlock。已在运行中的客户端验过：标题下显示项目根，三个视图为记忆 240 / 技能 55 / 任务 1，底部「已标 0 / 240 · 只读，标记只存本机」与「导出清单」按钮。客户端半靠 `client-hmr` 热替换，不需要重启宿主。提交 `c84f4cd`（修复 + 回归用例，两个变异都验过）与 `eb6ecc6`（技能里两处错说法：chip 槽是 `sidebar.right.pane.tab.title`、客户端半不靠重启）。两个 profile 钉到 `eb6ecc6`。

## Key points

- 面板实现：`client/panel/` 拥有页面（tab kind `dsh-project-context-panel`，`sidebarRightTabs.register` + `sidebar.right.pane.tab`/`.title` 两个 keyed 槽）；数据只走 `remote.workspaceFiles`，决定存本机 `localStorage`，不写 `.agents/`、不调模型，卸载时只关自己 kind 的标签页。
- 依赖口径：`devDependencies` 与 `peerDependencies` 的 dsh 包全部 `0.2.2-rc.5`，新增 `@deepseek-ai/dsh-client-ui-sidebar-right`、`@deepseek-ai/dsh-api-workspace-files`；`package.json` 的 `dsh.client.inject` 列出两个提供服务的客户端包。
- profile 状态：desktop/web 的 pin 都是 `eb6ecc6`，逐文件 sha256 各 270 files / 0 mismatch，lock 的 `resolution.commit` 一致；`lib/client.js` 在仓库与两个 profile 同为 `38f18e33…`，83,262 字节。
- 宿主 pid 116614（2026-12-02 09:19:20 启动）：最后一次碰 `src/` 的提交是 `ecd04e4`，`5df7bfc`..`eb6ecc6` 之间 `src/` 无改动，所以宿主半字节未变——客户端修复不需要重启，只有改 `src/` 才需要。
- 门禁（2026-12-02）：`pnpm typecheck` 0、`pnpm build` 0、`pnpm test` 893 pass / 0 fail（新增 `the panel's body resolves the workspace-file namespace through its injection`）、`docs:check` 137 项 0 失败、`boundary:check` 129 文件 0 失败、`check:memory-labels` 240/240、`check:skill-style` 0 violation。
- 记忆余量：`MEMORY.md` 59,591/60,000 字符（上限 60,000，余 409）。
- HEAD==origin/main==`eb6ecc6`，工作树干净。
- 观察手法：重装 profile 会触发 HMR 重载，已开的面板标签随之关掉；要看就右栏「+」→「项目面板」。

## Open tasks

- `MEMORY.md` 只剩约 409 字符余量：下一个整理 pass 只要新增事实就可能 `lossy-refused`；治本是 Batch AD（AD0 冻结数据模型与迁移/拒绝语义 → AD1 操作日志 → AD2 档案读取 → AD3 核心/档案与两个预算 → AD4 提示词）。
- 406-12：该机 `cordis.patch.yml` 仍是 `maxMemoryChars: 48000`，宿主重启后需在同机跑一次 `/memory update` 让插件 adopt 外部改写，再验 `/memory find handoff` 与提示末尾目录行。
- 待用户决定：是否跑 `/autolearn bind` 给未建基线的技能补基线（只让将来的删除可判，不改技能内容）。
- 待用户裁定：desktop 的 `handoffThreshold` 是否从 `400000` 改回 auto（157K）或折中 200k；现配置是膝点的 2.55 倍且无质量告警。
- 待用户裁定：`rejectCandidate` 无拒绝账本（被拒主题下次会重新提议）是否补一条拒绝记录。
- 待用户裁定：是否做 `/memory doubt`/`retire` 之外的批量入口（一次质疑/退休多条）。
- 技能语料剩余项：白话书面语仍只能靠审查（无判定载体）；「简洁」只有上限；技能仍平铺无族入口；`references/` 通道已建（`75c78ee`）但尚未把任何技能正文迁进去。
- 召回缺口：`bb6`/`c95` 的正文措辞缺口；`RETRIEVAL_FIND_LIMIT` 5 是否放宽到 10–20；是否给 `MEMORY_KEEP_RULE` 补独立用例。
- 文案口径不一致待修：`threshold.ts:229-230` 仍把 `MIN_DROP_TOKENS` 称作 "summarize minimum"，改前先确认不打破精确文本断言的套件。
- 备份清理（确认无碍后）：`/tmp/pin-backup-1924/`、`/tmp/pin-backup-1849/`、`/tmp/pin-backup-1827/`、`/tmp/skill-candidates-20261130-1752/`、`/tmp/mem-headroom-20261129`、`/tmp/pin-backup-20261129`、406-12 的 `/tmp/mcl-memory-before-20261129`、`.bak-20261124-*`、`/tmp/vendor-0.4.3-tgz`、四个 `*.bak-20261130-1100-pin2a231d7`、`/tmp/prompt-label-rule.patch`、`/tmp/restore-memory*.py`、`/tmp/write-memory.mjs`、`/tmp/mem-fixed.md`。
- desktop profile 的 `created-plugins/5f035490-…` 与 `.dsh-created-plugins/` 源目录已无引用、保留着；是否删除待用户决定。
- subagent-codex 的 pin 失效（`auto/claude-opus-5-5` 不在网关目录），是否改钉属用户决定，按 `- id: subagent-codex` 键定位。
- SH-10 接线前仍差：真实 performHandoff/scheduleRetirement 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 ManualCompactionError 码。
- 如需第二份独立 AD 评审：`opus-review` 失败，可换 Sonnet 5.5 或 Kimi K3.1 Pro。
- 待裁定的小项：`--verify-only` 回落到 19387 的假失败是否写进 docs/；`subagent-claude-code` 的 store 路径缺失改 profile 还是重建 store；406-12 的 `MEMORY-ARCHIVE.md`/`CONTEXT-LEDGER.md` 是否进那个项目的 git。

<!-- latest-session-title: 项目面板以注入方式挂载并已验；pin 抬到 eb6ecc6 -->
