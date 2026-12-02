# Project Context

Last updated: 2026-12-02T02:40:00.000Z

## Summary

本会话从 session-5a6b8f6f 交接续接。前半修完右栏「项目面板」空白页，后半按用户「all」把记忆上限、交接阈值与文案三件事一起收口。根因是两条机制叠加。`client/panel/register.tsx` 的 `workspaceFiles()` 直接读 `ctx.remote`，而 cordis 的 context 代理对没有 inject 该服务的 fiber 会抛 `cannot get property "remote" without inject`；tab seat 对抛错的 body 会 abdicate 该 entry，然后渲染一个无子节点的 `deadCell`，所以页面既空白又没有任何提示。修法把命名空间改由 `ctx.inject(["remote", "remote.workspaceFiles"])` 解析进模块变量（缺服务时页面保留并显示「工作区文件服务不可用」），并新增 `PanelBoundary`，让任何渲染错误变成页面上可见的 StateBlock。已在运行中的客户端验过：标题下显示项目根，三个视图为记忆 240 / 技能 55 / 任务 1，底部「已标 0 / 240 · 只读，标记只存本机」与「导出清单」按钮。客户端半靠 `client-hmr` 热替换，不需要重启宿主。随后做记忆瘦身：合并「标签纪律/标签长度/技能文风」为一条、把 ssh 转发的逐字命令搬进技能 `dsh-profile-sha-pin-lib-parity-verify`，59,591 → 58,798（落盘 238 条、标签 238/238）；再把两个 profile 的 `maxMemoryChars` 抬到 64000，余量 5,230。修 `thresholdRefusalText` 的 `window-headroom` 分支把 `MIN_DROP_TOKENS` 印成「摘要下限」/`summarize minimum` 的文案错误，并加用例与变异。提交：`c84f4cd`、`eb6ecc6`、`37cd4ce`、`b20b772`、`39f471e`。

## Key points

- 面板实现：`client/panel/` 拥有页面（tab kind `dsh-project-context-panel`，`sidebarRightTabs.register` + `sidebar.right.pane.tab`/`.title` 两个 keyed 槽）；数据只走 `remote.workspaceFiles`，决定存本机 `localStorage`，不写 `.agents/`、不调模型，卸载时只关自己 kind 的标签页。
- 依赖口径：`devDependencies` 与 `peerDependencies` 的 dsh 包全部 `0.2.2-rc.5`，新增 `@deepseek-ai/dsh-client-ui-sidebar-right`、`@deepseek-ai/dsh-api-workspace-files`；`package.json` 的 `dsh.client.inject` 列出两个提供服务的客户端包。
- profile 状态：desktop/web 的 pin 都是 `39f471e`，逐文件 sha256 各 270 files / 0 mismatch，lock 的 `resolution.commit` 一致。`cordis.patch.yml` 两个 profile 的 `maxMemoryChars` 已从 60000 抬到 64000、desktop 的 `handoffThreshold` 从写死的 `400000` 改回 `auto`，三项都等宿主重启生效。
- 宿主 pid 116614（2026-12-02 09:19:20 启动）：最后一次碰 `src/` 的提交是 `ecd04e4`，`5df7bfc`..`eb6ecc6` 之间 `src/` 无改动，所以宿主半字节未变——客户端修复不需要重启，只有改 `src/` 才需要。
- 门禁（2026-12-02 第二次）：`pnpm build` 0、`pnpm test` 894 pass / 0 fail（新增 `a floor refusal calls MIN_DROP_TOKENS the drop minimum in both languages`，变异已验红）、`docs:check` 137 项 0 失败、`boundary:check` 129 文件 0 失败、`check:memory-labels` 238/238、`check:skill-style` 0 violation。
- 记忆余量：`MEMORY.md` 58,770/64,000 字符（238 条，余 5,230）——本轮合并了标签纪律/技能文风两条、把 ssh 转发配方搬进技能，并抬了 cap。
- HEAD==origin/main==`39f471e`，工作树干净。
- 观察手法：重装 profile 会触发 HMR 重载，已开的面板标签随之关掉；要看就右栏「+」→「项目面板」。

## Open tasks

- 记忆治本仍是 Batch AD：抬 cap 与瘦身都只买时间；`docs/batch-ad-memory-mechanism-spec.md` 的 AD0 冻结数据模型与迁移/拒绝语义 → AD1 操作日志 → AD2 档案读取 → AD3 核心/档案与两个预算 → AD4 提示词。
- 406-12：该机 `cordis.patch.yml` 仍是 `maxMemoryChars: 48000`，宿主重启后需在同机跑一次 `/memory update` 让插件 adopt 外部改写，再验 `/memory find handoff` 与提示末尾目录行。
- 待用户决定：是否跑 `/autolearn bind` 给未建基线的技能补基线（只让将来的删除可判，不改技能内容）。
- 待用户裁定：`rejectCandidate` 无拒绝账本（被拒主题下次会重新提议）是否补一条拒绝记录。
- 待用户裁定：是否做 `/memory doubt`/`retire` 之外的批量入口（一次质疑/退休多条）。
- 技能语料剩余项：白话书面语仍只能靠审查（无判定载体）；「简洁」只有上限；技能仍平铺无族入口；`references/` 通道已建（`75c78ee`）但尚未把任何技能正文迁进去。
- 召回缺口：`bb6`/`c95` 的正文措辞缺口；`RETRIEVAL_FIND_LIMIT` 5 是否放宽到 10–20；是否给 `MEMORY_KEEP_RULE` 补独立用例。
- desktop profile 的 `created-plugins/5f035490-…` 与 `.dsh-created-plugins/` 源目录已无引用、保留着；是否删除待用户决定。
- subagent-codex 的 pin 失效（`auto/claude-opus-5-5` 不在网关目录），是否改钉属用户决定，按 `- id: subagent-codex` 键定位。
- SH-10 接线前仍差：真实 performHandoff/scheduleRetirement 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 ManualCompactionError 码。
- 如需第二份独立 AD 评审：`opus-review` 失败，可换 Sonnet 5.5 或 Kimi K3.1 Pro。
- 待裁定的小项：`--verify-only` 回落到 19387 的假失败是否写进 docs/；`subagent-claude-code` 的 store 路径缺失改 profile 还是重建 store；406-12 的 `MEMORY-ARCHIVE.md`/`CONTEXT-LEDGER.md` 是否进那个项目的 git。

<!-- latest-session-title: 记忆瘦身到 58.8K、cap 抬到 64000、交接阈值回 auto；pin 39f471e -->
