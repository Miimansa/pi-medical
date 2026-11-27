// Reads attribution sidecars for navigation without upgrading their causal claims.
import { createHash } from "node:crypto";
import { readdir, readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { type Static, Type } from "typebox";
import { Compile } from "typebox/compile";

const text = Type.String();
const nullable = Type.Union([text, Type.Null()]);
const breakpoint = Type.String({ pattern: "^(B(0[0-9]|1[0-9]|2[0-5])|E0[1-4])$" });
const texts = Type.Array(text);
const RecordSchema = Type.Object({
	schema_version: Type.Literal("1.0.0"),
	attribution_id: Type.String({ minLength: 1 }),
	state: Type.Union([
		Type.Literal("confirmed"),
		Type.Literal("probable"),
		Type.Literal("multiple_cause"),
		Type.Literal("unresolved"),
	]),
	disposition: text,
	basis: text,
	subject: Type.Object({
		apid: nullable,
		check_code: nullable,
		assertion: text,
		review_id: nullable,
		evaluation_id: nullable,
		engine_run_id: nullable,
		finding_id: nullable,
	}),
	origin_classes: Type.Array(
		Type.Union([
			Type.Literal("production_defect"),
			Type.Literal("source_data_issue"),
			Type.Literal("evaluator_error"),
			Type.Literal("redaction_effect"),
			Type.Literal("policy_ambiguity"),
			Type.Literal("no_demonstrated_defect"),
			Type.Literal("unknown"),
		]),
	),
	earliest_error: Type.Union([
		Type.Null(),
		Type.Object({
			breakpoint_id: breakpoint,
			assertion: text,
			input_evidence_ids: texts,
			output_evidence_ids: texts,
			contract_evidence_ids: texts,
			prior_boundary_status: text,
			root_cause_ceiling: text,
		}),
	]),
	causes: Type.Array(
		Type.Object({
			id: text,
			breakpoint_id: breakpoint,
			role: text,
			origin_class: text,
			claim: text,
			evidence_ids: texts,
			demonstrated: Type.Boolean(),
		}),
	),
	effects: Type.Array(
		Type.Object({
			from: breakpoint,
			to: breakpoint,
			mechanism: text,
			extent: Type.Union([Type.Literal("observed"), Type.Literal("possible"), Type.Literal("unknown")]),
			evidence_ids: texts,
		}),
	),
	evidence: Type.Array(
		Type.Object({
			id: text,
			kind: text,
			path: text,
			sha256: nullable,
			availability: text,
			locator: text,
			claim: text,
		}),
	),
	gaps: Type.Array(Type.Object({ artifact_or_link: text, impact: text, closure: text })),
	alternative_hypotheses: texts,
	limitations: texts,
	production_outcome: nullable,
	independent_rule_outcome: nullable,
	explanation_error: Type.Union([Type.Null(), Type.Boolean(), text]),
	next_action: text,
});
const recordValidator = Compile(RecordSchema);

export type AttributionRecord = Static<typeof RecordSchema>;

export interface AttributionEntry {
	path: string;
	sha256: string;
	record: AttributionRecord;
}

export interface AttributionCollection {
	entries: AttributionEntry[];
	errors: string[];
}

/** Validates the navigation projection and evidence links, not clinical or causal correctness. */
export function parseAttribution(value: unknown): AttributionRecord {
	// Attribution files are a trust boundary. Extra reviewed fields remain on the original record.
	if (!recordValidator.Check(value)) throw new Error("Invalid attribution navigation fields.");
	const ids = new Set(value.evidence.map((evidence) => evidence.id));
	if (ids.size !== value.evidence.length) throw new Error("Duplicate attribution evidence IDs.");
	const references = value.causes.flatMap((cause) => cause.evidence_ids);
	for (const effect of value.effects) {
		references.push(...effect.evidence_ids);
		if (boundaryOrder(effect.from) >= boundaryOrder(effect.to)) {
			throw new Error("Causal effects must point forward; evaluation cannot cause production findings.");
		}
	}
	if (value.earliest_error)
		references.push(
			...value.earliest_error.input_evidence_ids,
			...value.earliest_error.output_evidence_ids,
			...value.earliest_error.contract_evidence_ids,
		);
	if (references.some((id) => !ids.has(id))) throw new Error("Attribution references missing evidence IDs.");
	return value;
}

/** Returns breakpoint order with the evaluator strictly after frozen production. */
export function boundaryOrder(id: string): number {
	return Number(id.slice(1)) + (id.startsWith("E") ? 26 : 0);
}

/** Reads sidecars under one approved root; invalid records are visible as errors. */
export async function readAttributions(root: string): Promise<AttributionCollection> {
	const entries: AttributionEntry[] = [];
	const errors: string[] = [];
	// An unset optional root means no records, never the process working directory.
	if (root === "") return { entries, errors };
	const canonicalRoot = await realpath(root);
	const directories = [canonicalRoot];
	let files = 0;
	while (directories.length) {
		const directory = directories.pop()!;
		for (const item of await readdir(directory, { withFileTypes: true })) {
			const path = join(directory, item.name);
			if (item.isDirectory()) {
				directories.push(path);
				continue;
			}
			if (!item.isFile() || !item.name.endsWith(".json")) continue;
			if (++files > 2000) throw new Error("Attribution root exceeds 2000 JSON files; select a narrower folder.");
			const location = relative(canonicalRoot, path);
			try {
				const bytes = await readFile(await confinedPath(canonicalRoot, location));
				const value: unknown = JSON.parse(bytes.toString("utf8"));
				// Atlas folders also contain indexes and schemas; distinguish these at the file boundary.
				if (typeof value !== "object" || value === null || !("attribution_id" in value)) continue;
				entries.push({
					path: location,
					sha256: createHash("sha256").update(bytes).digest("hex"),
					record: parseAttribution(value),
				});
			} catch (error) {
				errors.push(`${location}: ${error instanceof Error ? error.message : "Cannot read record."}`);
			}
		}
	}
	return { entries: entries.sort((a, b) => a.record.attribution_id.localeCompare(b.record.attribution_id)), errors };
}

/** Resolves an existing artifact inside its explicit root, including symlink targets. */
export async function confinedPath(root: string, path: string): Promise<string> {
	const canonicalRoot = await realpath(root);
	const destination = await realpath(join(canonicalRoot, path));
	const rel = relative(canonicalRoot, destination);
	if (isAbsolute(path) || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
		throw new Error("Artifact path escapes the configured root.");
	}
	return destination;
}
