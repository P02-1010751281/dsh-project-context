# Project Context

Last updated: 2026-12-22T03:52:22.393Z

## Summary

本轮完成并推送三个提交，HEAD == origin/main == b867136，工作树干净。0d2e999 记录 10:26 结束的整理 pass（journal 6 条，末条 batch v1 两条 replace：bac、e79；MEMORY.md 44,918→45,093 字符，169 条不变，无 demote）；57d72c2 把 docs/architecture.md 第 10 节第 3 步改回 fitConsolidationInput；b867136（Batch AD6）让 MEMORY_INJECTION 的指针块标题与 read-first 句同时点名核心 MEMORY.md 与档案 MEMORY.archive.md（中英同步），加两条用例、CHANGELOG 未发布登记并重建 lib/。门禁全绿：typecheck 0、build 0（lib/client.js 84766 B）、test 971/971、boundary 134 源文件 0 失败、docs 139 项 0 失败、labels 169/169、skill-style 0；两个变异各自打红对应新用例并经 /tmp/ptrfix-backup 的 sha256 还原；git diff --exit-code -- lib 为 0。只读收口评审 astra-review3 通过，残余是两条用例只钉文案契约、不直接验证降级条目已进档案。宿主在 2026-12-22 11:30:39 重启过（harness 重启中断了本轮工作），但两侧 profile pin 仍 abc0518、安装的 lib 无 fitConsolidationInput（grep=0），AD5 与 AD6 都未加载。MEMORY.md 45,093 字符相对 coreChars 48000 余 2,907，仍高于 48000×85%=40,800 触发线。

## Key points

- HEAD == origin/main == b867136；本轮三个提交 0d2e999 / 57d72c2 / b867136，工作树干净。
- AD6（b867136）：src/project-memory/injection.ts 的 MEMORY_INJECTION 指针块标题与 read-first 句中英都点名核心 MEMORY.md 与档案 MEMORY.archive.md；用例 the memory pointer block names the archive view for demoted entries 与 the memory read-first sentence covers both the core and the archive；lib/ 已重建（lib/client.js 84766 B）。
- 门禁现跑：typecheck 0、build 0、test 971/971、boundary 134 源文件 0 失败、docs 139 项 0 失败、labels 169/169、skill-style 0；两变异已证明打红对应新用例。
- 57d72c2 docs(rules)：docs/architecture.md 第 10 节第 3 步改为 fitConsolidationInput（文本回复仍 fitMemoryInput，ops 回复只算上下文 + OPS_REPLY_ALLOWANCE_TOKENS），docs:check 139 项 0 失败；上下文里的 architecture-doc-drift 已关闭。
- 10:26 pass 记录（0d2e999）：journal 6 条，末条 batch v1 两个 replace（bac、e79），MEMORY.md 44,918→45,093 字符、169 条不变、无 demote。
- 两侧 profile pin 仍 abc0518；安装的 lib 无 fitConsolidationInput，AD5 与 AD6 均未进宿主；按用户「ladder 结束一起抬」暂停。
- 宿主进程 2026-12-22 11:30:39 启动，重启后仍加载 abc0518 的 lib。
- errors.log：2026-12-22T02:49:16Z 一次 pass 因 record_memory 批 section 写成 "Pitfalls" 被 unknown-section 拒；10:46 一次自动交接因 Unknown agent preset: ops-ptc 失败（与本轮改动无关）。
- MEMORY.md 45,093 字符（wc -m），coreChars 48000 余 2,907，高于 40,800 触发线。
- 会话上下文 455,912 / 1,048,576（43%），越过 157,000 膝点；自动交接只在 turn/end 评估，最近一次尝试失败。

## Open tasks

- pin-carry：两侧 profile pin 抬到 b867136（装 AD5 与 AD6）+ pnpm update dsh-project-context + 用户重启；用户此前裁定 ladder 结束一起抬，待用户一字。
- pointer-gap：停 32,000 还是继续按 pointer spec 降；AD6 已让指针块点名档案，下一级仍需用户裁定。
- unknown-section：是否在 draftsFromOpsToolArgs 里做 section 大小写归一（改工具输入边界，需用户同意）；不修则偶发整 pass 失败。
- 交接 preset：Unknown agent preset: ops-ptc 让自动交接在 10:46 失败，属宿主/环境配置，需用户确认处理。
- archive-basis：等抬 pin 后在宿主生效的诊断行。
- ladder 下一级：若下一个 pass 仍高于 40,800，32,000 需再 demote 约 13,000 字符，需评审。

<!-- latest-session-title: AD6 指针块点名档案、architecture 对齐、尚未 pin carry -->
