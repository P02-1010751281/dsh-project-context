import fs from "node:fs";
import path from "node:path";
const root = "/mnt/Data/Projects/dsh-project-context";
const lib = (p) => import(root + "/lib/" + p);
const { sectionsFromMarkdown } = await lib("project-memory/sections.js");
const { entryTid, stripEntryTid } = await lib("project-memory/retirement.js");
const { MEMORY_SECTIONS } = await lib("project-memory/memory-schema.js");
const doc = fs.readFileSync(root + "/.agents/memory/MEMORY.md", "utf8");
const sections = sectionsFromMarkdown(doc);
const rows = [];
for (const spec of MEMORY_SECTIONS) for (const raw of sections[spec.heading.toLowerCase()]) {
  const body = stripEntryTid(raw).trim();
  rows.push({ id: entryTid(raw) ?? "", section: spec.heading, body, chars: [...body].length });
}
const longest = rows.filter((r) => r.chars >= 375).sort((a, b) => b.chars - a.chars);
console.log(`${longest.length} entries >=375 chars, ${longest.reduce((s, r) => s + r.chars, 0)} chars`);

// Which files could own the detail? Anything the entry names by path, plus the skills/doc corpus.
const corpus = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full);
    else if (e.name.endsWith(".md")) corpus.push({ file: path.relative(root, full), text: fs.readFileSync(full, "utf8") });
  }
};
walk(path.join(root, ".agents/skills"));
walk(path.join(root, "docs"));
console.log("corpus docs", corpus.length);
const literals = (body) => [...new Set([...(body.match(/`[^`]+`/g) ?? []), ...(body.match(/(?<![\w.])\d[\d.,]*[kKmM%]?(?![\w])/g) ?? [])])];
for (const r of longest) {
  const lits = literals(r.body);
  const missing = lits.filter((lit) => !corpus.some((c) => c.text.includes(lit)));
  const named = [...r.body.matchAll(/\.agents\/skills\/[a-z0-9-]+\/SKILL\.md|docs\/[a-z0-9-]+\.md/g)].map((m) => m[0]);
  console.log(`${r.id} ${r.section} ${r.chars} chars, ${lits.length} literals, ${missing.length} nowhere else, owners ${named.join(",") || "-"}`);
  if (missing.length) console.log("   only here:", missing.slice(0, 6).join(" "));
}
