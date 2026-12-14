// Verifies claims workspace boundaries and attribution navigation using synthetic data.
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	type AttributionRecord,
	confinedPath,
	parseAttribution,
	readAttributions,
} from "../examples/extensions/miimansa-claims/attribution.ts";
import miimansaClaims from "../examples/extensions/miimansa-claims/index.ts";
import { createPathAutocomplete } from "../examples/extensions/miimansa-claims/path-input.ts";
import { replayArtifacts } from "../examples/extensions/miimansa-claims/replay.ts";
import { startViewer } from "../examples/extensions/miimansa-claims/viewer.ts";
import {
	type ClaimsWorkspace,
	inspectWorkspace,
	loadWorkspace,
	parseWorkspace,
	readApids,
	saveWorkspace,
	workspacePath,
} from "../examples/extensions/miimansa-claims/workspace.ts";
import type { ExtensionAPI, ExtensionContext } from "../src/core/extensions/types.ts";

let directory: string;
let workspace: ClaimsWorkspace;

beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), "miimansa-claims-"));
	workspace = {
		schemaVersion: 2,
		name: "Synthetic pilot",
		apidsFile: join(directory, "apids.txt"),
		roots: {
			raw: join(directory, "raw"),
			redacted: join(directory, "redacted"),
			preprocessing: join(directory, "ocr"),
			classification: join(directory, "classification"),
			extraction: join(directory, "extraction"),
			checks: join(directory, "checks"),
			evaluations: join(directory, "eval"),
			attributions: join(directory, "attributions"),
		},
	};
	await Promise.all(Object.values(workspace.roots).map((path) => mkdir(path)));
	await writeFile(workspace.apidsFile, "# synthetic cohort\nAP_SYNTH_001\nAP_SYNTH_002\n");
	await writeFile(
		join(workspace.roots.evaluations, "findings.json"),
		JSON.stringify([{ apid: "AP_SYNTH_001", review_id: "review-1" }]),
	);
});

afterEach(async () => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	await rm(directory, { recursive: true, force: true });
});

function record(): AttributionRecord {
	return {
		schema_version: "1.0.0",
		attribution_id: "synthetic-extraction",
		state: "probable",
		disposition: "suspected_error",
		basis: "synthetic_replay",
		subject: {
			apid: "AP_SYNTH_001",
			check_code: "synthetic.check",
			assertion: "Synthetic field omission",
			review_id: "review-1",
			evaluation_id: "eval-1",
			engine_run_id: "engine-1",
			finding_id: "finding-1",
		},
		origin_classes: ["production_defect"],
		earliest_error: {
			breakpoint_id: "B14",
			assertion: "Field omitted",
			input_evidence_ids: ["S1"],
			output_evidence_ids: ["S1"],
			contract_evidence_ids: ["S1"],
			prior_boundary_status: "unknown",
			root_cause_ceiling: "Synthetic boundary only",
		},
		causes: [
			{
				id: "C1",
				breakpoint_id: "B14",
				role: "earliest_demonstrated",
				origin_class: "production_defect",
				claim: "Synthetic omission",
				evidence_ids: ["S1"],
				demonstrated: false,
			},
		],
		effects: [{ from: "B14", to: "B22", mechanism: "Missing operand", extent: "possible", evidence_ids: ["S1"] }],
		evidence: [
			{
				id: "S1",
				kind: "synthetic_replay",
				path: "/synthetic/source.json",
				sha256: null,
				availability: "referenced_not_available",
				locator: "field",
				claim: "Synthetic evidence",
			},
		],
		gaps: [{ artifact_or_link: "Historical input", impact: "Cannot confirm", closure: "Capture exact input" }],
		alternative_hypotheses: [],
		limitations: ["Synthetic fixture"],
		production_outcome: "fail",
		independent_rule_outcome: null,
		explanation_error: null,
		next_action: "Inspect source",
	};
}

describe("claims workspace", () => {
	it("restores claims data without registering a provider or changing Pi's model", async () => {
		await saveWorkspace(directory, workspace);
		const api = {
			on: vi.fn<(event: string, handler: (event: unknown, ctx: ExtensionContext) => Promise<unknown>) => void>(),
			registerCommand: vi.fn(),
			registerTool: vi.fn(),
			registerProvider: vi.fn(),
			setModel: vi.fn(),
		};
		// Only extension registration and the noninteractive startup path are exercised by this host stub.
		miimansaClaims(api as unknown as ExtensionAPI);
		const start = api.on.mock.calls.find(([event]) => event === "session_start");
		if (!start) throw new Error("Expected startup handler");
		const status = vi.fn();
		const notify = vi.fn();
		// Unused UI and host capabilities are deliberately omitted from the test context.
		const ctx = { cwd: directory, mode: "json", ui: { setStatus: status, notify } } as unknown as ExtensionContext;
		await start[1]({}, ctx);
		expect(status).toHaveBeenCalledWith("miimansa-claims", `Claims: ${workspace.name}`);
		expect(notify).not.toHaveBeenCalled();
		expect(api.registerProvider).not.toHaveBeenCalled();
		expect(api.setModel).not.toHaveBeenCalled();
	});

	it("accepts an omitted attribution location and does not inspect the working directory for records", async () => {
		workspace.roots.attributions = "";
		expect(parseWorkspace(workspace)).toBe(workspace);
		expect((await inspectWorkspace(workspace)).errors).toEqual([]);
		expect(await readAttributions("")).toEqual({ entries: [], errors: [] });
	});

	it("rejects relative roots, unknown fields and model configuration", () => {
		expect(parseWorkspace(workspace)).toBe(workspace);
		expect(() => parseWorkspace({ ...workspace, roots: { ...workspace.roots, raw: "relative" } })).toThrow(
			"absolute",
		);
		expect(() => parseWorkspace({ ...workspace, secret: "key" })).toThrow("Invalid");
		expect(() => parseWorkspace({ ...workspace, model: { id: "old-model" } })).toThrow("Invalid");
	});

	it("saves private configuration atomically and surfaces corrupt saved files", async () => {
		expect(await loadWorkspace(directory)).toBeUndefined();
		await saveWorkspace(directory, workspace);
		expect(await loadWorkspace(directory)).toEqual(workspace);
		expect((await stat(workspacePath(directory))).mode & 0o777).toBe(0o600);
		expect((await stat(join(directory, ".pi/miimansa"))).mode & 0o777).toBe(0o700);
		await writeFile(workspacePath(directory), "broken");
		await expect(loadWorkspace(directory)).rejects.toThrow();
	});

	it("rejects duplicate APIDs and traversal identities", async () => {
		await writeFile(workspace.apidsFile, "AP_SYNTH_001\nAP_SYNTH_001\n");
		await expect(readApids(workspace.apidsFile)).rejects.toThrow("duplicate");
		await writeFile(workspace.apidsFile, "AP/../../secret\n");
		await expect(readApids(workspace.apidsFile)).rejects.toThrow("without paths");
	});

	it("reports partial raw/redacted and stage coverage without converting gaps to success", async () => {
		await mkdir(join(workspace.roots.raw, "AP_SYNTH_001"));
		await mkdir(join(workspace.roots.redacted, "AP_SYNTH_002"));
		await writeFile(join(workspace.roots.classification, "AP_SYNTH_001.json"), "{}");
		const report = await inspectWorkspace(workspace);
		expect(report.errors).toEqual([]);
		expect(report.coverage[0].available).toContain("raw");
		expect(report.coverage[0].gaps).toContain("redacted");
		expect(report.coverage[1].gaps).toContain("raw");
		expect(report.coverage[0].available).toContain("evaluations");
		expect(report.coverage[1].gaps).toContain("evaluations");
	});

	it("reports malformed eval exports instead of treating them as an empty reviewed cohort", async () => {
		await writeFile(join(workspace.roots.evaluations, "findings.json"), JSON.stringify([{ apid: "AP_SYNTH_001" }]));
		const report = await inspectWorkspace(workspace);
		expect(report.errors).toEqual(["Evaluation export: Invalid findings.json in evaluation export."]);
		expect(report.coverage.every((row) => row.gaps.includes("evaluations"))).toBe(true);
	});

	it("loads and inspects a data-only workspace without contacting a model provider", async () => {
		const fetch = vi.spyOn(globalThis, "fetch");
		await saveWorkspace(directory, workspace);
		const loaded = await loadWorkspace(directory);
		expect(loaded).toEqual(workspace);
		if (!loaded) throw new Error("Expected saved workspace");
		expect((await inspectWorkspace(loaded)).errors).toEqual([]);
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe("claims path completion", () => {
	it("completes a whole path containing spaces and preserves the directory slash", async () => {
		await mkdir(join(workspace.roots.raw, "Medical Claims"));
		const provider = createPathAutocomplete(directory);
		const prefix = `${workspace.roots.raw}/Med`;
		const result = await provider.getSuggestions([prefix], 0, prefix.length, {
			signal: new AbortController().signal,
			force: false,
		});
		expect(result?.items).toEqual([{ value: "Medical Claims/", label: "Medical Claims/", description: "Folder" }]);
		if (!result) throw new Error("Expected path suggestions");
		expect(result.prefix).toBe("Med");
		const completed = provider.applyCompletion([prefix], 0, prefix.length, result.items[0], result.prefix);
		expect(completed.lines).toEqual([`${workspace.roots.raw}/Medical Claims/`]);
		expect(completed.cursorCol).toBe(completed.lines[0].length);
		await writeFile(join(workspace.roots.raw, "Medical Claims", "apids.txt"), "AP_SYNTH_001\n");
		const filePrefix = `${completed.lines[0]}api`;
		const files = await provider.getSuggestions([filePrefix], 0, filePrefix.length, {
			signal: new AbortController().signal,
			force: true,
		});
		expect(files?.items[0].value).toBe("apids.txt");
	});

	it("completes symlinked directories and returns no suggestions for missing or cancelled requests", async () => {
		await symlink(workspace.roots.redacted, join(workspace.roots.raw, "linked"));
		const provider = createPathAutocomplete(directory);
		const prefix = `${workspace.roots.raw}/lin`;
		const controller = new AbortController();
		const found = await provider.getSuggestions([prefix], 0, prefix.length, {
			signal: controller.signal,
			force: true,
		});
		expect(found?.items[0].value).toBe("linked/");
		controller.abort();
		expect(
			await provider.getSuggestions([prefix], 0, prefix.length, { signal: controller.signal, force: true }),
		).toBeNull();
		const missing = `${directory}/missing/`;
		expect(
			await provider.getSuggestions([missing], 0, missing.length, {
				signal: new AbortController().signal,
				force: true,
			}),
		).toBeNull();
	});
});

describe("attribution navigation", () => {
	it("preserves recorded uncertainty and keeps evaluator errors separate", () => {
		const value = record();
		expect(parseAttribution(value).state).toBe("probable");
		value.origin_classes = ["evaluator_error"];
		value.earliest_error = null;
		value.causes = [];
		value.effects = [
			{ from: "E03", to: "E04", extent: "possible", evidence_ids: ["S1"], mechanism: "Observer omission" },
		];
		expect(parseAttribution(value).origin_classes).toEqual(["evaluator_error"]);
		value.effects[0].to = "B22";
		expect(() => parseAttribution(value)).toThrow("evaluation cannot cause production");
	});

	it("rejects broken evidence references and duplicate evidence identities", () => {
		const value = record();
		value.effects[0].evidence_ids = ["missing"];
		expect(() => parseAttribution(value)).toThrow("missing evidence");
		value.evidence.push(value.evidence[0]);
		expect(() => parseAttribution(value)).toThrow("Duplicate");
	});

	it("loads nested records, reports malformed records and does not follow symlink escapes", async () => {
		const root = workspace.roots.attributions;
		await mkdir(join(root, "review-1"));
		const path = join(root, "review-1/attribution.json");
		await writeFile(path, JSON.stringify(record()));
		await writeFile(join(root, "bad.json"), JSON.stringify({ attribution_id: "bad" }));
		await symlink(workspace.roots.raw, join(root, "outside"));
		const collection = await readAttributions(root);
		expect(collection.entries).toHaveLength(1);
		expect(collection.entries[0].sha256).toMatch(/^[a-f0-9]{64}$/);
		expect(collection.errors).toHaveLength(1);
		await expect(confinedPath(root, "../apids.txt")).rejects.toThrow("escapes");
	});
});

describe("local attribution viewer", () => {
	it("loads only valid companions bound to the selected attribution bytes", async () => {
		const value = record();
		const raw = JSON.stringify(value);
		const other = JSON.stringify({ ...value, disposition: "other revision" });
		const root = workspace.roots.attributions;
		await writeFile(join(root, "record.json"), raw);
		await writeFile(join(root, "other.json"), other);
		const artifact = (root_id: string, path: string, digit: string) => ({ root_id, path, sha256: digit.repeat(64) });
		const original = artifact("frozen", "bill.json", "a");
		const replacement = artifact("corrected", "bill.json", "b");
		const output = artifact("replay", "output.json", "c");
		const planned = {
			schema_version: "1.0.0",
			replay_record_id: "01-plan",
			status: "planned",
			attribution: { id: value.attribution_id, sha256: createHash("sha256").update(raw).digest("hex") },
			correction: {
				breakpoint_id: "B14",
				scope: "Correct synthetic bill input",
				original_run_id: "original",
				original,
				replacement,
			},
			pins: [{ component: "checks", code_revision: "a".repeat(40), config: original, policy: original }],
			gaps: [],
		};
		const executed = {
			...planned,
			replay_record_id: "02-run",
			status: "executed",
			run: { id: "isolated", output_root_id: "replay", manifest: artifact("replay", "manifest.json", "d") },
			boundary_output: {
				baseline: { run_id: "original", artifact: original },
				replay: { artifact: output },
				outcome: "changed",
				observation: "The replay produced a different bill total.",
			},
			downstream: [],
			controls: [],
		};
		const viewer = await startViewer(workspace);
		try {
			const url = (path: string) =>
				`${viewer.url}api/replay-companions?${new URLSearchParams({ attribution: path })}`;
			expect(await (await fetch(url("record.json"))).json()).toEqual({ records: [], errors: [] });
			const folder = join(root, "record.json.replays");
			await mkdir(folder);
			await writeFile(join(folder, "plan.replay"), JSON.stringify(planned));
			await writeFile(join(folder, "run.replay"), JSON.stringify(executed));
			await writeFile(join(folder, "broken.replay"), "{");
			await symlink(join(folder, "run.replay"), join(folder, "link.replay"));
			expect(await (await fetch(url("record.json"))).json()).toEqual({
				records: [planned, executed],
				errors: expect.arrayContaining([
					"broken.replay: Invalid replay companion JSON.",
					"link.replay: Replay companion must be a regular file.",
				]),
			});
			expect(await (await fetch(url("other.json"))).json()).toEqual({ records: [], errors: [] });
			await writeFile(join(folder, "duplicate.replay"), JSON.stringify(planned));
			expect(await (await fetch(url("record.json"))).json()).toMatchObject({ records: [executed] });
			await writeFile(join(root, "record.json"), other);
			expect(await (await fetch(url("record.json"))).json()).toMatchObject({
				records: [],
				errors: expect.arrayContaining([expect.stringContaining("does not match attribution ID and file hash")]),
			});
			expect((await fetch(url("../record.json"))).status).toBe(404);
		} finally {
			await viewer.close();
		}
	});
	it("replays only inventoried claim files and recorded evidence, including OCR and splitting outputs", async () => {
		const apid = "AP_SYNTH_001";
		await mkdir(join(workspace.roots.raw, apid));
		await writeFile(join(workspace.roots.raw, apid, "card.png"), "synthetic-image");
		await mkdir(join(workspace.roots.preprocessing, "ocr", apid), { recursive: true });
		await writeFile(join(workspace.roots.preprocessing, "ocr", apid, "card.png.md"), "Health card and Aadhaar");
		await mkdir(join(workspace.roots.preprocessing, "output/handoff/by_apid", apid), { recursive: true });
		await writeFile(
			join(workspace.roots.preprocessing, "output/handoff/by_apid", apid, "aadhar_health_split.json"),
			"{}",
		);
		await writeFile(join(workspace.roots.classification, `${apid}.json`), '{"type":"health_card"}');
		await writeFile(join(workspace.roots.raw, "unrelated.txt"), "not claim evidence");
		await symlink(workspace.apidsFile, join(workspace.roots.raw, apid, "escape.txt"));
		const value = record();
		value.evidence[0].path = join(workspace.roots.classification, `${apid}.json`);
		await writeFile(join(workspace.roots.attributions, "record.json"), JSON.stringify(value));
		const replay = await replayArtifacts(workspace, value);
		expect(replay.artifacts).toHaveLength(4);
		expect(replay.artifacts.find((item) => item.stage === "classification")?.evidenceIds).toEqual(["S1"]);
		expect(replay.artifacts.some((item) => item.path.endsWith("aadhar_health_split.json"))).toBe(true);
		const viewer = await startViewer(workspace);
		try {
			const params = new URLSearchParams({ attribution: "record.json" });
			const inventory = await fetch(`${viewer.url}api/replay?${params}`);
			expect(await inventory.json()).toEqual(replay);
			const image = replay.artifacts.find((item) => item.media === "image/png");
			if (!image) throw new Error("Expected image");
			params.set("id", image.id);
			const preview = await fetch(`${viewer.url}api/artifact?${params}`);
			expect(preview.headers.get("content-type")).toBe("image/png");
			expect(await preview.text()).toBe("synthetic-image");
			params.set("id", "../../apids.txt");
			expect((await fetch(`${viewer.url}api/artifact?${params}`)).status).toBe(404);
			params.set("attribution", "../record.json");
			expect((await fetch(`${viewer.url}api/replay?${params}`)).status).toBe(404);
		} finally {
			await viewer.close();
		}
	});

	it("does not inventory a record outside the cohort or treat a shared extraction root as check inputs", async () => {
		const value = record();
		value.subject.apid = "AP_OUTSIDE";
		expect((await replayArtifacts(workspace, value)).artifacts).toEqual([]);
		value.subject.apid = "AP_SYNTH_001";
		workspace.roots.checks = workspace.roots.extraction;
		await writeFile(join(workspace.roots.extraction, "AP_SYNTH_001.json"), "{}");
		expect((await replayArtifacts(workspace, value)).artifacts.map((item) => item.stage)).toEqual(["extraction"]);
	});

	it("serves only session-scoped read-only assets and APIs, with no arbitrary evidence route", async () => {
		await writeFile(join(workspace.roots.attributions, "record.json"), JSON.stringify(record()));
		const viewer = await startViewer(workspace);
		try {
			expect(new URL(viewer.url).hostname).toBe("0.0.0.0");
			const response = await fetch(viewer.url);
			expect(await response.text()).toContain("Miimansa-Pi");
			expect(response.headers.get("cache-control")).toBe("no-store");
			const workspaceResponse = await fetch(`${viewer.url}api/workspace`);
			expect(await workspaceResponse.json()).toEqual({
				name: workspace.name,
				report: await inspectWorkspace(workspace),
			});
			const data = await fetch(`${viewer.url}api/attributions`);
			expect((await data.json()).entries).toHaveLength(1);
			expect((await fetch(new URL("/api/attributions", viewer.url))).status).toBe(404);
			expect((await fetch(`${viewer.url}api/attributions`, { method: "POST" })).status).toBe(404);
			expect((await fetch(`${viewer.url}files?path=/etc/passwd`)).status).toBe(404);
			const wrongHost = await new Promise<number | undefined>((resolve, reject) => {
				const req = request(
					`${viewer.url}api/attributions`,
					{ headers: { Host: "attacker.invalid" } },
					(response) => {
						response.resume();
						resolve(response.statusCode);
					},
				);
				req.on("error", reject);
				req.end();
			});
			expect(wrongHost).toBe(421);
			const machineHost = await new Promise<number | undefined>((resolve, reject) => {
				const req = request(
					`${viewer.url}api/attributions`,
					{ headers: { Host: `${hostname()}:${new URL(viewer.url).port}` } },
					(response) => {
						response.resume();
						resolve(response.statusCode);
					},
				);
				req.on("error", reject);
				req.end();
			});
			expect(machineHost).toBe(200);
			const script = await fetch(`${viewer.url}app.js`);
			expect(script.status).toBe(200);
			const portfolio = await fetch(`${viewer.url}portfolio.js`);
			expect(portfolio.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
			expect(await portfolio.text()).toContain("rankPortfolio");
		} finally {
			await viewer.close();
		}
		expect(await readFile(join(workspace.roots.attributions, "record.json"), "utf8")).toContain(
			"synthetic-extraction",
		);
	});

	it("explains missing session paths, redirects a missing trailing slash and prints usable access links", async () => {
		const viewer = await startViewer(workspace);
		try {
			const root = await fetch(new URL("/", viewer.url));
			expect(root.status).toBe(200);
			const instructions = await root.text();
			expect(instructions).toContain("complete session link");
			expect(instructions).not.toContain(new URL(viewer.url).pathname);
			const withoutSlash = viewer.url.slice(0, -1);
			const redirect = await fetch(withoutSlash, { redirect: "manual" });
			expect(redirect.status).toBe(308);
			expect(redirect.headers.get("location")).toBe(new URL(viewer.url).pathname);
			expect(await (await fetch(withoutSlash)).text()).toContain("Portfolio overview");
			expect(viewer.accessUrls.some((url) => new URL(url).hostname === "127.0.0.1")).toBe(true);
			expect(viewer.accessUrls.every((url) => new URL(url).hostname !== "0.0.0.0")).toBe(true);
			expect(viewer.accessUrls.every((url) => new URL(url).pathname === new URL(viewer.url).pathname)).toBe(true);
		} finally {
			await viewer.close();
		}
	});
});
