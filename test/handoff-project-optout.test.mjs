/**
 * The per-project opt-out: a project can keep automatic handoff off without turning it off for
 * every project in the profile.
 *
 * `handoffEnabled` is a profile setting, so the only way to keep a workspace that already has its
 * own handoff owner (DS Bot, or any other tool that forks its own sessions) quiet used to be
 * switching the feature off everywhere. The marker `<project>/.agents/memory/handoff-disabled`
 * moves that decision into the project: presence suppresses the automatic path only, leaves the
 * manual `/handoff` untouched, and is named by `/handoff status` so "why is nothing happening"
 * has an answer.
 *
 * Every negative keeps its positive control in the same test: the same fixture without the marker
 * must hand off / show the pressure line, so a fixture that simply cannot schedule work cannot
 * satisfy the negative half.
 *
 * Run `pnpm test`, which builds `lib/` first and then runs `node --test`.
 */

import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { runManual, statusText } from "../lib/project-handoff/command.js";
import { handoffPressureIsOver, handoffPressureText, clearHandoffPressure } from "../lib/project-handoff/display.js";
import { apply as applyHandoffEntry } from "../lib/project-handoff/index.js";
import { HANDOFF_OPTOUT_FILE, handoffOptedOut, handoffOptOutFile } from "../lib/project-handoff/optout.js";
import { resolvePluginConfig } from "../lib/shared/config.js";
import { cardApplied } from "./card-config.mjs";
import { portsOf } from "./host-ports.mjs";
import { sessionViews } from "./session-views.mjs";

const apply = cardApplied(applyHandoffEntry, "handoff");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A throwaway project; `optedOut` writes the marker (with explanatory content, which is ignored). */
async function project({ optedOut = false } = {}) {
	const root = await realpath(await mkdtemp(path.join(tmpdir(), "dsh-handoff-optout-")));
	await mkdir(path.join(root, ".agents", "memory"), { recursive: true });
	if (optedOut) await writeFile(handoffOptOutFile(root), "DS Bot owns this workspace's handoff.\n");
	return root;
}

/** A conversation far past the trigger, and a log carrying the one `turn/end` being fired. */
function fakeAgent(root, id) {
	const own = [{ type: "turn/end", seq: 10, time: Date.now() }];
	const conversation = Array.from({ length: 40 }, (_, index) => ({
		role: index % 2 === 0 ? "user" : "assistant",
		source: { kind: index % 2 === 0 ? "user" : "assistant" },
		content: [{ type: "text", text: "x".repeat(1500) }],
	}));
	return {
		options: { provider: "test-provider", model: "test-model" },
		session: {
			id,
			header: { cwd: root, createdAt: Date.now() },
			snapshotEvents: () => own,
			ownEvents: () => own,
			deriveEventMessage: () => null,
			deriveMessages: () => conversation,
			requestHeader: () => undefined,
		},
	};
}

/** A Context stand-in recording the handlers and runtime contexts `apply()` registers. */
function wiring(created, occupancy) {
	const handlers = new Map();
	const contexts = new Map();
	const commands = [];
	const ctx = {
		get: (name) =>
			name === "sessionController"
				? {
						create: async () => {
							created.push(1);
							return { sessionId: "child-1" };
						},
						rename: async () => undefined,
						prompt: async () => undefined,
					}
				: name === "tokenMeter"
					? { measure: () => ({ totalTokens: occupancy, surfaceTokens: occupancy }) }
					: undefined,
		logger: { info() {}, warn() {} },
		on: (type, handler) => {
			(handlers.get(type) ?? handlers.set(type, []).get(type)).push(handler);
			return () => undefined;
		},
		effect: () => () => undefined,
		inject: () => () => undefined,
		systemPrompt: {
			context: (contribution) => {
				contexts.set(contribution.name, contribution);
				return () => undefined;
			},
		},
		commands: { register: (command) => {
			commands.push(command);
			return () => undefined;
		} },
		llm: {
			resolveModelInfo: async () => ({ context: { contextWindow: 200_000 } }),
			stream: () => {
				throw new Error("the handoff must not call a model");
			},
		},
	};
	return { ctx, handlers, contexts, commands };
}

const HANDOFF_CONFIG = () => resolvePluginConfig({ provider: "test-provider", model: "test-model", handoffBudgetRecentTokens: 0 });

test("a project with the opt-out marker starts no automatic handoff; the same project without it does", async () => {
	const plain = await project();
	const optedOut = await project({ optedOut: true });
	const createdPlain = [];
	const createdOptedOut = [];
	const plainWiring = wiring(createdPlain, 190_000);
	const optedOutWiring = wiring(createdOptedOut, 190_000);
	apply(plainWiring.ctx, HANDOFF_CONFIG());
	apply(optedOutWiring.ctx, HANDOFF_CONFIG());

	const plainAgent = fakeAgent(plain, "session-optout-plain");
	const optedOutAgent = fakeAgent(optedOut, "session-optout-marker");
	const turnEnd = { type: "turn/end", seq: 10, time: Date.now() };
	plainWiring.handlers.get("session/event")[0](plainAgent.session, turnEnd);
	optedOutWiring.handlers.get("session/event")[0](optedOutAgent.session, turnEnd);

	// Wait for the positive control, then judge the negative in the same window: if the marker did
	// nothing, its own handoff would have created a child in the same few milliseconds.
	const deadline = Date.now() + 2000;
	while (createdPlain.length === 0 && Date.now() < deadline) await sleep(5);
	assert.equal(createdPlain.length, 1, "the same project without the marker hands off (positive control)");
	assert.equal(createdOptedOut.length, 0, "the marker suppresses the automatic handoff");
});

test("an opted-out project gets no pressure line, while the same project without it does", async () => {
	const plain = await project();
	const optedOut = await project({ optedOut: true });
	const plainWiring = wiring([], 199_000);
	const optedOutWiring = wiring([], 199_000);
	apply(plainWiring.ctx, HANDOFF_CONFIG());
	apply(optedOutWiring.ctx, HANDOFF_CONFIG());
	const plainContribution = plainWiring.contexts.get("handoff-pressure");
	const optedOutContribution = optedOutWiring.contexts.get("handoff-pressure");
	assert.notEqual(plainContribution, undefined, "apply() registers the pressure contribution");

	const plainSession = fakeAgent(plain, "session-pressure-plain").session;
	const optedOutSession = fakeAgent(optedOut, "session-pressure-marker").session;
	plainWiring.handlers.get("session/event")[0](plainSession, { type: "step/start" });
	optedOutWiring.handlers.get("session/event")[0](optedOutSession, { type: "step/start" });
	await sleep(20);

	assert.equal(handoffPressureIsOver(String(plainSession.id)), true, "the plain project crosses and records its line (positive control)");
	assert.notEqual(plainContribution.text({ agent: { session: plainSession } }), "", "and the plain project sees the line");
	assert.equal(handoffPressureIsOver(String(optedOutSession.id)), false, "the opted-out project never records a crossing");
	assert.equal(optedOutContribution.text({ agent: { session: optedOutSession } }), "", "and its contribution stays empty");
	clearHandoffPressure(String(plainSession.id));
});

test("a marker that appears after a crossing silences the pressure line, and removing it restores the line", async () => {
	const root = await project();
	const { ctx, handlers, contexts } = wiring([], 199_000);
	apply(ctx, HANDOFF_CONFIG());
	const contribution = contexts.get("handoff-pressure");
	const session = fakeAgent(root, "session-pressure-late-marker").session;
	handlers.get("session/event")[0](session, { type: "step/start" });
	await sleep(20);
	const before = contribution.text({ agent: { session } });
	assert.notEqual(before, "", "the crossing is visible before the marker exists (positive control)");
	await writeFile(handoffOptOutFile(root), "opt out mid-session\n");
	assert.equal(contribution.text({ agent: { session } }), "", "the marker silences an already-recorded crossing");
	await (await import("node:fs/promises")).rm(handoffOptOutFile(root));
	assert.equal(contribution.text({ agent: { session } }), before, "removing the marker brings the frozen line back unchanged");
	clearHandoffPressure(String(session.id));
});

test("the marker is resolved through the project root, so a subdirectory session obeys the same project", async () => {
	const root = await project({ optedOut: true });
	await mkdir(path.join(root, ".git"), { recursive: true });
	const subdir = path.join(root, "packages", "app");
	await mkdir(subdir, { recursive: true });
	const session = { id: "session-subdir", header: { cwd: subdir }, requestHeader: () => undefined, snapshotEvents: () => [], deriveMessages: () => [] };
	assert.equal(handoffOptedOut(session), true, "a session opened below the project root sees the root's marker");
});

test("/handoff status names the opt-out marker; the same project without it does not", async () => {
	const plain = await project();
	const optedOut = await project({ optedOut: true });
	const config = HANDOFF_CONFIG();
	const host = {
		get: (name) => (name === "tokenMeter" ? { measure: () => ({ totalTokens: 51_234, surfaceTokens: 51_234 }) } : undefined),
		llm: { resolveModelInfo: async () => ({ context: { contextWindow: 400_000 } }) },
		logger: { info() {}, warn() {} },
	};
	const session = (root, id) => ({ id, header: { cwd: root }, requestHeader: () => undefined, snapshotEvents: () => [], deriveMessages: () => [] });

	const optedReceipt = await statusText(portsOf(host), session(optedOut, "session-status-marker"), config, new AbortController().signal);
	const plainReceipt = await statusText(portsOf(host), session(plain, "session-status-plain"), config, new AbortController().signal);
	assert.match(optedReceipt, new RegExp(`opted out for this project.*${HANDOFF_OPTOUT_FILE}`), "the receipt names the marker and the file that carries it");
	assert.doesNotMatch(plainReceipt, /opted out for this project/, "a project without the marker gets no such line");
	assert.match(plainReceipt, /^Auto handoff ON/, "the rest of the receipt is unaffected");
});

test("manual /handoff now still works in an opted-out project", async () => {
	const root = await project({ optedOut: true });
	const childId = "session-optout-manual-child";
	const state = { seeded: 0 };
	const ctx = {
		get: (name) => {
			if (name === "sessionController") return { create: async () => ({ sessionId: childId }), rename: async (request) => ({ title: request.title }), cancel: async () => undefined };
			if (name === "agents") return { get: (id) => (id === childId ? { followup: () => { state.seeded += 1; } } : undefined) };
			return undefined;
		},
		logger: { info() {}, warn() {} },
	};
	const messages = [
		{ role: "user", source: { kind: "user" }, content: [{ type: "text", text: "第一步" }] },
		{ role: "user", source: { kind: "user" }, content: [{ type: "text", text: "第二步" }] },
	];
	const session = { id: "session-optout-manual-parent", header: { cwd: root }, requestHeader: () => undefined, ...sessionViews(messages) };
	assert.equal(handoffOptedOut(session), true, "the fixture is opted out");
	const reply = await runManual(portsOf(ctx), session, HANDOFF_CONFIG(), new AbortController().signal);
	assert.equal(reply.kind, "success", "manual handoff is not gated by the automatic opt-out");
	assert.equal(state.seeded, 1, "the continuation was seeded");
});
