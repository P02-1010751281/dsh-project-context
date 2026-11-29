# Project Context

Last updated: 2026-11-29T15:31:19.666Z

## Summary

本会话从 session-ff484c75 交接续接，把这批标题线从「实验」推到「落地」。`HEAD = origin/main = 17e3646`，工作树干净。① 上一段的收尾：`46492e1` 修掉强模型评审抓到的两处隐藏依赖（`session/disposed` 仍传 `markdown: true`、`ACTIVITY_FILES` 含 `session.md`），用例扩成遍历三个写入事件；32 份 `session.md` 按用户裁定全删（232,568,036 字节，`session-logs/` 约 999 MB → 785 MB，现盘 0 份渲染），删前后 `measureSessionStates` 逐字节相同（`live 17 / settled 212 / abandoned 3`）。② 标题四项实验（`efe8f86` / `fc6497f` / `9d749e4` / `f952e61`）证明作者标签抬召回，且把标签吸收进原开头是净 −4 字符。③ `auto/gpt-6.1-sol` 评审（143,777 tokens，read-only）有条件同意「首句作者化」、拒绝标题字段，并抓到两处探针缺陷。④ 本会话落的实现：`MEMORY_LABEL_RULE` 进整理 pass 提示词（形状 `主题·结论`、≤20 字符、句内无句点、以 `。` 收尾，且明文「用标签替换开头而不是前置」并与之和解「不是为腾地方缩短仍成立措辞的许可」），两条用例 + 只读验收探针 `scripts/check-memory-labels.mjs`（`--self-test` 两向自证）+ `pnpm check:memory-labels`，提交 `3cb2c75`；评审记录与探针修复 `3731e19`；本轮整理 pass 落地 `17e3646`。门禁（实读）：`pnpm test` 856 通过 0 失败、`docs:check` 136 项 0 失败、`boundary:check` 128 文件 0 失败；三个变异各打红对应用例后源码 sha256 与备份相同。验收探针对存量文档 rc=1、`0/231`——231 条都写在规则之前，属预期测量值。推送时 443 出口被挡（`Connection closed by 198.18.0.179 port 443`），改走 406-12 的 ssh 22 口 ProxyCommand 转发后 `f952e61..17e3646 main -> main`。宿主仍加载旧 `lib/`；本会话上下文已越过自动交接阈值（405,008 / 1,048,576，39%），下一条消息之后可能交接。

## Key points

- 提交（均已推送，`HEAD = origin/main = 17e3646`）：`3cb2c75` feat(memory) 标签纪律 + 验收探针；`3731e19` docs(evidence) 强模型评审记录与两处探针缺陷修复；`17e3646` docs(memory) 本轮整理 pass；更早的 `efe8f86` / `fc6497f` / `9d749e4` / `f952e61`（标题实验）与 `46492e1` / `d8ce772`（按需渲染 + 证据）。
- `MEMORY_LABEL_RULE` 在 `src/project-memory/prompt.ts`：只加提示词规则，不动 schema、渲染器与 `tidFor`；规则正文点明「用标签替换开头而不是前置」。
- 评审裁定：杠杆选对——`searchMemory` 会重新解析正文派生标题（`retrieval.ts:297`），只改目录或侧车标题不影响排序；标题字段会让同一批词有第二份真相并改 journal schema，暂不做；`missing-literals` 只观测不拒绝、`lost-entry-repair` 只覆盖 Invariants/Pitfalls，所以损失闸不能当验收，改由只读探针 `check-memory-labels` 判形状。
- 探针缺陷（已修）：`probe-label-first.mjs` 读现盘条目却按 id 拼快照标签，以 `text is not iterable` 崩；`probe.mjs` 的 control 1 在快照与现盘不一致时静默跳过（一次 214 live vs 234 快照），现在如实打印 `skipped`。
- `removedSectionEntries` 按规范化文本比，合法的开头改写会被计成「删除的条目」——真跑 pass 后该计数是噪声，不是丢失。
- 验收探针 `--self-test` 的夹具修过一轮：先前把合规样例判成违规，改后 5 条样例 3 合规、两个负控制（畸形文档 / 空文档）按预期不解析，另加了 cap 用例。
- 存量文档读数：231 条、合规 0、rc=1（条目都写在规则之前）。
- 门禁实读：`pnpm test` 856 / 0、`docs:check` 136 / 0、`boundary:check` 128 / 0；`pnpm test` 现在先跑 host 与 client 两半 `tsc`。
- 变异：删掉 `MEMORY_LABEL_RULE` → prompt 用例红；规则里 `20`→`40` → 同一用例红；探针 `LABEL_MAX_CHARS` 20→40 → `--self-test` 红；三次后源码 sha256 与备份相同。
- 推送路径：ssh 443 被 `Connection closed by 198.18.0.179 port 443` 挡，用 `GIT_SSH_COMMAND` 的 ProxyCommand 经 406-12 转发后成功。
- 上一段删除动作的读数：32 份渲染 / 232,568,036 字节，`session-logs/` 约 999 MB → 785 MB，删前后 `measureSessionStates` 逐字节相同、`/context find` 仍命中 `session.jsonl`。
- 强模型评审的裁定：有条件同意首句作者化（优于标题字段），要求真跑一次 pass 做验收后再说「有效」。
- 记忆余量仍薄：`MEMORY.md` 现 231 条，余量按 `wc -m` 与 `maxMemoryChars` 现读比，不要引用旧数字。

## Open tasks

- 用户动作（首要）：真跑一次 `/memory update`，随后验三条——`pnpm check:memory-labels` 的 `compliant/total`、`git diff --numstat .agents/memory` 的净增是否 ≤ 余量（余量现读 `wc -m` 与 `maxMemoryChars` 比）、以及人读一遍 diff（机器只查反引号 token 与数字；`removedSectionEntries` 计数当噪声读）。
- 用户动作：重启本机 desktop/web 宿主以加载 `46492e1`（按需渲染 + dispose 修复）与之后的构建；重启后验自动归档不再写 `session.md`、注入行是新文案、`index.json` 标题是整句。
- 若真跑 pass 后标签合规率仍低或净增超预算：再定是否调 `MEMORY_LABEL_RULE` 的措辞或跑第二批（提示词属稳定面，需用户点头）。
- 召回缺口：`bb6`（超限归档瘦身）与 `c95`（四十万交接怎么设）的查询词不在正文，需改条目措辞或在条目里补查询词；`/memory find` 的 `RETRIEVAL_FIND_LIMIT` 5 是否放宽到 10–20 仍未定。
- 侧车标题设计搁置：只有首句作者化被证明守不住预算或保真时才做，届时按「标题元数据放 journal、`index.json` 仍是可弃投影、正文不动、`tidFor`/`stampEntryIds` 都不碰」出设计稿，并先给 `searchMemory` 加读取路径。
- `subagent-codex` 的 pin 已失效（`auto/claude-opus-5-5` 不在网关目录），要不要改钉 `auto/gpt-6.1-sol` 或 `wandapi/gpt-6.2-astra`（按 `- id: subagent-codex` 键定位）属用户决定。
- 406-12：宿主重启后才加载已抬到 main 的包，重启后在同机跑一次 `/memory update` 让插件 adopt 外部改写，再验 `/memory find handoff` 有命中行与提示末尾目录行。
- SH-10 接线前仍差：真实 `performHandoff`/`scheduleRetirement` 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 `ManualCompactionError` 码。
- 待裁定：`--verify-only` 回落到 19387 的假失败是否写进 `docs/`；`subagent-claude-code` 的 store 路径缺失要改 profile 依赖还是重建 store；406-12 的 `MEMORY-ARCHIVE.md` / `CONTEXT-LEDGER.md` 是否提交进那个项目的 git。
- 回滚件验收后可删：本机 `/tmp/mem-headroom-20261129`、`/tmp/pin-backup-20261129`；406-12 `/tmp/mcl-memory-before-20261129`、`.bak-20261124-*`、`/tmp/vendor-0.4.3-tgz` 待用户确认。

<!-- latest-session-title: 落地「主题·结论」标签纪律与只读验收探针，推送到 17e3646 -->
