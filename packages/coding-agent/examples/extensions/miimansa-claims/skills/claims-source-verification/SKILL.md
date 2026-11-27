---
name: claims-source-verification
description: Verify decisive claims facts against raw/redacted document evidence with exact patient, page, instance and phase scope.
---

Use configured raw/redacted roots and frozen source manifests. Pair originals
and redactions through explicit lineage, not APID or filename similarity alone.
Record missing mappings. Never treat a masked value as evidence of absence.

Verify physical page conventions: original pages are one-based; LIFT source
page_indices are zero-based. Preserve sparse sets without broadening to min/max
bounds. Crop ancestry and document instance identity are separate from file names.

Inspect the decisive field/row, patient, specimen, side and clinical phase as
relevant. General LIFT sidecars may list every assembled page for each field;
that is candidate-source navigation, not unique field-to-page proof.

Positive counterevidence may refute a specific assertion under partial coverage.
Absence requires complete relevant scope. Retain blank, unreadable, redacted,
missing and not-inspected as distinct limitations. Report exact references and
only the minimum source content needed for the authorized investigation.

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

Open only selected document instances and decisive pages/crops. Expand coverage
when an absence claim requires it, tracking inspected and uninspected pages
explicitly rather than loading all raw/redacted documents at once.
