// Validates correction and replay sidecars without changing the reviewed attribution record.
import { type Static, Type } from "typebox";
import { Compile } from "typebox/compile";
import { type AttributionEntry, boundaryOrder } from "./attribution.ts";

const closed = { additionalProperties: false };
const text = Type.String({ pattern: "\\S" });
const sha256 = Type.String({ pattern: "^[0-9a-f]{64}$", maxLength: 64 });
/** IDs of defined production and evaluator boundaries. */
export const ReplayBreakpoint = Type.String({ pattern: "^(B(0[0-9]|1[0-9]|2[0-5])|E0[1-4])$", maxLength: 3 });
/** A byte-addressed file within an explicitly configured root. */
export const ReplayArtifactReference = Type.Object(
	{
		root_id: text,
		path: Type.String({
			pattern: "^(?!.*(?:^|/)\\.{1,2}(?:/|$))[^/\\\\:\\x00-\\x1f]+(?:/[^/\\\\:\\x00-\\x1f]+)*(?![\\s\\S])",
		}),
		sha256,
	},
	closed,
);
const comparisonFields = {
	baseline: Type.Object({ run_id: text, artifact: ReplayArtifactReference, locator: Type.Optional(text) }, closed),
	replay: Type.Object({ artifact: ReplayArtifactReference, locator: Type.Optional(text) }, closed),
	outcome: Type.Union([Type.Literal("changed"), Type.Literal("unchanged"), Type.Literal("regression")]),
	observation: text,
};
const sharedFields = {
	schema_version: Type.Literal("1.0.0"),
	replay_record_id: text,
	attribution: Type.Object({ id: text, sha256 }, closed),
	correction: Type.Object(
		{
			breakpoint_id: ReplayBreakpoint,
			scope: text,
			original_run_id: text,
			original: ReplayArtifactReference,
			replacement: ReplayArtifactReference,
		},
		closed,
	),
	pins: Type.Array(
		Type.Object(
			{
				component: text,
				code_revision: Type.String({ pattern: "^(?:[0-9a-f]{40}|(?:sha256:)?[0-9a-f]{64})(?![\\s\\S])" }),
				config: ReplayArtifactReference,
				policy: ReplayArtifactReference,
			},
			closed,
		),
		{ minItems: 1 },
	),
	gaps: Type.Array(Type.Object({ artifact_or_link: text, impact: text, closure: text }, closed)),
};

/** Closed wire schema for planned corrections and executed replay observations. */
export const ReplayRecordSchema = Type.Union([
	Type.Object({ ...sharedFields, status: Type.Literal("planned") }, closed),
	Type.Object(
		{
			...sharedFields,
			status: Type.Literal("executed"),
			run: Type.Object({ id: text, output_root_id: text, manifest: ReplayArtifactReference }, closed),
			boundary_output: Type.Object(comparisonFields, closed),
			downstream: Type.Array(Type.Object({ breakpoint_id: ReplayBreakpoint, ...comparisonFields }, closed)),
			controls: Type.Array(Type.Object({ breakpoint_id: ReplayBreakpoint, ...comparisonFields }, closed)),
		},
		closed,
	),
]);

export type ReplayRecord = Static<typeof ReplayRecordSchema>;

type ExecutedReplay = Extract<ReplayRecord, { status: "executed" }>;
const validator = Compile(ReplayRecordSchema);

/** Checks shape, exact attribution linkage and internal replay consistency; does not open artifacts. */
export function parseReplayRecord(value: unknown, attribution: AttributionEntry): ReplayRecord {
	if (!validator.Check(value)) throw new Error("Invalid correction/replay record fields.");
	if (value.attribution.id !== attribution.record.attribution_id || value.attribution.sha256 !== attribution.sha256) {
		throw new Error("Correction/replay record does not match attribution ID and file hash.");
	}
	const { breakpoint_id, original, replacement } = value.correction;
	if (
		attribution.record.earliest_error?.breakpoint_id !== breakpoint_id &&
		!attribution.record.causes.some((cause) => cause.demonstrated && cause.breakpoint_id === breakpoint_id)
	) {
		throw new Error("Correction must target a demonstrated attribution breakpoint.");
	}
	if (
		original.sha256 === replacement.sha256 ||
		(original.root_id === replacement.root_id && original.path === replacement.path)
	) {
		throw new Error("Replacement must identify different bytes at a separate artifact location.");
	}
	const components = new Set<string>();
	for (const { component } of value.pins) {
		if (components.has(component)) throw new Error(`Duplicate replay pin for ${component}.`);
		components.add(component);
	}
	if (value.status === "executed") validateExecution(value);
	return value;
}

function validateExecution(record: ExecutedReplay): void {
	const { run, correction, boundary_output } = record;
	if (correction.original_run_id === run.id || boundary_output.baseline.run_id !== correction.original_run_id) {
		throw new Error("The corrected boundary must compare the original run with a distinct replay run.");
	}
	if (
		run.manifest.root_id !== run.output_root_id ||
		correction.original.root_id === run.output_root_id ||
		correction.replacement.root_id === run.output_root_id
	) {
		throw new Error("Replay requires a separate output root containing its run manifest.");
	}
	for (const { config, policy } of record.pins) {
		if (config.root_id === run.output_root_id || policy.root_id === run.output_root_id) {
			throw new Error("Frozen config and policy pins must be outside the replay output root.");
		}
	}
	validateComparison(boundary_output, run);
	for (const comparison of record.downstream) {
		if (boundaryOrder(comparison.breakpoint_id) <= boundaryOrder(correction.breakpoint_id)) {
			throw new Error("Downstream replay comparisons must follow the corrected breakpoint.");
		}
		validateComparison(comparison, run);
	}
	for (const comparison of record.controls) validateComparison(comparison, run);
}

function validateComparison(comparison: ExecutedReplay["boundary_output"], run: ExecutedReplay["run"]): void {
	if (
		comparison.baseline.run_id === run.id ||
		comparison.baseline.artifact.root_id === run.output_root_id ||
		comparison.replay.artifact.root_id !== run.output_root_id
	) {
		throw new Error("Comparisons must separate frozen baseline artifacts from replay outputs.");
	}
}
