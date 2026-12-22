# Project Context

Last updated: 2026-12-22T02:26:47.760Z

## Summary

rung1.5（4e78a39）与 AD5（c080272）都已推送，HEAD==origin/main==a556a93（新追踪 autolearn 技能 dsh-memory-oplog-enable-and-ramp）把先前唯一未跟踪文件纳入 git。rung1.5 降级七条历史类 Invariant、eaf 改写为 coreChars 48000。宿主 2026-12-21 22:54 重启（Electron），coreChars 48000 应已生效；MEMORY.md 44,918 字符，距 48000 余 3,082，仍高于触发线 40,800。journal 末条 2026-12-21T15:19:36Z batch v1 ops=8，errors.log 末行仍是 2026-12-16。上一轮整理 pass 被同会话节流（turns−baseline < consolidateTurns）；本轮是该会话首个用户回合，下一个 turn-end 应自行跑一次整理。两侧 profile pin 仍 abc0518，安装 lib 无 fitConsolidationInput / OPS_REPLY_ALLOWANCE_TOKENS，按用户「ladder 结束一起抬」暂停。会话上下文 159,295/1,048,576（15%），已过 157,000 膝点，自动交接只在轮末评估。

## Key points

- HEAD == origin/main == a556a93；本轮提交 a556a93 docs(skills) 追踪新技能，前一提交 4e78a39 为 rung1.5。
- rung1.5（4e78a39）已落地：7 条历史类 Invariant 降级 + eaf 改写为 coreChars 48000；预览 core 47,043→44,634 已落盘。
- MEMORY.md 44,918 字符；分段 Project 9,273（30 条）/Invariants 22,419（91）/Pitfalls 6,318（22）/Index 6,890（26）。
- 48000×85%=40,800 保留触发线，当前高于它，下一个 pass 会催着继续 demote；余量 3,082。
- 宿主 2026-12-21 22:54 重启（Electron），coreChars 48000 应生效（12-16 已写两侧 patch.yml）。
- journal 末条 2026-12-21T15:19:36Z batch v1 ops=8；errors.log 末行仍是 2026-12-16，无新拒绝。
- 上一轮同会话节流（turns−baseline < consolidateTurns）；本轮为当前会话首个用户回合，下一个 turn-end 应触发 pass。
- 两侧 profile pin 仍 abc0518；安装 lib 无 fitConsolidationInput / OPS_REPLY_ALLOWANCE_TOKENS（grep 0），AD5 未入宿主；按用户裁定 ladder 结束一起抬。
- 会话上下文 159,295 / 1,048,576（15%），过 157,000 膝点；自动交接只在 turn/end 评估。
- 两次 archive-basis 拒绝的「另一 pass 写档案」解释已排除：窗口内 memory.jsonl 无新记录无轮转。
- 新追踪技能 .agents/skills/dsh-memory-oplog-enable-and-ramp/SKILL.md；pnpm check:skill-style 52 技能 0 违规。

## Open tasks

- 等下一个宿主 pass 自动运行后读 journal 末条与 errors.log，确认是否自行 demote。
- pointer-gap：停 32,000 还是改 pointer spec，待用户一字。
- pin-carry：抬两侧 profile pin 到当时 HEAD（装 AD5 与 archive-basis 诊断行），等用户或 ladder 结束。
- archive-basis 拒绝后再读一行真实诊断行，确认 AD5 新行形状。
- 若下一个 pass 仍高于 40,800 触发线，后续 rung 需再过一次评审。

<!-- latest-session-title: AD4 ladder 续行：rung1.5 落地、新技能追踪、等下一个宿主 pass -->
