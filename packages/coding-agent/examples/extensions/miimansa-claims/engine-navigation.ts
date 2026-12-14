// Identifies a historical engine output and locates the extraction files its finding names.
import { createHash } from "node:crypto";
import { join, sep } from "node:path";
import { type Static, Type } from "typebox";
import { Compile } from "typebox/compile";
import { type AttributionRecord, confinedPath } from "./attribution.ts";
import type { ReplayArtifact } from "./replay.ts";
import { hashArtifactFile, readArtifactBytes } from "./replay-artifacts.ts";
import { type RunCapture, readRunCapture } from "./replay-run-binding.ts";
import type { ClaimsWorkspace } from "./workspace.ts";

type EngineInput = { instanceId: string; sourcePath: string } & (
	| { kind: "verified"; artifactId: string; sha256: string }
	| { kind: "inferred"; artifactId: string }
	| { kind: "unresolved"; reason: string }
);

export type EngineNavigation =
	| { kind: "unresolved"; reason: string }
	| {
			kind: "verified";
			runId: string;
			artifactId: string;
			sha256: string;
			inputs: EngineInput[];
			captureIssue?: string;
	  };

const envelopeSchema = Compile(
	Type.Object({ claim: Type.Object({ id: Type.String() }), findings: Type.Array(Type.Unknown()) }),
);
const findingShape = Type.Object({
	id: Type.String(),
	rule: Type.Object({ name: Type.String() }),
	evidence: Type.Array(Type.Unknown()),
});
const findingSchema = Compile(findingShape);
const documentSchema = Compile(
	Type.Object({
		document: Type.Object({ instance_id: Type.String({ minLength: 1 }), source_path: Type.String({ minLength: 1 }) }),
	}),
);

/** Verifies canonical output bytes and, where a trusted run capture exists, exact B17 extraction inputs. */
export async function engineNavigation(
	workspace: ClaimsWorkspace,
	record: AttributionRecord,
	artifacts: readonly ReplayArtifact[],
): Promise<EngineNavigation> {
	const { apid, engine_run_id: runId, finding_id: findingId, check_code: check } = record.subject;
	if (!apid || !runId || !findingId || !check) {
		return { kind: "unresolved", reason: "Attribution has no exact engine run, finding, and check identity." };
	}
	const immutable = ["claims", apid, `${runId}.json`].join(sep);
	const candidates = artifacts.filter(
		(artifact) => artifact.root === "checks" && (artifact.path === immutable || artifact.path === `${apid}.json`),
	);
	// Prefer the engine's run-keyed artifact over its mutable APID alias.
	candidates.sort((a, b) => Number(b.path === immutable) - Number(a.path === immutable));
	for (const artifact of candidates) {
		let value: unknown;
		let digest: Buffer;
		try {
			const bytes = await readArtifactBytes(
				await confinedPath(workspace.roots.checks, artifact.path),
				maxEnvelopeBytes,
			);
			digest = createHash("sha256").update(bytes).digest();
			if (outputRunId(digest) !== runId) continue;
			value = JSON.parse(bytes.toString("utf8"));
		} catch {
			// An unavailable or malformed output must not displace the existing evaluator navigation.
			continue;
		}
		if (!envelopeSchema.Check(value) || value.claim.id !== apid) continue;
		let finding: Static<typeof findingShape> | undefined;
		for (const item of value.findings) {
			if (!findingSchema.Check(item) || (item.id !== findingId && item.rule.name !== check)) continue;
			if (finding)
				return {
					kind: "unresolved",
					reason: "The recorded engine output has ambiguous finding or check identity.",
				};
			finding = item;
		}
		if (finding?.id !== findingId || finding.rule.name !== check) continue;
		const inputs = projectInputs(apid, finding.evidence, artifacts);
		const captureIssue = inputs.some((input) => input.kind === "inferred")
			? await verifyConsumption(workspace, record, apid, runId, inputs, artifacts)
			: undefined;
		return {
			kind: "verified",
			runId,
			artifactId: artifact.id,
			sha256: digest.toString("hex"),
			inputs,
			captureIssue,
		};
	}
	return {
		kind: "unresolved",
		reason: "No readable engine output matches the recorded run, APID, check, and finding.",
	};
}

async function verifyConsumption(
	workspace: ClaimsWorkspace,
	record: AttributionRecord,
	apid: string,
	runId: string,
	inputs: EngineInput[],
	artifacts: readonly ReplayArtifact[],
): Promise<string | undefined> {
	const root = workspace.roots.checks;
	const path = join("claims", apid, `${runId}.run-capture.json`);
	const capturePath = join(root, path);
	// A file discovered on disk is not an authority. The reviewed attribution must pin the capture.
	const hashes = new Set(
		record.evidence
			.filter(
				(item) =>
					item.path === capturePath &&
					item.kind === "captured_artifact" &&
					item.availability === "captured_verified",
			)
			.map((item) => item.sha256),
	);
	if (!hashes.size) return undefined;
	const [sha256] = hashes;
	if (hashes.size !== 1 || !sha256 || !/^[0-9a-f]{64}$/.test(sha256)) {
		return "The attribution does not pin a unique run capture SHA-256.";
	}
	let capture: RunCapture;
	try {
		capture = await readRunCapture(await confinedPath(root, path), runId, sha256);
	} catch {
		return "The recorded run capture could not be verified. Filename links remain inferred.";
	}
	const capturedInputs = new Map<string, string | null>();
	for (const input of capture.inputs) {
		if (input.breakpoint_id !== "B17" || input.artifact.root_id !== "extraction" || input.locator !== undefined)
			continue;
		const path = input.artifact.path.split("/").join(sep);
		capturedInputs.set(path, capturedInputs.has(path) ? null : input.artifact.sha256);
	}
	const paths = new Map(
		artifacts.filter((artifact) => artifact.root === "extraction").map((artifact) => [artifact.id, artifact.path]),
	);
	// A document can be cited multiple times; verify a body at most once for this request.
	const verdicts = new Map<string, { kind: "verified"; sha256: string } | { kind: "unresolved"; reason: string }>();
	for (const [index, input] of inputs.entries()) {
		if (input.kind !== "inferred") continue;
		const path = paths.get(input.artifactId)!;
		const digest = capturedInputs.get(path);
		if (digest === undefined) continue;
		let verdict = verdicts.get(path);
		if (!verdict) {
			verdict = await verifyCapturedBody(workspace.roots.extraction, path, digest);
			verdicts.set(path, verdict);
		}
		const { instanceId, sourcePath, artifactId } = input;
		inputs[index] =
			verdict.kind === "verified"
				? { instanceId, sourcePath, artifactId, ...verdict }
				: { instanceId, sourcePath, ...verdict };
	}
	return undefined;
}

const maxExtractionBytes = 32 * 1024 * 1024;

async function verifyCapturedBody(root: string, path: string, sha256: string | null) {
	if (sha256 === null)
		return {
			kind: "unresolved",
			reason: "The run capture lists this extraction body more than once at B17.",
		} as const;
	try {
		const digest = await hashArtifactFile(await confinedPath(root, path), { maxBytes: maxExtractionBytes });
		if (digest === sha256) return { kind: "verified", sha256 } as const;
		return { kind: "unresolved", reason: "Current extraction bytes do not match the B17 input SHA-256." } as const;
	} catch {
		return {
			kind: "unresolved",
			reason: "Cannot verify the current extraction file against the B17 capture.",
		} as const;
	}
}

const maxEnvelopeBytes = 32 * 1024 * 1024;

function outputRunId(digest: Buffer): string {
	// The runner stores canonical JSON and stamps the first 128 hash bits as UUIDv8.
	const hex = digest.toString("hex", 0, 16);
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${(((digest[8] >> 4) & 3) | 8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20)}`;
}

function projectInputs(
	apid: string,
	evidence: readonly unknown[],
	artifacts: readonly ReplayArtifact[],
): EngineInput[] {
	const keys = new Map<string, ReplayArtifact | null>();
	for (const artifact of artifacts) {
		if (artifact.root !== "extraction" || !artifact.path.endsWith("_combined.json")) continue;
		const [claim, template, ...parts] = artifact.path.slice(0, -5).split(sep);
		if (claim !== apid || !template || !parts.length) continue;
		// The v5 loader flattens the path inside a template with double underscores.
		const key = `${template}.${parts.join("__")}`;
		keys.set(key, keys.has(key) ? null : artifact);
	}
	const sources = new Map<string, Set<string>>();
	for (const item of evidence) {
		if (!documentSchema.Check(item)) continue;
		const { instance_id, source_path } = item.document;
		let paths = sources.get(instance_id);
		if (!paths) {
			paths = new Set();
			sources.set(instance_id, paths);
		}
		paths.add(source_path);
	}
	const inputs: EngineInput[] = [];
	for (const [instanceId, paths] of sources) {
		for (const sourcePath of paths) {
			const candidate = paths.size === 1 ? keys.get(sourcePath) : null;
			inputs.push(
				candidate
					? { kind: "inferred", instanceId, sourcePath, artifactId: candidate.id }
					: {
							kind: "unresolved",
							instanceId,
							sourcePath,
							reason:
								candidate === null
									? "Ambiguous extraction reference."
									: "No current extraction body matches the recorded document path.",
						},
			);
		}
	}
	return inputs;
}
