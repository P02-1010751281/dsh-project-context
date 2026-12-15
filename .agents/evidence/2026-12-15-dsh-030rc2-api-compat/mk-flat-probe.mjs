// Build a probe tsconfig from a pnpm .pnpm store: index every @deepseek-ai package root by
// reading its own package.json, then map the specifiers this repo imports to its lib/types.
// Usage: node mk-flat-probe.mjs <storeDir> <outTsconfig> <src|client> <spec,spec,...>
import fs from "node:fs";
import path from "node:path";

const REPO = "/mnt/Data/Projects/dsh-project-context";
const [store, out, half, specArg] = process.argv.slice(2);
if (!store || !out || !half || !specArg) {
  console.error("usage: mk-flat-probe.mjs <storeDir> <out> <src|client> <specs>");
  process.exit(2);
}

const index = new Map();
for (const entry of fs.readdirSync(store, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const scope = path.join(store, entry.name, "node_modules", "@deepseek-ai");
  if (!fs.existsSync(scope)) continue;
  for (const p of fs.readdirSync(scope, { withFileTypes: true })) {
    if (!p.isDirectory()) continue;
    const dir = path.join(scope, p.name);
    const pj = path.join(dir, "package.json");
    if (!fs.existsSync(pj)) continue;
    let m;
    try { m = JSON.parse(fs.readFileSync(pj, "utf8")); } catch { continue; }
    if (typeof m.name === "string" && !index.has(m.name)) index.set(m.name, { dir, m });
  }
}

const paths = {};
const missing = [];
for (const spec of specArg.split(",").filter(Boolean)) {
  const at = spec.startsWith("@") ? spec.indexOf("/", 1) : -1;
  const slash = spec.indexOf("/", at === -1 ? 0 : at + 1);
  const name = slash === -1 ? spec : spec.slice(0, slash);
  const sub = slash === -1 ? undefined : spec.slice(slash + 1);
  const found = index.get(name);
  if (!found) { missing.push(spec); continue; }
  const target = sub === undefined ? found.m.exports?.["."] : found.m.exports?.[`./${sub}`];
  const types = sub === undefined
    ? (target?.types ?? found.m.types)
    : (target?.types ?? target?.import?.types);
  if (!types) { missing.push(`${spec} (no types)`); continue; }
  paths[spec] = [path.join(found.dir, types.replace(/^\.\//, ""))];
}

const base = {
  strict: true, skipLibCheck: true, noEmit: true, noUnusedLocals: true,
  verbatimModuleSyntax: true, baseUrl: REPO,
  typeRoots: [path.join(REPO, "node_modules/@types")], paths,
};
const compilerOptions = half === "client"
  ? { ...base, target: "ES2022", module: "ESNext", moduleResolution: "bundler",
      lib: ["ES2023", "DOM", "DOM.Iterable"], jsx: "react-jsx", allowImportingTsExtensions: true }
  : { ...base, target: "ES2022", module: "NodeNext", moduleResolution: "NodeNext",
      lib: ["ES2023"], esModuleInterop: true, types: ["node"] };

fs.writeFileSync(out, JSON.stringify({
  compilerOptions,
  include: [path.join(REPO, half === "client" ? "client" : "src")],
}, null, 2));
console.log(`indexed ${index.size} packages; mapped ${Object.keys(paths).length}`);
console.log("missing:", missing.length ? missing.join(", ") : "(none)");
