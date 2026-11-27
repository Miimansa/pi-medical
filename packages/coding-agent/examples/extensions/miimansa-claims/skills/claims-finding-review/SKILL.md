---
name: claims-finding-review
description: Investigate a disputed claims finding and distinguish a candidate false-positive outcome from an explanation error.
---

Use `claims_workspace` to identify the configured cohort and source roots. Bind
the exact evaluation, full check code, finding and review before comparing runs.
Read the frozen snapshot, applicable written rule, source manifest and completed
reconciliation. The evaluation export is a review branch, not production truth.

An engine fail/flag is a false-positive candidate only when the independent
whole-rule outcome is pass/not_applicable. A contradicted sentence alone does
not establish that outcome. Retain unobserved, failed and literal `"null"`
results distinctly. Verify decisive facts against original source pages when
available; record coverage and policy limitations.

Return the disputed assertion, original and independent outcomes, evidence
references, unresolved prerequisites and next evidence needed. Use
`claims-error-attribution` when the task asks where a demonstrated error arose.

## Bounded artifact exploration

`claims_workspace`, `claims_attributions` and `read` are native Pi tools, not
shell commands. Never pass their names to bash. The active workspace paths are
provided in system context; use those paths directly if a native tool is
unavailable. If neither is available, ask for `/claims-setup` and stop discovery.
The harness repository, `packages/evals`, `node_modules`, extension tests and
theme files are not the configured claims evaluation export.

After two unsuccessful attempts to locate the same artifact, stop and report
the exact missing path/tool and evidence gap. Do not repeat broader variants of
the same search or guess that harness fixtures are production claim data.

Use `claims_workspace` for configured roots. Never run `ls -R`, `tree`, or an
unbounded recursive listing/search over the dataset root. Scope discovery to one
stage and the selected APIDs. Prefer manifests and exact APID paths. If a path is
unknown, inspect one directory level first, then search APID-specific filenames
within that stage with explicit depth and result limits. Widen only as needed;
report missing artifacts rather than dumping the dataset.

Limit each discovery/read result to 50 paths or 100 lines and 8 KiB, whichever
comes first, before tool output enters context. Use bounded tools or a local
script that emits only selected results. Parse large JSON locally and print only
relevant fields/records with JSON pointers; never print an entire artifact or
minified line. Report truncation and narrow the next query; truncated output is
not complete evidence. Keep a compact ledger of APID, run identity, path,
pointer/page and observation instead of repeated dumps.

For false-positive selection, inspect evaluation metadata/counts, then filter
records locally by engine fail/flag and independent whole-rule outcome. Return
only the requested number of candidates with IDs and evidence pointers. Select
APIDs before exploring source files; review candidates one at a time.
