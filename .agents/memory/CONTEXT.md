# Project Context

Last updated: 2026-12-01T01:46:00.419Z

## Summary

从会话 session-0cc21b84 交接续接。用户先问右栏面板 `@dsh-local/view-5f035490-…` 是否属于本插件；核对确认它是平台「个性化页面」流程（store `packages/experimental/creation-recommendations`，`RESERVED_PREFIX='@dsh-local/view-'`）生成的独立本地 bundle，与 `src/host/dsh` 无关，上一轮「裸 client.js 404 = 宿主半没加载」的结论已撤回。用户裁定 A：并进本包客户端半，并把 dsh 依赖整体抬到 `0.2.2-rc.5`。已推送四笔：`1035b06` 抬 devDeps、`f8b6dc7` 新增 `client/panel/`（parse/paths/register/remote/styles/types/ui，从 bundle 反向移植成 TS/TSX，注册 tab 类型与 `sidebar.right.pane.tab`/`.title` 两个 keyed 槽，`client/index.ts` 用可选 `ctx.inject(["sidebarRight","sidebarRightTabs"])` 接线）、`cd2f10c` 文档、`5df7bfc` 记忆与面板移植登记。门禁全绿：`pnpm typecheck`、`pnpm build`（`lib/client.js` 82,769 字节）、`pnpm test`（892 pass，新增 17 条面板用例）、`docs:check`（137 项 0 失败）、`boundary:check`（129 文件 0 失败）、`check:memory-labels`（247/247）。两个 profile（desktop/web）的 pin 已从 `97aee24` 抬到 `cd2f10c` 并逐文件 sha256 复核（各 259 files / 0 mismatch）；desktop profile 已移除旧的 `@dsh-local/view-…` 依赖行、`dsh.profile.bundles` 行与 `node_modules` 残留链接（`created-plugins/` 与 `.dsh-created-plugins/` 源目录保留，可随时删）。`test/client-styles.test.mjs` 改为递归扫 `client/` 并新增「面板控件必须来自平台原语」断言。宿主仍是 pid 5176（23:08:55 启动），新 `lib/` 要重启后才加载，页面渲染未验。`MEMORY.md` 59,999/60,000 字符，只剩 1 字符余量——下一个整理 pass 只要写新事实就会 `lossy-refused`，治本是 Batch AD。HEAD==origin/main==`5df7bfc`，工作树干净。

## Key points

- 面板实现：`client/panel/` 拥有页面（tab kind `dsh-project-context-panel`，`sidebarRightTabs.register` + `sidebar.right.pane.tab`/`.title` 两个 keyed 槽）；数据只走 `remote.workspaceFiles`，决定存本机 `localStorage`，不写 `.agents/`、不调模型，卸载时只关自己 kind 的标签页。
- 依赖口径：`devDependencies` 与 `peerDependencies` 的 dsh 包全部 `0.2.2-rc.5`，新增 `@deepseek-ai/dsh-client-ui-sidebar-right`、`@deepseek-ai/dsh-api-workspace-files`；`package.json` 的 `dsh.client.inject` 列出两个提供服务的客户端包。
- profile 状态：desktop/web 的 pin 都是 `cd2f10c`，逐文件 sha256 各 259 files / 0 mismatch，lock 的 `resolution.commit` 一致；用 store 的 pnpm 11.27.0 经 `pnpm update` 重解析 git 依赖。
- `5df7bfc` 只改 `.agents/`，包 `files` 不含它，所以装出的字节与 `cd2f10c` 相同——pin 停在前一提交不影响安装内容。
- 宿主 pid 5176（23:08:55 启动）未重启，新 `lib/` 与页面渲染都还没验。
- 记忆余量：`MEMORY.md` 59,999/60,000 字符（上限 60,000，余 1）；本 pass 已合并/指针化若干条目腾出余量并新增面板与依赖两条事实。
- HEAD==origin/main==`5df7bfc`，工作树干净。
- 本会话上下文已越过 desktop 的 400,000 交接阈值（422,407 / 1,048,576），回合结束可能自动切新会话。

## Open tasks

- 重启后验收：宿主重启后确认右栏「项目面板」（kind `dsh-project-context-panel`）出现、三个视图与「导出清单」可用，旧页面不再出现，卸载路径只关自己的 tab。
- `MEMORY.md` 只剩约 1 字符余量：下一次整理 pass 大概率 `lossy-refused`；治本是 Batch AD（AD0 冻结数据模型与迁移/拒绝语义 → AD1 操作日志 → AD2 档案读取 → AD3 核心/档案与两个预算 → AD4 提示词）。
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

<!-- latest-session-title: 右栏面板并入客户端半、dsh 依赖抬到 0.2.2-rc.5，两个 profile 已装 cd2f10c -->
