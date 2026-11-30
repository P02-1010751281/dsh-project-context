# Project Context

Last updated: 2026-11-30T09:34:30.188Z

## Summary

本会话从 session-9ed2f243 续接，前半（用户已批准的两件事）已在前几轮完成并推送：补回上一 pass 丢掉的 39 个反引号字面量（`a4478b1`）、把标签写成硬格式并加 no-op 规则（`2a231d7`），再把两个 profile 的 pin 从 `62c0f97` 抬到 `2a231d7` 并用 store 里的 pnpm 11.27.0 重装（两侧 257 个受跟踪 `lib/` 文件逐文件 sha256 对 `git show 2a231d7` 全等、`lib/client.js` 一致）。宿主重启后（进程 141660，11:08:19）拿到行为验收：11:12:08 那次 `/memory update` 把 `pnpm check:memory-labels` 的合规数从旧代码的 11/243 直接拉到 230/243，证明新提示在跑。同一轮模型整条丢了 `dd3`（交接自动触发，带 `/handoff threshold 0.4` 与 `nothing-to-drop`）：`errors.log` 报缺失字面量 2、`memory regression` 179 条，其中 178 条是开头改写造成的假信号，条目 id 集合只少了 `dd3`——所以判「条还在不在」要看 id 集合。处置是按 HEAD 原文给 `dd3` 补回正文并加标签句、同一笔缩短 12 条超 20 字符的标签，经插件自己的 `recordMemoryDocument` + `withMemoryLock` 落盘（写前控制组 `parse → render` 字节相同 55,212，写后 `truncated false`/`damaged 0`/往返一致/243 条无重复 bullet），复测 243/243 合规、对 HEAD 0 丢失；CONTEXT.md 旧内容过期（仍写「宿主 114431、重启待用户做」），按当前事实重写并经同一渲染器落盘。提交 `1817aef` 并推送，`HEAD == origin/main == 1817aef`，只动 `.agents/memory/`，pin 指向 `2a231d7` 仍正确。随后 14:21:49 宿主又跑了一次整理（新代码）：`MEMORY.md` 55,399 → 55,862 字符、243 条、标签 243/243、对 HEAD 0 字面量丢失 / 4 个新增、id 集合不变，`CONTEXT.md` 17/17 行改写，并在磁盘上留下未跟踪的 autolearn 技能目录 `.agents/skills/dsh-memory-prompt-rewrite-pass-acceptance/`（约 6.3KB，待用户 `/autolearn approve`）——所以工作树现在是脏的，这批产物尚未提交。用户接着问「然后呢？这种限制 max 合适吗？其他项目有吗？」，我现测了预算与注入（cap 60,000、文档 55,862 字符、余量 4,138、段目标合计 59,922、注入 41,892 字符 ≈ 10,473 token，99% 来自 Invariants + Pitfalls 两个内联段），并读了两份上游官方文档：Claude Code 的 auto memory `MEMORY.md` 是「前 200 行或 25KB 先到先得」的硬读上限、`CLAUDE.md` 只是 target under 200 lines，Letta（MemGPT）memory blocks 每块带字符 `limit`（示例 `chars_limit=5000`）并报 `chars_current`；结论是 60,000 偏宽松、该先做指针化再谈抬到 80K，且抬 cap 还会先撞输出侧（整篇经 `record_memory` 重新吐出）。用户尚未答复是否提交这批产物与是否批准新技能。

## Key points

- `HEAD == origin/main == 1817aef` 是最后一次核对；此后 14:21:49 的 pass 改写了 `.agents/memory/{MEMORY.md,CONTEXT.md}` 但未提交，工作树脏，另有未跟踪目录 `.agents/skills/dsh-memory-prompt-rewrite-pass-acceptance/`（autolearn 生成，`derived_from: autolearn`，需 `/autolearn approve` 才是用户动作）。
- 两个 profile 钉 `2a231d74f8ac6c8a5dc79bb96391e874757e51bb`；宿主进程 141660 于 11:08:19 启动、晚于 11:06 完成的安装；`1817aef` 只动 `.agents/memory/`，所以 pin 仍不必抬。
- 标签硬格式的生效判据是行为不是时间：11:12:08 一轮把合规数从 11/243 拉到 230/243，14:21:49 第二轮是 243/243、violations 0，说明硬格式稳定收敛而不是渗透。
- 同一轮真丢了整条 `dd3`：`memory regression` 179 条里 178 条是开头改写假信号，缺失字面量只报 2 个；条目 id 集合才是「条还在不在」的硬凭据（本轮 idsGone 只有 `dd3`）。
- 修复全程走插件写路径：写前用 `parse → render` 对现存文档做字节相同控制组（MEMORY 55,212、CONTEXT 4,184），写后读回 `truncated false`/`damaged 0`/`poisoned false`/往返一致；补回后复测 243/243 合规、对 HEAD 0 丢失、1021 → 1024 字面量（3 条来自新条目 `a69`）。
- CONTEXT.md 的 43 条字面量 churn 是整篇重写的必然结果，但旧 CONTEXT 事实过期（写「宿主仍 114431、重启待用户做」而重启早已发生），所以按当前事实重写、不恢复旧字面量。
- 预算现测：cap 60,000，文档 55,862 字符（余量 4,138），段目标合计 59,922（Project 10,187 / Invariants 26,965 / Pitfalls 17,377 / Index 5,393），实际段落 55,795（8,671 / 22,625 / 19,000 / 5,499）——Pitfalls 已在借额度。
- 注入现测：41,892 字符 ≈ 10,473 token（字符除 4 口径）；Project 与 Index 已是指针面、几乎不计入，Invariants + Pitfalls 占 99%，所以抬 cap 买到的是存储、代价是每轮 token。
- 上游对照（官方文档现读）：Claude Code 的 `MEMORY.md` 硬读上限为前 200 行或 25KB 先到先得、接近上限会提醒缩写，`CLAUDE.md` 是 target under 200 lines per file；Letta memory blocks 每块带字符 `limit`（示例 5,000）并报 `chars_current`——两者都在读取侧强制且比本包小一个量级。
- cap 判断的第三个约束：整理 pass 要把整篇经 `record_memory` 参数重新吐出，所以文档大小同时受输出侧约束（`maxTokens` 从 8192 起、`maxOutputTokens` 49152 是顶），抬 cap 会先撞输出线，整篇重写也让每轮都带丢条暴露面。
- `e46` 在现盘记忆里已含「id 集合才是硬凭据」这条，前一轮记的「待沉淀」其实已完成；本轮把 `8f5` 的验收读数并入该条（`supersedes:e46`），并合并 `132`+`991` 两条渲染标题匹配陷阱。
- 探针坑（`a69`）：profile 的 `node_modules` 只有 peer 依赖，导入已装 `lib/host/dsh/types.js` 会 `ERR_MODULE_NOT_FOUND`；核对已装内容读文件字节，或只导入无宿主 import 的模块如 `lib/project-memory/prompt.js`。
- 指向上游的那次网页取证里 `r.jina.ai` 与 `docs.letta.com` 都被 SSRF 过滤器按私有地址挡住，最终是靠直接 `web_fetch` 官方页面取到原文（`99371d` 不是本题，属旁支）。

## Open tasks

- 提交 14:21:49 那批 pass 产物（`MEMORY.md` 55,862 字符 / `CONTEXT.md` 重写），并决定未跟踪的 `.agents/skills/dsh-memory-prompt-rewrite-pass-acceptance/` 是否 stage——`/autolearn approve` 是用户动作。
- cap 裁定待用户：本轮结论是先做指针化、不动 60,000；若指针化后仍嫌紧再谈抬到 80K（抬价会同时抬高每轮注入与输出侧压力）。
- 形态裁定待用户：是否接受全指针化（内联注入降到约 10K 字符、记忆变按需检索），前置是检索质量。
- 决定是否给 `MEMORY_KEEP_RULE` 的措辞补一条独立用例（M3 变异全绿的空缺，已在 CHANGELOG 记录）。
- 召回缺口：`bb6` 与 `c95` 的正文措辞缺口；`/memory find` 的 `RETRIEVAL_FIND_LIMIT` 5 是否放宽到 10–20 仍待裁定。
- 侧车标题设计搁置：只有首句标签被证明守不住预算或保真时才做，届时标题元数据放 journal、`index.json` 仍是可弃投影、正文不动、`tidFor`/`stampEntryIds` 不碰，并先给 `searchMemory` 加读取路径。
- 406-12：宿主重启后需在同机跑一次 `/memory update` 让插件 adopt 外部改写，再验 `/memory find handoff` 与提示末尾目录行。
- subagent-codex 的 pin 失效（`auto/claude-opus-5-5` 不在网关目录 `~/.codex/magpie-models.json`），是否改钉属用户决定，按 `- id: subagent-codex` 键定位。
- SH-10 接线前仍差：真实 performHandoff/scheduleRetirement 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 ManualCompactionError 码。
- 回滚/备份件确认无碍后清理：`/tmp/mem-headroom-20261129`、`/tmp/pin-backup-20261129`、406-12 `/tmp/mcl-memory-before-20261129`、`.bak-20261124-*`、`/tmp/vendor-0.4.3-tgz`、四个 `*.bak-20261130-1100-pin2a231d7`、`/tmp/prompt-label-rule.patch`、`/tmp/restore-memory*.py`、`/tmp/write-memory.mjs`、`/tmp/mem-fixed.md`。
- 待裁定：`--verify-only` 回落到 19387 的假失败是否写进 docs/；`subagent-claude-code` 的 store 路径缺失改 profile 还是重建 store；406-12 的 MEMORY-ARCHIVE.md / CONTEXT-LEDGER.md 是否进那个项目的 git。
- 下一轮 pass 会用模型自己的 Summary 覆盖本段 CONTEXT，届时核一遍是否仍准确（尤其宿主进程号、未提交产物与 cap 结论）。

<!-- latest-session-title: 标签硬格式两轮收敛到 243/243、补回 dd3；回答 cap 是否合适：先指针化再谈抬价 -->
