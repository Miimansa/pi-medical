// Verifies portfolio counts, cause uncertainty, and identifier search with synthetic findings.
import { describe, expect, it } from "vitest";
import type { AttributionEntry, AttributionRecord } from "../examples/extensions/miimansa-claims/attribution.ts";
import {
	drillIntoPortfolio,
	filterPortfolio,
	indexPortfolio,
	rankPortfolio,
} from "../examples/extensions/miimansa-claims/portfolio.ts";

function entry(
	id: string,
	apid: string | null,
	check: string | null,
	causes: AttributionRecord["causes"] = [],
): AttributionEntry {
	return {
		path: `${id}.json`,
		sha256: id,
		record: {
			schema_version: "1.0.0",
			attribution_id: id,
			state: "unresolved",
			disposition: "under_review",
			basis: "synthetic",
			subject: {
				apid,
				check_code: check,
				assertion: "Synthetic finding",
				review_id: null,
				evaluation_id: null,
				engine_run_id: null,
				finding_id: id,
			},
			origin_classes: ["unknown"],
			earliest_error: null,
			causes,
			effects: [],
			evidence: [],
			gaps: [],
			alternative_hypotheses: [],
			limitations: [],
			production_outcome: "flag",
			independent_rule_outcome: null,
			explanation_error: null,
			next_action: "Inspect evidence",
		},
	};
}

function cause(id: string, breakpoint: string, demonstrated: boolean): AttributionRecord["causes"][number] {
	return {
		id,
		breakpoint_id: breakpoint,
		demonstrated,
		role: "earliest_demonstrated",
		origin_class: "production_defect",
		claim: "Synthetic cause",
		evidence_ids: [],
	};
}

describe("claims portfolio", () => {
	it("ranks findings by count, retains tied APIDs, and distinguishes unique APIDs from findings", () => {
		const index = indexPortfolio([
			entry("a", "AP002", "billing.b1_013"),
			entry("b", "AP001", "billing.b1_013"),
			entry("c", "AP002", "billing.b1_012"),
			entry("d", "AP001", "billing.b1_013"),
			entry("e", "AP003", "billing.b1_012"),
		]);
		expect(rankPortfolio(index, "apid").map(({ label, findings }) => [label, findings])).toEqual([
			["AP001", 2],
			["AP002", 2],
			["AP003", 1],
		]);
		expect(rankPortfolio(index, "check")[0]).toMatchObject({ label: "B1 013", findings: 3, apids: 2 });
		expect(drillIntoPortfolio(index, { kind: "group", dimension: "check", key: "b1 013" })).toHaveLength(3);
	});

	it("counts one finding per cause group, with demonstration taking precedence over candidates", () => {
		const index = indexPortfolio([
			entry("a", "AP001", "b1_013", [
				cause("c1", "B22", false),
				cause("c2", "B22", true),
				cause("c3", "B23", false),
			]),
			entry("b", "AP001", "b1_012", [cause("c4", "B22", false)]),
		]);
		expect(rankPortfolio(index, "breakpoint")).toEqual([
			{
				key: "B22",
				label: "B22 · Resolve and evaluate",
				findings: 2,
				apids: 1,
				demonstrated: 1,
				candidate: 1,
				unassigned: 0,
			},
			{
				key: "B23",
				label: "B23 · Build finding",
				findings: 1,
				apids: 1,
				demonstrated: 0,
				candidate: 1,
				unassigned: 0,
			},
		]);
		expect(rankPortfolio(index, "stage")[0]).toMatchObject({ findings: 2, demonstrated: 1, candidate: 1 });
	});

	it("excludes downstream effects and a recorded earliest boundary from cause counts", () => {
		const value = entry("a", "AP001", "b1_013");
		value.record.effects = [
			{ from: "B15", to: "B22", extent: "observed", evidence_ids: [], mechanism: "Propagation" },
		];
		value.record.earliest_error = {
			breakpoint_id: "B15",
			assertion: "Unverified boundary",
			input_evidence_ids: [],
			output_evidence_ids: [],
			contract_evidence_ids: [],
			prior_boundary_status: "unknown",
			root_cause_ceiling: "Not verified",
		};
		const index = indexPortfolio([value]);
		expect(rankPortfolio(index, "breakpoint")).toEqual([
			{ key: "", label: "No recorded cause", findings: 1, apids: 1, demonstrated: 0, candidate: 0, unassigned: 1 },
		]);
		expect(filterPortfolio(index, "", "", "demonstrated")).toEqual([]);
	});

	it("keeps evaluator causes separate and allows multi-stage findings without double-counting within a stage", () => {
		const evaluator = { ...cause("e1", "E03", false), origin_class: "evaluator_error" };
		const index = indexPortfolio([
			entry("a", "AP001", "b1_013", [cause("c1", "B14", true), cause("c2", "B15", false), evaluator]),
		]);
		expect(
			rankPortfolio(index, "stage").map(({ label, findings, demonstrated }) => [label, findings, demonstrated]),
		).toEqual([
			["Extraction (B12–B16)", 1, 1],
			["Independent evaluator", 1, 0],
		]);
		expect(rankPortfolio(index, "origin").find((row) => row.key === "evaluator_error")).toMatchObject({
			findings: 1,
			demonstrated: 0,
			candidate: 1,
		});
	});

	it("uses the complete documented pipeline ranges at their boundaries", () => {
		const index = indexPortfolio([
			entry(
				"a",
				"AP001",
				"b1_013",
				["B00", "B06", "B07", "B11", "B12", "B16", "B17", "B25", "E01", "E04"].map((id) => cause(id, id, false)),
			),
		]);
		expect(rankPortfolio(index, "stage")).toHaveLength(5);
		expect(rankPortfolio(index, "stage").every((row) => row.findings === 1 && row.candidate === 1)).toBe(true);
	});

	it("keeps missing APIDs, checks, and causes visible without counting a fake APID", () => {
		const value = entry("a", null, null);
		value.record.origin_classes = [];
		const index = indexPortfolio([value]);
		expect(rankPortfolio(index, "apid")[0]).toMatchObject({ label: "APID not recorded", findings: 1, apids: 0 });
		expect(rankPortfolio(index, "check")[0].label).toBe("Check not recorded");
		expect(rankPortfolio(index, "origin")[0]).toMatchObject({ label: "No recorded cause", unassigned: 1 });
	});

	it("does not infer demonstrated evidence from confirmed state or a recorded issue class", () => {
		const value = entry("a", "AP001", "b1_013");
		value.record.state = "confirmed";
		value.record.origin_classes = ["production_defect", "production_defect"];
		const index = indexPortfolio([value]);
		expect(rankPortfolio(index, "origin")).toEqual([
			{
				key: "production_defect",
				label: "production defect",
				findings: 1,
				apids: 1,
				demonstrated: 0,
				candidate: 0,
				unassigned: 1,
			},
		]);
		expect(filterPortfolio(index, "", "confirmed", "unassigned")).toHaveLength(1);
	});

	it("matches visible check labels, raw IDs, mixed case, breakpoint titles, and pipeline parts", () => {
		const index = indexPortfolio([entry("a", "AP001", "charge_completeness.b1_013", [cause("c1", "B22", false)])]);
		for (const query of [
			"B1 013",
			"b1_013",
			"B1-013",
			"AP001 B1 013",
			"charge_completeness.b1_013",
			"b22",
			"resolve and evaluate",
			"check execution",
		]) {
			expect(filterPortfolio(index, query, "", "all"), query).toHaveLength(1);
		}
		expect(filterPortfolio(index, "B15", "", "all")).toEqual([]);
	});

	it("treats exact check and breakpoint searches as identifiers rather than incidental prose mentions", () => {
		const a = entry("a", "AP001", "billing.b1_013", [cause("c1", "B22", false)]);
		const b = entry("b", "AP002", "billing.b1_012", [cause("c2", "B15", false)]);
		b.record.causes[0].claim = "Related B1_013 finding mentions B22; this cause belongs to B15.";
		const index = indexPortfolio([a, b]);
		for (const query of ["B1 013", "b1_013", "billing.b1_013", "B22"]) {
			expect(filterPortfolio(index, query, "", "all").map((item) => item.entry)).toEqual([a]);
		}
	});

	it("restricts qualified check searches to their namespace but allows suffix searches across namespaces", () => {
		const billing = entry("a", "AP001", "billing.b1_013");
		const charge = entry("b", "AP002", "charge_completeness.b1_013");
		const index = indexPortfolio([billing, charge]);
		expect(filterPortfolio(index, " Billing.B1_013 ", "", "all").map(({ entry }) => entry)).toEqual([billing]);
		expect(filterPortfolio(index, "charge_completeness.b1_013", "", "all").map(({ entry }) => entry)).toEqual([
			charge,
		]);
		expect(filterPortfolio(index, "B1 013", "", "all").map(({ entry }) => entry)).toEqual([billing, charge]);
		expect(filterPortfolio(index, "other.b1_013", "", "all")).toEqual([]);
	});

	it("combines cohort filters with exact group drill-down and preserves the cohort for other rankings", () => {
		const a = entry("a", "AP001", "b1_013", [cause("c1", "B22", true)]);
		const b = entry("b", "AP002", "b1_013", [cause("c2", "B15", false)]);
		b.record.state = "probable";
		const index = indexPortfolio([a, b, entry("c", "AP003", "b1_012")]);
		const cohort = filterPortfolio(index, "B1 013", "", "all");
		expect(cohort).toHaveLength(2);
		expect(
			drillIntoPortfolio(cohort, { kind: "group", dimension: "breakpoint", key: "B22" }).map((item) => item.entry),
		).toEqual([a]);
		expect(rankPortfolio(cohort, "check")[0].findings).toBe(2);
		expect(filterPortfolio(index, "", "probable", "candidate").map((item) => item.entry)).toEqual([b]);
		expect(filterPortfolio(index, "", "probable", "demonstrated")).toEqual([]);
		expect(drillIntoPortfolio(cohort, { kind: "group", dimension: "breakpoint", key: "B25" })).toEqual([]);
		expect(drillIntoPortfolio(cohort, { kind: "all" })).toBe(cohort);
	});
});
