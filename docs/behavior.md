# 四个阶段的机制与闸门

① 存档、①补 回填、以及 ②③④ 的完整规则。要点版见 [README](../README.md#行为与边界) 的
「行为与边界」；这里写的是「为什么这样、边界在哪」。

## 自动归档（①）

| 时机 | 动作 |
|---|---|
| `turn/end` | `session.jsonl` 追加增量（不渲染 Markdown） |
| agent `idle` / `disposed` | 追加 JSONL + upsert `INDEX.md`（不渲染 Markdown） |
| `session/disposed` | 收尾写出（只追加 `session.jsonl` 与索引行，不渲染）+ 释放进程内游标 |
| `session/flush` | 等待进行中的写入（上限 90s），保证落盘 |
| `/session-log write` | 手动立即写出（含渲染与索引刷新） |
| `/session-log tree` | 只读：把 `session-logs/<id>/meta.json` 的 `parentId` 读成缩进树（交接链），不写盘 |

- 本节的**归档**只表示「把会话写成 `.agents/memory/session-logs/` 下的存档文件」。它
  **不是**「交接后旧会话从侧栏消失」的那件事：后者是 ④ 的「退休」步骤调
  `workspaceRegistry.archiveSession()` 做的，与 `archiveEnabled` 无关（见「说明」的 ④）。
  被隐藏的会话并没有丢——侧栏视图选项切到「全部对话（显示已归档）」，右键「取消归档」即回来，
  日志、存档产物与工作区位置都还在。
- `session.jsonl`：首行 header，之后每个 dsh 事件一行。进程内按游标增量
  append，长会话不重写整份；每次写入记下目标文件的 **inode + 字节数 +
  mtime**，只有三者都仍是本进程写下的那一份才追加——被外部改写（`--replace`
  回填、手工截断/重写）时下一次写入**整份重建**，不把新事件接到别人的内容后面；
  没有新事件的写入不产生任何字节。
- `session.md`：全事件 pretty-JSON 渲染（含 tool 调用/结果、thinking、compaction、模型切换），
  **只在按需路径写**（`/session-log write` 与显式回填）——它是同一份 JSON 的两倍字节，自动写是纯磁盘开销；
  `/context find` 改为投影 canonical JSONL，交接指针也指向 JSONL，所以没有任何自动读者依赖它存在。
- 会话活动时间取 `session.jsonl` 与 `meta.json` 的较新 mtime，**`session.md` 不算**：按需渲染的
  时间戳只说明有人要看这份转写，不说明会话发生过事情（算进来会让一份新渲染把旧会话报成 `live`，
  也会让删除陈旧渲染改变判定）。
- `INDEX.md`：每会话一行 `- [id](id/session.jsonl) — YYYY-MM-DD — 标题`，标题取
  `session/title`（回退首条用户消息），同一会话原位刷新、按 id 去重后只留最新 200
  行；同一进程内的写入走一条写链，跨进程则走 `<memory>/session-index.lock`（与 `MEMORY.md` 同一套
  30s 陈旧 / 35s 等待参数；仍在运行旧构建的宿主不遵守此锁，重启后才受同一把锁约束）。等不到锁时这次
  索引写入失败并记进 `errors.log`，该行在下一轮写索引时补上。
- 项目根 = 会话 cwd 的 git 顶层（`git rev-parse --show-toplevel`），非 git 目录回退
  cwd；首次写日志时自动放一个忽略整个目录的 `session-logs/.gitignore`，不动项目根
  ignore。
- 只归档插件启用后实际发生的会话（首次写出会带上该会话此前的完整事件快照）；
  更早结束的会话用下面的回填补。异常写入 `.agents/memory/errors.log`（scope
  `session-log`），单条截断 8000 字符，文件超过 1MB 时保留最新约 64000
  字符并写入截断标记，不打断会话。

## 回填历史会话（①补，无模型调用）

```bash
# CLI（不依赖运行中的 dsh；自带 zip 读取，无需 unzip）
node scripts/import-archives.mjs --project <项目根> <archive.zip|session.jsonl|目录>…
node scripts/import-archives.mjs --project . --dry-run sessions_archive/   # 只解析并报告
node scripts/import-archives.mjs --project . --replace --no-md archives/   # 覆盖；不渲染 session.md
# 交互 profile 里：/session-log import sessions_archive/
```

- 导入结果落在 `<项目根>/.agents/memory/session-logs/<session-id>/`，`session.md`
  用与实时路径**同一份**渲染器、`INDEX.md` 用同一份索引写入，
  因此后续整理/沉淀/交接读到的回填会话与实时归档无法区分。
- `session.jsonl` **逐字节保留原文**（只把结尾规范化成一个换行；重序列化会丢掉旧版 header
  里已删除的字段）。
- 幂等：已归档的会话默认跳过，`--replace` 才覆盖；全程不调用模型。`--no-md` 只写 canonical JSONL +
  索引（`session.md` 体积是 JSONL 的数倍，纯机读场景可省）。
- 输入支持 dsh 自己导出的 zip：会话日志在 zip 根，文件名随格式代次变化（当前 `session.v3.jsonl`，第
  0 代才是 `session.jsonl`），子代理日志在 `subagents/<id>/`
  下——导入只看根目录并优先取最高代次。
- 实测规模参考：21 个 zip / 586,909 个事件 → 13s 导入，约 1.1GB（`session-logs/` 自带
  `.gitignore`，不随项目入库）。

## 检索与导出（只读，跨 ①②）

`/context find`、`/context export` 与裸 `/memory` 都是只读面：不写盘、不调用模型、不建持久索引。

- **检索语料**：`MEMORY.md` 的每个 `- ` 条目、`CONTEXT.md` 的小节与 Open tasks、`tasks/*.md`、
  `session-logs/*/meta.json`（标题 / 任务 / kind / 日期），以及最近 20 个会话的 `HANDOFF.md` 与
  `session.jsonl`（每个事件的字符串值各成一行，行号取 JSONL 行）。更早的会话只索引元数据——一次
  查询的读取量因此有上限，归档不会越查越慢。
- **排序是粗的，而且是可复核的**：整串命中 3、全部词命中 2、任一词命中 1；同分按新到旧、再按路径、
  再按行号。英文按词边界匹配（`cat` 不命中 `catalog`）；CJK 用相邻 bigram 兜底，所以「交接会话」
  能命中「会话交接」——这是记录过的退化，不是隐藏的模糊匹配。
- **引用是原文行**：`path:line` 指向文件里的那一行，引用的片段只折叠空白并裁剪，不改写 Markdown 标记，
  否则回执就成了对所引行的转述。会话文档例外：引用的是该行事件里的一个字符串值（文件那一行是紧凑
  JSON，直接引用会把深处的命中裁掉），行号仍是 JSONL 行，打开就能看到这段文字所在的事件。
- **预算**：Top 8、整块 8 KB、同一文档最多 3 条——最后这一条是本仓库自己的归档逼出来的：一份会话
  转写有成千上万个事件，就能占满整个 Top 8，把同样命中的记忆条目挤掉；被限额留下的行仍然计入
  「还有 N 条」。
- **导出**：`/context export` 的正文与 `MEMORY.md` 同源；`--write` 只写 `.agents/memory/EXPORT.md`
  （原子写），**从不触碰**项目自己的 `AGENTS.md`——那是用户的文件，生成物覆盖它是一次回执无法
  描述的行为。
- **任务列表的数字**：绑定会话数来自 `session-logs/*/meta.json`，未完成 todo 数来自任务文档里的
  `- [todo]` 行，最近活动取两者较新者；它们都是文件事实，不从 `taskViews` 的对象反推。
- **交接给用户的说明**：新会话的第一条消息（种子）里有专门写给*人*的一段——它接的是哪个会话、带过来
  多少条消息（约多少 token）、多少个文件的清单、是否还有未答问题、**更早有多少条消息留在了归档**、
  归档原文的绝对路径，以及旧会话可以从侧栏「全部对话（显示已归档）」打开。这一段必须排在
  `Handoff from session …` 之后：`isHandoffContinuationText` 靠这个开头把种子识别成生成消息，
  挪到前面会让种子被当成用户发言（影响轮数、标题与自动学习闸门）。数字来自切分本身
  （`handoffSplit` 的 `tailMessages` / `olderMessages`），不在渲染时重算。
- **条目标签**：每条正文的第一句是 `主题·结论。` 形式的标签（≤20 字符，`·` 分隔主体与结论，句号收尾），
  `/memory find` 与目录行显示的标题就是它——这是写路径纪律（`MEMORY_LABEL_RULE`，整理 pass 的提示词），
  不是新字段，id 仍由正文派生、随 `（id）` 盖章保留。落地后 `pnpm check:memory-labels` 打 `compliant/total`
  并逐条报违规（`--self-test` 自证正负两向）；对存量文档它是红的（231 条无标签），那是测量值，不是探针坏了。
- **`/memory` 裸命令**：字符数 / 上限（含百分比）、四节条目数、`stale N`（引用的文件在条目写入后被改过；
  只标不删，四态 fresh / stale / missing / unverifiable）、journal 行数与字节、备份数、归档会话数、
  `errors.log` 行数——每一项都能由文件系统复算。文档不是四节形状时写「无法解析」而不是 0；
  **不报**「上一次整理的结果」（该值没有持久化，编一个出来就是伪造证据）。

## 说明

- ② 由 `project-memory` 独占：idle / disposed 触发，`session/flush`
  等待进行中的调用；同一项目一次只跑一个整理 pass，版本去重避免重复写入。
- ② 的 pass 之后跟一条**清洗通道**（`src/project-memory/prune.ts`）：`*.memory-backup-*` 只留最新 3
  份、`memory-log-*.jsonl` 与 `memory.jsonl.*.tmp` 超 90 天、`errors.log` 超 1 MB（归档后原地截断到最新
  约 64000 字符的整行尾巴）、`skill-candidates/*.md` 超 60 天。**先写 `trash/<date>.tar`、读回磁盘字节逐
  成员核对，再删**；每次真的清理都往 `purge.log` 追加一行（`/memory prune` 预览不删也不写，`--apply` 才
  执行）。`session-logs/` 与活的 `memory.jsonl` 永不在候选里——时间线是审计线，Z2 的「被取代」「久未证
  实」两个触发都读它。
- ② 里有一段**机械写入**（`src/project-memory/todo.ts`）：`turn/end` 时读本会话的 `todos` 投影，把未完成项
  写成该会话文档 Open tasks 顶部的 `- [todo] …` 行（`in_progress` 标 `(in progress)` 的，`completed` 不写），
  其余条目与全文其余字节不动。**不调模型**，也不改 Summary / Key points。投影为 `null`（本轮没写 todo）
  时一行不写、上次的快照继续站着；只有空列表才清掉机械行。快照没变就不落盘，所以多数轮次没有 diff。
  整理 pass 用同一个函数接着维护这段（投影没有意见时沿用已存文档里的行），否则它在 `turn/end` 后几秒就会
  把刚写下的清单重写掉。写不下预算的项计入 `droppedItems` 并写 `errors.log`，不让下一次 pass 去裁模型
  写的条目。
- ③ 由 `project-autolearn` 独占：先读 `MEMORY.md` + `CONTEXT.md` + `INDEX.md`，模型可返回至多 3
  个待回读会话，插件从对应 `session.jsonl` 提取对话（忽略 `assistant/message.stream`
  等大负载、各截断 16KB）后二次调用。闸门时间戳持久化在 `.agents/memory/autolearn-state.json`，
  **重启后不会重复沉淀**；它记录的是**本次真正蒸馏的材料时间戳**（而不是调用时刻），
  所以整理恰好在同一 idle 写入的新记忆不会被当成“已沉淀”而漏掉。
  **自动**沉淀时项目里一个真实存档都没有就直接跳过（正式技能要两个、候选要一个，跑了也不会有产物，
  白花一次模型调用；`/autolearn` 显式强制仍会调用）；prompt 里带 `<existing-skills>`
  清单并禁止重名；已学习技能的正文**不再随每次提示词推送**，模型要用 `inspect_skill` 点名索取
  （最多 2 个），跟进轮才附上——**没展示过正文的已学习名字一律拒绝覆盖**
  （`body not shown this pass`）；回读前逐个校验 `session-logs/<id>/session.jsonl` 真实存在（模型幻觉出的 id
  会被丢弃，全部落空时按“无证据”处理）；输出上限按需自适应上调（受 `maxOutputTokens`
  约束）。正式技能需要至少两个**已验证**的存档会话做证据，只举一个会话的提案进 `skill-candidates/`
  等 `/autolearn approve`；已存在的技能不覆盖，含提示注入话术的 body
  一律拒绝。
- ④：**按项目停用自动交接**：`<项目>/.agents/memory/handoff-disabled` 存在时，该项目的自动交接整条链都不运行（`resolveHandoffGate` 直接返回 `undefined`，压力行也不注入），但 `/handoff` 与 `/handoff now` 照旧。profile 级 `handoffEnabled` 只能全关，这个标记让「一个工作区已有自己的交接（如 DS Bot），其他项目仍要自动交接」成为可能；判据在 `src/project-handoff/optout.ts`。
- ④：种子是**机械文本**——文件操作索引、逐字尾料（`handoffBudgetRecentTokens`）、归档指针
  （`session.jsonl` / `INDEX.md`）、未答问题与用户最后一次输入；`MEMORY.md` **不写进种子**，它由子会话自己的
  systemPrompt 注入。**不调用模型**（无摘要、无输出预算、无超时，见 `src/project-handoff/summary.ts` 自述），
  不依赖整理是否运行；交接失败退避 5 分钟；未答问题按 `handoffPendingQuestion` 处理——`wait`
  会把问题原文作为独立段落带进新会话（此前只跳过延后、问题实际会丢），
  并以该段落**取代**常规的“先做下一步”结尾。
  种子还会**可选地**带上上一会话的 Timeline 任务树摘要：从 `sessionProjections` 的 `timeline`
  投影读取实验性 Timeline 插件的 wire view，**不 import 它的包**；投影缺失、未注册或读失败时整段不写
  （读失败记一行 warn），交接照常。只带文本摘要（树/任务标题、状态、note、父子关系；上限 4 棵树、
  每棵 50 条、6000 字符，截断时报告省略数），由子会话用自己的 `timeline_*` 工具重建，**不迁移
  Timeline 状态**。固定提示要求子会话只核对当前判断依赖的磁盘事实（文件状态、版本号、哈希），
  信任上一轮已给出命令与退出码的结论，不重跑已通过的门禁；已验证结果见带入的消息。
  **用户自己的最后一次输入**会被单独带入，且不依赖 `handoffBudgetRecentTokens`：它既可能是用户手打
  的消息，也可能是 `ask_user_question` 的选择或自填答案（读 `answers[].selected` 与
  `answers[].custom` 两者）。它与“未答问题”段落**按位置取胜者**，只有更新的那一项进入续会话——所以
  用户刚答完的问题不会被当成“仍在等他回答”，而答案之后新问的问题也不会被旧答案顶掉。用户**跳过**的
  问题、以及 timed 模式返回的 `{"pending":true,…}` 都不算表态，不会被当成“用户说过的话”带入（上游
  `tool-ask-user` 的两种结果形状里只有 `answers` 是答案）。带入该段落时结尾改为「用户已经表态，不要
  再问一遍；若球在用户手上就说清在等什么」，正是为了拆掉“没有下一步就再问一次”那条指令。
  自动交接在**本会话还有未结束的后台子代理时延后**（枚举读 `subagents.listChildren()` 并取其中
  `mode: continuable` 的直接子会话：0.1.6 的分类行与 0.1.7-alpha.1 的裸目录行
  `{id, createdAt, mode, label}` 都带 `mode`，一次读取同时覆盖两个版本；**是否在跑读活体注册表**
  `agents.get(id)?.status === "running"`，**不能**读清单里的 `activity`——那个字段的含义是「Session store
  还持有这个子会话」，落定后仍驻留的 teammate 也会报 `running`，会把交接无限期挡住；上游 `list_agents`
  在同样位置重新判状态，并写明 “Report turn activity without exposing whether the child is loaded”。
  **读不懂的清单必须交回**会话日志扫描，而不是当成「没有在跑」：`diagnostic` 行、没有 `mode` 的行、查询失败、
  或拿不到 `agents` 服务都走日志，只有空清单才是「确实没有」。teammate 是同一个注册表里的
  **continuable 直接子会话**（`subagents.startContinuable` 建的，会写 `subagent/catalog`），所以正在跑的
  teammate 同样让自动交接延后。**手动 `/handoff now` 也受这条守卫约束**：交接会退休旧会话并取消其中在跑的
  子代理，所以有在跑的直接**拒绝并点名**——回执给出数量、子会话 id 与杠杆（先 `interrupt_agent`，或等它们
  落定后重试），且不创建任何子会话）：
  子代理落定会唤醒父会话并开启新一轮，此时交接会变成父子两个会话同时改同一个项目（本仓库 2026-09-16
  实际踩到过），所以等到没有在跑的子代理再交；**同一个失败还会从另一侧发生**——触发点是
  `turn/end`，但 harness 会在当前轮一关就立刻把队列里的用户消息开成下一轮，
  所以只要交接时队列里已经有消息，父会话在插件建子会话、写种子的那几秒里就已经在跑新一轮了（本仓库 2026-09-17
  实际踩到过：`turn/end` 与下一轮 `turn/start` 只差 4 毫秒，8.3
  秒后子会话被创建，父子同时改了同一处代码）。所以自动交接在**触发它的那个 `turn/end`
  之后本会话又开了新轮**时直接放弃（不算失败、不占失败退避、不写
  `errors.log`，只记一条限频服务端日志）。检查点有四处：建子会话前、建子会话后、
  **投递首条消息前**（创建子会话是 RPC、再带上权限与模型，这段窗口里开的新轮同样要拦）、
  以及**投递之后**（消息 RPC 本身也是窗口）。前两处还没创建任何东西，直接放弃；后两处子会话已存在，
  于是**撤销**而不是硬删（dsh 没有删除会话的 RPC）：未播种的——不播种、标题改成
  `handoff deferred · …`（不带切换标记，浏览器不会切过去）、并用
  `workspaceRegistry.archiveSession()` 归档掉，侧栏不会多出一个空会话（归档只隐藏不删除，客户端
  `uiWorkspace.unarchiveSession` 可以还原）；已播种的——先用 `sessionController.cancel()`
  撤销刚投递的那一轮，**取消成功才归档**，取消失败或运行时没有该调用就保持可见，
  免得把一个可能还在跑重复续接的会话藏起来。`HANDOFF.md` 放最后写，
  所以任何被放弃的尝试都不会在项目里留下文件。真正的交接**失败**（不是延后）保持可见，仍以
  `handoff failed · …` 留在列表里以便排查。这套守卫是**尽力而为**的：最后一次检查之后还剩一个
  `rename` RPC 的窗口，无法再收窄；下一次尝试照常。判定读的是会话日志里更晚的 `turn/start`，因为
  `turn/end` 提交时 driver 的 phase 仍是 `running`，读 `agent.status`
  无法区分“这一轮刚结束”和“已经在跑下一轮”；落在某次尝试进行中的 `turn/end`
  不会被丢掉，而是记下来、等这次尝试结束后**按它补评**（否则一次被吞掉的、真正空闲的 `turn/end`
  可能让该会话再也不交接；若这次尝试以失败告终，则补评先受 5 分钟失败退避约束，不会立刻重试）。手动
  `/handoff now` 不受**这条轮次落定**限制（它本身就在一轮里执行），但仍受上面的子代理守卫约束（有在跑的
  就拒绝并点名）。**自动**交接因“没有更早内容可移出”（`nothing-to-drop`）
  而跳过时写一条**限频的服务端日志**（约 10 分钟一次），并在 `/handoff status`
  的回执里报告**从何时起被跳过、以及原因**（同一个会话一旦重新有内容可移出，这条报告随即清除）——dsh
  没有 host 侧的通知服务，UI 里不会主动弹提示，`/handoff status`
  是唯一可见面；要看当时的上下文占用也用它，要强制移交用 `/handoff now`（手动路径的回执是可见的）。
  本会话的路由（provider/model）在本机解析不出来时，自动交接按失败退避重试，并把这件事写进**同一条上下文注入行**
  （模型转述给用户，不是客户端弹窗）；`/handoff status` 的回执同时点名该配对与适配器原话——不再只有
  `errors.log` 里的一行。
  没有可移出的更早消息时（空会话，或整段对话都落在 `handoffBudgetRecentTokens` 原文窗口内）直接拒绝，手动
  `/handoff now` 回一条错误说明而不是伪造一份摘要，并提示把 `/handoff budget recent` 调小：调到 `0` 会让整段
  对话进入「更早」一侧，交接可以进行，但子会话不带任何原文尾料（`continuationNothing`），只能读记忆与归档指针。
  交接**跟随对话语言**（`handoffLang`，含首条消息的引导语、给读者的说明与各段落标题）；
  重放中**上一轮交接提示会被替换成一行标记**，不再把陈旧的交接提示原样带进孙会话。
  带入的"最近对话原文"是把消息渲染成文本（`## user` / `## assistant` /
  `## tool result`，助手只调工具时是 `[tool: 名称]`）——dsh 的交接只能把文本投给子会话、
  不能重放结构化消息，所以这里是**渲染**而不是 pi 的**真消息重放**；
  **工具输出会一并带入**（每条截断 1500 字符，`textOf` 读 `tool-result`
  块），同一份渲染也是整理/沉淀的输入。新会话沿用父会话的 **agent
  preset**、**权限预设**与**当前模型/思考级别**（`sessionController.create` 既不接受 model
  也不接受权限：创建后先按 `permissionPresets.current(父会话)` 取预设并经服务的 `set(子会话, 预设)`
  写入沙箱模式与审批策略，再按父会话最后一次请求的路由调 `selectModel`，
  最后才投递首条消息——否则用户切到的"完全访问"到了子会话会退回"每个敏感操作都要问"；父会话是
  `custom` 组合、子会话尚未进入内存、或运行时没有这些服务时按原样创建，失败只记警告不影响交接），
  workspace 按 cwd **精确匹配**接入（匹配不到就只用 cwd 创建），首条消息里的存档指针是绝对路径、
  `HANDOFF.md` 里写仓库相对路径；浏览器端在标题出现时自动切换，
  但**当前会话输入框非空或正在提交时不抢**。新会话被标记后，**被替换的旧会话会被「退休」**：先停掉它
  仍在运行的工作，再归档掉。dsh 的交接是**分叉**（子会话是另一个会话），旧会话不结束就仍算「活动」，
  而工作区列表按活动度分组，于是它排在自己延续的上面——这正是用户报的「handoff 的新会话落在旧会话
  下面」。宿主没有「结束会话」的 RPC，`archiveSession` 是唯一等价物，且必须带 `stopActivity`：不带该
  标志时宿主对仍有运行中工作的会话直接**拒绝**归档；归档只隐藏，日志、归档产物与工作区位置都保留，
  客户端可还原。这一步受 `handoffRetireReplaced` 控制（默认开启；键见 README 的配置表）：关掉后旧会话留在列表里，其中在跑的子代理也不会被停，代价是它仍排在自己的续接会话上面。带 `stopActivity` 时宿主还会经 subagent 家族的 `workspace/session-stop`，把该会话**仍在
  运行的子代理后代**（含 teammate）逐个 `cancel`——所以被替换会话里在跑的子代理不会变成孤儿，反过来
  也意味着交接会中断它们手上的活。时机是重点：**自动档**触发时该会话已经落定，立即退休；**手动档 `/handoff now` 跑在
  自己那一轮里**，此时归档会停掉正在渲染回执的那一轮，所以排到该会话的 `turn/end` 再退休（一次性，
  `session/disposed` 丢掉标记）。pi 侧不需要对应处理：它的 handoff 走 `ctx.newSession()`，是**替换**
  而非分叉，旧会话随之结束。阈值 0.4 早于 dsh 内置压缩的
  0.8，两者可共存。
- ①②③④ 都只作用于顶层会话（`origin !== "subagent"`）：委派出来的子代理会话不归档、不整理、不沉淀、
  不交接（显式命令除外——`/session-log write` 与 `import` 是用户明确要求，仍可写子会话自己的目录与索引行）。
  各阶段的**异常**都写
  `.agents/memory/errors.log`，不打断会话（④ 的“交接延后”按设计不算异常，只记服务端日志）。
