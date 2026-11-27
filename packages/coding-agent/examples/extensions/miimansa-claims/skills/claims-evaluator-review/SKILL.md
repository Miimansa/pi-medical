---
name: claims-evaluator-review
description: Investigate errors in claims snapshot/rule binding, source selection, observation, calculation or independent judgment.
---

Review E01 snapshot/rule binding, E02 source selection/redaction, E03 factual
observation/calculation and E04 reconciliation/audit separately. Use the exact
saved attempts and model inputs where available; do not recreate them as history.

Compare observed facts against supplied pixels before accepting a model's quote
or absence claim. Check policy authority and evaluation-date applicability
independently of engine implementation. Distinguish evaluation/reference dates
from printed clinical event dates.

A valid response schema or completed run does not establish factual accuracy.
Preserve model failures, unread pages, missing observations and explanation-only
errors. An evaluator error changes review conclusions, not frozen production.
Return the earliest demonstrated evaluator boundary and its supported effects.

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

Filter saved attempts by selected APID, finding and evaluation run before reading
prompts, observations or reconciliation. Extract decisive source/rule references
first; open only the corresponding pages and records.
