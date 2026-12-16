# Project Context

Last updated: 2026-12-16T09:53:40.350Z

## Summary

AD5 修复已落地并推送：`fitConsolidationInput` 成为输出预算门唯一入口，文本回复仍整篇计费、操作日志回复只算上下文加 `OPS_REPLY_ALLOWANCE_TOKENS`（4096 token），解掉「唯一能缩小文档的 pass 被文档太大拒在模型调用前」的死锁；`recordWithOps` 的 archive-basis 拒绝行改印两侧形状。提交 c080272，已推 f8e392d..c080272，HEAD==origin/main。三个变异全 KILLED，门禁 typecheck/build/test 969/969/boundary 134/docs 138/labels 175/skill-style 全 0。rung1.5 深降预览已备（8 ops = 7 demote + 1 replace，core 47043→44634、injection 31101→28692、headroom 3366），等用户一字决定是否落。coreChars 48000（rung1）已写两侧 patch.yml 但需重启宿主才生效；两侧 pin 仍钉 abc0518，落后，按用户「ladder 结束一起抬」暂停。

## Key points

- AD5 根因：旧口径把整篇记忆按重吐计费，49152 预算在模型调用前就拒，于是唯一能缩小文档的 pass 被文档太大挡住；现在 ops 回复只算 context + OPS_REPLY_ALLOWANCE_TOKENS。
- AD5 提交 c080272（fix(memory): budget the ops reply for what it re-emits, not the whole document），改 src/project-memory/consolidate.ts 与 record.ts，已推 f8e392d..c080272，HEAD==origin/main。
- 新增/改动用例：`an operation-log reply is budgeted for what it re-emits, not for the memory it reads`、`an operation-log pass reaches the model instead of being refused over a document it never re-emits`、`a pass refuses a reply built on an archive view that changed under it`（拒绝行印两侧形状）。
- 三个变异都经 npx tsc 编译后打红相应用例，再从 /tmp/ad5-backup 按 sha256 还原。
- 门禁：typecheck 0、build 0（lib/client.js 84766 B）、test 969/969、boundary 134 源文件 0 失败、docs 138 项 0 失败、labels 175/175、skill-style 0。
- 因新增函数，docs/architecture.md 两个锚点从 consolidate.ts:84→:125、:506→:549（改文档未放宽门禁）。
- rung1.5 预览：7 条历史类 Invariant 降级（11e 087 9ed 606 547 a22 391）+ eaf 改写为新 coreChars；core 47043→44634、injection 31101→28692、headroom 3366、fold==disk==render；未落地。
- coreChars rung1 已写两侧 profile 64000→48000，但 patch.yml 是 entry config，需重启宿主才生效，否则驻留仍 64000。
- 两侧 profile pin 仍钉 abc0518，落后 c080272；用户裁定 ladder 结束一起抬。
- 当前会话 163,476/1,048,576（16%），已越 157,000 膝点；自动交接会因无足够旧内容可丢而跳过。

## Open tasks

- 等用户一字：是否落 rung1.5（脚本 /tmp 已备，未落地）。
- 用户执行重启宿主：加载 AD5 lib、coreChars 48000 生效、随后抬两侧 pin 到当时 HEAD。
- 重启后确认首个 ops pass 落到更低 coreChars 并观测 ladder 继续降。
- archive-basis 拒绝后补真实现场读一行，确认新诊断行形状。
- pointer-gap 裁定：rung3/4 整段降级 Project+Index 后注入指针仍指 MEMORY.md 的缺口（停 32000 或改 pointer spec）。
- rung1-5 深降名单需再过一次评审（语义风险高于首批）。
- pin-carry 暂停，等 ladder 结束。

<!-- latest-session-title: AD5 输出预算修复落地 c080272；rung1.5 待裁定、重启归用户 -->
