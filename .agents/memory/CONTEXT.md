# Project Context

Last updated: 2026-11-29T06:41:51.842Z

## Summary

本会话从 session-0c0e4741 交接续接，接手时本地 = 远端 `d4c702a`。主线是 406-12 上 MetaCrypto-Language 项目的记忆瘦身：先按 plan.md 步骤 0.5 修结构——该 `MEMORY.md` 有 3 行非 bullet（blockquote 前言 + 两段散文），使 `sectionsFromMarkdown` 返回 `undefined`、整篇按不透明文档处理；把 blockquote 挪进 `## Index`、两段散文改成 `- ` 条目后四段可解析。随后本地用构建脚本生成瘦身结果并做逐条守恒校验（保留 ∪ 归档 = 原 235 条、无重复、每条逐字在档），再上传 406-12 原子替换 4 个文件（`MEMORY.md`、`MEMORY-ARCHIVE.md`、`CONTEXT.md`、`CONTEXT-LEDGER.md`），最后用 406-12 自己的 0.5.0 lib 复验：`cappedDropped 0`、渲染往返字节一致、注入记忆块 11,953 字符（Invariants + Pitfalls 内联、Project/Index 指针）、context 11,383 字符、`overReadCap 0`、`fitMemoryInput.clipped false`。过程中全目录备份 `/tmp/mcl-memory-before-20261129` 一度涨到 1.6G（session-logs 太大），改成只备份受影响的 4 个文件 + `MANIFEST.sha256`。推送两次因 ssh 443 代理出口失败（`请确认您有正确的访问权限并且仓库存在`），`git ls-remote` 与重试后恢复，最终远端 `e96c7aa`。另外回答了「升级是否有相关代码」：升级只是 profile 的 pin 声明式改动加 `pnpm install`，没有迁移代码；406-12 的 pin 是用户手写的 `github:`，仍停在 `v0.5.0` tag，所以那边还没有 `/memory find` 与检索目录。14:04 的记忆 pass 又重写了本仓 `MEMORY.md`/`CONTEXT.md`（已提交 `e96c7aa`），往返一致、0 丢弃，但文档仍贴着 54,000 的 cap。本会话上下文已用 404,260/1,048,576，越过 400,000 自动交接阈值。

## Key points

- 406-12 瘦身结果：`MEMORY.md` 216,506 → 20,887 字符 / 90 条（project 22 / invariants 32 / pitfalls 23 / index 13）；`CONTEXT.md` 152,425 → 11,383 字符 / 3 段；历史逐字进 `MEMORY-ARCHIVE.md`（196,096 字符，203 条，按主题分节：语法与模块 50 / 断言与证书 63 / 解释器与生成 13 / 测试与门禁 41 / 流程与环境 7 / 类型与值 25 / 其他 4）与 `CONTEXT-LEDGER.md`（101,145 → 245,249 字符）。
- 结构前置：该 `MEMORY.md` 有 3 行非 bullet 让 `sectionsFromMarkdown` 返回 `undefined`；修法是 blockquote 挪进 `## Index`、两段散文转 `- ` 条目后随历史归档。
- 守恒校验：保留 ∪ 归档 = 原 235 条不变式、无重复、每条逐字在档；渲染往返字节一致，`sectionDropped`/`droppedItems`/`itemTruncated` 全 0。
- 回滚点：406-12 的 `/tmp/mcl-memory-before-20261129/`（4 文件 + `MANIFEST.sha256`，约 1MB，sha 与瘦身前一致）。
- 升级没有代码：只是 profile 的 pin 改动加 `pnpm install`；desktop/web 从 `234c3f8`（0.4.3）抬到 `b35ee06`（0.5.0），257 个 lib 文件 0 差异、锁文件 `resolution.commit` 对齐、`lib/client.js` sha 一致。
- 推送失败是代理出口问题（`请确认您有正确的访问权限并且仓库存在`），`git ls-remote` 与重试后恢复；最终远端 `e96c7aa`。
- 本仓 14:04 的记忆 pass 重写 `MEMORY.md`/`CONTEXT.md` 并退休 2 条，往返一致 0 丢弃，但文档 53,997/54,000（余 3 字符）。

## Open tasks

- 用户需在 406-12 上跑一次 `/memory update`，让插件 adopt 这次外部改写（`errors.log` 会出现 `adopted an externally edited MEMORY.md` 与 `memory regression: N …` 两行，属正常）。
- 406-12 的 `MEMORY-ARCHIVE.md` / `CONTEXT-LEDGER.md` 是否提交进那个项目的 git 由用户定（不在插件忽略清单里）。
- 406-12 抬 pin 到 `b35ee06` 才能有 `/memory find` 与检索目录（现在停在 `v0.5.0` tag）。
- 本仓记忆仍贴着 54,000 cap（余 3 字符）：下次记账前先合并同义重述或继续指针化，或由用户决定抬 `maxMemoryChars`。
- 回滚件验收后可删：本机 `/tmp/pin-backup-20261129`、406-12 `/tmp/mcl-memory-before-20261129`；待用户确认才清 406-12 的 `.bak-20261124-*` 与 `/tmp/vendor-0.4.3-tgz`。
- 仅用户可做：desktop 装载证据（`dsh --profile desktop --dump-config` 被 Electron 独占拒绝）、`/memory update`、活 RPC 拒绝形状。
- SH-10 接线前仍差：真实 `performHandoff`/`scheduleRetirement` 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 `ManualCompactionError` 码。
- 待裁定：`--verify-only` 回落到 19387 的假失败是否写进 `docs/`；`subagent-claude-code` 的 store 路径缺失要改 profile 依赖还是重建 store。

<!-- latest-session-title: 406-12 记忆瘦身落地、推送恢复与本仓记忆余量 -->
