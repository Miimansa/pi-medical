#!/usr/bin/env bash
# Installs the checkout's pinned dependencies, builds it, and registers miipi.
set -euo pipefail

repo_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
bin_dir="$HOME/.local/bin"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --bin-dir)
      if [[ $# -lt 2 || -z "$2" ]]; then
        echo "--bin-dir requires a directory." >&2
        exit 1
      fi
      bin_dir="$2"
      shift 2
      ;;
    --help|-h)
      echo "Usage: ./install.sh [--bin-dir <directory>]"
      echo "Default command location: \$HOME/.local/bin/miipi"
      exit 0
      ;;
    *)
      echo "Unknown option: $1. Use --help." >&2
      exit 1
      ;;
  esac
done

command -v node >/dev/null || { echo "Install Node.js 22.19 or newer first." >&2; exit 1; }
command -v npm >/dev/null || { echo "Install npm first." >&2; exit 1; }
node -e 'const [major, minor] = process.versions.node.split(".").map(Number); if (major < 22 || (major === 22 && minor < 19)) { console.error("Install Node.js 22.19 or newer first."); process.exit(1); }'

mkdir -p -- "$bin_dir"
bin_dir="$(cd -- "$bin_dir" && pwd -P)"
destination="$bin_dir/miipi"
if [[ -e "$destination" || -L "$destination" ]]; then
  if [[ ! -L "$destination" || "$(readlink "$destination")" != "$repo_root/miipi" ]]; then
    echo "Refusing to replace $destination. Select another directory with --bin-dir." >&2
    exit 1
  fi
fi

cd -- "$repo_root"
npm ci --ignore-scripts
npm run build
"$repo_root/miipi" --version

if [[ ! -L "$destination" ]]; then
  ln -s -- "$repo_root/miipi" "$destination"
fi
echo "Installed: $destination"
case ":$PATH:" in
  *":$bin_dir:"*) ;;
  *)
    echo "Add this directory to PATH in your shell profile, then open a new terminal:"
    printf 'export PATH=%q:"$PATH"\n' "$bin_dir"
    ;;
esac
echo "Run miipi. On first use, configure /login, /model, and /claims-setup."
