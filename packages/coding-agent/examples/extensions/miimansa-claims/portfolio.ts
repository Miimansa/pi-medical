// Projects saved attribution records into portfolio rankings without upgrading causal claims.
import type { AttributionEntry, AttributionRecord } from "./attribution.ts";

export type PortfolioDimension = "apid" | "check" | "stage" | "breakpoint" | "origin";
export type CauseEvidence = "all" | "demonstrated" | "candidate" | "unassigned";
export type PortfolioFilter = { kind: "all" } | { kind: "group"; dimension: PortfolioDimension; key: string };
export interface PortfolioGroup {
	key: string;
	label: string;
	evidence: Exclude<CauseEvidence, "all">;
}
export interface PortfolioEntry {
	entry: AttributionEntry;
	checkCode: string;
	search: string;
	evidence: Exclude<CauseEvidence, "all">;
	groups: Record<PortfolioDimension, PortfolioGroup[]>;
}
export interface PortfolioRow {
	key: string;
	label: string;
	findings: number;
	apids: number;
	demonstrated: number;
	candidate: number;
	unassigned: number;
}

const productionTitles = [
	"Upload and cohort",
	"Render and orient",
	"OCR and alignment",
	"Dedup and exclusion",
	"Photo, film, quality",
	"Card splitting",
	"Preprocessing handoff",
	"Prepare sources",
	"Package and families",
	"Model routing",
	"Group and select",
	"Classification output",
	"Bind extraction jobs",
	"Assemble pages",
	"Generate and parse",
	"Merge and repair",
	"Extraction publication",
	"Load documents",
	"Canonicalize forms",
	"Aggregate and package",
	"Patient filtering",
	"Rule activation/scope",
	"Resolve and evaluate",
	"Build finding",
	"Quality adjustment",
	"Persist verdict",
];
const evaluatorTitles = ["Freeze and bind rule", "Resolve/redact pages", "Observe and calculate", "Judge and audit"];

/** Returns the pipeline boundary name used in rankings and individual maps. */
export function breakpointTitle(id: string): string {
	return (id.startsWith("E") ? evaluatorTitles[Number(id.slice(1)) - 1] : productionTitles[Number(id.slice(1))])!;
}

/** Labels saved investigation state independently of cause demonstration. */
export function stateLabel(state: AttributionRecord["state"]): string {
	return {
		confirmed: "Reviewed",
		probable: "Likely cause",
		multiple_cause: "Multiple causes",
		unresolved: "Unresolved",
	}[state];
}

/** Formats the check identifier consistently in search results and rankings. */
export function checkLabel(code: string | null): string {
	return code ? code.split(".").at(-1)!.replaceAll("_", " ").toUpperCase() : "Check not recorded";
}

/** Makes displayed and raw identifiers equivalent while preserving token boundaries. */
export function normalizeSearch(value: string): string {
	return value
		.toLowerCase()
		.replace(/[_.\s-]+/g, " ")
		.trim();
}

/** Indexes each finding once; effects are deliberately excluded from cause grouping. */
export function indexPortfolio(entries: AttributionEntry[]): PortfolioEntry[] {
	return entries.map((entry) => {
		const r = entry.record;
		const evidence = causeEvidence(r.causes);
		const boundaries = new Map<string, AttributionRecord["causes"]>();
		const stages = new Map<string, AttributionRecord["causes"]>();
		for (const cause of r.causes) {
			const boundary = boundaries.get(cause.breakpoint_id) ?? [];
			boundary.push(cause);
			boundaries.set(cause.breakpoint_id, boundary);
			const stage = pipelinePart(cause.breakpoint_id);
			const causes = stages.get(stage) ?? [];
			causes.push(cause);
			stages.set(stage, causes);
		}
		const origins = new Set([...r.origin_classes, ...r.causes.map((cause) => cause.origin_class)]);
		const groups: PortfolioEntry["groups"] = {
			apid: [{ key: r.subject.apid ?? "", label: r.subject.apid || "APID not recorded", evidence }],
			check: [
				{
					key: normalizeSearch(checkLabel(r.subject.check_code)),
					label: checkLabel(r.subject.check_code),
					evidence,
				},
			],
			stage: [...stages].map(([key, causes]) => ({ key, label: key, evidence: causeEvidence(causes) })),
			breakpoint: [...boundaries].map(([key, causes]) => ({
				key,
				label: `${key} · ${breakpointTitle(key)}`,
				evidence: causeEvidence(causes),
			})),
			origin: [...origins].map((key) => ({
				key,
				label: key.replaceAll("_", " "),
				evidence: causeEvidence(r.causes.filter((cause) => cause.origin_class === key)),
			})),
		};
		for (const dimension of ["stage", "breakpoint", "origin"] as const) {
			if (!groups[dimension].length)
				groups[dimension].push({ key: "", label: "No recorded cause", evidence: "unassigned" });
		}
		const search = normalizeSearch(
			[
				r.subject.apid,
				r.subject.check_code,
				checkLabel(r.subject.check_code),
				r.subject.assertion,
				r.attribution_id,
				...r.causes.map((cause) => cause.claim),
				...Object.values(groups).flatMap((values) => values.map((group) => group.label)),
			].join(" "),
		);
		return { entry, checkCode: normalizeSearch(r.subject.check_code ?? ""), search, evidence, groups };
	});
}

/** Filters the imported cohort by search, investigation state, and cause evidence. */
export function filterPortfolio(
	index: PortfolioEntry[],
	query: string,
	state: string,
	evidence: CauseEvidence,
): PortfolioEntry[] {
	const normalized = normalizeSearch(query);
	const qualified = /^[\w-]+(?:\.[\w-]+)+$/.test(query.trim());
	const tokens = qualified ? [] : normalized.split(" ").filter(Boolean);
	// An exact check identifier means that check, not incidental mentions in another finding's cause prose.
	const exactCheck = !qualified && index.some((item) => item.groups.check[0].key === normalized);
	const exactBoundary = /^(b\d{2}|e0[1-4])$/.test(normalized) ? normalized.toUpperCase() : undefined;
	return index.filter(
		(item) =>
			(!state || item.entry.record.state === state) &&
			(evidence === "all" || item.evidence === evidence) &&
			(qualified
				? item.checkCode === normalized
				: exactCheck
					? item.groups.check[0].key === normalized
					: exactBoundary
						? item.groups.breakpoint.some((group) => group.key === exactBoundary)
						: tokens.every((token) => item.search.includes(token))),
	);
}

/** Narrows a cohort to one ranking row without changing that cohort's rankings. */
export function drillIntoPortfolio(cohort: PortfolioEntry[], filter: PortfolioFilter): PortfolioEntry[] {
	if (filter.kind === "all") return cohort;
	return cohort.filter((item) => item.groups[filter.dimension].some((group) => group.key === filter.key));
}

/** Counts distinct findings and APIDs per group, including ties and missing causes. */
export function rankPortfolio(cohort: PortfolioEntry[], dimension: PortfolioDimension): PortfolioRow[] {
	const rows = new Map<string, { row: PortfolioRow; apids: Set<string> }>();
	for (const item of cohort) {
		for (const group of item.groups[dimension]) {
			let value = rows.get(group.key);
			if (!value) {
				value = {
					row: {
						key: group.key,
						label: group.label,
						findings: 0,
						apids: 0,
						demonstrated: 0,
						candidate: 0,
						unassigned: 0,
					},
					apids: new Set(),
				};
				rows.set(group.key, value);
			}
			value.row.findings++;
			value.row[group.evidence]++;
			if (item.entry.record.subject.apid) value.apids.add(item.entry.record.subject.apid);
		}
	}
	return [...rows.values()]
		.map(({ row, apids }) => ({ ...row, apids: apids.size }))
		.sort((a, b) => b.findings - a.findings || a.label.localeCompare(b.label));
}

function causeEvidence(causes: AttributionRecord["causes"]): Exclude<CauseEvidence, "all"> {
	return causes.some((cause) => cause.demonstrated) ? "demonstrated" : causes.length ? "candidate" : "unassigned";
}

function pipelinePart(id: string): string {
	if (id.startsWith("E")) return "Independent evaluator";
	const number = Number(id.slice(1));
	if (number <= 6) return "Preprocessing (B00–B06)";
	if (number <= 11) return "Classification (B07–B11)";
	if (number <= 16) return "Extraction (B12–B16)";
	return "Check execution (B17–B25)";
}
