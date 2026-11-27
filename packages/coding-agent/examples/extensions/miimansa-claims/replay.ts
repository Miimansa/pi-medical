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

/** Lists only the selected cohort claim and explicitly referenced evidence inside configured roots. */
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
			});
	};
	for (const root of ["raw", "redacted", "preprocessing", "classification", "extraction", "checks"] as const) {
		// Shared extraction/check roots are not evidence that extraction files were check inputs.
		if (root === "checks" && workspace.roots.checks === workspace.roots.extraction) continue;
		const candidates = [apid, `${apid}.json`];
		if (root === "preprocessing")
			candidates.push(`ocr/${apid}`, `output/handoff/by_apid/${apid}`, `quality/by_apid/${apid}`);
		if (root === "classification") candidates.push(`classification/${apid}.json`);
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
			errors.push(`${evidence.id}: evidence path is not absolute; no root was guessed.`);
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
		artifacts: artifacts.sort((a, b) => b.evidenceIds.length - a.evidenceIds.length || a.path.localeCompare(b.path)),
		errors,
	};
}
