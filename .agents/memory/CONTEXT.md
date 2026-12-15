# Project Context

Last updated: 2026-12-15T05:09:38.918Z

## Summary

本会话从 session-990fedea 交接而来。上一段已完成 @deepseek-ai/dsh@0.3.0-rc.2 的类型面兼容预检：用 .agents/evidence/2026-12-15-dsh-030rc2-api-compat/mk-flat-probe.mjs 从 npm 装 rc1（控行）与 rc2（候选）两棵扁平化 pnpm 树，分别对 src/ 与 client/ 跑 tsc，四条 leg 全 0 error 且 0 条解析回落；敏感度控制（把 dsh-session 指到 dsh-llm 声明）rc=2 / 15 error。结论是抬到 rc2 不改代码，但 devDependencies 仍钉 0.3.0-rc.1，是否抬版本待用户裁定。本轮处理交接后的两件事：过度复核与 Timeline 自动携带。Timeline 取证结论：@deepseek-ai/dsh-timeline 在 packages/experimental/timeline、插件 id timeline-experimental，只有 desktop profile 的 bundle 加载它（web 与 ctxdev 没有）；包根只导出 Config/name/inject/apply，Context.timeline 的模块增强只在 lib/types/storage.d.ts，./src/* 只对源码树可用，安装 profile 的 node_modules 里没有它（只在 desktop nix-project 分发树里），静态 import 会在加载期报 ERR_MODULE_NOT_FOUND。据此建议不引入依赖，改用运行期可选读取 ctx.get('timeline') 加种子内文本摘要携带（树标题、任务 id/parent、状态、进度、note 与 timeline_* 重建指引）；服务缺失或形状不对就整段不写、不伪造值；这是内容携带不是状态精确迁移，精确迁移等公开 API。过度复核方面已查实：交接用 controller.create 新建空会话而非 fork，种子哈希 seedIdentityOf 只证未被改过不证结论仍成立；固定种子提示（language.ts:178 英文、:214 中文）只说动手前用工具核对磁盘文件而无收口条件；用户选 all（三条都做）。建议把收口条件与分层可信合并为一句提示（只复核影响当前判断的磁盘事实，上一轮已给命令与退出码的结论默认可信、不重跑已通过门禁），已验证清单只做指向带入消息的指针、不另建摘要或启发式解析。计划顺序：先改种子提示（language.ts 文案 + 用例 + 变异），再做 timeline 摘要携带（src/host/dsh/ 可选读取加种子渲染器），精确自动迁移暂不做记待办。本轮尚未改 src/，等用户确认顺序后开工。宿主上下文已越过 157,000 膝点；自动交接只在 turn/end 评估，本轮不会切走。

## Key points

- 0.3.0-rc.2 预检结论：src/ 与 client/ 对 rc1 和 rc2 四条 leg 全 0 error、0 条解析回落，无需改代码；敏感度控制 rc=2 / 15 error，证明探针能红。
- rc2 依赖面：@deepseek-ai/dsh 直接依赖少一个本仓不用的 dsh-cua-bundle；被 import 的 13 个包 exports 逐包相同；rc2 的 peer 包都不声明 engines，peer 下限 >=0.2.2-rc.5 在 includePrerelease 下已接受 rc2。
- 探针缺陷已修：只映射包根不映射源码子路径（dsh-client-ui-plugin-manager/client）会让 SlotMap 增强消失、控行假错 4 个；pnpm 虚拟库位置是 .pnpm/@deepseek-ai+<pkg>@<ver>*/node_modules/...，dsh-client-store 不在树里会回落 3 条；证据在 .agents/evidence/2026-12-15-dsh-030rc2-api-compat/。
- Timeline 是实验插件：@deepseek-ai/dsh-timeline 在 packages/experimental/timeline，插件 id timeline-experimental；只有 desktop profile 的 bundle 加载它，web 与 ctxdev 没有。
- Timeline 包根只导出 Config/name/inject/apply；Context.timeline 的模块增强只在 lib/types/storage.d.ts（TimelineStorage extends Service，super(ctx,'timeline')）；./src/* 只对源码树可用，没有干净公开入口拿到 TimelineStorage/Checkpoint。
- 两个安装 profile 的 node_modules 里都没有 dsh-timeline（只在 desktop 的 nix-project 分发树里），静态 import 会把插件加载期炸成 ERR_MODULE_NOT_FOUND。
- 推荐路线：不引入依赖，交接时经 ctx.get('timeline') 可选读取父会话任务树，把摘要与 timeline_* 重建指引写进种子；服务缺失整段不写、不伪造值；不导出 checkpoint、不写时间线事件；属于内容携带非状态精确迁移。
- 交接是 controller.create 新建空会话而非 fork；种子哈希 seedIdentityOf 只证明种子未被改过、不证明结论仍成立。
- 固定种子提示（src/project-handoff/language.ts:178 英文、:214 中文）只说动手前用工具核对磁盘文件，没有收口条件——这是过度复核的结构化成因。
- 用户对过度复核选 all；建议把收口条件与分层可信合并成一句（只复核影响当前判断的磁盘事实；上一轮带命令与退出码的结论默认可信、不重跑已通过门禁），已验证清单只做指针指向带入消息而不新建解析器。
- devDependencies 仍精确钉 0.3.0-rc.1；抬 rc2 要重装 lockfile、重建 lib/、跑完整门禁、重装两侧 profile 并由用户重启。
- 工作树未提交改动只有 .agents/memory/{MEMORY,CONTEXT}.md 与新增证据目录，等待本 pass 整理。

## Open tasks

- 等用户确认建议顺序：1) 改种子提示（language.ts:178/:214 收口条件 + 分层可信 + 用例 + 变异）；2) 做 timeline 摘要携带（src/host/dsh/ 可选读取 + 种子渲染器）；3) 精确自动迁移暂不做，记待办等公开 API。
- 过度复核三条按用户选的 all 落地：收口条件、分层可信、已验证清单（建议做指针不新建解析器）——需改 language.ts 与种子载荷，注意六个 <handoff> 收尾与 isHandoffContinuationText 的约束。
- 是否把 devDependencies 从 0.3.0-rc.1 抬到 0.3.0-rc.2（重装 lock、重建 lib/、两侧 profile 重装、用户重启），待用户裁定。
- 406-12 与 Windows 两处宿主重启后才加载 632418f 构建；Windows 更新器已下载 0.3.0-rc.1 但未应用。
- 406-12 的 cordis.patch.yml 仍写 maxMemoryChars 48000（与两个 profile 现为 64000 的说法需现读核对），宿主重启后需在该机跑 /memory update 并验 /memory find handoff 与提示末尾目录行。
- 本机 desktop/web profile 的 pin 仍钉 d51fb63（其 lib/ 与 632418f 逐字节相同），是否形式上对齐待用户发话。
- 记忆治本仍是 Batch AD：docs/batch-ad-memory-mechanism-spec.md 的 AD0 冻结数据模型 → AD1 操作日志 → AD2 档案读取 → AD3 两个预算 → AD4 提示词。
- 记忆文档已贴近 64000 cap，下一次 pass 需先合并同义重述或指针化买余量。
- 召回缺口：bb6/c95 的正文措辞缺口；RETRIEVAL_FIND_LIMIT 5 是否放宽；是否给 MEMORY_KEEP_RULE 补独立用例。
- 待用户裁定：rejectCandidate 无拒绝账本是否补一条拒绝记录；是否跑 /autolearn bind 给未建基线的技能补基线；desktop profile 的 created-plugins/5f035490-… 残留是否删除；subagent-codex 的 pin 失效如何处理。
- SH-10 接线前仍差：真实 performHandoff/scheduleRetirement 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 ManualCompactionError 码。
- 技能语料剩余项：白话书面语只能靠审查；references/ 通道已建（75c78ee）但尚未把任何技能正文迁进去。

<!-- latest-session-title: rc2 兼容预检完成；Timeline 携带与交接种子复核方案待确认 -->
