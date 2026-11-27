---
name: claims-cohort-analysis
description: Rank recurring claims pipeline improvement opportunities from reviewed attributions while preserving denominators and evidence limits.
---

Use `claims_attributions` and the selected workspace cohort. Group assertions by
demonstrated mechanism/breakpoint, then rule, package and producer revision where
those identities are captured. Count distinct findings and claims separately;
multiple assertions must not inflate affected-claim counts.

Separate confirmed defects, probable causes, unresolved cases, controls and
synthetic probes. Preserve evaluator/redaction/policy classes. Do not turn atlas
taxonomy or model judgments into measured incidence. Report denominator, coverage,
review method and missing identities alongside every rate.

Rank proposed improvements by reviewed affected cases and evidence strength.
Include correct controls and held-out APIDs in validation. A fail/flag-only queue
cannot estimate false negatives or whole-population accuracy.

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

Aggregate cohort counts locally and return grouped counts with a bounded set of
representative evidence references. Retrieve detailed records only for selected
examples; do not load every sidecar or source artifact into context. Report scan
limits and their effect on coverage and denominators.
