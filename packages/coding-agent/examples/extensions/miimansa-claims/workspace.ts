// Defines and validates a private claims investigation workspace.
import { randomUUID } from "node:crypto";
import { access, chmod, mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { type Static, Type } from "typebox";
import { Compile } from "typebox/compile";

const absolutePath = Type.String({ minLength: 1 });
const WorkspaceSchema = Type.Object(
	{
		schemaVersion: Type.Literal(2),
		name: Type.String({ minLength: 1 }),
		apidsFile: absolutePath,
		roots: Type.Object(
			{
				raw: absolutePath,
				redacted: absolutePath,
				preprocessing: absolutePath,
				classification: absolutePath,
				extraction: absolutePath,
				checks: absolutePath,
				evaluations: absolutePath,
				attributions: Type.String(),
			},
			{ additionalProperties: false },
		),
	},
	{ additionalProperties: false },
);
const workspaceValidator = Compile(WorkspaceSchema);

export type ClaimsWorkspace = Static<typeof WorkspaceSchema>;

export interface Coverage {
	apid: string;
	available: string[];
	gaps: string[];
}

export interface WorkspaceReport {
	errors: string[];
	coverage: Coverage[];
}

/** Validates configuration supplied by a file or onboarding dialog. */
export function parseWorkspace(value: unknown): ClaimsWorkspace {
	// Configuration files and dialog input are the trust boundary. Never echo rejected values, which may contain keys.
	if (!workspaceValidator.Check(value)) {
		const messages = workspaceValidator
			.Errors(value)
			.map((error) => `${error.instancePath || "workspace"}: ${error.message}`);
		throw new Error(`Invalid claims workspace configuration:\n${messages.join("\n")}`);
	}
	for (const [name, path] of [["apidsFile", value.apidsFile], ...Object.entries(value.roots)]) {
		if (name === "attributions" && path === "") continue;
		if (!isAbsolute(path)) throw new Error(`${name}: enter an absolute path.`);
	}
	return value;
}

/** Returns the project-local configuration path; configuration contains no API key. */
export function workspacePath(cwd: string): string {
	return join(cwd, ".pi", "miimansa", "workspace.json");
}

/** Loads an existing workspace, returning undefined only when no file exists. */
export async function loadWorkspace(cwd: string): Promise<ClaimsWorkspace | undefined> {
	try {
		return parseWorkspace(JSON.parse(await readFile(workspacePath(cwd), "utf8")));
	} catch (error) {
		// Filesystem errors are an external trust boundary.
		if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
		throw error;
	}
}

/** Atomically saves private configuration without modifying any input artifacts. */
export async function saveWorkspace(cwd: string, workspace: ClaimsWorkspace): Promise<void> {
	const destination = workspacePath(cwd);
	const directory = join(cwd, ".pi", "miimansa");
	await mkdir(directory, { recursive: true, mode: 0o700 });
	await chmod(directory, 0o700);
	const temporary = `${destination}.${randomUUID()}.tmp`;
	try {
		await writeFile(temporary, `${JSON.stringify(workspace, null, 2)}\n`, { mode: 0o600, flag: "wx" });
		await rename(temporary, destination);
	} finally {
		await unlink(temporary).catch((error: unknown) => {
			if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
		});
	}
}

/** Reads an explicit cohort without deriving claim identities from directory names. */
export async function readApids(path: string): Promise<string[]> {
	const apids = (await readFile(path, "utf8"))
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line && !line.startsWith("#"));
	if (!apids.length || apids.some((apid) => !/^AP[A-Za-z0-9_-]+$/.test(apid))) {
		throw new Error("Cohort must contain APIDs, one per line, without paths.");
	}
	if (new Set(apids).size !== apids.length) throw new Error("Cohort contains duplicate APIDs.");
	return apids;
}

/** Checks source roots and reports claim-level presence without asserting lineage. */
export async function inspectWorkspace(workspace: ClaimsWorkspace): Promise<WorkspaceReport> {
	const errors: string[] = [];
	for (const [name, root] of Object.entries(workspace.roots)) {
		if (name === "attributions" && root === "") continue;
		try {
			await access(root);
			if (!(await stat(root)).isDirectory()) errors.push(`${name}: expected a directory.`);
		} catch {
			errors.push(`${name}: directory is unavailable.`);
		}
	}
	let apids: string[] = [];
	try {
		apids = await readApids(workspace.apidsFile);
	} catch (error) {
		errors.push(error instanceof Error ? error.message : "Cannot read cohort.");
	}
	let evaluated = new Set<string>();
	try {
		const index: unknown = JSON.parse(await readFile(join(workspace.roots.evaluations, "findings.json"), "utf8"));
		// findings.json is an external eval-export file, not an in-process typed result.
		if (!FindingsIndex.Check(index)) throw new Error("Invalid findings.json in evaluation export.");
		evaluated = new Set(index.map((finding) => finding.apid));
	} catch (error) {
		errors.push(error instanceof Error ? `Evaluation export: ${error.message}` : "Cannot read evaluation export.");
	}
	const coverage: Coverage[] = [];
	for (const apid of apids) {
		const row: Coverage = { apid, available: [], gaps: [] };
		for (const name of ["raw", "redacted", "preprocessing", "classification", "extraction", "checks"] as const) {
			const root = workspace.roots[name];
			const candidates = [
				join(root, apid),
				join(root, `${apid}.json`),
				join(root, "classification", `${apid}.json`),
			];
			const found = await Promise.all(
				candidates.map(async (path) => {
					try {
						await access(path);
						return true;
					} catch {
						return false;
					}
				}),
			);
			(found.some(Boolean) ? row.available : row.gaps).push(name);
		}
		(evaluated.has(apid) ? row.available : row.gaps).push("evaluations");
		coverage.push(row);
	}
	return { errors, coverage };
}

const FindingsIndex = Compile(Type.Array(Type.Object({ apid: Type.String(), review_id: Type.String() })));
