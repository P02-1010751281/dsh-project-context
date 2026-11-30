# Project Context

Last updated: 2026-11-30T09:59:36.161Z

## Summary

从 session-9ed2f243 续接的会话。前半已完成并推送：`cfd340a`（把 14:21 那轮读数并进 `9ec` 条目）与 `33ee475`（激活 autolearn 技能 `dsh-memory-prompt-rewrite-pass-acceptance`），`HEAD == origin/main == 33ee475`，工作树干净；两个 profile 的 pin 仍指向 `2a231d7` 且正确（这两笔只动 `.agents/`，包 `files` 不含它们）。随后用现测数据回答「20 字符标签会不会太长」：243 条标签最短 6、中位 12、最长 20，16 条顶到 20，0 重名，`/memory find` 最宽行 39 显示列，顶到 20 的都是标识符开头条目——结论保持 20，判形状而不是判长度。cap 结论：60,000 偏宽松，先指针化（注入 41,892 字符里 41,625 来自 Invariants + Pitfalls）再谈抬到 80K。用户接着要求：清理候选队列，并问 autolearn 的分层 + 路由 + 渐进式披露、以及语言约束（短句 + 白话 + 书面语 + 标准术语 + 简洁无歧义 + 结构化）。本轮已做：经插件 `rejectCandidate` 路径一次拒掉全部 34 个积压候选（备份 `/tmp/skill-candidates-20261130-1752/`，256K），剩 0；再实测技能语料并给出三段方案与建议顺序，等用户选「先出第 1 项提示词 diff（含探针骨架）」还是「先只写探针量基线」。本会话上下文已到 418,926 / 1,048,576（40%），越过自动交接阈值 400,000，下一轮可能交接。

## Key points

- 技能候选已清零：34 个全部经 `src/project-autolearn/candidate.ts` 的 `rejectCandidate` 拒掉（`rejected ok 34 | failed 0 | remaining 0`），备份在 `/tmp/skill-candidates-20261130-1752/`；未手改文件系统。
- 拒掉的理由是统一的：候选都是 `candidate=true` 单证据提案（正常技能要两条不同已验证 session id），队列两个月零批准说明确认环节没运转，其中 2 个是取代提案、正本就在本仓正常维护，其余描述经历的批次已被重建。
- 残余：`rejectCandidate` 只 `rm` 文件、没有拒绝账本，被拒主题下次仍可能被重新提议——已记进 Pitfalls（候选拒绝·无账本）。
- 技能语料现测：52 个技能、平均正文 5,543 字节、0 个带 `references/`；目录 description 合计 15,749 字符 ≈ 3,937 token，最长 490（`dsh-structural-batch-spec-round`）、最短 126（`dsh-session-store-maintenance`）。
- 为什么没有渐进式披露：`RECORD_SKILL_TOOL` 的 schema 只有 `body` 一个字段、`approveCandidate` 只写一个文件，要做子文件必须先改工具契约与候选格式。
- 语言约束现在不存在：`src/project-autolearn/prompt.ts` 的 `skillRules()` 九条里关于文风只有 `a concise description` 与 `self-contained procedural body`，没有短句/白话/术语/结构化要求。
- 给出的顺序：1) description 上限压到一句 ≤120 字符 + 文风规则 + 先写 `scripts/check-skill-style.mjs` 探针量基线；2) 按族给入口技能（`dsh-memory-*` 已有 12 个）；3) 渐进式披露（最贵，改 schema）。都动提示词稳定面，要先给 diff 让用户审。
- 50 个技能的 description 列表本身就是每轮路由成本，autolearn 每次 pass 还会把同一份清单再带一遍；压到 120 字符约省 2.3K token/轮（52 × 120 ≈ 6.2K 字符）。
- 标签长度结论保持：20 字符不动，收紧到 16 只省几百字符，且顶到 20 的多为标识符开头条目；判形状靠 `pnpm check:memory-labels`。
- cap 结论不变：60,000 偏宽松（Claude Code 25KB 读上限、Letta 每块 5,000 字符），先指针化再谈 80K；抬 cap 会先撞输出侧并放大每轮丢条暴露面。

## Open tasks

- 待用户选：先出第 1 项（description 上限 + 文风规则）的提示词 diff 加 `scripts/check-skill-style.mjs` 探针骨架，还是只先写探针量出 52 个技能的基线。
- 若采纳路由压缩：52 条 description 要按「何时用」重写到 ≤120 字符，并保留可证明不丢信息的比对记录。
- 若采纳分层：先定义「族」的既定依据（当前只有命名前缀可依），再为 `dsh-memory`、`dsh-profile`、`dsh-handoff` 等族各写一个只含子技能表的路由技能。
- 渐进式披露需改 `RECORD_SKILL_TOOL` schema（`body` + `references`）、`approveCandidate` 写路径与候选格式，并定义什么内容下沉；建议等 1–2 落地后再做。
- `rejectCandidate` 无拒绝账本的残余：是否补一条拒绝记录（避免同主题反复被提议）属用户裁定。
- cap 裁定待用户：本轮结论是先做指针化、不动 60,000；指针化后仍嫌紧再谈抬到 80K。
- 形态裁定待用户：是否接受全指针化（内联注入降到约 10K 字符、记忆变按需检索），前置是检索质量。
- 召回缺口：`bb6` 与 `c95` 的正文措辞缺口；`/memory find` 的 `RETRIEVAL_FIND_LIMIT` 5 是否放宽到 10–20 仍待裁定。
- 决定是否给 `MEMORY_KEEP_RULE` 的措辞补一条独立用例——新技能已如实记录该规则无用例覆盖（变异全绿）。
- 侧车标题设计搁置：只有首句标签被证明守不住预算或保真时才做，届时标题元数据放 journal、`index.json` 仍是可弃投影、正文不动、`tidFor`/`stampEntryIds` 不碰，并先给 `searchMemory` 加读取路径。
- 406-12：该机 `cordis.patch.yml` 仍是 `maxMemoryChars: 48000`，宿主重启后需在同机跑一次 `/memory update` 让插件 adopt 外部改写，再验 `/memory find handoff` 与提示末尾目录行。
- subagent-codex 的 pin 失效（`auto/claude-opus-5-5` 不在网关目录 `~/.codex/magpie-models.json`），是否改钉属用户决定，按 `- id: subagent-codex` 键定位。
- SH-10 接线前仍差：真实 performHandoff/scheduleRetirement 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 ManualCompactionError 码。
- 回滚/备份件确认无碍后清理：`/tmp/skill-candidates-20261130-1752`、`/tmp/mem-headroom-20261129`、`/tmp/pin-backup-20261129`、406-12 `/tmp/mcl-memory-before-20261129`、`.bak-20261124-*`、`/tmp/vendor-0.4.3-tgz`、四个 `*.bak-20261130-1100-pin2a231d7`、`/tmp/prompt-label-rule.patch`、`/tmp/restore-memory*.py`、`/tmp/write-memory.mjs`、`/tmp/mem-fixed.md`。
- 待裁定：`--verify-only` 回落到 19387 的假失败是否写进 docs/；`subagent-claude-code` 的 store 路径缺失改 profile 还是重建 store；406-12 的 MEMORY-ARCHIVE.md / CONTEXT-LEDGER.md 是否进那个项目的 git。
- 本会话上下文已过自动交接阈值且接近 40%，下一轮可能交接；交接前把 autolearn 三项方案的结论与用户的选择写进交接文本。

<!-- latest-session-title: 清理 34 个技能候选，测 autolearn 语料并给分层/路由/披露方案 -->
