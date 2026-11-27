// Coordinates claim navigation, the document workbench, and the detailed attribution review.
import { mountWorkbench } from "./workbench.js";
const $ = (id) => document.getElementById(id);
const titles = [
	"Upload and cohort",
	"Render and orient",
	"OCR and alignment",
	"Dedup and exclusion",
	"Photo, film, quality",
	"Card splitting",
	"Preprocessing handoff",
	"Prepare sources",
	"Package and families",
	"Model routing",
	"Group and select",
	"Classification output",
	"Bind extraction jobs",
	"Assemble pages",
	"Generate and parse",
	"Merge and repair",
	"Extraction publication",
	"Load documents",
	"Canonicalize forms",
	"Aggregate and package",
	"Patient filtering",
	"Rule activation/scope",
	"Resolve and evaluate",
	"Build finding",
	"Quality adjustment",
	"Persist verdict",
];
const evaluatorTitles = ["Freeze and bind rule", "Resolve/redact pages", "Observe and calculate", "Judge and audit"];
let entries = [],
	active,
	selectedBoundary;
const readable = (value) => value.replaceAll("_", " ");
const order = (id) => Number(id.slice(1)) + (id.startsWith("E") ? 26 : 0);
const title = (id) => (id.startsWith("E") ? evaluatorTitles[Number(id.slice(1)) - 1] : titles[Number(id.slice(1))]);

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
		const errors = [...workspace.report.errors, ...collection.errors];
		if (errors.length) {
			$("error").textContent = errors.join("\n");
			$("error").hidden = false;
		}
		renderCoverage(workspace.report.coverage);
		const requested = new URLSearchParams(location.hash.slice(1)).get("attribution");
		active = entries.find((entry) => entry.path === (active?.path || requested)) || entries[0];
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

function renderQueue() {
	const query = $("search").value.trim().toLowerCase(),
		state = $("state").value;
	const filtered = entries.filter(
		({ record: r }) =>
			(!state || r.state === state) &&
			`${r.subject.apid || ""} ${r.subject.check_code || ""} ${r.subject.assertion} ${r.attribution_id}`
				.toLowerCase()
				.includes(query),
	);
	$("records").replaceChildren();
	if (!filtered.length)
		paragraph(
			$("records"),
			entries.length
				? "No matching findings."
				: "No reviewed findings found. Select the review folder with /claims-setup.",
			"muted",
		);
	const groups = new Map();
	for (const entry of filtered) {
		const apid = entry.record.subject.apid || "Other investigations";
		if (!groups.has(apid)) groups.set(apid, []);
		groups.get(apid).push(entry);
	}
	$("count").textContent = `${groups.size} claims / ${filtered.length} findings under review`;
	for (const [apid, findings] of groups) {
		const group = element("details", undefined, "claim-group");
		group.open = findings.some((entry) => entry.path === active?.path) || Boolean(query);
		group.append(element("summary", `${apid} / ${findings.length} finding${findings.length === 1 ? "" : "s"}`));
		for (const entry of findings) {
		const r = entry.record,
			button = element("button", undefined, "record");
		button.type = "button";
		button.setAttribute("aria-pressed", String(active?.path === entry.path));
		button.append(
			element("strong", r.subject.check_code?.split(".").at(-1).replaceAll("_", " ").toUpperCase() || "Finding under review"),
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

function renderTechnical(detail) {
	detail.replaceChildren();
	if (!active) {
		detail.append(element("h2", "No attribution records"));
		paragraph(detail, "Use /claims-setup in Miimansa-Pi to select your attribution folder.");
		return;
	}
	const r = active.record;
	const badges = element("div", undefined, "badges");
	for (const text of [r.state, ...r.origin_classes]) badges.append(element("span", readable(text), `badge ${text}`));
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
			: "No earliest error demonstrated.",
	);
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
				`${readable(cause.role)} / ${readable(cause.origin_class)} / ${cause.demonstrated ? "demonstrated" : "not demonstrated"}: ${cause.claim} Evidence: ${cause.evidence_ids.join(", ") || "none"}.`,
		),
	);
	const outcome = panel(detail, "Outcome and explanation");
	list(outcome, [
		`Production: ${r.production_outcome ?? "not recorded"}`,
		`Independent rule: ${r.independent_rule_outcome ?? "not recorded"}`,
		`Explanation error: ${r.explanation_error ?? "not recorded"}`,
	]);
	const replay = panel(detail, "Corrected boundary and replay");
	paragraph(
		replay,
		"Not recorded in attribution schema 1.0.0. Correction/replay companion records are not supported by this first viewer slice. No replay result is inferred.",
	);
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

function stateLabel(state) {
    return { confirmed: "Reviewed", probable: "Likely cause", multiple_cause: "Multiple causes", unresolved: "Unresolved" }[state] || readable(state);
}

let disposeWorkbench;

async function renderDetail() {
    disposeWorkbench?.();
    disposeWorkbench = undefined;
    const detail = $("detail");
    detail.replaceChildren();
    if (!active) {
        detail.append(element("h2", "No finding selected"));
        paragraph(detail, "Select a claim and finding to open its traceback.");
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

$("search").addEventListener("input", renderQueue);
$("state").addEventListener("change", renderQueue);
$("refresh").addEventListener("click", load);
window.addEventListener("hashchange", () => {
	const path = new URLSearchParams(location.hash.slice(1)).get("attribution");
	const entry = entries.find((item) => item.path === path);
	if (entry && entry !== active) {
		active = entry;
		selectedBoundary = entry.record.earliest_error?.breakpoint_id;
		renderQueue();
		renderDetail();
	}
});
const compactNavigation = window.matchMedia("(max-width: 960px)");
$("claim-navigation").open = !compactNavigation.matches;
compactNavigation.addEventListener("change", (event) => { $("claim-navigation").open = !event.matches; });
load();
