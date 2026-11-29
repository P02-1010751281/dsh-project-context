import fs from "node:fs";
const root = "/mnt/Data/Projects/dsh-project-context";
const lib = (p) => import(root + "/lib/" + p);
const { loadMemory } = await lib("project-memory/load.js");
const { isMemoryTruncated } = await lib("project-memory/document.js");
const { sectionsFromMarkdown, renderMemoryDocument } = await lib("project-memory/sections.js");
const { MEMORY_SECTIONS } = await lib("project-memory/memory-schema.js");
const { MEMORY_INJECTION, renderProgressiveBody } = await lib("project-memory/injection.js");
const text = fs.readFileSync(root + "/.agents/memory/MEMORY.md", "utf8");
const loaded = await loadMemory(root, 54000);
const sections = sectionsFromMarkdown(text);
const rendered = renderMemoryDocument(sections, 54000);
const injected = renderProgressiveBody(text, MEMORY_INJECTION, "zh", root);
console.log(JSON.stringify({
  fileChars: [...text].length,
  loadedChars: [...loaded.text].length,
  same: loaded.text === text,
  cappedDropped: loaded.cappedDroppedChars ?? 0,
  truncated: isMemoryTruncated(loaded.text),
  roundtrip: rendered.text === text,
  sectionDropped: rendered.dropped?.sectionDropped ?? 0,
  droppedItems: rendered.dropped?.droppedItems ?? 0,
  itemTruncated: rendered.dropped?.itemTruncated ?? 0,
  entries: MEMORY_SECTIONS.reduce((s, spec) => s + sections[spec.heading.toLowerCase()].length, 0),
  injectedChars: injected.length,
}, null, 1));
