// packages/coding-agent/examples/extensions/miimansa-claims/portfolio.ts
var productionTitles = [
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
  "Persist verdict"
];
var evaluatorTitles = ["Freeze and bind rule", "Resolve/redact pages", "Observe and calculate", "Judge and audit"];
function breakpointTitle(id) {
  return id.startsWith("E") ? evaluatorTitles[Number(id.slice(1)) - 1] : productionTitles[Number(id.slice(1))];
}
function stateLabel(state) {
  return {
    confirmed: "Reviewed",
    probable: "Likely cause",
    multiple_cause: "Multiple causes",
    unresolved: "Unresolved"
  }[state];
}
function checkLabel(code) {
  return code ? code.split(".").at(-1).replaceAll("_", " ").toUpperCase() : "Check not recorded";
}
function normalizeSearch(value) {
  return value.toLowerCase().replace(/[_.\s-]+/g, " ").trim();
}
function indexPortfolio(entries) {
  return entries.map((entry) => {
    const r = entry.record;
    const evidence = causeEvidence(r.causes);
    const boundaries = /* @__PURE__ */ new Map();
    const stages = /* @__PURE__ */ new Map();
    for (const cause of r.causes) {
      const boundary = boundaries.get(cause.breakpoint_id) ?? [];
      boundary.push(cause);
      boundaries.set(cause.breakpoint_id, boundary);
      const stage = pipelinePart(cause.breakpoint_id);
      const causes = stages.get(stage) ?? [];
      causes.push(cause);
      stages.set(stage, causes);
    }
    const origins = /* @__PURE__ */ new Set([...r.origin_classes, ...r.causes.map((cause) => cause.origin_class)]);
    const groups = {
      apid: [{ key: r.subject.apid ?? "", label: r.subject.apid || "APID not recorded", evidence }],
      check: [
        {
          key: normalizeSearch(checkLabel(r.subject.check_code)),
          label: checkLabel(r.subject.check_code),
          evidence
        }
      ],
      stage: [...stages].map(([key, causes]) => ({ key, label: key, evidence: causeEvidence(causes) })),
      breakpoint: [...boundaries].map(([key, causes]) => ({
        key,
        label: `${key} \xB7 ${breakpointTitle(key)}`,
        evidence: causeEvidence(causes)
      })),
      origin: [...origins].map((key) => ({
        key,
        label: key.replaceAll("_", " "),
        evidence: causeEvidence(r.causes.filter((cause) => cause.origin_class === key))
      }))
    };
    for (const dimension of ["stage", "breakpoint", "origin"]) {
      if (!groups[dimension].length)
        groups[dimension].push({ key: "", label: "No recorded cause", evidence: "unassigned" });
    }
    const search = normalizeSearch(
      [
        r.subject.apid,
        r.subject.check_code,
        checkLabel(r.subject.check_code),
        r.subject.assertion,
        r.attribution_id,
        ...r.causes.map((cause) => cause.claim),
        ...Object.values(groups).flatMap((values) => values.map((group) => group.label))
      ].join(" ")
    );
    return { entry, checkCode: normalizeSearch(r.subject.check_code ?? ""), search, evidence, groups };
  });
}
function filterPortfolio(index, query, state, evidence) {
  const normalized = normalizeSearch(query);
  const qualified = /^[\w-]+(?:\.[\w-]+)+$/.test(query.trim());
  const tokens = qualified ? [] : normalized.split(" ").filter(Boolean);
  const exactCheck = !qualified && index.some((item) => item.groups.check[0].key === normalized);
  const exactBoundary = /^(b\d{2}|e0[1-4])$/.test(normalized) ? normalized.toUpperCase() : void 0;
  return index.filter(
    (item) => (!state || item.entry.record.state === state) && (evidence === "all" || item.evidence === evidence) && (qualified ? item.checkCode === normalized : exactCheck ? item.groups.check[0].key === normalized : exactBoundary ? item.groups.breakpoint.some((group) => group.key === exactBoundary) : tokens.every((token) => item.search.includes(token)))
  );
}
function drillIntoPortfolio(cohort, filter) {
  if (filter.kind === "all") return cohort;
  return cohort.filter((item) => item.groups[filter.dimension].some((group) => group.key === filter.key));
}
function rankPortfolio(cohort, dimension) {
  const rows = /* @__PURE__ */ new Map();
  for (const item of cohort) {
    for (const group of item.groups[dimension]) {
      let value = rows.get(group.key);
      if (!value) {
        value = {
          row: {
            key: group.key,
            label: group.label,
            findings: 0,
            apids: 0,
            demonstrated: 0,
            candidate: 0,
            unassigned: 0
          },
          apids: /* @__PURE__ */ new Set()
        };
        rows.set(group.key, value);
      }
      value.row.findings++;
      value.row[group.evidence]++;
      if (item.entry.record.subject.apid) value.apids.add(item.entry.record.subject.apid);
    }
  }
  return [...rows.values()].map(({ row, apids }) => ({ ...row, apids: apids.size })).sort((a, b) => b.findings - a.findings || a.label.localeCompare(b.label));
}
function causeEvidence(causes) {
  return causes.some((cause) => cause.demonstrated) ? "demonstrated" : causes.length ? "candidate" : "unassigned";
}
function pipelinePart(id) {
  if (id.startsWith("E")) return "Independent evaluator";
  const number = Number(id.slice(1));
  if (number <= 6) return "Preprocessing (B00\u2013B06)";
  if (number <= 11) return "Classification (B07\u2013B11)";
  if (number <= 16) return "Extraction (B12\u2013B16)";
  return "Check execution (B17\u2013B25)";
}
export {
  breakpointTitle,
  checkLabel,
  drillIntoPortfolio,
  filterPortfolio,
  indexPortfolio,
  normalizeSearch,
  rankPortfolio,
  stateLabel
};
