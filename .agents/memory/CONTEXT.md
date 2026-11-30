# Project Context

Last updated: 2026-11-30T03:03:44.025Z

## Summary

本会话从 session-91cbd5f2 续接，用户批准的两件事都已完成并推送：补回上一 pass 丢掉的 39 个反引号字面量，以及应用标签硬格式补丁。字面量补回经插件自己的写路径（`recordMemoryDocument` + `withMemoryLock`）落盘，逐条对 HEAD 判存亡：36 条原样补回、3 条按上游现状改写、2 条判定记错不补；`MEMORY.md` 49,534 → 51,524 字符，cap 60,000 余量 8,476，条目 240，写后往返字节相同（`sectionDropped 0` / `droppedItems 0` / `itemTruncated 0`，`bytesMatchRender true`），提交 `a4478b1 docs(memory): restore the literals the cap pass dropped`（前置 `5d33b2b` 把上轮标签渗透读数落进记忆）。提示词补丁在 `src/project-memory/prompt.ts` 改三处：`MEMORY_LABEL_RULE` 增「适用于回执里每一条含原样保留的条目」、`MEMORY_KEEP_RULE` 改成「保留的是事实、字面量与 id，不是当前开头」、新增 `NO_OP_RULE` 插进 `CONSOLIDATION_PROMPT_RULES`；`test/prompt-bounds.test.mjs` 加两条用例，`CHANGELOG.md` 加未发布块，`lib/` 同笔重建，提交 `2a231d7 feat(memory): …`。门禁全绿（typecheck rc=0、build rc=0、test 857 条全过、boundary 128 文件 0 失败、docs 136 项 0 失败）；变异 M1/M2 各只打红一条用例，M3（还原 `MEMORY_KEEP_RULE` 措辞）全绿——这句没有独立用例，已在 CHANGELOG 如实记录。`HEAD == origin/main == 2a231d7`。改动尚未生效：宿主进程 114431 于 09:38:56 启动，加载的是 profile pin 的 `62c0f97`，要让新提示到达宿主必须抬 pin → 重装 → 重启，抬 pin 属用户点头的动作，重启只属于用户。

## Key points

- `HEAD == origin/main == 2a231d7`，工作树干净；本会话三笔提交：`5d33b2b`（落上轮 pass 的标签渗透读数）、`a4478b1`（补回 39 个字面量）、`2a231d7`（标签硬格式 + no-op 规则）。
- `.agents/memory/MEMORY.md` 现 51,524 字符、240 条目；`pnpm check:memory-labels` 报 compliant 7/240（第 7 条是本会话 pass 新写的 `695`）；cap 60,000，余量 8,476。
- 39 个字面量的处置：36 条原样补回（`-W github.com:22` 转发配方、`Property 'size' does not exist`、`Maximum call stack size exceeded`、`Installing a dependency from a non-existent directory`、`59 / 7.46 / 74`、`e96c7aa`、`032d4a2` 等）；3 条按上游现状改写（`list-children.ts:122` 的 `activity` 三元式、`resolveCard` 的 `dsh-project-context: config key "…" belongs to …`）；2 条判定记错不补（`START LINE BLANK`、`Type contextBreakdown … not assignable`）。
- 写入未手改文件：用 `recordMemoryDocument` + `withMemoryLock`，写前对现存文档做字节相同往返控制，写后 readback `bytesMatchRender true`、`secondRenderClean true`、`duplicate bullets 0`；`git diff` 只有改动的 27 行。
- 还原脚本必须串联：第一版两个还原脚本并行跑，第二个覆盖了第一个，库里只落 3 条；改成第二个读第一个的输出后才对齐 39 条。
- 提示词改动面：`src/project-memory/prompt.ts` 三处 + `test/prompt-bounds.test.mjs` 两条用例 + `CHANGELOG.md` 未发布块；`lib/project-memory/prompt.{js,d.ts}` 同笔重建，`git diff --exit-code -- lib` 为空，`.agents/skills/` 51 项未动。
- 变异轮：M1 删 `NO_OP_RULE` 只打红 `the consolidation prompt does not let a no-op pass answer in prose`；M2 删标签规则里「保留的条目也要重标」只打红 `the entry label rule is in the prompt and states the shape the deriver relies on`；M3 还原 `MEMORY_KEEP_RULE` 措辞 6 条全绿——该句无独立用例，作为已知空缺记录。变异后从 sha256 校验过的 `/tmp` 副本还原并全量重跑确认 0 残留。
- 宿主进程 114431 启动于 09:38:56，加载 pin `62c0f97`；包 `files` 只含 `lib/`，所以新提示到达宿主只能靠抬 pin + 重装 + 重启，不能靠 `/memory update` 本身。
- 两个 profile 的 `cordis.patch.yml` cap 60,000 与 pin `62c0f97` 已在上一会话落地（257 文件逐文件 sha256 0 不匹配，备份 `*.bak-20261130-0931-pin62c0f97`）。
- git+ssh 安装路径：`GIT_SSH_COMMAND` 带 `IdentitiesOnly=yes -i ~/.ssh/id_ed25519` 与 `ProxyCommand="ssh -W %h:%p 406-12"`，单 profile 约 7.6 秒；安装噪声 `Installing a dependency from a non-existent directory: …subagent-claude-code` 与 peer 警告属既有状态。

## Open tasks

- 等用户点头后抬 pin：两个 profile 从 `62c0f97` 到 `2a231d7`，用各自 store 的 pnpm 重装（`GIT_SSH_COMMAND` 走 406-12 转发），逐文件 sha256 对 `git show 2a231d7:<path>`；重启只由用户做。
- 重启后由用户跑 `/memory update`；验收必须同时读三项：`pnpm check:memory-labels` 的 compliant 数、`git diff --numstat .agents/memory`、逐行反引号 token 守恒——`missing-literals` 只报告不拒绝，compliant 涨了不能单独当成功。
- 判 errors.log 有无新失败签名时按行首时间戳 grep，不在会话回显里数。
- 决定是否给 `MEMORY_KEEP_RULE` 的措辞补一条独立用例（M3 变异全绿的缺口）。
- 本 pass 对 `MEMORY.md`/`CONTEXT.md` 的改动尚未提交：随一笔 `docs(memory)` 只 stage `.agents/memory/MEMORY.md` 与 `CONTEXT.md`。
- 形态裁定待用户：是否接受全指针化（内联注入降到约 10K 字符、记忆变按需检索），前置是检索质量。
- 召回缺口：`bb6` 与 `c95` 的查询词不在正文；`/memory find` 的 `RETRIEVAL_FIND_LIMIT` 5 是否放宽到 10–20 仍待裁定。
- 侧车标题设计搁置：只有首句标签被证明守不住预算或保真时才做，届时标题元数据放 journal、`index.json` 仍是可弃投影、正文不动、`tidFor`/`stampEntryIds` 不碰，并先给 `searchMemory` 加读取路径。
- 406-12：宿主重启后需在同机跑一次 `/memory update` 让插件 adopt 外部改写，再验 `/memory find handoff` 与提示末尾目录行。
- subagent-codex 的 pin 失效（`auto/claude-opus-5-5` 不在网关目录 `~/.codex/magpie-models.json`），是否改钉属用户决定，按 `- id: subagent-codex` 键定位。
- SH-10 接线前仍差：真实 performHandoff/scheduleRetirement 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 ManualCompactionError 码。
- 回滚/备份件确认无碍后清理：`/tmp/mem-headroom-20261129`、`/tmp/pin-backup-20261129`、406-12 `/tmp/mcl-memory-before-20261129`、`.bak-20261124-*`、`/tmp/vendor-0.4.3-tgz`、四个 `*.bak-20261130-0931-pin62c0f97`、`/tmp/prompt-label-rule.patch`。
- 待裁定：`--verify-only` 回落到 19387 的假失败是否写进 docs/；`subagent-claude-code` 的 store 路径缺失改 profile 还是重建 store；406-12 的 MEMORY-ARCHIVE.md / CONTEXT-LEDGER.md 是否进那个项目的 git。

<!-- latest-session-title: 标签硬格式落地 2a231d7，字面量已补齐，等抬 pin -->
