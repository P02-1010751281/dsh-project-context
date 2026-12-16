# Project Context

Last updated: 2026-12-16T02:02:33.986Z

## Summary

本会话从 session-17d27198 续接，把 Batch AD 从已冻结的 AD0 裁定推进到 AD1、AD2、AD3：实现、测试、提交并推送到 origin/main（HEAD == origin/main == acb23f6，`feat(memory): split the core and archive views with the coreChars budget (Batch AD3)`）。两个本地 profile（~/.dsh/profiles/{desktop,web}/package.json）都钉 acb23f6b7968f3b25e7a1c6ff8b7f0eae5d41363。用户说「已重启」后，我核对了本机 desktop 宿主：进程 pid 151783，启动于 09:58:16，晚于最后碰 src/ 的 acb23f6（09:52:31）；用 Inspector（9230）读驻留模块并与 git show acb23f6:lib/... 逐字节比对，lib/project-memory/{archive-doc,start,record}.js 与 lib/shared/config.js 的 sha256 全部一致，probe 判词为 the running host executes the code on disk；errors.log 自 09:34 未变，无 crash-*-host.log。磁盘现状：.agents/memory/memory.jsonl 末条仍是旧式整篇 replace（没有 v1 batch/snapshot），memoryOpLog 默认关，所以磁盘上没有 MEMORY.archive.md 属预期。工作树未提交的改动：.agents/memory/.gitignore（新增 MEMORY.archive.md 一行）、CONTEXT.md、MEMORY.md。下一步是 AD4（整理提示词、升降级规则、回执文案），因改动提示词与工具定义按约定需用户先同意；本轮结束时已向用户确认。

## Key points

- AD1：src/project-memory/oplog.ts 拥有 v1 操作日志（batch 原子批次 add/replace/merge/retire/promote/demote 与 snapshot，纯 fold），journal.ts/record.ts/consolidate.ts/ops-tool.ts 接线，开关 memoryOpLog 默认关。
- AD2：src/project-memory/views.ts 读核心+档案两视图，/memory find 与 /memory show <id> 覆盖两视图，目录从两视图重建，档案缺失时退化，档案条目可经 /memory retire 退役。
- AD3（acb23f6）：新增共享键 coreChars（默认 16000、范围 4000–200000）；核心视图渲染到 MEMORY.md 并按其校验与注入；档案视图由 archive-doc.ts 写成 .agents/memory/MEMORY.archive.md（同四段语法、无渲染 cap、被 .gitignore 与 MEMORY_GITIGNORE_LINES 忽略），v1 写入后重建，空档案删除；legacy 整篇文档仍用 maxMemoryChars。
- 提示注入只含核心视图；档案文档存在、可解析且不比 memory.jsonl 旧时追加一行 Archive: 指针，点名模型读文件与用户 /memory show <id>；指针行缺失或过期时不阻塞提示组装。
- 用例 test/memory-core-archive.test.mjs（8 条）钉住核心/档案行为；CHANGELOG.md 未发布段有 Batch AD3 条目。
- 重启验证：本机 desktop 宿主 pid 151783 启动于 09:58:16，四个驻留模块 sha256 与 git show acb23f6:lib/... 一致，判词 the running host executes the code on disk；errors.log 自 09:34 起未变。
- 本机 desktop 与 web 两个 profile 的 package.json 都钉 acb23f6b7968f3b25e7a1c6ff8b7f0eae5d41363。
- 磁盘状态：memory.jsonl 仍是旧式 replace 记录，memoryOpLog 关闭，故磁盘无 MEMORY.archive.md 属预期。
- 未提交改动：.agents/memory/.gitignore（MEMORY.archive.md 一行）、CONTEXT.md、MEMORY.md。
- 本会话上下文约 227K / 1,048,576（22%），已越过 157,000 自动交接阈值；自动交接只在 turn/end 评估。

## Open tasks

- AD4（整理提示词：何时进核心、何时降级档案，promote/demote 规则与回执文案）——改动提示词与工具定义，按约定需用户先同意；已向用户发问，等回答。
- 提交工作树中未提交的 .agents/memory 改动：.gitignore（MEMORY.archive.md 一行）、CONTEXT.md、MEMORY.md。
- 本机 web 宿主的重启与加载未确认（只验证了 desktop 宿主）；406-12 desktop 本会话未核对。
- SH-10 接线前仍差：真实 performHandoff/scheduleRetirement 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 ManualCompactionError 码。
- 召回缺口：bb6/c95 的正文措辞缺口；RETRIEVAL_FIND_LIMIT 5 是否放宽；是否给 MEMORY_KEEP_RULE 补独立用例。
- 待用户裁定：rejectCandidate 无拒绝账本是否补拒绝记录；是否跑 /autolearn bind 给未建基线的技能补基线；desktop profile 的 created-plugins 残留是否删除；subagent-codex 的 pin 失效如何处理。
- 技能语料剩余项：白话书面语只能靠审查；references/ 通道已建（75c78ee）但尚未把任何技能正文迁进去。
- Windows 分区（nvme0n1p3）上的 desktop profile 本会话未重查，需 udisksctl mount 才可读。

<!-- latest-session-title: Batch AD1–AD3 落地推送，重启后验证宿主跑 AD3 -->
