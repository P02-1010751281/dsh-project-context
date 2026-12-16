# Batch AD 规格：记忆机制的三个预算（核心 / 档案 / 操作日志）

> 事实快照：2026-11-30T23:20+08:00（Asia/Shanghai）。所有字符数、注入量与上限都是当天现测，引用前重读。
> 状态：**待裁定**。本文只写诊断与提案，没有 `src/`、`client/`、`lib/`、`test/` 或 profile 的改动。
> 第一轮独立评审已并入（§8）；评审者指出两处必须改的判断，已改在 §2 与 §3。
> 现有设计文档：[retrieval-index-design.md](./retrieval-index-design.md)（检索层 A+B）、
> [memory-rewrite-loss-gate-spec.md](./memory-rewrite-loss-gate-spec.md)（整篇重写损失闸）。

## 0 结论速查

1. 用户的判断成立：**只要「整个库进入整理输入、每个 pass 整篇重写」这条不变，上限就会被吃满**。实测一天净增 10,485 字符（含一次补回）；上限自 10-04 起已抬六次（32K→60K），每次数日内吃满。
2. 根因是**写路径的形状**：每 pass 把整份记忆读进来、再把整份经工具调用吐回去；`maxMemoryChars` 只把这个代价压进一个数字（它同时是渲染上限与读上限），而输出预算是另一道独立的门——`fitMemoryInput（consolidate.ts）` 在装不下两份文档时整次拒跑。三笔预算（注入/写入/存储）不是被一个键"规定"，而是被同一条重写路径绑在一起。
3. 提议：**append-only 操作日志是唯一权威，核心与档案都是它的确定性派生视图**；每 pass 提交一批操作，整批原子生效或整体拒绝；核心有硬注入预算，存储不设语义上限（靠条目校验与日志轮转管）。
4. 写路径从「整篇重吐」改为「增量操作」（add / replace / merge / retire / promote / demote），每 pass 输出 ∝ 新事实，与库大小无关。判据：**加一条事实不再需要腾出一条**。
5. 注入保持跨轮稳定（不做按请求选择），否则前缀缓存每轮失效；这排除了「按当前对话检索注入」这条看似聪明的路。
6. 批次顺序改了：**AD0 先冻结数据模型与迁移/拒绝语义**，再 AD1（操作日志与原子批次）、AD2（档案读取路径）、AD3（核心/档案与两个预算）、AD4（提示词与升降级规则）。理由见 §5 与 §8。

## 1 实测事实

| 项 | 读数 | 来源 |
|---|---|---|
| `MEMORY.md` | 59,810 字符 / 上限 60,000（余量 190） | 离线探针 `loadMemory` 折叠结果，`fileEqualsFolded: true` |
| 每请求注入 | 44,292（MEMORY 内联段）+ 5,054（CONTEXT）+ 90（目录行）= **49,436 字符 ≈ 12,359 token**（仓库口径字符/4；中文实际更高） | `buildMemoryInjection` / `buildContextInjection` / `retrievalLineSync` 现跑 |
| 11-30 增长 | 10:04 `4532072` 49,325 → 20:33 `4200839` 59,810，**+10,485**（含 14:18 `1817aef` 补回 3,161，所以是净增，不是常速） | `git show <sha>:.agents/memory/MEMORY.md \| wc -m` |
| 上限史 | 32,000（10-04）→ 40,000 → 45,000（11-07）→ 52,000（11-21）→ 54,000（11-24）→ 60,000（11-30） | 记忆条目 `1e1`；值在 profile 的 `cordis.patch.yml`，不在本仓 git 里 |
| 输出预算 | `maxOutputTokens` 49,152（卡片可见）；库默认 32,768 | `src/shared/config.ts` + 两个 profile |
| 硬上限 | `MAX_MEMORY_CHARS_LIMIT` 200,000 | `src/shared/limits.ts:13` |
| 拒跑证据 | 2026-11-21 两行：`the 32768-token output budget cannot hold both stored documents, so 82 / 381 character(s) … would have been hidden` | `.agents/memory/errors.log` |

按当前速率（单 pass 0.9–2.7K），60,000 是一次 pass 的距离；抬到 200,000 约两周——而且 200,000 字符按仓库自己的 /4 口径就是 50,000 token，已经超过 49,152 的输出预算，模型一次吐不出来。**抬上限在输出这一侧先到顶，到不了 200,000。**

## 2 根因：重写路径把三笔预算绑在一起

| 预算 | 现在由谁承担 | 真实约束 |
|---|---|---|
| 注入 | `maxMemoryChars`（Invariants/Pitfalls 整段内联；Project/Index 已是指针） | 每请求的提示成本；与库大小无关，应该是一个**硬而小**的数 |
| 写入 | 同一条重写路径：整理 pass 必须把整篇经 `record_memory` 重吐 | 每次调用的 `maxTokens` / `maxOutputTokens`；与库大小成正比，这是真正的天花板 |
| 存储 | 同上：文档就是库；读上限也是 `maxMemoryChars` | journal 是 append-only，磁盘不是约束 |

准确的因果关系是：**整库进入输入、整篇必须重写** → 库越大，输入、输出与每轮注入同时变贵；`maxMemoryChars` 只是把这条路径的代价压成一个数字，所以「抬上限」在同一个数字上同时放宽三处，输出最先到顶。评审指出不能说成「一个键直接规定三笔预算」——已按此改写。

这不是容量问题，是**写路径的复杂度**问题：一个 O(库大小) 的写入路径，配任何上限都会在增长后失效。

## 3 提案：权威、视图与操作

### 3.1 三层

1. **权威**：`memory.jsonl`（已有，append-only）扩展为**操作日志**——每个 pass 追加一批操作记录；旧的全篇记录仍可读（迁移期先折叠再应用操作）。
2. **核心视图**：`MEMORY.md` 降为**蒸馏核心**，硬预算 `coreChars`（建议 12,000–16,000），四段 schema 不变，注入它——唯一每请求成本。
3. **档案视图**：其余条目渲染成第二份文档（同四段语法），**不进提示**；`read` 与 `/memory find` 可达，目录行点名。

核心与档案都是**派生视图**，不各自持有真相；「哪条在核心」由操作日志里的 `promote`/`demote` 记录决定，视图重建必须幂等。

### 3.2 写入：整批原子

整理 pass 提交的是**一批操作**：

```
add    {section, text}
replace{id, text}
merge  {ids, text}
retire {id, reason}
promote{id}
demote {id}
```

- **整批原子**：全部校验通过才落地，任何一条不合格就整批拒绝（不写 journal、视图不变），拒绝原因具名。
- **目标必须存在**：`replace`/`merge`/`retire`/`promote`/`demote` 先检查 id 在视图里且只出现一次；不存在的 id 整批拒绝。
- **损失仍按 tier C 判**：合并或替换后重渲染若丢整条或超预算，整批拒绝（沿用现有损失闸的判词）。
- **日志轮转要保真**：现有轮转会把超限历史折叠成一条整篇 `replace`（`journal.ts`），操作日志必须先定义「轮转后仍能重建视图」的语义，否则档案会在某次轮转后消失。
- **存储不设语义 cap**：以条目校验与轮转管存储；只有核心有硬注入预算。这样不再出现「存储 cap 同时决定注入与输出」。

判据：**加一条事实不再需要腾出一条**；单 pass 输出 ∝ 新事实。

### 3.3 读保持稳定

注入 = 核心文档（整篇）+ 一行档案指针 + 目录行。**不做按请求检索注入**：提示前缀每轮变化会让缓存全部失效，省下的注入会被未命中的缓存吃回去。档案读取是显式动作（`read` 或 `/memory find`），由核心里的触发词驱动（「写记忆前 / 发版前 / 改 X 前先读档案」）。

### 3.4 两个键

| 键 | 语义 | 建议 |
|---|---|---|
| `coreChars`（新） | 注入预算，硬；超了 pass 必须降级条目 | 12,000–16,000 |
| `maxMemoryChars`（改语义） | 只作为旧文档的读兼容与渲染保护，不再绑注入与输出；新写入路径不依赖它 | 保留，逐步退场 |

两个键都走新增配置键的四份接线面（`src/shared/config.ts`、`settings.ts` schema、`client/card-fields.ts`、`test/settings-form.test.mjs`）。

## 4 取舍与不做

- **不做向量/embedding 检索**：破坏「本地、确定、无服务端、无新依赖」。
- **不做按请求选择注入**：见 §3.3。
- **不改 journal 的权威地位**：操作先落 journal，视图是派生。
- **不自动迁移不可解析的旧文档**：见 §5/§6。
- **不在 AD0 之前写代码**：数据模型与迁移语义未冻结时开工，等于把两份真相写进 journal。

## 5 批次拆分

| 批次 | 内容 | 前置 |
|---|---|---|
| AD0 | 冻结数据模型：操作记录 schema、原子批次语义、轮转保真、迁移与拒绝规则、回滚点 | — |
| AD1 | journal 操作记录、`record_memory` 操作形状、迁移、损失闸操作化、回执 | AD0 |
| AD2 | 档案读取路径：`/memory find` 与 `/memory show <id>` 覆盖核心+档案、目录从两份视图重建、过期退化 | AD1 |
| AD3 | 核心/档案两份视图、`coreChars`、注入切换、设置键四份接线 | AD1+AD2 |
| AD4 | 整理提示词（何时进核心、何时降级）、promotion 规则、回执文案 | AD3 |

每批都要：具名用例、变异验证（改回原样必须变红）、0 丢失（`missing-literals` 与 id 集合）、pin 抬升到两个 profile。

## 6 需裁定（已按第一轮评审改写建议）

1. **核心怎么选**：核心/档案都是派生视图，但**条目归属必须有可确定的规则**（不是「文档级」一句话就算）——用 `promote`/`demote` 操作记录，还是给条目一个持久 tier 字段？推荐操作记录（视图无第二真相）。
2. **档案默认不可见**：同意默认不注入档案，**但必须先实现并验收档案读取路径**（AD2 前置于 AD3）。
3. **journal 扩展为操作日志**：有条件同意——先定原子事务、轮转保真、回滚与旧记录读取契约（AD0），再动 `src/`。
4. **迁移样本**：**不**用 406-12 那份不可解析的 215,717 字符文档做自动迁移；它作**拒绝路径**样本（`sectionsFromMarkdown` 返回 `undefined` 时必须拒绝且旧库不变），另用可解析样本验证迁移与逐字节往返。
5. **顺序**：先 AD0 冻结语义，再 AD1+AD3 协调切换；不要直接开工 AD1+AD2。

## 7 风险

- **迁移无法按条目派生**：不可解析文档没有条目可派；必须是具名拒绝，且证明拒绝时旧库字节不变。
- **操作部分成功或误退役**：跨操作的关联（merge 后 retire、promote 后 replace）必须整批原子；注入重复/过期 id、中途失败、并发写入都要有负控制。
- **档案不可达或状态失真**：目录与 `/memory find` 今天只从 `MEMORY.md` 派生/搜索；档案独有条目必须能被找到、读取、退役，且目录过期时不阻塞注入。
- **轮转吞档案**：现有轮转折叠成整篇 `replace`；操作日志的轮转必须先证明「折叠后视图逐字节相同」。
- **档案里的规则不被读到**：核心只放「无条件成立」的硬约束；其余条目靠触发词与检索。违反率无法离线证明，只能靠检索质量与回执上的缺失字面量计数观测。
- **id 空间**：三位 hex 只有 4096 个，现有 250 条；存储到千条级后撞车会走盐循环重铸，迁移时要验一次。
- **核心重新长满**：AD4 的升降级规则不落地，AD3 只是把 60K 的问题推迟几个月。

## 8 第一轮独立评审（2026-11-30）

评审者：强模型（独立上下文，只读源码与本文）。结论「改一处再开工」，要点与处置：

| 评审要点 | 处置 |
|---|---|
| 根因表述过头：不是 `maxMemoryChars` 直接规定三笔预算，而是整库进输入 + 整篇重写；输出门独立（`fitMemoryInput` 在隐藏内容时拒跑） | 已改 §0.2 与 §2 |
| 建议单一 append-only 操作日志为权威，核心/档案为派生视图；每 pass 原子批次；先定义轮转保真 | 已改 §3.1/§3.2，AD0 提前 |
| 迁移不能用不可解析样本自动派生；`sectionsFromMarkdown` 返回 `undefined` | 已改 §6.4，样本改为拒绝路径 |
| 档案读取路径必须先于核心/档案切换 | 已改 §5（AD2 前置于 AD3）与 §6.2 |
| 反对直接 AD1+AD2 开工 | 已改 §6.5，AD0 先冻结 |
| 另：`/memory find` 与目录只从 `MEMORY.md` 派生，档案不可达属未定义接口 | 已写进 §5 AD2 与 §7 |

另一位评审者（Claude Opus 5.5）在返回前失败，没有留下结论；本文件的改动只基于上面这一份评审。

## 9 AD0 数据模型冻结稿（2026-12-15 提案，2026-12-16 裁定冻结）

**状态**：已按 §9.8 的 1–11 项裁定冻结（2026-12-16 全部按推荐接受），AD1 已于 2026-12-16 按本稿落地（`src/project-memory/oplog.ts`、`ops-tool.ts`、`journal.ts`、`record.ts`、`consolidate.ts`，见 `CHANGELOG.md` 未发布；`memoryOpLog` 开关默认关）；AD2 同日落地（`src/project-memory/views.ts`、`retrieval.ts`、`report.ts`、`reconcile.ts`、`start.ts`：`/memory find` 与 `/memory show <id>` 覆盖核心+档案、目录从两视图重建、过期退化、档案入口可经 `/memory retire` 退役）；AD3 同日落地（`src/project-memory/archive-doc.ts`：档案视图渲染为 `MEMORY.archive.md` 且不进提示；`coreChars` 设置键四份接线，v1 核心视图的渲染、校验与注入改用它；legacy 存储仍用 `maxMemoryChars`）；AD4 同日落地（`src/project-memory/ops-tool.ts` 的六组操作形状与 `add` 的 `tier`、`oplog.ts` 的 `materializeDraftOps`/`opsFromDocument` 两视图物化与差异生成、`prompt.ts` 的 `CORE_ARCHIVE_RULE` 与 `<archive-index>` 摘要、`report.ts` 的提升/降级回执计数；`memoryOpLog` 默认仍关），动 `src/` 以本稿为准。现行的实现依据：`src/project-memory/journal.ts`（`appendMemoryOp`、`parseJournalEntries`、`foldMemoryJournalWithDrop`、`rotateMemoryJournalIfNeeded`）、`sections.ts`（`sectionsFromMarkdown`、`renderMemoryDocument`、`normalizeMemoryEntry`）、`retirement.ts`（`entryTid`、`tidFor`、`stampEntryIds`、`documentIds`、`supersededIds`）、`record.ts`（`recordMemoryDocument`、`adoptExternalEdit`）、`load.ts`、`views.ts`（`readMemoryViews`、`findViewEntry`、`showMemoryEntry`）、`archive-doc.ts`（`renderArchiveDocument`、`writeArchiveDocument`、`archiveInjectionLineSync`、`ensureArchiveDocument`）。

### 9.1 不变量

1. `memory.jsonl` 仍是唯一权威；核心/档案两个视图与 `MEMORY.md` 都是它的确定性派生（纯函数 `fold`），视图不持有第二份真相。
2. 一条记录一行、只追加；一行 = 一个原子事务（一批操作）。写批在 `withMemoryLock` 内完成，追加成功（含 fsync）是提交点；此后派生文档的重写是缓存，可重建。
3. 旧记录 `{ts, op: "replace"|"append", text}` 永久可读、语义不变。
4. 条目身份 = 3 位小写十六进制 id，两个视图内唯一、永不复用（退役/合并掉的 id 仍占位）。新 id 由写端在 `add` 时用 `tidFor`（正文规范化后 sha256 取前 3 位，按已用集合加盐）铸造，并作为 `add` op 的 `id` 字段写进日志记录；重放直接使用记录里的 id，绝不重铸（盐循环依赖铸造时刻的已用集合）。`replace`/`merge` 保住 id，不再按新正文重算；旧四位 id 仍按现行规则截断迁移，截断撞车走盐重铸并留别名（§9.6）。
5. 版本化：新记录带 `v: 1`。读端遇到不认识的 `op`/`v` 必须返回 `unsupported-record`，不得像现行 `parseJournalEntries` 那样计入 `damaged` 后跳过——跳过一批操作等于静默丢事实。
6. 损失纪律不变：整批在写入前校验；有损则整批拒绝、journal 与两个视图字节不变、回执具名。

### 9.2 记录 schema

批量记录（一次整理 pass 或一次手动命令写一行）：

```json
{ "ts": "<ISO-8601>", "op": "batch", "v": 1, "ops": [ ] }
```

`ops` 按数组顺序在同一事务里依次应用；每条：

| op | 字段 | 语义 |
|---|---|---|
| `add` | `{ op:"add", id, section, text, tier? }` | 新增一条。`id` 是写端用 `tidFor` 在当时的已用集合上铸出的 3 位小写十六进制 id，写进记录、重放不重铸；`section` 是 `MemorySections` 的键之一（project/invariants/pitfalls/index）；`text` 是去掉 `- ` 前缀与尾部 id 标记的正文，按 `normalizeMemoryEntry` 归一（单行、非空、`MAX_LIST_ITEM_CHARS` 以内）；`tier` 省略时为 `core`。 |
| `replace` | `{ op:"replace", id, text }` | 用 `text` 替换 id 的正文；id 不变（事实身份不随措辞变）。 |
| `merge` | `{ op:"merge", ids:[id...], text }` | `ids` 至少 2 个互异、都在场且同 section 同 tier；合并后沿用 `ids[0]` 的 id、section 与 tier，其余 id 进别名表（指向 `ids[0]`）。 |
| `retire` | `{ op:"retire", id, reason }` | 把条目移出两个视图并保留 id 占位；墓碑 `{id, date, title, reason}` 由 fold 从这条操作派生（`title` 为当时的去 id 正文，`date` 为记录 `ts` 的日期）。`reason` 必填、非空、≤80 字符。 |
| `promote` | `{ op:"promote", id }` | 把条目从 archive 移到 core；只允许当前 `tier=archive` 时。 |
| `demote` | `{ op:"demote", id }` | 把条目从 core 移到 archive；只允许当前 `tier=core` 时。 |

一个批次至少 1 条 op、至多 `MAX_OPS_PER_BATCH` 条（实现时定，建议 256）；超过整批拒绝。

批操作文本里的 `supersedes:`/`取代：` 标记按惰性文本处理：写入与折叠都不因它退役任何条目，退役只经显式 `retire` op。整理 pass 的回复解析在生成 batch 前把 `supersedes:` 声明转成 `retire`（解析实现归 AD1，规则归 AD0）。

### 9.3 派生状态与折叠

fold 的输入是记录序列，输出：

- `views: { core: MemorySections, archive: MemorySections }`（条目以 `- <text>（<id>）` 渲染，四段、段内保序）；
- `tiers: Map<id, "core"|"archive">`；
- `aliases: Map<旧id, 存活id>`（合并产生，可传递归并到当前存活 id）；
- `tombstones: [{id, date, title, reason}]`（由 `retire` 派生，按发生顺序）。

折叠规则：

1. 遇到 `replace`/`append`（旧格式）按现行语义折叠；全部条目算 `tier=core`。旧记录与新记录混排时按物理顺序应用；旧 `replace` 把 core 文档整篇置为该文本，archive、别名与墓碑不动（§9.8 裁定 7）。
2. 遇到 `batch` 时用 §9.4 的应用函数把 ops 依次作用在副本上；任一 op 失败即日志不一致，读端返回 `inconsistent`（给出首条失败 op 的下标与原因），不静默跳过；写端拒绝写入。
3. 遇到 `snapshot`（轮转记录，§9.5）时以它的状态整体替换当前状态。
4. 空 `ops` 的 batch 是无效记录；结构合法而语义非法一律 `inconsistent`，与 `parseJournalEntries` 的 torn-line `damaged` 区分。

AD2 的读契约（只冻结形状，AD1 不实现）：`/memory find` 与 `/memory show <id>` 搜两个视图；任何 id 引用先经 `aliases` 解析。

### 9.4 原子批次与拒绝规则

写入侧（`withMemoryLock` 内，读当前 fold 为唯一基线）：

1. 在副本上顺序应用 ops；每条先校验：
   - `add`：section 属于四段；`normalizeMemoryEntry(text)` 后非空、单行、有内容字符、≤ `MAX_LIST_ITEM_CHARS`；记录的 `id` 是 3 位小写十六进制且未被任何已用 id（视图、别名表、墓碑）占用（读端用它、不重铸）。
   - `replace`/`retire`/`promote`/`demote`/`merge`：id 经别名解析后在目标视图恰好存在一次；`promote`/`demote` 的迁移对当前 tier 合法；`merge` 的 ids 去重后 ≥2、都在场且同 section 同 tier。
2. 整批应用后用 `renderMemoryDocument` 渲染 core 视图（AD3 之前用 `maxMemoryChars`，AD3 起用 `coreChars`）：要求 `sectionDropped === 0`、`droppedItems === 0`、`itemTruncated === 0`；任一非零即 `lossy-refused`，整批不写。archive 视图不按 `maxMemoryChars` 渲染、不设渲染 cap（只在写入时按单条 `MAX_LIST_ITEM_CHARS` 校验），否则档案一增长就会让每次 batch 都 `lossy-refused` 死锁；档案预算归 AD3。
3. 通过后写一行记录并 `fsync`（提交点），再轮转，再 `writeAtomic` 派生文档（现行顺序）。派生文档写失败不回滚日志：读路径以 journal 为准重建。
4. 拒绝名（回执与 `errors.log` 同一词表）：`unknown-section`、`unknown-id`、`ambiguous-id`、`invalid-entry`、`invalid-tier-transition`、`empty-batch`、`batch-too-large`、`lossy-refused`、`stale-batch`（承接 T1 的 `renderChangedUnderRead` 语义）。
5. 重放一致性：写时通过的批在同一基线上重放必须通过；重放失败 = 日志被手改或损坏，读端返回 `inconsistent`。
6. `MEMORY_LABEL_RULE` 留在提示词层（口径同 `pnpm check:memory-labels` 门禁）：AD1 的 op 校验不检查标签形状，是否提升为数据模型校验由 AD4 决定。

### 9.5 轮转保真

现行 `rotateMemoryJournalIfNeeded`（超过 512 KiB）把旧日志折叠成一条 `replace` 并归档旧字节；`replace` 带不走 tier/别名/墓碑，轮转改用 `snapshot`：

```json
{ "ts": "<ISO>", "op": "snapshot", "v": 1,
  "state": {
    "entries": [{ "id": "a3f", "section": "invariants", "tier": "core", "text": "…" }],
    "aliases": { "9c1": "a3f" },
    "tombstones": [{ "id": "0b2", "date": "2026-12-15", "title": "…", "reason": "unconfirmed" }]
  } }
```

- `entries` 按文档顺序（core 四段后 archive 四段，段内保序）；id 与 text 不含 `- ` 前缀与尾标。
- 保真判据：`fold(原日志)` 与 `fold(只含 snapshot 的日志)` 产生**逐字节相同的两个视图**、相同的 id 集合、别名闭包、tier 与墓碑列表。
- 归档仍按现行 `memory-log-*.jsonl` 命名规则保留最近 5 个，仍用"先写临时文件、copy 归档、rename 替换"的顺序；失败不破坏原日志；轮转在批次提交之后、锁内进行。

### 9.6 迁移与拒绝

1. **旧日志零重写**：已有 `replace`/`append` 日志按现行规则读；第一次 `batch` 的基线 = 此刻 fold 出的文档，条目 id 沿用现行盖章，全部 `tier=core`。
2. **外部手改 `MEMORY.md`**：沿用 `adoptExternalEdit`/`renderIsNewerThanJournal` 规则（渲染比日志新且内容不同才采纳）；采纳成一条 `replace`，只替换 core 视图，archive、tier、别名、墓碑保留。
3. **不可解析的旧文档**（406-12 那份 215,717 字符样本）：`sectionsFromMarkdown` 返回 `undefined` 时迁移是具名拒绝 `unreadable-store`，旧库字节不变；不猜结构、不自动派生条目。另用可解析样本验证四段往返与逐字节一致。
4. **id 迁移**：旧四位 id 截断为三位（现行规则）；截断撞车的一方走盐重铸，并在 `aliases` 记 `旧四位 → 新生效 id`，使 `supersedes:<旧id>` 与跨条目引用仍解析。
5. **`entries.json` sidecar**：首次见日期仍归 `entry-sidecar.ts` 所有；AD1 的 `add` 铸出 id 后，首次见日期经该 sidecar 的既有入口记录，不在批次记录里另存日期（§9.6.1 只覆盖第一批现行盖章）。

### 9.7 回滚点与混合版本

- 回滚材料：`MEMORY.md` 备份（`backupMemoryBeforeWrite`）、轮转归档 `memory-log-*.jsonl`、git 里的 `MEMORY.md`/`CONTEXT.md`、`memory.jsonl` 本身（只追加）。回滚 = 停写 → 恢复 `memory.jsonl` 与派生文档；AD1 不删旧记录，无需反向解算 op。
- **混合版本守卫（硬要求）**：现行旧构建的 `parseJournalEntries` 把不认识的 `op` 计入 `damaged` 跳过，随后旧构建的写入还可能用 `replace` 覆盖。AD1 引入默认关闭的开关（建议 `memoryOpLog`，按新配置键四份接线面）：
  - 开关只管**写入形状**：关闭时 AD1 只写旧式 `replace`，打开时写 `batch`/`snapshot`。
  - AD1 读端无论开关都按 v1 解析 `batch`/`snapshot`。
  - 一旦 journal 已含任何 v1 记录，AD1 写端拒绝再写旧式全篇 `replace`（具名拒绝），否则开关未开的 AD1 宿主会用旧基线覆盖 v1 库的 core。
  - 开启后未知记录返回 `unsupported-record`、拒绝读/写。残余：pre-AD1 旧宿主不认 v1，技术上无法阻止其跳过并覆盖；「所有共享 `.agents/memory` 的宿主都加载 AD1 后才开开关」是运营不变量。
- **已知退化（AD1→AD2，AD2 已关闭）**：archive 独有条目对 `/memory find` 与检索目录不可见（`update.ts` 的 `rebuildCatalog` 仍只从 `MEMORY.md` 重建）；AD2 改为从 `views.ts` 的两份视图重建目录并让 `find`/`show` 覆盖两层，`/memory retire <id>` 可退役档案条目。AD3 起档案视图渲染为 `MEMORY.archive.md`、不进提示，提示里多一行档案指针（文档存在且不比 journal 旧时）；`memoryOpLog` 关闭时手动 `retire` 一个已含 v1 记录的 core 条目仍被 `legacy-write-refused` 拒绝。AD4 之前模型工具形状仍不含 promote/demote：v1 存储的 core 超过 `coreChars` 时批量会被 `lossy-refused` 拒绝，需要先在本批之外把 core 降到预算内再打开 `memoryOpLog`。

### 9.8 裁定（2026-12-16 全部按推荐接受；评审来源：Kimi K3.1 Pro，2026-12-15）

1. **日志形状**：一次 pass/一次手动命令 = 一行 `batch`；旧 `replace`/`append` 永久可读。单行追加加 fsync 已给出原子提交点。
2. **身份语义**：id 在 `add` 时由写端铸造后写进 `add` op 的 `id` 字段（重放不重铸），由日志保持不变，`replace` 不重算；`merge` 保留 `ids[0]`，其余进别名表。操作日志以 id 寻址，按正文重算会断引用；这是"正文派生身份"向"日志派生身份"的有意切换。`tidFor` 的盐循环依赖铸造时刻的已用集合（`retirement.ts:87-99`），所以 id 必须入记录。
3. **新条目默认 tier**：`add` 省略 `tier` 时为 `core`，只有 `promote`/`demote` 改 tier（何时降级的策略归 AD4）。数据模型不替 AD4 做内容决策。
4. **轮转 `snapshot`**：以携带 entries/aliases/tombstones 的单一 snapshot 取代折叠 `replace`，保真判据是逐字节视图相同加 id/tier/别名/墓碑集合相同。
5. **混合版本**：默认关闭的开关只管写入形状，AD1 读端无论开关都按 v1 解析；journal 已含 v1 记录后 AD1 写端拒绝再写旧式全篇 `replace`；开启后未知记录 `unsupported-record` 拒绝读/写。残余：pre-AD1 旧宿主无法阻止，靠「所有共享宿主都加载 AD1 后才开开关」的运营不变量。现行旧读端会把未知记录当 damaged 跳过。
6. **不可解析旧文档**：具名 `unreadable-store` 拒绝、字节不变，作为拒绝路径样本；可解析样本才做迁移往返。
7. **旧 `replace` 与新记录混排**：旧 `replace` 只替换 core 视图，archive/别名/墓碑不动。旧记录产生时没有档案视图，替换整个状态会抹掉 AD3 之后的档案。
8. **档案视图不设渲染 cap**：AD1 期 core 按 `maxMemoryChars`（AD3 起 `coreChars`）渲染并受三零判据约束；archive 不按 `maxMemoryChars` 渲染、不设渲染 cap（单条仍按 `MAX_LIST_ITEM_CHARS` 校验），档案预算归 AD3。
9. **`supersedes:` 惰性文本**：batch op 文本里的 `supersedes:`/`取代：` 不触发退役；退役只经显式 `retire` op，整理 pass 的回复解析在生成 batch 前把声明转成 `retire`。
10. **`entries.json` sidecar**：首次见日期仍归 `entry-sidecar.ts` 所有；`add` 铸出 id 后经该 sidecar 的既有入口记录，批次记录不另存日期。
11. **标签纪律留在提示词层**：`MEMORY_LABEL_RULE` 与 `pnpm check:memory-labels` 仍是标签形状的唯一判据，AD1 的 op 校验不检查标签形状；是否提升为数据模型校验由 AD4 决定。

评审还指出 AD1→AD2 之间 archive 独有条目对 `/memory find` 与检索目录不可见（`update.ts` 的 `rebuildCatalog` 只从 `MEMORY.md` 重建），已写入 §9.7：AD2 之前 `demote` 仅限手动或罕见使用。

### 9.9 打开 `memoryOpLog` 的操作序列（2026-12-16 准备）

开关默认关且只改写入形状，但打开它有两个前置，缺一不可：

1. **同一个记忆库的所有宿主都加载 AD1+ 并已重启。** 本机 desktop 与 web 共用 `/mnt/Data/Projects/dsh-project-context/.agents/memory`，两者都要跑含 AD1 的构建；406-12 与 Windows 各有自己的记忆库，按同一规则各自处理。理由见 §9.7 的混合版本守卫：pre-AD1 宿主不认识 `batch` 记录，会把它计成 damaged 跳过，随后用整篇 `replace` 覆盖。
2. **核心视图放得进 `coreChars`。** 第一次 `batch` 的基线是此刻的整篇文档（全部 `tier=core`），`applyMemoryBatch` 用 `coreChars` 渲染并校验三零；超预算即 `lossy-refused`，journal 与 `MEMORY.md` 字节不变。用例 `the first operation batch on a legacy journal is refused while its core exceeds coreChars` 钉住这条。

因此不能在同一笔里打开开关又把 `coreChars` 留在默认 16000：2026-12-16 现读整篇 63,746 字符，要在一次 pass 里把约四分之三的条目降级，失败就整批拒绝。建议分两步：

1. 先把 `coreChars` 设到不低于当前整篇（例如 64000，即 `maxMemoryChars`），再打开 `memoryOpLog`；下一个 pass 以全 core 落成第一个 `batch`，可见性不变，只是写入形状换了。
2. 之后逐级下调 `coreChars`（例如 48000 → 32000 → 24000 → 16000），每次下调由下一个 pass 用 `demote` 腾地方；某一级腾不出空间时回执是 `lossy-refused`、两个视图字节不变，不会半途落地。

两个键都是 volatile：改卡片即生效，不需要重启；换 `lib/` 才需要重启。回滚要连同 journal 一起做——一旦库里有 v1 记录，关掉开关的写端会被 `legacy-write-refused` 拒绝，按 §9.7 的回滚材料恢复 `memory.jsonl` 与派生文档。
