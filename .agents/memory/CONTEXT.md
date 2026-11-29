# Project Context

Last updated: 2026-11-29T14:14:54.589Z

## Summary

本会话从 session-ff484c75 交接续接，两条线收口：旧渲染副本与检索标签。`HEAD = origin/main = f952e61`，工作树干净。① `46492e1` 修掉强模型评审抓到两处隐藏依赖——`session/disposed` 仍传 `markdown: true`（每个结束会话照旧写一份转写）、`ACTIVITY_FILES` 含 `session.md`（把渲染 mtime 当活动时间）；用例从只发 `agent/disposed` 扩成遍历三个写入事件并加活动时间用例，两个变异各打红对应项；`d8ce772` 把评审证据入库。② 按用户裁定「删」把 32 份 `session.md` 全删（232,568,036 字节，`session-logs/` 约 999 MB → 785 MB，现盘 0 份渲染），删前后各跑一次 `measureSessionStates`，输出逐字节相同（`live 17 / settled 212 / abandoned 3`），`/context find` 照常命中 `session.jsonl`。③ 标题线四条实验并已推送：`efe8f86`（模型盲写 234 条名词标签：前 5 14/21 → 17/21、前 10 15/21 → 19/21，跨模型复现）、`fc6497f`（label-first 与标题长度 cap 扫描：召回同作者标签，但前置进文档最坏 +2,978 字符、文档 56,888 > 54,000）、`9d749e4`（What–Do 形状：前 5 17/21、前 10 20/21，均长 15.2、最大 21，贵 823 字符且主题词被「怎么做」挤掉，`6fc` #4→#13）、`f952e61`（标签吸收进原首句的真净增：10 条净 −4 字符、外推 234 条约 −94、0 个反引号 token 与数字丢失、前 5 命中 14/21 不降）。这 10 条是手写（两条 codex 路由卡在 reconnect 循环没产出），属「做得到」的上界、不是真 pass 实测。门禁（本会话实测）：`pnpm test` 854 通过 0 失败、`pnpm docs:check` 136 项 0 失败、`pnpm boundary:check` 128 文件 0 失败。运行中的宿主仍加载旧 `lib/`，要重启才拿到按需渲染、dispose 修复与标题修复。当前等用户定：形状定 `主题·结论`（≤20）并加「首句就是标签」提示词纪律后整篇改，还是先记录待测维持现状。

## Key points

- 新提交（均已推送）：`46492e1`（dispose 不渲染 + 活动时间只取 `session.jsonl`/`meta.json`）、`d8ce772`（评审证据）、`efe8f86`（作者名词标签）、`fc6497f`（label-first 与 cap）、`9d749e4`（What–Do 形状）、`f952e61`（标签吸收进首句的净增）；`HEAD = origin/main = f952e61`。
- 删除结果：32 份 `session.md` / 232,568,036 字节，`session-logs/` 约 999 MB → 785 MB，盘上 0 份渲染；删前后 `measureSessionStates` 逐字节相同（`live 17 / settled 212 / abandoned 3`），`/context find` 仍命中 `session.jsonl:19`。
- 强模型（`auto/gpt-6.1-sol`，high 推理，read-only）自行验证 32 份渲染与「从 `session.jsonl` 重建」逐字节相同（43,610 个事件），裁定全删不留窗口、硬标题先不做。
- 它抓到的缺陷：自动归档只在三个写入点改了 `markdown: false`，`session/disposed` 仍传 `true`，使每个结束会话照旧写转写（父会话 5.76 MB）；`ACTIVITY_FILES` 又把 `session.md` mtime 当活动时间。两处已修并有变异覆盖。
- 现状派生标题：中位正好 80（等于 cap）、均值 74.5、232/234 不以句末标点结尾（截断片断）；正文首句 116–177 字符。作者名词标签中位 11、p90 19、最大 27。
- 作者名词标签召回：前 5 14/21 → 17/21，前 10 15/21 → 19/21；`gpt-6.1-sol` 与 `gpt-6.2-astra` 各写一套、标题不同但同分，收益来自新词表不是排序权重。
- 被证伪的便宜替代：标题权重 1/2/3/4 得 12/14/14/14（到 2 饱和）；从正文派生最稀有 token 当标题 12/21（CJK bigram 生伪词）；前缀标题 8/11 无提升。
- label-first（把标签当正文首句）：召回与作者标签相同（cap 16 下 17/21、19/21，`retrievalTitle` 每档 234/234 读回标签），但不吸收、直接在正文前插句要 +2,830（cap 16）到 +2,978（无 cap）字符，文档 56,888 > 54,000 cap——「零新增字符」的说法已被更正。
- What–Do 形状（`主题·结论`，盲写 234 条）：前 5 17/21、前 10 20/21，均长 15.2、最大 21；前 5 与名词标签同分，只多一条前 10 且贵 823 字符，并挤掉主题词（`6fc` #4→#13）。召回在 cap 12–24 之间平的：名词 16 够、What–Do 要 20，三段 What–Do–How 只买可读性。
- `f952e61` 的净增实验：10 条（39→700 字符分位挑）把 What–Do 标签吸收进原开头，总字符 3,681 → 3,677（净 −4，单条 −16…+14），首句=标签 10/10、`retrievalTitle` 读回标签 10/10、丢失反引号 token 与数字 0、21 条查询前 5 命中 14/21 → 14/21（无回归），外推 234 条约 −94 字符。
- 该实验只证明「做得到」：10 条是我手写的（两条 codex 路由都在 `Reconnecting...` 循环里无产出），pass 是否守得住「不涨、不丢」未测；机器校验只查反引号 token 与数字，散文层压缩需人读 diff。
- 成本：目录一行 `id·标题` cap 80 约 18,609 字符、cap 40 约 10,402；内联 `Pitfalls` 约 17.0K；作者标题目录仅 3,913 但前置进文档 +2,978。当前文档 53,910 字符、234 条、余量 90。
- 仍漏的 `bb6`（超限归档瘦身）与 `c95`（四十万交接怎么设）查询词 5/5、7/7 都不在正文，作者标签也没补上——是条目措辞缺口，标题机制救不了。
- `searchMemory` 只用 `catalogStateSync` 判状态，随后重新解析 `MEMORY.md` 并重新派生标题（`src/project-memory/retrieval.ts:139`）；只改 `index.json` 不改这条读取路径等于没改。
- 实验期间整理 pass 改写了一次 `MEMORY.md`（会话结束自动跑），探针已改为固定读 `entries.tsv` 快照；`control 1` 在快照与现盘一致时才跑，不一致时如实打印 `skipped`（一次 214 live vs 234 快照）。
- 强模型路由现状：`subagent-codex` 钉的 `auto/claude-opus-5-5` 已不在网关目录（`magpie knows no model` 404），`deepseek/deepseek-v4-pro` 402 余额、`auto/gpt-6-astra` 400 Copilot；可用只有 `wandapi/gpt-6.2-astra` 与 `auto/gpt-6.1-sol`。
- 门禁（本会话实测）：`pnpm test` 854 通过 0 失败、`pnpm docs:check` 136 项 0 失败、`pnpm boundary:check` 128 文件 0 失败。

## Open tasks

- 待裁定（首要）：是否采纳「首句就是标签」写法——形状建议 `主题·结论`、≤20 字符；这要给整理 pass 加提示词纪律（稳定面，需用户点头），然后真跑一次 pass，用同一套探针验三条：净增 ≤ 余量（现 90）、丢失字面量 0、前 5 命中不降。
- 待裁定：整篇改写必须落在 tier C 与整篇重写损失闸之后，并逐条人读散文层压缩的 diff（机器校验看不见措辞丢失）。
- 记忆余量仍薄（53,910 / 54,000，余 90）：下轮继续按「合并同义重述 + 指针化」腾地方，或由用户决定抬 `maxMemoryChars`。
- 用户动作：重启本机 desktop/web 宿主以加载 `46492e1` 的按需渲染与 dispose 修复；重启后验自动归档不再产生 `session.md`、注入行是新文案、`index.json` 标题是整句。
- 若走 sidecar：按「标题元数据放 journal、`index.json` 仍是可弃投影、正文不动、`tidFor`/`stampEntryIds` 都不碰」的形状出设计稿，并先给 `searchMemory` 加读标题元数据的路径。
- 召回缺口：`bb6`（超限归档瘦身）与 `c95`（四十万交接怎么设）是正文措辞缺口，需改条目措辞或在条目里补上查询词；`/memory find` 的 `RETRIEVAL_FIND_LIMIT` 5 是否放宽到 10–20 仍待定。
- `subagent-codex` 的 pin 已失效（`auto/claude-opus-5-5` 不在网关目录），要不要改钉到 `auto/gpt-6.1-sol` 或 `wandapi/gpt-6.2-astra` 属用户决定，改按 `- id: subagent-codex` 键定位。
- 406-12：宿主重启后才加载 `e96c7aa`（包已抬到 main），重启后在同机跑一次 `/memory update` 让插件 adopt 外部改写，再验 `/memory find handoff` 有命中行与提示末尾目录行。
- SH-10 接线前仍差：真实 `performHandoff`/`scheduleRetirement` 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 `ManualCompactionError` 码。
- 待裁定：`--verify-only` 回落到 19387 的假失败是否写进 `docs/`；`subagent-claude-code` 的 store 路径缺失要改 profile 依赖还是重建 store；406-12 的 `MEMORY-ARCHIVE.md` / `CONTEXT-LEDGER.md` 是否提交进那个项目的 git。
- 回滚件验收后可删：本机 `/tmp/mem-headroom-20261129`、`/tmp/pin-backup-20261129`；406-12 `/tmp/mcl-memory-before-20261129`、`.bak-20261124-*`、`/tmp/vendor-0.4.3-tgz` 待用户确认。

<!-- latest-session-title: 删掉旧 session.md 渲染、修 dispose 依赖，测完作者标题 / What–Do 标签与标签优先改写的真实净增 -->
