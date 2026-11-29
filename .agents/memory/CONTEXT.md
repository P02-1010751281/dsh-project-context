# Project Context

Last updated: 2026-11-29T11:45:33.456Z

## Summary

本会话从 session-770eecd7 交接续接（上一段已做 session-logs 瘦身与记忆短句实验）。`HEAD = origin/main = 319e332`，工作树干净。三件事已推送：① `c6ab3f1` 把注入的目录行改成同时点名两类读者——用户的 `/memory find` 与模型自己读取 `index.json` / `MEMORY.md`，动机是记忆里 `cbd` 的反面教训；新增用例 `the catalog line names both readers, not only the user's command`，变异（删掉「模型可直接读取…」一句）编译进 `lib/` 后只打红该用例（15 例 / 14 过 / 1 红），从哈希校验的 `/tmp` 副本还原后 15/15；实测中文 90 / 英文 166 字符，均低于 `RETRIEVAL_LINE_MAX_CHARS` 200；设计稿 §5/§6/§9 与 CHANGELOG 未发布条目同笔。② `3bf3bb4` 落了上一轮整理 pass（`MEMORY.md` 53,666 字符、234 条、往返字节相同、`sectionDropped`/`droppedItems`/`itemTruncated` 全 0、无截断标记），并记下「一条规则一条具名用例」的约定。③ `319e332` 新建证据目录 `.agents/evidence/2026-11-29-catalog-prompt-refresh/`，在标题修好之后重测目录成本与召回，推翻了上一轮交接里的两条结论。用户本轮只问了两个名词（写时保留窗口、标题软边界）并要求「先实验，看结果」，实验已做完，现在等裁定。门禁：`pnpm typecheck` rc=0、`pnpm build` rc=0、`pnpm test` 850 通过 0 失败、`pnpm docs:check` 136 项 0 失败、`pnpm boundary:check` 128 文件 0 失败。运行中的宿主仍加载旧 `lib/`：本会话注入块里仍是旧文案「（234 条，`/memory find <关键词>` 可查）」，盘上 `index.json` 标题也仍是旧派生结果（62/234 短于 12 码点，`a43` = "`cordis"），要宿主重启后第一次重建才会换。

## Key points

- 提交：`c6ab3f1`（目录行两类读者 + 用例 + 变异 + 设计稿 + CHANGELOG）、`3bf3bb4`（19:27 整理 pass 记忆落地）、`319e332`（证据目录重测，四个控制全过）；均已推送，`HEAD = origin/main = 319e332`。
- 目录行实测：中文 90 字符、英文 166 字符（硬上限 `RETRIEVAL_LINE_MAX_CHARS` 200），超限仍退短格式。
- 成本表（本仓 234 条目录，一行 `id·标题`）：内联 `Pitfalls` 约 17.0K 字符/轮；整句标题 cap 80 = 18,611（比内联更贵 +1.6K）；cap 80 + 软边界 17,473（71/234 条改短）；cap 60 = 14,696；cap 60 + 软 13,712；cap 40 = 10,402；cap 40 + 软 9,933（省 7.1K）。
- 召回（现装排序）：前 5 命中 10/12（旧测 8/12）、前 10 命中 11/12；缺口两条——`记忆撞上限怎么办` 的答案 `e7f` 排第 12、`索引文件要不要提交` 在全篇已没有这条事实（内容缺口，不是排序问题）。
- 四个控制：C1 本地重放与现装前 5 逐位相同 12/12、C2 不存在的词零命中、C3 目录条目数 = 解析条目数 234、C4 逐字引用一条正文必须排第一。
- 「写时保留窗口」= 在 `session.md` 渲染路径上加一条规则只保留最近 N 个（如 30）会话的副本；现状永久保留、无任何清理：31 份 / 217.3 MB（均值 7.0 MB），230 个会话全渲染约 1.6 GB，`session.jsonl` 230 份 / 779.2 MB，`session-logs/` 共 999 MB。
- 「标题软边界」= 硬句末（`。；！？`、后跟空白的 `.`）不存在时，在 cap 内约 30 之后找最后一个 `，、,` 收尾，再没有才截满；实测让目录更小（cap 80 下 71/234 条改短、18,611→17,473），上一轮交接说「会让标题更长、目录更大」说反了。
- 盘上 `index.json` 仍是旧标题（`a43` = "`cordis"，62/234 短于 12 码点）：宿主未重启、用旧 `lib/` 重建过它；重启后第一次重建自纠。
- `errors.log` 19:27 的 `memory regression: 2 … entry(ies) are no longer present` 是按条目精确文本比出来的编辑（`6f6` 删一个已作废的从句、`63a` 追加「一条规则一条具名用例」），条目数仍 234，不是丢失。
- `3bf3bb4` 写的 `CONTEXT.md` 说「其余条目原样保留」与 diff 不符（`6f6` 也动了），未手改，下次 pass 重写。
- 记忆余量：54,000 上限下只剩约 300 字符；本 pass 靠替换 `cbd`（注入行两类读者）、更新 `443`、`c09`（去掉与 `916` 重复的 AGENTS.md 从句）、把 `372` 并入新证据条目、把 `f2f` 并入 `bb6`（Invariants 留一句指针）腾出约 400 字符。
- 记忆里新增的检索事实：`index.json` 只在插件下次重建时换新标题（落地写之后 / `/memory prune --apply` / `agent/created` ensure）。

## Open tasks

- 待用户裁定：`session.md` 写时保留窗口（建议先做，纯止损；要动 `session-log.ts` 渲染路径，带具名用例与变异）。不受影响的两个读者：`INDEX.md` 链接指向 `session.jsonl`、`/session-log find` 只读最近 20 个会话。
- 待用户裁定：目录是否接进提示。若做，用 cap 40 + 软边界（约 9.9K 字符）而不是 cap 80（18.6K，比内联更贵），并先定它替掉哪一段（`Pitfalls` 约 17.0K）。
- 待裁定：软边界单独做没有意义（只服务目录），要与目录接入同批做。
- 召回缺口：`记忆撞上限怎么办` 的答案 `e7f` 排第 12（`/memory find` 截断 `RETRIEVAL_FIND_LIMIT` 5 放到 10–20 即可覆盖）；`索引文件要不要提交` 全篇没有对应事实，要么写一条，要么放弃该查询。
- 用户动作：重启本机 desktop/web 宿主以加载 `319e332`（含 `c6ab3f1` 的目录行与 `a5923ba` 的标题修复），重启后验提示末尾目录行是新文案、`index.json` 标题是整句。
- 记忆余量仍薄（约 53.5K / 54K）：下轮继续按「合并同义重述 + 指针化」腾地方，或由用户决定抬 `maxMemoryChars`。
- 406-12：宿主重启后才加载 `e96c7aa`（包已抬到 main），重启后在同机跑一次 `/memory update` 让插件 adopt 外部改写，再验 `/memory find handoff` 有命中行与提示末尾的目录行。
- SH-10 接线前仍差：真实 `performHandoff`/`scheduleRetirement` 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 `ManualCompactionError` 码。
- 待裁定：`--verify-only` 回落到 19387 的假失败是否写进 `docs/`；`subagent-claude-code` 的 store 路径缺失要改 profile 依赖还是重建 store；406-12 的 `MEMORY-ARCHIVE.md` / `CONTEXT-LEDGER.md` 是否提交进那个项目的 git。
- 回滚件验收后可删：本机 `/tmp/mem-headroom-20261129`、`/tmp/pin-backup-20261129`，406-12 `/tmp/mcl-memory-before-20261129`；406-12 的 `.bak-20261124-*` 与 `/tmp/vendor-0.4.3-tgz` 待用户确认。

<!-- latest-session-title: 目录注入行点名两类读者 + 标题修好后重测目录成本与召回（等用户裁定保留窗口/目录是否进提示） -->
