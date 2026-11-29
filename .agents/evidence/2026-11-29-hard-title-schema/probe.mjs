import fs from "node:fs";
import path from "node:path";
const root = "/mnt/Data/Projects/dsh-project-context";
const lib = (r) => import(path.join(root, "lib", r));
const { retrievalTitle, retrievalTokens } = await lib("project-memory/retrieval.js");
const { sectionsFromMarkdown } = await lib("project-memory/sections.js");
const { entryTid, stripEntryTid } = await lib("project-memory/retirement.js");
const { MEMORY_SECTIONS } = await lib("project-memory/memory-schema.js");
const cp = (s) => [...s].length;

const doc = fs.readFileSync(path.join(root, ".agents/memory/MEMORY.md"), "utf8");
const sections = sectionsFromMarkdown(doc);
const entries = [];
for (const spec of MEMORY_SECTIONS) for (const raw of sections[spec.heading.toLowerCase()]) {
  const body = stripEntryTid(raw).trim();
  if (!body) continue;
  entries.push({ id: entryTid(raw) ?? "", section: spec.heading, body });
}

/** A candidate explicit title a migration pass could write: the existing label, else a short clause. */
function candidateTitle(body) {
  const flat = body.replace(/\s+/g, " ").trim();
  // A label is the text before the first full-width colon, provided the colon is outside inline code
  // and the label is short enough to be a title rather than a sentence.
  const code = []; let inCode = false;
  for (let i = 0; i < flat.length; i += 1) { if (flat[i] === "`") { inCode = !inCode; continue; } if (!inCode) code.push(i); }
  const colon = flat.indexOf("：");
  if (colon >= 0 && code.includes(colon) && cp(flat.slice(0, colon)) <= 30) return flat.slice(0, colon).trim();
  const clause = retrievalTitle(flat);
  const chars = [...clause];
  const cut = (n) => chars.slice(0, n).join("").replace(/[\s，,、：:；;。.—-]+$/, "").trim();
  if (chars.length <= 30) return cut(chars.length);
  for (let i = 29; i >= 12; i -= 1) if (/[，,、 ]/.test(chars[i])) return cut(i);
  return cut(30);
}

const titles = entries.map((e) => candidateTitle(e.body));
const derived = entries.map((e) => retrievalTitle(e.body));
const added = entries.reduce((n, _e, i) => n + cp(titles[i]) + 1, 0);
const short = titles.filter((t) => cp(t) < 8).length;
const dup = new Map();
for (const t of titles) dup.set(t, (dup.get(t) ?? 0) + 1);
const collisions = [...dup.entries()].filter(([, n]) => n > 1);
const mechanical = entries.filter((e, i) => titles[i] === e.body.slice(0, cp(titles[i]))).length;
const labelCount = entries.filter((e, i) => candidateTitle(e.body) !== retrievalTitle(e.body)).length;

console.log("== A. hard-title migration ==");
console.log(JSON.stringify({
  entries: entries.length,
  addedChars: added,
  avgTitle: (titles.reduce((n, t) => n + cp(t), 0) / titles.length).toFixed(1),
  shortUnder8: short,
  duplicateTitles: collisions.length,
  duplicateExamples: collisions.slice(0, 5).map(([t, n]) => `${n}× ${t}`),
  titlesThatAreBodyPrefixes: mechanical,
  titlesFromExistingLabel: entries.filter((e) => /：/.test(e.body.slice(0, 40))).length,
  changedByCandidateRule: entries.filter((e, i) => titles[i] !== derived[i]).length,
}));
const lineOf = (ts) => entries.map((e, i) => `${e.id}·${ts[i]}`).join("；");
console.log("catalog line with hard titles:", cp(lineOf(titles)), "chars | with derived cap-80:", cp(lineOf(derived)), "chars");
console.log("document chars:", cp(doc), "| cap 54000 headroom:", 54000 - cp(doc), "| doc after titles:", cp(doc) + added);

// == B. ranking with hard titles vs derived titles ==
const CASES = [
  ["记忆撞上限怎么办", "文档逼近 `maxMemoryChars`"],
  ["超限归档瘦身", "dsh-memory-overcap-archive-slim"],
  ["handoff 什么时候自动触发", "自动交接只在 `turn/end` 评估"],
  ["变异怎么证明有效", "变异必须先编译"],
  ["profile 的 pin 怎么抬", "profile pin 有三种形态"],
  ["模型能不能自己查记忆", "注入行以模型为读者"],
  ["注入是整篇还是按段", "注入不是检索"],
  ["工作树干净但文件 mtime 很新", "记忆文档 mtime 新而"],
  ["子代理会不会被交接掉", "`isTopLevel` 门由四个插件都过"],
  ["归档会话的索引行怎么补", "`migrateProjectState`"],
  ["配置键改名会怎样", "配置键改名是破坏性的"],
];
function rankWith(ts, query) {
  const wanted = retrievalTokens(query);
  const ranked = [];
  entries.forEach((e, order) => {
    const tt = new Set(retrievalTokens(ts[order])), bt = new Set(retrievalTokens(e.body));
    let score = 0;
    for (const t of wanted) { if (tt.has(t)) score += 2; else if (bt.has(t)) score += 1; }
    if (score > 0) ranked.push({ id: e.id, order, score });
  });
  ranked.sort((a, b) => b.score - a.score || a.order - b.order);
  return ranked.map((r) => r.id);
}
let hit5hard = 0, hit5derived = 0, hit10hard = 0;
console.log("\n== B. recall with each title shape ==");
for (const [query, phrase] of CASES) {
  const target = entries.find((e) => e.body.includes(phrase));
  if (!target) { console.log(`  [${query}] target phrase not in document: ${phrase}`); continue; }
  const hard = rankWith(titles, query).indexOf(target.id) + 1 || 99;
  const old = rankWith(derived, query).indexOf(target.id) + 1 || 99;
  if (hard <= 5) hit5hard += 1;
  if (old <= 5) hit5derived += 1;
  if (hard <= 10) hit10hard += 1;
  console.log(`  [${query}] ${target.id}: derived #${old} -> hard #${hard}`);
}
console.log(`top-5 hit: derived ${hit5derived}/${CASES.length}, hard ${hit5hard}/${CASES.length}; hard top-10 ${hit10hard}/${CASES.length}`);
