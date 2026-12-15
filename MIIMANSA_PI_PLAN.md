# Miimansa-Pi implementation plan

## Outcome

Turn Pi into a claims investigation workbench delivered as a Pi package of
extensions, themes and skills. Keep pipeline implementations independent. The
first slice makes workspace setup and existing attribution records usable;
later slices add evidence navigation, reviewed pilot traces and isolated replay.

## Product flows

1. Start Miimansa-Pi. On an unconfigured workspace, show setup instructions.
2. Use Pi's `/login`, `/model` and normal custom-model configuration for
   provider access and model selection. Run `/claims-setup` for the workspace
   name, APID file, four stage roots, raw/redacted roots, evaluation export and
   optional attribution root. Claims setup does not configure or select models.
3. Validate data paths and show per-APID source coverage and gaps; presence alone
   never proves a historical producer/consumer join. Save configuration only
   after successful validation and review.
4. Run `/claims-view` to start a browser viewer on all IPv4 interfaces using a
   session-token URL. Filter records by
   APID, check and attribution state. Select an assertion and inspect its
   production and evaluator paths, causes, downstream effects, evidence, gaps,
   proposed corrections and replay gaps. The detailed review shows saved replay
   companions or reports that none are recorded.
5. Investigate a frozen finding using the claims skills and generic file tools.
   Deterministic module adapters, a writer and isolated replay are planned.
   Review and validate append-only sidecars before interpreting their state.

## Architecture

- An installable package initially lives at
  `packages/coding-agent/examples/extensions/miimansa-claims/`, following Pi's
  existing extension examples and covered by its extension type check. It can
  be loaded locally without changing Pi's core or dependency lockfile.
- `index.ts` registers commands, terminal header/title, workspace prompt context and tools.
- `workspace.ts` owns private local configuration, validation and cohort coverage.
- `attribution.ts` reads reviewed sidecars and builds a directed propagation view.
- `viewer.ts` serves a local read-only UI. It does not serve arbitrary source
  paths or expose the raw dataset through a static filesystem root.
- Browser tokens and the Pi theme derive from `~/design-system.html`: navy,
  orange fills, dark accent text, tinted surfaces, 4pt spacing, restrained motion,
  Geist/Geist Mono font roles. Terminal fonts remain controlled by the terminal.
- Existing review stages 01–06 remain authoritative inputs. Attribution remains
  a separate stage-07 sidecar rather than changing their closed record schema.

## Attribution contract

Use B00–B25 for production and E01–E04 for evaluation. Preserve the reviewed
schema's confirmed/probable/multiple_cause/unresolved states, evidence IDs,
earliest demonstrated error, contributing causes, observed/possible downstream
effects, alternatives and gaps. Evaluator errors cannot cause frozen production
findings. Redaction effects and policy ambiguity remain distinct origin classes.

Corrections and replay need a versioned companion contract linked by attribution
ID/hash: corrected breakpoint and artifact, original/replacement input hashes,
frozen downstream revisions/configuration, replay run/output identity and observed
comparison. Do not silently extend the reviewed closed schema or invent replay
fields in historical records. Render missing correction/replay as not recorded.

The [version 1.0.0 companion schema and validator](packages/coding-agent/examples/extensions/miimansa-claims/replay-record.ts)
distinguish planned corrections from executed comparisons and bind both to the
exact attribution file. The [artifact verifier](packages/coding-agent/examples/extensions/miimansa-claims/replay-artifacts.ts)
resolves companion references against explicit roots and checks file hashes and
output isolation. The [run binding verifier](packages/coding-agent/examples/extensions/miimansa-claims/replay-run-binding.ts)
joins these files against trusted captures of exact run inputs and outputs.
Historical datasets without captured digests retain their provenance gaps.

Evidence reference resolution must preserve run/evaluation/finding/instance IDs,
hash convention, physical page convention, sparse membership and availability.
APID equality, matching filenames and matching values are not historical joins.
Missing artifacts stay unresolved. JSON-schema validation alone cannot establish
causal correctness or independently approved clinical policy.

## Delivery slices and ClickUp tracking

Parent: [Fork the Pi Harness and add the relevant plugins and skills](https://app.clickup.com/t/14yhyvne2z1).

| Slice | Acceptance | Task |
| --- | --- | --- |
| Workspace and attribution contracts | Versioned configuration and exact identity/gap rules; correction/replay extension explicitly versioned | [Contracts](https://app.clickup.com/t/14yhyvne2zt) |
| Onboarding | Configure and validate data roots and selected cohort; use Pi for models; private atomic save; cancel preserves prior config | [Onboarding](https://app.clickup.com/t/14yhyvne2zu) |
| Company branding | Miimansa-Pi startup/title and company terminal/browser tokens; configurable keys | [Branding](https://app.clickup.com/t/14yhyvne2zv) |
| Navigation adapters | Frozen finding to actual stage inputs/outputs; raw/redacted pairing; unresolved joins explicit | [Adapters](https://app.clickup.com/t/14yhyvne2zx) |
| Propagation viewer | Directed causes/effects, separate evaluator lane, evidence and gaps, accessible filtering; correction/replay visibility | [Viewer](https://app.clickup.com/t/14yhyvne2zy) |
| Workflow skills | Focused finding/source/attribution/evaluator/cohort/fix workflows matching available tools | [Skills](https://app.clickup.com/t/14yhyvne2zz) |
| Contrasting pilots | Three reviewed false-positive traces from the specified export; runner/extraction/upstream where supported; gaps unresolved | [Pilots](https://app.clickup.com/t/14yhyvne300) |
| Replay and dashboard handoff | Bounded correction into separate outputs, pinned downstream versions, exact dashboard selection | [Replay](https://app.clickup.com/t/14yhyvne301) |

Dependencies: contracts precede onboarding/adapters; branding and attribution
reading precede viewer completion; adapters and skills precede pilot review;
correction/replay validation follows verified boundary capture.

## Verification

Use synthetic fixtures for configuration validation, coverage gaps, malformed
sidecars, causal direction, path confinement, local HTTP behavior and frontend
interaction. Read the actual evaluation-export shapes without running new model
inference. Run specific changed tests and `npm run check`. Data onboarding does
not contact model endpoints; provider setup and capability checks belong to Pi.

## Current scope

Implementation starts with a runnable onboarding/branding/attribution-viewer
slice. Full module adapters, the three substantive pilot investigations,
correction/replay execution and dashboard embedding remain separately tracked.
No production pipeline changes, automatic adjudication or deployment are part
of this initial slice.

## Current delivery status

| Task | Status | Remaining acceptance |
| --- | --- | --- |
| [Contracts](https://app.clickup.com/t/14yhyvne2zt) | Review | Companion schema, artifact verification and run binding against captured ledgers implemented |
| [Data onboarding](https://app.clickup.com/t/14yhyvne2zu) | Complete | Provider selection is delegated to Pi; claims setup is data-only |
| [Branding](https://app.clickup.com/t/14yhyvne2zv) | Complete | Company terminal/browser design implemented |
| [Stage adapters](https://app.clickup.com/t/14yhyvne2zx) | To do | Exact historical joins, APID artifact locators and source navigation |
| [Viewer](https://app.clickup.com/t/14yhyvne2zy) | Review | Read-only companion display implemented; replay execution and dashboard handoff are separate |
| [Skills](https://app.clickup.com/t/14yhyvne2zz) | Complete | Guidance delivered; enforced budgets are not implemented |
| [Pilots](https://app.clickup.com/t/14yhyvne300) | In progress | Independent whole-rule/source review and historical provenance |
| [Replay/dashboard](https://app.clickup.com/t/14yhyvne301) | To do | Executor, observed comparisons and dashboard selection |

The parent remains in progress. The initial workbench is usable; completion of
its UI and skills does not imply validated pilot conclusions or end-to-end
pipeline navigation.

## Implemented behavior

Data-only workspace schema v2 is saved privately at
`.pi/miimansa/workspace.json`. Setup supports path completion, optional attribution
roots, validation errors, retained drafts and source/evaluation-cohort presence
gaps. Saved setup survives new sessions in the same project. `/login`, `/model`
and normal Pi custom-provider configuration own model credentials and selection;
the extension no longer registers vLLM or overrides the model at startup.

The model receives configured dataset paths before each request. Six skills
require evaluation-first APID selection, bounded stage searches, targeted JSON
reads, proper native tool calls and stopping after repeated discovery failures.
These instructions do not enforce runtime output limits or context budgets.

The read-only viewer binds all IPv4 interfaces, prints token-bearing hostname/IP
links and distinguishes missing session paths from unaccepted hostnames. Its
production/evaluator graph displays only recorded edges and uncertainty. It
shows references rather than opening arbitrary source files. The reader checks
navigation fields, references and causal direction; it is not a full clinical or
causal verifier and skips JSON objects without `attribution_id`.

The supplied Modal/SGLang deployment is configured outside the repository through
Pi: served ID `ds4.1flash`, context 1,048,576 tokens, response cap 16,384 tokens,
and template thinking toggle. Last model discovery returned HTTP 503. No live
inference success or endpoint health is claimed; credentials are never committed.

Branding also includes a nonblocking startup wordmark reveal with precomputed
terminal-width variants. It settles into the normal claims header, releases its
timer on completion/disposal and supports `PI_MOTION=0` for static startup.

## Pilot artifacts and validation

Three supplied assessments now have append-only `.viewer.json` sidecars under
`/mnt/mdrive/frontier_model_redact/data/attribution-records/`. Originals and
run-binding references are preserved. All three passed full reviewed external
schema validation and the viewer API returned all three with no reader errors.

They remain probable, with no newly demonstrated earliest error, possible causal
effects, unresolved independent whole-rule outcomes and no executed replay.
Contrasts include runner arithmetic, runner report assessment and an unresolved
source/OCR/extraction date discrepancy. Runner report classification is not the
upstream Classification module. Do not call these three confirmed false positives.
The one-time conversion did not install a converter, writer or clinical reviewer.

Verified implementation: 15 focused synthetic tests, six skill frontmatters and
`npm run check`; earlier browser keyboard/filter/mobile checks and terminal
startup/setup cancellation. Existing atlas records loaded without navigation
errors. No production pipeline changes, automatic adjudication, correction replay
or new independent clinical adjudication were performed.

Operating instructions, provider examples and troubleshooting are in the
[claims package README](packages/coding-agent/examples/extensions/miimansa-claims/README.md).
Patient records, local workspace files and provider credentials stay outside Git.
