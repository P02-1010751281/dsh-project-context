# Project Context

Last updated: 2026-11-30T12:30:16.000Z

## Summary

从会话 session-0e121143 续接，本轮完成用户已同意的 `/memory doubt <id>`：`withdrawConfirmations` 加在 `src/project-memory/expiry-source.ts`（只删 `entries.json` v3 的 `confirmed`，正文/id/年龄/基线不动），`doubtEntryState` 与接受、质疑、reconcile 三条回执搬进新建的 `src/project-memory/reconcile.ts`。拆分是被迫的：加上这簇后 `report.ts` 到 942 行、越了 `RULES.md` 3.2 的 900 行线，`docs:check` 报 `not declared in RULES.md 3.2`，拆完 `report.ts` 678 行、`reconcile.ts` 275 行，没有加基线豁免，`docs/architecture.md` 的锚点随行号同步。提交 `2210f93`（feat）+ `efd03b6`（docs(rules) 登记 doubt 与拆分），已推送。门禁：typecheck 0、build 0、test 871/871、boundary:check 0、docs:check 0、check:skill-style 0、check:memory-labels 0、`git diff --exit-code -- lib` 0。两次变异都编译进 `lib/`：撤销恒空 → 判断用例与接线用例双红；`nothing-confirmed` 分支恒假 → 只有判断用例红。随后用 store pnpm 11.27.0 把 desktop 与 web 两个 profile 的 pin 抬到 `efd03b6`，各 259 个 `lib/` 文件 0 mismatched、0 missing，锁里 `resolution.commit` 两侧一致，`doubtEntryState`/`withConfirmations` 在装好的副本里，`client.js` 两侧 sha 相等（客户端无改动），备份 `/tmp/pin-backup-1924/`。装的过程踩到一个坑：desktop 第一次 `pnpm install` 只印「git dependencies 不会重解析」的警告、锁仍指 `7a6f978`，`pnpm update dsh-project-context` 才真正重解析。随后 `/memory retire <id>` 落在 `src/project-memory/reconcile.ts` 的 `retireEntry`：移出一条、按落地 id 剪侧车、把标题追加进 `retired.md` 墓碑，写经 `recordMemoryDocument` + `withMemoryLock` 并先备份，所以正文留在 `memory.jsonl` 历史里可恢复；三种拒绝 `no-room`/`refused-write`/`unknown-entry`。提交 `ecd04e4` + `97aee24`，test 874/874，pin 再抬到 `97aee24`（两个 profile 各 259 文件 0 mismatched、0 missing，判据同上一轮）。宿主进程 141660（11:08:19 启动）仍跑旧字节，两个动词都要等用户重启。个性化页面「项目面板：记忆与技能」19:52 已装进 desktop profile（`created-plugins/5f035490-…`，`package.json` 的 link 与 bundles 两处），自带 `check.mjs` 7 项、`smoke.mjs` 21 项、`render.mjs` 10 项全过，只读性按源码核过；右栏是否渲染仍未验，要重启后看。

## Key points

- 已推送：`2210f93` feat(project-memory): let /memory doubt withdraw a confirmation；`efd03b6` docs(rules): record the doubt verb and the report.ts split；`ecd04e4` feat(project-memory): let /memory retire remove one entry and tombstone it；`97aee24` docs(rules): record the retire verb in the changelog；`HEAD == origin/main == 97aee24`。
- `/memory doubt <id>` 语义：撤销 `entries.json` v3 里该条目全部 `confirmed`（`withdrawConfirmations`，`expiry-source.ts`），正文、id、年龄、指纹基线都不动；没有确认可撤回 `nothing-confirmed` 并报当前态；id 必须 3–4 位小写十六进制，与 `--accept` 同规则。
- 结构改动：`src/project-memory/reconcile.ts`（275 行）持有 `acceptEntryState`/`doubtEntryState`/`memoryAcceptReply`/`memoryDoubtReply`/`memoryReconcileReply`；`report.ts` 678 行只剩 status/prune/update 回执与报告类型；`RULES.md` 3.2 的「最大源文件」数字与 `docs/architecture.md:130` 的符号锚点已同笔更新。
- 三条新用例：`a doubt withdraws the confirmation, and the state comes back`（含「文档字节不变」「另一条确认不被带走」两条控制）、`the doubt receipt names what it took back, in both languages`、`the registered /memory command routes 'doubt', and the usage line names it`；`test/receipt-layout.test.mjs` 加了这个回执的 80 列首行断言。
- 回执单复数必须走 `counted(language, count, one, many, zh)`（`src/shared/language.ts:61`）：写成 `confirmation(s)` 会被 `test/memory-reconcile.test.mjs` 的精确断言打红。
- `/memory retire <id>` 语义：`retireEntry`（`src/project-memory/reconcile.ts`）把一条移出文档、按落地 id 剪侧车、把标题追加进 `retired.md` 墓碑（reason `unconfirmed`）；写经 `recordMemoryDocument` + `withMemoryLock` 并先备份，所以正文仍在 `memory.jsonl` 历史里可恢复；拒绝 `no-room`（移出后渲染会丢别的条目）、`refused-write`（journal 在读取后被改）、`unknown-entry`；id 规则同 `--accept`。
- retire 三条用例：`a retire removes one entry, leaves a tombstone, and keeps the rest`、`the retire receipt says where the text still lives, in both languages`、`the registered /memory command routes 'retire', and the usage line names it`。
- pin 抬升实测（两轮）：store pnpm 11.27.0；`efd03b6` 与 `97aee24` 各一次，desktop / web 各 259 文件 0 mismatched、0 missing；lock 两侧 `resolution.commit` 分别等于该提交；`client.js` sha 两侧相等；备份 `/tmp/pin-backup-1924/`、`/tmp/pin-backup-2012/`。
- 安装陷阱：`pnpm install --force` / `--resolution-only` 不重解析 git 依赖（只印警告、锁指旧 sha），要 `pnpm update dsh-project-context`（943ms）；判据是锁里的 `resolution.commit` 与逐文件 sha256，不是安装退出码。
- 技能语料门禁现状（上一批）：description ≤120 字符、正文须以 `## When to use` 开头且分节、模糊措辞写前拒、禁用同义异名由 `pnpm check:skill-style` 报 `uses-a-banned-word`；变异必须先 `pnpm build` 进 `lib/` 才会变红。
- 技能退役现测（上一批）：total 52、managed 30、unmanaged 22；unbaselined 18、drifted 12、expired 0、moved 0、orphan 0、intact 0；`expired-skills/` 不存在；只有 `expired` 且带 `autolearn-generated` 标记的技能会被移动。
- 写路径仍是唯一权威：`MEMORY.md` 是 `memory.jsonl` 的派生物，任何界面都不得自己写 `.agents/memory/`。

## Open tasks

- 用户动作：重启 desktop 宿主让 `97aee24` 生效（`/etc/nixos/scripts/dsh-desktop-restart.sh`，归用户；宿主 141660 是 11:08 启动的旧字节），重启后验 `/memory doubt <id>` 与 `/memory retire <id>` 各有一份回执、右栏出现「项目面板：记忆与技能」、技能写入时四条语料门各拒一次。
- 个性化页面「项目面板：记忆与技能」19:52 已装进 desktop profile 并启用（`~/.dsh/profiles/desktop/created-plugins/5f035490-…`，`package.json` 的 link 与 bundles 两处），自带 `check.mjs` 7 项、`smoke.mjs` 21 项、`render.mjs` 10 项全过；只读性按源码核过（宿主半是空 `apply()`，client 无 write/rename/unlink，9 处 `localStorage`）；**右栏是否渲染未验**。
- 待用户裁定：是否按页面设想做 `/memory doubt` 之外的批量入口（如一次质疑多条）。
- 待用户决定：是否跑 `/autolearn bind` 给 18 个未建基线的技能补基线（不改技能内容，只让将来的删除可判）。
- 待用户裁定：desktop 的 `handoffThreshold` 是否从 `400000` 改回 auto（157K）或折中 200k；现配置是膝点的 2.55 倍且无质量告警。
- 待用户裁定：`rejectCandidate` 无拒绝账本（被拒主题下次会重新提议）是否补一条拒绝记录。
- 技能语料剩余项：白话书面语仍只能靠审查（无判定载体）；「简洁」只有上限没有每篇多短的门；54 个技能仍平铺、无族入口技能；`references/` 通道已建（`75c78ee`）但尚未把任何技能正文迁进去。
- 召回缺口：`bb6`/`c95` 的正文措辞缺口；`RETRIEVAL_FIND_LIMIT` 5 是否放宽到 10–20；是否给 `MEMORY_KEEP_RULE` 补独立用例。
- 文案口径不一致待修：`threshold.ts:229-230` 仍把 `MIN_DROP_TOKENS` 称作 "summarize minimum"，改前先确认不打破精确文本断言的套件。
- 备份清理（确认无碍后）：`/tmp/pin-backup-1924/`、`/tmp/pin-backup-1849/`、`/tmp/pin-backup-1827/`、`/tmp/skill-candidates-20261130-1752/`、`/tmp/mem-headroom-20261129`、`/tmp/pin-backup-20261129`、406-12 的 `/tmp/mcl-memory-before-20261129`、`.bak-20261124-*`、`/tmp/vendor-0.4.3-tgz`、四个 `*.bak-20261130-1100-pin2a231d7`、`/tmp/prompt-label-rule.patch`、`/tmp/restore-memory*.py`、`/tmp/write-memory.mjs`、`/tmp/mem-fixed.md`。
- 406-12：该机 `cordis.patch.yml` 仍是 `maxMemoryChars: 48000`，宿主重启后需在同机跑一次 `/memory update` 让插件 adopt 外部改写，再验 `/memory find handoff` 与提示末尾目录行。
- 记忆机制（Batch AD）：用户判断「上限根本不会够用」成立，诊断与提案已写进 `docs/batch-ad-memory-mechanism-spec.md`——一个 `maxMemoryChars` 同时绑注入/写入/存储三笔预算，上限自 10-04 抬六次（32K→60K）仍被吃满，一天净增 10,485 字符；提案拆成核心/档案/增量写（AD1 条目化增量写 + AD2 核心档案与两个预算同切，AD3 检索、AD4 升降级规则）；§6 五点待用户裁定，无 `src/` 改动。
- cap 与形态待裁定（旧口径，已被 Batch AD 取代）：MEMORY.md 现测 59,810 字符、上限 60,000，下一个整理 pass 很可能是 `lossy-refused`——这正是 AD 要解决的失败模式，取值问题见上一条。
- subagent-codex 的 pin 失效（`auto/claude-opus-5-5` 不在网关目录），是否改钉属用户决定，按 `- id: subagent-codex` 键定位。
- SH-10 接线前仍差：真实 performHandoff/scheduleRetirement 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 ManualCompactionError 码。
- 待裁定的小项：`--verify-only` 回落到 19387 的假失败是否写进 docs/；`subagent-claude-code` 的 store 路径缺失改 profile 还是重建 store；406-12 的 `MEMORY-ARCHIVE.md`/`CONTEXT-LEDGER.md` 是否进那个项目的 git。

<!-- latest-session-title: /memory retire 落地、pin 抬到 97aee24、面板装好待重启 -->
