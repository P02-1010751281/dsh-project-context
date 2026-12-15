// Read-only: verify MEMORY.md round-trip and the fit gate that refused the pass.
const ROOT = "/mnt/Data/Projects/dsh-project-context";
const CAP = 64000;
const { loadMemory, isMemoryTruncated } = await import(ROOT + "/lib/project-memory/memory-store.js");
const { sectionsFromMarkdown, renderMemoryDocument } = await import(ROOT + "/lib/project-memory/sections.js");
const { fitMemoryInput } = await import(ROOT + "/lib/shared/conversation.js");
const fs = await import("node:fs/promises");
const loaded = await loadMemory(ROOT, CAP);
const sections = sectionsFromMarkdown(loaded.text);
const control = sections === undefined ? undefined : renderMemoryDocument(sections, CAP);
const ctx = await fs.readFile(ROOT + "/.agents/memory/CONTEXT.md", "utf8");
const fit = fitMemoryInput(loaded.text, ctx, 8192, { reasoning: true }, 49152);
console.log(JSON.stringify({
  memoryChars: loaded.text.length,
  contextChars: ctx.length,
  truncated: isMemoryTruncated(loaded.text),
  damaged: loaded.damaged,
  roundTrip: control !== undefined && control.text === loaded.text && control.sectionDropped === 0 && control.droppedItems === 0 && control.itemTruncated === 0,
  fit: { maxTokens: fit.maxTokens, clipped: fit.clipped, memoryHiddenChars: fit.memoryHiddenChars, contextHiddenChars: fit.contextHiddenChars },
}, null, 2));
