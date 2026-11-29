// The contract's named views, pinned at the adapter seam.
//
// A view is a method on `host.services`; which service name backs it is the adapter's mapping, and a
// second harness supplies the object instead. The denominator matters: adding a view to `HostServices`
// without a row below would otherwise pass, because nothing reads the new method yet.
import assert from "node:assert/strict";
import test from "node:test";

import { hostServicesOf } from "../lib/host/dsh/services.js";

const TABLE = {
	workspaceRegistry: { kind: "workspaceRegistry" },
	permissionPresets: { kind: "permissionPresets" },
	sessions: { kind: "sessions" },
	agents: { kind: "agents" },
	settings: { kind: "settings" },
	tokenMeter: { kind: "tokenMeter" },
	sessionController: { kind: "sessionController" },
	subagents: { kind: "subagents" },
	sessionTitle: { kind: "sessionTitle" },
	conversation: { kind: "conversation" },
	sessionProjections: { kind: "sessionProjections" },
};

const registry = { get: (name) => TABLE[name] };

test("every named view reads its own service name", () => {
	const services = hostServicesOf(registry);
	const rows = [
		["workspaceRegistry", "workspaceRegistry"],
		["permissionPresets", "permissionPresets"],
		["liveSessions", "sessions"],
		["seedAgents", "agents"],
		["settings", "settings"],
		["tokenMeter", "tokenMeter"],
		["sessionController", "sessionController"],
		["subagents", "subagents"],
		["agents", "agents"],
		["sessionTitle", "sessionTitle"],
		["watchSessions", "sessions"],
		["watchConversation", "conversation"],
	];
	assert.equal(Object.keys(services).length, rows.length + 1, "HostServices gained or lost a view without a row here");
	for (const [view, service] of rows) {
		assert.equal(services[view](), TABLE[service], `${view}() did not read ${service}`);
	}
	// `projections` is the one view the adapter translates rather than returns: the contract's key
	// vocabulary must not leak the host's key names, so the call yields a wrapper.
	const projections = services.projections();
	assert.equal(typeof projections?.snapshot, "function", "projections() must build the translated face");
});

test("projections() keeps the translation seam, not the host object", () => {
	const host = {
		snapshot: (session, keys) => ({ values: { contextBreakdown: { systemTokens: 1, toolsTokens: 2 } } }),
	};
	const services = hostServicesOf({ get: (name) => (name === "sessionProjections" ? host : undefined) });
	const translated = services.projections();
	assert.notEqual(translated, host, "the host object must not be handed to a core");
	assert.deepEqual(translated.snapshot({ id: "s" }, ["contextBreakdown"]).values, {
		contextBreakdown: { systemTokens: 1, toolsTokens: 2 },
	});
});

test("a profile that ships no service answers undefined, never a fake", () => {
	const services = hostServicesOf({ get: () => undefined });
	for (const view of ["workspaceRegistry", "liveSessions", "settings", "projections"]) {
		assert.equal(services[view](), undefined);
	}
});
