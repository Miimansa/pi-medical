// Inventories claim-scoped artifacts for visual inspection without inferring historical joins.
import { createHash } from "node:crypto";
import { readdir, stat } from "node:fs/promises";
import { extname, isAbsolute, join, relative, sep } from "node:path";
import { type AttributionRecord, confinedPath } from "./attribution.ts";
import { type ClaimsWorkspace, readApids } from "./workspace.ts";

export interface ReplayArtifact {
	id: string;
	root: keyof ClaimsWorkspace["roots"];
	path: string;
	stage: string;
	media: string;
	evidenceIds: string[];
	inferredEvidenceIds: string[];
}

const mediaTypes = new Map([
	[".json", "application/json"],
	[".jsonl", "text/plain"],
	[".md", "text/plain"],
	[".txt", "text/plain"],
	[".csv", "text/plain"],
	[".jpeg", "image/jpeg"],
	[".jpg", "image/jpeg"],
	[".png", "image/png"],
	[".webp", "image/webp"],
	[".pdf", "application/pdf"],
]);

/** Lists available cohort-claim files and separates explicit references from inferred path matches. */
export async function replayArtifacts(
	workspace: ClaimsWorkspace,
	record: AttributionRecord,
): Promise<{ artifacts: ReplayArtifact[]; errors: string[] }> {
	const artifacts: ReplayArtifact[] = [];
	const errors: string[] = [];
	const apid = record.subject.apid;
	if (!apid || !(await readApids(workspace.apidsFile)).includes(apid))
		return { artifacts, errors: ["This record has no APID in the configured cohort."] };
	const add = (root: ReplayArtifact["root"], path: string, stage: string, evidenceIds: string[] = []) => {
		const media = mediaTypes.get(extname(path).toLowerCase());
		if (!media) return;
		const existing = artifacts.find((item) => item.root === root && item.path === path);
		if (existing) existing.evidenceIds.push(...evidenceIds);
		else
			artifacts.push({
				id: createHash("sha256").update(root).update("\0").update(path).digest("hex"),
				root,
				path,
				stage,
				media,
				evidenceIds,
				inferredEvidenceIds: [],
			});
	};
	for (const root of [
		"raw",
		"redacted",
		"preprocessing",
		"classification",
		"extraction",
		"checks",
		"evaluations",
	] as const) {
		// Shared extraction/check roots are not evidence that extraction files were check inputs.
		if (root === "checks" && workspace.roots.checks === workspace.roots.extraction) continue;
		const candidates = [apid, `${apid}.json`];
		const engineRun = record.subject.engine_run_id;
		if (
			root === "checks" &&
			engineRun &&
			/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(engineRun)
		) {
			candidates.push(join("claims", apid, `${engineRun}.json`));
		}
		if (root === "preprocessing")
			candidates.push(`ocr/${apid}`, `output/handoff/by_apid/${apid}`, `quality/by_apid/${apid}`);
		if (root === "classification") candidates.push(`classification/${apid}.json`);
		if (root === "evaluations") {
			candidates.push(
				...["01_snapshots", "02_rules", "03_sources", "04_observations", "05_reconciliations", "06_audit"].map(
					(stage) => `${stage}/${apid}`,
				),
			);
		}
		let count = 0;
		const visit = async (path: string): Promise<void> => {
			if (++count > 4000) throw new Error("File inventory limit reached; select a narrower root.");
			const full = await confinedPath(workspace.roots[root], path);
			const info = await stat(full);
			if (info.isFile()) add(root, path, root);
			else if (info.isDirectory()) {
				for (const entry of await readdir(full, { withFileTypes: true })) {
					if (!entry.isSymbolicLink()) await visit(join(path, entry.name));
				}
			}
		};
		for (const path of candidates) {
			try {
				await visit(path);
			} catch (error) {
				// Missing layout candidates are expected; other filesystem failures remain visible.
				if (!(error instanceof Error && "code" in error && error.code === "ENOENT"))
					errors.push(`${root}: ${error instanceof Error ? error.message : "Cannot inventory files."}`);
			}
		}
	}
	for (const evidence of record.evidence) {
		if (!isAbsolute(evidence.path)) {
			// Relative wire paths may match inventoried APID files, never arbitrary filesystem paths.
			const matches = artifacts.filter(
				(artifact) => artifact.path === evidence.path || evidence.path.endsWith(`/${artifact.path}`),
			);
			if (matches.length === 1) matches[0].inferredEvidenceIds.push(evidence.id);
			else
				errors.push(
					`${evidence.id}: relative evidence path has ${matches.length ? "ambiguous" : "no"} APID file matches.`,
				);
			continue;
		}
		for (const [root, base] of Object.entries(workspace.roots) as [ReplayArtifact["root"], string][]) {
			if (!base) continue;
			const path = relative(base, evidence.path);
			if (path === ".." || path.startsWith(`..${sep}`) || isAbsolute(path)) continue;
			try {
				const full = await confinedPath(base, path);
				if ((await stat(full)).isFile()) add(root, path, root === "evaluations" ? "checks" : root, [evidence.id]);
			} catch {
				errors.push(`${evidence.id}: referenced file is unavailable inside ${root}.`);
			}
			break;
		}
	}
	return {
		artifacts: artifacts.sort(
			(a, b) =>
				b.evidenceIds.length - a.evidenceIds.length ||
				b.inferredEvidenceIds.length - a.inferredEvidenceIds.length ||
				a.path.localeCompare(b.path),
		),
		errors,
	};
}
