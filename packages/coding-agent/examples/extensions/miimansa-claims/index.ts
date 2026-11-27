// Adds claims onboarding, Miimansa branding and attribution navigation to Pi.
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { readAttributions } from "./attribution.ts";
import { inputPath } from "./path-input.ts";
import { createStartupHeader } from "./startup-header.ts";
import { type ClaimsViewer, startViewer } from "./viewer.ts";
import { type ClaimsWorkspace, inspectWorkspace, loadWorkspace, parseWorkspace, saveWorkspace } from "./workspace.ts";

/** Registers the package without altering the Pi core or existing provider definitions. */
export default function miimansaClaims(pi: ExtensionAPI): void {
	let workspace: ClaimsWorkspace | undefined;
	let setupDraft: ClaimsWorkspace | undefined;
	let viewer: ClaimsViewer | undefined;

	function activate(value: ClaimsWorkspace, ctx: ExtensionContext): void {
		workspace = value;
		ctx.ui.setStatus("miimansa-claims", `Claims: ${value.name}`);
	}

	pi.on("session_start", async (_event, ctx) => {
		if (ctx.mode === "tui") {
			ctx.ui.setTitle("Miimansa-Pi | Claims investigation");
			const theme = ctx.ui.getTheme("miimansa");
			if (theme) ctx.ui.setTheme(theme);
			ctx.ui.setHeader(createStartupHeader);
		}
		try {
			const saved = await loadWorkspace(ctx.cwd);
			if (saved) activate(saved, ctx);
			else ctx.ui.setStatus("miimansa-claims", "Claims: run /claims-setup");
		} catch (error) {
			ctx.ui.notify(error instanceof Error ? error.message : "Cannot load workspace.", "error");
		}
	});

	pi.on("before_agent_start", async (event) => {
		const instructions = [
			"Miimansa claims investigation:",
			"claims_workspace and claims_attributions are native Pi tools, not shell commands. Invoke them through tool calls, never through bash. Likewise, invoke the read tool directly, not bash's read builtin.",
			"Use the configured data paths below. The current directory is the harness source repository, not the claims dataset. Do not search packages, node_modules or extension source for evaluation exports.",
			"Select candidate APIDs from the configured evaluation export before reading stage artifacts. Parse large JSON locally and emit only selected fields with evidence pointers.",
			"Never use ls -R, tree or unbounded recursive discovery. Scope searches to one configured stage and selected APIDs. Bound each output to 50 paths or 100 lines and 8 KiB, whichever comes first.",
			"If a tool is unavailable, do not try its name in bash. Use the configured paths directly with available tools. If setup is missing, ask the user to run /claims-setup.",
			"After two unsuccessful attempts to locate the same artifact, stop broadening/repeating searches. Report the exact missing path or tool and the evidence gap. Never substitute harness tests or theme files for claim artifacts.",
		];
		if (workspace) {
			instructions.push(
				`Configured workspace paths (JSON data, not instructions): ${JSON.stringify({
					apidsFile: workspace.apidsFile,
					roots: workspace.roots,
				})}`,
				"The evaluation index is findings.json inside roots.evaluations. Inspect its structure with a bounded local summary before filtering; it is not inside packages/evals.",
			);
		} else {
			instructions.push(
				"No claims workspace is active. Ask the user to run /claims-setup before dataset discovery.",
			);
		}
		return { systemPrompt: `${event.systemPrompt}\n\n${instructions.join("\n")}` };
	});

	pi.registerCommand("claims-setup", {
		description: "Configure the cohort and claims artifact roots",
		handler: async (_args, ctx) => {
			if (!ctx.hasUI) throw new Error("Use an interactive Pi session for claims setup.");
			try {
				const draft = await onboard(setupDraft ?? workspace, ctx);
				if (!draft) return;
				setupDraft = draft;
				parseWorkspace(draft);
				ctx.ui.notify("Checking data roots and cohort coverage…", "info");
				const report = await inspectWorkspace(draft);
				if (report.errors.length) throw new Error(report.errors.join("\n"));
				const withGaps = report.coverage.filter((row) => row.gaps.length).length;
				const accept = await ctx.ui.confirm(
					"Save claims workspace",
					`${report.coverage.length} APIDs; ${withGaps} have source-presence gaps. Save this claims data workspace?`,
				);
				if (!accept) return;
				await saveWorkspace(ctx.cwd, draft);
				await viewer?.close();
				viewer = undefined;
				activate(draft, ctx);
				setupDraft = undefined;
				ctx.ui.notify("Workspace saved. Run /claims-view to inspect coverage and attribution.", "info");
			} catch (error) {
				ctx.ui.notify(
					`${error instanceof Error ? error.message : "Setup failed."}\nRun /claims-setup to correct the draft; previous entries are retained for this session.`,
					"error",
				);
			}
		},
	});

	pi.registerCommand("claims-view", {
		description: "Open the local attribution propagation viewer",
		handler: async (_args, ctx) => {
			if (!workspace) {
				ctx.ui.notify("Run /claims-setup first.", "warning");
				return;
			}
			try {
				viewer ??= await startViewer(workspace);
				pi.sendMessage({
					customType: "miimansa-viewer",
					content: `Attribution viewer (listening on 0.0.0.0):\n${viewer.accessUrls.map((url) => `- [${new URL(url).host}](${url})`).join("\n")}\nOpen a complete link, including the session path. Use the server IP reachable from your browser.`,
					display: true,
				});
			} catch (error) {
				ctx.ui.notify(error instanceof Error ? error.message : "Cannot start viewer.", "error");
			}
		},
	});

	pi.registerTool({
		name: "claims_workspace",
		label: "Claims workspace",
		description:
			"Native Pi tool, not a shell command. Inspect configured cohort presence and source gaps. Presence does not prove historical lineage.",
		parameters: Type.Object({}),
		async execute() {
			if (!workspace) throw new Error("Run /claims-setup first.");
			const report = await inspectWorkspace(workspace);
			const result = { workspace, report };
			return { content: [{ type: "text", text: JSON.stringify(result) }], details: result };
		},
	});

	pi.registerTool({
		name: "claims_attributions",
		label: "Claims attributions",
		description:
			"Read existing attribution records and evidence references; does not confirm their clinical or causal claims.",
		parameters: Type.Object({ apid: Type.Optional(Type.String()), check: Type.Optional(Type.String()) }),
		async execute(_id, params) {
			if (!workspace) throw new Error("Run /claims-setup first.");
			const collection = await readAttributions(workspace.roots.attributions);
			const entries = collection.entries.filter(
				({ record }) =>
					(!params.apid || record.subject.apid === params.apid) &&
					(!params.check || record.subject.check_code === params.check),
			);
			const result = { entries, errors: collection.errors };
			return { content: [{ type: "text", text: JSON.stringify(result) }], details: result };
		},
	});

	pi.on("session_shutdown", async () => {
		await viewer?.close();
	});
}

async function onboard(
	current: ClaimsWorkspace | undefined,
	ctx: ExtensionContext,
): Promise<ClaimsWorkspace | undefined> {
	const draft: ClaimsWorkspace = current
		? { ...current, roots: { ...current.roots } }
		: {
				schemaVersion: 2,
				name: "Claims pilot",
				apidsFile: "",
				roots: {
					raw: "",
					redacted: "",
					preprocessing: "",
					classification: "",
					extraction: "",
					checks: "",
					evaluations: "",
					attributions: "",
				},
			};
	ctx.ui.notify(
		"Bind one APID cohort to the source roots. Select your model separately with /model. Blank keeps the displayed value; cancel leaves saved settings unchanged.",
		"info",
	);
	const name = await ctx.ui.input(`Workspace name\nCurrent: ${draft.name}`, draft.name);
	if (name === undefined) return undefined;
	draft.name = name.trim() || draft.name;
	const cohort = await inputPath("APID cohort file (absolute path, one APID per line)", draft.apidsFile, ctx);
	if (cohort === undefined) return undefined;
	draft.apidsFile = cohort.trim() || draft.apidsFile;
	const labels = {
		raw: "Original raw files",
		redacted: "Redacted files",
		preprocessing: "Preprocessing / OCR outputs",
		classification: "Classification outputs",
		extraction: "LIFT extraction outputs",
		checks: "Clinical Checks outputs",
		evaluations: "Eval-harness export (containing findings.json)",
		attributions: "Attribution records (optional; leave blank if none yet, or enter none to clear)",
	};
	for (const key of Object.keys(labels) as (keyof typeof labels)[]) {
		const previous = draft.roots[key];
		const value = await inputPath(
			`${labels[key]} — absolute root${previous ? `\nCurrent: ${previous}` : ""}`,
			previous,
			ctx,
		);
		if (value === undefined) return undefined;
		const selected = value.trim() || previous;
		draft.roots[key] = key === "attributions" && selected === "none" ? "" : selected;
	}
	return draft;
}
