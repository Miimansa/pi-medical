// Verifies document traceback links against synthetic saved pipeline artifacts.
import { createHash } from "node:crypto";
import { chmod, mkdir, mkdtemp, rm, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AttributionRecord } from "../examples/extensions/miimansa-claims/attribution.ts";
import { type FindingJourney, findingJourney } from "../examples/extensions/miimansa-claims/journey.ts";
import { startViewer } from "../examples/extensions/miimansa-claims/viewer.ts";
import type { ClaimsWorkspace } from "../examples/extensions/miimansa-claims/workspace.ts";

let directory: string;
let workspace: ClaimsWorkspace;
let record: AttributionRecord;

beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), "claims-journey-"));
	workspace = {
		schemaVersion: 2,
		name: "Synthetic traceback",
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
	for (const root of Object.values(workspace.roots)) await mkdir(root);
	await writeFile(workspace.apidsFile, "AP_SYNTH\n");
	record = {
		schema_version: "1.0.0",
		attribution_id: "synthetic",
		state: "probable",
		disposition: "suspected_error",
		basis: "synthetic",
		subject: {
			apid: "AP_SYNTH",
			check_code: "card.check",
			assertion: "aadhaar_number discrepancy",
			review_id: null,
			evaluation_id: null,
			engine_run_id: null,
			finding_id: null,
		},
		origin_classes: ["unknown"],
		earliest_error: null,
		causes: [],
		effects: [],
		evidence: [],
		gaps: [],
		alternative_hypotheses: [],
		limitations: [],
		production_outcome: "flag",
		independent_rule_outcome: null,
		explanation_error: null,
		next_action: "Inspect source",
	};
	await mkdir(join(workspace.roots.raw, "AP_SYNTH"));
	await writeFile(join(workspace.roots.raw, "AP_SYNTH/card.png"), "synthetic-image");
	await writeFile(join(workspace.roots.raw, "AP_SYNTH/other.png"), "unrelated-image");
	await mkdir(join(workspace.roots.preprocessing, "ocr/AP_SYNTH"), { recursive: true });
	await writeFile(
		join(workspace.roots.preprocessing, "ocr/AP_SYNTH/card.png.md"),
		"Health card and Aadhaar on the same page",
	);
	await writeFile(
		join(workspace.roots.classification, "AP_SYNTH.json"),
		JSON.stringify({
			classifications: [
				{ files: ["card.png"], template: "health_card", reasoning: "Health card header", page_lo: 1, page_hi: 1 },
			],
		}),
	);
	await mkdir(join(workspace.roots.extraction, "AP_SYNTH"));
	await writeFile(
		join(workspace.roots.extraction, "AP_SYNTH/card_combined_traceability.json"),
		JSON.stringify({
			card: { aadhaar_number: "1234" },
			traceability: {
				extracted_fields: [{ field_name: "aadhaar_number", source: { source_filename: ["card.png"] } }],
			},
		}),
	);
});

afterEach(async () => {
	await rm(directory, { recursive: true, force: true });
});

const engineEvidence = { document: { instance_id: "instance-card", source_path: "bill.cases__card_combined" } };

async function saveEngine(findings: unknown[], claim = "AP_SYNTH") {
	const json = JSON.stringify({ claim: { id: claim }, findings });
	const hash = createHash("sha256").update(json).digest();
	const uuid = Buffer.from(hash.subarray(0, 16));
	uuid[6] = (uuid[6] & 0xf) | 0x80;
	uuid[8] = (uuid[8] & 0x3f) | 0x80;
	const hex = uuid.toString("hex");
	const runId = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
	record.subject.engine_run_id = runId;
	record.subject.finding_id = "card-finding";
	const path = join("claims", "AP_SYNTH", `${runId}.json`);
	await mkdir(join(workspace.roots.checks, "claims", "AP_SYNTH"), { recursive: true });
	await writeFile(join(workspace.roots.checks, path), json);
	return { runId, path, sha256: hash.toString("hex"), json };
}

describe("historical engine navigation", () => {
	const finding = { evidence: [engineEvidence], id: "card-finding", rule: { name: "card.check" } };
	const extractionPath = "AP_SYNTH/bill/cases/card_combined.json";
	const extractionBytes = '{"total":1}';
	const sha256 = createHash("sha256").update(extractionBytes).digest("hex");
	const loadInput = {
		breakpoint_id: "B17",
		artifact: { root_id: "extraction", path: extractionPath, sha256 },
		source: { kind: "external" },
	};

	async function saveCapture(runId: string, value: unknown) {
		const path = join(workspace.roots.checks, "claims", "AP_SYNTH", `${runId}.run-capture.json`);
		const bytes = JSON.stringify(value);
		await writeFile(path, bytes);
		return {
			id: "capture",
			kind: "captured_artifact",
			path,
			sha256: createHash("sha256").update(bytes).digest("hex"),
			availability: "captured_verified",
			locator: "document",
			claim: "Historical loader ledger",
		};
	}

	it("upgrades an inferred extraction only while the pinned B17 input bytes match", async () => {
		const captured = await saveEngine([finding]);
		await writeFile(join(workspace.roots.checks, "AP_SYNTH.json"), "{}");
		await mkdir(join(workspace.roots.extraction, "AP_SYNTH/bill/cases"), { recursive: true });
		const bodyPath = join(workspace.roots.extraction, extractionPath);
		await writeFile(bodyPath, extractionBytes);
		const citation = await saveCapture(captured.runId, {
			kind: "claims_run_capture",
			schema_version: "1.0.0",
			run_id: captured.runId,
			inputs: [loadInput],
			outputs: [],
		});
		const recordPath = join(workspace.roots.attributions, "card.json");
		await writeFile(recordPath, JSON.stringify(record));
		const viewer = await startViewer(workspace);
		try {
			const params = new URLSearchParams({ attribution: "card.json" });
			const data: FindingJourney = await (await fetch(`${viewer.url}api/journey?${params}`)).json();
			expect(data.engine).toMatchObject({
				kind: "verified",
				runId: captured.runId,
				sha256: captured.sha256,
				inputs: [
					{ kind: "inferred", instanceId: "instance-card", sourcePath: engineEvidence.document.source_path },
				],
			});
			if (data.engine.kind !== "verified" || data.engine.inputs[0].kind !== "inferred")
				throw new Error("Expected verified output and inferred input");
			params.set("id", data.engine.artifactId);
			expect(await (await fetch(`${viewer.url}api/artifact?${params}`)).text()).toBe(captured.json);
			params.set("id", data.engine.inputs[0].artifactId);
			expect(await (await fetch(`${viewer.url}api/artifact?${params}`)).text()).toBe(extractionBytes);
			record.evidence.push(citation);
			await writeFile(recordPath, JSON.stringify(record));
			expect(await (await fetch(`${viewer.url}api/journey?${params}`)).json()).toMatchObject({
				engine: {
					kind: "verified",
					inputs: [{ kind: "verified", sha256, artifactId: data.engine.inputs[0].artifactId }],
				},
			});
			await writeFile(bodyPath, '{"total":2}');
			expect(await (await fetch(`${viewer.url}api/journey?${params}`)).json()).toMatchObject({
				engine: {
					kind: "verified",
					inputs: [{ kind: "unresolved", reason: expect.stringContaining("input SHA-256") }],
				},
			});
		} finally {
			await viewer.close();
		}
	});

	it.each(["wrong-run", "wrong-digest", "wrong-boundary", "duplicate-input"])(
		"does not promote an input with %s capture evidence",
		async (scenario) => {
			const { runId } = await saveEngine([finding]);
			await mkdir(join(workspace.roots.extraction, "AP_SYNTH/bill/cases"), { recursive: true });
			await writeFile(join(workspace.roots.extraction, extractionPath), extractionBytes);
			const citation = await saveCapture(runId, {
				kind: "claims_run_capture",
				schema_version: "1.0.0",
				run_id: scenario === "wrong-run" ? "another-run" : runId,
				inputs:
					scenario === "duplicate-input"
						? [loadInput, loadInput]
						: [{ ...loadInput, breakpoint_id: scenario === "wrong-boundary" ? "B18" : "B17" }],
				outputs: [],
			});
			if (scenario === "wrong-digest") citation.sha256 = "f".repeat(64);
			record.evidence.push(citation);
			const { engine } = await findingJourney(workspace, record);
			expect(engine).toMatchObject({
				kind: "verified",
				inputs: [{ kind: scenario === "duplicate-input" ? "unresolved" : "inferred" }],
			});
			if (scenario === "wrong-run" || scenario === "wrong-digest") {
				expect(engine).toHaveProperty("captureIssue", expect.stringContaining("could not be verified"));
			}
		},
	);

	it("accepts the APID alias only when its bytes derive the exact run ID", async () => {
		const captured = await saveEngine([finding]);
		await rm(join(workspace.roots.checks, captured.path));
		const alias = join(workspace.roots.checks, "AP_SYNTH.json");
		await writeFile(alias, captured.json);
		expect((await findingJourney(workspace, record)).engine).toMatchObject({
			kind: "verified",
			inputs: [{ kind: "unresolved", reason: "No current extraction body matches the recorded document path." }],
		});
		await writeFile(alias, `${captured.json}\n`);
		expect((await findingJourney(workspace, record)).engine.kind).toBe("unresolved");
	});

	it("does not select a different finding or APID even with matching run bytes", async () => {
		await saveEngine([{ ...finding, id: "wrong-finding" }]);
		expect((await findingJourney(workspace, record)).engine.kind).toBe("unresolved");
		await saveEngine([finding], "AP_OTHER");
		expect((await findingJourney(workspace, record)).engine.kind).toBe("unresolved");
	});

	it("rejects duplicate findings and preserves ambiguous extraction keys as unresolved", async () => {
		await saveEngine([finding, finding]);
		expect((await findingJourney(workspace, record)).engine).toMatchObject({
			kind: "unresolved",
			reason: expect.stringContaining("ambiguous finding"),
		});
		await saveEngine([finding]);
		await mkdir(join(workspace.roots.extraction, "AP_SYNTH/bill/cases"), { recursive: true });
		for (const path of ["cases/card_combined.json", "cases__card_combined.json"]) {
			await writeFile(join(workspace.roots.extraction, "AP_SYNTH/bill", path), "{}");
		}
		expect((await findingJourney(workspace, record)).engine).toMatchObject({
			kind: "verified",
			inputs: [{ kind: "unresolved", reason: "Ambiguous extraction reference." }],
		});
	});
});

describe("original and redacted source navigation", () => {
	const review = "review-1";
	const apid = "AP_SYNTH";
	const check = "card.check";
	const manifestPath = "03_sources/AP_SYNTH/card.check/manifest.json";
	const auditPath = "05_reconciliations/AP_SYNTH/card.check/audit.json";
	const hash = (bytes: string) => createHash("sha256").update(bytes).digest("hex");

	async function saveManifest(reviewId = review) {
		record.subject.review_id = review;
		const original = join(workspace.roots.raw, apid, "card.png");
		const redacted = join(workspace.roots.redacted, apid, "split", "masked.png");
		await mkdir(join(workspace.roots.redacted, apid, "split"), { recursive: true });
		await writeFile(redacted, "masked-image");
		const file = {
			file_id: "file-1",
			attachment_id: "attachment",
			source_name: "masked.png",
			path: redacted,
			original_path: original,
			original_expected_sha256: hash("synthetic-image"),
			actual_sha256: hash("masked-image"),
			expected_sha256: hash("masked-image"),
			source_variant: "redacted",
			selected_page_numbers: [5, 1],
			split_parent: "card.png",
		};
		const manifest = {
			kind: "source_manifest",
			status: "completed",
			record_id: "manifest-1",
			apid,
			check_code: check,
			run_id: "run-1",
			review_id: reviewId,
			data: { resolution: { source_run_id: "sources-1", snapshot_id: "snapshot-1" }, files: [file] },
		};
		const path = join(workspace.roots.evaluations, manifestPath);
		await mkdir(join(workspace.roots.evaluations, "03_sources", apid, check), { recursive: true });
		const bytes = JSON.stringify(manifest);
		await writeFile(path, bytes);
		return { manifest, path, redacted, sha256: hash(bytes) };
	}

	function cite(path: string, sha256: string) {
		record.evidence = [
			{
				id: "source-capture",
				kind: "captured_artifact",
				path,
				sha256,
				availability: "captured_verified",
				locator: "document",
				claim: "Frozen source evidence",
			},
		];
	}

	it("uses the pinned audit and exposes explicit pairs with sparse, redacted-only page selections", async () => {
		const { sha256 } = await saveManifest();
		const audit = {
			kind: "audit",
			status: "completed",
			record_id: "audit-1",
			apid,
			check_code: check,
			run_id: "run-1",
			review_id: review,
			data: {
				records: [{ record_id: "manifest-1", relative_path: "records/source_manifest/manifest-1.json", sha256 }],
			},
		};
		await mkdir(join(workspace.roots.evaluations, "05_reconciliations", apid, check), { recursive: true });
		const bytes = JSON.stringify(audit);
		await writeFile(join(workspace.roots.evaluations, auditPath), bytes);
		cite(auditPath, hash(bytes));
		await writeFile(join(workspace.roots.attributions, "card.json"), JSON.stringify(record));
		const viewer = await startViewer(workspace);
		try {
			const params = new URLSearchParams({ attribution: "card.json" });
			const data: FindingJourney = await (await fetch(`${viewer.url}api/journey?${params}`)).json();
			expect(data.sourceLineage).toMatchObject({
				kind: "recorded",
				sourceRunId: "sources-1",
				pairs: [{ kind: "verified", attachmentId: "attachment", pages: [1, 5], splitParent: "card.png" }],
			});
			if (data.sourceLineage.kind !== "recorded" || data.sourceLineage.pairs[0].kind !== "verified")
				throw new Error("Expected verified source pair");
			const pair = data.sourceLineage.pairs[0];
			for (const [ref, content] of [
				[pair.raw, "synthetic-image"],
				[pair.redacted, "masked-image"],
			] as const) {
				params.set("id", ref.artifactId);
				expect(await (await fetch(`${viewer.url}api/artifact?${params}`)).text()).toBe(content);
			}
		} finally {
			await viewer.close();
		}
	});

	it("rejects changed pairs and stale or wrong-review manifests", async () => {
		const { path, redacted, sha256 } = await saveManifest();
		cite(path, sha256);
		expect((await findingJourney(workspace, record)).sourceLineage).toMatchObject({
			kind: "recorded",
			pairs: [{ kind: "verified" }],
		});
		await writeFile(redacted, "changed-redaction");
		expect((await findingJourney(workspace, record)).sourceLineage).toMatchObject({
			kind: "recorded",
			pairs: [{ kind: "unresolved", reason: expect.stringContaining("SHA-256") }],
		});
		const wrong = await saveManifest("unrelated-review");
		expect((await findingJourney(workspace, record)).sourceLineage).toMatchObject({
			kind: "unresolved",
			reason: expect.stringContaining("SHA-256"),
		});
		cite(path, wrong.sha256);
		expect((await findingJourney(workspace, record)).sourceLineage).toMatchObject({
			kind: "unresolved",
			reason: expect.stringContaining("this completed review"),
		});
	});

	it("does not pair matching filenames or follow a pinned manifest to another claim", async () => {
		const { manifest, path } = await saveManifest();
		await writeFile(join(workspace.roots.redacted, apid, "card.png"), "masked-image");
		expect((await findingJourney(workspace, record)).sourceLineage.kind).toBe("unresolved");
		const outsideClaim = join(workspace.roots.raw, "AP_OTHER", "card.png");
		await mkdir(join(workspace.roots.raw, "AP_OTHER"));
		await writeFile(outsideClaim, "synthetic-image");
		manifest.data.files[0].original_path = outsideClaim;
		const bytes = JSON.stringify(manifest);
		await writeFile(path, bytes);
		cite(path, hash(bytes));
		record.evidence.push({ ...record.evidence[0], id: "other", path: outsideClaim, sha256: hash("synthetic-image") });
		expect((await findingJourney(workspace, record)).sourceLineage).toMatchObject({
			kind: "recorded",
			pairs: [{ kind: "unresolved" }],
		});
	});
});

describe("document traceback", () => {
	it("opens a cause-linked document before unrelated highlighted fields", async () => {
		await writeFile(
			join(workspace.roots.extraction, "AP_SYNTH/other_combined_traceability.json"),
			JSON.stringify({
				encounter: { procedure: "Saved procedure" },
				traceability: { extracted_fields: [{ source: { source_filename: ["other.png"] } }] },
			}),
		);
		record.evidence.push({
			id: "E1",
			kind: "captured_artifact",
			path: "AP_SYNTH/other_combined_traceability.json",
			sha256: null,
			availability: "available",
			locator: "encounter.procedure",
			claim: "Procedure evidence",
		});
		record.causes.push({
			id: "C1",
			breakpoint_id: "B22",
			role: "contributing_cause",
			origin_class: "unknown",
			claim: "Possible operand omission",
			evidence_ids: ["E1"],
			demonstrated: false,
		});
		const journey = await findingJourney(workspace, record);
		expect(journey.documents[0].filename).toBe("other.png");
		expect(journey.documents[0].extractions[0].fields.every((field) => !field.relevant)).toBe(true);
		expect(journey.candidates[0].documentIds).toEqual(["other.png"]);
		expect(
			journey.documents
				.find((item) => item.filename === "card.png")
				?.extractions[0].fields.some((field) => field.relevant),
		).toBe(true);
	});

	it("pairs uncited filled JSONs with traceability without promoting inferred pages to mentioned evidence", async () => {
		await writeFile(
			join(workspace.roots.extraction, "AP_SYNTH/card_combined.json"),
			JSON.stringify({ card: { aadhaar_number: "5678" } }),
		);
		record.evidence.push({
			id: "E1",
			kind: "captured_artifact",
			path: "data/extraction/AP_SYNTH/card_combined.json",
			sha256: null,
			availability: "available",
			locator: "card.aadhaar_number",
			claim: "Filled value",
		});
		const journey = await findingJourney(workspace, record);
		const card = journey.documents.find((item) => item.filename === "card.png");
		expect(card?.extractions).toHaveLength(1);
		expect(card?.extractions[0].fields).toContainEqual({
			path: "card.aadhaar_number",
			value: "5678",
			relevant: true,
		});
		expect(card?.referenced).toBe(false);
		expect(card?.inferredEvidenceIds).toEqual(["E1"]);
		const filled = journey.artifacts.find((item) => item.id === card?.extractions[0].filledArtifactId);
		expect(filled?.path).toBe("AP_SYNTH/card_combined.json");
		expect(filled?.evidenceIds).toEqual([]);
		expect(filled?.inferredEvidenceIds).toEqual(["E1"]);
		expect(journey.documents.find((item) => item.filename === "other.png")?.extractions).toEqual([]);
		expect(journey.errors).toEqual([]);
		record.evidence = [];
		const uncited = await findingJourney(workspace, record);
		expect(uncited.documents.find((item) => item.filename === "card.png")?.extractions[0].filledArtifactId).toBe(
			filled?.id,
		);
		expect(
			uncited.artifacts.every((item) => item.evidenceIds.length === 0 && item.inferredEvidenceIds.length === 0),
		).toBe(true);
	});

	const combinedPath = "AP_SYNTH/card_combined.json";

	async function expectTraceabilityFallback(warning: RegExp) {
		const journey = await findingJourney(workspace, record);
		const trace = journey.artifacts.find((item) => item.path === "AP_SYNTH/card_combined_traceability.json");
		expect(journey.documents.find((item) => item.filename === "card.png")?.extractions).toEqual([
			{
				artifactId: trace?.id,
				filledArtifactId: null,
				fields: [{ path: "card.aadhaar_number", value: "1234", relevant: true }],
				sourceFiles: ["card.png"],
			},
		]);
		expect(journey.errors).toContainEqual(expect.stringMatching(warning));
	}

	it("uses the traceability file when the combined JSON is malformed", async () => {
		await writeFile(join(workspace.roots.extraction, combinedPath), "{");
		await expectTraceabilityFallback(/^AP_SYNTH\/card_combined\.json:/);
	});

	it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
		"uses the traceability file when the combined JSON cannot be opened",
		async () => {
			const path = join(workspace.roots.extraction, combinedPath);
			await writeFile(path, "{}");
			await chmod(path, 0o000);
			await expectTraceabilityFallback(/^AP_SYNTH\/card_combined\.json:.*EACCES/);
		},
	);

	it("uses the traceability file when the combined JSON exceeds the preview limit", async () => {
		const path = join(workspace.roots.extraction, combinedPath);
		await writeFile(path, "{}");
		await truncate(path, 4 * 1024 * 1024 + 1);
		await expectTraceabilityFallback(/^AP_SYNTH\/card_combined\.json: JSON exceeds the 4 MiB traceback limit\.$/);
	});

	it("keeps uncited APID files available and resolves a relative snapshot as inferred", async () => {
		const path = "01_snapshots/AP_SYNTH/card.check/snapshot.json";
		await mkdir(join(workspace.roots.evaluations, "01_snapshots/AP_SYNTH/card.check"), { recursive: true });
		await mkdir(join(workspace.roots.evaluations, "01_snapshots/AP_OTHER/card.check"), { recursive: true });
		await writeFile(join(workspace.roots.evaluations, "01_snapshots/AP_OTHER/card.check/snapshot.json"), "{}");
		await writeFile(
			join(workspace.roots.evaluations, path),
			JSON.stringify({
				data: { original_finding: { rule: { name: "Saved card check" }, measurement: { number: "1234" } } },
			}),
		);
		record.evidence.push({
			id: "E1",
			kind: "captured_artifact",
			path,
			sha256: null,
			availability: "available",
			locator: "measurement",
			claim: "Snapshot",
		});
		const journey = await findingJourney(workspace, record);
		expect(journey.check.title).toBe("Saved card check");
		expect(journey.artifacts.find((item) => item.path === path)?.inferredEvidenceIds).toEqual(["E1"]);
		expect(journey.artifacts.some((item) => item.path.includes("AP_OTHER"))).toBe(false);
		expect(journey.documents.find((item) => item.filename === "other.png")?.sources).toHaveLength(1);
		expect(journey.documents.every((item) => !item.referenced)).toBe(true);
	});

	it("reports ambiguous relative paths instead of choosing one configured root", async () => {
		await mkdir(join(workspace.roots.redacted, "AP_SYNTH"));
		await writeFile(join(workspace.roots.redacted, "AP_SYNTH/card.png"), "redacted-image");
		record.evidence.push({
			id: "E1",
			kind: "captured_artifact",
			path: "AP_SYNTH/card.png",
			sha256: null,
			availability: "available",
			locator: "page",
			claim: "Ambiguous image",
		});
		const journey = await findingJourney(workspace, record);
		expect(journey.errors).toContain("E1: relative evidence path has ambiguous APID file matches.");
		expect(journey.artifacts.every((item) => item.inferredEvidenceIds.length === 0)).toBe(true);
	});

	it("keeps a source's OCR, classification, extraction and frozen inputs together without linking another file", async () => {
		const snapshotPath = join(workspace.roots.evaluations, "snapshot.json");
		await writeFile(
			snapshotPath,
			JSON.stringify({
				data: {
					original_finding: {
						rule: { name: "Card number mismatch" },
						explanation: { summary: "The card numbers differ" },
						measurement: { left: "1234", right: "5678" },
						evidence: [
							{
								field: "card.aadhaar_number",
								value: "1234",
								traceability: { source: { source_filename: ["card.png"] } },
							},
						],
					},
				},
			}),
		);
		record.evidence.push({
			id: "E1",
			kind: "captured_artifact",
			path: snapshotPath,
			sha256: null,
			availability: "captured_unverified",
			locator: "original_finding.measurement",
			claim: "Frozen check inputs",
		});
		const journey = await findingJourney(workspace, record);
		const card = journey.documents.find((item) => item.filename === "card.png");
		const other = journey.documents.find((item) => item.filename === "other.png");
		expect(card?.sources).toHaveLength(1);
		expect(card?.referenced).toBe(true);
		expect(card?.ocr).toHaveLength(1);
		expect(card?.classifications[0].label).toBe("health_card");
		expect(card?.extractions[0].fields).toContainEqual({
			path: "card.aadhaar_number",
			value: "1234",
			relevant: true,
		});
		expect(card?.checkFields).toEqual([{ path: "card.aadhaar_number", value: "1234", relevant: true }]);
		expect(other?.extractions).toEqual([]);
		expect(other?.classifications).toEqual([]);
		expect(other?.checkFields).toEqual([]);
		expect(journey.check.title).toBe("Card number mismatch");
		expect(journey.check.fields.map((field) => field.path)).toEqual(["measurement.left", "measurement.right"]);
	});

	it("marks a health-card/Aadhaar overlap as a hypothesis, preserving missing splitting evidence", async () => {
		const journey = await findingJourney(workspace, record);
		expect(journey.candidates).toContainEqual(
			expect.objectContaining({
				kind: "classification_extraction_mismatch",
				demonstrated: false,
				boundary: "B05",
				documentIds: ["card.png"],
			}),
		);
		expect(journey.splitting).toEqual([]);
	});

	it("does not associate extraction by a similar filename when explicit source links are missing", async () => {
		await writeFile(
			join(workspace.roots.extraction, "AP_SYNTH/card_combined_traceability.json"),
			JSON.stringify({ card: { aadhaar_number: "1234" } }),
		);
		const journey = await findingJourney(workspace, record);
		expect(journey.documents.every((item) => item.extractions.length === 0)).toBe(true);
		expect(journey.unlinked).toHaveLength(1);
		expect(journey.candidates).toEqual([]);
	});

	it("retains combined-source scope rather than assigning a multi-page field to one page", async () => {
		await writeFile(
			join(workspace.roots.extraction, "AP_SYNTH/card_combined_traceability.json"),
			JSON.stringify({
				card: { aadhaar_number: "1234" },
				traceability: {
					extracted_fields: [
						{ source: { all_sources: [{ source_filename: "card.png" }, { source_filename: "other.png" }] } },
					],
				},
			}),
		);
		const journey = await findingJourney(workspace, record);
		expect(journey.documents.find((item) => item.filename === "card.png")?.extractions[0].sourceFiles).toEqual([
			"card.png",
			"other.png",
		]);
		expect(journey.documents.find((item) => item.filename === "other.png")?.extractions[0].sourceFiles).toEqual([
			"card.png",
			"other.png",
		]);
	});

	it("reports malformed saved JSON as a gap while keeping original files inspectable", async () => {
		await writeFile(join(workspace.roots.classification, "AP_SYNTH.json"), "broken");
		const journey = await findingJourney(workspace, record);
		expect(journey.errors.some((error) => error.startsWith("AP_SYNTH.json:"))).toBe(true);
		expect(journey.documents.find((item) => item.filename === "card.png")?.sources).toHaveLength(1);
	});
});
