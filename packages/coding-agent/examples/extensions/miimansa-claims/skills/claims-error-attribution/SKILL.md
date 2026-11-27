---
name: claims-error-attribution
description: Trace a claims assertion through B00–B25 and E01–E04 using the reviewed attribution schema, preserving causal uncertainty.
---

Read existing sidecars with `claims_attributions`. Obtain the reviewed schema
and breakpoint definitions from the configured attribution bundle or the user's
provided reference. Existing sidecars are claims to inspect, not verified labels.

Trace backward from the exact frozen finding through operands, rule scope,
loaded input, extraction and classification; then verify forward from a candidate
origin. Compare captured input, output and applicable contract at each relevant
boundary. A copied wrong value is propagation, not another origin. Earlier
uninspected boundaries stay unknown; earliest demonstrated is not ultimate cause.

Use confirmed only for a demonstrated erroneous transformation with causal
dependency and resolved policy for that assertion. Use probable for a leading
cause with named missing proof. Multiple_cause needs distinct demonstrated
joint or independently sufficient causes; alternatives alone remain unresolved.

Keep evaluator error, source-data issue, redaction effect and policy ambiguity
separate from production defect. E01–E04 cannot cause an already frozen production
finding. Evidence must retain IDs, hashes, exact instance/row/page and run binding.

Capture corrected boundary and replay result only when actually available;
otherwise record the gap. Do not add fields to the closed reviewed schema:
use its approved companion contract once available. This package currently reads
records; it does not provide an attribution writer or replay execution tool.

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

Select candidate APIDs from evaluation results before exploring stage outputs.
For a three-APID task, investigate exactly three selected APIDs, one finding at a
time. Inspect evaluation metadata/counts first, then filter records locally; do
not dump a consolidated export. Use `claims-finding-review` to confirm whole-rule
false-positive status before assigning a production cause. Gaps stay unresolved.
