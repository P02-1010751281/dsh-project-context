# Project Context

Last updated: 2026-12-22T13:09:05.195Z

## Summary

本轮把 AD4 ladder 走到 rung 2 并收口：HEAD == origin/main == db1dd58（docs(memory): demote every core Project and Index entry to the archive (rung 2)），上一代码提交 2773b51（fix(memory): accept a heading-cased section name in the record_memory batch）。rung 2 把核心 Project 30 条 + Index 26 条共 56 条降级到档案，MEMORY.md 45,250 → 28,891 字符、档案 142 条、总 id 255 无丢失，fold==render==disk；两侧 profile 的 coreChars=32000、memoryOpLog=true。两侧 profile pin 都已抬到 2773b51，安装 lib 与 git 269 文件逐一 sha256 0 不一致。宿主在 20:30:17 被平台升级到 dsh 0.3.0-rc.4 后重启（pid 720580，端口 38655），只读探针确认 lib/project-memory/injection.js 为 the running host executes the code on disk（AD6 指针与 2773b51 都在驻留模块里）。整理 pass 仍没有成功的新记录：journal 停在 9 条（末条 2026-12-22T07:53:48Z replace eaf），重启后两次 pass（08:19:49Z、09:03:31Z）都以 `the consolidation reply was not a writable memory document; the stored memory was kept unchanged` 被拒，MEMORY.md 仍是 15:53 的 28,891 字符。自动交接每次都失败于 `Unknown agent preset: ops-ptc`（02:46Z、08:17Z、09:01Z）。会话上下文 741,917 / 1,048,576（71%），越过 157,000 膝点，但自动交接只在 turn/end 评估且会被 ops-ptc 错误挡住。

## Key points

- HEAD == origin/main == db1dd58；上一代码提交 2773b51（section 大小写归一）。
- rung 2（db1dd58）：核心 Project 30 + Index 26 共 56 条降级到档案；MEMORY.md 45,250 → 24,891？不，28,891 字符；档案 142 条；总 id 255 无丢失；fold==render==disk。
- 两侧 profile：coreChars 32000、memoryOpLog true、pin 2773b51；安装 lib 与 git 269 文件 0 不一致。
- 宿主 20:30:17 重启为 dsh 0.3.0-rc.4，pid 720580，端口 38655；探针确认 injection.js 为 the running host executes the code on disk。
- journal 9 条，末条 2026-12-22T07:53:48Z batch replace eaf；MEMORY.md 28,891 字符（45,250→28,891）。
- 重启后两次 pass 被拒（08:19:49Z、09:03:31Z）：the consolidation reply was not a writable memory document; the stored memory was kept unchanged（语义空回复，按设计零落地）。
- 自动交接失败：Unknown agent preset: ops-ptc，最近 09:01:21Z；属宿主预设解析，不是本包代码能修。
- errors.log 02:49:16Z 的 unknown-section "Pitfalls" 已被 2773b51 修掉（新记入档案）。
- 会话上下文 741,917 / 1,048,576（71%），越过 157,000 膝点。
- Timeline tree-0a164053b228f75a「AD4 ladder 续行」：10 done / 2 pending（post-restart-pass、archive-basis-refusal）。
- 本轮早期 git status 有未跟踪 .agents/skills/dsh-memory-oplog-enable-and-ramp/（autolearn 派生，未复核）。

## Open tasks

- post-restart-pass：读 journal 末条与 errors.log，确认 20:30 重启后 turn/end 的首个 ops pass 是否成功落地。
- archive-basis-refusal：等下一次 archive-basis 拒绝的真实现场诊断行（至今未发生）。
- 交接预设：Unknown agent preset: ops-ptc 需用户确认在宿主/环境侧处理，每次都让自动交接失败。
- 上下文越膝点：会话上下文 71%，自动交接每次 turn/end 触发都会被 ops-ptc 挡住，需用户决定。
- 未跟踪目录 .agents/skills/dsh-memory-oplog-enable-and-ramp/ 是 stage 还是忽略，待用户或下一步。

<!-- latest-session-title: rung2 全降级、pin 2773b51、rc.4 重启后等首个成功 ops pass -->
