/**
 * The manual exits from the seven entry states: `--accept`, `doubt`, and the receipts that report them.
 *
 * Split out of `report.ts` when that file crossed `RULES.md` 3.2's 900-line line; the seam is ownership,
 * not length: `report.ts` reports what a consolidation pass did, while everything here answers "what may
 * a human decide about one entry, and how does the document read afterwards". Both accept and doubt go
 * through the sidecar under `withMemoryLock`; neither touches the memory document itself.
 */
import { type DocumentLanguage } from "../shared/language.js";
import { type MemoryStates } from "./entry-states.js";
import { type EntryState } from "./entry-state.js";
import { type AcceptOutcome } from "./staleness-source.js";
import { type MemoryViewProblem } from "./views.js";
/** What one acceptance did. A flat union: every branch is a different sentence and a different next move. */
type AcceptResult = {
    readonly kind: "content-stale";
    readonly outcome: AcceptOutcome;
} | {
    readonly kind: "confirmed";
    readonly reason: EntryState;
} | {
    readonly kind: "healthy";
} | {
    readonly kind: "retirable";
    readonly state: EntryState;
} | {
    readonly kind: "unknown-entry";
} | {
    readonly kind: "unreadable-store";
};
/**
 * Accept one entry's current state: the single exit, dispatched by what the arbiter says.
 *
 * `content-stale` is cleared by re-baselining fingerprints; `task-closed` and `version-shipped` have no
 * fingerprint to refresh, so they are cleared by recording that a human confirmed the entry. A
 * retirable state is refused on purpose — the remedy there is the retirement pass, and accepting it
 * would keep an entry the document already superseded.
 * @param projectRoot - the project the sidecar lives in.
 * @param text - the loaded memory document.
 * @param states - the arbiter's verdict, already computed for this document.
 * @param tid - the entry id the user named.
 * @returns what happened, for the receipt.
 */
export declare function acceptEntryState(projectRoot: string, text: string, states: MemoryStates, tid: string): Promise<AcceptResult>;
/** What one doubt did. A flat union: each branch is one sentence and one next move. */
type DoubtResult = {
    readonly kind: "withdrawn";
    readonly reasons: readonly string[];
} | {
    readonly kind: "nothing-confirmed";
    readonly state: EntryState;
} | {
    readonly kind: "unknown-entry";
} | {
    readonly kind: "unreadable-store";
};
/**
 * Withdraw this entry's confirmations: the inverse of `acceptEntryState`, and its only undo.
 *
 * It refuses exactly two things, both because the answer would be a lie: an unreadable document or
 * sidecar (nothing can be said about what was confirmed), and an id the document does not carry (a
 * different fact from "confirmed nothing"). A healthy entry is *not* refused — it simply has nothing
 * to withdraw, and the receipt says so.
 * @param projectRoot - the project whose sidecar is written.
 * @param text - the loaded memory document.
 * @param states - the arbiter's verdict, already computed for this document.
 * @param tid - the entry id the user named.
 * @returns what happened, for the receipt.
 */
export declare function doubtEntryState(projectRoot: string, text: string, states: MemoryStates, tid: string): Promise<DoubtResult>;
/**
 * The `/memory reconcile` reply: every entry the arbiter will not call healthy, with its reason.
 *
 * The first line carries the count on purpose — the client folds a command card to one ellipsized line,
 * so a payload below it would be unreadable without expanding the card. Each line names the entry, the
 * state, and the evidence; an id alone gives the reader nothing to confirm.
 * @param states - the arbiter's verdict for the document.
 * @param context - the read-cap count, so a truncated view is named instead of implied complete.
 * @returns the command result.
 */
export declare function memoryReconcileReply(states: MemoryStates, context: {
    cappedDroppedChars: number;
}, language?: DocumentLanguage): {
    kind: "success" | "error";
    text: string;
};
/**
 * The `/memory reconcile --accept <id>` reply.
 *
 * Every refusal is a different cause and says which, because the reader's next move differs: a missing
 * anchor or a superseded entry is the retirement pass's business, an unreadable file must not be frozen
 * as truth, and a raced acceptance only needs to be run again.
 * @param result - what the acceptance did.
 * @param tid - the entry id the user named.
 * @returns the command result.
 */
export declare function memoryAcceptReply(result: AcceptResult, tid: string, language?: DocumentLanguage): {
    kind: "success" | "error";
    text: string;
};
/**
 * The `/memory doubt <id>` reply.
 *
 * The first line carries the payload — how many confirmations went and for which entry — because the
 * client folds a command card to one line. The withdrawn reasons are printed as the states they were
 * recorded under, so the reader sees exactly which reports come back on the next reconcile.
 * @param result - what the doubt did.
 * @param tid - the entry id the user named.
 * @param language - the receipt's resolved language.
 * @returns the command result.
 */
export declare function memoryDoubtReply(result: DoubtResult, tid: string, language?: DocumentLanguage): {
    kind: "success" | "error";
    text: string;
};
/** What one manual retirement did. */
type RetireResult = {
    readonly kind: "retired";
    readonly title: string;
    readonly tombstoned: boolean;
    readonly tier?: "archive";
} | {
    readonly kind: "unknown-entry";
} | {
    readonly kind: "ambiguous-entry";
} | {
    readonly kind: "unreadable-store";
} | {
    readonly kind: "unavailable";
    readonly problem: MemoryViewProblem;
} | {
    readonly kind: "no-room";
} | {
    readonly kind: "refused-write";
};
/**
 * Move one entry out of the document and leave a tombstone: the manual form of what a pass does by rule.
 *
 * The rules are the pass's, reused rather than re-implemented: the write goes through
 * `recordMemoryDocument` under `withMemoryLock` after a backup (so the journal stays the authority and
 * the render is a projection of it), the sidecar is pruned to the ids that landed, and the tombstone is
 * the prompt block that stops the fact from being written back. Two refusals are load-bearing: a render
 * that would drop a *different* entry is `no-room` (a retire removes exactly one entry), and a journal
 * that changed under the read is `refused-write` (the newer document wins).
 * @param projectRoot - the project whose memory is written.
 * @param text - the loaded memory document.
 * @param tid - the entry id to retire.
 * @param limit - the legacy character cap, the project's `maxMemoryChars`.
 * @param coreLimit - the v1 core view's budget (`coreChars`).
 * @returns what happened, for the receipt.
 */
export declare function retireEntry(projectRoot: string, text: string, tid: string, limit: number, opLog?: boolean, coreLimit?: number): Promise<RetireResult>;
/**
 * Retire the entry an id or alias addresses, across both views (Batch AD2).
 *
 * An archive entry is invisible to the core document, so the document-based path cannot even see it;
 * its retirement is a single `retire` operation through the operation-log write path. The core view
 * keeps the existing document path (with the alias resolved to the live id first). Every read
 * refusal is named instead of collapsing into "no entry".
 */
export declare function retireEntryFromViews(projectRoot: string, rawId: string, limit: number, opLog?: boolean, coreLimit?: number): Promise<RetireResult>;
/**
 * The `/memory retire <id>` reply.
 *
 * The first line carries the payload — the id and whether the tombstone is new — because the client
 * folds a command card to one line. The last sentence always names where the text still lives: a retire
 * that a reader cannot undo reads as a delete.
 * @param result - what the retirement did.
 * @param tid - the entry id the user named.
 * @param language - the receipt's resolved language.
 * @returns the command result.
 */
export declare function memoryRetireReply(result: RetireResult, tid: string, language?: DocumentLanguage): {
    kind: "success" | "error";
    text: string;
};
export {};
