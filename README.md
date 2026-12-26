# dsh-project-context

为 **DeepSeek Harness (dsh)** 提供项目级持久上下文：把 dsh 的事件流会话在项目内留档，
再依次蒸馏成记忆、上下文与技能，最后在上下文将满时交接给新会话。

当前版本 **`v0.5.0`**。

## 四个插件

| 阶段 | 插件（子路径） | 命令 | 自动档触发 | 产物 |
|---|---|---|---|---|
| ① 存档 | `project-context`（主入口） | `/context`、`/session-log` | 每轮 `turn/end` 追加；idle / disposed 落盘 | `session-logs/<id>/`、`INDEX.md` |
| ② 整理 | `project-memory` | `/memory`、`/memory update`、`/memory prune`（清理通道） | idle / disposed + 节流；真正跑了的整理 pass 之后追一次清洗（去重跳过的 pass 不追）；`turn/end` 把本会话 todo 的未完成项写进 Open tasks（快照不变不写） | `CONTEXT.md`、`MEMORY.md`；绑定了任务的会话写 `tasks/<slug>.md`（每轮注入）；`purge.log` 记录删除 |
| ③ 沉淀 | `project-autolearn` | `/autolearn` | 有新材料 + 轮数/间隔达标 + 至少一个已归档会话作证据 | `skills/<name>/SKILL.md`；证据不足写 `skill-candidates/` |
| ④ 交接 | `project-handoff` | `/handoff` | 越过阈值 + 无在跑后台子代理 + 无待答问题（仅 `defer` 模式挡）+ 有可丢弃的近端对话 | 新会话 + `HANDOFF.md` |

四个插件是同一包内的独立 cordis 插件，共用 `src/shared/` 的生命周期 helper；配置按卡分成四份
schema，共用值只由 `project-context` 发布。四个都只对顶层会话生效——委派出来的子代理会话不归档、
不整理、不沉淀、不交接。④ 交接后旧会话**默认被归档**（可关，见配置表的 `handoffRetireReplaced`）。

每轮注入按标题做渐进披露（`src/project-memory/injection.ts`）：`MEMORY.md` 只内联 `## Invariants`，
`## Project` / `## Pitfalls` / `## Index` 各留一行指针；`CONTEXT.md` 只内联 `## Key points`，
`## Summary` / `## Open tasks` 走指针；绑定任务的 `tasks/<slug>.md` 内联 `## Key points` 与
`## Open tasks`，只把 `## Summary` 缩成指针，路径指向任务文件。其余正文仍完整存在磁盘上，按指针
用 `read` 读取；指针块末尾保留「不确定先读再答」的指引，存储上限、日志、索引、归档、整理与交接不变。

## 安装

```bash
cd <这个仓库> && pnpm install && pnpm build
dsh plugin --profile web add /path/to/dsh-project-context   # 自动应用包内 cordis.patch.yml
dsh --profile web --dump-config | grep -A3 project-         # 验证
```

仓库带着构建产物（`lib/` 纳入跟踪），`pnpm build` 只在你要改 `src/`/`client/` 时才需要（见
[docs/development.md](./docs/development.md)）。

卸载：`dsh plugin --profile web remove dsh-project-context`。

## 命令

| 命令 | 行为 |
|---|---|
| `/context` | 显示 CONTEXT.md、会话日志与索引路径，以及本会话绑定的任务 |
| `/context find <query>` | 只读检索 `.agents/memory`：记忆条目、CONTEXT.md、任务文档、每个会话的元数据，以及最近 20 个会话的 `HANDOFF.md` / `session.jsonl`（按事件正文投影，行号取 JSONL 行）；输出 Top 8（同一文档最多 3 条），带 `path:line` 与原文行。排序＝整串 > 全词 > 任一词，同分新到旧；英文按词边界（`cat` 不命中 `catalog`），中文按相邻 bigram 兜底。不调模型、不建索引、不写盘 |
| `/context export [--write]` | 打印 `AGENTS.md` 兼容的四节摘要（Project / Invariants / Pitfalls + 指针）；`--write` 只写 `.agents/memory/EXPORT.md`，**永不改项目自己的 `AGENTS.md`**；同一份记忆重复导出字节稳定 |
| `/context task` | 列出任务（slug / 状态 / 标题 / 绑定会话数 / 未完成 todo 数 / 最近活动）；`/context task <slug>` 绑定；`new` 新建并绑定；`none` 解绑；`archive` / `activate` 改状态 |
| `/memory update` | 立即整理一次（②）：更新 MEMORY.md 与 CONTEXT.md；回执按实际结果区分已更新 / 被截断 / 无新内容 / 被去重 / 失败，并报告本次提升进核心 / 降级到档案的条目数（v1 操作日志下） |
| `/memory find <关键词>` | 只读：搜核心与档案两份视图，按标题与正文匹配排序，打印前 5 条（层 · 段 · id · 标题）与总数；目录缺失、过期或记忆日志不可读时各有具名回执 |
| `/memory show <id>` | 只读：按 id 打印核心或档案条目的层、段、id 与完整正文；旧 id 先经别名表解析 |
| `/memory retire <id>` | 把核心或档案条目移出并记墓碑；档案条目写一条 `retire` 操作，核心渲染不变 |
| `/session-log` | 只读：显示会话日志目录与索引路径，并提示用 `/session-log write` 立即写出 |
| `/session-log write` | 立即写出当前会话 JSONL + Markdown（并刷新索引） |
| `/session-log import <path…>` | 回填导入历史档案（zip/jsonl/目录，幂等、无模型调用） |
| `/session-log tree` | 只读：把 `session-logs/<id>/meta.json` 的 `parentId` 读成缩进树（交接链），标 `kind`、日期、标题、任务与「父会话不在存档」；子代理档案不计入，行数上限 500 |
| `/memory` | 显示项目记忆的状态：字符数 / 上限（含百分比）、四节条目数（文档不是四节形状时明说「无法解析」而不是报 0）、`stale N`（引用的文件在条目写入后被改过；只标不删，四态 fresh / stale / missing / unverifiable）、journal 行数与字节、备份数、归档会话数、`errors.log` 行数；capped / damaged / poisoned / unreadable 的警告原样保留 |
| `/memory prune` | 预览清洗通道将删什么（不删、不写日志）；`/memory prune --apply` 先归档到 `trash/<date>.tar` 再删，并追加一行 `purge.log` |
| `/memory reconcile` | 只读：按七态判定列出引用的文件已变化或消失的条目；`--accept <id>` 只对非退役态写确认（退役态由整理 pass 移出，不在此确认） |
| `/autolearn` | 立即沉淀技能（③）；证据不足时按索引回读 `session.jsonl`；`list` / `approve <name>` / `reject <name>`。采纳后 `SKILL.md` 带 `derived_from: autolearn` 与被核对的 session id（frontmatter，可选）；`list` 与采纳回执显示证据条数与 id 前缀，并机械比对关键 token（反引号词 / 路径 / 命令）与既有技能、`MEMORY.md` 的重叠 |
| `/handoff` | 立即交接：把逐字尾料、文件清单、未答问题或用户最后一次输入带进新会话继续（**不调用模型生成摘要**）。新会话第一条消息里有一段**给用户的说明**：带过来多少条消息 / 多少 token / 几个文件、更早有多少条留在了归档、归档路径，以及旧会话从哪打开——交接不再是一次静默换会话 |
| `/handoff status` | 显示开关、阈值、当前上下文占用与保留量；**手动设定的阈值被护栏压掉**时点名被覆盖的值与压住它的护栏（质量膝 / 容量 / 安全边际）；自动交接因“没有更早内容可移出”被跳过时，一并报告**从何时起被跳过**与原因（重新可移出即清除）；本会话路由（provider/model）无法解析时，回执点名该配对与适配器原话，而不是抛错；另报宿主压缩历史（次数 / 摘要与 prune 分计 / 最近回收 token / 是否失败），以及本进程刚做的交接**种子的三个数字**（尾料消息数、文件数、未答问题处置） |
| `/handoff on` / `off` | 开关自动交接 |
| `/handoff threshold auto` / `threshold 0.4` / `threshold 60%` / `threshold 400k` | 切自适应；给窗口比例或绝对 token 数则切固定阈值 —— 三种拼写写进同一个键 `handoffThreshold`（`40` / `40%` 是比例，`400k` / `400000` 是 token 数）。绝对数超过窗口容量 `W − 4000` 时截断并在回执里写明；低于物理下限时拒绝，建议沿用你当前的写法。裸 `auto` 与裸比例已退役，不再生效 |
| `/handoff budget summary 64k` / `budget recent 20k` | 目标请求量（只用于回执，不移动触发点）/ 逐字保留的近端对话（`budget recent 0` = 不带尾料）；summary 被护栏压掉时 `/handoff status` 点名 |
| `/handoff pending defer\|wait` | 未答问题时：延后交接 / 照常交接并把问题带进新会话 |
| `/handoff lang auto\|zh\|en` | 交接语言：自动判定或固定中文 / 英文 |

## 右栏「项目面板」

侧栏右栏的引导页里有一页「项目面板」（也可以从一个标签页打开）：列出本项目 `.agents/memory/MEMORY.md`
的记忆条目（按 `##` 分段、行尾 `（id）` 取 id，标题优先取 `index.json`）、`.agents/skills/*/SKILL.md`
的技能（frontmatter 的 `name` / `description`，带 `autolearn-generated` 的标「自动学习」）与
`.agents/memory/tasks/*.md` 的任务。每条记忆可以打「质疑」或「待退休」并写一句理由。

- 页面**只读**：它不写 `.agents/` 下任何文件，也不调用模型。
- 决定存在本机浏览器 `localStorage`（键 `dsh-local-project-panel:marks:v1:<项目根>`），换项目各自独立；
  页脚的「导出清单」把全部决定导出成一段可直接粘给智能体的文本，措辞按本项目自己的口径：
  「质疑」对应 `/memory doubt <id>`，「待退休」对应按退休流程移出并留墓碑。
- 数据经产品自带的 `remote.workspaceFiles`（文件预览用的同一个只读 Remote）读取；该服务不可用时页面
  明说，不会静默空白。

## 写入的文件

```
<project>/.agents/
├── skills/<name>/SKILL.md        # ③ 沉淀出的项目技能 + 手写入口技能（description 常驻，body 按需加载）
└── memory/
    ├── MEMORY.md                 # ② 长期记忆（由 journal 折叠渲染，可手改）
    ├── MEMORY.archive.md         # ② 档案视图渲染（不进提示；v1 写入重建，可删可重建）
    ├── CONTEXT.md                # ② 工作态：摘要 / 关键点 / open tasks
    ├── HANDOFF.md                # ④ 最近一次交接
    ├── memory.jsonl              # ② 记忆权威日志（append-only）
    ├── tasks/<slug>.md           # ② 绑定任务的上下文（每轮注入）
    ├── session-logs/<id>/        # ① 会话存档（session.jsonl；session.md 按需渲染）+ INDEX.md
    └── errors.log                # 各阶段异常（脱敏、轮换）
```

完整布局（锁、备份、`autolearn-state.json`、候选、journal 轮转）与 `journal` → `MEMORY.md` 的
派生关系：见 [docs/architecture.md](./docs/architecture.md)。

## 配置

设置卡片（Settings → Plugins → `dsh-project-context`）编辑，host 侧实时生效；值写进当前 profile 的
设置 patch 文档。

| 键 | 默认 | 一句话 |
|---|---|---|
| `archiveEnabled` | `true` | 关掉后不再自动写会话存档与索引（`/session-log write` 仍可用） |
| `sessionSettledDays` | `7` | 会话日志判 `settled` 而非 `live` 的天数，也是 `abandoned` 的判据与交接日志扫描门槛（1–365） |
| `taskMode` | `assisted` | 谁能建任务、谁能改状态：`assisted` / `delegated` / `manual` |
| `memoryEnabled` | `true` | 关掉后不再自动整理（命令仍可用） |
| `consolidateTurns` | `6` | 新增用户消息数达标后在 idle 整理 |
| `consolidateIntervalMs` | `300000` | 自动整理最小间隔 |
| `forceDedupeMs` | `15000` | 强制调用去重窗口 |
| `autolearnEnabled` | `true` | 关掉后不再自动沉淀（命令仍可用） |
| `autolearnExpireSkills` | `true` | 把 `expired` 技能移到 `.agents/memory/expired-skills/`（移动而非删除）；关掉则留在 `skills/` 继续服役 |
| `autolearnTurns` | `20` | 累计用户消息数阈值 |
| `autolearnIntervalMs` | `1800000` | 自动沉淀最小间隔 |
| `maxTokens` | `8192` | 辅助调用起始输出上限（整理会按需上调） |
| `maxOutputTokens` | `32768` | 自适应上调的边界，也压住整理重试 |
| `maxMemoryChars` | `40000` | 记忆文档字符上限；超限按行截断并标记 |
| `coreChars` | `16000` | 操作日志 v1 核心视图的渲染、校验与注入上限（4000–200000）；档案视图不设渲染上限 |
| `provider` / `model` | 空 | 辅助调用路由覆盖，须成对设置 |
| `handoffEnabled` | `true` | 关掉后不再自动交接；`/handoff` 仍可用 |
| `handoff-disabled`（项目标记） | 无 | 在 `<项目>/.agents/memory/handoff-disabled` 放一个文件（内容随意）即**只对本项目**停用自动交接与越线提示，其他项目照旧；手动 `/handoff` 不受影响，`/handoff status` 会点名它。适合该项目已有自己的交接机制（如 DS Bot 的 handoff）时使用 |
| `handoffThreshold` | `auto` | 触发点在哪，三种拼写同一个键：`auto`（护栏取小）、窗口比例（`0.1`–`0.95`，也接受 `40` / `40%`）、绝对 token 数（`400k` / `400000`）。`/handoff threshold` 与设置卡片写的是它；超过窗口容量 `W − 4000` 时截断并在回执里写明 |
| `handoffBudgetSummaryTokens` | `64000` | 自适应模式下**只用于回执**的目标量（8000–200000） |
| `handoffBudgetRecentTokens` | `20000` | 逐字带入新会话的最近对话（0 = 不带；0–200000） |
| `handoffPendingQuestion` | `defer` | 未答问题时：`defer` 等回答，`wait` 带进新会话 |
| `handoffLang` | `auto` | 交接语言：`auto` / `zh` / `en` |
| `handoffRetireReplaced` | `true` | 交接后归档旧会话；关掉则两个会话都留在列表里 |

每个键的完整语义（取值边界、哪种模式读它、回执怎么报、卡片为什么这样显示）：
见 [docs/settings.md](./docs/settings.md)。

## 行为与边界

- 手动 `/handoff` 不受 `handoffEnabled`、`handoffThreshold` 与阈值门控；但它仍会拒绝三种情形并点名：
  本会话已有交接在跑、本 profile 没有会话控制器、还有后台子代理在跑（交接会退休本会话并取消它们）。
- `archiveEnabled: false` 时不自动写会话存档与索引（`/session-log write` 是文档化的逃生口）。唯一例外：
  自动交接仍会为新会话写一行 `session-logs/<child>/meta.json`，那是交接链的身份，不是存档。
- 自动交接只在 `turn/end` 评估、没有定时器；有后台子代理在跑时**延后**，手动 `/handoff now` 则
  **拒绝并点名**。
- **压缩归宿主，交接归本插件**：压缩由 dsh 自带，本插件只读报出；想让它先压缩，把 `handoffThreshold` 设成 `0.8` / `800k`（代价与阈值交叉点见 [docs/compaction-vs-handoff.md](./docs/compaction-vs-handoff.md)）。
- 各阶段的闸门、产物与理由：见 [docs/behavior.md](./docs/behavior.md)。
- 改 `src/` 后要 `pnpm build` **并重启承载插件的那个 host**；只看提交或构建时间不能判定已生效，
  要对进程启动时间。
- 改 `client/` 只需 `pnpm build`：运行中的 host 经 client HMR 换版，刷新页面即可。

## 常见问题

- **交接后旧会话不见了？** ④ 默认把被替换的会话归档（只隐藏、不删除，也不影响日志与工作区位置）。
  侧栏视图选项切到「全部对话（显示已归档）」→ 右键「取消归档」；想从此保留，把
  `handoffRetireReplaced` 关掉。
- **记忆没更新？** `/memory` 看状态。两种成因分开报：`N whole entry(ies) were dropped from M
  section(s) because the memory document reached its character cap` = 文档太大、须压缩；
  `cut off by the model output limit` = 输出被上限截断，
  此时调大 `maxMemoryChars` 只会更糟。
- **卡片上改了没反应？** 先确认改的是哪一张卡：配置按卡分成四份 schema，`project-context`（共用值 /
  归档）、`project-memory`（整理）、`project-autolearn`（沉淀）、`project-handoff`（交接）各一张；
  改 host 侧要重启。
- **探针连不上？** 桌面 host 的端口每次重启都变（如 33647 → 38961），探针必须传当前 `--url`。

## 更新日志

见 [CHANGELOG.md](./CHANGELOG.md)。

## 致谢

本包的若干机制来自对同族与外部项目的学习；代码均为本仓库独立实现。

- **pi-project-context**：同族项目，长期互相对照；批次 J、Q、R、T1/T2、U 等机制与其踩过的坑来自它。
  逐提交裁定见 [upstream-pi-triage](./docs/upstream-pi-triage.md)，三者对照见
  [sibling-repos](./docs/sibling-repos.md)。
- **AOCI / AOCI-CODE**（AI-Oriented Cognition Infrastructure；arXiv `2605.02421`，仓库
  [`aoci-spec/aoci-code`](https://github.com/aoci-spec/aoci-code)，许可 FSL-1.1-MIT）：只借鉴思路，
  **没有复制代码，也没有作为运行依赖引入**。调研与分域裁定见
  [research/2026-11-19-aoci.md](./docs/research/2026-11-19-aoci.md)。已采纳三条：派生/权威标记
  （`/context export` 与 `/memory` 回执里的「派生视图，权威是 journal」）、交付证明（交接种子里的
  `- handoff-seed: <12 hex>` 身份哈希，见 CHANGELOG 未发布段）与漂移分类词汇
  （Missing / Orphan / Stale / Unbaselined，落在 `/session-log status` 与技能核；当初「本仓库没有
  INDEX 对账报告面」的裁定是对的，所以这一笔是先把报告面建出来再换词）。只借词汇，不借代码。
- **dsh-auto-continue**（MIT，Copyright (c) 2025 HsiangNianian）：早期卡片外壳与 store 探测层曾改编自
  它，改用平台组件后这两处已删除；原始声明保留在下一节末尾。

## 许可证

MIT © 2026 呼啸山庄 (P02-1010751281)，见 [LICENSE](./LICENSE)。

设置卡片按官方设置页（`@deepseek-ai/dsh-client-ui-settings-*` 各卡片）的写法组装：槽位注册 +
平台表单模型 + 平台控件。早期版本的卡片外壳与 store 探测层曾改编自
[dsh-auto-continue](https://github.com/HsiangNianian/dsh-auto-continue)（MIT，Copyright (c) 2025
HsiangNianian），这两处在改用平台组件后已删除。
