/**
 * The optional Timeline task-tree carry in a handoff seed.
 *
 * Timeline is experimental and never imported; these tests pin the wire-view parsing, the bounded
 * text rendering, the language variants, the handoffArtifacts wiring and the fail-open host read.
 */

import assert from "node:assert/strict";
import { mkdtemp, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { handoffArtifacts, performHandoff } from "../lib/project-handoff/perform.js";
import { SCAFFOLDING } from "../lib/project-handoff/language.js";
import { continuation } from "../lib/project-handoff/summary.js";
import {
	TIMELINE_CARRY_MAX_CHARS,
	TIMELINE_CARRY_MAX_TASKS,
	handoffTimelineTrees,
	renderTimelineCarry,
	timelineTreesFromProjection,
} from "../lib/project-handoff/timeline.js";
import { DEFAULT_CONFIG } from "../lib/shared/config.js";
import { sessionViews } from "./session-views.mjs";
import { portsOf } from "./host-ports.mjs";

const ARCHIVE = { log: "logs/session-parent/session.jsonl", index: "logs/INDEX.md" };

function task(overrides) {
	return {
		id: "root",
		parent: null,
		title: "Root task",
		description: "",
		note: "",
		status: "active",
		...overrides,
	};
}

function wireView() {
	return {
		activeTreeId: "tree-b",
		trees: [
			{
				id: "tree-a",
				title: "Older tree",
				description: "old work",
				tasks: [task({ id: "old", title: "Old task", status: "done" })],
			},
			{
				id: "tree-b",
				title: "Current tree",
				description: "current work",
				tasks: [
					task({ id: "root", title: "Root task", status: "active", note: "in progress" }),
					task({ id: "child", parent: "root", title: "Child task", status: "pending" }),
					task({ id: "gone", parent: "root", title: "Retired task", status: "retired" }),
					task({ id: "orphan", parent: "gone", title: "Orphan task", status: "pending" }),
				],
			},
		],
	};
}

test("the handoff seed carries Timeline task trees as text and tells the child to recreate them", () => {
	const trees = timelineTreesFromProjection(wireView());
	assert.equal(trees[0].title, "Current tree", "the active tree is listed first");
	assert.deepEqual(trees[0].tasks.map((item) => item.id), ["root", "child", "orphan"], "retired tasks are dropped");
	assert.equal(trees[0].tasks.find((item) => item.id === "orphan").parent, null, "an orphaned child becomes a root");

	for (const language of ["en", "zh"]) {
		const prompt = continuation("session-parent", "", "tail", ARCHIVE, language, undefined, undefined, false, undefined, trees);
		assert.ok(prompt.includes(SCAFFOLDING[language].continuationTimelineHeading), `${language} seed has the Timeline heading`);
		assert.ok(prompt.includes(SCAFFOLDING[language].continuationTimelineGuidance), `${language} seed tells the child to recreate`);
		assert.match(prompt, /- \[active\] root: Root task — note: in progress/);
		assert.match(prompt, /- \[pending\] child \(parent: root\): Child task/);
		assert.match(prompt, /- \[pending\] orphan: Orphan task/);
		assert.ok(!prompt.includes("Retired task"), "a retired task is not carried back into the plan");
	}
});

test("handoffArtifacts forwards Timeline trees into the child prompt only", () => {
	const session = {
		id: "session-parent",
		header: { cwd: "/project", createdAt: 0 },
		...sessionViews([{ role: "user", source: { kind: "user" }, content: [{ type: "text", text: "continue" }] }]),
	};
	const trees = timelineTreesFromProjection(wireView());
	const args = {
		session,
		config: { ...DEFAULT_CONFIG, handoffPendingQuestion: "wait" },
		language: "en",
		fileOperations: "",
		archive: ARCHIVE,
		pointers: { log: "/project/logs/session-parent/session.jsonl", index: "/project/logs/INDEX.md" },
		tail: "## user\ncontinue",
	};
	const withTrees = handoffArtifacts({ ...args, timelineTrees: trees });
	assert.ok(withTrees.prompt.includes("Current tree"), "the seed receives the task trees");
	assert.ok(!withTrees.document.includes("Current tree"), "HANDOFF.md stays mechanical");
	const withoutTrees = handoffArtifacts(args);
	assert.ok(!withoutTrees.prompt.includes(SCAFFOLDING.en.continuationTimelineHeading), "no trees, no Timeline section");
});

test("a missing, unregistered or throwing Timeline projection carries nothing and does not fail", () => {
	assert.deepEqual(timelineTreesFromProjection(undefined), []);
	assert.deepEqual(timelineTreesFromProjection({ trees: "not an array" }), []);
	assert.deepEqual(timelineTreesFromProjection({ trees: [null, { title: "", tasks: [] }] }), []);

	const noProjection = { log: { warn() {} }, services: { projections: () => undefined } };
	assert.deepEqual(handoffTimelineTrees(noProjection, { id: "s" }), []);

	const warnings = [];
	const throwing = {
		log: { warn: (...args) => warnings.push(args) },
		services: { projections: () => ({ snapshot: () => { throw new Error("projection unavailable"); } }) },
	};
	assert.deepEqual(handoffTimelineTrees(throwing, { id: "s" }), [], "a projection failure fails open");
	assert.equal(warnings.length, 1, "the failure is logged, not silent");

	const empty = {
		log: { warn() {} },
		services: { projections: () => ({ snapshot: () => ({ values: {} }) }) },
	};
	assert.deepEqual(handoffTimelineTrees(empty, { id: "s" }), [], "a profile without the plugin yields no trees");
});

test("the Timeline seed carry is bounded and reports how many tasks it omitted", () => {
	const many = Array.from({ length: TIMELINE_CARRY_MAX_TASKS + 10 }, (_, index) =>
		task({ id: `t${index}`, title: `Task ${index}`, status: "pending" }));
	const toCount = timelineTreesFromProjection({ trees: [{ title: "Big", tasks: many }] });
	const rendered = renderTimelineCarry(toCount, "en");
	assert.ok(rendered.includes(SCAFFOLDING.en.continuationTimelineTruncated(10)), "the omitted task count is stated");

	const long = Array.from({ length: 50 }, (_, index) =>
		task({ id: `long${index}`, title: "x".repeat(120), note: "y".repeat(120), status: "pending" }));
	const longTrees = timelineTreesFromProjection({ trees: [{ title: "Long", tasks: long }] });
	const clipped = renderTimelineCarry(longTrees, "en");
	assert.ok(clipped.includes("more task(s) omitted"), "the char cap also reports what it omitted");
	assert.ok(clipped.length <= TIMELINE_CARRY_MAX_CHARS + 300, "the Timeline section stays near its char cap");
});

test("performHandoff reads the Timeline projection and seeds the task-tree summary", async () => {
	const root = await realpath(await mkdtemp(path.join(tmpdir(), "dsh-handoff-timeline-")));
	const seeded = [];
	const warnings = [];
	const ctx = {
		get: (name) => {
			if (name === "sessionController") {
				return {
					create: async () => ({ sessionId: "session-child-0001" }),
					rename: async (request) => ({ title: request.title }),
					cancel: async () => {},
				};
			}
			if (name === "agents") {
				return {
					get: (id) => id === "session-child-0001" ? { followup: (message) => seeded.push(message) } : undefined,
				};
			}
			if (name === "sessionProjections") {
				return { snapshot: (_session, keys) => ({ values: keys.includes("timeline") ? { timeline: wireView() } : {} }) };
			}
			return undefined;
		},
		logger: { info: () => {}, warn: (...args) => warnings.push(args) },
	};
	const session = {
		id: "session-parent-0001",
		header: { cwd: root, createdAt: 0 },
		...sessionViews([{ role: "user", source: { kind: "user" }, content: [{ type: "text", text: "继续" }] }]),
	};
	const split = {
		older: "较早的对话",
		tail: "## user\n继续",
		tailMessages: 1,
		olderMessages: 5,
		languageMessages: [{ role: "user", sourceKind: "user", text: "继续" }],
		trimmedTail: false,
	};
	await performHandoff(portsOf(ctx), session, DEFAULT_CONFIG, "manual", undefined, split);
	assert.equal(seeded.length, 1, "the child was seeded once");
	const seed = seeded[0].content.map((block) => block.text ?? "").join("");
	assert.ok(seed.includes("Current tree"), "performHandoff read the parent's Timeline projection");
	assert.ok(seed.includes("timeline_tree"), "the seed tells the child to recreate the tree");
	assert.deepEqual(warnings, [], "a healthy projection logs nothing");
});
