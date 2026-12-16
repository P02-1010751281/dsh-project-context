# Project Context

Last updated: 2026-12-16T02:21:18.901Z

## Summary

本会话从 session-17d27198 续接，在用户同意后把 Batch AD4（核心/档案的整理提示词规则、promote/demote 升降级操作与回执）落地：改 `src/project-memory/{prompt,consolidate,consolidate-types,oplog,ops-tool,record,reply,report,update}.ts` 并重建 `lib/`，新增 `test/memory-promotion.test.mjs`（10 条用例）与证据目录 `.agents/evidence/2026-12-16-ad4-promotion/`，提交 `21480fa3f0fad6e9fbed377ef9e5435f7aef226d`（feat(memory): add core/archive prompt rules, tier moves and receipts (Batch AD4)）并推送到 origin/main（首次 push 遇代理 fake-IP 断开，重试成功）。门禁全绿：typecheck/build rc=0、pnpm test 962/962 pass、boundary:check 134 源文件 0 失败、docs:check 137 项 0 失败、check:memory-labels 251/251、check:skill-style 51 技能 0 违规；`lib/client.js` 84766 B。变异轮 10 个全部 KILLED，源码从经 sha256 校验的 `/tmp/src-ad4` 还原。随后把本机 desktop 与 web 两个 profile 的 package.json pin 从 acb23f6 改为 21480fa，用 store 里的 pnpm 11.27.0 安装，两边 269 个 lib 文件逐文件 sha256 0 mismatch，三个位置 `lib/client.js` 同哈希 `9d8e2a3a…`（客户端本批未改）。宿主尚未重启（重启只属于用户），运行中的 desktop/web 仍是 AD3 构建。工作树仍有未提交的 `.agents/memory/{.gitignore,CONTEXT.md,MEMORY.md}`。

## Key points

- AD4 提交 `21480fa` 已推送，HEAD == origin/main；改动集中在 src/project-memory 九个文件加重建的 lib/。
- 规则：整理提示加 `CORE_ARCHIVE_RULE`，v1 存储下加 `<archive-index>` 摘要（上限 100 条 / 6000 字符，超额点名省略条数）。
- 工具形状：`record_memory` 操作版加 `promote`/`demote`，`add` 必填 `tier`（core/archive）；物化按核心+档案双视图。
- 写路径：promote/demote 落 journal 操作而非 retire；档案 `retire` 只作用于本 pass 见过的 id（`archiveBaseIds` 守卫）。
- 语义空门：AD4 起 `replyIsSemanticallyEmpty` 也要看 `archiveSections`，否则空核心上的纯档案 add 会被拒（变异 M10）。
- 回执：`/memory update` 中英两版都报提升/降级条数；正文点出降级条目仍可 `/memory find` 或 `/memory show <id>` 读。
- 变异 10 个全部 KILLED（先编译、标记进 lib/、打红具名用例），源码从 /tmp/src-ad4 校验后还原。
- 门禁：typecheck 0、build 0（lib/client.js 84766 B）、test 962/962、boundary 0、docs 0、labels 251/251、skill-style 51/0。
- profile pin：desktop、web 的 package.json 与 pnpm-lock.yaml 均指向 21480fa…；store pnpm 11.27.0 安装；各 269 个 lib 文件 0 mismatch；lib/client.js 三处同哈希 9d8e2a3a…。
- 两个宿主都需用户重启才会加载 AD4；本会话未重启。
- 残余一：tier C / 截断重试换成整篇文本回复的路径没有 archive 差异，首次回复的降级不会记录。
- 残余二：`basisKey` 只覆盖核心文档；并发档案写靠 `archiveBase` 守卫避免误删，但不是完整并发一致。
- 工作树未提交：`.agents/memory/{.gitignore,CONTEXT.md,MEMORY.md}`（自动整理 pass 产物，未纳入本批提交）。

## Open tasks

- 用户重启 desktop 与 web 宿主，加载 21480fa 的 AD4 构建。
- 提交工作树中未提交的 .agents/memory 改动：.gitignore（MEMORY.archive.md 一行）、CONTEXT.md、MEMORY.md。
- AD4 残余一：tier C / 截断重试的整篇文本回复路径没有 archive 差异。
- AD4 残余二：basisKey 只覆盖核心文档，并发一致不完整。
- SH-10 接线前仍差：真实 performHandoff/scheduleRetirement 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 ManualCompactionError 码。
- 召回缺口：bb6/c95 的正文措辞缺口；RETRIEVAL_FIND_LIMIT 5 是否放宽；是否给 MEMORY_KEEP_RULE 补独立用例。
- 待用户裁定：rejectCandidate 无拒绝账本是否补拒绝记录；是否跑 /autolearn bind 给未建基线的技能补基线；desktop profile 的 created-plugins 残留是否删除；subagent-codex 的 pin 失效如何处理。
- 技能语料剩余项：白话书面语只能靠审查；references/ 通道已建（75c78ee）但尚未把任何技能正文迁进去。
- Windows 分区（nvme0n1p3）上的 desktop profile 本会话未重查，需 udisksctl mount 才可读。

<!-- latest-session-title: Batch AD4 落地并推送，两侧 profile 追平 21480fa -->
