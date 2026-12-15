// Coordinates claim navigation, the document workbench, and the detailed attribution review.
import { mountWorkbench } from "./workbench.js";
import { breakpointTitle as title, checkLabel, drillIntoPortfolio, filterPortfolio, indexPortfolio, rankPortfolio, stateLabel } from "./portfolio.js";
const $ = (id) => document.getElementById(id);
let entries = [],
	active,
	selectedBoundary;
let portfolio = [], inventoryCount = 0, groupFilter = { kind: "all" };
const readable = (value) => value.replaceAll("_", " ");
const order = (id) => Number(id.slice(1)) + (id.startsWith("E") ? 26 : 0);

function element(tag, text, className) {
	const node = document.createElement(tag);
	if (text !== undefined) node.textContent = text;
	if (className) node.className = className;
	return node;
}
function paragraph(parent, text, className) {
	parent.append(element("p", text, className));
}
function panel(parent, heading) {
	const node = element("section", undefined, "panel");
	node.append(element("h3", heading));
	parent.append(node);
	return node;
}
function list(parent, values) {
	if (!values.length) {
		paragraph(parent, "None recorded.", "muted");
		return;
	}
	const node = element("ul", undefined, "fact-list");
	for (const value of values) node.append(element("li", value));
	parent.append(node);
}
async function get(path) {
	const response = await fetch(path);
	if (!response.ok) throw new Error("Could not load workspace artifacts. Check paths and permissions, then refresh.");
	return response.json();
}

async function load() {
	$("refresh").disabled = true;
	$("refresh").textContent = "Loading…";
	$("error").hidden = true;
	try {
		const [workspace, collection] = await Promise.all([get("api/workspace"), get("api/attributions")]);
		$("workspace").textContent = workspace.name;
		entries = collection.entries;
		portfolio = indexPortfolio(entries);
		inventoryCount = workspace.report.coverage.length;
		const errors = [...workspace.report.errors, ...collection.errors];
		if (errors.length) {
			$("error").textContent = errors.join("\n");
			$("error").hidden = false;
		}
		renderCoverage(workspace.report.coverage);
		const requested = new URLSearchParams(location.hash.slice(1)).get("attribution");
		active = entries.find((entry) => entry.path === (active?.path || requested));
		selectedBoundary = active?.record.earliest_error?.breakpoint_id;
		renderQueue();
		renderDetail();
	} catch (error) {
		$("error").textContent = error.message;
		$("error").hidden = false;
	} finally {
		$("refresh").disabled = false;
		$("refresh").textContent = "Refresh records";
	}
}

function renderCoverage(rows) {
	const container = $("coverage-content");
	container.replaceChildren();
	const wrap = element("div", undefined, "coverage-table"),
		table = element("table");
	const head = element("tr");
	for (const label of ["APID", "Present", "Presence gaps"]) {
		const th = element("th", label);
		th.scope = "col";
		head.append(th);
	}
	const thead = element("thead");
	thead.append(head);
	table.append(thead);
	const body = element("tbody");
	for (const row of rows) {
		const tr = element("tr");
		for (const text of [row.apid, row.available.join(", ") || "None", row.gaps.join(", ") || "None"])
			tr.append(element("td", text));
		body.append(tr);
	}
	table.append(body);
	wrap.append(table);
	container.append(wrap);
}

function renderQueue({ revealActive = false } = {}) {
	let query = $("search").value;
	let cohort = filterPortfolio(portfolio, query, $("state").value, $("cause-evidence").value);
	let filtered = drillIntoPortfolio(cohort, groupFilter).map((item) => item.entry);
	if (revealActive && active && !filtered.includes(active)) {
		clearFilters();
		query = "";
		cohort = portfolio;
		filtered = portfolio.map((item) => item.entry);
	}
	if (active && !filtered.includes(active)) {
		active = undefined;
		selectedBoundary = undefined;
		const hash = new URLSearchParams(location.hash.slice(1));
		for (const key of ["attribution", "document", "stage"]) hash.delete(key);
		history.replaceState(null, "", `${location.pathname}${location.search}${hash.size ? `#${hash}` : ""}`);
	}
	renderOverview(cohort);
	$("records").replaceChildren();
	if (!filtered.length)
		paragraph(
			$("records"),
			entries.length
				? "No matching findings."
				: "No attribution findings found. Select the review folder with /claims-setup.",
			"muted",
		);
	const groups = new Map();
	for (const entry of filtered) {
		const apid = entry.record.subject.apid || "Other investigations";
		if (!groups.has(apid)) groups.set(apid, []);
		groups.get(apid).push(entry);
	}
	$("count").textContent = `${groups.size} APID groups / ${filtered.length} findings shown`;
	const sorted = [...groups].sort(([apidA, a], [apidB, b]) =>
		($("queue-sort").value === "count" ? b.length - a.length : 0) || apidA.localeCompare(apidB));
	for (const [apid, findings] of sorted) {
		const group = element("details", undefined, "claim-group");
		group.open = findings.some((entry) => entry.path === active?.path) || Boolean(query);
		group.append(element("summary", `${apid} / ${findings.length} finding${findings.length === 1 ? "" : "s"}`));
		for (const entry of findings) {
		const r = entry.record,
			button = element("button", undefined, "record");
		button.type = "button";
		button.setAttribute("aria-pressed", String(active?.path === entry.path));
		button.append(
			element("strong", checkLabel(r.subject.check_code)),
			element("small", readable(r.subject.assertion)),
			element("span", stateLabel(r.state), `badge ${r.state}`),
		);
		button.addEventListener("click", () => {
			active = entry;
			selectedBoundary = r.earliest_error?.breakpoint_id;
			location.hash = new URLSearchParams({ attribution: entry.path }).toString();
			renderQueue();
			renderDetail();
			$("records").querySelector('.record[aria-pressed="true"]')?.focus();
		});
		group.append(button);
		}
		$("records").append(group);
	}
}

function renderOverview(cohort) {
	const claims = new Set(cohort.map((item) => item.entry.record.subject.apid).filter(Boolean));
	const counts = { demonstrated: 0, candidate: 0, unassigned: 0 };
	const states = { confirmed: 0, probable: 0, multiple_cause: 0, unresolved: 0 };
	for (const item of cohort) {
		counts[item.evidence]++;
		states[item.entry.record.state]++;
	}
	$("portfolio-count").textContent = `${cohort.length} of ${entries.length} imported findings · ${claims.size} APIDs in this cohort · ${inventoryCount} APIDs in file inventory`;
	const metrics = $("portfolio-metrics");
	metrics.replaceChildren();
	for (const [label, count] of [["Findings", cohort.length], ["With demonstrated cause", counts.demonstrated], ["Candidate causes only", counts.candidate], ["No recorded cause", counts.unassigned]]) {
		const card = element("div", undefined, "portfolio-metric");
		card.append(element("dt", label), element("dd", String(count)));
		metrics.append(card);
	}
	$("portfolio-states").textContent = Object.entries(states).map(([state, count]) => `${stateLabel(state)}: ${count}`).join(" · ");
	const checkRows = rankPortfolio(cohort, "check");
	const leadingChecks = checkRows.filter((row) => row.findings === checkRows[0].findings);
	$("leading-check").textContent = checkRows.length
		? `Most frequent check${leadingChecks.length > 1 ? "s" : ""}: ${leadingChecks.map((row) => row.label).join(", ")} · ${checkRows[0].findings} findings${leadingChecks.length > 1 ? " each" : ""}. Check frequency measures symptoms; causes are ranked separately.`
		: "No findings match the cohort filters.";
	const dimension = $("group-by").value;
	$("ranking-note").textContent = dimension === "apid" || dimension === "check"
		? "Each finding counts once per row. Demonstration describes saved cause evidence, independently of investigation status."
		: "Each finding counts once per group. Groups may overlap. Stages and breakpoints use recorded causes, not downstream effects; issue classes use saved classifications. Missing causes remain visible.";
	const body = $("ranking-body");
	body.replaceChildren();
	const rows = rankPortfolio(cohort, dimension);
	$("ranking-empty").hidden = Boolean(rows.length);
	for (const row of rows) {
		const tr = element("tr");
		const heading = element("th");
		heading.scope = "row";
		const button = element("button", row.label, "ranking-group");
		button.type = "button";
		button.setAttribute("aria-label", `Show ${row.findings} findings for ${row.label}`);
		button.setAttribute("aria-pressed", String(groupFilter.kind === "group" && groupFilter.dimension === dimension && groupFilter.key === row.key));
		button.addEventListener("click", () => {
			groupFilter = { kind: "group", dimension, key: row.key };
			active = undefined;
			history.replaceState(null, "", `${location.pathname}${location.search}`);
			renderQueue();
			renderDetail();
			$("claim-navigation").open = true;
			$("count").scrollIntoView({ block: "nearest" });
			$("records").querySelector("summary")?.focus();
		});
		heading.append(button);
		tr.append(heading);
		for (const value of [row.findings, row.apids, row.demonstrated, row.candidate, row.unassigned]) tr.append(element("td", String(value)));
		body.append(tr);
	}
	const selected = groupFilter.kind === "group" ? rankPortfolio(cohort, groupFilter.dimension).find((row) => row.key === groupFilter.key) : undefined;
	$("active-group").textContent = groupFilter.kind === "group" ? `Showing group: ${selected?.label ?? "No matching group"}` : "Showing all cohort findings";
	$("clear-filters").disabled = !$("search").value && !$("state").value && $("cause-evidence").value === "all" && groupFilter.kind === "all";
}

function renderTechnical(detail) {
	detail.replaceChildren();
	if (!active) {
		detail.append(element("h2", "No attribution records"));
		paragraph(detail, "Use /claims-setup in Miimansa-Pi to select your attribution folder.");
		return;
	}
	const r = active.record;
	const badges = element("div", undefined, "badges");
	badges.append(element("span", stateLabel(r.state), `badge ${r.state}`));
	for (const text of r.origin_classes) badges.append(element("span", readable(text), `badge ${text}`));
	detail.append(badges, element("h2", r.subject.assertion));
	paragraph(detail, `${r.attribution_id} / ${readable(r.basis)}`, "mono");
	paragraph(
		detail,
		"Recorded attribution state. Navigation checks do not independently verify clinical facts, policy or causal confirmation.",
		"notice",
	);
	const trace = panel(detail, "Propagation path");
	paragraph(
		trace,
		r.earliest_error
			? `${r.earliest_error.breakpoint_id}: ${r.earliest_error.assertion}`
			: "No earliest error boundary recorded.",
	);
	if (r.earliest_error) paragraph(trace, "Recorded earliest boundary; cause demonstration is listed separately below.", "muted");
	if (r.earliest_error) paragraph(trace, r.earliest_error.root_cause_ceiling, "muted");
	drawGraph(trace, r);
	paragraph(
		trace,
		"Solid line: observed effect. Dashed line: possible or unknown effect. Only recorded edges are drawn; uninspected boundaries remain unknown.",
		"legend",
	);
	list(
		trace,
		r.effects.map(
			(edge) =>
				`${edge.from} → ${edge.to} [${edge.extent}] ${edge.mechanism} Evidence: ${edge.evidence_ids.join(", ") || "none recorded"}.`,
		),
	);
	const causes = panel(detail, "Causes and selected boundary");
	const relevant = selectedBoundary ? r.causes.filter((cause) => cause.breakpoint_id === selectedBoundary) : r.causes;
	paragraph(
		causes,
		selectedBoundary ? `${selectedBoundary} / ${title(selectedBoundary)}` : "All recorded causes",
		"mono",
	);
	list(
		causes,
		relevant.map(
			(cause) =>
				`${cause.role === "earliest_demonstrated" && !cause.demonstrated ? "candidate origin" : readable(cause.role)} / ${readable(cause.origin_class)} / ${cause.demonstrated ? "demonstrated" : "not demonstrated"}: ${cause.claim} Evidence: ${cause.evidence_ids.join(", ") || "none"}.`,
		),
	);
	const outcome = panel(detail, "Outcome and explanation");
	list(outcome, [
		`Production: ${r.production_outcome ?? "not recorded"}`,
		`Independent rule: ${r.independent_rule_outcome ?? "not recorded"}`,
		`Explanation error: ${r.explanation_error ?? "not recorded"}`,
	]);
	void renderReplay(panel(detail, "Corrected boundary and replay"), active.path);
	const evidence = panel(detail, "Evidence references");
	for (const item of r.evidence) {
		const block = element("div", undefined, "evidence");
		block.append(
			element("h3", `${item.id} / ${readable(item.kind)}`),
			element("span", readable(item.availability), "badge"),
		);
		paragraph(block, item.claim);
		paragraph(block, item.path, "mono");
		paragraph(block, item.locator, "muted");
		paragraph(block, `SHA-256: ${item.sha256 || "not captured"}`, "mono");
		evidence.append(block);
	}
	const gaps = panel(detail, "Gaps, alternatives and next evidence");
	list(
		gaps,
		r.gaps.map((gap) => `${gap.artifact_or_link}: ${gap.impact} Next: ${gap.closure}`),
	);
	list(gaps, r.alternative_hypotheses);
	list(gaps, r.limitations);
	paragraph(gaps, r.next_action);
	paragraph(detail, `Record: ${active.path}\nSHA-256: ${active.sha256}`, "mono");
}

async function renderReplay(section, attribution) {
	const content = element("div", "Loading replay records…");
	section.append(content);
	try {
		const { records, errors } = await get(`api/replay-companions?${new URLSearchParams({ attribution })}`);
		if (!content.isConnected) return;
		content.replaceChildren();
		if (errors.length) list(content, errors);
		if (!records.length) {
			paragraph(content, errors.length ? "No valid replay record could be loaded." : "Not recorded. No replay result is inferred.", "muted");
			return;
		}
		paragraph(content, "Saved records linked to this attribution. The viewer does not verify artifact bytes or run provenance, or execute corrections.", "notice");
		for (const record of records) {
			const block = element("div", undefined, "evidence");
			const { correction } = record;
			block.append(element("h4", `${record.status === "planned" ? "Planned" : "Executed (recorded)"} · ${correction.breakpoint_id} / ${title(correction.breakpoint_id)}`, "mono"));
			paragraph(block, `Record: ${record.replay_record_id}`, "mono");
			paragraph(block, correction.scope);
			paragraph(block, `Original run: ${correction.original_run_id}`, "mono");
			artifactReference(block, "Original input", correction.original);
			artifactReference(block, "Replacement input", correction.replacement);
			block.append(element("h5", "Downstream pins"));
			for (const pin of record.pins) {
				paragraph(block, `${pin.component} · ${pin.code_revision}`, "mono");
				artifactReference(block, "Config", pin.config);
				artifactReference(block, "Policy", pin.policy);
			}
			if (record.status === "executed") {
				paragraph(block, `Replay run: ${record.run.id} · output root: ${record.run.output_root_id}`, "mono");
				artifactReference(block, "Run manifest", record.run.manifest);
				replayComparison(block, "Corrected boundary output", record.boundary_output);
				for (const [label, comparisons] of [["Downstream comparisons", record.downstream], ["Controls", record.controls]]) {
					block.append(element("h5", label));
					if (!comparisons.length) paragraph(block, "None recorded.", "muted");
					for (const comparison of comparisons) replayComparison(block, comparison.breakpoint_id, comparison);
				}
			} else paragraph(block, "No execution recorded.", "muted");
			block.append(element("h5", "Replay evidence gaps"));
			list(block, record.gaps.map((gap) => `${gap.artifact_or_link}: ${gap.impact} Next: ${gap.closure}`));
			content.append(block);
		}
	} catch (error) {
		content.textContent = `Replay records unavailable. ${error.message}`;
	}
}

function artifactReference(parent, label, artifact, locator) {
	paragraph(parent, `${label}: ${artifact.root_id}:${artifact.path}${locator ? ` · ${locator}` : ""} · SHA-256: ${artifact.sha256}`, "mono");
}

function replayComparison(parent, label, comparison) {
	paragraph(parent, `${label} · ${readable(comparison.outcome)}: ${comparison.observation}`);
	const sides = element("div", undefined, "comparison");
	const baseline = element("div");
	const replay = element("div");
	artifactReference(baseline, `Before (${comparison.baseline.run_id})`, comparison.baseline.artifact, comparison.baseline.locator);
	artifactReference(replay, "After", comparison.replay.artifact, comparison.replay.locator);
	sides.append(baseline, replay);
	parent.append(sides);
}

function renderEngineNavigation(detail, engine, attribution) {
	const section = panel(detail, "Historical engine output");
	if (engine.kind === "unresolved") {
		paragraph(section, `Unresolved. ${engine.reason}`, "muted");
		return;
	}
	paragraph(section, `Verified engine output · ${engine.runId}`, "mono");
	paragraph(section, `SHA-256: ${engine.sha256}`, "mono");
	section.append(artifactLink(attribution, engine.artifactId, "Open verified engine output"));
	paragraph(section, "Verified extraction links match the recorded B17 input bytes. Inferred links match the document path only. Neither verifies how the extraction was produced.", "notice");
	if (engine.captureIssue) paragraph(section, engine.captureIssue, "muted");
	if (!engine.inputs.length) paragraph(section, "No extraction documents named in the finding evidence.", "muted");
	for (const input of engine.inputs) {
		const block = element("div", undefined, "evidence");
		paragraph(block, `${input.instanceId} · ${input.sourcePath}`, "mono");
		if (input.kind === "verified") {
			paragraph(block, `B17 input SHA-256: ${input.sha256}`, "mono");
			block.append(artifactLink(attribution, input.artifactId, "Open verified extraction input"));
		} else if (input.kind === "inferred") block.append(artifactLink(attribution, input.artifactId, "Open inferred extraction file"));
		else paragraph(block, `Unresolved. ${input.reason}`, "muted");
		section.append(block);
	}
}

function artifactLink(attribution, id, label) {
	const anchor = element("a", label);
	anchor.href = `api/artifact?${new URLSearchParams({ attribution, id })}`;
	anchor.target = "_blank";
	anchor.rel = "noopener";
	return anchor;
}

function renderSourceLineage(detail, lineage, attribution) {
	const section = panel(detail, "Original and redacted sources");
	if (lineage.kind === "unresolved") {
		paragraph(section, `Unresolved. ${lineage.reason}`, "muted");
		return;
	}
	paragraph(section, `Source manifest: ${lineage.manifestId} · source run: ${lineage.sourceRunId}`, "mono");
	paragraph(section, "Pairs are recorded by the evaluator’s source manifest. Matching both file hashes does not verify how the redaction was created or establish a page mapping to the original.", "notice");
	if (!lineage.pairs.length) paragraph(section, "No redacted sources selected in this manifest.", "muted");
	for (const pair of lineage.pairs) {
		const block = element("div", undefined, "evidence");
		block.append(element("h4", pair.name, "mono"));
		paragraph(block, `Attachment: ${pair.attachmentId ?? "not recorded"} · selected redacted pages: ${pair.pages.join(", ") || "none recorded"}`, "mono");
		if (pair.splitParent) paragraph(block, `Recorded split parent: ${pair.splitParent}`, "mono");
		if (pair.kind === "unresolved") paragraph(block, `Unresolved. ${pair.reason}`, "muted");
		else {
			paragraph(block, "Recorded pair · both file hashes verified", "muted");
			const files = element("div", undefined, "comparison");
			for (const [label, file] of [["Open verified original", pair.raw], ["Open verified redacted", pair.redacted]]) {
				const item = element("div");
				item.append(artifactLink(attribution, file.artifactId, label));
				paragraph(item, `SHA-256: ${file.sha256}`, "mono");
				files.append(item);
			}
			block.append(files);
		}
		section.append(block);
	}
}

let disposeWorkbench;

async function renderDetail() {
    disposeWorkbench?.();
    disposeWorkbench = undefined;
    const detail = $("detail");
    detail.replaceChildren();
    if (!active) {
        detail.append(element("h2", "No finding selected"));
        paragraph(detail, "Choose a ranked group, then select a finding from the matching APIDs to inspect its saved evidence.");
        return;
    }
    const entry = active;
    const workbench = element("div", undefined, "workbench-root");
    const loading = element("div", "Loading the finding traceback…", "journey-loading");
    loading.setAttribute("role", "status");
    workbench.append(loading);
    detail.append(workbench);
    const technical = element("details", undefined, "review-disclosure technical-review");
    technical.id = "technical-review";
    technical.append(element("summary", "Detailed review and pipeline map"));
    const technicalBody = element("div");
    renderTechnical(technicalBody);
    technical.append(technicalBody);
    detail.append(technical);
    try {
        const data = await get(`api/journey?${new URLSearchParams({ attribution: entry.path })}`);
        if (active !== entry || !workbench.isConnected) return;
        renderEngineNavigation(technicalBody, data.engine, entry.path);
        renderSourceLineage(technicalBody, data.sourceLineage, entry.path);
        disposeWorkbench = mountWorkbench(workbench, entry, data);
    } catch (error) {
        if (!loading.isConnected) return;
        loading.replaceChildren(element("h2", "Traceback unavailable"));
        paragraph(loading, error.message);
        const retry = element("button", "Retry traceback");
        retry.type = "button";
        retry.addEventListener("click", renderDetail);
        loading.append(retry);
    }
}

function drawGraph(parent, record) {
	const ids = new Set(record.causes.map((cause) => cause.breakpoint_id));
	if (record.earliest_error) ids.add(record.earliest_error.breakpoint_id);
	for (const edge of record.effects) {
		ids.add(edge.from);
		ids.add(edge.to);
	}
	if (!ids.size) {
		paragraph(parent, "No causal path recorded.", "muted");
		return;
	}
	const lanes = [[], []];
	for (const id of [...ids].sort((a, b) => order(a) - order(b))) lanes[id.startsWith("E") ? 1 : 0].push(id);
	const positions = new Map();
	lanes.forEach((lane, row) =>
		lane.forEach((id, column) => positions.set(id, { x: 24 + column * 200, y: row ? 208 : 48 })),
	);
	const width = Math.max(440, 48 + Math.max(...lanes.map((lane) => lane.length)) * 200);
	const scroll = element("div", undefined, "graph-scroll"),
		graph = element("div", undefined, "graph");
	graph.style.width = `${width}px`;
	graph.setAttribute("aria-label", "Recorded causal path, with production and evaluator lanes");
	graph.append(
		element("span", "Production pipeline", "lane-label production"),
		element("span", "Independent evaluator", "lane-label evaluator"),
	);
	const ns = "http://www.w3.org/2000/svg",
		svg = document.createElementNS(ns, "svg");
	svg.setAttribute("aria-hidden", "true");
	svg.setAttribute("viewBox", `0 0 ${width} 300`);
	const defs = document.createElementNS(ns, "defs"),
		marker = document.createElementNS(ns, "marker");
	for (const [key, value] of Object.entries({
		id: "arrow",
		viewBox: "0 0 10 10",
		refX: "9",
		refY: "5",
		markerWidth: "6",
		markerHeight: "6",
		orient: "auto-start-reverse",
	}))
		marker.setAttribute(key, value);
	const arrow = document.createElementNS(ns, "path");
	arrow.setAttribute("d", "M 0 0 L 10 5 L 0 10 z");
	arrow.setAttribute("class", "arrow");
	marker.append(arrow);
	defs.append(marker);
	svg.append(defs);
	for (const edge of record.effects) {
		const from = positions.get(edge.from),
			to = positions.get(edge.to),
			path = document.createElementNS(ns, "path");
		const same = from.y === to.y;
		path.setAttribute(
			"d",
			same
				? `M ${from.x + 160} ${from.y + 43} C ${from.x + 180} ${from.y + 43}, ${to.x - 20} ${to.y + 43}, ${to.x} ${to.y + 43}`
				: `M ${from.x + 80} ${from.y + 86} C ${from.x + 80} 180, ${to.x + 80} 180, ${to.x + 80} ${to.y}`,
		);
		path.setAttribute("class", `edge ${edge.extent}`);
		path.setAttribute("marker-end", "url(#arrow)");
		svg.append(path);
	}
	graph.append(svg);
	for (const [id, pos] of positions) {
		const node = element("button", undefined, `node${record.earliest_error?.breakpoint_id === id ? " origin" : ""}`);
		node.type = "button";
		node.style.left = `${pos.x}px`;
		node.style.top = `${pos.y}px`;
		node.setAttribute("aria-pressed", String(id === selectedBoundary));
		node.append(element("strong", id), element("span", title(id)));
		node.addEventListener("click", () => {
			selectedBoundary = id;
			renderDetail();
			$("technical-review").open = true;
			$("detail").querySelector(`.node[aria-pressed="true"]`)?.focus();
		});
		graph.append(node);
	}
	scroll.append(graph);
	parent.append(scroll);
}

function applyFilters() {
	const previous = active;
	renderQueue();
	if (previous !== active) renderDetail();
}

function clearFilters() {
	$("search").value = "";
	$("state").value = "";
	$("cause-evidence").value = "all";
	groupFilter = { kind: "all" };
}

$("search").addEventListener("input", applyFilters);
$("state").addEventListener("change", applyFilters);
$("cause-evidence").addEventListener("change", applyFilters);
$("queue-sort").addEventListener("change", () => renderQueue());
$("group-by").addEventListener("change", () => {
	groupFilter = { kind: "all" };
	applyFilters();
});
$("clear-filters").addEventListener("click", () => {
	clearFilters();
	applyFilters();
});
$("refresh").addEventListener("click", load);
window.addEventListener("hashchange", () => {
	const path = new URLSearchParams(location.hash.slice(1)).get("attribution");
	const entry = entries.find((item) => item.path === path);
	if (entry !== active) {
		active = entry;
		selectedBoundary = entry?.record.earliest_error?.breakpoint_id;
		renderQueue({ revealActive: true });
		renderDetail();
	}
});
const compactNavigation = window.matchMedia("(max-width: 960px)");
$("claim-navigation").open = !compactNavigation.matches;
compactNavigation.addEventListener("change", (event) => { $("claim-navigation").open = !event.matches; });
load();
