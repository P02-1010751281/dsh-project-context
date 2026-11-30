# Project Context

Last updated: 2026-11-30T02:06:44.166Z

## Summary

本会话从 session-fea6ab75 交接续接，目标仍是标签纪律的落地验收，本轮拿到了第一个真实读数。cap 与 pin 两条前置已全部落地：两个 profile 的 `cordis.patch.yml` 都改成 `maxMemoryChars: 60000`（留 `.bak`），两个 profile 的 pin 从 b35ee06 抬到 62c0f97，用各自 store 里的 pnpm（desktop 11.27.0、web 12.9.0）安装，257 个受跟踪文件逐个 sha256 与 `git show 62c0f97:<path>` 相等、0 不匹配，宿主进程 114431 启动于 09:38:56、晚于安装时间 09:36:50，所以新构建确实在跑。第一次 `/memory update` 回执是 `unchanged`，真因是 `consolidate.ts:555` 的 `semanticEmpty && existing.text.trim()` 把模型的对话式空回复当「非记忆文档」拒绝，库字节不变；该签名 errors.log 历史共 12 次（首次 2026-11-22），是闸不是缺陷。第二次 update 成功落盘（中途 01:50:23 一次 `PI_AI_ERROR: Upstream request failed`，01:55:35 重试成功）：记忆 48,082 → 49,325 字符、条目 232 → 239，提交 `4532072 docs(memory)`。标签合规只有 6/239，且六条全是本次会话从零写的新条目；逐条比对上版：86 条规范化正文完全相同被原样抄回、开头未动，153 条改写或新增里也只有 6 条带标签——模型只标新写条目不标保留条目，`MEMORY_KEEP_RULE` 与标签规则并置时前者赢，按每轮约 2.5% 不会自然铺满。缺失字面量只有 1 条（`maxMemoryChars: 54000`，正是被替换的旧 cap 值），CONTEXT 4 条同类 churn。上轮 09:14 那次 pass 丢掉的 39 个唯一反引号字面量仍未补回。

## Key points

- HEAD 与工作树：最后一次提交是 `4532072 docs(memory)`，工作树干净；`MEMORY.md` 现 49,325 字符、239 条目（读后现测）。
- cap 60,000 已在两个 profile 的 `cordis.patch.yml` 生效（宿主 114431 启动于 09:38:56，晚于安装 09:36:50）；段目标合计 53,928 < 内容量之上限，但目标仍高于 48,082 这一旧内容量。
- pin 抬到 62c0f97：两个 profile 各 257 文件 sha256 0 不匹配，`pnpm-lock.yaml` 只有该依赖的 specifier/version/resolution 三处变；备份 `package.json.bak-20261130-0931-pin62c0f97`、`pnpm-lock.yaml.bak-20261130-0931-pin62c0f97`。
- 首次 update 的 `unchanged` 对应 `report.ts:342`（`kind: success`），拒绝行 `2026-11-30T01:41:58.891Z`，判定在 `consolidate.ts:555`；errors.log 同签名 12 次，行号 1064/1093/1114/1184/1264/1313 只是其中六次。
- 第二次 update：`git diff --numstat` 显示 `MEMORY.md` 163/156、`CONTEXT.md` 27/27；回执报「缺失字面量 1 · 上下文缺失 4 · 来源绑定 84 条已绑定 · 过期 15」。
- 标签读数：`pnpm check:memory-labels` 报 `total 239, compliant 6`，六条（1e1、87b、eaf、a86、7bb、4e3）的 `retrievalTitle` 都读回标签本身；标签长度 11–20 字符，标签无 `·` 缺失、无重复。
- 标签未渗透的原因不是规则缺失：`MEMORY_LABEL_RULE` 在提示里（`prompt.ts:44`，用于 `:133`），但与 `MEMORY_KEEP_RULE` 的「保留仍成立条目、不改措辞」冲突时模型选择后者。
- 日志三分类用技能 `dsh-memory-pass-error-triage`：判「是否新签名」必须在 errors.log 里带行首时间戳 grep，绝不在会话回显里数。
- git+ssh 安装的稳定路径：`GIT_SSH_COMMAND` 带 `IdentitiesOnly=yes -i ~/.ssh/id_ed25519` 加 `ProxyCommand="ssh -W %h:%p 406-12"`，单次约 7.6 秒；直连 443 被挡、默认 gcr agent 钥匙被 GitHub 拒。
- 安装噪声（既有，非问题）：`Installing a dependency from a non-existent directory: …subagent-claude-code` 与 peer dependencies 警告。
- 会话上下文已到 401,061/1,048,576（38%），越过自动交接阈值 400,000；自动交接只在回合结束评估，下一轮可能交接。
- 标签渗透纪录：模型 86 条原样保留、153 条改写或新增，仅新写的 6 条带标签——「保留原样」与「重写开头」在提示里没有被区分优先级。

## Open tasks

- 用户裁定标签渗透路线：①强化 `MEMORY_LABEL_RULE` 为硬格式要求并补一条「保留的条目也要重标开头」的用例（稳定面，需先出 diff 审）；②接受自然渗透（每轮约 2.5%，按月计）；③一次性整篇改写（须先补回 39 个字面量）。目前等用户选。
- 补回上轮（09:14 pass）丢掉的 39 个唯一反引号字面量：逐条按 HEAD 判是否仍成立，仍成立的写回 `MEMORY.md`，全程字节相同往返 + 字面量守恒证明，不成就回滚。
- 若用户选①：写提示词补丁 diff（含「no-op 也必须经 `record_memory` 原样返回四段文档」与「保留条目也要重标开头」两条），并各加一条钉住行为的用例。
- 把本轮尚未提交的任何记忆/上下文改动随一笔 `docs(memory)` 提交，只 stage `.agents/memory/MEMORY.md` 与 `CONTEXT.md` 两个路径。
- 形态裁定待用户：是否接受全指针化（内联注入降到约 10K 字符、记忆变按需检索），前置是检索质量；不做则接受每轮注入涨约 5,000 字符。
- 召回缺口：bb6 与 c95 的查询词不在正文；`/memory find` 的 `RETRIEVAL_FIND_LIMIT` 5 是否放宽到 10–20 仍待裁定。
- 侧车标题设计搁置：只有首句标签被证明守不住预算或保真时才做，届时标题元数据放 journal、`index.json` 仍是可弃投影、正文不动、`tidFor`/`stampEntryIds` 不碰，并先给 `searchMemory` 加读取路径。
- 406-12：宿主重启后需在同机跑一次 `/memory update` 让插件 adopt 外部改写，再验 `/memory find handoff` 与提示末尾目录行。
- subagent-codex 的 pin 失效（`auto/claude-opus-5-5` 不在网关目录 `~/.codex/magpie-models.json`），是否改钉属用户决定，按 `- id: subagent-codex` 键定位。
- SH-10 接线前仍差：真实 performHandoff/scheduleRetirement 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 ManualCompactionError 码。
- 回滚/备份件确认无碍后清理：`/tmp/mem-headroom-20261129`、`/tmp/pin-backup-20261129`、406-12 `/tmp/mcl-memory-before-20261129`、`.bak-20261124-*`、`/tmp/vendor-0.4.3-tgz`，以及本轮四个 `*.bak-20261130-0931-pin62c0f97`。
- 待裁定：`--verify-only` 回落到 19387 的假失败是否写进 docs/；`subagent-claude-code` 的 store 路径缺失改 profile 还是重建 store；406-12 的 MEMORY-ARCHIVE.md / CONTEXT-LEDGER.md 是否进那个项目的 git。

<!-- latest-session-title: 标签规则首个真实读数 6/239，cap 60000 与 pin 62c0f97 均已生效 -->
