<p align="center">
  <a href="https://miimansa.com"><img src="assets/miimansa-logo.svg" alt="Miimansa logo" width="280"></a>
  &nbsp;&nbsp;&nbsp;&nbsp;
  <a href="https://pi.dev"><img src="https://pi.dev/logo-auto.svg" alt="Pi logo" width="80"></a>
</p>

# Miimansa-Pi

An agent harness for investigating health-insurance claims and tracing flagged
findings back to their source evidence. Built on [Pi](https://pi.dev), it combines
an extensible terminal agent, claims investigation skills, and a browser workbench
for inspecting saved pipeline outputs.

The goal is to make a disputed finding explainable: what did the check read,
where did that value come from, and at which step might the error have started?

## Follow a finding back to its source

Claims pass through preprocessing and OCR, document classification, extraction,
and clinical checks. A disputed result may reflect an error in a production
stage or in the independent evaluation that reviews it.

Miimansa-Pi groups investigations by **APID**, the claim identifier. Open a finding
to walk backward through its evidence:

**Flagged result → extracted value → document classification → OCR and splitting → original page**

Each document dossier keeps the original image or PDF alongside its recognized
text, classification reasoning, extracted JSON fields, and the inputs recorded
in the frozen check result. Relevant documents appear as selectable chips;
full artifacts and detailed attribution remain accessible.

For example, a source classified as a health card may also have an Aadhaar field
in its extraction. The workbench surfaces that overlap as a possible card-splitting
issue and lets the investigator inspect the image, OCR, and saved splitting log.
The overlap is a hypothesis to investigate, not a confirmed defect.

## What the harness provides

- **A reusable data workspace.** Configure the APID cohort and source roots once
  with `/claims-setup`. Later sessions reuse the saved configuration.
- **An investigation agent.** Claims skills guide finding review, source
  verification, error attribution, evaluator review, cohort analysis, and fix
  validation. Pi supplies the model, tools, and conversation runtime.
- **A visual traceback workbench.** `/claims-view` opens saved results and their
  source documents, with searchable fields, document tabs, original/redacted
  previews, and possible error points linked to evidence.
- **Explicit uncertainty.** Recorded causes, possible causes, missing artifacts,
  and unresolved outcomes remain distinct. Document links follow saved source
  filenames; a matching filename alone does not prove historical run identity.
- **Provider choice.** Use Pi's `/login`, `/model`, and custom-provider
  configuration. Claims setup manages data paths independently of model access.

## Get started

See the [installation and team onboarding guide](docs/miipi-setup.md) for PATH
setup, workspace directories, shared Inkling endpoints, attribution prerequisites,
updates, removal, and troubleshooting.

On Linux or macOS, install Node.js **22.19 or newer**, npm, and Git. Then:

```bash
git clone --branch develop https://github.com/Miimansa/pi-medical.git
cd pi-medical
./install.sh
miipi
```

The installer installs lockfile-pinned dependencies with lifecycle scripts disabled,
builds the agent, and links `miipi` in `~/.local/bin`. If that directory is not
on your PATH, follow the printed `export PATH=...` instruction and add it to
your shell profile. Use `./install.sh --bin-dir /your/bin` to choose another
directory. An existing unrelated `miipi` command is never overwritten.

`miipi` loads the claims extension, skills, and theme automatically. It works
from any directory and uses that directory as the claims workspace. Return to
the same workspace directory to reuse its saved data configuration. The checkout
must remain available because the installed command links to it. You can also
run `./miipi` directly from the checkout after installation.

The first installation needs network access for npm dependencies and the model
catalog. Model inference still requires each user's provider login/API key or
access to a configured model server; the installer does not install Inkling or
copy the developer's model settings. Claims datasets are configured separately.

To update an installed checkout:

```bash
cd /path/to/pi-medical
git pull --ff-only
./install.sh
```

To remove the command, remove the `miipi` symlink from your selected bin directory.
This leaves the checkout, credentials, sessions, and claims workspace intact.

Inside Miimansa-Pi:

1. Use `/login` and `/model` to configure your provider and select a model.
2. Run `/claims-setup`. Supply a workspace name, a file containing one APID per
   line, and the raw, redacted, preprocessing/OCR, classification, extraction,
   checks, evaluation-export, and optional attribution roots.
3. Run `/claims-view` and open the complete session link printed in the terminal.
4. Choose an APID and finding, then follow the traceback or ask the agent to
   investigate the selected evidence.

The viewer listens on `0.0.0.0` for access from the private network. Keep the full
session path in the URL. Its UI assets are bundled locally, including React,
shadcn/ui components, Radix tabs, and icons; the viewer makes no CDN requests.

Workspace configuration is saved in `.pi/miimansa/workspace.json`, which is
ignored by Git. Patient records and provider credentials stay outside the
repository. Loading the extension does not run model inference or contact a
model endpoint.

Start a bounded investigation with a skill, for example:

```text
/skill:claims-finding-review Review one disputed finding from the configured
evaluation export. Show the APID, check result, relevant source documents,
extracted fields, and evidence gaps before proposing a cause.
```

See the [claims package guide](packages/coding-agent/examples/extensions/miimansa-claims/README.md)
for setup details, supported artifact layouts, model configuration, and troubleshooting.

## Current scope

The harness supports data onboarding, seven investigation skills, reviewed
attribution records, document-linked traceback, source previews, and a read-only
browser workbench. The viewer inspects saved outputs; it does not rerun models
or checks, independently certify clinical conclusions, or execute proposed fixes.

Exact historical producer/consumer verification, isolated correction replay,
observed before/after comparisons, and dashboard integration remain planned work.
See the [implementation plan](MIIMANSA_PI_PLAN.md) for the broader delivery scope.

## Repository map

| Area | Purpose |
| --- | --- |
| [Miimansa claims package](packages/coding-agent/examples/extensions/miimansa-claims) | Commands, workspace setup, branding, and investigation tools |
| [Investigation skills](packages/coding-agent/examples/extensions/miimansa-claims/skills) | Finding, source, attribution, evaluator, cohort, and fix workflows |
| [Document traceback](packages/coding-agent/examples/extensions/miimansa-claims/journey.ts) | Links saved classification, extraction, and check inputs to documents |
| [Browser workbench](packages/coding-agent/examples/extensions/miimansa-claims/web) | Connected traceback, document dossiers, and evidence inspection |
| [Pi coding agent](packages/coding-agent) | Terminal harness, extensions, provider configuration, and sessions |
| [Pi AI](packages/ai) | Multi-provider model API |

Pipeline implementations remain independent of this repository. Miimansa-Pi
loads their saved artifacts and helps investigate the resulting findings.

## Development and verification

```bash
npm run check
```

Run the focused claims suites from `packages/coding-agent`:

```bash
node ../../node_modules/vitest/dist/cli.js --run \
  test/miimansa-claims.test.ts test/miimansa-journey.test.ts
```

The browser bundle is checked in so the workbench runs without a frontend build
step. After changing its JSX, rebuild it with the package's pinned dependencies:

```bash
cd packages/coding-agent/examples/extensions/miimansa-claims
npm ci --ignore-scripts
npm run build:web
```

Follow [AGENTS.md](AGENTS.md) for repository rules and
[CONTRIBUTING.md](CONTRIBUTING.md) for upstream contribution guidelines.

## Built on Pi

Miimansa-Pi extends the [Pi agent harness](https://pi.dev) through its extension,
skill, and theme interfaces. The upstream CLI, libraries, documentation, and
attribution remain part of this fork. The repository is [MIT licensed](LICENSE).
The Miimansa wordmark is sourced from the
[official website asset](https://miimansa.com/assets/miimansa-logo-cropped-RZta-u-o.svg).

<details>
<summary>Upstream Pi documentation, packages, and acknowledgements</summary>

<p align="center">
  <a href="https://discord.com/invite/3cU7Bz4UPx"><img alt="Discord" src="https://img.shields.io/badge/discord-community-5865F2?style=flat-square&logo=discord&logoColor=white" /></a>
  <a href="https://www.npmjs.com/package/@earendil-works/pi-coding-agent"><img alt="npm" src="https://img.shields.io/npm/v/@earendil-works/pi-coding-agent?style=flat-square" /></a>
</p>

> New issues and PRs from new contributors are auto-closed by default. Maintainers review auto-closed issues daily. See [CONTRIBUTING.md](CONTRIBUTING.md).

# Pi

Pi is a minimal, extensible agent harness that you can make your own.

Adapt Pi to your workflows, not the other way around. Customize Pi with [extensions](packages/coding-agent/docs/extensions.md), [skills](packages/coding-agent/docs/skills.md), [prompt templates](packages/coding-agent/docs/prompt-templates.md), and [themes](packages/coding-agent/docs/themes.md). Bundle them as [Pi packages](packages/coding-agent/docs/packages.md) and share via npm or git.

Pi ships with powerful defaults but skips features like sub-agents and plan mode. Ask Pi to build what you want, or install a package that does it your way.

Use Pi [interactively](packages/coding-agent/docs/usage.md), automate it in [print or JSON mode](packages/coding-agent/docs/cli.md), control it over [RPC](packages/coding-agent/docs/rpc.md), or build apps with the [Pi TypeScript SDK](packages/coding-agent/docs/sdk.md). See [OpenClaw](https://github.com/OpenClaw/OpenClaw) for a real-world integration.

## Getting started

Install the command-line interface:

```bash
curl -fsSL https://pi.dev/install.sh | sh
```

On Windows:

```shell
powershell -c "irm https://pi.dev/install.ps1 | iex"
```

The installer pins all dependencies and updates Pi with `pi update`. Alternatively, install directly with npm, which does not pin transitive dependencies:

```bash
npm install -g --ignore-scripts @earendil-works/pi-coding-agent
```

Pi requires Node.js 22.19 or newer. The macOS, Linux, and Windows installers can install it if needed. Pi does not require dependency lifecycle scripts for a normal npm installation.

Start Pi in the directory where you want it to work:

```bash
cd /path/to/project
pi
```

For a built-in AI provider, run `/login` inside Pi to connect a subscription or API key. Then give Pi a task.

See the [documentation](https://pi.dev/docs/latest) for full setup and usage instructions, or [visit pi.dev](https://pi.dev) for demos.

## Run with Nix

```bash
nix run github:earendil-works/pi/stable
```

`stable` points at the latest release. Install it with `nix profile add github:earendil-works/pi/stable` and update with `nix profile upgrade pi`. Use a release tag such as `github:earendil-works/pi/v1.0.0` to pin a version, or `github:earendil-works/pi` for unreleased changes on `main`. Nix builds Pi from source.

Supports ARM64 and x86-64 on Linux and macOS. Use `nix build .` or `nix run .` to build or run your checkout.

Nix builds are offline, so the bundled model data comes from a pi.dev model catalog revision pinned in `nix/model-catalog.json`. At runtime, Pi still overlays newer catalog data from pi.dev as usual. The Nix workflow replaces the pin on `main` when it no longer matches the checkout, for example after a provider is added or gains a new model type. To refresh it by hand:

```bash
npm run update:model-catalog-pin
```

## Packages

This monorepo contains the Pi CLI and its supporting libraries.

| Package | Description |
|---------|-------------|
| **[@earendil-works/chord](packages/chord)** | Object runtime for apps across processes: contracts, documents, a store, links, plugins with hot reload, HTTP, workers, web and terminal clients |
| **[@earendil-works/pi-telemetry](packages/telemetry)** | Vendor-neutral telemetry contracts, reference adapter, conformance tests, and typed schemas |
| **[@earendil-works/pi-ai](packages/ai)** | Unified multi-provider LLM API (OpenAI, Anthropic, Google, etc.) |
| **[@earendil-works/pi-durable](packages/durable)** | Durable conversation, task, and document runtime |
| **[@earendil-works/pi-agent-core](packages/agent)** | Agent runtime with tool calling and state management |
| **[@earendil-works/pi-coding-agent](packages/coding-agent)** | Interactive coding agent CLI |
| **[@earendil-works/pi-tui](packages/tui)** | Terminal UI library with differential rendering |

For Slack/chat automation and workflows see [earendil-works/pi-chat](https://github.com/earendil-works/pi-chat).

## Permissions & Containerization

Pi does not include a built-in permission system for restricting filesystem, process, network, or credential access. By default, it runs with the permissions of the user and process that launched it.

If you need stronger boundaries, containerize or sandbox Pi. See [packages/coding-agent/docs/containerization.md](packages/coding-agent/docs/containerization.md) for three patterns:

- **Gondolin extension**: keep `pi` and provider auth on the host while routing built-in tools and `!` commands into a local Linux micro-VM.
- **Plain Docker**: run the whole `pi` process in a local container for simple isolation.
- **OpenShell**: run the whole `pi` process in a policy-controlled sandbox.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for contribution guidelines and [AGENTS.md](AGENTS.md) for project-specific rules (for both humans and agents).  Longer term plans for Pi can also be found in [RFCs](https://rfc.earendil.com/keyword/pi).

## Development

```bash
npm install --ignore-scripts  # Install all dependencies without running lifecycle scripts
npm run build         # Refresh model data, then build all packages
npm run build:offline # Rebuild using existing model data without network access
npm run check         # Lint, format, and type check
./test.sh            # Run tests (skips LLM-dependent tests without API keys)
./pi-test.sh         # Run pi from sources (can be run from any directory)
```

### Using local packages outside the monorepo

Build every public package into one coherent local artifact set:

```bash
npm run pack:packages -- --out .artifacts/pi-packages
```

This refreshes model data before building `pi-ai`. To avoid network access when
model data is already hydrated, pass `--offline-model-data`.

Then configure an external project to consume one package and resolve all of
its Pi dependencies from the same artifact set. npm is the default:

```bash
node scripts/use-local-packages.mjs \
  --manifest .artifacts/pi-packages/manifest.json \
  --consumer ../my-project \
  --package @earendil-works/pi-durable \
  --package @earendil-works/pi-agent-core
cd ../my-project
npm install --ignore-scripts
```

For a pnpm project, point `--consumer` at the workspace root:

```bash
node scripts/use-local-packages.mjs \
  --manifest .artifacts/pi-packages/manifest.json \
  --consumer ../my-project \
  --package @earendil-works/pi-agent-core \
  --package-manager pnpm
cd ../my-project
pnpm install --ignore-scripts
```

Repeat `--package` for each direct dependency. The command updates the
consumer's `package.json` with content-addressed local `file:` references. It
writes transitive overrides to `package.json` for npm or `pnpm-workspace.yaml`
for pnpm. Keep the artifact directory available while installing or updating
the consumer. Re-run both commands after changing Pi source.

## Building standalone binaries from release source

GitHub releases include a versioned source archive covered by the release's `SHA256SUMS` file. Extract it and run the same build script used for the official standalone binaries:

```bash
VERSION="<release-version>"
tar -xzf "pi-${VERSION}-source.tar.gz"
cd "pi-${VERSION}"
./scripts/build-binaries.sh --offline-model-data --platform linux-x64 --out "$PWD/out"
```

The archive includes release model data and native prebuilds. `--offline-model-data` uses that model data without refreshing provider catalogs. The script installs dependencies and builds the executable with its runtime assets; pass `--skip-install` if dependencies are already provided.

## Supply-chain hardening

We treat npm dependency changes as reviewed code changes.

- Direct external dependencies are pinned to exact versions. Internal workspace packages remain version-ranged.
- `.npmrc` sets `save-exact=true` and `min-release-age=2` to avoid same-day dependency releases during npm resolution.
- `package-lock.json` is the dependency ground truth. Pre-commit blocks accidental lockfile commits unless `PI_ALLOW_LOCKFILE_CHANGE=1` is set.
- `npm run check` verifies pinned direct deps, native TypeScript import compatibility, and the generated coding-agent install lock.
- The pi.dev installer installs from `packages/coding-agent/install-lock/`, generated from the root lockfile, to pin transitive deps. The npm package does not pin transitive deps.
- Local release smoke tests and npm publication use the same tarball packer; npm publishes the validated tarballs rather than repacking workspace directories.
- Local release installs, documented npm installs, and `pi update --self` use `--ignore-scripts` where supported.
- CI installs with `npm ci --ignore-scripts`, and a scheduled GitHub workflow runs `npm audit --omit=dev` plus `npm audit signatures --omit=dev`.
- Install lock generation has an explicit allowlist for dependency lifecycle scripts; new lifecycle-script deps fail checks until reviewed.

## Share your OSS coding agent sessions

If you use Pi or other coding agents for open source work, please share your sessions.

Public OSS session data helps improve coding agents with real-world tasks, tool use, failures, and fixes instead of toy benchmarks.

For the full explanation, see [this post on X](https://x.com/badlogicgames/status/2037811643774652911).

To publish sessions, use [`badlogic/pi-share-hf`](https://github.com/badlogic/pi-share-hf). Read its README.md for setup instructions. All you need is a Hugging Face account, the Hugging Face CLI, and `pi-share-hf`.

You can also watch [this video](https://x.com/badlogicgames/status/2041151967695634619), where I show how I publish my `pi-mono` sessions.

I regularly publish my own `pi-mono` work sessions here:

- [badlogicgames/pi-mono on Hugging Face](https://huggingface.co/datasets/badlogicgames/pi-mono)

## License

MIT

### Forks and the Google AI Ultra plan sign-in

pi's Google AI Ultra plan sign-in uses a Google OAuth client that Google approved for pi only (`PI_GOOGLE_AI_ULTRA_CLIENT` in [`packages/coding-agent/src/core/client-identity.ts`](packages/coding-agent/src/core/client-identity.ts)). Forks and other apps built on pi's packages must register their own Google OAuth client and replace pi's. `@earendil-works/pi-ai` ships no client; see "OAuth Providers" in [`packages/ai/README.md`](packages/ai/README.md#oauth-providers).

<p align="center">
  <a href="https://pi.dev">pi.dev</a> domain graciously donated by
  <br /><br />
  <a href="https://exe.dev"><img src="packages/coding-agent/docs/images/exy.png" alt="Exy mascot" width="48" /><br />exe.dev</a>
</p>

</details>
