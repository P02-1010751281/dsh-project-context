/**
 * The operation-shaped `record_memory` tool (Batch AD1): the model submits one atomic batch of
 * add/replace/merge/retire operations instead of re-emitting the whole memory document. The schema is
 * strict-ready — every property required, no union keyword, no maxItems/maxLength — because a strict
 * validator rejects those and silently downgrades the route. The context member is the same schema as
 * the whole-document tool.
 */
import type { PluginTool } from "../shared/model-call.js";
import type { MemoryOpDraft } from "./oplog.js";
/** The `record_memory` tool in its operation-log shape (used when `memoryOpLog` is on). */
export declare const RECORD_MEMORY_OPS_TOOL: PluginTool;
/** Read the grouped `ops` member of a `record_memory` operation call into ordered draft operations. */
export declare function draftsFromOpsToolArgs(value: unknown): {
    ok: true;
    drafts: MemoryOpDraft[];
} | {
    ok: false;
    message: string;
};
