# Project Context

Last updated: 2026-11-29T02:50:41.000Z

## Summary

本会话从 session-1ae81f13 交接续接，用户对下一步选「3+4」：先把 `.agents/skills/` 47 篇做深度审计（两个冷读子代理挑出 28 条无法核实的断言，lead 逐条实测，约一半被推翻），提交 `a2717ff docs(skill): settle the items the two readers could not verify` 并已推送；随后转入记忆维护。这一轮具体做了四件事。一、定性「记忆更新失败」：`errors.log` 里 11-27 与 11-28 各一条 `plugin model call failed (SERVER)`（`ECONNRESET` / `POST … /v1/responses: EOF`，均带 502 retry 提示），`memory.jsonl` 最后一条仍是 11-26T07:28、`MEMORY.md` mtime 未变，所以两次 pass 都没写入任何内容，是可重试的上游故障，历史同类签名共 5 次（11-18 至 11-28），属常驻噪声。二、纠正一处写错的残余：`/autolearn` 的 admission / skip 原因句中文化早已完成（`bbfaa20`，`AutolearnRejection` / `AutolearnSkip` 码 + `reasons.ts` 的 `rejectedText` / `skippedText`，随 v0.5.0 发布、`docs/changelog/v0.5.0.md:124`），已从记忆与 Open tasks 里撤掉，提交 `ecf98a3`。三、记忆只剩 1 个字符余量，先按「合并同义重述」机械比对，最高 Jaccard 仅 0.50 且语义不同（治理文档分工 vs 治理文档提交规则），无冗余可删，于是走指针化：把 610 字符的 pin 条目压成 193 字符指针，把它带的 5 个字面量（`#v0.5.0`、`git+ssh://…git#<sha>`、`github:<owner>/<repo>[#<sha>]`、`pnpm install --lockfile-only`、`{commit, repo, type: git}`）搬进 `dsh-profile-github-pin-safety-verify`，顺手把该技能里一段什么都不比的 `git show … >/dev/null` 占位循环换成真能跑的逐文件 sha256 比对循环。验证：消失的反引号字面量 5 个全部落在技能里、无法解释 0 个；渲染往返字节完全一致；条目数 32/102/80/24 不变；`isMemoryTruncated false`；`pnpm docs:check` 135 项 0 失败 rc=0、`pnpm boundary:check` 127 文件 0 失败 rc=0；提交 `6a3f40a`。四、推送被代理出口阻断：`Connection closed by 198.18.0.179 port 443`，8 次重试同一签名；分层诊断显示国内直连 200、`github.com` 解析到 fake-IP、HTTPS 000、ssh 443 被节点关闭，所以是节点故障而非仓库或权限问题，也解释了两次记忆 pass 为何都折在模型调用上（同一条出口）。这两笔随后经 406-12 的 ssh 22 口转发推送成功（`6a3f40a`、`ecf98a3`），远端 `main` 与本地 `HEAD` 同 sha。

## Key points

- 本会话主题两段：先是技能库断言审计（47 篇、28 条冷读「无法核实」、实测约一半被推翻，提交 `a2717ff`），后是记忆余量腾挪与推送诊断。
- 两次「记忆更新失败」定为上游故障：`errors.log` 11-27 `ECONNRESET`、11-28 `EOF`，均 502 可重试；`memory.jsonl` 末条（11-26T07:28）与 `MEMORY.md` mtime 未变，说明两次 pass 没有任何写入，不是记忆损坏。
- `/autolearn` 的 admission / skip 拒因句本地化早已落地（`bbfaa20`：`AutolearnRejection` / `AutolearnSkip` 码 + `src/project-autolearn/reasons.ts` 的 `rejectedText` / `skippedText`，随 v0.5.0），旧的「待改 `AutolearnOutcome` 类型」残余已撤，提交 `ecf98a3`。
- 记忆曾只剩 1 字符余量（53999/54000）；机械相似度比对证明无可合并冗余（最高 Jaccard 0.50 而语义不同），只能走指针化。
- 指针化对象是 610 字符的 pin 条目 → 193 字符指针（指向 `dsh-profile-github-pin-safety-verify`），文档降到 53588 字符，余 412。
- 搬进技能的 5 个字面量：`#v0.5.0`、`git+ssh://…git#<sha>`、`github:<owner>/<repo>[#<sha>]`、`pnpm install --lockfile-only`、`{commit, repo, type: git}`；消失字面量 5 个全部可解释、无法解释 0 个。
- 技能里原有的一段 `git show <sha>:lib/<path> >/dev/null` 占位循环什么都没比对，已替换为真跑的逐文件 sha256 循环（mismatched files: 0 判据）。
- 指针化后验证：往返字节完全一致、条目数 32/102/80/24 不变、`isMemoryTruncated false`、`docs:check` 135 项 0 失败、`boundary:check` 127 文件 0 失败。
- 提交 `6a3f40a docs(memory): buy memory headroom by pointerizing the pin recipe`（2 文件、+15/−1）。
- 推送失败是代理出口节点故障：`Connection closed by 198.18.0.179 port 443`，连续 8 次同签名；国内直连 200、`github.com` 解析到 fake-IP、HTTPS 000，说明本机网络正常而节点出不去。
- 同一出口也解释两次记忆 pass 的模型调用失败——两类失败共用一条代理链路，不是各自的独立缺陷。
- 推送通道：本机代理节点死时，406-12 的 ssh 22 口能到 GitHub 并已认证；用 `GIT_SSH_COMMAND` 的 `ProxyCommand`（`ssh -o BatchMode=yes -W github.com:22 406-12`）转发，外层仍按 443 连以复用 `[github.com]:443` 的已知主机键，不改任何配置。
- 两笔已推送（`6a3f40a`、`ecf98a3`），远端 `main` 与本地 `HEAD` 同 sha；随后 10:46 的 pass 把 MEMORY.md 重写到 53998/54000（余 2）。
- 10:46 的 pass 把 4 条合并成 2 条（floor 与 envelope、两条丢失相关 pitfall）；逐条字面量核验 27/27 齐全，唯一简写掉的 `sessionProjections.snapshot()` 已按渲染器补回并等长补偿，0 丢条。
- 此前审计结论仍成立：`pnpm test` 832 例全通过，裸 `node --test` 跑 840 并红 2 条（把 `test/fixtures/host-contract/*.ts` 当用例），`node --test test/` rc=1，RULES 6.6 判据准确。
- 上一轮交接里 `RULES.md` §11 待裁定已过期：`consolidate.ts` 于 2026-11-23 拆开（1241 → 617 行），§3.2 不再声明基线，最大源文件 `report.ts` 801 行。
- desktop 装载证据与 `--verify-only` 只能由用户在停机窗口取；desktop `--dump-config` 被 Electron 独占拒绝，web / ctxdev 可跑。

## Open tasks

- 已推送 `6a3f40a`、`ecf98a3`：本机 443 出口仍被代理节点挡住，经 406-12 的 ssh 22 口转发完成，`git ls-remote` 与本地 `HEAD` 同 sha。
- 仅用户可做：从运行中宿主取 desktop 装载证据（`dsh --profile desktop --dump-config` 被 Electron 独占拒绝），及在停机窗口跑 `/etc/nixos/scripts/dsh-desktop-restart.sh --verify-only`。
- 仅用户可做：`/memory update`，以及重建客户端后跑一次命令、硬刷新看回执真实折叠效果。
- 仅用户可做：活 RPC（`session/agent-busy`、`workspace/archiveSession`）的拒绝形状——参数形状只在运行中方法表里，且不跨重启沿用。
- 406-12 需用户重启一次才加载 0.5.0；重启后现读其 `cordis.patch.yml` 与 loader 条目 config 验四个命名空间与 shared 上限值，不看 `--verify-only` 整体 RESULT。
- 406-12 的 pin 保持用户手写的 `github:P02-1010751281/dsh-project-context` 不变（用户已裁定）；其上三个 `.bak-20261124-*` 与 `/tmp/vendor-0.4.3-tgz` 待用户确认后清理。
- SH-10 接线前仍差：真实 `performHandoff`/`scheduleRetirement` 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 `ManualCompactionError` 码。
- 接第二个宿主前的三件缺口（`docs/host-context-2c-design.md` §6）：服务 getter 进契约、事件时序写进契约。
- 待用户回答：`--verify-only` 回落到 19387 的假失败是否写进 `docs/`；`include:subagent-claude-code` 为何 enabled 未 active。
- P0 补强与 AOCI 可选动作 A/B 未启动；`overview-cache.v3` 里指向已删探针路径的失效键待在重启窗口决定是否清。
- 记忆余量只剩 2 字符（53998/54000，10:46 pass 用回了上轮腾出的空间）：下次记账前先合并同义重述或指针化，动前按「加事实不丢条目」判余量。

<!-- latest-session-title: 记忆余量腾挪与推送受阻：指针化 pin 配方后两笔提交待推 -->
