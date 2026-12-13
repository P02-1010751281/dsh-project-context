# Project Context

Last updated: 2026-12-13T09:23:04.281Z

## Summary

本会话从 session-5850c3ac 交接，先核对磁盘与宿主现状，再做 dsh 0.3.0-rc.1 的兼容预检并落地唯一断点。事实：本机尚未升级——`dsh --version` 仍是 0.2.2-rc.5，store 里 0 个 `*dsh-desktop-0.3*` 目录，宿主 pid 5809（16:46:57 启动）跑 `115i5c1…-dsh-desktop-0.2.2-rc.5`；`/etc/nixos/pkgs/dsh/dsh-lib.nix` 有一份不属于本会话的在途改动（`0.3.0-rc.1` + `rev bb6cdc3…`、`pnpmDeps.hash = lib.fakeHash`、注释写临时走 406-12 隧道），未触碰。预检改用 npm 树：store 没有候选线，从 registry 装 `@deepseek-ai/dsh@0.3.0-rc.1` 全家（666 包）成临时树，用新写的 `mk-probe.mjs` 扫 `node_modules/@deepseek-ai/*`；控制组对当前地板 rc=0/0 error，host 108/108 与 client 563/563 条 dsh 解析都落在候选树，敏感度把 `dsh-session` 指到 `dsh-llm` 的声明得 rc=2/15 error。唯一真实断点：0.3.0-rc.1 从 `@deepseek-ai/dsh-llm` 的 `exports` 删掉 `./brand`，`src/host/dsh/llm.ts` 原来从子路径导入 `ReasoningEffortId`，对着 devDeps 钉的 0.2.2-rc.5 能编译、装到新线是加载期 `ERR_PACKAGE_PATH_NOT_EXPORTED`（整条 apply 起不来）。改为包根导入，新增 `test/host-import-surface.test.mjs` 钉住 `src/host/` 不出现 dsh 子路径；变异改回 `/brand` 该用例红、其余 894 条绿。逐包 `exports` diff：`dsh-commands/brand`、`dsh-session/{fork,surface}` 也被删但本包不用，`isSurfaceEligibleType` 仍从根导出；client 半边对 0.3.0-rc.1 0 error，React 19 三处 API 无命中。门禁：typecheck 0、build 0（client.js 83262 B）、test 895 pass / 0 fail、docs:check 137 项 0 失败、boundary 129 文件 0 失败、labels 238/238、skill-style 0 violation、`git diff --exit-code -- lib` 0。提交 `a806e77` 首次推送被代理挡（`Connection closed by 198.18.0.179`），经 406-12 跳板成功；desktop/web pin 都改成 `#a806e77…`，两份 lock 的 `resolution.commit` 一致，逐文件 sha256 各 259 files / 0 mismatch / 0 missing。依赖门：peer `>=0.2.2-rc.5` 在 `includePrerelease` 下接受 0.3.0-rc.1，`cordis ^4.0.2` 对 4.2.0、`schemastery ^3.18.2` 对 3.20.0、node `^24.22.3` 对本机 v24.22.3 都满足。devDependencies 未抬，仍是 0.2.2-rc.5；运行时行为面只能等真实 0.3.0-rc.1 宿主起来再验。

## Key points

- 唯一断点：0.3.0-rc.1 的 `@deepseek-ai/dsh-llm` `exports` 删了 `./brand`（文件与成员仍在包根），旧子路径导入在旧线上能编译、新线是加载期 `ERR_PACKAGE_PATH_NOT_EXPORTED`，插件整条 apply 起不来。
- 修复：`src/host/dsh/llm.ts` 改为从 `@deepseek-ai/dsh-llm` 包根导入 `ReasoningEffortId`；新增 `test/host-import-surface.test.mjs`（`src/host/` 下任何 dsh 子路径导入即红），变异已验红。
- 同批被删的子路径：`dsh-commands/brand`、`dsh-session/{fork,surface}`——本包不用；`dsh-session` 的 `isSurfaceEligibleType` 仍从根导出。
- 探针方法：store 无候选线时从 npm 装临时树（666 包）、扫 `node_modules/@deepseek-ai/*`；`cordis` 必须映射候选树自己的 4.2.0，否则 `Context` 增强消失、报一墙假错。
- 预检结论：host 108/108、client 563/563 条解析落在候选树、0 条回落本仓；控制组 rc=0；敏感度 rc=2/15 error；其余面（事件名 7 个、`contextBreakdown`/`todos` 键、client 服务）无破坏。
- 门禁（2026-12-13）：typecheck 0、build 0（client.js 83262 B）、test 895 pass / 0 fail、docs:check 137/0、boundary 129/0、labels 238/238、skill-style 0、`lib/` 与 `src/` 一致。
- 提交 `a806e77` 已推送（首次推送被代理 fake-IP 挡，走 406-12 跳板成功）；desktop/web pin 均 `#a806e77…`，两 lock `resolution.commit` 一致，逐文件 sha256 各 259 files / 0 mismatch。
- 依赖门：peer `>=0.2.2-rc.5` 在 `includePrerelease:true` 下接受 0.3.0-rc.1；cordis 4.2.0、schemastery 3.20.0、node v24.22.3 都满足。
- 本机宿主仍是 0.2.2-rc.5（pid 5809、16:46:57 启动、store `115i5c1…`）；`/etc/nixos` 的 0.3.0-rc.1 改动（fakeHash + 隧道）是另一会话在推进。
- 证据：`.agents/evidence/2026-12-13-dsh-030rc1-api-compat/`（`README.md`、`mk-probe.mjs`、`logs/`）；CHANGELOG 未发布段与 `docs/development.md` 的 host 值依赖段落已同笔更新。
- 记忆：238 条、标签 238/238 合规；本次新增两条 pitfall（子路径导出加载期才炸、候选线 npm 树探针）。

## Open tasks

- 待用户决定：`devDependencies` 是否抬到 0.3.0-rc.1——倾向等 `/etc/nixos` 真 switch 后再抬，peer 下限可留 `>=0.2.2-rc.5`。
- 宿主升级本身不属本会话（`/etc/nixos/pkgs/dsh/dsh-lib.nix` 的 fakeHash 与 406-12 隧道是另一会话在推进）；switch 后宿主会加载 `a806e77`，需验运行时行为面（命令、投影、压缩交互）。
- 记忆治本仍是 Batch AD：`docs/batch-ad-memory-mechanism-spec.md` 的 AD0 冻结数据模型与迁移/拒绝语义 → AD1 操作日志 → AD2 档案读取 → AD3 核心/档案与两个预算 → AD4 提示词。
- 406-12：该机 `cordis.patch.yml` 仍是 `maxMemoryChars: 48000`，宿主重启后需在同机跑一次 `/memory update` 让插件 adopt 外部改写，再验 `/memory find handoff` 与提示末尾目录行。
- 待用户决定：是否跑 `/autolearn bind` 给未建基线的技能补基线（只让将来的删除可判）。
- 待用户裁定：`rejectCandidate` 无拒绝账本（被拒主题下次会重新提议）是否补一条拒绝记录。
- 待用户裁定：是否做 `/memory doubt`/`retire` 之外的批量入口。
- 技能语料剩余项：白话书面语仍只能靠审查；「简洁」只有上限；技能仍平铺无族入口；`references/` 通道已建（`75c78ee`）但尚未把任何技能正文迁进去。
- 召回缺口：`bb6`/`c95` 的正文措辞缺口；`RETRIEVAL_FIND_LIMIT` 5 是否放宽到 10–20；是否给 `MEMORY_KEEP_RULE` 补独立用例。
- desktop profile 的 `created-plugins/5f035490-…` 与 `.dsh-created-plugins/` 源目录已无引用、保留着；是否删除待用户决定。
- subagent-codex 的 pin 失效（`auto/claude-opus-5-5` 不在网关目录），是否改钉属用户决定，按 `- id: subagent-codex` 键定位。
- SH-10 接线前仍差：真实 performHandoff/scheduleRetirement 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 ManualCompactionError 码。
- 如需第二份独立 AD 评审：`opus-review` 失败，可换 Sonnet 5.5 或 Kimi K3.1 Pro。
- 待裁定的小项：`--verify-only` 回落到 19387 的假失败是否写进 docs/；`subagent-claude-code` 的 store 路径缺失改 profile 还是重建 store；406-12 的 `MEMORY-ARCHIVE.md`/`CONTEXT-LEDGER.md` 是否进那个项目的 git。

<!-- latest-session-title: dsh 0.3.0-rc.1 兼容预检：brand 子路径修复、pin 抬到 a806e77 -->
