/**
 * One handoff transaction, in order: record the child's parent link and task binding, seed the
 * child, persist `HANDOFF.md`, publish the switch marker. Nothing is generated: the child gets the
 * carried tail, the file index and a pointer to the session log the dropped prefix stays in. The
 * binding and the seed happen before the marker, and the document is written last, so an abandoned
 * attempt leaves nothing behind in the project (the binding is taken back, see `binding.ts`).
 */

import path from "node:path";
import { type HostPorts } from "../host/contract.js";
import { type Session } from "../host/contract.js";
import { type PluginConfig } from "../shared/config.js";
import { getProjectRoot, logsDir, memoryDir, safeSessionId, sessionIndexFile, writeAtomic } from "../shared/project-state.js";
import { type HandoffLanguage } from "./language.js";
import { HANDOFF_TITLE_PREFIX } from "./marker.js";
import { abandonChild, carryModelSelection, carryPermissionPreset, createChildSession, scheduleRetirement, seedChildSession } from "./child.js";
import { type HandoffBinding, bindHandoffChild, discardHandoffBinding } from "./binding.js";
import { transientIfRetryable } from "./classify.js";
import { CHARS_PER_TOKEN, type HandoffSplit, fileOperations, handoffCarry, handoffLabel, handoffSplit, questionDisposition, resolveHandoffLanguage } from "./conversation.js";
import { assertSessionSettled, turnOpenNow } from "./guard.js";
import { countFileIndex } from "./receipt.js";
import { handedOff, handoffReceipts } from "./state.js";
import { continuation, renderHandoff, seedIdentityOf } from "./summary.js";
import { type ContinuationNotice } from "./language.js";
import { type HandoffTimelineTree, handoffTimelineTrees } from "./timeline.js";

/**
 * The two language-dependent artifacts of one handoff: the `HANDOFF.md` document and the child's
 * first message. Both carry mechanical parts only — the archive pointers, the file index and the
 * carried state; the dropped prefix is reachable through the log the payload names. Exported so a
 * test can pin the wiring (the resolved language, the pending-question carry and the carried user
 * decision) rather than only the pure helpers.
 * @param args - session, resolved language, file index, archive pointers and the tail.
 * @returns the document to persist and the prompt to admit to the child.
 */
export function handoffArtifacts(args: {
	session: Session;
	config: PluginConfig;
	language: HandoffLanguage;
	fileOperations: string;
	archive: { log: string; index: string };
	pointers: { log: string; index: string };
	tail: string;
	/** True when a carried section was cut at its render cap, so the seed must not say "verbatim". */
	trimmedTail?: boolean;
	/** What the seed carries, for the paragraph addressed to the person reading the continuation. */
	notice?: ContinuationNotice;
	/** Optional Timeline task-tree summaries read from the parent's projection. */
	timelineTrees?: readonly HandoffTimelineTree[];
}): { document: string; prompt: string } {
	const carry = handoffCarry(args.session, args.config.handoffPendingQuestion === "wait");
	const prompt = continuation(
		String(args.session.id),
		args.fileOperations,
		args.tail,
		args.pointers,
		args.language,
		carry.pending,
		carry.decision,
		args.trimmedTail === true,
		args.notice,
		args.timelineTrees,
	);
	// The seed stamps its own digest; the document records the same id so a child found later can be
	// matched to the handoff that produced it (the document itself is overwritten by the next one).
	return {
		document: renderHandoff(args.session, args.fileOperations, args.archive, args.language, seedIdentityOf(prompt)?.id),
		prompt,
	};
}

/**
 * The span a handoff drops, or an error when there is none. Two cases reach this: a session with no
 * messages at all, and — with the default `handoffBudgetRecentTokens` — a short conversation that
 * fits entirely inside the carried-over window. Both would otherwise seed the child with a
 * continuation that drops nothing; the error names the `budget recent 0` escape for the second case.
 * The automatic path cannot reach it (it refuses a span below `MIN_DROP_TOKENS` first).
 * Exported so a test can pin the guard instead of only the happy path.
 * @param older - the rendered conversation before the kept tail.
 */
export function assertHandoffDroppable(older: string): void {
	if (older.trim().length === 0) {
		throw new Error("nothing to hand off: every message is inside the carried-over window, so there is nothing older than the recent window to drop; run `/handoff budget recent 0` to drop the whole conversation");
	}
}

/**
 * The title to write when the service's accepted value lost the switch prefix, else `undefined`.
 *
 * The service stores what it normalizes, not what it was asked for: `cleanTitleText` drops control
 * and invisible characters and then trims the end, so a label consisting only of characters it strips
 * would leave `↪ handoff ·` — one space short of the literal the browser watcher matches with
 * `startsWith`, which means the user is never switched to the continuation while the plugin logs a
 * successful handoff. `sessionController.rename` reports the accepted title (`{title, seq}`), so this
 * is read from the same call and costs no round trip; the parent's short id is ASCII and cannot lose
 * the prefix. `undefined` (a runtime that reports nothing recognizable, or a label that already is the
 * id) leaves the stored title alone: treating an unknown reply as a failure would write a second title
 * for no reason.
 *
 * This is the backstop, not the whole guarantee. {@link handoffLabel} already withholds a label with
 * nothing visible, so the realistic class never reaches the service; and no correction can undo a scan
 * the browser already made — `planHandoffWatch` adds the rows it walks past, whose title is a string
 * without the prefix, to `markSeen` (it stops at the first row that does carry the prefix), and that set
 * is never revisited, so a client that read the intermediate title before this second write has already
 * given up on the switch. What the correction restores is the stored title (what the sidebar and every
 * later reader see), not a guaranteed switch.
 * @param accepted - the value `sessionController.rename` resolved with.
 * @param label - the label that was asked for, without the prefix.
 * @param fallback - the label to restore when the service dropped the asked-for one: the parent's
 *   short id on the handoff's own write (`relabel.ts` passes the label the title carried before).
 * @returns the title to write, or `undefined` to keep what the service stored.
 */
export function retitleAfterRename(accepted: unknown, label: string, fallback: string): string | undefined {
	const stored = typeof accepted === "object" && accepted !== null ? (accepted as { title?: unknown }).title : undefined;
	if (typeof stored !== "string" || stored.startsWith(HANDOFF_TITLE_PREFIX)) return undefined;
	if (label === fallback) return undefined;
	return `${HANDOFF_TITLE_PREFIX}${fallback}`;
}

/**
 * Drop the older context, persist the document, and start the seeded child session.
 * @param reason - the path that decided this handoff.
 * @param signal - the caller's cancellation signal, when the profile supplies one.
 * @param split - the span decided by the caller, when it already computed one.
 * @param triggerSeq - the automatic path's triggering `turn/end` offset; the handoff is deferred
 *   (never performed) once this session has started a turn after it. Absent on the manual path:
 *   `/handoff now` runs *inside* a turn, so "a turn is open" cannot mean the user moved on.
 */
export async function performHandoff(
	host: HostPorts,
	session: Session,
	config: PluginConfig,
	reason: "auto" | "manual",
	signal: AbortSignal | undefined,
	split?: HandoffSplit,
	triggerSeq?: number,
): Promise<{ childId: string; file: string }> {
	const controller = host.services.sessionController();
	if (!controller) throw new Error("the session controller is unavailable in this profile; handoff needs the web/API session runtime");
	assertSessionSettled(session, triggerSeq);

	const projectRoot = await getProjectRoot(session.header.cwd ?? process.cwd());
	const { older, tail, languageMessages, trimmedTail, tailMessages, olderMessages } = split ?? handoffSplit(session, Math.round(config.handoffBudgetRecentTokens * CHARS_PER_TOKEN));
	assertHandoffDroppable(older);
	const language = resolveHandoffLanguage(languageMessages, config);
	// The file index is read here, before the child exists, and travels in both artifacts.
	const files = fileOperations(session);
	// Optional: the experimental Timeline plugin's task trees are carried as text in the seed.
	// A missing projection registry or plugin treats the parent as having no trees.
	const timelineTrees = handoffTimelineTrees(host, session);
	// Resolving the project root reads the filesystem and the index walk reads the session, so a
	// message the user sends meanwhile can open the next turn. Check again before creating a child.
	assertSessionSettled(session, triggerSeq);

	// The successor's pointer names the canonical JSONL: a rendering is written only on demand, so a
	// `session.md` pointer would dangle, and the JSONL is the file every other reader opens.
	const logFile = path.join(logsDir(projectRoot), safeSessionId(String(session.id)), "session.jsonl");
	const indexFile = sessionIndexFile(projectRoot);
	// The document lives in the repository, so it points at it relatively; the child
	// session's cwd can be a subdirectory of the project root, so the first message
	// carries absolute paths that resolve from anywhere.
	const archive = { log: path.relative(projectRoot, logFile), index: path.relative(projectRoot, indexFile) };
	const pointers = { log: logFile, index: indexFile };
	const file = path.join(memoryDir(projectRoot), "HANDOFF.md");
	// Read in the same synchronous step the seed was rendered from, and from the same `readSessionInputs`
	// pass `handoffCarry` uses: the receipt and the seed can differ about what the seed *carried*, never
	// about which question was open or which input came last.
	const question = questionDisposition(session);
	const fileCount = countFileIndex(files);
	// The seed's human paragraph and the status receipt quote the same counts, from the same split and
	// the same index string, so the person is told once and never told two different numbers.
	const notice: ContinuationNotice = {
		parentId: String(session.id),
		tailMessages,
		carriedTokens: Math.round(tail.length / CHARS_PER_TOKEN),
		olderMessages,
		files: fileCount,
		openQuestion: question === "deferred",
		log: logFile,
	};
	const { document, prompt } = handoffArtifacts({ session, config, language, fileOperations: files, archive, pointers, tail, trimmedTail, notice, timelineTrees });

	const childId = await createChildSession(host, controller, session.header.cwd, session.header.agentPreset);
	const parentLabel = String(session.id).replace(/^session-/, "").slice(0, 8);
	const label = handoffLabel(session, parentLabel);

	// The continuation continues the same task, and only this write can say so: dsh's session header
	// has no parent field and a fresh child starts unbound, so without it the memory plugin would
	// inject the project-wide `CONTEXT.md` instead of the task slice the session being replaced was
	// reading. It lands before the seed below because the child's first request resolves its context
	// at admission. Failing here costs the inheritance only — the previous behaviour — never the
	// handoff itself.
	let binding: HandoffBinding | undefined;
	try {
		binding = await bindHandoffChild(projectRoot, String(session.id), childId, `${HANDOFF_TITLE_PREFIX}${label}`);
	} catch (error: unknown) {
		host.log.warn("dsh-project-context: handoff could not record the continuation's parent link and task: %s", error instanceof Error ? error.message : String(error));
	}

	// The child starts on the deployment defaults: `create` takes neither a model nor a permission
	// preset. Carry what the user had switched to before any work can be admitted, so the
	// continuation does not silently drop the model/thinking level or re-ask for every approval.
	carryPermissionPreset(host, childId, session);
	await carryModelSelection(host, controller, childId, session);

	// Admit the seed prompt before publishing the switch marker. The title prefix
	// IS the browser half's switch signal, so a handoff that fails here would
	// otherwise leave the user switched into an empty child while the parent stays
	// unmarked — and the retry after the failure backoff would create a second one.
	let promptAttempted = false;
	try {
		// Last check: creating the child is an RPC, and configuring it is two more round trips, so a
		// turn can still open inside that window. The child already exists here, so the catch below
		// strips its switch marker instead of leaving the browser pointed at a duplicate continuation.
		assertSessionSettled(session, triggerSeq);
		// The flag is raised *before* the call: the seed can be admitted and the child's turn opened
		// before the call reports a failure, so a failure is not proof that the child stayed idle.
		promptAttempted = true;
		// Deliberately not `controller.prompt`: the RPC hardcodes `source.kind = "user"`, which would
		// hand the seed the person's authority (and their turn count). See `seedChildSession`.
		seedChildSession(host, childId, prompt);
		// Reading the parent again closes the same window from the other side: a turn that opened
		// there while the child was being configured means the user moved on.
		assertSessionSettled(session, triggerSeq);
		// The document is written last, once this attempt is certain to be seeded, so an abandoned
		// handoff leaves nothing behind in the project. Nothing above reads it: the seed prompt
		// carries the file index and the pointers to the archive log and index itself.
		await writeAtomic(file, document);
	} catch (error: unknown) {
		// The binding is ours alone: nothing else has written into the child's directory yet, so it
		// goes back before the child is abandoned (see `discardHandoffBinding` for the archive guard).
		await discardHandoffBinding(binding);
		await abandonChild(host, controller, childId, parentLabel, error, promptAttempted);
		// Stamp the retryable verdict here, where the failing step is known: the child already
		// existed and its seed was refused, so a transient controller error (a turn still open, a
		// queue hiccup) has usually left nothing behind that a second `/handoff now` cannot redo.
		throw transientIfRetryable(error);
	}

	// The title is the browser half's switch signal: it is stable, projected to
	// the client list, and survives history replay (unlike a live-only event).
	// Only the part after the prefix is ours, and the parent's own last typed
	// input is what names the continuation — see `handoffLabel`.
	if (controller.rename) {
		try {
			const accepted = await controller.rename({ sessionId: childId, title: `${HANDOFF_TITLE_PREFIX}${label}` });
			// The call reports what the service accepted, so a label it normalized away can be seen
			// here instead of silently costing the switch — see `retitleAfterRename`.
			const retry = retitleAfterRename(accepted, label, parentLabel);
			if (retry !== undefined) {
				try {
					await controller.rename({ sessionId: childId, title: retry });
				} catch (error: unknown) {
					// Its own message: the service's version *is* stored here, so reporting "not set"
					// would name the wrong cause. The switch stays lost, which is what this reports.
					host.log.warn("dsh-project-context: handoff session title not corrected: %s", error instanceof Error ? error.message : String(error));
				}
			}
		} catch (error: unknown) {
			host.log.warn("dsh-project-context: handoff session title not set: %s", error instanceof Error ? error.message : String(error));
		}
	}

	// Nothing is appended to the parent's log. `project-context/handoff` is a
	// downstream type, so dsh's persistence read path would refuse to load the
	// session ("contains event type ... unknown to this harness and not marked
	// ignorable"), and `Session.append` offers no way to set that marker. The
	// handoff is durable in HANDOFF.md, the session archive and the index.
	host.log.info("dsh-project-context: handoff (%s) %s -> %s", reason, String(session.id), childId);
	handedOff.add(String(session.id));
	// The receipt belongs to the **child**: after this the parent is retired, and `/handoff status` is
	// read in the continuation. It is recorded here, after the seed and the document landed, so a
	// refused or transiently failed attempt leaves no receipt to read as "already handed off" — the
	// numbers themselves are the artifacts' own (`tailMessages` from the split that was rendered,
	// `files` counted from the index string both artifacts carry, `question` from the carry).
	handoffReceipts.set(childId, { tailMessages, files: fileCount, question });
	// The continuation is seeded and marked, so retire the session it replaced: a handoff forks, so
	// without this the old session stays live and, being active, sits above its own continuation in the
	// workspace list. Archiving with `stopActivity` would stop a turn that is still rendering the
	// reply, so that case waits for its `turn/end` — decided by the session's actual turn state, never
	// by which path asked: a standalone `/handoff now` runs as a command with no turn at all, and
	// reading "manual" as "turn open" left its retirement waiting for a `turn/end` that never came
	// (2026-11-07 — the session that stayed above its own continuation with nothing logged). The
	// automatic path normally retires at once, because its trigger already closed the turn, but the
	// same predicate still decides there: a turn that opens between the last settle check and this
	// call defers the archive instead of stopping a turn that has barely begun, which is the safer
	// side of that race.
	// `handoffRetireReplaced: false` keeps the old session visible and leaves everything in it running:
	// hiding it is the retirement's whole job, so the `stopActivity` half has nothing left to serve once
	// the archive is gone. The cost is the symptom this step exists to fix — the old session sorts above
	// its continuation — so the switch is documented as a trade, not as a free choice.
	if (config.handoffRetireReplaced) scheduleRetirement(host, session, turnOpenNow(session));
	return { childId, file };
}
