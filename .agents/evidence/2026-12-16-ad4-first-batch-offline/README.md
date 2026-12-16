# AD4 首笔操作批次：离线两向验证（2026-12-16）

## 结论

`memoryOpLog: true` 在修复后的库上会写出首笔 `batch`（`v: 1`）。2026-12-16T06:28:54Z 那条
`the memory changed while this pass's reply was being built` 不是写路径的缺陷：它只能由「回复建在
修复前的基线上」产生，库字节在拒后完全未变（`journal` 仍 1 条、`MEMORY.md` mtime 仍是 14:23:31）。

## 现场（探针运行前现读）

- `.agents/memory/memory.jsonl`：1 条记录，`op: replace`，无 `v` 字段（legacy），63,746 字符。
- `.agents/memory/MEMORY.md`：63,746 字符，mtime 14:23:31；`MEMORY.archive.md` 不存在。
- journal 折叠结果与渲染逐字节相同，`memoryComparisonKey` 两边相等，`externalRenderWins` 为 false，
  所以任何**新**pass 读到的基线与写路径当时重读的是同一份字节。
- 251 条条目、id 全唯一（上一轮的迁移修复，`f8a99ef`）。

## 两向探针

```bash
node .agents/evidence/2026-12-16-ad4-first-batch-offline/probe.mjs
```

真实输出（rc=0）：

```
case A ok: stale basis refused, journal + render unchanged
case B ok: fresh basis accepted, first batch v:1 written, render + archive follow
live store: chars=63746 truncated=null
```

- **case A（负向控制）**：把 `basisKey` 构造成「比库多一行」的陈旧基线，`recordMemoryDocument(..., {opLog:true, coreChars:64000, basisKey})`
  返回 `written:false`，`errors.log` 恰好是 `the memory changed while this pass's reply was being built`，
  journal 仍 1 条、渲染逐字节不变。这就是 06:28:54Z 那条拒绝的可复现形状。
- **case B（正向）**：用当前库自己读出的基线加一条探针条目，返回 `{written:true, promoted:0, demoted:0}`，
  `errors.log` 为空，journal 变为 2 条，末条键序恰为 `ts/op/v/ops`、`op:"batch"`、`v:1`、
  `ops:[add pitfalls a01]`（`add` 把铸出的 id 写进记录，AD0 裁定 2），渲染恰好增长该条目的长度，
  `MEMORY.archive.md` 由这次写入创建，四段仍可解析。

两个 case 各跑在一份 `/tmp` 的字节副本上；真实库只读。

## 限制

- `errors.log` 不记宿主，所以 06:28:54Z 那次拒绝无法归属到 desktop 还是 web（两个 profile 共用一个
  `MEMORY.md`，各自在 `turn/end` 跑 pass）。
- 探针用仓库 `lib/`（HEAD `f8a99ef`）跑；驻留宿主仍是 pin `abc0518`。两者在这个写路径上的差别只有
  重号 id 的处理与拒绝措辞，与本 case 无关。
