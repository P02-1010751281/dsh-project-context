# 打开 `memoryOpLog` 后首笔批次的拒绝：三对重号条目 id

## 观测

2026-12-16 14:13 把两侧 profile 的 `coreChars` 设为 64000、`memoryOpLog` 设为 `true`（HMR 重载，未重启宿主）。14:16:41 的整理 pass 走了 v1 批次路径，随后 `errors.log` 记：

```
2026-12-16T06:16:41.683Z [memory] the memory operation batch was not produced (invalid-entry): entry id eaf appears in both the core and the archive view; the stored memory was kept unchanged
```

store 一个字节都没变（`MEMORY.md` 与 `memory.jsonl` 仍是 10:21:18 的版本），所以那次 pass 只证明了开关生效、写入被拒。

## 成因

`MEMORY.md` 里三对条目共用同一个 3-hex id（`grep -o '（[0-9a-f]\{3\}）$' | sort | uniq -c` 得到 `eaf`×2、`6f0`×2、`228`×2，共 251 条）：

| id | 第一次出现 | 第二次出现 |
|---|---|---|
| `eaf` | `## Invariants` 卡片键值 | `## Pitfalls` 日志过滤 |
| `6f0` | `## Project` 残余·两条设计边界 | `## Pitfalls` 手改文档·靠往返 |
| `228` | `## Project` BatchAD·日志与双视图 | `## Pitfalls` INDEX对账·解析链接目标 |

三位 hex 只有 4096 个，251 条命中的生日碰撞期望约 7.7，三对属于正常量级。`stampEntryIds` 只给缺 stamp 的条目铸造，对已带 stamp 的条目原样保留（含重复）；legacy 写路径又整篇落盘，所以重号一路活到 v1 迁移。v1 的 `opsFromDocument` 用 id 寻址条目，遇到同一文档里重复的 id 直接拒绝——而模型看到的文档本身带重号，回复必然重复，于是每次 pass 都被拒，写端没有自愈路径。

拒绝措辞也是误归因：那对 `eaf` 都在核心视图内，报文却说「appears in both the core and the archive view」。

## 修复

1. 数据：用插件自己的写路径（`withMemoryLock` + `recordMemoryDocument(..., { opLog: false })`，此时 journal 还没有 v1 记录）把后出现的三条重铸为 `592`、`f12`、`796`。`repair.mjs` 默认 dry run，`--write` 才落盘；它保留首个 id、按 `mintEntryId`（正文 sha256 加盐到未用集合）重铸重复项，并要求正文逐条相同、id 唯一、渲染 0 丢失才写。结果：251 条、63,746 字符不变，`MEMORY.md` 只改三个尾标；journal 因超过轮转阈值被折叠成一条 `replace`，旧的 5 条记录在 `memory-log-2026-12-16T06-23-31-543Z-6c647b5a.jsonl`。备份在 `/tmp/memory-backup-20261216-142251-dupids/`。
2. 代码：`stampEntryIds` 在同一文档内按出现顺序保留首个 stamp、重铸重复项（`0a1b…`），`opsFromDocument` 的重号拒绝按视图命名。用例与变异见 `CHANGELOG.md` 未发布段的「Batch AD4 迁移补丁」。

## 复现 dry run

```
node .agents/evidence/2026-12-16-ad4-dup-id-migration/repair.mjs
```

现在应当报 `changes: []`、`bodiesEqual: true`、`idsUnique: true`——库已经修好，脚本退化为只读校验。
