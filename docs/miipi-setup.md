# Install and use Miimansa-Pi

Miimansa-Pi runs from a local checkout of this repository. Install it once, then
run `miipi` from the directory where you want to investigate claims. The command
loads the claims extension, all seven investigation skills, and the Miimansa theme.

## Prerequisites

- Linux or macOS with Bash. The repository's `install.sh` is not a native Windows installer.
- Git, npm, and Node.js 22.19 or newer available in your terminal.
- Access to this GitHub repository and network access for npm dependencies and model catalogs.
- A provider login/API key or access to a compatible model server for investigations.
- Claims artifacts accessible from the machine running `miipi`.

Check the installed tools:

```bash
git --version
node --version
npm --version
```

The installer does not install Node.js, a model server, model weights, or claims
datasets. No GPU is needed on the client when using a remote model server.

## Clone and install

Use the branch containing the installer. Once the installer is merged into
`develop`, the team setup command is:

```bash
git clone --branch develop https://github.com/Miimansa/pi-medical.git
cd pi-medical
./install.sh
```

The installer runs `npm ci --ignore-scripts`, builds the workspace packages,
checks the CLI version, and creates `~/.local/bin/miipi` as a symlink to this
checkout's launcher. Dependencies use the repository lockfile. Builds refresh
provider model catalogs, so model metadata can change independently of the lockfile.
The checked-in viewer assets do not require a separate frontend build for normal use.

The installer leaves shell profiles and provider/workspace configuration alone.
It refuses to replace an unrelated command at the destination. To choose a
different command directory:

```bash
./install.sh --bin-dir "$HOME/bin"
```

Keep the checkout available after installation. The command runs its built CLI
and reads the claims extension from that checkout. If you move the checkout,
inspect the old launcher link before reinstalling:

```bash
readlink "$HOME/.local/bin/miipi"
```

Use the path in your custom `--bin-dir` instead if you chose one. Only if the
link points to the launcher in the old checkout, remove that symlink and run
`./install.sh` from the new checkout, repeating your custom `--bin-dir` if used.
The installer refuses to replace the stale link automatically, even if dangling.

## Make the command available

If `~/.local/bin` is already on your PATH, no shell change is needed. Otherwise,
the installer prints the required PATH entry. For the default location:

```bash
export PATH="$HOME/.local/bin:$PATH"
```

Run that line in the current terminal and add it once to your shell profile
(`~/.bashrc` for Bash or `~/.zshrc` for Zsh). For a custom bin directory, use
the path printed by the installer. Verify:

```bash
command -v miipi
miipi --version
```

You can also run `/absolute/path/to/pi-medical/miipi` without changing PATH.

## Start a claims workspace

The launcher preserves your current directory. Claims configuration is saved in
that directory's `.pi/miimansa/workspace.json`; it is not a machine-wide setting.
Choose a directory you will return to for the same cohort:

```bash
mkdir -p "$HOME/claims-workspace"
cd "$HOME/claims-workspace"
miipi
```

On first launch:

1. Run `/login` to configure a supported provider, or configure a custom endpoint
   as described below. Run `/model` to select a tool-capable model. Use an
   image-capable model when inspecting original pages.
2. Run `/claims-setup`. Supply a workspace name, a file with one APID per line,
   and absolute roots for raw files, redacted files, preprocessing/OCR,
   classification, extraction, Clinical Checks, and the evaluation export.
   The evaluation root should contain `findings.json`.
3. Set an attribution root if you have saved records or intend to write them.
   Viewing without records is allowed; writing attributions requires an output root.
4. Run `/claims-view` and open the complete URL printed in the terminal,
   including its session-token path. When accessing another machine, use its
   reachable server address from the printed links. The viewer closes when the
   agent session ends.

Paths must be accessible to the agent process. A browser on your laptop does
not make laptop-local paths available to an agent running on a server.

Return to the same directory and run `miipi` for subsequent sessions. Running
from another directory selects that directory's workspace configuration instead.

## Use Inkling or another compatible model server

Each user configures model access independently. The installer does not copy the
developer's `models.json`, credentials, or local endpoint settings. For a shared
server, obtain its endpoint, served model ID, limits, and authentication details
from the team operating it.

Merge custom provider definitions into `~/.pi/agent/models.json`, preserving any
existing providers. This example matches the local Inkling deployment on port
8100 and uses a placeholder local API key:

```json
{
  "providers": {
    "local-inkling": {
      "name": "Inkling",
      "baseUrl": "http://127.0.0.1:8100/v1",
      "api": "openai-completions",
      "apiKey": "local",
      "models": [{
        "id": "inkling-pi",
        "name": "Inkling 2 Mini Pi adapter",
        "input": ["text"],
        "contextWindow": 196608,
        "maxTokens": 16384,
        "compat": { "supportsReasoningEffort": false }
      }]
    }
  }
}
```

`127.0.0.1` refers to the machine running the agent. It works only when the model
server is local or a tunnel exposes it on that machine. A server listening only
on its own loopback interface is not reachable directly from teammates' machines.
Use the team's reachable endpoint and its required authentication for remote use;
the placeholder key is not a shared-server credential. Confirm the served model
ID and limits instead of assuming every endpoint matches this example.

Open `/model` after saving the file and select the configured model. Custom
servers must support native tool calls; text generation alone is insufficient
for the investigation workflows. See the [model configuration reference](../packages/coding-agent/docs/models.md)
and [claims endpoint guidance](../packages/coding-agent/examples/extensions/miimansa-claims/README.md#modal-and-other-compatible-endpoints).

## Investigate an APID

For a bounded review without writing attribution records:

```text
/skill:claims-finding-review Review one disputed finding from the configured evaluation export. Show the production result, independent whole-rule outcome, source evidence, and remaining gaps.
```

To investigate and save attribution records, substitute an APID from your cohort:

```text
/skill:claims-apid-attributions YOUR_APID
```

The attribution workflow also needs the reviewed schema bundle, which is not
included in this repository: `attribution-record.schema.json`, its specification,
and `breakpoints.json`. Obtain the bundle from your team and provide its local
path. The developer-specific reference in `CLAIMS_TASK_CONTEXT.md` may not exist
on another installation. Records require schema and viewer-reader validation;
missing validation prerequisites leave drafts rather than published records.

After records are written, select **Refresh records** in the viewer. Viewer counts
cover saved attribution records, not all APIDs processed by an evaluation batch.
An APID without a record is not proof that it has no false positives.

## Update or remove the installation

To update, close active sessions, return to the checkout, and rebuild:

```bash
cd /path/to/pi-medical
git pull --ff-only
./install.sh
```

Repeat the same `--bin-dir` option if you used a custom directory. Restart `miipi`
from your claims workspace afterward. Use the checkout installer to update this
distribution; the upstream Pi install instructions refer to a separate distribution.

To remove the command, verify the installed link and remove it:

```bash
ls -l "$HOME/.local/bin/miipi"
rm "$HOME/.local/bin/miipi"
```

For a custom location, use its path instead. Removing the symlink does not remove
the checkout, provider credentials, sessions, or workspace files.

## Troubleshooting

| Symptom | Action |
| --- | --- |
| `miipi: command not found` | Add the selected bin directory to PATH. Check `command -v miipi`, or invoke the checkout's launcher by absolute path. |
| `install.sh` is missing | Check that your checkout includes the installer changes. Use a branch or commit containing them; `develop` needs those changes merged first. |
| Node version rejected | Install Node.js 22.19+ and verify `node --version` in the same terminal used to install and run the agent. |
| Installer refuses to replace a command | Inspect the existing path. Select a different bin directory instead of overwriting another installation. |
| `Miimansa-Pi is not built` | Run `./install.sh` from the checkout. Installation must finish successfully before launching. |
| npm or catalog download fails | Check registry/network access and rerun the installer. A failed build does not register a new command. |
| No models available or missing API key | Configure `/login` or your custom provider, then select it with `/model`. Installing the CLI does not configure inference access. |
| Inkling connection refused | Check which machine the endpoint refers to, whether the server is running, and whether the port/address is reachable. Port 8100 is the example deployment, not an installer-created service. |
| Claims setup appears to be missing | Launch from the directory used for `/claims-setup`. Each workspace stores its own data configuration. |
| Viewer shows no findings | Configure the attribution root and check for valid `.viewer.json` records. Evaluation results are not automatically converted into attribution records. |
| Attribution cannot validate or publish | Supply the reviewed schema bundle and an attribution output root; inspect the reported validation blocker. |

See the [claims package guide](../packages/coding-agent/examples/extensions/miimansa-claims/README.md)
for supported artifact layouts, evidence limits, and investigation workflows.
