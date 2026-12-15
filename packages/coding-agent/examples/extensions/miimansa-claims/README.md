# Miimansa-Pi claims package

First slice: private data workspace onboarding, terminal branding,
cohort presence checks and a local read-only attribution propagation viewer.
The full implementation plan and ClickUp links are in `MIIMANSA_PI_PLAN.md`
at the repository root.

## Start

On Linux or macOS with Node 22.19+, npm, and Git installed, run from the
repository root:

```bash
./install.sh
miipi
```

The installer builds the checkout and links `miipi` in `~/.local/bin`. Follow
its PATH instructions if needed. The launcher loads this package's commands,
skills, and theme automatically and preserves your current directory. Run it
from the same claims workspace directory to reuse `/claims-setup` configuration.
See the [installation and team onboarding guide](../../../../../docs/miipi-setup.md)
for cloning, custom command locations, model/server configuration, updates,
removal, and troubleshooting.

For source development after installing repository dependencies with
`npm ci --ignore-scripts`, the existing source launcher is also available:

```bash
./pi-test.sh -e ./packages/coding-agent/examples/extensions/miimansa-claims
```

For a separately installed Pi, use an absolute package path:

```bash
pi -e /absolute/path/pi-medical/packages/coding-agent/examples/extensions/miimansa-claims
```

Loading the package replaces the startup header/title with Miimansa-Pi, selects
the Miimansa theme in terminal mode and advertises its skills. The theme uses
company navy and orange tokens on dark terminals. Terminal fonts remain the
terminal's responsibility; browser fonts use Geist and Geist Mono when locally
installed, with system fallbacks. No font service is contacted.

In an interactive terminal, startup briefly reveals a width-adapted Miimansa
wordmark, then settles into the claims header. It uses precomputed terminal dot
patterns and makes no network requests. Set `PI_MOTION=0` before launching Pi to
disable the animation; non-TTY and `TERM=dumb` output use the static header.

## Onboard

Use Pi's `/login` and `/model` commands for provider authentication and model
selection. Custom endpoints such as vLLM use Pi's normal `models.json`
configuration; see [custom models](../../../docs/models.md). The claims
extension does not register a provider, select a model or contact a model endpoint
during setup or startup.

Run `/claims-setup` and enter a workspace name.
Supply a cohort file containing one APID per line and eight absolute roots:
raw, redacted, preprocessing/OCR, classification, extraction, Clinical Checks,
evaluation export and optionally attribution records. Leave the attribution path
blank if no records exist yet, or enter `none` to clear a previous selection.
Path fields support Tab completion, folders with spaces and `~/` home paths;
the completion key follows your Pi keybindings. The paths describe one selected cohort;
missing per-APID sources are reported as gaps.

Validation errors name the rejected field. If validation fails, `/claims-setup`
retains your draft for the current session; submit unchanged entries to keep them
and correct only the affected fields.

The current presence checker recognizes `<root>/<APID>/`, `<root>/<APID>.json`
and `<root>/classification/<APID>.json`. It does not recursively guess other
stage layouts or establish historical joins. Choose roots at those boundaries;
the module-specific adapters are a later slice.

Setup validates data paths and cohort coverage. After review, data-only
configuration (schema version 2) is saved atomically to
`.pi/miimansa/workspace.json` with owner-only permissions; the repository ignores
this folder. Cancel does not change the saved file. The saved data setup is reused
in subsequent sessions launched from the same directory. Model selection and
credentials are managed entirely by Pi. Pi's normal tool permissions still apply.

## View attribution

Run `/claims-view`. The viewer listens on `0.0.0.0` and prints complete clickable
links for local access, the machine hostname and its IPv4 interface addresses.
Choose the server IP reachable from your browser. Keep the port and full
session-token path unchanged. Opening only the IP and port shows instructions;
the session path is required to open the workspace. A missing trailing slash is
redirected automatically. After a reload or restart, use the newly printed link.
Unaccepted hostnames receive a distinct host-validation message.
The server stops when the Pi session shuts down. It serves only viewer assets
and the configured workspace/attribution projections. Replay previews also serve
claim-scoped files and explicitly referenced evidence inside configured roots to
clients with the complete session link on the private network. Arbitrary paths
cannot be requested.

The viewer reads schema-1.0.0 sidecars recursively under the attribution root
(up to 2000 JSON files), grouped by APID with one finding per reviewed sidecar.
Open a finding to trace backward from the flagged result through the extracted
value, document classification, recognized text and original page. Relevant
documents appear as selectable chips. Each document dossier keeps its image,
OCR, classification reasoning, searchable extracted fields, and frozen check
inputs together. Full JSON and other saved artifacts remain accessible in the
file library; no file dropdown is required to follow the traceback.

Document links use `traceability.extracted_fields[].source.source_filename`
and `all_sources[].source_filename`, classification `files`, and exact OCR
filename matches. Combined extractions retain their multi-source scope. Frozen
finding inputs are linked separately from claim-level measurements. Missing links
stay visible rather than being inferred from similar filenames.

Recorded causes link to their saved evidence. A health-card classification with
a populated Aadhaar extraction field from the same source adds a clearly labelled
card-separation hypothesis; it is not proof of a splitting defect. Files without
review sidecars are not automatically turned into false-positive findings.

The detailed expandable review retains separate production and evaluator lanes,
recorded causal edges, earliest-error bounds, causes, evidence references,
outcome/explanation distinctions and unresolved gaps. JSON objects containing `attribution_id`
are treated as records and validation failures are reported. JSON objects without that field are skipped as indexes or
other formats; an unsupported assessment can therefore yield an empty queue.
Synthetic records retain their recorded basis and must not be counted as reviewed clinical findings.

The reader validates navigation fields, evidence-ID references and causal
direction. It does not implement the complete reviewed JSON Schema, prove
evidence hashes against external files or certify attribution state. Historical
stage adapters and dashboard embedding remain separate from this reader.
The viewer inspects saved outputs and companions; no new inference, correction
execution or adjudication happens on viewer load. It does not infer exact fields
consumed by a check when the saved evidence does not identify them.

Replay inventories `<root>/<APID>/` and `<root>/<APID>.json`, plus
`classification/<APID>.json`, OCR's `ocr/<APID>/`,
`output/handoff/by_apid/<APID>/`, and `quality/by_apid/<APID>/`.
Explicit absolute evidence references are opened only within configured roots.
Missing files remain visible gaps. Previews support JSON, text, Markdown (as
plain text), CSV, JPEG, PNG, WebP and PDF, up to 32 MiB each. Inventories are
bounded to 4000 entries per stage. Files are current bytes; APID grouping and
matching filenames do not establish historical producer/consumer joins or verify
recorded hashes. Shared extraction/check roots do not imply check consumption.

The detailed review can verify a canonical Clinical Checks output against the
recorded engine run UUID, APID, finding ID and check code. It prefers the
run-keyed `claims/<APID>/<run-id>.json` over the compatibility `<APID>.json`.
Exact document keys from that output locate current extraction bodies as
**inferred** input links. A body becomes **verified** only when it matches the
whole-file `extraction` input at B17 in a trusted capture for the same run.
Ambiguous entries and hash mismatches stay **unresolved**. Verification covers
the body, not its traceability sidecar or upstream producer.

For a trusted capture, use `claims/<APID>/<run-id>.run-capture.json` under the
Clinical Checks root. The reviewed attribution must cite its absolute path and
SHA-256 as `captured_artifact` with `captured_verified` availability. Use a
`claims_run_capture` ledger with workspace-relative artifact paths and omit
`locator` for the whole body. Do not create a historical capture from present-day
files. Uncited captures and missing B17 entries cannot upgrade inferred links.

**Original and redacted sources** uses the selected review's evaluator source
manifest, pinned directly by attribution evidence or by a cited audit's digest
of that manifest. Only explicit pairs under the configured, claim-scoped source
roots are linked, and both file hashes must match. Sparse redacted page
selections and recorded split parents are retained. This verifies the file
versions in the recorded pair, not the redaction transform or a page-by-page
mapping to the original. No pair is inferred from matching filenames.

The traceback projection reads at most 300 JSON artifacts, up to 4 MiB per file,
and retains up to 1500 scalar fields per output. Full artifacts remain accessible.
OCR markup is displayed as recognized text without executing saved HTML.

The workbench uses locally bundled React, Radix tabs, Lucide icons and shadcn/ui
component source adapted to the existing font and colour tokens. It makes no CDN
requests. To rebuild the checked-in `web/workbench.js` asset after editing JSX:

```bash
cd packages/coding-agent/examples/extensions/miimansa-claims
npm ci --ignore-scripts
npm run build:web
```

## Investigate a finding

`miipi` loads the extension on every launch. With a separately installed Pi,
include this package using `-e` as shown above. Choose a tool-capable model with `/model`;
choose one with image support when inspecting source pages. The extension injects
saved cohort/source paths into the system prompt before each request. Native Pi
tools such as `claims_workspace`, `claims_attributions` and `read` must be invoked
as tools, not shell commands.

The workflows are:

| Skill | Purpose |
| --- | --- |
| `claims-apid-attributions` | Take APIDs through false-positive review, investigation and validated JSON publication |
| `claims-finding-review` | Verify a disputed assertion and distinguish explanation errors from whole-rule false positives |
| `claims-error-attribution` | Trace candidate origins and downstream effects through production/evaluator boundaries |
| `claims-source-verification` | Inspect exact original/redacted instances, pages and fields |
| `claims-evaluator-review` | Review snapshot binding, source selection, observation and reconciliation |
| `claims-cohort-analysis` | Aggregate reviewed cases with coverage and denominators |
| `claims-fix-validation` | Define a bounded correction and assess actual replay evidence |

For the complete APID-to-record workflow:

```text
/skill:claims-apid-attributions AP12205895 AP12316903 AP12273364
Find false-positive candidates, investigate one finding at a time, and write
validated attribution JSONs to the configured attribution root. Preserve gaps.
```

This workflow reuses the review and attribution skills and saves checkpoints
without requiring a prompt for each phase. It retains probable/unresolved cases
when evidence is missing. Supply the reviewed schema bundle if its documented
local reference is unavailable. Use `/reload` to discover the new skill in an
existing session with the claims package loaded.

For candidate selection only, start with a small checkpoint:

```text
/skill:claims-error-attribution Find three candidate false positives using the
configured evaluation export. Return APIDs, finding IDs, independent whole-rule
outcomes and evidence paths, then stop before tracing.
```

The skills require evaluation-first selection, one stage/APID at a time, targeted
JSON summaries, and outputs bounded to 50 paths, 100 lines and 8 KiB. They require
stopping after two unsuccessful searches for an artifact. These are instructions,
not runtime enforcement. The package has no deterministic artifact locator,
attribution writer, schema converter or replay executor. Generic file tools can
write sidecars, but the resulting records require validation and substantive
review. A schema-valid record is not an independently established cause.

## Add or refresh attribution records

Set the attribution root in `/claims-setup`; existing values are prefilled, so
there is no need to enter the workspace again from scratch. Alternatively, edit
only `roots.attributions` in the private `.pi/miimansa/workspace.json`, keeping
schema version 2 and all other fields. Run `/reload` after an external config edit,
then `/claims-view` and open its newly printed complete link. If only record files
changed under the same root, use **Refresh records** in the existing viewer.

Records must follow the reviewed `attribution-record.schema.json` version 1.0.0.
The schema and breakpoint reference currently live in the external NTRVST atlas
listed in [the pilot context](../../../../../CLAIMS_TASK_CONTEXT.md); they are not
bundled with this package. Viewer navigation needs `attribution_id`, `subject`,
`state`, `earliest_error`, `causes`, `effects`, `evidence`, outcomes and gaps.
Fields such as a top-level `apid`, `cause` and `key_evidence` alone are a different
format and are not automatically converted.

Three supplied assessments were converted manually into `.viewer.json` sidecars
under `/mnt/mdrive/frontier_model_redact/data/attribution-records/`. Original
files were retained and referenced by hash. All three passed the complete
external reviewed schema and the viewer reader/API checks. They remain probable,
with null demonstrated origins, possible effects and unresolved independent
whole-rule outcomes. Proposed corrections were retained as proposals; no replay
was executed. A CAG report classification inside Clinical Checks maps to runner
logic, not the separate upstream Classification module.

Patient records and local workspace/provider credentials are not repository
fixtures. The conversion was a one-time operation; no converter is installed.

## Correction and replay records

The [version 1.0.0 companion contract](replay-record.ts) is separate from the
closed attribution record. `parseReplayRecord` validates the companion against
the attribution ID and SHA-256 of the original attribution file bytes. It requires
a breakpoint recorded as demonstrated, distinct original and replacement input
artifacts, and downstream pins (full Git object IDs or SHA-256 image digests,
plus file references for frozen config and policy). Record unobserved evidence in `gaps`.

A `planned` record cannot claim a run or results. An `executed` record must
identify a distinct run and its manifest under a separate output root, and
include an observed before/after comparison at the corrected boundary. Record
downstream effects and controls separately, including regressions. An empty
comparison list means no comparisons recorded, not that checks passed.

Artifact references use logical `root_id` values, root-relative paths and SHA-256
hashes of file bytes. After parsing, call `verifyReplayArtifacts` with trusted,
stable root directories. It resolves each reference to a regular file inside its
configured root, verifies its hash, and rejects replay output roots that overlap
other roots or contain referenced hard-linked outputs. It returns canonical paths
only if every reference passes. Keep the directories unchanged between verification
and use.

The viewer loads saved companions for the selected finding from a sibling folder
named `<attribution-filename>.replays/` (for example, `finding.viewer.json.replays/`).
Save each companion there as a JSON file with a `.replay` suffix. Up to 32 entries
are allowed per folder and 1 MiB per companion. **Detailed review and pipeline map**
shows planned or recorded execution, comparisons, controls and gaps. The viewer
validates the record and its attribution link; it does not open replay artifacts,
verify their provenance or execute corrections.

To bind the files to exact runs as well, call [`verifyReplayRunBindings`](replay-run-binding.ts)
with the parsed record, configured roots, and the historical capture references
keyed by run ID. A version 1.0.0 `claims_run_capture` lists exact boundary inputs
and outputs by root, path, hash, and optional field/row locator. An input
marked `produced` names the upstream run and breakpoint; its output capture
must match. An `external` input still requires a captured consumption entry
but proves no upstream producer. Executed records also require the replay
capture to show that the replay consumed the replacement and emitted the
compared outputs.

Supply captures from trusted run-time evidence. APID, input directories,
matching filenames, and current bytes cannot substitute for a captured
input or output. In particular, an input-root-only LIFT manifest cannot prove
which classification snapshot was consumed. Leave those links unresolved.
Binding does not establish raw-to-redacted derivation, certify clinical
conclusions, or execute a replay.

## Modal and other compatible endpoints

Pi owns provider configuration. Merge a provider into `~/.pi/agent/models.json`
and store credentials through `/login` or an environment-variable reference. Keep
only the token as the key, without the `Authorization: Bearer` prefix. A Modal
Proxy Token uses the combined `wk-<id>.ws-<secret>` ID/secret format;
[Modal documents authentication here](https://modal.com/docs/guide/webhook-proxy-auth).

For the supplied SGLang deployment, the served model is `ds4.1flash` rather than
the Hugging Face repository ID. This example contains no credentials:

```json
{
  "providers": {
    "modal": {
      "name": "Modal",
      "baseUrl": "https://YOUR-ENDPOINT.us-west.modal.direct/v1",
      "api": "openai-completions",
      "authHeader": true,
      "models": [{
        "id": "ds4.1flash",
        "name": "Modal DeepSeek V4.1 Flash",
        "input": ["text"],
        "contextWindow": 1048576,
        "maxTokens": 16384,
        "reasoning": true,
        "compat": {
          "thinkingFormat": "chat-template",
          "chatTemplateKwargs": {"thinking": {"$var": "thinking.enabled"}},
          "supportsReasoningEffort": false
        }
      }]
    }
  }
}
```

These limits and template settings match the supplied deployment configuration,
not every Modal endpoint. `/thinking` toggles the template's `thinking` flag;
enabled levels use that deployment's server-configured effort. Its server permits
larger generation budgets; Pi deliberately caps responses at 16,384 tokens.
Open `/model` to reload model configuration and select the model; Ctrl+S in the
picker saves it as the default. The last discovery attempt returned HTTP 503, so
live inference and thinking/tool behavior on this deployment remain unverified.

## Troubleshooting

| Symptom | Action |
| --- | --- |
| `auto` tool choice rejected | Enable tool calling and the model-specific parser on the inference server. Pi skills require native tool use. vLLM's flags are `--enable-auto-tool-choice` and `--tool-call-parser`; the parser must match the served model. |
| Repeated searches in `packages/evals` or `node_modules` | Stop the run. `/reload` loads current extension/skills; `/new` clears accumulated history. Use the configured dataset roots and a small candidate-selection checkpoint. |
| `claims_workspace: command not found` or shell `read` errors | Those are native tools, not shell programs. Use tool calls or available file tools on the injected paths. |
| Context limit or truncated responses | Start `/new` or compact history; use smaller bounded steps. Ensure Pi's context/output limits match the deployment. The package has no additional enforced context safety margin. |
| Viewer instructions or missing-session response | Open the entire newly printed `/claims-view` URL, including its token path. |
| Empty viewer queue | Check the configured root and record format; objects without `attribution_id` are skipped. |
| Modal HTTP 503 | Inspect endpoint startup/warmup logs and availability. Local configuration acceptance does not prove a healthy remote server. |

`/new` reuses saved claims data configuration when launched in the same project
with the extension loaded. Schema v1 model-bearing workspaces are no longer
accepted; the current project's file was converted to v2 with data paths intact.
Other old workspaces need a data-only v2 configuration or a fresh `/claims-setup`.

## Validation and remaining scope

The current focused suites cover workspace validation/private save,
model-selection independence, coverage gaps, path completion, attribution links
and viewer HTTP boundaries, claim-scoped previews, document links, frozen inputs,
combined-source scope, card-separation hypotheses and the correction/replay
contract. Run from `packages/coding-agent`:

```bash
node ../../node_modules/vitest/dist/cli.js --run test/miimansa-claims.test.ts test/miimansa-journey.test.ts test/miimansa-replay-record.test.ts
```

Run `npm run check` from the repository root. Six skill frontmatters also passed
the skill validator. Earlier browser checks covered keyboard/filter/mobile
behavior; terminal checks covered startup and setup cancellation. Three live
sidecars were checked through full external JSON Schema validation and the actual
viewer API. No correction replay or new independent clinical review was run.

Complete: data onboarding, branding and seven skills. Contracts are in review.
Viewer and pilot validation remain in progress; stage adapters and isolated
replay/dashboard handoff are still to do. See the repository plan for task links.
