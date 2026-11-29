import fs from "node:fs";
import path from "node:path";
const root = "/mnt/Data/Projects/dsh-project-context";
const lib = (p) => import(root + "/lib/" + p);
const { sectionsFromMarkdown, renderMemoryDocument } = await lib("project-memory/sections.js");
const { MEMORY_SECTIONS } = await lib("project-memory/memory-schema.js");
const file = path.join(root, ".agents/memory/MEMORY.md");
const before = fs.readFileSync(file, "utf8");
const sections = sectionsFromMarkdown(before);
const CAP = 54000;

const REPLACEMENTS = {
  "6d1": "2c-1 已落地：`SettingsPort.current(): unknown` 挂在 `HostContext`（不是 `HostPorts`），每次现读、绝不缓存 volatile；`readLiveSettings` 三级降级（抛错 / undefined / 形状解不出）回退发布方的 entry config；门禁只禁 `src/shared/` 值依赖 `../host/<harness>/`、不能一刀切禁 `../host/`。机制、用例与 `210f909`/`00d9070` 的落地出入在 `docs/host-context-2c1-settings-port-spec.md`。",
  "5d1": "设置拆分的 spec 是 `docs/batch-ac-settings-split-spec.md`：六个拍板点在 §8.3、两个 profile 的 patch 与重启协调在 §8.4；实现是 `src/shared/config.ts` 的四个卡片解析器（`resolveCard` / `resolveSharedConfig` / `resolveMemoryConfig`，错卡键抛 `config key X belongs to …`）与 `src/shared/settings.ts` 的 `publishProjectContextSettings` + `readLiveSettings`；`lib/client.js` 不拆（宿主一个包只发现一个 `exports[./client]`）。",
};

let changed = 0;
for (const spec of MEMORY_SECTIONS) {
  const list = sections[spec.heading.toLowerCase()];
  for (const [index, raw] of list.entries()) {
    const match = raw.match(/（([0-9a-f]{3,4})）\s*$/);
    if (!match) continue;
    const id = match[1];
    if (!(id in REPLACEMENTS)) continue;
    const stamp = raw.slice(match.index);
    list[index] = `${REPLACEMENTS[id]}${stamp}`;
    changed++;
  }
}
if (changed !== Object.keys(REPLACEMENTS).length) throw new Error(`expected ${Object.keys(REPLACEMENTS).length} replacements, made ${changed}`);

const after = renderMemoryDocument(sections, CAP).text;
const reread = sectionsFromMarkdown(after);
if (!reread) throw new Error("rendered document does not parse");
const count = (s) => MEMORY_SECTIONS.reduce((sum, spec) => sum + s[spec.heading.toLowerCase()].length, 0);
console.log(`entries ${count(sections)} -> ${count(reread)}; chars ${[...before].length} -> ${[...after].length}`);
const roundtrip = renderMemoryDocument(reread, CAP).text === after;
console.log("roundtrip byte-identical:", roundtrip);
if (!roundtrip) throw new Error("round trip differs");

// Every literal of the old two entries must still exist: inline in the new entry, or in the owner doc.
const literals = (t) => [...new Set([...(t.match(/`[^`]+`/g) ?? []), ...(t.match(/(?<![\w.])\d[\d.,]*[kKmM%]?(?![\w])/g) ?? [])])];
const owners = ["docs/host-context-2c1-settings-port-spec.md", "docs/batch-ac-settings-split-spec.md", ".agents/memory/MEMORY.md"]
  .map((p) => { try { return fs.readFileSync(path.join(root, p), "utf8"); } catch { return ""; } });
const old = { "6d1": "2c-1 已落地（`210f909` 代码 + `00d9070` 文档）", "5d1": "设置拆分的 spec" };
let lost = [];
for (const spec of MEMORY_SECTIONS) for (const raw of sections[spec.heading.toLowerCase()]) {
  const m = raw.match(/（([0-9a-f]{3,4})）\s*$/); if (!m || !(m[1] in REPLACEMENTS)) continue;
  const original = before.split("\n").find((line) => line.startsWith("- ") && line.endsWith(`（${m[1]}）`));
  for (const lit of literals(original)) if (!owners.some((t) => t.includes(lit))) lost.push(`${m[1]}:${lit}`);
}
console.log(`literals no longer present anywhere: ${lost.length}`, lost.join(" "));
const injectedBefore = (await lib("project-memory/injection.js")).renderProgressiveBody(before, (await lib("project-memory/injection.js")).MEMORY_INJECTION, "zh", root).length;
const injectedAfter = (await lib("project-memory/injection.js")).renderProgressiveBody(after, (await lib("project-memory/injection.js")).MEMORY_INJECTION, "zh", root).length;
console.log(`injection ${injectedBefore} -> ${injectedAfter} chars (${injectedAfter - injectedBefore})`);
if (process.argv.includes("--write")) { fs.writeFileSync(file, after); console.log("written"); }
else console.log("dry run (pass --write)");
