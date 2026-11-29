/**
 * What the model actually sees for one project, measured through the installed plugin build.
 *
 * Usage: node probe.mjs <project-root> [maxMemoryChars]
 *
 * Read-only. Resolves the plugin from the calling profile's node_modules so the numbers describe
 * the code the host is running, not this checkout. Prints the read-cap drops, which sections survive
 * the fold, and the injected memory/context sizes.
 */
const ROOT = process.argv[2];
const CAP = Number(process.argv[3] ?? 48000);
if (!ROOT) throw new Error("usage: node probe.mjs <project-root> [maxMemoryChars]");

const LIB = `${process.env.HOME}/.dsh/profiles/desktop/node_modules/dsh-project-context/lib`;
const { readFileSync } = await import("node:fs");
const { loadMemory } = await import(`${LIB}/project-memory/load.js`);
const { buildMemoryInjection, buildContextInjection } = await import(`${LIB}/project-memory/injection.js`);

const memoryText = readFileSync(`${ROOT}/.agents/memory/MEMORY.md`, "utf8");
const folded = await loadMemory(ROOT, CAP);
console.log("MEMORY file chars", memoryText.length);
console.log("MEMORY folded chars", folded.text.length, "| cappedDropped", folded.cappedDroppedChars);
const injected = buildMemoryInjection(folded.text, ROOT);
console.log("MEMORY injected chars", injected.length);
const kept = ["Project", "Invariants", "Pitfalls", "Index"].filter((h) => injected.includes(`## ${h}`));
console.log("sections present in the injected block", kept.join(", ") || "(none)");

const contextText = readFileSync(`${ROOT}/.agents/memory/CONTEXT.md`, "utf8");
const sliced = contextText.trim().slice(0, 32000);
const contextInjected = buildContextInjection(sliced, ROOT);
console.log("CONTEXT file chars", contextText.length, "| slice", sliced.length, "| injected", contextInjected.length);
console.log("CONTEXT hidden by the read cap", contextText.length - sliced.length);
