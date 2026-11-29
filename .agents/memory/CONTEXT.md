# Project Context

Last updated: 2026-11-29T11:16:00.146Z

## Summary

本会话从 session-770eecd7 交接续接，做了三件有实测的事，全部已推送，`HEAD = origin/main = a5923ba`，工作树干净。第一件：session-logs 减体积——删掉 11 个崩溃残留 `.tmp`（26.8 MB）与 187 份旧 `session.md`（968 MB），`session-logs/` 从 1,984 MB 降到 990 MB，权威 `session.jsonl` 一份未动；删除前逐份确认同目录 jsonl 存在并把清单写进 `.agents/evidence/2026-11-29-session-logs-slim/manifest.tsv`；剪枝前后 `/session-log find` 三条查询结果逐项相同（docs 253 / sessions 230 / hits 8），因为该命令只读最新 20 个会话（`DEFAULT_RECENT_SESSIONS`，`search-source.ts:69`），保留 30 个有余量；并纠正了自己一处错说法——`INDEX.md` 链接指向 `session.jsonl` 而非 `session.md`，230 条里只有 1 条悬空且剪枝前就已悬空。第二件：记忆「短句+索引」实验，结论推翻提议——每条截到首句虽省 16,004 字符注入，却丢 412 个反引号字面量（34%），且 25 条 ≥375 字符的长条目里 11 条（5,277 字符）所带字面量在全部 `.agents/skills/` 与 `docs/` 里都不出现（那些事实唯一副本就是该条目）；只改了两条能指针化的条目（`5d1` Project 553→359、注入 0；`6d1` Invariants 395→304、注入 −91），文档 53,998→53,713、注入 39,548→39,457，证据在 `2026-11-29-memory-shorten/`。第三件（用户裁定「要」）：修 `retrievalTitle` 的断句规则——不在行内代码内断、ASCII 句点只在后跟空白时结句、冒号不结句；修好后 239 条里短于 12 码点的标题 63→1，`/memory find` 命中行变成可读整句；代价是目录整行 8,318→18,886 字符、`index.json` 26,504→43,657 字节，且 188/239 条仍顶到 80 码点上限（是前缀不是整句）。变异三连（删「后跟空白」条件、删行内代码跳读、把冒号加回边界），其中行内代码跳读那一版最初是等价变异，补了「代码段内分号」夹具后才真正变红，已如实说明。门禁：`pnpm typecheck`、`pnpm build`、`pnpm test` 847 通过 0 失败、`pnpm docs:check` 136 项 0 失败、`pnpm boundary:check` 128 文件 0 失败。运行中的宿主仍加载旧 `lib/`，`/memory find` 与下次目录重建要用新规则必须重启（用户动作）。

## Key points

- 提交链：`09cb0fd`（落 18:03 那次 pass + 两条长条目改指针）、`cce8e0e`（记录 session-logs 瘦身与记忆压缩实验）、`8591284`（更正「剪枝破坏 INDEX 链接」）、`a5923ba`（`retrievalTitle` 断句修复 + `lib/` + 套件 + 设计稿 §9 + `CHANGELOG` 未发布条目），均已推送。
- session-logs：`session-logs/` 1,984 MB → 990 MB；`session.md` 217 份 / 1,179 MB → 30 份 / ~210 MB；`session.jsonl` 229 份未动；会话目录仍 230 个；删除清单与字节数在 `.agents/evidence/2026-11-29-session-logs-slim/manifest.tsv`。
- `/session-log find` 的语料只读最新 20 个会话（`DEFAULT_RECENT_SESSIONS = 20`，`search-source.ts:69`），保留最近 30 个留有 10 个会话余量；剪枝前后三条查询（`handoff`、`索引`、`memory cap`）都是 docs 253 / sessions 230 / hits 8，最新 20 个会话的 `session.md` 是 20/20 仍在。
- `INDEX.md` 每条链接指向 `session.jsonl`，不是 `session.md`：230 条里 1 条悬空，且该目录剪枝前就没有 jsonl。代价只剩「旧会话没有可读渲染」，这些文件本来不在 git 里。
- 记忆截断实验：每条截到首句，注入 39,548 → 23,525（−16,004），但反引号字面量+数字 1,198 → 786（丢 412，34%），丢的是 `~/.dsh/profiles`、`git ls-remote`、`file:`、`@deepseek-ai/*`、`DSH-AV/.dsh-sec` 这类判据。
- 长条目（≥375 字符的 25 条共 11,414 字符）里 11 条（5,277 字符）所带字面量在全部 `.agents/skills/` 与 `docs/` 里都不出现，只有 3 条正文里点了归属文件——压缩它们必须先写归属，不能靠截断。
- 只有 `Invariants`/`Pitfalls` 的条目能换注入：`5d1` 553→359 省 194 字符而注入 0（Project 是指针段），`6d1` 395→304 换 −91；整篇 53,998→53,713。
- `index.json` 每条只有 `{id, section, title, chars}`，`title` 是正文首子句截到 80 码点（`retrievalTitle`）——索引不含条目内容；修前 64/239（27%）标题不足 12 码点、20 条切在反引号或点上（`a43`→「`cordis」、`7f4`→「安装面」、`0d6`→「远端 `ssh」、`28a`→「`CHANGELOG」）。
- 断句修复后的实测：短标题 63→1；目录整行 8,318→18,886 字符；`index.json` 26,504→43,657 字节；标题总长 17,803 码点，188/239 条顶到 80 码点上限（是前缀不是整句）；`/memory find` 首行 20 码点。
- 只修标题可读性并不解决召回：12 条用户口吻查询里正确答案标题与问题有词面重合的只有 8/12（cap 80）或 7/12（cap 40），缺的是 `记忆撞上限怎么办`、`超限归档瘦身`、`索引文件要不要提交`、`注入是整篇还是按段`。
- 变异三连：删「ASCII 点需后跟空白」→ 得 `pinned at 0`；删行内代码跳读 → 首版等价（点号规则已挡住），补「代码段内分号」夹具后得 `` 配置 `maxMemoryChars: 54000 ``；把冒号加回边界 → 得 `安装面`；三次按预期打红后才从哈希校验的 `/tmp` 副本还原。
- 新用例 `a title never ends inside inline code and never at a colon, so a dotted path and a labelled clause stay whole` 在 `test/retrieval-index.test.mjs`（套件现 12 例）。
- 门禁全绿：`pnpm typecheck`、`pnpm build`、`pnpm test` 847 通过 0 失败、`pnpm docs:check` 136 项 0 失败、`pnpm boundary:check` 128 文件 0 失败。

## Open tasks

- 用户动作：重启本机 desktop/web 宿主以加载 `a5923ba`，然后验收 `/memory find` 命中行是完整标题、注入末尾目录行按新规则重建（目录整行约 18.9 K 字符、`index.json` 约 43.7 K 字节）；不重启则仍在跑旧 `lib/`。
- 待裁定：是否给 `session.md` 加写时保留窗口（`session-log.ts` 的渲染路径），否则它会再长回 GB 级；这是有用例与变异的代码改动，本轮只做了一次性清理、没留下期策略。
- 待裁定：是否把目录放进提示。cap 40 约 10.6 K 字符、cap 80 约 18.9 K；要替代内联 `Pitfalls`（约 −17 K）须先补中英词表、`/memory find` 截断 5→10–20，并按同一 12 条查询复测够 11/12。
- 待裁定：188/239 条标题顶到 80 码点上限，是否再加软边界（在 `，` 处收尾，或 30–80 之间取最后一个逗号）把它变成整句——会让标题更长、目录更大。
- 零风险未做项：只改 `retrievalLineSync` 文案补「模型可直接 read 该文件」，加 `RETRIEVAL_LINE_MAX_CHARS` 断言与中英用例。
- 406-12：宿主重启后才加载 `e96c7aa`（包已抬到 main），重启后在同机跑一次 `/memory update` 让插件 adopt 外部改写，再验 `/memory find handoff` 有命中行与提示末尾的目录行。
- 记忆余量仍薄：本 pass 做了合并与指针化，下次继续按「合并同义重述 + 指针化」腾地方，或由用户决定抬 `maxMemoryChars`。
- SH-10 接线前仍差：真实 `performHandoff`/`scheduleRetirement` 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 `ManualCompactionError` 码。
- 待裁定：`--verify-only` 回落到 19387 的假失败是否写进 `docs/`；`subagent-claude-code` 的 store 路径缺失要改 profile 依赖还是重建 store；406-12 的 `MEMORY-ARCHIVE.md` / `CONTEXT-LEDGER.md` 是否提交进那个项目的 git。
- 回滚件验收后可删：本机 `/tmp/mem-headroom-20261129`、`/tmp/pin-backup-20261129`，406-12 `/tmp/mcl-memory-before-20261129`；406-12 的 `.bak-20261124-*` 与 `/tmp/vendor-0.4.3-tgz` 待用户确认。

<!-- latest-session-title: 索引标题派生修复 + session-logs 瘦身 + 记忆短句实验 -->
