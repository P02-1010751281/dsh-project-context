# 配置详解

设置命名空间、卡片语义与每个键的完整说明（取值边界、哪种模式读它、回执怎么报）。
键的默认值速查表见 [README](../README.md#配置)。

## 配置

Settings → Plugins → 已安装列表里的 **`dsh-project-context`** 一行，打开后是四张卡
（共用 / 整理 / 沉淀 / 交接，共 23 个键），没有页签；辅助模型路由在共用那张卡上。host 侧实时生效。
卡片挂在插件页的 `plugins.bundle.config` 槽位、键为 bundle 包名 `dsh-project-context`（该槽位按包名分派；
`plugins.item` 归**官方插件**卡片），经宿主的 `configForms` 服务读写本命名空间，并由 `whileServed`
门控——profile 没装 host 半时页面上不会留下痕迹。

卡片本身**不是自绘的**：框架、保存按钮、文本/数字行、只读与未加载提示都来自平台的
`@deepseek-ai/dsh-client-ui-primitives`（`SettingsForm` / `SettingsValueField` / `Switch` / `Pill` /
`Tag` / `Button`），暂存写入用平台的 `SettingsFormModel`，本仓库只提供一张**字段表**
（`client/card-fields.ts`：spec + 投影 + 渲染行三者共同的唯一来源，行数与 host schema **逐键相等**，由 `test/settings-form.test.mjs` 钉住）和一份**纯几何、零颜色**
的排版样式表。因此保存语义也是平台的：一次**原子** `mutate`（带 revision fence）、Host 拒绝时保留草稿，
**离开页面即丢弃草稿**——所以卡片上没有「放弃」按钮（与官方设置页一致）。

命名空间就是 **Loader 条目 id**：dsh 0.1.7-rc.2 起，设置表单由**归属插件模块导出的
`Config` schema 投影**而来（`SettingsForms.schema(entry)` 读 `entry.fiber.runtime.Config`），
不再有 `settings.register` / `installSection` 这类运行时注册 API。所以每个入口把**自己那张卡**的 schema 作为 `Config` 导出，四张卡各有自己的 Loader 条目
（`project-context` / `project-memory` / `project-autolearn` / `project-handoff`），base 层是各自条目的 `config:`；
共用十键（`SHARED_KEYS`）只由 `project-context` 发布，其余入口在 `start.ts` 里合并读取；四张卡合计 23 个键。放错卡的键由严格子集解析器抛错。

**新增字段必须带 volatile 标记**（`.extra("volatile", true)`，见 `src/shared/settings.ts`）：
`describe()` 用 `volatileForm()` 过滤，一份没有该标记的 schema 会让**整个条目**从被服务命名空间里
消失，卡片随之无错误、无日志地不渲染（`test/settings-form.test.mjs` 逐个字段钉住这条）。标记同时让
这些字段以**活引用**交给插件，所以 `resolvePluginConfig` 会按 cosmokit 的共享协议解引用，而共享设置
是**读取器**而非快照——loader 对只改 volatile 字段的写入是原地提交引用、不重启条目。

设置值写在**当前 profile 的 patch 文档**里（`SettingsForms.documentPath`），不再是
`~/.dsh/settings.yaml`：rc.2 在 Loader 安定后把该文件里的旧段一次性导入 profile（文件改名为
`settings.yaml.imported`），既有配置因此自动接续。面板未覆盖的字段回落到 profile 配置，再回落到默认值。

| 字段 | 默认 | 说明 |
|---|---|---|
| `archiveEnabled` | `true` | 关掉后不再自动写会话存档与索引（`/session-log write` 仍可用） |
| `sessionSettledDays` | `7` | 会话日志判 `settled` 而非 `live` 的天数（1–365）；同一个数也是 `abandoned` 的判据与交接日志扫描门槛，判定与扫描因此不各用一条线 |
| `memoryEnabled` | `true` | 关掉后不再自动整理（命令仍可用） |
| `consolidateTurns` | `6` | 较上次整理新增的用户消息数达到后在 idle 触发 |
| `consolidateIntervalMs` | `300000` | 自动整理最小间隔 |
| `forceDedupeMs` | `15000` | 强制调用去重窗口 |
| `autolearnEnabled` | `true` | 关掉后不再自动沉淀技能（命令仍可用） |
| `autolearnExpireSkills` | `true` | 把 `expired` 状态的技能移出服役（移到 `.agents/memory/expired-skills/`，移动而非删除）。默认开启：它与「要不要花模型调用沉淀」解耦，关掉沉淀时另有一条不做模型调用的只移出路径 |
| `autolearnTurns` | `20` | 自上次沉淀累计的用户消息数阈值 |
| `autolearnIntervalMs` | `1800000` | 自动沉淀最小间隔；仅在有新 MEMORY/CONTEXT 内容时执行 |
| `maxTokens` | `8192` | 辅助模型调用的起始输出上限；整理会按「记忆+上下文需回吐的 token 数」自适应上调 |
| `maxOutputTokens` | `32768` | 自适应上调的边界（≥256）：输入很大时把单次输出上限往它上调。它是**自适应上调的边界**而不是绝对天花板：`maxTokens` 更大时以 `maxTokens` 为准；若适配器自己给出更小的模型上限，则以模型上限为准。整理的重试会额外预留 `max(4096, 上一回复的 reasoning tokens)` 的输出余量（`RETRY_OUTPUT_HEADROOM_TOKENS`），余量受该边界约束；装不下两份文档时重试不发（`fit-capped-refused`） |
| `maxMemoryChars` | `40000` | **旧式整篇文档**（legacy journal / 尚未写 v1 操作日志）的字符上限（4000–200000），读写同一把尺：写入前按它生效（超限**按行边界**截断并写入 `_[memory truncated at <limit> characters: <dropped> dropped]_` 标记），注入与整理 pass 的读入在 legacy 存储上也都用它。因此把它降到当前文档长度**以下**不是压缩而是砍尾部：头部保留、整节消失（文档顺序是 Project → Invariants → Pitfalls → Index，先没的是 Pitfalls 与 Index）。**被截断的视图不会被写回**：整理 pass 在模型调用前就拒绝（状态 `read-capped-refused`，`errors.log` 记下隐藏了多少字符，两个产物都不落盘），否则一次「照抄所见」的回复就会把尾部整段删掉——实测 6482 字符的文档在 cap 4000 下会变成 3983 字符、Pitfalls 与 Index 消失，而 tier C 看不见（它拿回复和写上限比，回复装得下）。`CONTEXT.md` 同理（`MAX_CONTEXT_CHARS` 32000 的读上限）。要缩小窗口占用，先把手写文档压到目标尺寸，再把 cap 降到不小于新文档。调大它同时抬高每轮注入量与整理输出需求——整理被「模型输出上限」截断时，调大这个值只会更糟。v1 操作日志的核心视图改用 `coreChars`（见下） |
| `coreChars` | `16000` | 操作日志 v1 核心视图的字符预算（4000–200000）：v1 的批量校验、核心渲染（`MEMORY.md`）与每轮注入都按它计算；档案视图不按任何渲染 cap 渲染。超预算的批量被整批拒绝（`lossy-refused`，回执点名 `coreChars`）；整理提示词因此把 `demote` 条目到档案作为腾空间的出口，仍成立的条目不必退役。legacy 存储不受它影响。档案文档只以一行指针进入提示，不注入正文 |
| `taskMode` | `assisted` | 谁可以造任务、谁可以改状态。`assisted`：`/context task <slug> new` 才建（裸 slug 被拒并点名 `new`），`lastSeen` 超过 30 天自动 dormant，归档要显式命令。`delegated`：裸 slug 即建，且超过 90 天自动 archived。`manual`：只有命令能建、能改，状态完全不按年龄派生。`archived` 的任务不注入也不被整理 pass 写入（否则一次 pass 刷新 `lastSeen` 就会把它复活）；"模型可以提议"这半没有通道（本包不注册工具），所以确认门槛放在命令上 |
| `provider` / `model` | 空 | 辅助调用路由覆盖；默认用 agent 最近一次请求的路由 |
| `handoffEnabled` | `true` | 关掉后不再自动交接（含交接子会话标题的事后改名），`/handoff` 仍可用 |
| `<项目>/.agents/memory/handoff-disabled`（标记文件，不是配置键） | 无 | 文件**存在**即只对该项目停用自动交接与越线提示（`src/project-handoff/optout.ts`）；内容被忽略，可写一句原因。按项目根解析（`getProjectRootSync`），子目录里开的会话同样命中；手动 `/handoff` / `/handoff now` 不受影响；`/handoff status` 有一行点名该文件。用于「profile 里别的项目还要自动交接，但某个工作区已有自己的交接机制」 |
| `handoffThreshold` | `auto` | 触发点在哪，三种拼写写进同一个键：`auto` 由**护栏**决定（质量层 `autoCompactTokenLimit ?? knee(window)`——宿主目前只暴露 `contextWindow`，故恒回退膝曲线——与可用窗口取小，基线/保留量只决定可行性下限）；窗口比例（`0.1`–`0.95`，也接受 `40` / `40%`）；绝对 token 数（`400k` / `400000`，≥1）。消歧用合法区间本身而不是新语法：裸数字 ≤ 95 只能是比例（`5` 仍是越界比例，不会变成 5 token），> 95 只能是 token 数；`%` 恒为比例、`k` 恒为千。绝对数超过窗口容量 `W − 4000` 时**截断并在回执里写明**（`400000 tokens (capped to 96000)`）；低于物理下限（`overhead + handoffBudgetRecentTokens + 8000`）时**拒绝**，建议沿用当前写法。卡片只有一行文本控件（`kind: threshold`），三种拼写在本机折叠成规范值，越界草稿直接拒（保存按钮置灰）；`/handoff status` 回执写 `fixed ratio 40%` 或 `fixed threshold N tokens` |
| `handoffBudgetSummaryTokens` | `64000` | 自适应模式下**只用于回执**的目标请求量（8000–200000）：`/handoff status` 用它判断并点名「目标没被完整采纳」，它不移动触发点，也不产生任何模型调用。触发点由护栏决定，被压掉时点名被覆盖的值与压住它的那条护栏，不静默。任何模式都显示——它是 `/handoff budget summary` 在任一模式都能写的预算，不是另一模式的触发器，固定模式里只是暂时不生效；越界或非整数草稿在卡片上直接拒掉 |
| `handoffBudgetRecentTokens` | `20000` | 最近对话原文带入新会话（0–200000，0 = 不带原文尾料，只靠记忆与归档指针；卡片按同一区间本机校验，越界或非整数草稿直接拒掉）。切点按**消息**而不是按轮，且至少要保留一条消息，所以实际带入量最多比它多一条消息（每条渲染后 ≤ 4000 字符）。**用户自己的最后一次输入**另有一段独立带入（见 ④），不受该值影响 |
| `handoffLang` | `auto` | 交接语言：`auto` 按对话判定（CJK≥2 → zh；纯拉丁≥20 字母 → en；否则沿用上一条交接提示的语言，兜底 en），也可固定 `zh` / `en` |
| `handoffPendingQuestion` | `defer` | 最后一条助手消息是未答问题时：`defer` 让**自动**交接等回答（手动 `/handoff` 始终执行），`wait` 照常交接并把问题作为独立段落带进新会话，且该段落取代常规的「先做下一步」结尾（= pi 侧 `handoffGuard: wait`） |
| `handoffRetireReplaced` | `true` | 交接成功后把被替换的旧会话「退休」：先停掉其中仍在跑的工作，再调 `workspaceRegistry.archiveSession(…, {stopActivity: true})` 把它从侧栏隐藏（只隐藏不删除，客户端「取消归档」可还原）。默认开启的原因：交接是**分叉**，旧会话不结束就仍算活动，会排在自己的续接会话上面。关闭后两个会话都留在列表里、旧会话里的工作也不会被停——`stopActivity` 只为让归档生效，没有归档就没有可停的东西 |

## 小窗口（64K / 128K）

窗口大小不改变任何字符上限——`maxMemoryChars`、`MAX_CONTEXT_CHARS`、`MAX_CONVERSATION_CHARS`
都是绝对量，两份文档每轮无条件注入。窗口只改变交接阈值，代数两条：

- `capacity = W − 16384 − 4000`（窗口预留 + 安全余量）
- `floor = overhead + handoffBudgetRecentTokens + 8000`（`overhead` 是 harness 报的信封，即注入的文档加系统提示与工具面）
- 可行 ⟺ `floor ≤ capacity`，阈值 = `min(knee(W), capacity)`

`knee(W) ≥ W` 对 128K 及以下的窗口恒成立（膝曲线在 157K 以下不压缩），所以**小窗口上质量层永远不是约束**：
够大时容量项恒为 84%（阈值与 `keep`、与文档大小都无关），不够时 `floor` 越界、自动交接整个不可用。
想要更早的触发点只有把触发点写成固定值（`/handoff threshold <比例|token 数>`）一条路。

第二个约束来自整理 pass 自己的请求：它 = 文档 + 它重发的 `<recent-conversation>`
（上限 `MAX_CONVERSATION_CHARS`，不可配置）+ 回吐预算，而 `fitMemoryInput` 只按前一半做适配，
所以会话长起来之后 pass 自己会撞窗。压 `maxOutputTokens` 不是解——ceiling 一压，
`fitMemoryInput` 就改成头尾各剪一刀，是有损的。真正的杠杆是把两份文档压小。

还有两点容易被当成硬限：

- 这里的窗口是**声明值**（设置 → 模型 → 每行的「上下文窗口」，落盘在 `~/.dsh/settings.yaml` 的
  `contextWindow`），不是请求侧的硬限。声明得比真实窗口小不会让请求变小，只会改变上面这两套决策：
  真实窗口 1M 却声明 64K 时，请求照旧放得下，于是等于什么都没限住，只是把插件和压缩都按 64K 来算。
- 声明窗口不只影响本插件：宿主的压缩插件默认 `headroomTokens: 65536`，压力预算 =
  `W − 保留输出 − headroomTokens`，所以任何 ≤ 65536 的声明都会让这条预算算成非正数并抛
  `TargetPressureConfigError`（提示「configure a larger adapter model contextWindow」或调小 headroom）。
  真要在 64K 上跑，这个 headroom 得一起降。

各尺寸的现账用 `node .agents/evidence/2026-11-06-small-window-presets/measure.mjs` 直接跑
（那份目录的 README 里有一份 2026-11-06 的快照）。
