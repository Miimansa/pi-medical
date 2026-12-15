// Resolves and hashes the files named by a validated correction/replay record.
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open, realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, sep } from "node:path";
import { confinedPath } from "./attribution.ts";
import type { ReplayRecord } from "./replay-record.ts";

type Artifact = ReplayRecord["correction"]["original"];

/** Returns canonical paths keyed by record reference after every file passes verification. Roots must be trusted and quiescent. */
export async function verifyReplayArtifacts(
	record: ReplayRecord,
	configuredRoots: ReadonlyMap<string, string>,
	capturedManifests: Iterable<Artifact> = [],
): Promise<ReadonlyMap<Artifact, string>> {
	const outputId = record.status === "executed" ? record.run.output_root_id : undefined;
	const roots = await resolveRoots(configuredRoots, outputId);
	const resolved = new Map<Artifact, string>();
	const digests = new Map<string, string>();
	for (const artifact of references(record, capturedManifests)) {
		if (resolved.has(artifact)) continue;
		const root = roots.get(artifact.root_id);
		if (root === undefined) throw new Error(`Unknown artifact root: ${artifact.root_id}.`);
		try {
			const path = await confinedPath(root, artifact.path);
			let sha256 = digests.get(path);
			if (sha256 === undefined) {
				sha256 = await hashArtifactFile(path, artifact.root_id === outputId ? { isolated: true } : undefined);
				digests.set(path, sha256);
			}
			if (sha256 !== artifact.sha256) throw new Error("SHA-256 mismatch.");
			resolved.set(artifact, path);
		} catch (cause) {
			const reason = cause instanceof Error ? cause.message : String(cause);
			throw new Error(`Cannot verify artifact ${artifact.root_id}:${artifact.path}: ${reason}`, { cause });
		}
	}
	return resolved;
}

async function resolveRoots(
	configuredRoots: ReadonlyMap<string, string>,
	outputId: string | undefined,
): Promise<Map<string, string>> {
	const roots = new Map<string, string>();
	const owners = new Map<string, string>();
	for (const [id, directory] of configuredRoots) {
		if (!isAbsolute(directory)) throw new Error(`Artifact root ${id} must be absolute.`);
		const canonical = await realpath(directory);
		if (!(await stat(canonical)).isDirectory()) throw new Error(`Artifact root ${id} is not a directory.`);
		const owner = owners.get(canonical);
		if (owner !== undefined) throw new Error(`Artifact roots ${owner} and ${id} alias the same directory.`);
		owners.set(canonical, id);
		roots.set(id, canonical);
	}
	if (outputId !== undefined) {
		const output = roots.get(outputId);
		if (output === undefined) throw new Error(`Unknown replay output root: ${outputId}.`);
		for (const [id, root] of roots) {
			if (id === outputId) continue;
			if (contains(root, output) || contains(output, root)) {
				throw new Error(`Replay output root ${outputId} overlaps artifact root ${id}.`);
			}
		}
	}
	return roots;
}

function contains(directory: string, path: string): boolean {
	const rel = relative(directory, path);
	return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

function* references(record: ReplayRecord, capturedManifests: Iterable<Artifact>): Iterable<Artifact> {
	yield record.correction.original;
	yield record.correction.replacement;
	for (const pin of record.pins) {
		yield pin.config;
		yield pin.policy;
	}
	yield* capturedManifests;
	if (record.status === "planned") return;
	yield record.run.manifest;
	yield* comparisonArtifacts(record.boundary_output);
	for (const comparison of record.downstream) yield* comparisonArtifacts(comparison);
	for (const comparison of record.controls) yield* comparisonArtifacts(comparison);
}

function* comparisonArtifacts(
	comparison: Extract<ReplayRecord, { status: "executed" }>["boundary_output"],
): Iterable<Artifact> {
	yield comparison.baseline.artifact;
	yield comparison.replay.artifact;
}

/** Reads at most the stated byte limit from a confined regular file. */
export async function readArtifactBytes(path: string, maxBytes: number): Promise<Buffer> {
	const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
	try {
		const info = await file.stat();
		if (!info.isFile() || info.size > maxBytes)
			throw new Error("Artifact is not a regular file within the size limit.");
		const bytes = Buffer.allocUnsafe(info.size + 1);
		let length = 0;
		while (length < bytes.length) {
			const { bytesRead } = await file.read(bytes, length, bytes.length - length, length);
			if (!bytesRead) break;
			length += bytesRead;
		}
		if (length !== info.size) throw new Error("Artifact changed during reading.");
		return bytes.subarray(0, length);
	} finally {
		await file.close();
	}
}

/** Hashes a confined, regular artifact without buffering it; optionally checks replay isolation and size. */
export async function hashArtifactFile(
	path: string,
	options?: { isolated?: true; maxBytes?: number },
): Promise<string> {
	// Nonblocking open lets the regular-file check reject FIFOs without waiting for a writer.
	const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
	try {
		const before = await file.stat({ bigint: true });
		if (!before.isFile()) throw new Error("Artifact is not a regular file.");
		if (options?.isolated && before.nlink !== 1n) throw new Error("Replay output must not be hard-linked.");
		if (options?.maxBytes !== undefined && before.size > options.maxBytes)
			throw new Error("Artifact exceeds verification size limit.");
		const hash = createHash("sha256");
		for await (const chunk of file.createReadStream({ autoClose: false, end: options?.maxBytes })) hash.update(chunk);
		const after = await file.stat({ bigint: true });
		if (before.size !== after.size || before.mtimeNs !== after.mtimeNs || before.ctimeNs !== after.ctimeNs) {
			throw new Error("Artifact changed during verification.");
		}
		return hash.digest("hex");
	} finally {
		await file.close();
	}
}
