# Project Context

Last updated: 2026-11-30T15:25:00.000Z

## Summary

从会话 session-8920d298 续接。先收尾上一轮未提交的路末记忆 pass：刷新 CONTEXT 过期事实（HEAD 写 97aee24、两个动词、面板已装待重启），把 `retire` 语义与三条用例名补进 CONTEXT，提交两个 autolearn 派生技能 `dsh-memory-verb-add`/`dsh-plugin-change-pin-carry`，并把 `.dsh-created-plugins/` 写进 `.git/info/exclude`；提交 `4200839`+`d09b70a`，推送。用户裁定「上限根本不会够用」后，我做了一份带数字的诊断并落成 spec：`docs/batch-ad-memory-mechanism-spec.md`（`00c404d` docs(spec) + `dfc66f8` docs(memory)），正文记 `maxMemoryChars` 一个数同时绑注入/写入/存储三笔预算，提案 AD1 增量写 + AD2 核心/档案同切（AD3 检索、AD4 升降级），五点待用户裁定，无 `src/` 改动。HEAD==origin/main==`dfc66f8`。门禁全绿：labels 251/251、skill-style 54 skills 0 违规、docs:check 137 items 0 失败、`git diff --exit-code -- lib` 0、MEMORY 往返 0 丢。批次只动 `.agents/` 与 `docs/`，包 `files` 不含它们，两 profile pin 仍 `97aee24`、装好字节不变，不需重启。

## Key points

- 已推送：`4200839` docs(memory) 落地记录 doubt 并刷新过期上下文；`d09b70a` docs(skills) 跟踪 `dsh-memory-verb-add`/`dsh-plugin-change-pin-carry`；`00c404d` docs(spec) 诊断 cap ratchet 并提案核心/档案拆分；`dfc66f8` docs(memory) 登记 Batch AD 诊断与裁定点。HEAD==origin/main==`dfc66f8`。
- 关键实测（2026-11-30）：`MEMORY.md` 59,810/60,000（余量 190）；每请求注入 44,292（MEMORY）+5,054（CONTEXT）+90（目录行）=49,436 字符 ≈12.4K token，每轮重复。
- 11-30 一天 `MEMORY.md` 从 49,325（10:04）涨到 59,810（20:33），+10,485（含一次补回 3,161）；cap 史 10-04 起 32K→40K→45K→52K→54K→60K，六次每次数日内吃满。
- 输出预算口径：`maxOutputTokens` 49,152；200,000 字符按仓库 `/4` 换算就是 50,000 token——即使抬到硬上限也吐不出来，抬 cap 先撞输出线。
- Batch AD 根因一句话：`maxMemoryChars` 一个数同时绑注入（每请求）、写入（每 pass 整篇重吐）、存储（journal 本可无上限）三笔独立预算；存储多留一点就得注入多付一份、输出多吐一份，付不起时只剩丢条目或抬上限。
- Batch AD 提案（写在 spec、无代码）：拆存储（append-only、条目化、近无上限）/核心（硬预算 12–16K、注入、唯一每请求成本）/档案（其余、不进提示、按需读）；写路径从整篇重吐改成增量操作 `add`/`replace`/`merge`/`retire`/`promote`；判据是加一条事实不再需要腾出一条。
- Batch AD 刻意排除：不做向量检索（破坏无服务端约束）、不做「按当前对话检索注入」（提示前缀每轮变会让缓存全失效，省下的注入被缓存未命中吃回）。
- Batch AD 五点待用户裁定：①核心按文档分还是条目 `core` 标记（推荐文档级）；②档案默认不可见是否可接受（推荐接受）；③journal 扩展为操作记录（破坏性、需迁移与回滚点，推荐接受）；④迁移样本用 406-12 那份 215,717 字符、11-12 起每次拒跑的 MEMORY.md（推荐是）；⑤直接 AD1+AD2 还是先做一次性过渡（推荐直接）。
- housekeeping 细节：`.dsh-created-plugins/` 写进 `.git/info/exclude`（仅本机、不提交），它是页面生成器工作副本、与已装插件逐字节相同（`diff -rq` 无输出）；两个 autolearn 技能已 stage；`dsh-memory-verb-add` 里「proposed `/memory retire`」改成了已落地口径。
- 口径不变：`MEMORY.md` 是 `memory.jsonl` 的派生物，任何界面都不得自己写 `.agents/memory/`；AD 落地前 60K 余量只剩 190，下一个整理 pass 很可能 `lossy-refused`（拒跑、不丢事实，但记忆停止更新）——这正是 AD 要消灭的失败模式。

## Open tasks

- Batch AD：强模型评审已并入 spec（§8），顺序改为 AD0 冻结数据模型/迁移语义 → AD1 操作日志 → AD2 档案读取 → AD3 核心档案 → AD4 提示词；五点裁定改写见 spec §6（核心归属要可确定规则、档案读取前置、操作日志先定原子与轮转、不可解析样本只作拒绝路径、不直接 AD1+AD2）。
- 宿主已重启：进程 5176，23:08:55 启动，store `z5jbzjz…rc.5`，GUI 41071、Inspector 9230。实测两个记忆动词已生效（`Debugger.getScriptSource` 取到的 `lib/project-memory/reconcile.js` 与已装 97aee24 字节相同，sha256 `335a87192c22c214`，含 `retireEntry`/`withdrawConfirmations`）；右栏面板的宿主半**未加载**（已加载脚本里没有 `view-5f035490`），但组合把它解析为第 28 层、0 skipped，原因未定位。
- 个性化页面「项目面板：记忆与技能」19:52 已装进 desktop profile 并启用（`~/.dsh/profiles/desktop/created-plugins/5f035490-…`，`package.json` 的 link 与 bundles 两处），自带 check/smoke/render 全过、只读性按源码核过；宿主重启后 `lib/index.js` 未出现在已加载脚本里，面板未激活；下一步查条目激活/客户端入口注册。
- 406-12：该机 `cordis.patch.yml` 仍是 `maxMemoryChars: 48000`，宿主重启后需在同机跑一次 `/memory update` 让插件 adopt 外部改写，再验 `/memory find handoff` 与提示末尾目录行。
- 待用户裁定：是否按页面设想做 `/memory doubt`/`retire` 之外的批量入口（如一次质疑/退休多条）。
- 待用户决定：是否跑 `/autolearn bind` 给未建基线的技能补基线（不改技能内容，只让将来的删除可判）。
- 待用户裁定：desktop 的 `handoffThreshold` 是否从 `400000` 改回 auto（157K）或折中 200k；现配置是膝点的 2.55 倍且无质量告警。
- 待用户裁定：`rejectCandidate` 无拒绝账本（被拒主题下次会重新提议）是否补一条拒绝记录。
- 技能语料剩余项：白话书面语仍只能靠审查（无判定载体）；「简洁」只有上限；技能仍平铺无族入口；`references/` 通道已建（`75c78ee`）但尚未把任何技能正文迁进去。
- 召回缺口：`bb6`/`c95` 的正文措辞缺口；`RETRIEVAL_FIND_LIMIT` 5 是否放宽到 10–20；是否给 `MEMORY_KEEP_RULE` 补独立用例。
- 文案口径不一致待修：`threshold.ts:229-230` 仍把 `MIN_DROP_TOKENS` 称作 "summarize minimum"，改前先确认不打破精确文本断言的套件。
- 备份清理（确认无碍后）：`/tmp/pin-backup-1924/`、`/tmp/pin-backup-1849/`、`/tmp/pin-backup-1827/`、`/tmp/skill-candidates-20261130-1752/`、`/tmp/mem-headroom-20261129`、`/tmp/pin-backup-20261129`、406-12 的 `/tmp/mcl-memory-before-20261129`、`.bak-20261124-*`、`/tmp/vendor-0.4.3-tgz`、四个 `*.bak-20261130-1100-pin2a231d7`、`/tmp/prompt-label-rule.patch`、`/tmp/restore-memory*.py`、`/tmp/write-memory.mjs`、`/tmp/mem-fixed.md`。
- subagent-codex 的 pin 失效（`auto/claude-opus-5-5` 不在网关目录），是否改钉属用户决定，按 `- id: subagent-codex` 键定位。
- SH-10 接线前仍差：真实 performHandoff/scheduleRetirement 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 ManualCompactionError 码。
- 待裁定的小项：`--verify-only` 回落到 19387 的假失败是否写进 docs/；`subagent-claude-code` 的 store 路径缺失改 profile 还是重建 store；406-12 的 `MEMORY-ARCHIVE.md`/`CONTEXT-LEDGER.md` 是否进那个项目的 git。

<!-- latest-session-title: 记忆 housekeeping 收尾 + Batch AD 记忆机制诊断 -->
