/**
 * The consolidation pass (②): one throttled, single-flight model call per project producing
 * durable memory and a session-context update. It lived in `shared/llm.ts` only because the
 * autolearn pass reuses the model plumbing from there; the pass itself belongs to the memory
 * plugin, and the plumbing it shares now sits in `shared/model-call.ts`.
 */
import { type Agent, type HostPorts } from "../host/contract.js";
import { type PluginConfig } from "../shared/config.js";
import { type MemoryInput } from "../shared/conversation.js";
import type { ConsolidationOutcome } from "./consolidate-types.js";
interface ConsolidationOptions {
    force?: boolean;
    signal?: AbortSignal;
}
/**
 * Output room one operation batch may need (Batch AD5): a pass under the operation log answers with
 * ops plus the context document, and the frozen batch limit bounds how many entries one reply can
 * name. Charged at roughly 64 characters of JSON per op, the same /4-style estimate the rest of the
 * budget uses; a heavier batch truncates and takes the existing `max-tokens` retry, which asks for
 * `RETRY_OUTPUT_HEADROOM_TOKENS` more.
 */
export declare const OPS_REPLY_ALLOWANCE_TOKENS: number;
/**
 * Fit the pass input to the output budget under the reply shape that pass will actually use.
 *
 * Batch AD5. A text reply re-emits both stored documents, so both are charged (and clipped when the
 * budget cannot hold them). An operation-log reply re-emits neither document: it names ops against
 * the memory the prompt already showed it, plus the context section. Charging the memory document
 * there refused every pass above ~63K characters before the model call (2026-12-16 15:55 and
 * 17:06, `cannot hold both stored documents`), which is a deadlock: the one pass that could shrink
 * the document was the one being refused because the document was large.
 * @param memory - the memory document the prompt shows (input only under the operation log).
 * @param context - the stored context document, which an ops reply does re-emit.
 * @param configuredMaxTokens - the pass's starting output cap.
 * @param model - the resolved model's capabilities.
 * @param ceilingTokens - the configured ceiling the adaptive cap may grow to.
 * @param opsReply - whether this pass replies with an operation batch.
 * @returns the fitted input; under the operation log `text` is the whole memory document.
 */
export declare function fitConsolidationInput(memory: string, context: string, configuredMaxTokens: number, model: {
    maxTokens?: number;
    reasoning?: boolean;
}, ceilingTokens: number, opsReply: boolean): MemoryInput;
/**
 * Run the consolidation pass (durable memory + session context).
 * Callers own persisting their artifact; results are cached per project so the memory and
 * session-context plugins can consume the same pass without a second model call.
 * @param host - the ports; the model port is the only facility this pass reads.
 */
export declare function consolidateProjectState(host: HostPorts, agent: Agent, config: PluginConfig, options?: ConsolidationOptions): Promise<ConsolidationOutcome | undefined>;
export type { ConsolidationOutcome, PartialRefusalReason } from "./consolidate-types.js";
export * from "./prompt.js";
export * from "./reply.js";
