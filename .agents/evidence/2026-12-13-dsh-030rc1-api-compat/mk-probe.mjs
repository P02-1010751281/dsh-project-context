// Build a probe tsconfig that typechecks one half of this repo against an *npm-installed* dsh
// tree (node_modules/@deepseek-ai/*), instead of an unpacked dsh-desktop source checkout.
//
// Usage: node mk-probe.mjs <spec,spec,...> <tree-root> <out-tsconfig> <src|client>
//
// The previous probes (2026-10-03 / 2026-11-22) indexed a store tree's `packages/*/*`; a candidate
// release that exists only on the npm registry has no `packages/` directory, so this variant reads
// each package's own `package.json` from the installed tree. Read-only: writes only the tsconfig.
import fs from "node:fs";
import path from "node:path";

const REPO = "/mnt/Data/Projects/dsh-project-context";
const [specArg, treeRoot, out, half] = process.argv.slice(2);
if (!specArg || !treeRoot || !out || !half) {
	console.error("usage: mk-probe.mjs <spec,spec,...> <tree-root> <out-tsconfig> <src|client>");
	process.exit(2);
}

/** name -> { dir, m } for every package installed under <tree>/node_modules/@deepseek-ai. */
function indexInstalled(root) {
	const index = new Map();
	const nm = path.join(root, "node_modules");
	for (const entry of fs.readdirSync(nm, { withFileTypes: true })) {
		if (!entry.isDirectory()) continue;
		if (entry.name.startsWith("@")) {
			const scope = path.join(nm, entry.name);
			for (const p of fs.readdirSync(scope, { withFileTypes: true })) {
				if (!p.isDirectory()) continue;
				const dir = path.join(scope, p.name);
				const pj = path.join(dir, "package.json");
				if (!fs.existsSync(pj)) continue;
				let m;
				try { m = JSON.parse(fs.readFileSync(pj, "utf8")); } catch { continue; }
				if (typeof m.name === "string") index.set(m.name, { dir, m });
			}
		} else {
			const dir = path.join(nm, entry.name);
			const pj = path.join(dir, "package.json");
			if (!fs.existsSync(pj)) continue;
			let m;
			try { m = JSON.parse(fs.readFileSync(pj, "utf8")); } catch { continue; }
			if (typeof m.name === "string") index.set(m.name, { dir, m });
		}
	}
	return index;
}

const index = indexInstalled(treeRoot);
const paths = {};
const missing = [];
for (const spec of specArg.split(",")) {
	const slash = spec.indexOf("/", spec.startsWith("@") ? spec.indexOf("/") + 1 : 0);
	const name = slash === -1 ? spec : spec.slice(0, slash);
	const sub = slash === -1 ? undefined : spec.slice(slash + 1);
	const found = index.get(name);
	if (!found) { missing.push(spec); continue; }
	const entry = sub === undefined ? undefined : found.m.exports?.[`./${sub}`];
	const types = (sub === undefined
		? found.m.exports?.["."]?.types ?? found.m.types
		: entry?.types ?? entry?.import?.types);
	if (!types) { missing.push(`${spec} (no types: sub=${sub})`); continue; }
	paths[spec] = [path.join(found.dir, types.replace(/^\.\//, ""))];
}

const base = {
	strict: true,
	skipLibCheck: true,
	noEmit: true,
	noUnusedLocals: true,
	verbatimModuleSyntax: true,
	forceConsistentCasingInFileNames: true,
	baseUrl: REPO,
	typeRoots: [path.join(REPO, "node_modules/@types")],
	paths,
};

const compilerOptions = half === "client"
	? {
		...base,
		target: "ES2022",
		module: "ESNext",
		moduleResolution: "bundler",
		lib: ["ES2023", "DOM", "DOM.Iterable"],
		jsx: "react-jsx",
		allowImportingTsExtensions: true,
	}
	: {
		...base,
		target: "ES2022",
		module: "NodeNext",
		moduleResolution: "NodeNext",
		lib: ["ES2023"],
		esModuleInterop: true,
		types: ["node"],
	};

fs.writeFileSync(out, JSON.stringify({ compilerOptions, include: [path.join(REPO, half === "client" ? "client" : "src")] }, null, 2));
console.log(`mapped ${Object.keys(paths).length}:`, Object.keys(paths).join(", "));
console.log("missing:", missing.length ? missing.join(", ") : "(none)");
