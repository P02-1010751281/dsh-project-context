/**
 * The host half may import only the *root* entry of a dsh package, never a subpath whose export map
 * the upstream line owns.
 *
 * 0.3.0-rc.1 dropped `./brand` from `@deepseek-ai/dsh-llm`'s `exports` while still shipping the file
 * and re-exporting its members from the root. The old `import ... from "@deepseek-ai/dsh-llm/brand"`
 * therefore compiled against the pinned floor and threw `ERR_PACKAGE_PATH_NOT_EXPORTED` on the newer
 * line — a load-time failure that no typecheck against the old pin can see. This gate is textual on
 * purpose: it has to hold for every dsh line, not only the one in `devDependencies` today.
 *
 * Client-half `/client` subpaths are declared exports of their own packages and stay allowed; only
 * `src/host/` is pinned here, because that is the half whose value imports the host resolves.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const hostRoot = path.resolve(import.meta.dirname, "..", "src", "host");

/** Every `.ts` file under `src/host`, recursively. */
function sourceFiles(dir) {
	const out = [];
	for (const name of readdirSync(dir)) {
		const full = path.join(dir, name);
		if (statSync(full).isDirectory()) out.push(...sourceFiles(full));
		else if (name.endsWith(".ts")) out.push(full);
	}
	return out;
}

test("the host half imports dsh packages by their root entry, never a subpath", () => {
	const offenders = [];
	for (const file of sourceFiles(hostRoot)) {
		const text = readFileSync(file, "utf8");
		for (const match of text.matchAll(/from "(@deepseek-ai\/dsh-[^"/]+)\/([^"]+)"/g)) {
			offenders.push(`${path.relative(path.resolve(hostRoot, "..", ".."), file)}: ${match[1]}/${match[2]}`);
		}
	}
	assert.deepEqual(offenders, [], `host imports must name the package root:\n${offenders.join("\n")}`);
});
