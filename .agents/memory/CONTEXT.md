# Project Context

Last updated: 2026-11-29T04:04:13.285Z

## Summary

本会话从 session-0c0e4741 交接续接，工作全部推送（本地 = 远端 `561cd0f`，工作树干净）。一、检索层按方案 A 条目目录 + B 关键词倒排全量落地（`b35ee06`）：新增 `src/project-memory/retrieval.ts`，从 `MEMORY.md` 四段派生 `.agents/memory/index.json`（`{version, entries:[{id,section,title,chars}]}`，id 沿用三位 hex、无时间戳、同文档同字节，标题按子句边界截到 80 字）；注入侧在目录新鲜时加一行「目录 N 条」（87 字符，硬上限 200），缺失/过期/损坏/不可解析时整行消失、提示与落地前逐字节一致；`/memory find <关键词>` 用 ASCII 词加 CJK bigram 打分、标题权重 2、正文 1、同分保持文档顺序、最多 5 行，四态各一句、中英双断言；重建点在整理 pass 落地写之后（写锁内）、`prune --apply` 与 `agent/created` 的 ensure，失败只写一行 `errors.log`。设计稿 §10 记了偏差：注入行从「超限才出现」改成「目录新鲜就出现」。二、`561cd0f` 把 `index.json` 加进 `MEMORY_GITIGNORE_LINES` 与本仓 `.agents/memory/.gitignore`（派生件不提交）。三、两个 profile 用各自记录的 pnpm 装到 `b35ee06`（0.5.0，257 文件 0 差异、锁文件 `resolution.commit` 对齐、`lib/client.js` sha256 与仓库一致）；刻意没对齐到 `origin` 的 `561cd0f`，因为包 `files` 不含 `.agents/`，两个提交装出的字节相同。四、顺带定位 `include:subagent-claude-code` enabled 未 active 的成因：profile 把它 `link:` 到 store 里不存在的路径，pnpm 装时印 `Installing a dependency from a non-existent directory`，属用户环境决策。验证：`pnpm typecheck` rc=0、`pnpm test` 846/846（新增 11）、`pnpm boundary:check` 128 文件 0 失败、`pnpm docs:check` 136 项 0 失败、`pnpm build` rc=0（`lib/client.js` 41,741 字节）；6 个变异各先编译、进 `lib/`、打红具名用例，再从哈希校验的 `/tmp` 副本还原（`src/` 128 文件哈希一致）。

## Key points

- 本会话两笔提交已推送：`b35ee06`（`feat(memory): derive an entry catalog and add /memory find`）、`561cd0f`（`chore(memory): ignore the derived retrieval catalog`）。
- 检索层实现是 `src/project-memory/retrieval.ts`：派生 `.agents/memory/index.json`、注入行只在目录新鲜时出现、`/memory find` 四态、重建点三处（整理 pass 写后、`prune --apply`、`agent/created` 的 ensure），套件 `test/retrieval-index.test.mjs` 11 例。
- 设计稿 `docs/retrieval-index-design.md` §10 记录「超限才出现 → 目录新鲜就出现」的偏差，理由是 `Project`/`Index` 在任何容量下都只给指针行。
- desktop 与 web 两个 profile 已装 0.5.0（`b35ee06`，257 文件 0 差异）；desktop 记的 `pnpm@11.28.5` 不在 store 里，用同 major 的 11.27.0 装，web 用 12.9.0；ctxdev 保持 `link:`。
- `include:subagent-claude-code` enabled 未 active 的成因是 profile 把它 `link:` 到 store 里不存在的 `subagent-claude-code` 路径，pnpm 装时警告；要修得改 profile 依赖或重建 store（用户环境决策）。
- 门禁现状：`pnpm test` 846 例全通过、`pnpm boundary:check` 128 文件 0 失败、`pnpm docs:check` 136 项 0 失败、`pnpm build` rc=0 且二次构建字节一致。
- 406-12 瘦身方案补了步骤 0.5：先把它 `MEMORY.md` 的 3 行非 bullet 修成四段语法（blockquote 挪进 `Index`、两段散文改成 `- ` 项目符号），否则目录解析不出来、直接按上限渲染会丢大量条目。
- 本仓记忆文档在本次 pass 前是 53,998/54,000（余 2 字符），本轮靠合并同义重述与按文档/技能指针化买入余量。

## Open tasks

- 用户重启 desktop 宿主后验收：`/memory find handoff` 打印命中行、下一轮提示末尾出现「目录 N 条」、`git status` 里不出现 `index.json`（客户端改动需硬刷新）。
- 406-12 的瘦身仍未动，需用户明确同意（先做 plan.md 步骤 0.5 修四段语法，再分段搬出 Pitfalls/Index 到 `MEMORY-ARCHIVE.md` / `CONTEXT-LEDGER.md` 并做往返验证）。
- 本仓记忆文档仍在 cap 附近：下次记账前先合并同义重述或继续指针化，动前按「加事实不丢条目」判余量。
- 仅用户可做：从运行中宿主取 desktop 装载证据（`dsh --profile desktop --dump-config` 被 Electron 独占拒绝）、`/memory update`、活 RPC 的拒绝形状（`session/agent-busy`、`workspace/archiveSession`）。
- SH-10 接线前仍差：真实 `performHandoff`/`scheduleRetirement` 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 `ManualCompactionError` 码。
- 待用户裁定：`--verify-only` 回落到 19387 的假失败是否写进 `docs/`；`subagent-claude-code` 的 store 路径缺失要改 profile 依赖还是重建 store。
- P0 补强与 AOCI 可选动作 A/B 未启动；`overview-cache.v3` 里指向已删探针路径的失效键待在重启窗口决定是否清。

<!-- latest-session-title: 检索层 A+B 落地（b35ee06/561cd0f）、两个 profile 装到 0.5.0、subagent-claude-code 归因 -->
