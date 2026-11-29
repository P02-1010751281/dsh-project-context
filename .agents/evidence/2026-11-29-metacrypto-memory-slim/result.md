# 406-12 `MetaCrypto-Language` 记忆瘦身结果（2026-11-29）

执行：2026-11-29 14:2x（本地时间），对象
`/run/media/user/6b058d20-…/Projects/MetaCrypto-Language/.agents/memory/`。
只做文件层面的搬移与结构修复；没有跑 `/memory update`，没有改 `src/`。

## 1 前 → 后

| 文档 | 之前 | 之后 | 上限 | 关键读数 |
|---|---|---|---|---|
| `MEMORY.md` | 216,506 字符 / 289+3 条 | **20,887 字符** / 90 条（22 / 32 / 23 / 13） | 48,000 | `loadMemory.cappedDroppedChars` 170,209 → **0** |
| `CONTEXT.md` | 152,425 字符 / 9 段 | **11,383 字符** / 3 段（Summary / Key points / Open tasks） | 32,000（读切片） | 读切片隐藏 120,066 → **0** |
| 注入记忆块 | 40,033 字符，只有 `Invariants` 一个段 + 1 行指针，`Pitfalls` 完全不出现 | 11,953 字符，`Invariants` + `Pitfalls` 内联、`Project` / `Index` 指针 | — | 四个段都在（指针也算） |
| 注入上下文块 | 31,499 字符（含被截断的 `历史轮次摘要`） | 10,894 字符（`Key points` + `Open tasks` 内联，`Summary` 指针） | — | 不再有伪装成完整段的截断段 |
| `fitMemoryInput`（pass 输入） | 被读上限拒绝 | `clipped: false`、`maxTokens 21,501` | — | 整理 pass 可重新运行 |

## 2 搬到哪里

- `MEMORY.md` 保留：Project 22 条、**当前规则类不变式 32 条**（取证 / 分母 / 拆分 / 锚点 / 环境 / 未修项等）、Pitfalls 23 条、Index 13 条（含新增的归档指针）。
- 其余 **203 条**不变式（逐笔进度、已完成设计轮）**逐字**移进新文件 `MEMORY-ARCHIVE.md`（196,096 字符，按主题分节：语法与模块 50 / 断言与证书 63 / 解释器与生成 13 / 测试与门禁 41 / 流程与环境 7 / 类型与值 25 / 其他 4）。
- `CONTEXT.md` 移出的 4 个 `上一笔`、`历史轮次摘要`、旧的 `Open tasks`（2026-11-21 一档）与当前 `Open tasks` 里的 8 个「上一笔」条目，共 144,090 字符，**逐字**追加到 `CONTEXT-LEDGER.md`（101,145 → 245,249 字符），带「从 CONTEXT.md 移出的历史（瘦身）」标记节。

## 3 结构修复（plan 步骤 0.5）

原 `MEMORY.md` 有 3 行非 bullet（第 3 行 preamble blockquote、第 50–51 行两段散文），使 `sectionsFromMarkdown` 返回
`undefined`。处理：blockquote 移进 `## Index`（作为台账指针），两段散文转成 `- ` 条目后随其余历史条目进入归档；
修复后文档解析为四段，`renderMemoryDocument(sections, 48000)` 往返**字节一致**，`sectionDropped 0 / droppedItems 0 /
itemTruncated 0`。

## 4 验收（在 406-12 上用其已装 0.5.0 的 lib 现跑）

```
memory.chars 20887 | parses true | counts 22/32/23/13
roundtripIdentical true | droppedByRenderer 0/0/0
loadMemory: chars 20887, cappedDroppedChars 0, source ./.agents/memory/MEMORY.md, damaged 0
injected memory 11953, headings [Invariants, Pitfalls]
context chars 11383, overReadCap 0, injected 10894, headings [Key points, Open tasks]
archive bullets 203 | ledger hasSlimMarker true
fit.clipped false, maxTokens 21501
```

守恒校验（本地，构建时逐条）：保留 ∪ 归档 = 原 235 条不变式，无重复；每条归档条目在 `MEMORY-ARCHIVE.md` 里
逐字出现；每条保留条目在新 `MEMORY.md` 里逐字出现。

## 5 回滚与后续

- 回滚：406-12 上 `/tmp/mcl-memory-before-20261129/`（4 个文件 + `MANIFEST.sha256`，1008K）：
  `MEMORY.md` `58f9b125…`、`CONTEXT.md` `37dcd323…`、`CONTEXT-LEDGER.md` `4e247e9e…`、`memory.jsonl` `0b1c1786…`。
- 后续（用户动作）：在 406-12 上跑一次 `/memory update`，让插件把这次外部改写 adopt 进 journal 并正常整理；
  `errors.log` 会出现 `adopted an externally edited MEMORY.md into the memory journal` 与
  `memory regression: N … entry(ies) are no longer present`（按条目精确文本比，属发现外部改写的方式，不是故障）。
- journal 仍是 11-11 的旧 215K 文档，直到下一次 pass 追加新记录；此前读路径已因“渲染比 journal 新”而采用新
  `MEMORY.md`（上面 `source` 即证据）。
- 406-12 的 profile 仍是 `v0.5.0` tag（不含 2026-11-29 的检索目录），要 `/memory find` 需另行抬 pin（用户手写 pin，未动）。
