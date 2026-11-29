# Project Context

Last updated: 2026-11-29T03:25:22.379Z

## Summary

本会话从 session-baebd950 交接续接，按「先止血、再设计、最后结构」推进三件事并全部推送（远端 = 本地 `d4c702a`，工作树干净）。一、406-12 记忆死锁实测：用那台机器已装的 0.5.0 lib 只读量得 `MEMORY.md` 远超其 48,000 上限（只剩 Project + Invariants，Pitfalls/Index 整段不进提示）、`CONTEXT.md` 从头被切、`memory.jsonl` 末条停在 11-11T08:30 且 `entries.json` 不存在；`errors.log` 自 11-12 起每次记 `the consolidation pass was not run: … would have been hidden from the model`，即写路径死锁自证。交付物是 `.agents/evidence/2026-11-29-metacrypto-memory-slim/` 下的 `plan.md`（备份 → 分段搬进 `CONTEXT-LEDGER.md` / 新建 `MEMORY-ARCHIVE.md` → 往返验证 → 让 `/memory update` 接手 → 5 条验收）、可复测 `probe.mjs` 与冻结读数 `measurements.txt`；动手需用户同意（那边是用户的项目文档）。二、检索层设计稿 `docs/retrieval-index-design.md`：写清现状无索引，三个候选 A 条目目录（推荐先做）/ B 关键词倒排 / C 向量（不建议），不变量派生、可删、可重建、stale 视同不存在，§7 留四个待裁定项。三、契约重构 `ea1d7d3`：`HostServices` 的 13 个具名视图进 `src/host/contract.ts`，适配器 `hostServicesOf(ctx)` 挂到 `host.services`，插件不再 import `*Of`，`ServiceRegistry` 只留作原始查表；`HostEvents` 写明五条事件时序保证；新增 `test/host-services.test.mjs`。中途 11:11 又一次记忆 pass 重写 17 条（段计数 32/101/80/24 不变），逐条核验 173 个字面量后把 15 个不在的逐项归位（技能拥有者、证据目录可 ls、`pgrep` 少转义、过期计数本不该留、compaction 子包名可重建），唯一真退休的是已被 406-12 转发通道取代的 `GIT_CONFIG_GLOBAL`/`url.insteadOf` 备援配方，作为 `d4c702a` 提交。验证：`pnpm typecheck` rc=0、`pnpm test` 835/835（832 + 新增 3）、`pnpm boundary:check` 127 文件 0 失败、`pnpm docs:check` 136 项 0 失败、`pnpm build` rc=0 且二次构建字节一致（`lib/client.js` 41741 字节）。

## Key points

- 本会话三笔提交已推送：`e244544`（文档：检索层设计稿 + 406-12 瘦身方案 + `docs/README.md`/`CHANGELOG.md` 登记）、`ea1d7d3`（`feat(host): move the named service views into the contract`）、`d4c702a`（落地 11:11 那次记忆 pass 与 17 条改写）。
- 406-12 死锁的机制是代码既定的：`consolidate.ts` 在读上限藏掉任何字符时整次 pass 不跑，所以被外部追加到远超上限的 `MEMORY.md` 永远等不到压缩；`errors.log` 的 `the consolidation pass was not run: … would have been hidden from the model` 行就是判据。
- 406-12 的实测读数（用其已装 0.5.0 lib）：`MEMORY.md` 折叠后只剩 Project + Invariants、Pitfalls/Index 整段不可见；`CONTEXT.md` 从头切掉大部分；`memory.jsonl` 末条 11-11T08:30、之后零写入；`entries.json` 不存在。方案与复测脚本在 `.agents/evidence/2026-11-29-metacrypto-memory-slim/`。
- `HostServices` 的 13 个视图方法已进 `src/host/contract.ts`，适配器 `hostServicesOf(ctx)` 由 `hostContextOf` 挂到 `host.services`；四个插件改按名字取视图（`host.services.projections()`），`ServiceRegistry` 只剩 watcher 假 context 用的原始 `get`。
- `HostEvents` 现在写明五条时序保证：创建先于该 agent 的事件、同会话事件按 seq、`session/flush` 先于请求且落盘后才 settle、`agent/status` 的 `idle` 在该回合最后一个事件之后、`session/disposed` 最后；适配器兑现不了必须自己声明。
- `docs/host-context-2c-design.md` §6 原本三项缺口，设置发布已由 2c-1 关掉，服务 getter 与事件时序本次一并关闭。
- 新增 `test/host-services.test.mjs` 钉 13 个映射与分母；变异「把 `projections` 视图改成 `undefined`」编译通过、进 `lib/` 后两条用例红，还原即绿。
- `docs/retrieval-index-design.md` 给出候选 A（条目目录，推荐先做）、B（关键词倒排）、C（向量，不建议），并列出不变量与 §7 的四个待用户裁定项。
- 门禁现状：`pnpm test` 835 例全通过、`pnpm boundary:check` 127 文件 0 失败、`pnpm docs:check` 136 项 0 失败、`pnpm build` rc=0 且二次构建字节一致。
- 11:11 的记忆 pass 自报 7 条消失、19 个字面量不见，实为改写；逐条核验 173 个字面量，15 个不在的都可归位，唯一真退休的是 `GIT_CONFIG_GLOBAL`/`url.insteadOf` 备援配方（已被 406-12 转发通道取代）。

## Open tasks

- [todo] (in progress) 读 docs/host-context-2c-design.md §6，确认三件缺口的确切内容
- [todo] 取 typecheck/test 基线
- [todo] 修复缺口：契约补服务 getter 与事件时序，带测试与门禁
- [todo] B：读写侧检索/索引设计稿，落到 docs/
- [todo] A：406-12 记忆文档瘦身方案（逐段去处 + 验据）
- [todo] 提交、推送、汇报
- 待用户裁定检索层设计稿 §7 四项：只做 A 还是 A+B、索引行预算（建议 400）、`/memory find` 是否返回原文、重建失败是否写 `errors.log`。
- 待用户同意后才可在 406-12 上执行 `.agents/evidence/2026-11-29-metacrypto-memory-slim/plan.md`：备份 → 分段搬出 Pitfalls/Index 到 `MEMORY-ARCHIVE.md` / `CONTEXT-LEDGER.md` → 往返验证 → 交给 `/memory update` → 5 条验收。
- 仅用户可做：从运行中宿主取 desktop 装载证据（`dsh --profile desktop --dump-config` 被 Electron 独占拒绝），及在停机窗口跑 `/etc/nixos/scripts/dsh-desktop-restart.sh --verify-only`。
- 仅用户可做：`/memory update`，以及重建客户端后跑一次命令、硬刷新看回执真实折叠效果。
- 仅用户可做：活 RPC（`session/agent-busy`、`workspace/archiveSession`）的拒绝形状——参数形状只在运行中方法表里，且不跨重启沿用。
- 406-12 需用户重启一次才加载 0.5.0；重启后现读其 `cordis.patch.yml` 与 loader 条目 config 验四个命名空间与 shared 上限值，不看 `--verify-only` 整体 RESULT。
- 406-12 的 pin 保持用户手写的 `github:P02-1010751281/dsh-project-context` 不变（用户已裁定）；其上三个 `.bak-20261124-*` 与 `/tmp/vendor-0.4.3-tgz` 待用户确认后清理。
- SH-10 接线前仍差：真实 `performHandoff`/`scheduleRetirement` 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 `ManualCompactionError` 码。
- 待用户回答：`--verify-only` 回落到 19387 的假失败是否写进 `docs/`；`include:subagent-claude-code` 为何 enabled 未 active。
- P0 补强与 AOCI 可选动作 A/B 未启动；`overview-cache.v3` 里指向已删探针路径的失效键待在重启窗口决定是否清。
- 记忆余量仅个位数字符：下次记账前先合并同义重述或按技能/文档指针化，动前按「加事实不丢条目」判余量。

<!-- latest-session-title: 记忆维持：406-12 死锁诊断、检索层设计稿与服务视图进契约 -->
