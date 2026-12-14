// Resolves original/redacted pairs recorded by a digest-pinned evaluator source manifest.
import { createHash } from "node:crypto";
import { join, sep } from "node:path";
import { Type } from "typebox";
import { Compile } from "typebox/compile";
import { type AttributionRecord, confinedPath } from "./attribution.ts";
import type { ReplayArtifact } from "./replay.ts";
import { hashArtifactFile, readArtifactBytes } from "./replay-artifacts.ts";
import type { ClaimsWorkspace } from "./workspace.ts";

const text = Type.String({ minLength: 1 });
const digest = Type.String({ pattern: "^[0-9a-f]{64}$", maxLength: 64 });
const ids = { apid: text, check_code: text, review_id: text, run_id: text, record_id: text };
const manifestSchema = Compile(
	Type.Object({
		...ids,
		kind: Type.Literal("source_manifest"),
		status: Type.Literal("completed"),
		data: Type.Object({
			resolution: Type.Object({ source_run_id: text, snapshot_id: text }),
			files: Type.Array(Type.Unknown(), { maxItems: 128 }),
		}),
	}),
);
const redactedFile = Compile(
	Type.Object({
		source_variant: Type.Literal("redacted"),
		file_id: text,
		source_name: text,
		path: text,
		original_path: text,
		original_expected_sha256: Type.Union([digest, Type.Null()]),
		expected_sha256: Type.Union([digest, Type.Null()]),
		actual_sha256: Type.Union([digest, Type.Null()]),
		attachment_id: Type.Union([text, Type.Null()]),
		selected_page_numbers: Type.Array(Type.Integer({ minimum: 1 })),
		split_parent: Type.Optional(text),
	}),
);
const auditSchema = Compile(
	Type.Object({
		...ids,
		kind: Type.Literal("audit"),
		status: Type.Literal("completed"),
		data: Type.Object({ records: Type.Array(Type.Object({ record_id: text, relative_path: text, sha256: digest })) }),
	}),
);
const redactedVariant = Compile(Type.Object({ source_variant: Type.Literal("redacted") }));

type LineageFile = { artifactId: string; sha256: string };
type SourcePair = {
	name: string;
	fileId: string | null;
	attachmentId: string | null;
	pages: number[];
	splitParent?: string;
} & ({ kind: "verified"; raw: LineageFile; redacted: LineageFile } | { kind: "unresolved"; reason: string });

export type SourceLineage =
	| { kind: "unresolved"; reason: string }
	| { kind: "recorded"; manifestId: string; sourceRunId: string; snapshotId: string; pairs: SourcePair[] };

/** Verifies the two file versions selected by the evaluator, not the redaction transform or page ancestry. */
export async function sourceLineage(
	workspace: ClaimsWorkspace,
	record: AttributionRecord,
	artifacts: readonly ReplayArtifact[],
): Promise<SourceLineage> {
	const { apid, check_code: check, review_id: review } = record.subject;
	if (
		!apid ||
		!/^AP[A-Za-z0-9_-]+$/.test(apid) ||
		!check ||
		!review ||
		!/^[a-zA-Z0-9_.-]+$/.test(check) ||
		check === "." ||
		check === ".."
	) {
		return { kind: "unresolved", reason: "An exact APID, check, and review ID are required." };
	}
	if (!artifacts.length) return { kind: "unresolved", reason: "No claim-scoped files are available." };
	const root = workspace.roots.evaluations;
	const manifestPath = join("03_sources", apid, check, "manifest.json");
	const auditPath = join("05_reconciliations", apid, check, "audit.json");
	try {
		let pin = citedDigest(record, root, manifestPath);
		let expectedAuditRun: string | undefined;
		let expectedManifestId: string | undefined;
		if (!pin) {
			const auditPin = citedDigest(record, root, auditPath);
			if (!auditPin)
				return { kind: "unresolved", reason: "No digest-pinned evaluator source manifest or audit is cited." };
			const audit = await pinnedJson(root, auditPath, auditPin);
			if (
				!auditSchema.Check(audit) ||
				audit.apid !== apid ||
				audit.check_code !== check ||
				audit.review_id !== review
			) {
				return { kind: "unresolved", reason: "The pinned audit belongs to a different or incomplete review." };
			}
			const entries = audit.data.records.filter((entry) =>
				/^records\/source_manifest\/[^/\\]+\.json$/.test(entry.relative_path),
			);
			if (
				entries.length !== 1 ||
				entries[0].relative_path !== `records/source_manifest/${entries[0].record_id}.json`
			) {
				return { kind: "unresolved", reason: "The pinned audit does not identify a unique source manifest." };
			}
			pin = entries[0].sha256;
			expectedManifestId = entries[0].record_id;
			expectedAuditRun = audit.run_id;
		}
		const manifest = await pinnedJson(root, manifestPath, pin);
		if (
			!manifestSchema.Check(manifest) ||
			manifest.apid !== apid ||
			manifest.check_code !== check ||
			manifest.review_id !== review ||
			(expectedManifestId !== undefined &&
				(manifest.record_id !== expectedManifestId || manifest.run_id !== expectedAuditRun))
		) {
			return { kind: "unresolved", reason: "The pinned source manifest does not match this completed review." };
		}
		return {
			kind: "recorded",
			manifestId: manifest.record_id,
			sourceRunId: manifest.data.resolution.source_run_id,
			snapshotId: manifest.data.resolution.snapshot_id,
			pairs: await matchPairs(manifest.data.files, workspace, artifacts, apid),
		};
	} catch {
		return {
			kind: "unresolved",
			reason: "The cited source manifest or audit is unavailable, ambiguous, or does not match its SHA-256.",
		};
	}
}

const maxManifestSize = 1024 * 1024;
const maxSourceSize = 32 * 1024 * 1024;

function citedDigest(record: AttributionRecord, root: string, path: string): string | undefined {
	const absolute = join(root, path);
	const portable = path.split(sep).join("/");
	const pins = new Set(
		record.evidence
			.filter((item) => item.kind === "captured_artifact" && (item.path === absolute || item.path === portable))
			.map((item) => item.sha256),
	);
	if (!pins.size) return undefined;
	const [pin] = pins;
	if (pins.size !== 1 || !pin || !/^[0-9a-f]{64}$/.test(pin) || pin.length !== 64)
		throw new Error("Invalid evidence digest.");
	return pin;
}

async function pinnedJson(root: string, path: string, digest: string): Promise<unknown> {
	const bytes = await readArtifactBytes(await confinedPath(root, path), maxManifestSize);
	if (createHash("sha256").update(bytes).digest("hex") !== digest)
		throw new Error("Pinned source evidence digest mismatch.");
	return JSON.parse(bytes.toString("utf8"));
}

async function matchPairs(
	files: unknown[],
	workspace: ClaimsWorkspace,
	artifacts: readonly ReplayArtifact[],
	apid: string,
): Promise<SourcePair[]> {
	const raw = new Map<string, ReplayArtifact>();
	const redacted = new Map<string, ReplayArtifact>();
	const claimPrefix = `${apid}${sep}`;
	for (const artifact of artifacts) {
		if (!artifact.path.startsWith(claimPrefix)) continue;
		if (artifact.root === "raw") raw.set(join(workspace.roots.raw, artifact.path), artifact);
		else if (artifact.root === "redacted") redacted.set(join(workspace.roots.redacted, artifact.path), artifact);
	}
	const pairs: SourcePair[] = [];
	const checked = new Map<string, string | undefined>();
	for (const file of files) {
		if (!redactedVariant.Check(file)) continue;
		if (!redactedFile.Check(file)) {
			pairs.push({
				kind: "unresolved",
				name: "Redacted source entry",
				fileId: null,
				attachmentId: null,
				pages: [],
				reason: "The manifest does not record a complete source pair.",
			});
			continue;
		}
		const identity = {
			name: file.source_name,
			fileId: file.file_id,
			attachmentId: file.attachment_id,
			pages: [...new Set(file.selected_page_numbers)].sort((a, b) => a - b),
			splitParent: file.split_parent,
		};
		const original = raw.get(file.original_path);
		const derivative = redacted.get(file.path);
		if (
			!original ||
			!derivative ||
			!file.attachment_id ||
			!file.original_expected_sha256 ||
			!file.actual_sha256 ||
			file.expected_sha256 !== file.actual_sha256
		) {
			pairs.push({
				...identity,
				kind: "unresolved",
				reason: "The manifest does not bind both file versions in the configured source roots.",
			});
			continue;
		}
		const originalHash = await availableDigest(original);
		const redactedHash = await availableDigest(derivative);
		if (originalHash !== file.original_expected_sha256 || redactedHash !== file.actual_sha256) {
			pairs.push({
				...identity,
				kind: "unresolved",
				reason: "At least one source file is unavailable or does not match its recorded SHA-256.",
			});
			continue;
		}
		pairs.push({
			...identity,
			kind: "verified",
			raw: { artifactId: original.id, sha256: originalHash },
			redacted: { artifactId: derivative.id, sha256: redactedHash },
		});
	}
	return pairs;

	async function availableDigest(artifact: ReplayArtifact): Promise<string | undefined> {
		if (checked.has(artifact.id)) return checked.get(artifact.id);
		let value: string | undefined;
		try {
			value = await hashArtifactFile(await confinedPath(workspace.roots[artifact.root], artifact.path), {
				maxBytes: maxSourceSize,
			});
		} catch {
			// Missing or changed source bytes do not invalidate other manifest pairs.
		}
		checked.set(artifact.id, value);
		return value;
	}
}
