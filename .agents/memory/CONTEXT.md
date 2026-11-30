# Project Context

Last updated: 2026-11-30T01:55:35.617Z

## Summary

本会话从 session-fea6ab75 交接续接，主线仍是「主题·结论」标签纪律的落地验收，两个拦路问题本轮各推进一部分。cap：本机 cap 已从 54,000 抬到 60,000（desktop 与 web 两个 profile 的 `cordis.patch.yml`，都留了 `.bak`），理由是段目标 0.9 让「按目标写」在 cap 接近内容量时等价于每轮砍一成；抬后段目标合计 53,928 > 当前内容 48,082，砍的指令消失。pin：两个 profile 都已从 b35ee06 抬到 62c0f97（HEAD = origin/main，现读），用各自 store 里的 pnpm（desktop 11.27.0、web 12.9.0）安装，`lib/` 257 个受跟踪文件逐个 sha256 与 `git show 62c0f97:<path>` 相等、0 不匹配，`MEMORY_LABEL_RULE` 在装进去的字节里；宿主进程 114431 启动于 09:38:56，晚于安装时间 09:36:50，所以新构建确实在跑。然后用户跑 `/memory update`，回执是 `unchanged`「整理已运行，但没有产生新的记忆或上下文」；真因是 `consolidate.ts:555` 的 `semanticEmpty && existing.text.trim()` 把模型的对话式空回复当「非记忆文档」拒绝，库字节不变（journal 末条 2026-11-30T01:23:11.177Z、`MEMORY.md` 48,082 字符、mtime 09:23）；该签名在 `errors.log` 里历史共 12 次（首次 2026-11-22），是闸不是缺陷。抬 cap 解决了「逼着砍」，同时暴露出「没有砍的理由时模型可能什么都不返回」——提示词只写 aim for about，没有一条要求 no-op 也原样回四段文档。标签规则的真实读数仍未取到；上一 pass 压掉的 39 个唯一反引号字面量仍未补回。

## Key points

- HEAD = origin/main = 62c0f977（现读），工作树本轮无 src 改动；上一轮那条未提交的 docs(memory) 已随提交落地，`MEMORY.md` 现 48,082 字符（wc -m，读前现测）。
- cap 60,000 已在两个 profile 的 `cordis.patch.yml` 改好并留 `.bak`；宿主重启后已生效（重启先于用户跑 update）。
- pin：desktop/web 的 `package.json` 只改依赖行，`pnpm-lock.yaml` 只有该依赖的 specifier/version/resolution 三处变；备份 `package.json.bak-20261130-0931-pin62c0f97`、`pnpm-lock.yaml.bak-20261130-0931-pin62c0f97`。
- 逐文件校验：两个 profile 各 257 文件 0 不匹配（含 `lib/client.js`）；另确认 `46492e1` 的四个 `markdown: false` 与 `c6ab3f1` 的目录行双读者已在安装字节里。
- 直连 ssh.github.com:443 被挡（`Connection closed by 198.18.0.179`）；默认 ssh 先用 gcr agent 的钥匙被 GitHub 拒 `Permission denied (publickey)`；稳定路径是 `GIT_SSH_COMMAND` 带 `IdentitiesOnly=yes -i ~/.ssh/id_ed25519` 加 `ProxyCommand="ssh -W %h:%p 406-12"`，单次安装约 7.6 秒。
- 安装噪声（既有的，不是问题）：`Installing a dependency from a non-existent directory: …subagent-claude-code` 与 peer dependencies 警告（记忆 ea7 / f37 一类）。
- 本次 update 的日志签名「the consolidation reply was not a writable memory document」在 errors.log 里历史 12 次：11-22、11-23×2、11-26、11-29、今天；判据必须 `grep -n '^20..-..-..T..:..:..' .agents/memory/errors.log`，不能数会话回显。
- 回执文本 `整理已运行，但没有产生新的记忆或上下文。` 对应 `report.ts:342` 的 `status === "unchanged"`、`kind: success`；`semanticEmpty` 判定在 `consolidate.ts:555`，只在库里已有非空文档时才拒绝。
- 抬 cap 的副作用链：目标合计 53,928（60,000 布局）> 48,082 内容 → 模型认为无事可做 → 回一句话 → 被闸拒；以前「永远超目标」掩盖了这个洞。
- 上轮 09:14 那次 pass 的损失仍待处理：54,000 → 47,572（后经后续 pass 到 48,082），232→231 条，逐行抽验 112 个反引号 token 消失、39 个在仓库别处无副本（`-W github.com:22`、`Property 'size' does not exist`、`childRow(…, running, …)`、`START LINE BLANK`、`bare missing`、`dsh-plugin-market` 等），tier C 与整篇重写闸都报 0。
- 注入成本约束仍在：内联段（Invariants + Pitfalls）才是每轮成本，60,000 布局下约 34,968 → 约 40,000 量级；Project/Index/Summary 已是指针面。

## Open tasks

- 先让用户再跑一次 `/memory update`（模型重抽，大概率正常返回文档），取标签规则的第一个真实读数：`pnpm check:memory-labels` 的 compliant/total、`git diff --numstat .agents/memory` 净增、逐行反引号 token 抽验。
- 若再次空回：写一条提示词补丁「no-op 也必须经 `record_memory` 原样返回四段文档，绝不返回对话式答复」，出 diff 交用户审（稳定面，未获批不动），并新增一条钉住该行为的用例。
- 补回上轮丢掉的 39 个唯一字面量（逐条按 HEAD 判定是否仍成立，仍成立的写回 `MEMORY.md`，全程字节相同往返 + 字面量守恒证明；不成就回滚）。
- 把当前未提交的 `MEMORY.md` + `CONTEXT.md` 随同一笔 `docs(memory)` 提交，只 stage 这两个路径。
- 形态裁定仍待用户：是否接受全指针化（约 10K 字符、记忆变按需检索），前置是检索质量（前 5 命中 8/12）；不做则接受每轮注入涨约 5,000 字符。
- 召回缺口：bb6 与 c95 的查询词不在正文；`/memory find` 的 `RETRIEVAL_FIND_LIMIT` 5 是否放宽到 10–20。
- 侧车标题设计搁置：只有首句标签被证明守不住预算或保真时才做，届时标题元数据放 journal、`index.json` 仍是可弃投影、正文不动、`tidFor`/`stampEntryIds` 不碰，并先给 `searchMemory` 加读取路径。
- 406-12：宿主重启后才加载已抬到 main 的包，重启后在同机跑一次 `/memory update` 让插件 adopt 外部改写，再验 `/memory find handoff` 与提示末尾目录行。
- subagent-codex 的 pin 失效（`auto/claude-opus-5-5` 不在网关目录 `~/.codex/magpie-models.json`），是否改钉属用户决定，按 `- id: subagent-codex` 键定位。
- SH-10 接线前仍差：真实 performHandoff/scheduleRetirement 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 ManualCompactionError 码。
- 待裁定：`--verify-only` 回落到 19387 的假失败是否写进 docs/；`subagent-claude-code` 的 store 路径缺失改 profile 还是重建 store；406-12 的 MEMORY-ARCHIVE.md / CONTEXT-LEDGER.md 是否进那个项目的 git。
- 回滚/备份件确认无碍后清理：`/tmp/mem-headroom-20261129`、`/tmp/pin-backup-20261129`、406-12 `/tmp/mcl-memory-before-20261129`、`.bak-20261124-*`、`/tmp/vendor-0.4.3-tgz`，以及本轮的 `*.bak-20261130-0931-pin62c0f97` 四个文件。

<!-- latest-session-title: cap 抬到 60000、pin 抬到 62c0f97 且重装校验通过，但 /memory update 因空回复被闸拒绝 -->
