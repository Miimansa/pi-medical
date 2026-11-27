# Claims attribution pilot task

Recorded: 2026-11-26

## Immediate deliverable

Reviewed attribution schema and three contrasting pilot examples. The reviewed
schema has been inspected. The current artifact/status update below distinguishes
format conversion from substantive pilot review.

## Example selection

Pick three false positives from:
/mnt/mdrive/frontier_model_redact/test_results/gpt-6.1-terra-full

Trace their evidence and intermediate outputs through:
/mnt/mdrive/frontier_model_redact/data
This directory contains subfolders for the pipeline stages.

## Acceptance criteria

- Capture the earliest demonstrated error, contributing causes, downstream
  effects, evidence references, corrected boundary, and replay result.
- Distinguish confirmed, probable, multiple-cause, and unresolved attribution.
- Keep evaluator error, redaction effect, and policy ambiguity separate.
- Review examples spanning runner, extraction, and upstream failures when
  available. Do not force that distribution when evidence is unavailable.
- Gaps stay unresolved. Do not invent missing historical evidence or replay results.

## Existing attribution reference

/home/ribhu/.codex/worktrees/ae7b/ntrvst-hackathon/evals/docs/error_attribution/
Relevant files: attribution-record-specification.json,
attribution-record.schema.json, breakpoints.json, breakpoint-matrix.csv,
and error-attribution-atlas.html.

## Instruction when recorded

Save this context only. Do not start selecting or tracing examples yet.
The user will next share views on the proposed pi plugins-and-skills plan.

## Subsequent authorization

The user approved extending the harness plan with a propagation UI, vLLM/data
onboarding and company branding, asked for ClickUp subtasks, and authorized
starting implementation. See `MIIMANSA_PI_PLAN.md`. The three substantive pilot
traces remain a separately tracked deliverable.

## Current artifact status

Three supplied assessments were converted to reviewed-schema `.viewer.json`
sidecars in `/mnt/mdrive/frontier_model_redact/data/attribution-records/`.
Original files remain unchanged. Full schema and viewer reader/API validation
passed, and the saved workspace now points to this root.

All three retain probable status. Independent whole-rule outcomes remain
unresolved; no new origin is confirmed by conversion and no correction replay
was executed. Runner arithmetic, runner report assessment and an unresolved
source/OCR/extraction date discrepancy are represented. The report assessment's
classification belongs to runner logic, not the upstream Classification module.

Remaining deliverable: independent source/whole-rule verification, exact
historical producer/consumer joins, and correction/replay evidence when actually
available. Missing inventories, audit copies and direct source proof remain gaps.
See the plan for updated ClickUp status and the package README for current usage.


## Pipeline repositories

| Stage | Repository | Reference branch |
| --- | --- | --- |
| Preprocessing/OCR | `/home/ribhu/Claims-preprocessing-pipeline` | `develop` |
| Classification | `/home/ribhu/claim_classification` | `fix/model-workflow-progress` |
| LIFT extraction | `/home/ribhu/LIFT-Extraction` | `feature/clinical_checks` |
| Clinical Checks | `/home/ribhu/ntrvst-hackathon` | `feat/eval-harness` |

These are source references, not proof that a historical artifact was generated
by the current branch. Bind exact run revisions before attributing a defect.
Model/provider setup is now handled by Pi, replacing the earlier vLLM onboarding
proposal. Claims setup only owns data paths and the cohort.
