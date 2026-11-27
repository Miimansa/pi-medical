// Verifies document traceback links against synthetic saved pipeline artifacts.
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AttributionRecord } from "../examples/extensions/miimansa-claims/attribution.ts";
import { findingJourney } from "../examples/extensions/miimansa-claims/journey.ts";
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

describe("document traceback", () => {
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
