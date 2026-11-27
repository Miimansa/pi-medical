---
name: claims-fix-validation
description: Plan and assess a bounded correction at a demonstrated claims boundary, including isolated replay and regression evidence.
---

Start from a reviewed attribution, not the final verdict alone. Specify the
corrected breakpoint, original and replacement artifact hashes, scope, contract
and exact downstream code/config/policy versions. Preserve original inputs and
outputs. Run corrections into a separate output location when execution is
authorized and supported; this package has no replay executor yet.

Compare the boundary output and each claimed downstream effect separately.
A changed result supports dependency but cannot restore missing historical
provenance. Record actual replay run/result identity, unchanged controls,
regressions and limitations. Never report a proposed replay as executed.

For code changes, inspect sibling implementation patterns and follow repository
checks. Keep clinical-policy ambiguity with the policy owner. Link correction
and replay evidence through the approved companion record contract; do not extend
the closed attribution schema without review.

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

Read only artifacts in the reviewed correction scope and selected controls.
Summarize replay differences locally by changed fields and evidence pointers;
retain full replay outputs on disk rather than dumping them into context.
