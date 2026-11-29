# Project Context

Last updated: 2026-11-29T11:27:58.005Z

## Summary

本会话从 session-770eecd7 交接续接，做完了三件事，全部已推送，`HEAD = origin/main = ab74d02`，工作树只剩本 pass 改的 `.agents/memory/{MEMORY,CONTEXT}.md`。① 交接带入的上一段已把 session-logs 瘦身：删 11 个崩溃残留 `.tmp`（26.8 MB）与 187 份旧 `session.md`（968 MB），目录 1,984 MB→990 MB，清单在 `.agents/evidence/2026-11-29-session-logs-slim/manifest.tsv`；`/session-log find` 三条查询剪枝前后逐项相同（docs 253 / sessions 230 / hits 8），因为它只读最新 20 个会话；并更正了自己「剪枝破坏 INDEX 链接」的错说法——230 条链接都指向 `session.jsonl`，1 条悬空在剪枝前就存在。② 记忆「短句+索引」实验结论推翻提议：每条截到首句虽省 16,004 字符注入却丢 412 个反引号字面量（34%），25 条 ≥375 字符长条目里 11 条（5,277 字符）的字面量在全部 `.agents/skills/` 与 `docs/` 里都不出现；只指针化两条（`5d1` Project 553→359 注入 0、`6d1` Invariants 395→304 换 −91）。③ `retrievalTitle` 断句修复（`a5923ba`）：不在行内代码内断、ASCII 句点只在后跟空白时结句、冒号不结句（CJK `。；！？` 仍断句）；短于 12 码点的标题 63→1，目录整行 8,318→18,886 字符、`index.json` 26,504→43,657 字节，188/239 条仍顶 80 码点上限。随后用户指出 109 字符的用例名过长，遂拆成三条具名用例（`11b1def`）：`a dot inside a token never ends a title`、`a code span is one token, never a clause end`、`a colon introduces a clause instead of ending one`，三个变异各只打红自己那条，`CHANGELOG` 未发布条目与设计稿 §9 同笔改。最后 `ab74d02` 把记忆里指向旧长用例名的那行改成「三条用例（点号 / 代码段 / 冒号各一条）」，记忆 53,729→53,636 字符、往返字节相同、234/234 条、`cappedDropped 0`。门禁：`pnpm typecheck`、`pnpm build`、`pnpm test` 849 通过 0 失败（retrieval 套件 14 例）、`pnpm docs:check` 136 项 0 失败、`pnpm boundary:check` 128 文件 0 失败（后两项在 `a5923ba` 上跑过；拆分只动 `test/`、docs、`CHANGELOG`）。运行中的宿主仍加载旧 `lib/`；本会话上下文已越过自动交接阈值（约 417.5K / 1,048,576，40%），交接在本回合结束时评估。

## Key points

- 提交：`a5923ba`（`retrievalTitle` 断句修复 + `lib/` + 套件 + 设计稿 §9 + `CHANGELOG` 未发布条目）、`11b1def`（一条 109 字符用例拆成三条具名用例 + `CHANGELOG` + 设计稿 §9）、`ab74d02`（记忆里指向旧长用例名的那行改成「三条用例」）；均已推送，`HEAD = origin/main = ab74d02`。
- 上一段（交接带入）的提交：`09cb0fd`、`cce8e0e`、`8591284`（session-logs 瘦身、修正 INDEX 链接说法）。
- `retrievalTitle` 三条规则各由一条具名用例钉住：`a dot inside a token never ends a title`（删「ASCII 点需后跟空白」→ 得 `pinned at 0`）、`a code span is one token, never a clause end`（删行内代码跳读 → 得 `` 配置 `maxMemoryChars: 54000 ``）、`a colon introduces a clause instead of ending one`（冒号加回边界 → 得 `安装面`）；三个变异各只打红自己那条。
- 「删行内代码跳读」这一变异首版是等价变异（点号规则已挡住），补「代码段内分号」夹具（`maxMemoryChars: 54000; maxOutputTokens: 49152`）后才真正变红——等价变异不算证据。
- 检索目录套件 `test/retrieval-index.test.mjs` 现 14 例，全仓 849 例通过 0 失败；`index.json` 每条只有 `{id, section, title, chars}`，`title` 由 `retrievalTitle` 截 80 码点，是无时间戳派生物。
- session-logs：目录 1,984 MB→990 MB；`session.md` 217 份 / 1,179 MB → 30 份 / ~210 MB；`session.jsonl` 229 份未动；会话目录仍 230 个；删除清单在 `.agents/evidence/2026-11-29-session-logs-slim/manifest.tsv`。
- `/session-log find` 只读最新 20 个会话（`DEFAULT_RECENT_SESSIONS = 20`，`search-source.ts:69`）；`INDEX.md` 每条链接指向 `session.jsonl`，所以删旧 `session.md` 不影响索引与检索，代价只是旧会话没有可读渲染。
- 记忆截断实验丢的 412 个反引号字面量是判据类（`~/.dsh/profiles`、`git ls-remote`、`file:`、`@deepseek-ai/*`、`DSH-AV/.dsh-sec`）；只有 `Invariants`/`Pitfalls` 的条目能换注入，`Project`/`Index` 是指针段零注入。
- 召回测量：12 条用户口吻查询里正确答案标题与问题词面重合 8/12（cap 80）、7/12（cap 40），缺的是「记忆撞上限怎么办」「超限归档瘦身」「索引文件要不要提交」「注入是整篇还是按段」。
- 本会话一次 `git push` 报「请确认您有正确的访问权限并且仓库存在」而已提交未推，`git ls-remote origin` 证明远端可达后重试成功——判据是 `HEAD` 对 `origin/main`，不是报错文本。
- 本 pass 的记忆改动：只给 `63a`（变异必须先编译且真的改变行为）追加「一条规则一条具名用例」这条约定，其余条目原样保留，整篇仍在 54,000 字符上限内。

## Open tasks

- 用户动作：重启本机 desktop/web 宿主以加载 `ab74d02`（含 `a5923ba` 的 `retrievalTitle` 与三条用例），然后验收 `/memory find` 命中行是完整标题、下次目录重建按新规则（目录整行约 18.9K 字符、`index.json` 约 43.7K 字节）；不重启则仍在跑旧 `lib/`。
- 待裁定：是否给 `session.md` 加写时保留窗口（`session-log.ts` 的渲染路径），否则它会再长回 GB 级；这是有用例与变异的代码改动，本轮只做了一次性清理。
- 待裁定：是否把目录放进提示。cap 40 约 10.6K 字符、cap 80 约 18.9K；要替代内联 `Pitfalls`（约 −17K）须先补中英词表、把 `/memory find` 截断从 5 放到 10–20，并按同一 12 条查询复测够 11/12。
- 待裁定：188/239 条标题顶到 80 码点上限（是前缀不是整句），是否再加软边界（在 `，` 处收尾，或 30–80 之间取最后一个逗号）——会让标题更长、目录更大。
- 零风险未做项：只改 `retrievalLineSync` 文案补「模型可直接 read 该文件」，加 `RETRIEVAL_LINE_MAX_CHARS` 断言与中英用例。
- 记忆余量仍薄（约 53.6K / 54K）：下轮继续按「合并同义重述 + 指针化」腾地方，或由用户决定抬 `maxMemoryChars`。
- 406-12：宿主重启后才加载 `e96c7aa`（包已抬到 main），重启后在同机跑一次 `/memory update` 让插件 adopt 外部改写，再验 `/memory find handoff` 有命中行与提示末尾的目录行。
- SH-10 接线前仍差：真实 `performHandoff`/`scheduleRetirement` 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 `ManualCompactionError` 码。
- 待裁定：`--verify-only` 回落到 19387 的假失败是否写进 `docs/`；`subagent-claude-code` 的 store 路径缺失要改 profile 依赖还是重建 store；406-12 的 `MEMORY-ARCHIVE.md` / `CONTEXT-LEDGER.md` 是否提交进那个项目的 git。
- 回滚件验收后可删：本机 `/tmp/mem-headroom-20261129`、`/tmp/pin-backup-20261129`，406-12 `/tmp/mcl-memory-before-20261129`；406-12 的 `.bak-20261124-*` 与 `/tmp/vendor-0.4.3-tgz` 待用户确认。

<!-- latest-session-title: 索引标题三条用例拆分收尾 + 记忆短句实验与 session-logs 瘦身（交接带入） -->
