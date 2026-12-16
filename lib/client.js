window.__ModuleLoader__.load({
	id: "dsh-project-context",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// client/index.ts
var index_exports = {};
__export(index_exports, {
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(index_exports);

// src/project-handoff/marker.ts
var HANDOFF_TITLE_PREFIX = "\u21AA handoff \xB7 ";
function handoffSwitchDeferred(state) {
  return state !== void 0 && (state.phase !== "plain" || state.draft.trim().length > 0);
}
function noPlan() {
  return { seed: false, markSeen: [], deferred: false };
}
function planHandoffWatch(input) {
  if (typeof input.phase === "string" && input.phase !== "ready") return noPlan();
  if (!input.seeded) return { seed: true, markSeen: [], deferred: false };
  const markSeen = [];
  for (const row of input.rows) {
    if (row.origin === "subagent") {
      markSeen.push(row.id);
      continue;
    }
    if (row.cwd !== void 0 && input.currentCwd !== void 0 && row.cwd !== input.currentCwd) {
      markSeen.push(row.id);
      continue;
    }
    if (typeof row.title !== "string") continue;
    if (!row.title.startsWith(HANDOFF_TITLE_PREFIX)) {
      markSeen.push(row.id);
      continue;
    }
    if (input.current !== void 0 && handoffSwitchDeferred(input.composer)) {
      return { seed: false, markSeen, deferred: true };
    }
    return { seed: false, markSeen, open: row.id, deferred: false };
  }
  return { seed: false, markSeen, deferred: false };
}

// src/host/dsh/services.ts
function watchSessionsOf(ctx) {
  return ctx.get("sessions");
}
function watchConversationOf(ctx) {
  return ctx.get("conversation");
}

// src/project-handoff/watch.ts
function inputSnapshot(conversation, id) {
  if (conversation === void 0 || id === void 0) return void 0;
  try {
    const state = conversation.input.shell(id).state.getSnapshot();
    if (typeof state !== "object" || state === null) return void 0;
    const { draft, phase } = state;
    if (typeof draft !== "string" || typeof phase !== "string") return void 0;
    return { draft, phase };
  } catch {
    return void 0;
  }
}
function watchHandoffSwitch(ctx) {
  const sessions = watchSessionsOf(ctx);
  if (sessions === void 0) return () => void 0;
  const conversation = watchConversationOf(ctx);
  const seen = /* @__PURE__ */ new Set();
  let seeded = false;
  let composerOff;
  let composerFor;
  const stopComposerWatch = () => {
    composerOff?.();
    composerOff = void 0;
    composerFor = void 0;
  };
  const watchComposer = (current) => {
    if (composerFor === current && composerOff !== void 0) return;
    stopComposerWatch();
    if (conversation === void 0 || current === void 0) return;
    try {
      const state = conversation.input.shell(current).state;
      if (typeof state.subscribe !== "function") return;
      composerFor = current;
      composerOff = state.subscribe(() => {
        stopComposerWatch();
        scan();
      });
    } catch {
    }
  };
  const titleOf = (id) => {
    try {
      return sessions.binding(id)?.session.projections.faceOf("title").getSnapshot();
    } catch {
      return void 0;
    }
  };
  const scan = () => {
    const state = sessions.list.getSnapshot();
    const current = state.current === void 0 ? void 0 : String(state.current);
    const rows = [];
    for (const id of state.ids) {
      const key = String(id);
      if (seeded && seen.has(key)) continue;
      const summary = state.byId[key];
      rows.push({ id: key, origin: summary?.origin, cwd: summary?.cwd, title: titleOf(id) });
    }
    const plan = planHandoffWatch({
      phase: state.phase,
      seeded,
      current,
      currentCwd: current === void 0 ? void 0 : state.byId[current]?.cwd,
      composer: inputSnapshot(conversation, current),
      rows
    });
    if (plan.seed) {
      seeded = true;
      for (const row of rows) seen.add(row.id);
      stopComposerWatch();
      return;
    }
    for (const id of plan.markSeen) seen.add(id);
    if (plan.open !== void 0) {
      try {
        sessions.open(plan.open);
        seen.add(plan.open);
        stopComposerWatch();
      } catch {
      }
      return;
    }
    if (plan.deferred) watchComposer(current);
    else stopComposerWatch();
  };
  const unsubscribe = sessions.list.subscribe(scan);
  scan();
  return () => {
    unsubscribe();
    stopComposerWatch();
  };
}

// client/panel/styles.ts
var STYLE_ID = "dsh-local-project-panel:styles";
var STYLES = `
.dshPpmPage{display:flex;flex:1 1 auto;flex-direction:column;height:100%;min-width:0;min-height:0;color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-family);font-size:var(--dsh-content-font-size-secondary,13px);line-height:1.5}
.dshPpmHeader{display:flex;flex:0 0 auto;gap:8px;align-items:center;box-sizing:border-box;min-height:38px;padding:4px 8px 4px 16px;border-bottom:.5px solid var(--dsw-alias-border-l3)}
.dshPpmHeading{display:flex;flex:1 1 auto;flex-direction:column;min-width:0}
.dshPpmTitle{font-weight:500;font-size:14px;line-height:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dshPpmSub{color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dshPpmTools{display:flex;flex:0 0 auto;flex-direction:column;gap:8px;padding:10px 16px 8px}
.dshPpmFilter{width:100%}
.dshPpmBody{flex:1 1 auto;min-height:0;overflow:auto;padding:2px 0 10px;scrollbar-gutter:stable}
.dshPpmGroup{display:flex;gap:6px;align-items:baseline;padding:12px 16px 4px;color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12)}
.dshPpmGroupName{color:var(--dsw-alias-label-secondary);font-weight:500}
.dshPpmEntries{display:flex;flex-direction:column;margin:0;padding:0;list-style:none}
.dshPpmEntry{display:flex;flex-direction:column;gap:4px;padding:3px 8px 3px 16px;border-radius:var(--dsw-radius-sm)}
.dshPpmEntry:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dshPpmRow{display:flex;gap:8px;align-items:center;min-width:0}
.dshPpmId{flex:none;padding:0 4px;border-radius:var(--dsw-radius-xs);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-tertiary);font-family:var(--ds-font-family-code);font-size:11px;line-height:18px}
.dshPpmLabel{flex:1 1 auto;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.dshPpmMarks{display:flex;flex:none;gap:4px}
.dshPpmMark{display:flex;gap:6px;align-items:center;min-width:0;padding:0 0 2px}
.dshPpmReason{flex:1 1 auto;min-width:0;padding:0;overflow:hidden;text-align:left;white-space:nowrap;text-overflow:ellipsis;color:var(--dsw-alias-label-secondary);font:inherit;background:none;border:0;cursor:pointer}
.dshPpmReason:hover{color:var(--dsw-alias-label-primary);text-decoration:underline}
.dshPpmReasonEmpty{color:var(--dsw-alias-label-dimmed)}
.dshPpmEditor{padding:2px 8px 6px 0}
.dshPpmItem{display:flex;flex-direction:column;gap:3px;padding:6px 16px}
.dshPpmItemHead{display:flex;gap:8px;align-items:center;min-width:0}
.dshPpmName{flex:1 1 auto;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-family:var(--ds-font-family-code);font-size:12px}
.dshPpmDesc{display:-webkit-box;overflow:hidden;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;-webkit-box-orient:vertical;-webkit-line-clamp:2}
.dshPpmMeta{color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12)}
.dshPpmFoot{display:flex;flex:0 0 auto;gap:8px;align-items:center;box-sizing:border-box;min-height:38px;padding:4px 12px 4px 16px;border-top:.5px solid var(--dsw-alias-border-l3)}
.dshPpmFootNote{flex:1 1 auto;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12)}
.dshPpmState{display:flex;flex-direction:column;gap:8px;align-items:flex-start;padding:16px}
.dshPpmStateLine{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.6}
.dshPpmStateCode{margin:0;color:var(--dsw-alias-label-tertiary);font-family:var(--ds-font-family-code);font-size:11px}
.dshPpmExport{display:flex;flex:1 1 auto;flex-direction:column;gap:8px;min-height:0;padding:10px 16px 12px}
.dshPpmExportNote{margin:0;color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12);line-height:1.6}
.dshPpmExportText{flex:1 1 auto;box-sizing:border-box;width:100%;min-height:140px;padding:8px 10px;resize:none;outline:none;white-space:pre-wrap;color:var(--dsw-alias-label-primary);font-family:var(--ds-font-family-code);font-size:11px;line-height:1.7;background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md)}
.dshPpmExportText:focus{border-color:var(--dsw-alias-state-business-primary)}
.dshPpmExportActions{display:flex;flex:none;gap:8px;align-items:center}
.dshPpmCopied{color:var(--dsw-alias-state-success-primary);font:var(--dsw-font-xxs-12)}
.dshPpmTitleIcon{flex:none}
`.trim();
function installStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ID) !== null) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = STYLES;
  document.head.appendChild(style);
}
function removeStyles() {
  if (typeof document === "undefined") return;
  document.getElementById(STYLE_ID)?.remove();
}

// client/panel/ui.tsx
var import_dsh_client_ui_primitives = require("@deepseek-ai/dsh-client-ui-primitives");
var import_react = require("react");

// client/panel/paths.ts
var MEMORY_PATH = ".agents/memory/MEMORY.md";
var INDEX_PATH = ".agents/memory/index.json";
var SKILLS_DIR = ".agents/skills";
var TASKS_DIR = ".agents/memory/tasks";
var MARKS_KEY = "dsh-local-project-panel:marks:v1";

// client/panel/parse.ts
var DOUBT = "doubt";
var RETIRE = "retire";
var ENTRY_ID = /（([0-9a-f]{2,4})）\s*$/;
function labelOf(body) {
  const stop = body.indexOf("\u3002");
  const head = stop > 0 ? body.slice(0, stop) : body;
  return head.length > 48 ? `${head.slice(0, 48).trimEnd()}\u2026` : head;
}
function parseMemory(text) {
  const sections = [];
  let current;
  for (const line of text.split("\n")) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading !== null) {
      current = { name: heading[1], entries: [] };
      sections.push(current);
      continue;
    }
    if (current === void 0 || !line.startsWith("- ")) continue;
    const body = line.slice(2).trim();
    if (body === "") continue;
    const match = ENTRY_ID.exec(body);
    const bare = (match === null ? body : body.slice(0, match.index)).trim();
    if (bare === "") continue;
    const id = match === null ? void 0 : match[1];
    current.entries.push({
      id,
      section: current.name,
      text: bare,
      label: labelOf(bare)
    });
  }
  return sections;
}
function parseIndex(text) {
  const titles = /* @__PURE__ */ new Map();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return titles;
  }
  const entries = Array.isArray(parsed?.entries) ? parsed.entries : [];
  for (const entry of entries) {
    if (entry === null || typeof entry !== "object") continue;
    const row = entry;
    if (typeof row.id !== "string") continue;
    titles.set(row.id, {
      title: typeof row.title === "string" && row.title !== "" ? row.title : void 0,
      section: typeof row.section === "string" ? row.section : void 0
    });
  }
  return titles;
}
function frontmatter(text) {
  if (!text.startsWith("---")) return { fields: {}, body: text };
  const end = text.indexOf("\n---", 3);
  if (end < 0) return { fields: {}, body: text };
  const fields = {};
  for (const line of text.slice(3, end).split("\n")) {
    const pair = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (pair === null) continue;
    let value = pair[2].trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    fields[pair[1]] = value;
  }
  return { fields, body: text.slice(end + 4) };
}
function parseSkill(name, text) {
  const { fields, body } = frontmatter(text);
  return {
    name: fields.name !== void 0 && fields.name !== "" ? fields.name : name,
    description: fields.description ?? "",
    // The autolearn marker is the only on-disk fact that separates a learned
    // skill from a hand-written one.
    managed: body.includes("autolearn-generated"),
    missing: false
  };
}
function parseTask(slug, text) {
  const quote = /^>\s*(.+)$/m.exec(text);
  const fields = {};
  if (quote !== null) {
    for (const part of quote[1].split("\xB7")) {
      const pair = /^([A-Za-z]+)\s+(.*)$/.exec(part.trim());
      if (pair !== null) fields[pair[1]] = pair[2].trim();
    }
  }
  const heading = /^#\s+(.+)$/m.exec(text);
  return {
    slug,
    status: fields.status,
    lastSeen: fields.lastSeen,
    title: fields.title !== void 0 && fields.title !== "" ? fields.title : heading === null ? slug : heading[1].replace(/^Project Task:\s*/, ""),
    openTasks: countOpenTasks(text)
  };
}
function countOpenTasks(text) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => /^##\s+Open tasks\s*$/.test(line));
  if (start < 0) return 0;
  let count = 0;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^##\s+/.test(lines[index])) break;
    if (lines[index].startsWith("- ")) count += 1;
  }
  return count;
}
function groupEntries(sections, entries) {
  const bySection = /* @__PURE__ */ new Map();
  for (const entry of entries) {
    const bucket = bySection.get(entry.section);
    if (bucket === void 0) bySection.set(entry.section, [entry]);
    else bucket.push(entry);
  }
  return sections.map((section) => ({ name: section.name, entries: bySection.get(section.name) ?? [] })).filter((section) => section.entries.length > 0);
}
function rootOfMemory(absolutePath) {
  const suffix = `/${MEMORY_PATH}`;
  if (typeof absolutePath !== "string" || !absolutePath.endsWith(suffix)) return void 0;
  const root = absolutePath.slice(0, -suffix.length);
  return root === "" ? "/" : root;
}
function marksKeyFor(root, sessionId) {
  return root === void 0 ? `${MARKS_KEY}:session:${sessionId}` : `${MARKS_KEY}:${root}`;
}
function readMarks(key) {
  const marks = {};
  if (typeof key !== "string" || typeof localStorage === "undefined") return marks;
  let parsed;
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return marks;
    parsed = JSON.parse(raw);
  } catch {
    return marks;
  }
  if (parsed === null || typeof parsed !== "object") return marks;
  for (const [id, value] of Object.entries(parsed)) {
    if (value === null || typeof value !== "object") continue;
    const row = value;
    if (row.verdict !== DOUBT && row.verdict !== RETIRE) continue;
    marks[id] = {
      verdict: row.verdict === DOUBT ? DOUBT : RETIRE,
      reason: typeof row.reason === "string" ? row.reason : "",
      at: typeof row.at === "string" ? row.at : void 0
    };
  }
  return marks;
}
function writeMarks(key, marks) {
  if (typeof key !== "string" || typeof localStorage === "undefined") return false;
  try {
    localStorage.setItem(key, JSON.stringify(marks));
    return true;
  } catch {
    return false;
  }
}
function stampOf(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
function buildExport({ root, entries, marks, now }) {
  const known = new Set(entries.map((entry) => entry.id).filter((id) => id !== void 0));
  const marked = entries.filter(
    (entry) => entry.id !== void 0 && marks[entry.id] !== void 0
  );
  const doubts = marked.filter((entry) => marks[entry.id].verdict === DOUBT);
  const retires = marked.filter((entry) => marks[entry.id].verdict === RETIRE);
  const orphans = Object.keys(marks).filter((id) => !known.has(id));
  const lines = [];
  lines.push("\u9879\u76EE\u8BB0\u5FC6\u51B3\u7B56\u6E05\u5355\uFF08DSH \u9879\u76EE\u9762\u677F\u5BFC\u51FA\uFF1B\u6807\u8BB0\u53EA\u5B58\u5728\u4E8E\u672C\u673A\uFF0C\u672A\u5199\u5165 .agents/memory\uFF09");
  lines.push("");
  if (root !== void 0) lines.push(`\u9879\u76EE\uFF1A${root}`);
  lines.push(`\u5BFC\u51FA\u65F6\u95F4\uFF1A${stampOf(now)}`);
  lines.push(`\u5171 ${marked.length} \u6761\uFF1A\u8D28\u7591 ${doubts.length} \xB7 \u5F85\u9000\u4F11 ${retires.length}`);
  lines.push("");
  if (marked.length === 0) {
    lines.push("\uFF08\u5F53\u524D\u6CA1\u6709\u4EFB\u4F55\u6807\u8BB0\uFF09");
  } else {
    for (const entry of marked) {
      const mark = marks[entry.id];
      const reason = mark.reason.trim() === "" ? "\uFF08\u672A\u5199\u7406\u7531\uFF09" : mark.reason.trim();
      const ambiguous = entry.duplicated === true ? "\uFF08\u8BE5 id \u5728\u6587\u6863\u91CC\u51FA\u73B0\u591A\u6B21\uFF0C\u8BF7\u6309\u6807\u7B7E\u786E\u8BA4\u662F\u54EA\u4E00\u6761\uFF09" : "";
      lines.push(
        `- [${mark.verdict === DOUBT ? "\u8D28\u7591" : "\u5F85\u9000\u4F11"}] ${entry.id}\uFF08${entry.section}\uFF09${entry.label} \u2014\u2014 \u7406\u7531\uFF1A${reason}${ambiguous}`
      );
    }
  }
  const duplicated = [...new Set(entries.filter((entry) => entry.duplicated === true).map((entry) => entry.id))];
  if (duplicated.length > 0) {
    lines.push("");
    lines.push(`\u6CE8\u610F\uFF1A\u6587\u6863\u91CC\u6709 ${duplicated.length} \u4E2A\u6761\u76EE id \u5404\u51FA\u73B0\u591A\u6B21\uFF08${duplicated.join("\u3001")}\uFF09\uFF1B\u6807\u8BB0\u6309 id \u751F\u6548\uFF0C\u8BF7\u6309\u6807\u7B7E\u5206\u8FA8\u3002`);
  }
  lines.push("");
  lines.push("\u8BF7\u6309\u6807\u7B7E\u5904\u7406\u8FD9\u4E9B\u51B3\u5B9A\uFF1A");
  lines.push("- \u300C\u5F85\u9000\u4F11\u300D\uFF1A\u6309\u9000\u4F11\u6D41\u7A0B\u628A\u8BE5\u6761\u76EE\u79FB\u51FA MEMORY.md \u5E76\u7559\u4E0B\u5893\u7891\uFF0C\u79FB\u51FA\u524D\u8BF4\u660E\u5B83\u4E3A\u4EC0\u4E48\u4E0D\u518D\u6210\u7ACB\u3002");
  lines.push("- \u300C\u8D28\u7591\u300D\uFF1A\u6309 /memory doubt <id> \u5904\u7406\uFF0C\u5373\u64A4\u9500\u8BE5\u6761\u76EE\u7684\u786E\u8BA4\u3001\u8BA9\u4E0B\u4E00\u6B21\u6574\u7406\u91CD\u65B0\u5224\u5B9A\uFF0C\u4E0D\u8981\u76F4\u63A5\u5220\u6B63\u6587\u3002");
  lines.push("- \u5904\u7406\u524D\u9010\u6761\u6838\u5BF9\u7406\u7531\u4E0E\u5F53\u524D\u6587\u6863\uFF0C\u6709\u51FA\u5165\u7684\u5148\u8BF4\u51FA\u6765\u3002");
  if (orphans.length > 0) {
    lines.push("");
    lines.push(`\u53E6\u6709 ${orphans.length} \u6761\u6807\u8BB0\u5BF9\u5E94\u7684\u6761\u76EE\u5DF2\u4E0D\u5728\u5F53\u524D\u6587\u6863\u91CC\uFF08${orphans.join("\u3001")}\uFF09\uFF0C\u53EF\u76F4\u63A5\u5FFD\u7565\u6216\u6E05\u9664\u3002`);
  }
  return lines.join("\n");
}

// client/panel/remote.ts
var READ_CONCURRENCY = 6;
async function readFile(files, sessionId, path, signal) {
  const result = await files.read(sessionId, path, {}, signal);
  if (!result.ok) return { ok: false, code: result.error.code, message: result.error.message };
  return {
    ok: true,
    text: result.value.text,
    absolutePath: result.value.absolutePath,
    // One page is the default; a document past it must not look complete.
    truncated: result.value.eof === false
  };
}
async function readTogether(paths, load) {
  const results = [];
  for (let start = 0; start < paths.length; start += READ_CONCURRENCY) {
    const chunk = paths.slice(start, start + READ_CONCURRENCY);
    results.push(...await Promise.all(chunk.map(load)));
  }
  return results;
}
async function loadSkills(files, sessionId, signal) {
  const listing = await files.list(sessionId, SKILLS_DIR, signal);
  if (!listing.ok) return { ok: false, code: listing.error.code, rows: [] };
  const names = listing.value.entries.filter((entry) => entry.type === "directory").map((entry) => entry.name).sort((left, right) => left.localeCompare(right));
  const rows = await readTogether(names, async (name) => {
    const file = await readFile(files, sessionId, `${SKILLS_DIR}/${name}/SKILL.md`, signal);
    return file.ok ? parseSkill(name, file.text) : { name, description: "", managed: false, missing: true };
  });
  return { ok: true, rows };
}
async function loadTasks(files, sessionId, signal) {
  const listing = await files.list(sessionId, TASKS_DIR, signal);
  if (!listing.ok) {
    return { ok: listing.error.code === "workspace-file/not-found", code: listing.error.code, rows: [] };
  }
  const names = listing.value.entries.filter((entry) => entry.type === "file" && entry.name.endsWith(".md")).map((entry) => entry.name).sort((left, right) => left.localeCompare(right));
  const rows = await readTogether(names, async (name) => {
    const file = await readFile(files, sessionId, `${TASKS_DIR}/${name}`, signal);
    return file.ok ? parseTask(name.slice(0, -3), file.text) : { slug: name.slice(0, -3), missing: true, title: "\u8BFB\u53D6\u5931\u8D25", openTasks: 0 };
  });
  return { ok: true, rows };
}
async function loadProject(files, sessionId, signal) {
  const [memory, index] = await Promise.all([
    readFile(files, sessionId, MEMORY_PATH, signal),
    readFile(files, sessionId, INDEX_PATH, signal)
  ]);
  if (!memory.ok) {
    return memory.code === "workspace-file/not-found" ? { phase: "absent", code: memory.code } : { phase: "failed", detail: `${memory.code}: ${memory.message}` };
  }
  const sections = parseMemory(memory.text);
  const titles = index.ok ? parseIndex(index.text) : /* @__PURE__ */ new Map();
  const entries = [];
  for (const section of sections) {
    for (const entry of section.entries) {
      const known = entry.id === void 0 ? void 0 : titles.get(entry.id);
      entries.push({
        ...entry,
        label: known === void 0 || known.title === void 0 ? entry.label : known.title
      });
    }
  }
  const counts = /* @__PURE__ */ new Map();
  for (const entry of entries) {
    if (entry.id === void 0) continue;
    counts.set(entry.id, (counts.get(entry.id) ?? 0) + 1);
  }
  const duplicateIds = [...counts.entries()].filter(([, count]) => count > 1).map(([id]) => id);
  const marked = entries.map(
    (entry) => entry.id !== void 0 && (counts.get(entry.id) ?? 0) > 1 ? { ...entry, duplicated: true } : entry
  );
  const [skills, tasks] = await Promise.all([
    loadSkills(files, sessionId, signal),
    loadTasks(files, sessionId, signal)
  ]);
  return {
    phase: "ready",
    root: rootOfMemory(memory.absolutePath),
    sections: groupEntries(sections, marked),
    entries: marked,
    duplicateIds,
    truncated: memory.truncated,
    skills,
    tasks
  };
}

// client/panel/ui.tsx
var import_jsx_runtime = require("react/jsx-runtime");
var DOUBT2 = "doubt";
var RETIRE2 = "retire";
var VERDICT_LABEL = { [DOUBT2]: "\u8D28\u7591", [RETIRE2]: "\u5F85\u9000\u4F11" };
var VERDICT_TONE = { [DOUBT2]: "info", [RETIRE2]: "warning" };
var VIEWS_ID_PREFIX = "dsh-project-panel-views";
function PanelGlyph({ size = 16 }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
    "svg",
    {
      width: size,
      height: size,
      viewBox: "0 0 16 16",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: 1.3,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("rect", { x: 1.75, y: 2.5, width: 12.5, height: 11, rx: 2.25 }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M4.5 6h5" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M4.5 8.75h3.25" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M9.5 10.25l1.35 1.35 2.4-2.6" })
      ]
    }
  );
}
function PanelTabTitle() {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_react.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshPpmTitleIcon", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PanelGlyph, { size: 16 }) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "\u9879\u76EE\u9762\u677F" })
  ] });
}
function MemoryEntryRow({
  entry,
  mark,
  editing,
  draft,
  onVerdict,
  onOpenReason,
  onDraft,
  onSave,
  onCancel
}) {
  const verdict = mark?.verdict;
  const markable = entry.id !== void 0;
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { className: "dshPpmEntry", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshPpmRow", children: [
      markable ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshPpmId", children: entry.id }) : null,
      entry.duplicated === true ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Tag, { tone: "warning", children: "id \u91CD\u590D" }) : null,
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshPpmLabel", title: entry.text, children: entry.label }),
      markable ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "dshPpmMarks", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          import_dsh_client_ui_primitives.Pill,
          {
            active: verdict === DOUBT2,
            "aria-pressed": verdict === DOUBT2,
            title: "\u6211\u4E0D\u540C\u610F\u8FD9\u6761\uFF1A\u64A4\u9500\u786E\u8BA4\uFF0C\u8BA9\u4E0B\u4E00\u6B21\u6574\u7406\u91CD\u65B0\u5224\u5B9A",
            onClick: () => onVerdict(entry.id, DOUBT2),
            children: VERDICT_LABEL[DOUBT2]
          },
          DOUBT2
        ),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          import_dsh_client_ui_primitives.Pill,
          {
            active: verdict === RETIRE2,
            "aria-pressed": verdict === RETIRE2,
            title: "\u8FD9\u6761\u8BE5\u9000\u4E86\uFF1A\u6309\u9000\u4F11\u6D41\u7A0B\u79FB\u51FA\u6587\u6863\u3001\u7559\u4E0B\u5893\u7891",
            onClick: () => onVerdict(entry.id, RETIRE2),
            children: VERDICT_LABEL[RETIRE2]
          },
          RETIRE2
        )
      ] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshPpmMeta", children: "\u65E0 id" })
    ] }),
    mark === void 0 ? null : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshPpmMark", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Tag, { tone: VERDICT_TONE[mark.verdict], children: VERDICT_LABEL[mark.verdict] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
        "button",
        {
          type: "button",
          className: mark.reason.trim() === "" ? "dshPpmReason dshPpmReasonEmpty" : "dshPpmReason",
          title: mark.reason.trim() === "" ? "\u5199\u4E00\u53E5\u7406\u7531" : mark.reason,
          onClick: () => onOpenReason(entry.id),
          children: mark.reason.trim() === "" ? "\u5199\u4E00\u53E5\u7406\u7531" : mark.reason.trim()
        }
      )
    ] }),
    editing ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshPpmEditor", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
      import_dsh_client_ui_primitives.InlineEditor,
      {
        value: draft,
        label: `${entry.label} \u7684\u6807\u8BB0\u7406\u7531`,
        onChange: onDraft,
        onSave: () => onSave(),
        onCancel
      }
    ) }) : null
  ] });
}
function SkillRow({ row }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { className: "dshPpmItem", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshPpmItemHead", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshPpmName", title: row.name, children: row.name }),
      row.missing ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Tag, { tone: "danger", children: "\u7F3A SKILL.md" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Tag, { tone: row.managed ? "neutral" : "outline", children: row.managed ? "\u81EA\u52A8\u5B66\u4E60" : "\u624B\u5199" })
    ] }),
    row.description === "" ? null : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshPpmDesc", children: row.description })
  ] });
}
function TaskRow({ row }) {
  const meta = [];
  if (row.lastSeen !== void 0) meta.push(`lastSeen ${row.lastSeen}`);
  if (row.openTasks > 0) meta.push(`${row.openTasks} \u6761\u672A\u5B8C\u6210`);
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { className: "dshPpmItem", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshPpmItemHead", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshPpmName", title: row.slug, children: row.slug }),
      row.missing ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Tag, { tone: "danger", children: "\u8BFB\u53D6\u5931\u8D25" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Tag, { tone: "neutral", children: row.status ?? "\u65E0\u72B6\u6001\u884C" })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshPpmDesc", children: row.title }),
    meta.length === 0 ? null : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshPpmMeta", children: meta.join(" \xB7 ") })
  ] });
}
function StateBlock({
  line,
  code,
  action
}) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshPpmState", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "dshPpmStateLine", children: line }),
    code === void 0 ? null : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "dshPpmStateCode", children: code }),
    action === void 0 ? null : action
  ] });
}
var PanelBoundary = class extends import_react.Component {
  constructor() {
    super(...arguments);
    __publicField(this, "state", {});
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    const error = this.state.error;
    if (error !== void 0) {
      return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(StateBlock, { line: "\u9879\u76EE\u9762\u677F\u6E32\u67D3\u5931\u8D25\u3002", code: error.stack ?? error.message });
    }
    return this.props.children;
  }
};
function ProjectPanel({ sessionId, useTabInfo, files }) {
  const tab = useTabInfo();
  const signal = tab.tab.signal;
  const [token, setToken] = (0, import_react.useState)(0);
  const [state, setState] = (0, import_react.useState)({ phase: "loading" });
  const [view, setView] = (0, import_react.useState)("memory");
  const [query, setQuery] = (0, import_react.useState)("");
  const [marks, setMarks] = (0, import_react.useState)({});
  const [storageKey, setStorageKey] = (0, import_react.useState)(void 0);
  const [editing, setEditing] = (0, import_react.useState)(void 0);
  const [draft, setDraft] = (0, import_react.useState)("");
  const [exporting, setExporting] = (0, import_react.useState)(false);
  const [copied, setCopied] = (0, import_react.useState)(void 0);
  const textarea = (0, import_react.useRef)(null);
  (0, import_react.useEffect)(() => {
    let live = true;
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener("abort", abort);
    const reader = files();
    if (reader === void 0) {
      setState({ phase: "unavailable" });
      return () => {
        signal.removeEventListener("abort", abort);
      };
    }
    setState({ phase: "loading" });
    loadProject(reader, sessionId, controller.signal).then(
      (next) => {
        if (!live) return;
        setState(next);
        const key = marksKeyFor(next.phase === "ready" ? next.root : void 0, sessionId);
        setStorageKey(key);
        setMarks(readMarks(key));
      },
      (error) => {
        if (!live) return;
        setState({ phase: "failed", detail: error instanceof Error ? error.message : String(error) });
      }
    );
    return () => {
      live = false;
      signal.removeEventListener("abort", abort);
      controller.abort();
    };
  }, [sessionId, signal, files, token]);
  const entries = state.phase === "ready" ? state.entries : [];
  const filtered = (0, import_react.useMemo)(() => {
    if (state.phase !== "ready") return [];
    const needle = query.trim().toLowerCase();
    if (needle === "") return state.sections;
    return state.sections.map((section) => ({
      name: section.name,
      entries: section.entries.filter(
        (entry) => `${entry.id ?? ""} ${entry.label} ${entry.section} ${entry.text}`.toLowerCase().includes(needle)
      )
    })).filter((section) => section.entries.length > 0);
  }, [state, query]);
  const markedCount = entries.filter((entry) => entry.id !== void 0 && marks[entry.id] !== void 0).length;
  const mark = (0, import_react.useCallback)(
    (entryId, verdict) => {
      const existing = marks[entryId];
      const next = { ...marks };
      let opened = false;
      if (existing !== void 0 && existing.verdict === verdict) {
        delete next[entryId];
      } else {
        next[entryId] = {
          verdict,
          reason: existing === void 0 ? "" : existing.reason,
          at: (/* @__PURE__ */ new Date()).toISOString()
        };
        opened = true;
      }
      setMarks(next);
      writeMarks(storageKey, next);
      setEditing(opened ? entryId : void 0);
      setDraft(opened ? next[entryId].reason : "");
    },
    [marks, storageKey]
  );
  const changeDraft = (0, import_react.useCallback)(
    (value) => {
      setDraft(value);
      if (editing === void 0 || marks[editing] === void 0) return;
      const next = { ...marks, [editing]: { ...marks[editing], reason: value } };
      setMarks(next);
      writeMarks(storageKey, next);
    },
    [editing, marks, storageKey]
  );
  const closeEditor = (0, import_react.useCallback)(() => {
    setEditing(void 0);
    setDraft("");
  }, []);
  const openReason = (0, import_react.useCallback)(
    (entryId) => {
      setEditing(entryId);
      setDraft(marks[entryId]?.reason ?? "");
    },
    [marks]
  );
  const exportText = (0, import_react.useMemo)(() => {
    if (state.phase !== "ready") return "";
    return buildExport({ root: state.root, entries: state.entries, marks, now: /* @__PURE__ */ new Date() });
  }, [state, marks]);
  const copy = (0, import_react.useCallback)(() => {
    (0, import_dsh_client_ui_primitives.writeClipboard)(exportText).then(
      (ok) => {
        setCopied(ok);
      },
      () => {
        setCopied(false);
      }
    );
  }, [exportText]);
  const startExport = (0, import_react.useCallback)(() => {
    setCopied(void 0);
    setExporting(true);
  }, []);
  (0, import_react.useEffect)(() => {
    if (!exporting) return;
    const node = textarea.current;
    if (node === null) return;
    node.focus();
    node.setSelectionRange(0, node.value.length);
  }, [exporting]);
  const viewsId = `${VIEWS_ID_PREFIX}-${tab.panel.id}`;
  const views = [
    { value: "memory", label: `\u8BB0\u5FC6 ${entries.length}` },
    { value: "skills", label: `\u6280\u80FD ${state.phase === "ready" ? state.skills.rows.length : 0}` },
    { value: "tasks", label: `\u4EFB\u52A1 ${state.phase === "ready" ? state.tasks.rows.length : 0}` }
  ];
  const header = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshPpmHeader", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshPpmHeading", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshPpmTitle", children: "\u9879\u76EE\u9762\u677F" }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshPpmSub", title: state.phase === "ready" ? state.root : void 0, children: state.phase === "ready" ? state.root ?? sessionId : "\u8BB0\u5FC6 \xB7 \u6280\u80FD \xB7 \u4EFB\u52A1" })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
      import_dsh_client_ui_primitives.Button,
      {
        size: "sm",
        variant: "ghost",
        disabled: state.phase === "loading",
        onClick: () => {
          setExporting(false);
          setToken((value) => value + 1);
        },
        children: "\u5237\u65B0"
      }
    )
  ] });
  if (exporting) {
    return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshPpmPage", children: [
      header,
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshPpmExport", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "dshPpmExportNote", children: "\u628A\u4E0B\u9762\u8FD9\u6BB5\u6574\u6BB5\u53D1\u7ED9\u667A\u80FD\u4F53\uFF1A\u5B83\u5199\u660E\u6BCF\u6761\u51B3\u5B9A\u548C\u8FD9\u4E2A\u9879\u76EE\u91CC\u5BF9\u5E94\u7684\u5904\u7406\u65B9\u5F0F\u3002\u6807\u8BB0\u4ECD\u53EA\u7559\u5728\u8FD9\u53F0\u673A\u5668\u4E0A\u3002" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "textarea",
          {
            ref: textarea,
            className: "dshPpmExportText",
            readOnly: true,
            spellCheck: false,
            value: exportText,
            "aria-label": "\u51B3\u7B56\u6E05\u5355\u6587\u672C",
            onFocus: (event) => event.target.select()
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshPpmExportActions", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Button, { size: "sm", variant: "primary", onClick: copy, children: "\u590D\u5236" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            import_dsh_client_ui_primitives.Button,
            {
              size: "sm",
              variant: "ghost",
              onClick: () => {
                setExporting(false);
              },
              children: "\u8FD4\u56DE"
            }
          ),
          copied === void 0 ? null : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshPpmCopied", role: "status", children: copied ? "\u5DF2\u590D\u5236" : "\u590D\u5236\u5931\u8D25\uFF0C\u8BF7\u624B\u52A8\u9009\u4E2D" })
        ] })
      ] })
    ] });
  }
  const tools = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshPpmTools", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
      import_dsh_client_ui_primitives.SegmentedControl,
      {
        id: viewsId,
        value: view,
        options: views,
        onChange: setView,
        label: "\u9879\u76EE\u9762\u677F\u89C6\u56FE"
      }
    ),
    view === "memory" && state.phase === "ready" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
      import_dsh_client_ui_primitives.Input,
      {
        className: "dshPpmFilter",
        type: "search",
        value: query,
        placeholder: "\u7B5B\u9009 id\u3001\u6807\u7B7E\u6216\u6B63\u6587",
        "aria-label": "\u7B5B\u9009\u8BB0\u5FC6\u6761\u76EE",
        onChange: (event) => setQuery(event.target.value)
      }
    ) : null
  ] });
  let body;
  if (state.phase === "loading") {
    body = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(StateBlock, { line: "\u8BFB\u53D6\u4E2D\u2026" });
  } else if (state.phase === "unavailable") {
    body = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(StateBlock, { line: "\u5DE5\u4F5C\u533A\u6587\u4EF6\u670D\u52A1\u4E0D\u53EF\u7528\uFF0C\u8BFB\u4E0D\u5230\u9879\u76EE\u6587\u4EF6\u3002", code: "remote.workspaceFiles \u672A\u6302\u8F7D" });
  } else if (state.phase === "absent") {
    body = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
      StateBlock,
      {
        line: "\u8FD9\u4E2A\u9879\u76EE\u6CA1\u6709 .agents/memory/MEMORY.md\uFF0C\u6CA1\u6709\u53EF\u5217\u51FA\u7684\u8BB0\u5FC6\u6761\u76EE\u3002",
        code: state.code,
        action: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Button, { size: "sm", variant: "outline", onClick: () => setToken((value) => value + 1), children: "\u91CD\u8BD5" })
      }
    );
  } else if (state.phase === "failed") {
    body = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
      StateBlock,
      {
        line: "\u8BFB\u53D6\u9879\u76EE\u6587\u4EF6\u5931\u8D25\u3002",
        code: state.detail,
        action: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Button, { size: "sm", variant: "outline", onClick: () => setToken((value) => value + 1), children: "\u91CD\u8BD5" })
      }
    );
  } else if (view === "memory") {
    body = filtered.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(StateBlock, { line: entries.length === 0 ? "\u6587\u6863\u91CC\u6CA1\u6709\u89E3\u6790\u51FA\u6761\u76EE\u3002" : "\u6CA1\u6709\u5339\u914D\u7684\u6761\u76EE\u3002" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { children: filtered.map((section) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshPpmGroup", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshPpmGroupName", children: section.name }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: String(section.entries.length) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", { className: "dshPpmEntries", children: section.entries.map((entry, index) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
        MemoryEntryRow,
        {
          entry,
          mark: entry.id === void 0 ? void 0 : marks[entry.id],
          editing: entry.id !== void 0 && editing === entry.id,
          draft,
          onVerdict: mark,
          onOpenReason: openReason,
          onDraft: changeDraft,
          onSave: closeEditor,
          onCancel: closeEditor
        },
        entry.id ?? `${entry.section}:${index}`
      )) })
    ] }, section.name)) });
  } else if (view === "skills") {
    body = state.skills.ok === false ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(StateBlock, { line: "\u8FD9\u4E2A\u9879\u76EE\u6CA1\u6709\u53EF\u8BFB\u7684 .agents/skills \u76EE\u5F55\u3002", code: state.skills.code }) : state.skills.rows.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(StateBlock, { line: "skills \u76EE\u5F55\u662F\u7A7A\u7684\u3002" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", { className: "dshPpmEntries", children: state.skills.rows.map((row) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SkillRow, { row }, row.name)) });
  } else {
    body = state.tasks.ok === false ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(StateBlock, { line: "\u8BFB\u4E0D\u5230\u4EFB\u52A1\u76EE\u5F55\u3002", code: state.tasks.code }) : state.tasks.rows.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(StateBlock, { line: "\u6CA1\u6709\u4EFB\u52A1\u6587\u6863\uFF08.agents/memory/tasks/ \u662F\u7A7A\u7684\uFF09\u3002" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", { className: "dshPpmEntries", children: state.tasks.rows.map((row) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(TaskRow, { row }, row.slug)) });
  }
  const foot = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshPpmFoot", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dshPpmFootNote", children: state.phase === "ready" ? `\u5DF2\u6807 ${markedCount} / ${entries.length}${state.truncated ? "\uFF08\u53EA\u8BFB\u5230\u7B2C\u4E00\u9875\uFF09" : ""} \xB7 \u53EA\u8BFB\uFF0C\u6807\u8BB0\u53EA\u5B58\u672C\u673A` : "\u53EA\u8BFB\uFF0C\u6807\u8BB0\u53EA\u5B58\u672C\u673A" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Button, { size: "sm", variant: "outline", disabled: state.phase !== "ready", onClick: startExport, children: "\u5BFC\u51FA\u6E05\u5355" })
  ] });
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dshPpmPage", children: [
    header,
    tools,
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dshPpmBody", children: body }),
    foot
  ] });
}

// client/panel/register.tsx
var import_jsx_runtime2 = require("react/jsx-runtime");
var PACKAGE = "dsh-project-context";
var TAB_KIND = "dsh-project-context-panel";
var filesApi;
function workspaceFiles() {
  return filesApi;
}
function PanelBody({ sessionId, useTabInfo }) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(PanelBoundary, { children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(ProjectPanel, { sessionId, useTabInfo, files: workspaceFiles }) });
}
function applyProjectPanel(ctx) {
  installStyles();
  ctx.inject(["remote", "remote.workspaceFiles"], (remoteCtx) => {
    filesApi = remoteCtx.remote?.workspaceFiles;
    remoteCtx.effect(
      () => () => {
        filesApi = void 0;
      },
      "project-context: project panel workspace files"
    );
  });
  ctx.effect(
    () => ctx.sidebarRightTabs.register({
      id: PACKAGE,
      kind: TAB_KIND,
      title: () => "\u9879\u76EE\u9762\u677F",
      guide: [
        {
          id: "project-panel",
          order: 45,
          title: () => "\u9879\u76EE\u9762\u677F",
          description: () => "\u8BB0\u5FC6\u6761\u76EE\u3001\u6280\u80FD\u72B6\u6001\u4E0E\u4EFB\u52A1\u6587\u4EF6",
          icon: PanelGlyph
        }
      ]
    }),
    "project-context: project panel type"
  );
  ctx.slots.inject(
    "sidebar.right.pane.tab",
    () => ctx.slots.register(
      {
        name: "sidebar.right.pane.tab",
        key: PACKAGE,
        inject: (sessionId) => ({ sessionId })
      },
      PanelBody
    )
  );
  ctx.slots.inject(
    "sidebar.right.pane.tab.title",
    () => ctx.slots.register({ name: "sidebar.right.pane.tab.title", key: PACKAGE }, PanelTabTitle)
  );
  ctx.effect(
    () => () => {
      for (const open of ctx.sidebarRight.openTabs.getSnapshot()) {
        if (open.kind !== TAB_KIND) continue;
        try {
          ctx.sidebarRight.closeIn(open.sessionId, open.tabId);
        } catch {
        }
      }
      removeStyles();
    },
    "project-context: project panel teardown"
  );
}

// src/shared/limits.ts
var MIN_THRESHOLD_RATIO = 0.1;
var MAX_THRESHOLD_RATIO = 0.95;
var DEFAULT_HANDOFF_SUMMARY_TOKENS = 64e3;
var MIN_HANDOFF_SUMMARY_TOKENS = 8e3;
var MAX_HANDOFF_SUMMARY_TOKENS = 2e5;
var MIN_HANDOFF_RECENT_TOKENS = 0;
var MAX_HANDOFF_RECENT_TOKENS = 2e5;

// src/shared/setting-labels.ts
var HANDOFF_BUDGET_RECENT_LABEL = {
  zh: "\u4FDD\u7559\u6700\u8FD1\u5BF9\u8BDD\uFF08token\uFF09",
  en: "Recent tokens kept"
};

// client/locales.ts
var zh = {
  "card.title": "\u9879\u76EE\u4E0A\u4E0B\u6587",
  "card.description": "\u7EF4\u62A4\u9879\u76EE MEMORY.md / CONTEXT.md\u3001\u9879\u76EE\u6280\u80FD\u4E0E\u4F1A\u8BDD\u7D22\u5F15",
  "chrome.save": "\u4FDD\u5B58",
  "chrome.saving": "\u4FDD\u5B58\u4E2D\u2026",
  "chrome.saveFailed": "\u4FDD\u5B58\u672A\u751F\u6548\uFF1A\u503C\u53EF\u80FD\u88AB\u62D2\u7EDD\uFF0C\u6216\u8BBE\u7F6E\u5DF2\u88AB\u522B\u5904\u6539\u52A8\uFF1B\u4FEE\u6B63\u540E\u91CD\u5B58\uFF0C\u6216\u5237\u65B0\u9875\u9762\u518D\u8BD5",
  "chrome.saveFailedRejected": "\u4FDD\u5B58\u672A\u751F\u6548\uFF1A\u8FD9\u4E2A\u503C\u6CA1\u6709\u88AB\u63A5\u53D7\uFF08\u6587\u6863\u6CA1\u6709\u88AB\u522B\u5904\u6539\u52A8\uFF09\u3002\u6539\u6210\u5408\u6CD5\u503C\u540E\u518D\u4FDD\u5B58\u3002",
  "chrome.saveFailedConflict": "\u4FDD\u5B58\u672A\u751F\u6548\uFF1A\u8BBE\u7F6E\u5DF2\u88AB\u522B\u5904\u6539\u52A8\uFF08\u53E6\u4E00\u4E2A\u6807\u7B7E\u9875\u3001/handoff \u547D\u4EE4\uFF0C\u6216\u5BBF\u4E3B\u91CD\u542F\uFF09\uFF0C\u5F53\u524D\u8349\u7A3F\u57FA\u4E8E\u65E7\u7248\u672C\u3002\u5237\u65B0\u9875\u9762\u91CD\u65B0\u8BFB\u53D6\u540E\u518D\u6539\u5E76\u4FDD\u5B58\u3002",
  "chrome.unavailable": "\u8BE5\u63D2\u4EF6\u5F53\u524D\u672A\u52A0\u8F7D\uFF0C\u6682\u65F6\u65E0\u6CD5\u914D\u7F6E",
  "chrome.invalidNumber": "\u8BF7\u586B\u6709\u6548\u6570\u503C\uFF1B\u7559\u7A7A\u8868\u793A\u4F7F\u7528\u9ED8\u8BA4\u503C",
  "chrome.readOnly": "\u5F53\u524D\u73AF\u5883\u7684\u8BBE\u7F6E\u4E3A\u53EA\u8BFB",
  "tabs.label": "\u8BBE\u7F6E\u5206\u7EC4",
  "tab.memory": "\u8BB0\u5FC6",
  "tab.autolearn": "\u6280\u80FD",
  "tab.handoff": "\u4EA4\u63A5",
  "chrome.overridden": "\u5DF2\u8986\u76D6",
  "chrome.reset": "\u91CD\u7F6E",
  "section.archive.title": "\u5F52\u6863\u4E0E\u4EFB\u52A1",
  "section.archive.description": "\u4F1A\u8BDD\u5B58\u6863\u3001settle \u5224\u5B9A\u4E0E\u4EFB\u52A1\u521B\u5EFA\u6743\u9650",
  "section.auxiliary.title": "\u8F85\u52A9\u8C03\u7528\u4E0E\u9884\u7B97",
  "section.auxiliary.description": "\u4E09\u4E2A\u5165\u53E3\u5171\u7528\u7684\u6A21\u578B\u8DEF\u7531\u4E0E\u5B57\u7B26/\u8F93\u51FA\u4E0A\u9650",
  "section.memory.title": "\u8BB0\u5FC6\u6574\u7406\uFF08consolidation\uFF09",
  "section.memory.description": "\u9AD8\u9891\uFF1A\u628A\u4F1A\u8BDD\u6C89\u6DC0\u4E3A CONTEXT.md \u4E0E MEMORY.md",
  "section.autolearn.title": "\u6280\u80FD\u6C89\u6DC0\uFF08autolearn\uFF09",
  "section.autolearn.description": "\u4F4E\u9891\uFF1A\u4ECE\u8BB0\u5FC6/\u4E0A\u4E0B\u6587\u63D0\u70BC\u9879\u76EE\u6280\u80FD\uFF0C\u7F3A\u8BC1\u636E\u65F6\u56DE\u8BFB\u4F1A\u8BDD\u5B58\u6863",
  "field.memoryEnabled": "\u542F\u7528\u81EA\u52A8\u6574\u7406",
  "field.memoryEnabledHint": "\u5173\u95ED\u540E\u4E0D\u518D\u81EA\u52A8\u6574\u7406\uFF1B/memory update \u4ECD\u53EF\u7528",
  "field.archiveEnabled": "\u542F\u7528\u4F1A\u8BDD\u5B58\u6863",
  "field.archiveEnabledHint": "\u5173\u95ED\u540E\u4E0D\u518D\u81EA\u52A8\u5199 session.jsonl / session.md / INDEX.md\uFF1B/session-log write \u4ECD\u53EF\u7528",
  "field.sessionSettledDays": "\u5F52\u6863\u5224\u5B9A\u5929\u6570",
  "field.sessionSettledDaysHint": "\u8D85\u8FC7\u8BE5\u5929\u6570\u6CA1\u6709\u6D3B\u52A8\u5373\u7B97 settled\uFF1B\u96F6\u4EBA\u7C7B\u56DE\u5408\u7684\u4EA4\u63A5\u5B50\u4F1A\u8BDD\u8D85\u8FC7\u8BE5\u5929\u6570\u5373\u5224 abandoned\uFF08/session-log status \u7684\u5224\u636E\uFF09",
  "field.consolidateTurns": "\u89E6\u53D1\u8F6E\u6570",
  "field.consolidateTurnsHint": "\u672C\u4F1A\u8BDD\u7528\u6237\u6D88\u606F\u6570\u6BD4\u4E0A\u6B21\u6574\u7406\u589E\u52A0\u8BE5\u503C\u540E\u89E6\u53D1\uFF08\u4ECD\u53D7\u6700\u5C0F\u95F4\u9694\u9650\u5236\uFF09",
  "field.memoryOpLog": "\u8BB0\u5FC6\u64CD\u4F5C\u65E5\u5FD7\uFF08\u5B9E\u9A8C\uFF09",
  "field.memoryOpLogHint": "\u6253\u5F00\u540E\u8BB0\u5FC6\u5199\u5165\u6539\u7528 v1 \u64CD\u4F5C\u65E5\u5FD7\uFF08batch/snapshot\uFF09\uFF1B\u6240\u6709\u5171\u4EAB\u540C\u4E00\u8BB0\u5FC6\u5E93\u7684\u5BBF\u4E3B\u90FD\u52A0\u8F7D AD1 \u540E\u518D\u6253\u5F00\uFF0C\u5173\u95ED\u65F6\u4ECD\u5199\u6574\u7BC7 replace",
  "field.consolidateIntervalMs": "\u6700\u5C0F\u95F4\u9694\uFF08\u6BEB\u79D2\uFF09",
  "field.consolidateIntervalMsHint": "\u4E24\u6B21\u81EA\u52A8\u6574\u7406\u4E4B\u95F4\u7684\u6700\u77ED\u65F6\u95F4",
  "field.forceDedupeMs": "\u5F3A\u5236\u8C03\u7528\u53BB\u91CD\u7A97\u53E3\uFF08\u6BEB\u79D2\uFF09",
  "field.forceDedupeMsHint": "\u540C\u4E00\u7A97\u53E3\u5185\u91CD\u590D\u7684\u5F3A\u5236 /memory update \u76F4\u63A5\u8FD4\u56DE\u4E0A\u4E00\u6B21\u7ED3\u679C\uFF0C\u4E0D\u518D\u8C03\u7528\u6A21\u578B",
  "field.maxTokens": "\u8F93\u51FA\u4E0A\u9650\uFF08token\uFF09",
  "field.maxTokensHint": "\u8F85\u52A9\u6A21\u578B\u8C03\u7528\uFF08\u6574\u7406 / \u6280\u80FD\uFF09\u5141\u8BB8\u751F\u6210\u7684\u6700\u5927 token \u6570",
  "field.maxOutputTokens": "\u5927\u8F93\u51FA\u4E0A\u9650\uFF08token\uFF09",
  "field.maxOutputTokensHint": "\u9700\u8981\u66F4\u957F\u56DE\u7B54\u7684\u8F85\u52A9\u8C03\u7528\u5141\u8BB8\u751F\u6210\u7684\u6700\u5927 token \u6570\uFF0C\u9ED8\u8BA4 32768",
  "field.maxMemoryChars": "\u8BB0\u5FC6\u5B57\u7B26\u4E0A\u9650",
  "field.maxMemoryCharsHint": "MEMORY.md \u7684\u5B57\u7B26\u4E0A\u9650\uFF084000\u2013200000\uFF0C\u9ED8\u8BA4 40000\uFF09\uFF1B\u8D85\u51FA\u65F6\u6309\u6574\u884C\u88C1\u526A\u5E76\u8FFD\u52A0\u622A\u65AD\u6807\u8BB0",
  "field.coreChars": "\u6838\u5FC3\u6CE8\u5165\u4E0A\u9650",
  "field.coreCharsHint": "\u64CD\u4F5C\u65E5\u5FD7\u6A21\u5F0F\u4E0B\u6CE8\u5165\u7684\u6838\u5FC3\u89C6\u56FE\uFF08MEMORY.md\uFF09\u7684\u5B57\u7B26\u4E0A\u9650\uFF084000\u2013200000\uFF0C\u9ED8\u8BA4 16000\uFF09\uFF1B\u6863\u6848\u89C6\u56FE\u4E0D\u8BBE\u6E32\u67D3\u4E0A\u9650",
  "field.taskMode": "\u4EFB\u52A1\u7EF4\u62A4\u6A21\u5F0F",
  "field.taskModeHint": "assisted\uFF08\u9ED8\u8BA4\uFF0C\u9020\u4EFB\u52A1\u9700\u663E\u5F0F /context task <slug> new\uFF09\u3001delegated\uFF08\u88F8 slug \u5373\u5EFA\uFF0C\u4E14 90 \u5929\u65E0\u6D3B\u52A8\u81EA\u52A8\u5F52\u6863\uFF09\u6216 manual\uFF08\u4E0D\u81EA\u52A8\u6539\u72B6\u6001\uFF09",
  "field.provider": "Provider",
  "field.providerHint": "\u53EF\u9009\u7684 provider \u8DEF\u7531\u8986\u76D6\uFF1B\u8BB0\u5FC6\u6574\u7406 / \u6280\u80FD\u6C89\u6DC0\u5171\u7528",
  "field.model": "Model",
  "field.modelHint": "\u53EF\u9009\u7684 model \u8986\u76D6\uFF0C\u9700\u4E0E provider \u540C\u65F6\u8BBE\u7F6E\uFF1B\u4E09\u9879\u529F\u80FD\u5171\u7528",
  "field.autolearnEnabled": "\u542F\u7528\u81EA\u52A8\u6280\u80FD\u6C89\u6DC0",
  "field.autolearnEnabledHint": "\u5173\u95ED\u540E\u4E0D\u518D\u81EA\u52A8\u6C89\u6DC0\uFF1B/autolearn \u4ECD\u53EF\u7528",
  "field.autolearnExpireSkills": "\u8FC7\u671F\u6280\u80FD\u81EA\u52A8\u79FB\u51FA",
  "field.autolearnExpireSkillsHint": "\u5B66\u4E60\u578B\u6280\u80FD\u5F15\u7528\u7684\u6587\u4EF6\u5168\u90E8\u6D88\u5931\u65F6\u79FB\u5165 expired-skills/\uFF1B\u4E0E\u4E0A\u9762\u7684\u6C89\u6DC0\u5F00\u5173\u72EC\u7ACB\uFF0C\u5173\u95ED\u6C89\u6DC0\u4E5F\u4ECD\u4F1A\u6267\u884C",
  "field.autolearnTurns": "\u89E6\u53D1\u8F6E\u6570",
  "field.autolearnTurnsHint": "\u81EA\u4E0A\u6B21\u6C89\u6DC0\u7D2F\u8BA1\u7684\u7528\u6237\u6D88\u606F\u6570\u8FBE\u5230\u8BE5\u503C\u540E\u89E6\u53D1\uFF08\u4E0E\u6700\u5C0F\u95F4\u9694\u53D6\u8F83\u5148\u6EE1\u8DB3\u8005\uFF09",
  "field.autolearnIntervalMs": "\u6700\u5C0F\u95F4\u9694\uFF08\u6BEB\u79D2\uFF09",
  "field.autolearnIntervalMsHint": "\u4E24\u6B21\u81EA\u52A8\u6C89\u6DC0\u4E4B\u95F4\u7684\u6700\u77ED\u65F6\u95F4\uFF1B\u4EC5\u5728 MEMORY/CONTEXT \u6709\u65B0\u5185\u5BB9\u65F6\u624D\u4F1A\u6267\u884C",
  "section.handoff.title": "\u81EA\u52A8\u4EA4\u63A5",
  "section.handoff.description": "\u4E0A\u4E0B\u6587\u63A5\u8FD1\u6A21\u578B\u4E0A\u9650\u65F6\u53E6\u5F00\u65B0\u4F1A\u8BDD\u7EE7\u7EED\uFF08\u4E0D\u8C03\u7528\u6A21\u578B\u751F\u6210\u6458\u8981\uFF09\uFF1B/handoff \u53EF\u624B\u52A8\u89E6\u53D1",
  "field.handoffEnabled": "\u542F\u7528\u81EA\u52A8\u4EA4\u63A5",
  "field.handoffEnabledHint": "\u5173\u95ED\u540E\u81EA\u52A8\u4EA4\u63A5\u6682\u505C\uFF0C/handoff \u4ECD\u53EF\u7528",
  "field.handoffThreshold": "\u4EA4\u63A5\u9608\u503C",
  "field.handoffThresholdHint": `auto\uFF08\u9ED8\u8BA4\uFF09\u6309\u7A97\u53E3\u4E0E\u4FDD\u7559\u91CF\u63A8\u5BFC\uFF1B\u6216\u5199\u7A97\u53E3\u5360\u6BD4 0.4 / 40 / 40%\uFF08${MIN_THRESHOLD_RATIO}\u2013${MAX_THRESHOLD_RATIO}\uFF09\uFF0C\u6216\u5199\u7EDD\u5BF9 token \u6570 400k\uFF08\u4E0E /handoff threshold \u76F8\u540C\uFF09\u3002\u7EDD\u5BF9\u6570\u8D85\u8FC7\u7A97\u53E3\u5BB9\u91CF\u65F6\u4F1A\u88AB\u622A\u65AD\u5E76\u5728\u56DE\u6267\u91CC\u5199\u660E\uFF1B\u8BBE\u5230 0.8 \u53CA\u4EE5\u4E0A\u65F6 dsh \u5185\u7F6E\u538B\u7F29\u4F1A\u5148\u89E6\u53D1`,
  "field.handoffBudgetSummaryTokens": "\u6458\u8981\u76EE\u6807\uFF08\u4EC5\u62A5\u544A\uFF09",
  "field.handoffBudgetSummaryTokensHint": `\u4EC5\u81EA\u9002\u5E94\u6A21\u5F0F\u8BFB\u53D6\uFF1B\u53EA\u51B3\u5B9A\u56DE\u6267\u91CC\u300C\u76EE\u6807\u662F\u5426\u88AB\u5B8C\u6574\u91C7\u7EB3\u300D\u7684\u62A5\u544A\uFF0C\u4E0D\u79FB\u52A8\u89E6\u53D1\u70B9\uFF0C\u4E5F\u4E0D\u4EA7\u751F\u4EFB\u4F55\u6A21\u578B\u8C03\u7528\uFF08\u9ED8\u8BA4 ${DEFAULT_HANDOFF_SUMMARY_TOKENS}\uFF09`,
  "field.handoffBudgetRecentTokens": HANDOFF_BUDGET_RECENT_LABEL.zh,
  "field.handoffBudgetRecentTokensHint": "\u539F\u6837\u5E26\u5165\u65B0\u4F1A\u8BDD\u7684\u6700\u8FD1\u5BF9\u8BDD\uFF0C0 \u8868\u793A\u4E0D\u9010\u5B57\u5E26\u5165\u5BF9\u8BDD\u5C3E\u6599\uFF08\u9ED8\u8BA4 20000\uFF1B\u7528\u6237\u6700\u540E\u4E00\u6B21\u8F93\u5165\u4E0D\u53D7\u8BE5\u503C\u5F71\u54CD\uFF0C\u59CB\u7EC8\u5355\u72EC\u5E26\u5165\uFF09",
  "field.handoffPendingQuestion": "\u672A\u7B54\u95EE\u9898\u7684\u5904\u7406",
  "field.handoffPendingQuestionHint": "defer\uFF08\u9ED8\u8BA4\uFF0C\u7B49\u7528\u6237\u56DE\u7B54\u540E\u518D\u4EA4\u63A5\uFF09\u6216 wait\uFF08\u7EE7\u7EED\u4EA4\u63A5\uFF0C\u628A\u95EE\u9898\u5E26\u8FDB\u65B0\u4F1A\u8BDD\uFF09",
  "field.handoffLang": "\u4EA4\u63A5\u8BED\u8A00",
  "field.handoffLangHint": "auto\uFF08\u9ED8\u8BA4\uFF0C\u8DDF\u968F\u4F1A\u8BDD\u8BED\u8A00\uFF09\u3001zh \u6216 en",
  "field.handoffRetireReplaced": "\u4EA4\u63A5\u540E\u5F52\u6863\u65E7\u4F1A\u8BDD",
  "field.handoffRetireReplacedHint": "\u5F00\u542F\u65F6\uFF08\u9ED8\u8BA4\uFF09\u4EA4\u63A5\u6210\u529F\u540E\u5148\u505C\u6389\u65E7\u4F1A\u8BDD\u91CC\u4ECD\u5728\u8DD1\u7684\u5DE5\u4F5C\uFF0C\u518D\u628A\u5B83\u5F52\u6863\uFF08\u4ECE\u4FA7\u680F\u9690\u85CF\uFF0C\u53EF\u5728\u300C\u5168\u90E8\u5BF9\u8BDD\uFF08\u663E\u793A\u5DF2\u5F52\u6863\uFF09\u300D\u91CC\u53D6\u6D88\u5F52\u6863\uFF09\uFF1B\u5173\u95ED\u540E\u65E7\u4F1A\u8BDD\u7559\u5728\u5217\u8868\u91CC\u3001\u5176\u4E2D\u7684\u5DE5\u4F5C\u4E5F\u4E0D\u88AB\u505C\u6389\uFF0C\u4F46\u5B83\u4F1A\u6392\u5728\u81EA\u5DF1\u7684\u7EED\u63A5\u4F1A\u8BDD\u4E0A\u9762"
};
var en = {
  "card.title": "Project Context",
  "card.description": "Maintain project MEMORY.md / CONTEXT.md, skills and the session index",
  "chrome.save": "Save",
  "chrome.saving": "Saving\u2026",
  "chrome.saveFailed": "Save did not land: the value may be rejected, or these settings changed elsewhere \u2014 correct it and save again, or reload the page",
  "chrome.saveFailedRejected": "Save did not land: this value was not accepted (the document did not change elsewhere). Correct it and save again.",
  "chrome.saveFailedConflict": "Save did not land: these settings changed elsewhere (another tab, a /handoff command, or a host restart), so the drafts are based on an older version. Reload the page, then edit and save again.",
  "chrome.unavailable": "This plugin is not loaded, so it cannot be configured right now",
  "chrome.invalidNumber": "Enter a valid value, or leave blank to use the default",
  "chrome.readOnly": "Settings are read-only in this environment",
  "tabs.label": "Settings groups",
  "tab.memory": "Memory",
  "tab.autolearn": "Skills",
  "tab.handoff": "Handoff",
  "chrome.overridden": "Overridden",
  "chrome.reset": "Reset",
  "section.archive.title": "Archive and tasks",
  "section.archive.description": "Session archive, the settle boundary, and who may create a task",
  "section.auxiliary.title": "Auxiliary calls and budgets",
  "section.auxiliary.description": "Model route and the character/output caps all three entries read",
  "section.memory.title": "Memory consolidation",
  "section.memory.description": "High frequency: distill sessions into CONTEXT.md and MEMORY.md",
  "section.autolearn.title": "Skill autolearn",
  "section.autolearn.description": "Low frequency: distill project skills, backtracking into session archives when evidence is missing",
  "field.memoryEnabled": "Enable automatic consolidation",
  "field.memoryEnabledHint": "When off, /memory update still works",
  "field.archiveEnabled": "Enable session archiving",
  "field.archiveEnabledHint": "When off, session.jsonl / session.md / INDEX.md are not written automatically; /session-log write still works",
  "field.sessionSettledDays": "Days before a session settles",
  "field.sessionSettledDaysHint": "A session with no activity for longer than this counts as settled; an unread handoff continuation older than this is called abandoned (what /session-log status judges)",
  "field.consolidateTurns": "Turns before consolidating",
  "field.consolidateTurnsHint": "New user messages in this session since the last consolidation pass",
  "field.memoryOpLog": "Memory operation log (experimental)",
  "field.memoryOpLogHint": "When on, memory writes use the v1 operation log (batch/snapshot); enable after every host sharing the memory store runs AD1. Off keeps whole-document replace writes",
  "field.consolidateIntervalMs": "Minimum interval (ms)",
  "field.consolidateIntervalMsHint": "Shortest gap between two automatic consolidation passes",
  "field.forceDedupeMs": "Forced-pass dedupe window (ms)",
  "field.forceDedupeMsHint": "A repeated forced /memory update inside this window returns the previous result instead of calling the model again",
  "field.maxTokens": "Output cap (tokens)",
  "field.maxTokensHint": "Maximum tokens any auxiliary call (consolidation / autolearn) may generate",
  "field.maxOutputTokens": "Large output cap (tokens)",
  "field.maxOutputTokensHint": "Maximum tokens an auxiliary call that needs a longer answer may generate, default 32768",
  "field.maxMemoryChars": "Memory character cap",
  "field.maxMemoryCharsHint": "Character cap for MEMORY.md (4000\u2013200000, default 40000); over the cap the document is cut on a line boundary and marked as truncated",
  "field.coreChars": "Core injection cap",
  "field.coreCharsHint": "Character cap for the injected core view (MEMORY.md) under the operation log (4000\u2013200000, default 16000); the archive view has no render cap",
  "field.taskMode": "Task maintenance mode",
  "field.taskModeHint": "assisted (default: creating a task needs the explicit /context task <slug> new), delegated (a bare slug creates it, and 90 idle days archive it), or manual (never changes a status automatically)",
  "field.provider": "Provider",
  "field.providerHint": "Optional provider route override; shared by consolidation / autolearn",
  "field.model": "Model",
  "field.modelHint": "Optional model override; set together with provider and shared by all three features",
  "field.autolearnEnabled": "Enable automatic skill autolearn",
  "field.autolearnEnabledHint": "When off, /autolearn still works",
  "field.autolearnExpireSkills": "Retire expired skills",
  "field.autolearnExpireSkillsHint": "Move a learned skill into expired-skills/ once every file it cites is gone; independent of the distillation switch, so it still runs with that off",
  "field.autolearnTurns": "Turns before autolearn",
  "field.autolearnTurnsHint": "Accumulated user messages since the last autolearn pass",
  "field.autolearnIntervalMs": "Minimum interval (ms)",
  "field.autolearnIntervalMsHint": "Shortest gap between two automatic autolearn passes; runs only when MEMORY/CONTEXT has new material",
  "section.handoff.title": "Automatic handoff",
  "section.handoff.description": "Continue in a fresh session as the context fills (no model call generates a summary); /handoff triggers it manually",
  "field.handoffEnabled": "Enable automatic handoff",
  "field.handoffEnabledHint": "When off, automatic handoff pauses; /handoff still works",
  "field.handoffThreshold": "Handoff threshold",
  "field.handoffThresholdHint": `\`auto\` (the default) derives the trigger from the window and keep budget; otherwise a share of the window (0.4, 40 or 40%, ${MIN_THRESHOLD_RATIO}\u2013${MAX_THRESHOLD_RATIO}) or an absolute token count (400k). A count larger than the window is capped and said so in the receipt; at 0.8 and above dsh's own compaction (0.8) fires first`,
  "field.handoffBudgetSummaryTokens": "Summary target (report only)",
  "field.handoffBudgetSummaryTokensHint": `Read in adaptive mode only; it decides whether the receipt reports this target as fully applied. It never moves the trigger and calls no model (default ${DEFAULT_HANDOFF_SUMMARY_TOKENS})`,
  "field.handoffBudgetRecentTokens": HANDOFF_BUDGET_RECENT_LABEL.en,
  "field.handoffBudgetRecentTokensHint": "Recent conversation carried into the new session verbatim; 0 = no verbatim tail (default 20000). The user's last input is carried separately and is not affected by this value.",
  "field.handoffPendingQuestion": "Pending question handling",
  "field.handoffPendingQuestionHint": "defer (default, wait for the answer before handing off) or wait (hand off and carry the question into the continuation)",
  "field.handoffLang": "Handoff language",
  "field.handoffLangHint": "auto (default, follows the conversation), zh or en",
  "field.handoffRetireReplaced": "Archive the replaced session after a handoff",
  "field.handoffRetireReplacedHint": "On (default): after a successful handoff, stop whatever still runs in the replaced session and archive it (hidden from the sidebar; unarchive it under \u201CAll conversations (show archived)\u201D). Off: the replaced session stays in the list and nothing in it is stopped, but it sorts above the continuation that replaced it."
};
function formLabels(t, failure) {
  return {
    unavailable: t("chrome.unavailable"),
    readOnly: t("chrome.readOnly"),
    saveFailed: t(
      failure === "conflict" ? "chrome.saveFailedConflict" : failure === "rejected" ? "chrome.saveFailedRejected" : "chrome.saveFailed"
    ),
    save: t("chrome.save"),
    saving: t("chrome.saving")
  };
}

// src/shared/ratio.ts
function parseRatioInput(input) {
  const text = input.trim().toLowerCase().replace(/%$/, "");
  const value = Number(text);
  if (!Number.isFinite(value)) return void 0;
  const ratio = value > 1 ? value / 100 : value;
  return ratio >= MIN_THRESHOLD_RATIO && ratio <= MAX_THRESHOLD_RATIO ? ratio : void 0;
}

// src/shared/threshold-spec.ts
var MAX_PERCENT_SPELLING = Math.round(MAX_THRESHOLD_RATIO * 100);
function parseTokenCount(input) {
  const match = /^(\d+(?:\.\d+)?)(k)?$/.exec(input.trim().toLowerCase());
  if (!match) return void 0;
  return Math.round(Number(match[1]) * (match[2] ? 1e3 : 1));
}
function parseThresholdSpec(input) {
  const text = String(input ?? "").trim().toLowerCase();
  if (text === "auto") return { mode: "auto" };
  if (text === "") return void 0;
  const ratio = parseRatioInput(text);
  if (ratio !== void 0) return { mode: "ratio", ratio };
  if (text.endsWith("%")) return void 0;
  const bare = Number(text);
  if (Number.isFinite(bare) && bare >= 0 && bare <= MAX_PERCENT_SPELLING) return void 0;
  const tokens = parseTokenCount(text);
  if (tokens === void 0 || !Number.isSafeInteger(tokens) || tokens < 1) return void 0;
  return { mode: "tokens", tokens };
}
function formatThresholdSpec(spec) {
  if (spec.mode === "auto") return "auto";
  if (spec.mode === "ratio") return String(spec.ratio);
  return String(spec.tokens);
}

// client/card-fields.ts
var SHARED_SECTIONS = [
  {
    value: "archive",
    tabKey: "tab.memory",
    titleKey: "section.archive.title",
    descriptionKey: "section.archive.description",
    rows: [
      { key: "archiveEnabled", kind: "boolean" },
      // The one boundary the session archive judges by, and therefore also the abandoned test:
      // one number, so the receipt and the display cannot disagree about what settled means.
      { key: "sessionSettledDays", kind: "number", bounds: { min: 1, max: 365 } },
      // Who may create a task, and whether age may change its status: `assisted`/`manual` both
      // refuse to invent a task from a bare slug (creation needs the explicit `new`), `manual`
      // additionally freezes the stored status, so only `delegated` lets the pass act alone.
      { key: "taskMode", kind: "union", options: ["assisted", "delegated", "manual"] }
    ]
  },
  {
    value: "auxiliary",
    tabKey: "tab.memory",
    titleKey: "section.auxiliary.title",
    descriptionKey: "section.auxiliary.description",
    rows: [
      // Shared auxiliary route: consolidation, autolearn and the handoff summary all use it.
      { key: "provider", kind: "text" },
      { key: "model", kind: "text" },
      // Read by every entry through `receiptLanguage`: the explicit language override for all four
      // command surfaces, so it sits with the other keys everyone shares.
      { key: "handoffLang", kind: "union", options: ["auto", "zh", "en"] },
      { key: "maxTokens", kind: "number" },
      { key: "maxOutputTokens", kind: "number" },
      { key: "maxMemoryChars", kind: "number" },
      // The injected core view's own budget: with the operation log on, this is the per-request
      // prompt cost; `maxMemoryChars` stays the legacy document's read/render protection.
      { key: "coreChars", kind: "number" },
      // Read by two entries (memory and autolearn), so it belongs to the shared card: on either
      // feature card it would fall back to a default whenever that one entry failed to apply.
      { key: "forceDedupeMs", kind: "number" }
    ]
  }
];
var MEMORY_SECTIONS_TABLE = [
  {
    value: "memory",
    tabKey: "tab.memory",
    titleKey: "section.memory.title",
    descriptionKey: "section.memory.description",
    rows: [
      { key: "memoryEnabled", kind: "boolean" },
      { key: "consolidateTurns", kind: "number" },
      { key: "consolidateIntervalMs", kind: "number" },
      { key: "memoryOpLog", kind: "boolean" }
    ]
  }
];
var AUTOLEARN_SECTIONS_TABLE = [
  {
    value: "autolearn",
    tabKey: "tab.autolearn",
    titleKey: "section.autolearn.title",
    descriptionKey: "section.autolearn.description",
    rows: [
      { key: "autolearnEnabled", kind: "boolean" },
      // Its own switch, so turning the distillation pass off does not also keep expired skills
      // injected; the pass honours it too, and the expiry-only path runs when the pass is off.
      { key: "autolearnExpireSkills", kind: "boolean" },
      { key: "autolearnTurns", kind: "number" },
      { key: "autolearnIntervalMs", kind: "number" }
    ]
  }
];
var HANDOFF_SECTIONS_TABLE = [
  {
    value: "handoff",
    tabKey: "tab.handoff",
    titleKey: "section.handoff.title",
    descriptionKey: "section.handoff.description",
    rows: [
      { key: "handoffEnabled", kind: "boolean" },
      // One row, because the trigger is one fact: `auto`, a fraction of the window, or an absolute
      // token count all live in the same key, so the card cannot show two controls that disagree
      // about which mode is in force. The summary target is a separate budget
      // `/handoff budget summary` accepts in either mode and that only reports whether the target
      // was honoured, so it is its own row.
      { key: "handoffThreshold", kind: "threshold" },
      {
        key: "handoffBudgetSummaryTokens",
        kind: "number",
        bounds: { min: MIN_HANDOFF_SUMMARY_TOKENS, max: MAX_HANDOFF_SUMMARY_TOKENS }
      },
      {
        key: "handoffBudgetRecentTokens",
        kind: "number",
        bounds: { min: MIN_HANDOFF_RECENT_TOKENS, max: MAX_HANDOFF_RECENT_TOKENS }
      },
      { key: "handoffPendingQuestion", kind: "union", options: ["defer", "wait"] },
      // A trade, not a free switch: with retirement off the replaced session stays in the sidebar and
      // keeps whatever runs in it, but it also sorts above the continuation that replaced it — the
      // symptom retirement was added for. The hint says so, because the two effects cannot be split.
      { key: "handoffRetireReplaced", kind: "boolean" }
    ]
  }
];
var SECTIONS = SHARED_SECTIONS;
function rowsOf(sections) {
  return sections.flatMap((section) => section.rows);
}
var ROWS = rowsOf(SHARED_SECTIONS);
var CARD_ROWS = {
  shared: ROWS,
  memory: rowsOf(MEMORY_SECTIONS_TABLE),
  autolearn: rowsOf(AUTOLEARN_SECTIONS_TABLE),
  handoff: rowsOf(HANDOFF_SECTIONS_TABLE)
};
function labelKey(key) {
  return `field.${key}`;
}
function hintKey(key) {
  return `field.${key}Hint`;
}
function booleanField(field) {
  return {
    field,
    format: (value) => value === true ? "true" : "false",
    parse: (text) => {
      const trimmed = text.trim();
      if (trimmed === "true") return { kind: "set", value: true };
      if (trimmed === "false") return { kind: "set", value: false };
      return trimmed === "" ? { kind: "clear" } : void 0;
    }
  };
}
function boundedNumberField(field, bounds) {
  return {
    field,
    format: (value) => typeof value === "number" ? String(value) : "",
    parse: (text) => {
      const trimmed = text.trim();
      if (trimmed === "") return { kind: "clear" };
      const value = Number(trimmed);
      if (!Number.isInteger(value) || value < bounds.min || value > bounds.max) return void 0;
      return { kind: "set", value };
    }
  };
}
function thresholdField(field) {
  return {
    field,
    format: (value) => typeof value === "string" ? value : "",
    parse: (text) => {
      const trimmed = text.trim();
      if (trimmed === "") return { kind: "clear" };
      const spec = parseThresholdSpec(trimmed);
      return spec === void 0 ? void 0 : { kind: "set", value: formatThresholdSpec(spec) };
    }
  };
}
function unionField(field, options) {
  return {
    field,
    format: (value) => typeof value === "string" && options.includes(value) ? value : "",
    parse: (text) => {
      const trimmed = text.trim();
      if (trimmed === "") return { kind: "clear" };
      return options.includes(trimmed) ? { kind: "set", value: trimmed } : void 0;
    }
  };
}

// client/settings-card.tsx
var import_dsh_client_ui_primitives2 = require("@deepseek-ai/dsh-client-ui-primitives");

// client/styles.ts
var css = `
.dshPcSection { margin-top: 18px; }
.dshPcSection:first-child { margin-top: 4px; }
.dshPcSectionTitle {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: .04em;
  text-transform: uppercase;
}
.dshPcSectionDescription { margin: 2px 0 6px; font-size: 12px; }
.dshPcRow { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 10px 0; }
.dshPcRowHead { display: flex; align-items: center; gap: 8px; flex: 1 1 auto; min-width: 0; }
.dshPcRowLabel { font-size: 13px; font-weight: 500; }
.dshPcRowControl { flex: none; display: inline-flex; align-items: center; gap: 6px; }
.dshPcRowText { flex: 1 1 100%; min-width: 0; margin: 0; font-size: 12px; }
.dshPcPills { display: inline-flex; align-items: center; gap: 6px; }
`;
var STYLE_ID2 = "dsh-project-context-card-styles";
function injectStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ID2) !== null) return;
  const style = document.createElement("style");
  style.id = STYLE_ID2;
  style.textContent = css;
  document.head.appendChild(style);
}

// client/settings-card.tsx
var import_jsx_runtime3 = require("react/jsx-runtime");
injectStyles();
var SPEC_BUILDERS = {
  number: (row) => row.bounds === void 0 ? (0, import_dsh_client_ui_primitives2.settingsNumberField)(row.key) : boundedNumberField(row.key, row.bounds),
  threshold: (row) => thresholdField(row.key),
  text: (row) => (0, import_dsh_client_ui_primitives2.settingsTextField)(row.key),
  boolean: (row) => booleanField(row.key),
  union: (row) => unionField(row.key, row.options ?? [])
};
var ProjectContextSettingsCardController = class {
  /**
   * @param scope - the bound configuration form for this card's namespace.
   * @param rows - the card's rows; defaults to the shared/archive card.
   */
  constructor(scope, rows = ROWS) {
    __publicField(this, "scope");
    __publicField(this, "form");
    __publicField(this, "store");
    /** Revision the document was at when the first edit of the current dirty session was staged. */
    __publicField(this, "revisionAtEdit");
    /** The row table this card projects; one of {@link CARD_ROWS}. */
    __publicField(this, "rows");
    this.scope = scope;
    this.rows = rows;
    this.form = new import_dsh_client_ui_primitives2.SettingsFormModel(scope, rows.map((row) => SPEC_BUILDERS[row.kind](row)));
    this.store = this.form.bind(() => this.projection());
  }
  // One loop over the same table the specs and the rows come from: a key cannot be projected
  // twice, or be missing from the projection, without the table itself changing.
  projection() {
    const fields = {};
    for (const row of this.rows) fields[row.key] = this.form.field(row.key);
    const shell = this.form.shell();
    return { ...shell, fields, saveFailure: this.saveFailure(shell.failed) };
  }
  /**
   * Read the cause of a failed save off the one thing the platform leaves observable.
   *
   * The frame reports a single `failed` flag for two unrelated causes, but the document's revision is
   * still readable: if it is where it was when this dirty session staged its first edit, the write was
   * refused on its value; if it moved, another writer won the race and the staged revision is stale —
   * which no retry of the same draft can fix.
   * @param failed - whether the frame reports a failed save.
   * @returns the cause, or `undefined` when nothing failed.
   */
  saveFailure(failed) {
    if (!failed) return void 0;
    const now = this.scope.getSnapshot().revision;
    if (this.revisionAtEdit === void 0 || now === void 0) return "unknown";
    return now === this.revisionAtEdit ? "rejected" : "conflict";
  }
  /** Build the face the card's slot registration injects. */
  inject() {
    const actions = this.form.actions();
    return {
      hooks: { projectContextSettingsCard: this.store },
      ...actions,
      // The staged revision is invisible from outside, so record the one a dirty session started
      // from here; `saveFailure` compares it with the document's revision after a failure.
      edit: (field, text) => {
        if (!this.form.shell().dirty) this.revisionAtEdit = this.scope.getSnapshot().revision;
        actions.edit(field, text);
      }
    };
  }
  /** Release the form's scope subscription; the owning fiber calls this on unload. */
  dispose() {
    this.form.dispose();
  }
};
function Override(props) {
  if (!props.overridden) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(import_dsh_client_ui_primitives2.Tag, { tone: "neutral", children: props.overriddenLabel }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(import_dsh_client_ui_primitives2.Button, { variant: "ghost", size: "sm", disabled: props.disabled, onClick: props.onReset, children: props.resetLabel })
  ] });
}
function BooleanRow(props) {
  const { copy, state } = props;
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "dshPcRow", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "dshPcRowHead", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "dshPcRowLabel", children: copy.label }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
        Override,
        {
          overridden: state.overridden,
          disabled: copy.disabled,
          overriddenLabel: copy.overriddenLabel,
          resetLabel: copy.resetLabel,
          onReset: props.onReset
        }
      )
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "dshPcRowControl", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
      import_dsh_client_ui_primitives2.Switch,
      {
        checked: state.text === "true",
        label: copy.label,
        disabled: copy.disabled,
        onChange: (next) => {
          props.onEdit(next ? "true" : "false");
        }
      }
    ) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "dshPcRowText", children: copy.hint })
  ] });
}
function UnionRow(props) {
  const { copy, state } = props;
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "dshPcRow", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "dshPcRowHead", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "dshPcRowLabel", children: copy.label }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
        Override,
        {
          overridden: state.overridden,
          disabled: copy.disabled,
          overriddenLabel: copy.overriddenLabel,
          resetLabel: copy.resetLabel,
          onReset: props.onReset
        }
      )
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "dshPcRowControl dshPcPills", children: (props.row.options ?? []).map((option) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
      import_dsh_client_ui_primitives2.Pill,
      {
        active: state.text === option,
        disabled: copy.disabled,
        onClick: () => {
          props.onEdit(option);
        },
        children: option
      },
      option
    )) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "dshPcRowText", children: copy.hint })
  ] });
}
function Row(props) {
  const { row, state, copy } = props;
  if (row.kind === "boolean") return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(BooleanRow, { ...props });
  if (row.kind === "union") return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(UnionRow, { ...props });
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
    import_dsh_client_ui_primitives2.SettingsValueField,
    {
      id: `dsh-pc-${row.key}`,
      label: copy.label,
      hint: copy.hint,
      overriddenLabel: copy.overriddenLabel,
      resetLabel: copy.resetLabel,
      invalidLabel: copy.invalidLabel,
      ...row.kind === "number" ? { numeric: true } : {},
      disabled: copy.disabled,
      ...state,
      onEdit: props.onEdit,
      onReset: props.onReset
    }
  );
}
function ProjectContextSettingsCard(props) {
  const { t } = props;
  const state = props.useProjectContextSettingsCard((snapshot) => snapshot);
  const sections = props.sections ?? SECTIONS;
  if (props.view === "summary") return t("card.description");
  const copy = (row) => ({
    label: t(labelKey(row.key)),
    hint: t(hintKey(row.key)),
    overriddenLabel: t("chrome.overridden"),
    resetLabel: t("chrome.reset"),
    invalidLabel: t("chrome.invalidNumber"),
    disabled: !state.writable
  });
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(import_dsh_client_ui_primitives2.SettingsForm, { labels: formLabels(t, state.saveFailure), state, onSave: props.save, onDiscard: props.discard, children: sections.map((section) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "dshPcSection", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { className: "dshPcSectionTitle", children: t(section.titleKey) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "dshPcSectionDescription", children: t(section.descriptionKey) }),
    section.rows.map((row) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
      Row,
      {
        row,
        state: state.fields[row.key],
        copy: copy(row),
        onEdit: (text) => {
          props.edit(row.key, text);
        },
        onReset: () => {
          props.resetField(row.key);
        }
      },
      row.key
    ))
  ] }, section.value)) });
}

// client/index.ts
var NS = "project-context";
var CARD_SLOT = "plugins.bundle.config";
var BUNDLE_KEY = "dsh-project-context";
var inject = ["slots", "locale"];
function apply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), "project-context: dictionaries");
  ctx.inject(["configForms"], (formsCtx) => {
    const controller = new ProjectContextSettingsCardController(
      formsCtx.configForms.get(NS)
    );
    formsCtx.effect(() => () => controller.dispose(), "project-context: settings card");
    formsCtx.effect(
      () => formsCtx.configForms.whileServed(
        [NS],
        () => formsCtx.slots.inject(
          CARD_SLOT,
          () => formsCtx.slots.register(
            {
              name: CARD_SLOT,
              key: BUNDLE_KEY,
              locale: NS,
              inject: () => controller.inject()
            },
            ProjectContextSettingsCard
          )
        )
      ),
      "project-context: settings page"
    );
  });
  ctx.inject(["sessions"], (sessionsCtx) => {
    sessionsCtx.effect(() => watchHandoffSwitch(sessionsCtx), "project-context: handoff switch");
  });
  ctx.inject(["sidebarRight", "sidebarRightTabs"], (panelCtx) => {
    applyProjectPanel(panelCtx);
  });
}
		return module.exports;
	}
});
