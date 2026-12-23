# 检索层设计（未落地）

状态：2026-11-29 已落地（A+B）。§7 的四条按预检读数取了默认值，实现与偏差见 §10。本文只描述
「受注入文档超限时如何按需定位到条目」，不改写路径的权威。

## 1 现状：注入是整篇读，不是检索

每次组装提示，两个动态提供者同步读盘并把结果拼进提示：

- `projectMemoryInjection`（src/project-memory/start.ts:52）经 `loadMemory`
  （src/project-memory/load.ts:151）把 journal 折叠到 `maxMemoryChars`，再交给
  `buildMemoryInjection`（src/project-memory/injection.ts:227）。
- `projectContextInjection`（src/project-memory/start.ts:82）读本会话的 CONTEXT.md（或绑定的
  任务文档），在适配前先 `.trim().slice(0, MAX_CONTEXT_CHARS)`（同一函数内）。
  `MAX_CONTEXT_CHARS`（src/shared/limits.ts:15）是 32000，写死的常量，不开放配置。
- 两者都经 `renderProgressiveBody`（src/project-memory/injection.ts:125）成型：该文档规格里
  「保留」的段落内联，其余段落各压成一行指针，并在末尾要求模型不确定时先 `read` 该文件。

所以「检索」目前只有两条：装得下的段落内联；装不下的段落给一行路径指针。没有词表、没有倒排、
没有向量、没有按条目的定位。

两个容易误认成索引的东西都不是：

- MEMORY 的 `## Index` 是人写的「文档、源文件、命令」指针清单，是记忆内容，不是可查询结构。
- `entries.json` 是条目 id → 首次见到的日期的时钟，给退休与 `--accept` 用。

## 2 缺口：超限即不可见，而且写路径会锁死

读上限藏掉任何字符时，整理 pass 整次不跑——`consolidateProjectState`
（src/project-memory/consolidate.ts:84）在函数内（同一函数的 :150 处）比较
`cappedDroppedChars` 与上下文切片差值，非零就记一行
`the consolidation pass was not run: … would have been hidden from the model` 并返回 `kind: "none"`。
闸本身是对的（否则回复会拿缩短视图覆写原文件），但它与「外部持续追加」叠加就成了死锁：

- 读时丢掉的内容永远不会被压缩，因为压缩只有在「一个字都不丢」时才跑；
- 靠后的段落（通常是 Pitfalls / Index）整段不进提示，纠正记成 Pitfall 就等于没记；
- 2026-11-29 在 406-12 的 `MetaCrypto-Language` 上实测：MEMORY 215,717 字符 / 上限 48,000，
  折叠后约 45.5K，`cappedDroppedChars` 170,209（79%），只剩 Project 与 Invariants；
  CONTEXT 152,066 字符 / 切片 32,000。整理 pass 自 2026-11-12 起每次都拒跑。

指针只回答「文件在哪」，不回答「哪一条在哪」。一份 259 KB 的 CONTEXT.md 即使模型决定 `read`，
读工具也只能带回一段，命中与否靠猜。

## 3 目标与非目标

目标：

- 文档超限时，仍能从提示里知道「有哪些条目、各自在哪一段」，并按需取到某一条。
- 退化安全：索引缺失、损坏或过期时，行为与今天完全一致（整篇内联 + 指针），不报错、不阻塞。
- 确定性：同样的文档得到同样的索引字节；可用一条命令重建。
- 本地、无服务端、无新增运行时依赖。

非目标：

- 不替代整篇注入：装得下的内容仍然内联，索引只在超限时提供定位。
- 不做自动改写、不做跨项目检索、不做自然语言问答。
- 不改 journal 的权威地位，也不在 journal 里存索引。

## 4 三个候选

**A 条目目录（已落地）**：从渲染文档解析条目（`sectionsFromMarkdown`
（src/project-memory/sections.ts:459） 已经是唯一语法所有者），写出
`.agents/memory/index.json`：每条 `{id, section, title(≤80 字), chars}`。注入侧在目录新鲜时多出一行
（条目数加两类读者各自的入口）；另给 `/memory find <关键词>` 打印命中条目
（段 + id + 摘要）。无模型调用、无分词、字节可重建。

**B 关键词倒排（已落地，不落盘）**：在 A 之上按查询现算 token 命中（中文没有分词器，只能 CJK
bigram + ASCII token），标题命中权重 2、正文 1，同分保持文档顺序。在此规模（54 K 字符 / 239 条）
下扫描比维护第二份工件更便宜，也不会出现两份工件不同步。

**C 向量索引（不建议）**：需要 embedding 调用与一份外部模型依赖，破坏「无服务端、确定、无新依赖」
三条约束；收益只在「同义改写也能命中」这种场景，代价是每条目都要过一遍模型。

## 5 形态与不变量

- **派生**：索引从受跟踪文档重建，绝不作为权威；删掉它只会让功能退化为现状。
- **时机**：整理 pass 成功写之后重建一次；读路径只在索引 mtime 早于文档 mtime 时把索引标为
  stale 并当作不存在（不阻塞提示组装，不加锁）。
- **预算**：注入行有硬上限（200 字符；长格式实测中文 90 / 英文 166，超限退短格式），只印条目数与
  两类读者各自的入口（用户的 `/memory find` 与模型自己的文件读取），不印条目本身。
- **身份**：条目 id 沿用正文 sha256 派生的三位 hex（Z8f），索引不引入第二套 id。
- **语言**：索引与回执随会话语言，走既有的 `receiptLanguage` 入口。
- **只对可解析的文档建目录**：目录从 `sectionsFromMarkdown` 的条目派生，解析失败时视为没有目录（退化为现状、
  不报错、不阻塞）。406-12 的 `MEMORY.md` 今天就在这一支上：3 行非 bullet 使它不可解析，先修结构才有目录
  （`.agents/evidence/2026-11-29-retrieval-preflight/`）。

## 6 接口草案

```
/memory find <关键词>        # 命中条目：段、id、标题；三种零（无目录 / 无命中 / 关键词为空）
```

提示里的索引行（中文，目录新鲜时出现；目录缺失或过期时整行消失）：

```
## Project Memory
……（保留段落内联）
其余 187 条在 `.agents/memory/MEMORY.md`（目录：`.agents/memory/index.json`，234 条；用户可 `/memory find <关键词>`，模型可直接读取本文件与 `MEMORY.md` 原文）。
```

## 7 需裁定

1. 先只做 A，还是 A+B 同批？
2. 索引行的字符预算取多少（建议 400）？
3. `/memory find` 只打印命中，还是允许它把命中条目原文一并带出（可能几千字符）？
4. 索引重建失败时是否写 `errors.log`（建议写，且只写一行）。

2026-11-29 的预检读数（`.agents/evidence/2026-11-29-retrieval-preflight/`）对四条的裁定：**A 与 B 同批**
（B 只是排序：正文子串已能把命中缩到 3–38 条）；**索引行预算 200**（实测 87 字符）；**`/memory find` 只打
段 · id · 标题**，原文交 `read`（5 条全文 0.6–1.8 KB）；**重建失败写一行 `errors.log`**。

## 8 验收

- 合成文档（超 cap、含重复标题、围栏内 `##`）上：索引条目数 = 解析条目数；围栏内的标题不进目录。
- 三条退化路径各一条用例：索引缺失、JSON 损坏、mtime 过期；另加一条：文档不可解析（`sectionsFromMarkdown`
  返回 `undefined`）时不建目录、注入形状与今天一致。
- 变异：把「stale 视为不存在」删掉，必须有一条用例红；把索引行预算删掉，必须有另一条红。
- 406-12 的真实文档作为端到端样本：建索引后提示里的索引行出现，且 `/memory find` 能命中
  「Pitfalls」里的一条。
## 9 落地与偏差（2026-11-29）

- 代码：`src/project-memory/retrieval.ts`（目录派生、序列化/解析、新鲜度、重建、注入行、CJK bigram +
  ASCII 词元与排序）；接线在 `src/project-memory/start.ts`（注入行、`agent/created` 的 ensure、
  `/memory find`、`prune --apply` 后重建）与 `src/project-memory/update.ts`（落地写之后按落地字节重建，
  在写锁内）；回执在 `report.ts` 的 `memoryFindReply` / `memoryFindUsage`。
- 索引文件：`.agents/memory/index.json`，`{version, entries:[{id, section, title, chars}]}`，无时间戳
  （同一文档同一字节）；已加进 `MEMORY_GITIGNORE_LINES`（派生物，不提交）。
- 注入行：**只要目录新鲜就出现**（原草案是「超限时才出现」）。理由：`Project` 与 `Index` 在任何容量下
  都只以指针行出现，目录对它们同样有用；成本中文 90 / 英文 166 字符，硬上限 200。行内点名两类读者
  （用户的 `/memory find` 与模型自己的文件读取），只点命令会让模型读到一个自己敲不了的杠杆。目录缺失/过期/文档不可解析时整行
  消失，提示与落地前逐字节一致。
- 状态：`missing`（没有文档或没有目录）/ `stale`（目录 mtime 早于文档，或目录损坏）/ `unparseable`
  （文档不在四段语法内——406-12 今天即此）/ `ok`。四种状态在回执里各有一句，`/memory find` 不把
  「不可解析」报成「无命中」。
- 标题边界（2026-11-29 修复）：`retrievalTitle` 在行内代码内不断句、ASCII 句点只在后跟空白时结束句子、
  冒号不再结句。此前按 `.` / `：` 切，本仓 239 条里 63 条标题短于 12 码点（`` `cordis.patch.yml `` 被切成
  `` `cordis ``、`安装面：…` 只剩 `安装面`），`/memory find` 的命中行与任何未来的目录注入都读不出条目是什么；
  修好后同一份文档的目录行 8,318 → 18,886 字符、`index.json` 26,504 → 43,657 字节，短标题 63 → 1。
- 验收（`test/retrieval-index.test.mjs`，15 例）：`the catalog derives one row per entry, keeping the
  document's ids and section order`、`a dot inside a token never ends a title`、`a code span is one token, never a clause end`、`a colon
  introduces a clause instead of ending one`、`the same document serializes to the same bytes, and the stored
  catalog parses back`、`a catalog older than the document is stale; a rebuild makes it fresh again`、
  `a corrupt catalog is treated as stale rather than trusted`、`a document outside the four-section
  grammar has no catalog at all`、`the injected line names the catalog, stays inside the budget, and
  disappears without one`、`the catalog line names both readers, not only the user's command`、`search ranks a title match above a body-only match and prints at most five
  rows`、`a query is text, never a pattern, and an unmatched query is a measured zero`、`the three zero
  states are different facts, in both languages`、`the real command registration reaches the catalog, and
  resolves the language at the handler`、`a landed consolidation rebuilds the catalog from the bytes it
  wrote`。
- 变异（10 个；每个都先编译、进 `lib/`、打红具名用例，再从哈希校验的 `/tmp` 副本还原）：删 stale 判定、
  删 80 字标题上限、删 5 行上限、把条目 id 清空、删注入行的新鲜门、把 pass 的重建去掉、删掉「ASCII 点需
  后跟空白」条件（只打红 `a dot inside a token never ends a title`）、删掉行内代码跳读（只打红 `a code span is
  one token, never a clause end`）、把冒号加回边界（只打红 `a colon introduces a clause instead of ending one`）、
  删掉注入行里「模型可直接读取本文件与 `MEMORY.md` 原文」这一句（只打红 `the catalog line names both readers,
  not only the user's command`）。
- 残余：目录从 `MEMORY.md` 派生，而注入读 journal 折叠——journal 比渲染新的崩溃窗口里，注入行的条数
  可能落后一次写入，直到下一次写或宿主启动；`/memory find` 与目录始终读同一份文档，所以该窗口只影响
  提示行的计数。`CONTEXT.md` 不建目录（`## 历史轮次摘要` 这类段靠指针行读取），这是非目标。

## 11 AD2 后的形态（2026-12-16）

- 目录版本升到 2：`index.json` 的每行带 `tier`（`core` / `archive`），由 `src/project-memory/views.ts` 的
  `readMemoryViews` 从两份视图重建（journal 折叠的核心+档案、别名表；比 journal 新的外部手改渲染覆盖核心视图）。
  旧的 v1 目录被视为损坏并重建。
- 新鲜度同时看 `MEMORY.md` 与 `memory.jsonl` 的 mtime：任一比目录新即过期，注入行消失、`/memory find` 报过期；
  目录过期不阻塞注入，`/memory show <id>` 与 `/memory retire <id>` 不依赖目录，直接读视图。
- `/memory find <关键词>` 搜核心与档案，行内标层；`/memory show <id>` 先经别名表解析再打印任一层条目的层、段、
  id 与完整正文。`/memory retire <id>` 经同一别名解析，档案条目写一条 `retire` op（核心渲染不变）。
- 记忆日志不可读、含不支持的记录（`unsupported-record`）、折叠失败（`inconsistent`）或 legacy 文档不可解析
  （`unreadable-store`）时，`find`/`show` 分别以具名状态拒绝，绝不退化成「无命中」；`unreadable`/`unparseable`
  沿用既有状态。
- 注入行上限仍为 200 字符，文案新增 `/memory show <id>`，条数覆盖两层（实测中文 112 / 英文 190 字符）。
- 用例在 `test/memory-views.test.mjs`，既有 `test/retrieval-index.test.mjs` 的版本、tier 与回执行断言同笔更新。
