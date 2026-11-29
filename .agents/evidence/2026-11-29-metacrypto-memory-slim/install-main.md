# 406-12 插件安装：0.5.0 tag → main（含检索层，2026-11-29）

14:40 +0800 执行。目的：让 406-12 的桌面宿主在下次启动时带上 `b35ee06` 起的检索层
（条目目录 + `/memory find`），而不是停在 `v0.5.0` tag。

## 改了什么

- specifier 未动：`~/.dsh/profiles/desktop/package.json` 仍是用户手写的
  `github:P02-1010751281/dsh-project-context`（无 sha，跟随默认分支）。
- 只让锁文件重解析：`pnpm update dsh-project-context`，用 profile 自记录的 pnpm `11.28.5`
  （`~/.local/share/dsh-desktop/0.2.2-rc.3/primary-runtime/dependencies/pnpm/bin/pnpm.mjs`，
  与 `node_modules/.modules.yaml` 的 `packageManager` 一致；PATH 里的 `pnpm` 是 12.4.1，未使用）。
- 锁文件 resolution：`28d24597b9770f501b782728951d843ce3f0044e`（0.5.0 tag）
  → `e96c7aa12a4559981db58525bef58542d645a539`（= 本仓 `origin/main`；406-12 上
  `git ls-remote` GitHub 镜像的 `refs/heads/main` 也是同一 sha）。

## 证据

- 备份：`/tmp/ctx-bump-backup-20261129-144051/`（`package.json`、`pnpm-lock.yaml`、旧
  `dsh-project-context/` 整包 tgz；sha256 依次 `deda6f79…`、`0867be81…`、`7abd7acd…`）。
- 安装 rc=0：`Done in 8.4s using pnpm v11.28.5`；`[WARN] Issues with peer dependencies found`
  与安装前同一条，没有新增失败。
- 逐文件：安装后 `lib/` 的 257 个文件与本仓 `e96c7aa` 工作树的 `lib/` sha256 清单逐行相同
  （`diff` rc=0），`lib/client.js` sha256 `fe2817e5…`。
- 新符号在位：`lib/project-memory/retrieval.js` 与 `.d.ts` 存在、`lib/shared/gitignore.js`
  含 `index.json`、ESM 导入成功（导出 16 个名字，含 `catalogFromDocument` / `retrievalLineSync` /
  `searchMemory`）。
- 目录预检：用 406-12 自己的新 `lib/` 在 `/tmp` 影子根上跑（不写真实记忆目录）——
  `MEMORY.md` 可解析、目录 `catalogStateSync → ok`、注入行 61 字符
  `目录：.agents/memory/index.json（91 条，/memory find <关键词> 可查）。`

## 生效前置

重启才生效：运行中的宿主仍加载旧模块。重启后首个 `agent/created` 会建
`.agents/memory/index.json`（已在 `MEMORY_GITIGNORE_LINES` 与本仓 `.agents/memory/.gitignore` 里忽略）。

## 观察（未归因）

14:37:40 +0800，406-12 的 `MEMORY.md` 与 `CONTEXT.md` 在同一瞬间被重写
（21,264 / 22,215 字符；91 条 = 22 / 32 / 24 / 13；`CONTEXT.md` 带
`Last updated: 2026-11-29T14:38:00+08:00`）。但 `memory.jsonl` 仍停在 11-11 16:30、
没有新的 `MEMORY.md.memory-backup-*`、`errors.log` 无新行——不是本插件的写路径，
来源未确证（可能是那台机器上的另一个写者或人工操作）。
