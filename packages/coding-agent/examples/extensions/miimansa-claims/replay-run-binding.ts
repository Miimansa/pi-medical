// Binds replay artifacts to exact input and output entries in trusted run captures.
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { type Static, Type } from "typebox";
import { Compile } from "typebox/compile";
import { boundaryOrder } from "./attribution.ts";
import { verifyReplayArtifacts } from "./replay-artifacts.ts";
import { ReplayArtifactReference, ReplayBreakpoint, type ReplayRecord } from "./replay-record.ts";

const text = Type.String({ pattern: "\\S" });
const closed = { additionalProperties: false };
const entryFields = {
	breakpoint_id: ReplayBreakpoint,
	artifact: ReplayArtifactReference,
	locator: Type.Optional(text),
};
/** Wire format for an explicitly captured run input/output ledger. */
export const RunCaptureSchema = Type.Object(
	{
		kind: Type.Literal("claims_run_capture"),
		schema_version: Type.Literal("1.0.0"),
		run_id: text,
		inputs: Type.Array(
			Type.Object(
				{
					...entryFields,
					source: Type.Union([
						Type.Object({ kind: Type.Literal("external") }, closed),
						Type.Object(
							{ kind: Type.Literal("produced"), run_id: text, breakpoint_id: ReplayBreakpoint },
							closed,
						),
					]),
				},
				closed,
			),
		),
		outputs: Type.Array(Type.Object(entryFields, closed)),
	},
	closed,
);
const validator = Compile(RunCaptureSchema);

type Capture = Static<typeof RunCaptureSchema>;
type Artifact = ReplayRecord["correction"]["original"];
type Entry = Capture["outputs"][number];

/** Verifies replay bytes and exact run entries using explicitly supplied, trusted historical captures. */
export async function verifyReplayRunBindings(
	record: ReplayRecord,
	historicalCaptures: ReadonlyMap<string, Artifact>,
	roots: ReadonlyMap<string, string>,
): Promise<ReadonlyMap<Artifact, string>> {
	const replayRun = record.status === "executed" ? record.run : undefined;
	if (replayRun !== undefined) {
		if (historicalCaptures.has(replayRun.id)) throw new Error("Replay run ID collides with a historical capture.");
		for (const capture of historicalCaptures.values()) {
			if (capture.root_id === replayRun.output_root_id)
				throw new Error("Historical captures must be outside the replay output root.");
		}
	}
	const paths = await verifyReplayArtifacts(record, roots, historicalCaptures.values());
	const history = new Map<string, Capture>();
	async function historicalRun(id: string): Promise<Capture> {
		const cached = history.get(id);
		if (cached) return cached;
		const capture = await readCapture(id, historicalCaptures.get(id), paths);
		history.set(id, capture);
		return capture;
	}

	const { correction } = record;
	const originalRun = await historicalRun(correction.original_run_id);
	const original = { breakpoint_id: correction.breakpoint_id, artifact: correction.original };
	const input = requireEntry(originalRun.inputs, original, originalRun.run_id, "input");
	if (input.source.kind === "produced") {
		const producer = await historicalRun(input.source.run_id);
		if (boundaryOrder(input.source.breakpoint_id) >= boundaryOrder(correction.breakpoint_id)) {
			throw new Error("Historical producer breakpoint must precede its consumer.");
		}
		requireEntry(
			producer.outputs,
			{ ...original, breakpoint_id: input.source.breakpoint_id },
			producer.run_id,
			"output",
		);
	}
	if (record.status === "planned") return paths;

	const replay = await readCapture(record.run.id, record.run.manifest, paths);
	requireEntry(replay.inputs, { ...original, artifact: correction.replacement }, replay.run_id, "input");
	await compare(record.boundary_output, correction.breakpoint_id);
	for (const comparison of record.downstream) await compare(comparison, comparison.breakpoint_id);
	for (const comparison of record.controls) await compare(comparison, comparison.breakpoint_id);
	return paths;

	async function compare(
		comparison: Extract<ReplayRecord, { status: "executed" }>["boundary_output"],
		breakpoint_id: string,
	) {
		const historical = await historicalRun(comparison.baseline.run_id);
		requireEntry(historical.outputs, { breakpoint_id, ...comparison.baseline }, historical.run_id, "output");
		requireEntry(replay.outputs, { breakpoint_id, ...comparison.replay }, replay.run_id, "output");
	}
}

function requireEntry<T extends Entry>(
	entries: readonly T[],
	expected: Entry,
	runId: string,
	direction: "input" | "output",
): T {
	const { breakpoint_id, artifact, locator } = expected;
	let match: T | undefined;
	for (const entry of entries) {
		if (
			entry.breakpoint_id === breakpoint_id &&
			entry.locator === locator &&
			entry.artifact.root_id === artifact.root_id &&
			entry.artifact.path === artifact.path
		) {
			if (match)
				throw new Error(
					`Run ${runId} records an ambiguous ${direction} at ${breakpoint_id} for ${artifact.root_id}:${artifact.path}.`,
				);
			match = entry;
		}
	}
	if (!match || match.artifact.sha256 !== artifact.sha256) {
		throw new Error(
			`Run ${runId} has no exact ${direction} at ${breakpoint_id} for ${artifact.root_id}:${artifact.path}.`,
		);
	}
	return match;
}

const MAX_CAPTURE_BYTES = 1024 * 1024;

async function readCapture(
	id: string,
	artifact: Artifact | undefined,
	paths: ReadonlyMap<Artifact, string>,
): Promise<Capture> {
	const path = artifact && paths.get(artifact);
	if (!artifact || !path) throw new Error(`Run ${id} has no verified capture.`);
	const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
	try {
		const stats = await file.stat();
		if (!stats.isFile() || stats.size > MAX_CAPTURE_BYTES)
			throw new Error(`Run ${id} requires a regular capture file of at most 1 MiB.`);
		const bytes = Buffer.allocUnsafe(stats.size + 1);
		let length = 0;
		while (length < bytes.length) {
			const { bytesRead } = await file.read(bytes, length, bytes.length - length, length);
			if (bytesRead === 0) break;
			length += bytesRead;
		}
		const contents = bytes.subarray(0, length);
		// Check the bytes being parsed, not just the earlier streaming verification of the path.
		if (length !== stats.size || createHash("sha256").update(contents).digest("hex") !== artifact.sha256) {
			throw new Error(`Run ${id} capture changed before parsing.`);
		}
		const value: unknown = JSON.parse(contents.toString("utf8"));
		if (!validator.Check(value)) throw new Error(`Run ${id} capture lacks an exact input/output ledger.`);
		if (value.run_id !== id) throw new Error(`Run ${id} capture declares a different run ID.`);
		return value;
	} finally {
		await file.close();
	}
}
