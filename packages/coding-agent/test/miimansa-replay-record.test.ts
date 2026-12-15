// Exercises frozen attribution binding and the distinction between proposed and observed replay.
import { createHash } from "node:crypto";
import { link, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AttributionEntry, AttributionRecord } from "../examples/extensions/miimansa-claims/attribution.ts";
import { verifyReplayArtifacts } from "../examples/extensions/miimansa-claims/replay-artifacts.ts";
import { parseReplayRecord, type ReplayRecord } from "../examples/extensions/miimansa-claims/replay-record.ts";
import { type RunCapture, verifyReplayRunBindings } from "../examples/extensions/miimansa-claims/replay-run-binding.ts";

const original = { root_id: "frozen", path: "inputs/extraction.json", sha256: "a".repeat(64) };
const replacement = { root_id: "corrections", path: "inputs/extraction.json", sha256: "b".repeat(64) };
const output = { root_id: "replay-output", path: "outputs/checks.json", sha256: "c".repeat(64) };

function attribution(breakpoint = "B14", demonstrated = true): AttributionEntry {
	const record: AttributionRecord = {
		schema_version: "1.0.0",
		attribution_id: "attribution-1",
		state: "probable",
		disposition: "suspected_error",
		basis: "synthetic",
		subject: {
			apid: "AP_SYNTH_001",
			check_code: "synthetic.check",
			assertion: "Wrong quantity",
			review_id: "review-1",
			evaluation_id: "evaluation-1",
			engine_run_id: "frozen-run",
			finding_id: "finding-1",
		},
		origin_classes: [],
		earliest_error: null,
		causes: [
			{
				id: "C1",
				breakpoint_id: breakpoint,
				role: "contributing_cause",
				origin_class: "production_defect",
				claim: "Synthetic error",
				evidence_ids: [],
				demonstrated,
			},
		],
		effects: [],
		evidence: [],
		gaps: [],
		alternative_hypotheses: [],
		limitations: [],
		production_outcome: null,
		independent_rule_outcome: null,
		explanation_error: null,
		next_action: "Compare downstream behavior",
	};
	return {
		path: "attribution-1.json",
		sha256: createHash("sha256").update(JSON.stringify(record)).digest("hex"),
		record,
	};
}

function plan(entry: AttributionEntry): Extract<ReplayRecord, { status: "planned" }> {
	return {
		schema_version: "1.0.0",
		replay_record_id: "replay-record-1",
		status: "planned",
		attribution: { id: entry.record.attribution_id, sha256: entry.sha256 },
		correction: {
			breakpoint_id: "B14",
			scope: "Replace only the frozen quantity input",
			original_run_id: "frozen-run",
			original: { ...original },
			replacement: { ...replacement },
		},
		pins: [
			{
				component: "checks",
				code_revision: "8".repeat(40),
				config: { root_id: "frozen", path: "config.json", sha256: "9".repeat(64) },
				policy: { root_id: "frozen", path: "policy.json", sha256: "0".repeat(64) },
			},
		],
		gaps: [
			{
				artifact_or_link: "Historical consumer binding",
				impact: "Replay does not prove historical consumption",
				closure: "Recover the historical run manifest",
			},
		],
	};
}

function execution(entry: AttributionEntry): Extract<ReplayRecord, { status: "executed" }> {
	const boundary = {
		baseline: { run_id: "frozen-run", artifact: { ...original }, locator: "/quantity" },
		replay: { artifact: { ...output }, locator: "/quantity" },
		outcome: "changed" as const,
		observation: "Quantity changed from 1 to 2.",
	};
	return {
		...plan(entry),
		status: "executed",
		run: { id: "replay-run", output_root_id: output.root_id, manifest: { ...output, path: "manifest.json" } },
		boundary_output: boundary,
		downstream: [{ ...boundary, breakpoint_id: "B22", observation: "The check no longer flags the quantity." }],
		controls: [
			{ ...boundary, breakpoint_id: "B22", outcome: "regression", observation: "An unrelated check gained a flag." },
		],
	};
}

const entry = attribution();

describe("correction/replay record", () => {
	it("retains scoped observations, regressions and unresolved provenance independently", () => {
		const record = execution(entry);
		expect(parseReplayRecord(record, entry)).toMatchObject({
			status: "executed",
			boundary_output: { replay: { locator: "/quantity" }, outcome: "changed" },
			downstream: [{ breakpoint_id: "B22" }],
			controls: [{ outcome: "regression" }],
			gaps: [{ artifact_or_link: "Historical consumer binding" }],
		});
	});

	it("does not treat a proposal as an execution or accept a partial result", () => {
		const proposal = plan(entry);
		expect(parseReplayRecord(proposal, entry).status).toBe("planned");
		expect(() => parseReplayRecord({ ...proposal, run: execution(entry).run }, entry)).toThrow("Invalid");
		expect(() => parseReplayRecord({ ...proposal, status: "executed" }, entry)).toThrow("Invalid");
		expect(() => parseReplayRecord({ ...proposal, schema_version: "2.0.0" }, entry)).toThrow("Invalid");
	});

	it("rejects another attribution ID or different file bytes under the same ID", () => {
		const proposal = plan(entry);
		expect(() =>
			parseReplayRecord({ ...proposal, attribution: { ...proposal.attribution, id: "other" } }, entry),
		).toThrow("ID and file hash");
		const edited = {
			...entry,
			sha256: createHash("sha256")
				.update(`${JSON.stringify(entry.record)}\n`)
				.digest("hex"),
		};
		expect(() => parseReplayRecord(proposal, edited)).toThrow("ID and file hash");
	});

	it("does not treat a candidate cause as a demonstrated correction target", () => {
		const candidate = attribution("B14", false);
		expect(() => parseReplayRecord(plan(candidate), candidate)).toThrow("demonstrated attribution breakpoint");
	});

	it.each([
		"../escape.json",
		"inputs/../escape.json",
		"inputs/..",
		"/absolute.json",
		"C:\\absolute.json",
		"inputs//extraction.json",
		"inputs/a.json\n",
	])("rejects a noncanonical artifact location %j", (path) => {
		const proposal = plan(entry);
		proposal.correction.replacement.path = path;
		expect(() => parseReplayRecord(proposal, entry)).toThrow("Invalid");
	});

	it("rejects overwriting an original and substituting identical bytes", () => {
		const proposal = plan(entry);
		proposal.correction.replacement = { ...original, sha256: replacement.sha256 };
		expect(() => parseReplayRecord(proposal, entry)).toThrow("separate artifact location");
		proposal.correction.replacement = { ...replacement, sha256: original.sha256 };
		expect(() => parseReplayRecord(proposal, entry)).toThrow("different bytes");
	});

	it("requires unambiguous downstream pins and exact digests", () => {
		const proposal = plan(entry);
		proposal.pins.push({ ...proposal.pins[0], code_revision: "7".repeat(40) });
		expect(() => parseReplayRecord(proposal, entry)).toThrow("Duplicate replay pin");
		proposal.pins.pop();
		proposal.pins[0].code_revision = "main";
		expect(() => parseReplayRecord(proposal, entry)).toThrow("Invalid");
		proposal.pins[0].code_revision = "8".repeat(40);
		proposal.pins[0].policy.sha256 = "latest";
		expect(() => parseReplayRecord(proposal, entry)).toThrow("Invalid");
	});

	it("ties the boundary comparison to the original run and isolates replay artifacts", () => {
		const record = execution(entry);
		record.boundary_output.baseline.run_id = "different-frozen-run";
		expect(() => parseReplayRecord(record, entry)).toThrow("compare the original run");
		record.boundary_output.baseline.run_id = record.correction.original_run_id;
		record.run.id = record.correction.original_run_id;
		expect(() => parseReplayRecord(record, entry)).toThrow("distinct replay run");
		record.run.id = "replay-run";
		record.run.manifest = original;
		expect(() => parseReplayRecord(record, entry)).toThrow("separate output root");
		record.run.manifest = output;
		record.controls[0].replay = { artifact: original };
		expect(() => parseReplayRecord(record, entry)).toThrow("separate frozen baseline artifacts");
	});

	it("rejects a policy pin inside the replay output root", () => {
		const record = execution(entry);
		record.pins[0].policy = output;
		expect(() => parseReplayRecord(record, entry)).toThrow("Frozen config and policy pins");
	});

	it("allows evaluator replays without attributing earlier production effects to them", () => {
		const evaluator = attribution("E02");
		const record = execution(evaluator);
		record.correction.breakpoint_id = "E02";
		expect(() => parseReplayRecord(record, evaluator)).toThrow("follow the corrected breakpoint");
		record.downstream[0].breakpoint_id = "E03";
		expect(parseReplayRecord(record, evaluator).status).toBe("executed");
	});
});

describe("replay artifact verification", () => {
	let directory: string;
	let record: Extract<ReplayRecord, { status: "executed" }>;
	let roots: Map<string, string>;

	const pathFor = (artifact: ReplayRecord["correction"]["original"]) =>
		join(directory, artifact.root_id, artifact.path);

	beforeEach(async () => {
		directory = await realpath(await mkdtemp(join(tmpdir(), "replay-artifacts-")));
		record = execution(entry);
		record.boundary_output.baseline.artifact = record.correction.original;
		record.downstream[0].replay = {
			artifact: { ...output, path: "outputs/downstream.json" },
		};
		record.controls[0].baseline = {
			run_id: "control-original",
			artifact: { ...original, path: "inputs/control.json" },
		};
		record.controls[0].replay = {
			artifact: { ...output, path: "outputs/control.json" },
		};
		roots = new Map(["frozen", "corrections", output.root_id].map((id) => [id, join(directory, id)]));
		for (const artifact of [
			record.correction.original,
			record.correction.replacement,
			record.pins[0].config,
			record.pins[0].policy,
			record.run.manifest,
			record.boundary_output.replay.artifact,
			record.downstream[0].replay.artifact,
			record.controls[0].baseline.artifact,
			record.controls[0].replay.artifact,
		]) {
			const path = pathFor(artifact);
			const bytes = JSON.stringify({ source: artifact.root_id, artifact: artifact.path });
			await mkdir(dirname(path), { recursive: true });
			await writeFile(path, bytes);
			artifact.sha256 = createHash("sha256").update(bytes).digest("hex");
		}
	});

	afterEach(async () => {
		await rm(directory, { recursive: true, force: true });
	});

	it("resolves a plan without requiring a run or output directory", async () => {
		const proposal = { ...plan(entry), correction: record.correction, pins: record.pins };
		roots.delete(output.root_id);
		const resolved = await verifyReplayArtifacts(parseReplayRecord(proposal, entry), roots);
		expect(resolved.get(proposal.correction.replacement)).toBe(pathFor(proposal.correction.replacement));
		expect(resolved.get(proposal.pins[0].config)).toBe(pathFor(proposal.pins[0].config));
	});

	it("returns verified paths for executed observations and the manifest", async () => {
		const resolved = await verifyReplayArtifacts(parseReplayRecord(record, entry), roots);
		expect(resolved.get(record.run.manifest)).toBe(pathFor(record.run.manifest));
		expect(resolved.get(record.controls[0].baseline.artifact)).toBe(pathFor(record.controls[0].baseline.artifact));
		expect(resolved.get(record.downstream[0].replay.artifact)).toBe(pathFor(record.downstream[0].replay.artifact));
	});

	it.each(["config.json", "policy.json", "manifest.json", "outputs/downstream.json", "outputs/control.json"])(
		"rejects changed bytes in %s",
		async (path) => {
			const root = path === "config.json" || path === "policy.json" ? "frozen" : output.root_id;
			await writeFile(join(directory, root, path), "changed");
			await expect(verifyReplayArtifacts(parseReplayRecord(record, entry), roots)).rejects.toThrow(
				`Cannot verify artifact ${root}:${path}: SHA-256 mismatch`,
			);
		},
	);

	it("checks the expected digest for each reference even when a file resolves twice", async () => {
		const artifact = record.boundary_output.replay.artifact;
		record.downstream[0].replay = { artifact: { ...artifact, sha256: "f".repeat(64) } };
		await expect(verifyReplayArtifacts(parseReplayRecord(record, entry), roots)).rejects.toThrow(
			`Cannot verify artifact ${artifact.root_id}:${artifact.path}: SHA-256 mismatch`,
		);
	});

	it("rejects missing and non-regular artifacts", async () => {
		const path = pathFor(record.correction.replacement);
		await rm(path);
		await expect(verifyReplayArtifacts(parseReplayRecord(record, entry), roots)).rejects.toThrow("ENOENT");
		await mkdir(path);
		await expect(verifyReplayArtifacts(parseReplayRecord(record, entry), roots)).rejects.toThrow(
			"not a regular file",
		);
	});

	it("requires an explicit root mapping", async () => {
		roots.delete("corrections");
		await expect(verifyReplayArtifacts(parseReplayRecord(record, entry), roots)).rejects.toThrow(
			"Unknown artifact root: corrections",
		);
	});

	it("rejects an artifact symlink to a file outside its root", async () => {
		const path = pathFor(record.correction.replacement);
		await rm(path);
		await symlink(pathFor(record.correction.original), path);
		await expect(verifyReplayArtifacts(parseReplayRecord(record, entry), roots)).rejects.toThrow(
			"escapes the configured root",
		);
	});

	it("rejects different root IDs that alias the same directory through a symlink", async () => {
		const alias = join(directory, "alias");
		await symlink(join(directory, "frozen"), alias);
		roots.set(output.root_id, alias);
		await expect(verifyReplayArtifacts(parseReplayRecord(record, entry), roots)).rejects.toThrow(
			"alias the same directory",
		);
	});

	it.each(["frozen", output.root_id])("rejects isolation overlap when %s is the parent", async (parent) => {
		const child = parent === "frozen" ? output.root_id : "frozen";
		const nested = join(directory, parent, "nested");
		await mkdir(nested);
		roots.set(child, nested);
		await expect(verifyReplayArtifacts(parseReplayRecord(record, entry), roots)).rejects.toThrow(
			"overlaps artifact root",
		);
	});

	it("rejects a replay output hard-linked from frozen data even with the recorded hash", async () => {
		const artifact = record.boundary_output.replay.artifact;
		const path = pathFor(artifact);
		await rm(path);
		await link(pathFor(record.correction.original), path);
		artifact.sha256 = record.correction.original.sha256;
		await expect(verifyReplayArtifacts(parseReplayRecord(record, entry), roots)).rejects.toThrow(
			"must not be hard-linked",
		);
	});

	describe("captured historical runs", () => {
		const producerRef = { ...original, path: "producer-capture.json" };
		const historicalRef = { ...original, path: "historical-capture.json" };
		const controlRef = { ...original, path: "control-capture.json" };
		let captures: Map<string, typeof original>;

		async function saveCapture(artifact: typeof original, data: unknown) {
			const bytes = JSON.stringify(data);
			await writeFile(pathFor(artifact), bytes);
			artifact.sha256 = createHash("sha256").update(bytes).digest("hex");
		}

		function runCaptures(replacementSource: RunCapture["inputs"][number]["source"] = { kind: "external" }) {
			const { correction, boundary_output, downstream, controls, run } = record;
			const format = { kind: "claims_run_capture", schema_version: "1.0.0" };
			const originalInput = {
				breakpoint_id: correction.breakpoint_id,
				artifact: correction.original,
				source: { kind: "produced", breakpoint_id: "B13", run_id: "producer-run" },
			};
			return {
				producer: {
					...format,
					run_id: "producer-run",
					inputs: [],
					outputs: [{ breakpoint_id: "B13", artifact: correction.original }],
				},
				historical: {
					...format,
					run_id: correction.original_run_id,
					inputs: [originalInput],
					outputs: [
						{
							breakpoint_id: correction.breakpoint_id,
							locator: boundary_output.baseline.locator,
							artifact: boundary_output.baseline.artifact,
						},
						{
							breakpoint_id: downstream[0].breakpoint_id,
							locator: downstream[0].baseline.locator,
							artifact: downstream[0].baseline.artifact,
						},
					],
				},
				control: {
					...format,
					run_id: controls[0].baseline.run_id,
					inputs: [],
					outputs: [
						{
							breakpoint_id: controls[0].breakpoint_id,
							locator: controls[0].baseline.locator,
							artifact: controls[0].baseline.artifact,
						},
					],
				},
				replay: {
					...format,
					run_id: run.id,
					inputs: [
						{
							breakpoint_id: correction.breakpoint_id,
							artifact: correction.replacement,
							source: replacementSource,
						},
					],
					outputs: [
						{ breakpoint_id: correction.breakpoint_id, ...boundary_output.replay },
						{ breakpoint_id: downstream[0].breakpoint_id, ...downstream[0].replay },
						{ breakpoint_id: controls[0].breakpoint_id, ...controls[0].replay },
					],
				},
			};
		}

		beforeEach(async () => {
			const ledgers = runCaptures();
			captures = new Map([
				[ledgers.producer.run_id, { ...producerRef }],
				[ledgers.historical.run_id, { ...historicalRef }],
				[ledgers.control.run_id, { ...controlRef }],
			]);
			await saveCapture(captures.get(ledgers.producer.run_id)!, ledgers.producer);
			await saveCapture(captures.get(ledgers.historical.run_id)!, ledgers.historical);
			await saveCapture(captures.get(ledgers.control.run_id)!, ledgers.control);
			await saveCapture(record.run.manifest, ledgers.replay);
		});

		it("binds consumed inputs to the exact producer and compares outputs from the named runs", async () => {
			const paths = await verifyReplayRunBindings(parseReplayRecord(record, entry), captures, roots);
			expect(paths.get(record.correction.original)).toBe(pathFor(record.correction.original));
			expect(paths.get(record.controls[0].baseline.artifact)).toBe(pathFor(record.controls[0].baseline.artifact));
		});

		it("accepts a replacement recorded as an output of an earlier producer", async () => {
			const { producer, replay } = runCaptures({
				kind: "produced",
				run_id: "producer-run",
				breakpoint_id: "B13",
			});
			producer.outputs.push({ breakpoint_id: "B13", artifact: record.correction.replacement });
			await saveCapture(captures.get(producer.run_id)!, producer);
			await saveCapture(record.run.manifest, replay);

			const paths = await verifyReplayRunBindings(parseReplayRecord(record, entry), captures, roots);
			expect(paths.get(record.correction.replacement)).toBe(pathFor(record.correction.replacement));
		});

		it("rejects a replacement whose producer has no verified capture", async () => {
			const { replay } = runCaptures({ kind: "produced", run_id: "missing-run", breakpoint_id: "B13" });
			await saveCapture(record.run.manifest, replay);

			await expect(verifyReplayRunBindings(parseReplayRecord(record, entry), captures, roots)).rejects.toThrow(
				"Run missing-run has no verified capture",
			);
		});

		it("rejects a replacement not recorded as an output of its producer", async () => {
			const { replay } = runCaptures({ kind: "produced", run_id: "producer-run", breakpoint_id: "B13" });
			await saveCapture(record.run.manifest, replay);

			await expect(verifyReplayRunBindings(parseReplayRecord(record, entry), captures, roots)).rejects.toThrow(
				"Run producer-run has no exact output at B13",
			);
		});

		it.each(["B14", "B15"])("rejects a replacement produced at %s at or after its consumer", async (breakpoint) => {
			const { producer, replay } = runCaptures({
				kind: "produced",
				run_id: "producer-run",
				breakpoint_id: breakpoint,
			});
			producer.outputs.push({ breakpoint_id: breakpoint, artifact: record.correction.replacement });
			await saveCapture(captures.get(producer.run_id)!, producer);
			await saveCapture(record.run.manifest, replay);

			await expect(verifyReplayRunBindings(parseReplayRecord(record, entry), captures, roots)).rejects.toThrow(
				"producer breakpoint must precede",
			);
		});

		it("binds a proposed correction without claiming any replay outputs", async () => {
			const proposal = { ...plan(entry), correction: record.correction, pins: record.pins };
			roots.delete(output.root_id);
			const paths = await verifyReplayRunBindings(parseReplayRecord(proposal, entry), captures, roots);
			expect(paths.get(proposal.correction.original)).toBe(pathFor(proposal.correction.original));
			expect(paths.has(record.run.manifest)).toBe(false);
		});

		it("does not treat a legacy input root as a consumed file", async () => {
			const id = record.correction.original_run_id;
			await saveCapture(captures.get(id)!, { run_id: id, input_roots: [record.correction.original.root_id] });
			await expect(verifyReplayRunBindings(parseReplayRecord(record, entry), captures, roots)).rejects.toThrow(
				"lacks an exact input/output ledger",
			);
		});

		it("does not infer a missing producer from a matching historical file", async () => {
			captures.delete("producer-run");
			await expect(verifyReplayRunBindings(parseReplayRecord(record, entry), captures, roots)).rejects.toThrow(
				"Run producer-run has no verified capture",
			);
		});

		it("rejects wrong-run captures with intact bytes", async () => {
			captures.set(record.correction.original_run_id, captures.get("producer-run")!);
			await expect(verifyReplayRunBindings(parseReplayRecord(record, entry), captures, roots)).rejects.toThrow(
				"capture declares a different run ID",
			);
		});

		it("rejects identical bytes at another producer artifact location", async () => {
			const ledger = runCaptures().producer;
			ledger.outputs[0].artifact = { ...record.correction.original, root_id: "corrections" };
			await saveCapture(captures.get(ledger.run_id)!, ledger);
			await expect(verifyReplayRunBindings(parseReplayRecord(record, entry), captures, roots)).rejects.toThrow(
				"Run producer-run has no exact output at B13",
			);
		});

		it("rejects a consumed file whose manifest digest does not match the current file", async () => {
			const ledger = runCaptures().historical;
			ledger.inputs[0].artifact = { ...record.correction.original, sha256: "f".repeat(64) };
			await saveCapture(captures.get(ledger.run_id)!, ledger);
			await expect(verifyReplayRunBindings(parseReplayRecord(record, entry), captures, roots)).rejects.toThrow(
				"Run frozen-run has no exact input at B14",
			);
		});

		it("rejects ambiguous entries and prevents backwards lineage", async () => {
			const ledger = runCaptures().historical;
			ledger.inputs.push(ledger.inputs[0]);
			const ref = captures.get(ledger.run_id)!;
			await saveCapture(ref, ledger);
			await expect(verifyReplayRunBindings(parseReplayRecord(record, entry), captures, roots)).rejects.toThrow(
				"ambiguous input at B14",
			);
			ledger.inputs.pop();
			ledger.inputs[0].source.breakpoint_id = "E02";
			await saveCapture(ref, ledger);
			await expect(verifyReplayRunBindings(parseReplayRecord(record, entry), captures, roots)).rejects.toThrow(
				"producer breakpoint must precede",
			);
		});

		it("rejects a comparison locator not recorded by the named control run", async () => {
			record.controls[0].baseline.locator = "/another-finding";
			await expect(verifyReplayRunBindings(parseReplayRecord(record, entry), captures, roots)).rejects.toThrow(
				"Run control-original has no exact output at B22",
			);
		});

		it("rejects a replay capture that never consumed the proposed replacement", async () => {
			const ledger = runCaptures().replay;
			ledger.inputs[0].artifact = record.correction.original;
			await saveCapture(record.run.manifest, ledger);
			await expect(verifyReplayRunBindings(parseReplayRecord(record, entry), captures, roots)).rejects.toThrow(
				"Run replay-run has no exact input at B14",
			);
		});
	});
});
