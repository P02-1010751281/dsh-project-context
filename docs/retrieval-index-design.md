# 检索层设计（未落地）

状态：2026-11-29 设计稿。没有代码、没有开关；§6 的四条裁定不拍板之前不实现。本文只描述
「受注入文档超限时如何按需定位到条目」，不改写路径的权威。

## 1 现状：注入是整篇读，不是检索

每次组装提示，两个动态提供者同步读盘并把结果拼进提示：

- `projectMemoryInjection`（src/project-memory/start.ts:52）经 `loadMemory`
  （src/project-memory/load.ts:151）把 journal 折叠到 `maxMemoryChars`，再交给
  `buildMemoryInjection`（src/project-memory/injection.ts:191）。
- `projectContextInjection`（src/project-memory/start.ts:82）读本会话的 CONTEXT.md（或绑定的
  任务文档），在适配前先 `.trim().slice(0, MAX_CONTEXT_CHARS)`（同一函数内）。
  `MAX_CONTEXT_CHARS`（src/shared/limits.ts:15）是 32000，写死的常量，不开放配置。
- 两者都经 `renderProgressiveBody`（src/project-memory/injection.ts:121）成型：该文档规格里
  「保留」的段落内联，其余段落各压成一行指针，并在末尾要求模型不确定时先 `read` 该文件。

所以「检索」目前只有两条：装得下的段落内联；装不下的段落给一行路径指针。没有词表、没有倒排、
没有向量、没有按条目的定位。

两个容易误认成索引的东西都不是：

- MEMORY 的 `## Index` 是人写的「文档、源文件、命令」指针清单，是记忆内容，不是可查询结构。
- `entries.json` 是条目 id → 首次见到的日期的时钟，给退休与 `--accept` 用。

## 2 缺口：超限即不可见，而且写路径会锁死

读上限藏掉任何字符时，整理 pass 整次不跑——`consolidateProjectState`
（src/project-memory/consolidate.ts:69）在函数内（同一函数的 :135 处）比较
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

**A 条目目录（推荐先做）**：从渲染文档解析条目（`sectionsFromMarkdown`
（src/project-memory/sections.ts:459） 已经是唯一语法所有者），写出
`.agents/memory/index.json`：每条 `{id, section, title(≤80 字), chars}`。注入侧只在文档超限时
多出一行「目录 N 条，见 `.agents/memory/index.md`」；另给 `/memory find <关键词>` 打印命中条目
（段 + id + 摘要）。无模型调用、无分词、字节可重建。

**B 关键词倒排（第二步）**：在 A 之上建 token 倒排，排序用 BM25 或简单的词频。中文没有分词器，
只能 CJK bigram + ASCII token；命中质量一般，但足以把「哪一条提到 X」缩到 5 条以内。

**C 向量索引（不建议）**：需要 embedding 调用与一份外部模型依赖，破坏「无服务端、确定、无新依赖」
三条约束；收益只在「同义改写也能命中」这种场景，代价是每条目都要过一遍模型。

## 5 形态与不变量

- **派生**：索引从受跟踪文档重建，绝不作为权威；删掉它只会让功能退化为现状。
- **时机**：整理 pass 成功写之后重建一次；读路径只在索引 mtime 早于文档 mtime 时把索引标为
  stale 并当作不存在（不阻塞提示组装，不加锁）。
- **预算**：注入行有硬上限（建议 ≤ 400 字符）；超限只印条目数与命令提示，不印条目本身。
- **身份**：条目 id 沿用正文 sha256 派生的三位 hex（Z8f），索引不引入第二套 id。
- **语言**：索引与回执随会话语言，走既有的 `receiptLanguage` 入口。
- **只对可解析的文档建目录**：目录从 `sectionsFromMarkdown` 的条目派生，解析失败时视为没有目录（退化为现状、
  不报错、不阻塞）。406-12 的 `MEMORY.md` 今天就在这一支上：3 行非 bullet 使它不可解析，先修结构才有目录
  （`.agents/evidence/2026-11-29-retrieval-preflight/`）。

## 6 接口草案

```
/memory find <关键词>        # 命中条目：段、id、80 字摘要；三种零（无索引 / 无命中 / 关键词为空）
```

提示里的索引行（中文，超限时才出现）：

```
## Project Memory
……（保留段落内联）
其余 187 条在 `.agents/memory/MEMORY.md`（目录：`.agents/memory/index.md`，可用 `/memory find` 查）。
```

## 7 需裁定

1. 先只做 A，还是 A+B 同批？
2. 索引行的字符预算取多少（建议 400）？
3. `/memory find` 只打印命中，还是允许它把命中条目原文一并带出（可能几千字符）？
4. 索引重建失败时是否写 `errors.log`（建议写，且只写一行）。

2026-11-29 的预检读数（`.agents/evidence/2026-11-29-retrieval-preflight/`）对四条的答复：只做 A（正文子串已能
把命中缩到 3–38 条，B 补的是排序）；索引行预算 200（实测 87 字符，400 作硬上限）；`/memory find` 只打
段 · id · 标题，原文交 `read`（5 条全文 0.6–1.8 KB）；重建失败写一行 `errors.log`。

## 8 验收

- 合成文档（超 cap、含重复标题、围栏内 `##`）上：索引条目数 = 解析条目数；围栏内的标题不进目录。
- 三条退化路径各一条用例：索引缺失、JSON 损坏、mtime 过期；另加一条：文档不可解析（`sectionsFromMarkdown`
  返回 `undefined`）时不建目录、注入形状与今天一致。
- 变异：把「stale 视为不存在」删掉，必须有一条用例红；把索引行预算删掉，必须有另一条红。
- 406-12 的真实文档作为端到端样本：建索引后提示里的索引行出现，且 `/memory find` 能命中
  「Pitfalls」里的一条。