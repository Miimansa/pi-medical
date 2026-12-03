---
name: claims-apid-attributions
description: Take specified APIDs through false-positive candidate review and causal investigation to complete, validated attribution JSON sidecars in the configured claims workspace.
---

# APIDs to attribution records

Complete the requested APIDs through saved attribution records. Reuse the sibling
skills below for their respective decisions; this skill supplies sequencing,
checkpoints and publication. Candidate selection or a checkpoint ledger alone is
not completion. Respect requests to stop at an earlier phase or wait between
checkpoints; otherwise continue through writing and validation without requiring
repeated “continue” prompts.

## Resolve inputs

Use native `claims_workspace` and `claims_attributions` tools for configured roots
and existing records. These are not shell commands. When unavailable, use the
workspace paths injected into system context or the private
`.pi/miimansa/workspace.json`. If unavailable, request `/claims-setup` and stop
discovery. Require an attribution output root before publication.

Use only requested APIDs and any requested finding/count limits. Obtain the
reviewed `attribution-record.schema.json`, specification and `breakpoints.json`
from the supplied bundle; this package does not bundle them. The local reference
is documented in `../../../../../../../CLAIMS_TASK_CONTEXT.md`. If that reference
is unavailable, request its location rather than guessing the schema. Read the
schema/specification and relevant breakpoint definitions before composing records.

## Select and verify findings

Read [claims-finding-review](../claims-finding-review/SKILL.md). Inspect evaluation
metadata and filter locally to requested APIDs. Enumerate findings with full
check code, finding/assertion identity, evaluation/review/run identity, production
outcome, independent whole-rule outcome and evidence pointers. Track selection
coverage and incomplete/failed reviews; do not infer no false positives from an
incomplete scan.

Production fail/flag plus an independently supported pass/not_applicable is the
false-positive criterion. A contradicted sentence is only an assertion dispute.
Keep evaluator-proposed outcomes provisional until independently verified.
Investigate those candidates without labelling them confirmed false positives.
Preserve production outcome, independent whole-rule outcome and explanation
error separately. Report APIDs with no candidates explicitly.

## Investigate one finding at a time

Read [claims-error-attribution](../claims-error-attribution/SKILL.md). Bind the
frozen snapshot, written rule, source manifest, observations and reconciliation
to the exact finding/run before tracing dependencies. Read
[claims-source-verification](../claims-source-verification/SKILL.md) for decisive
source facts and [claims-evaluator-review](../claims-evaluator-review/SKILL.md)
when assessing E01–E04.

Trace relevant production boundaries backward, then verify forward from a
candidate origin using captured input, output and applicable contract. Inspect
only dependencies that could explain the assertion; a complete B00–B25 tour is
unnecessary. Current code is reconstruction unless bound to historical execution.
Retain historical joins, source hash mismatches and policy-authority gaps.
If source pixels cannot be inspected, label descriptions as evaluator-reported
or OCR-derived; do not claim independent pixel verification.

Save a compact per-finding ledger under `.pi/miimansa/trace-checkpoints/`, outside
the viewer's scanned root. Include identity, phase, evidence IDs, paths, hashes,
JSON pointers/pages/rows, established facts, hypotheses, gaps and next boundary.
Resume from it rather than repeating discovery. Apply the sibling skills' bounded
exploration rules: at most 50 paths, 100 lines and 8 KiB per output; parse large
JSON locally; after two failed artifact lookups, record the gap and move on.
Checkpoint at phase boundaries or a user-specified tool budget.

When available evidence is exhausted, write a complete probable/unresolved record
with explicit gaps. Do not keep searching indefinitely to force confirmation.
Use `earliest_error=null` when no erroneous transformation is demonstrated.
Alternatives alone do not establish multiple causes. Keep production defects,
evaluator errors, source issues, redaction effects and policy ambiguity distinct.
Do not execute correction replays as part of this workflow.

## Write and validate records

Use generic file tools; the extension has no attribution writer tool. Populate
every required reviewed-schema field using supported values. Unknown information
uses schema-permitted nulls/gaps, never invented IDs, hashes, causes or replay
results. Record provisional outcomes and limitations explicitly in allowed fields.
Keep ledger-only analysis outside the closed schema.

Use stable filenames incorporating APID, full check code and finding/assertion
identity, ending in `.viewer.json`. Inspect any existing record before replacing
it. Replace only the same finding/assertion in the same run/review scope; back it
up outside the scanned attribution root first. Preserve different checks,
assertions and runs. Write a temporary candidate outside the scanned root and
validate before placing it in the final location. Preserve source/evaluation files.

Validate against the complete reviewed JSON Schema, including format checks.
Check evidence-ID uniqueness/references and actual available file hashes; a
manifest/current-byte mismatch stays a gap, never silently becomes a match.
Check breakpoint IDs and causal direction; evaluator boundaries cannot cause
already frozen production findings.

Also use the actual `parseAttribution` export in `../../attribution.ts` or the
running viewer reader/API to validate compatibility. Its navigation checks do
not replace complete schema validation. A hand-written mirror does not establish
that the actual reader accepted the record. If either validator is unavailable,
retain a draft outside the scanned root and report the exact blocker.

After saving, re-read the final bytes and verify the record through
`claims_attributions` or the viewer reader/API. With an open viewer, use Refresh
records when UI control is available; otherwise tell the user to click it. Do not
claim a UI click from an API refresh. Report exact filenames, candidate/reviewed
counts and coverage, false-positive verification status, attribution states,
schema/reader validation results and remaining gaps. Validation proves format
and compatibility, not causal or clinical correctness.
