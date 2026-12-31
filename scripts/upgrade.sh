#!/usr/bin/env bash
# Upgrade dependency ranges in the root package and every pnpm workspace package, install the
# resulting dependency graph, upgrade the Rust packages of every tracked Cargo.toml (cargo is required),
# then build every workspace package. Peer dependencies are upgraded
# separately because npm-check-updates does not include them by default. The curated
# libphonenumber-js, MapLibre, PapaParse, postal-mime, Shiki and Vite peer ranges keep their compatibility bounds;
# their dev dependencies are upgraded separately from peer floors. The MapLibre renderer source
# and DOCX maintainer inputs stay pinned to their reviewed source locks and transformations; update
# those together before changing their versions. Native MapLibre development consumers still update.
# Set VERIFY=0 to refresh dependency manifests, lockfile, package-manager documentation, and
# current peer versions without running artifact generators, workspace builds, or quality checks.
# The default runs the complete existing regeneration and build workflow.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# The repository pins ONE exact Node patch in .nvmrc, and every generator this script runs below is
# only reviewed against it. Previously a shell with any other runtime active stopped here with
# "Exact Node check failed: ... active Node is <x>" and left the caller to run `nvm use` by hand --
# pure friction, because the pinned patch is almost always already installed and this script knows
# exactly which one it needs. Select that interpreter into PATH first; scripts/check-node-version.mjs
# immediately after remains the single fail-closed authority on whatever is finally active, so a
# host with no matching install still fails with the canonical message rather than a second one.
read_exact_node_patch() {
  local version
  version="$(<"$ROOT_DIR/.nvmrc")"
  version="${version%$'\r'}"
  if [[ ! "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]; then
    echo "$ROOT_DIR/.nvmrc does not contain one canonical exact Node patch" >&2
    return 1
  fi
  printf '%s\n' "$version"
}

node_patch_for_binary() {
  "$1" -p 'process.versions.node' 2>/dev/null || true
}

# Print the absolute path of an installed Node interpreter whose patch is exactly "$1", or nothing.
# Candidate layouts cover the version managers that read .nvmrc; each candidate is confirmed by
# asking the binary itself, so a same-named directory holding a different patch is never selected.
find_exact_node_bin() {
  local want="$1"
  local candidate
  local -a candidates=()

  # An explicit override first, for a host whose layout none of the defaults describe.
  [[ -n "${UPGRADE_SH_NODE_BIN:-}" ]] && candidates+=("$UPGRADE_SH_NODE_BIN")
  local data_home="${XDG_DATA_HOME:-${HOME:-}/.local/share}"
  candidates+=("${NVM_DIR:-${HOME:-}/.nvm}/versions/node/v$want/bin/node")
  candidates+=("${FNM_DIR:-$data_home/fnm}/node-versions/v$want/installation/bin/node")
  candidates+=("${VOLTA_HOME:-${HOME:-}/.volta}/tools/image/node/$want/bin/node")
  candidates+=("${ASDF_DATA_DIR:-${HOME:-}/.asdf}/installs/nodejs/$want/bin/node")
  candidates+=("${MISE_DATA_DIR:-$data_home/mise}/installs/node/$want/bin/node")

  for candidate in "${candidates[@]}"; do
    [[ -n "$candidate" && -f "$candidate" && -x "$candidate" ]] || continue
    [[ "$(node_patch_for_binary "$candidate")" == "$want" ]] || continue
    printf '%s\n' "$candidate"
    return 0
  done
  return 0
}

activate_exact_node() {
  local want active selected selected_dir
  want="$(read_exact_node_patch)"
  active="$(node -p 'process.versions.node' 2>/dev/null || true)"
  [[ "$active" == "$want" ]] && return 0

  selected="$(find_exact_node_bin "$want")"
  if [[ -z "$selected" ]]; then
    echo "No installed Node $want found to activate (active: ${active:-none})." >&2
    echo "Install it (for example: nvm install $want) or set UPGRADE_SH_NODE_BIN=/path/to/node." >&2
    return 0
  fi

  if ! selected_dir="$(cd -P -- "$(dirname -- "$selected")" 2>/dev/null && pwd)"; then
    echo "Could not resolve the directory of $selected" >&2
    return 0
  fi
  # Prepending is enough for every child process here: pnpm, npx and pinned Node CLIs start
  # through a `#!/usr/bin/env node` shebang or inherit process.execPath, so they all follow PATH.
  PATH="$selected_dir:$PATH"
  export PATH
  hash -r
  echo "==> Activated exact Node $want from $selected_dir (was ${active:-none})"
}

activate_exact_node

node scripts/check-node-version.mjs

if ! command -v pnpm >/dev/null 2>&1; then
  echo "Error: pnpm is required to upgrade workspace dependencies." >&2
  exit 1
fi

# Before anything changes: the Rust packages below need cargo.
node scripts/upgrade-rust-packages.mjs --check-tools

# Keep the reviewed consumer peer floors independent from the development ranges that this script
# updates. The private snapshot is removed on every exit path and is checked after the peer pass.
peer_manifest_before="$(mktemp "${TMPDIR:-/tmp}/lyra-ui-peer-manifest.XXXXXX")"
trap 'rm -f "$peer_manifest_before"' EXIT
cp packages/lyra-ui/package.json "$peer_manifest_before"

# prosemirror-{commands,keymap,model,state,transform,view} stay on the versions the pinned DOCX
# engine graph locks (engine-source.lock.json / pnpm-workspace.yaml overrides); bump them together.
# The verified SheetJS development archive and its optional peer floor are maintained together,
# outside registry-driven upgrades; the dependency-security gate verifies their exact identity.
echo "==> Upgrading dependencies in the workspace root and all workspace packages"
node scripts/lib/pinned-tool.mjs npm-check-updates \
  --packageManager pnpm \
  --workspaces \
  --root \
  --dep prod,dev,optional,packageManager \
  --reject @types/node,@docx-editor.dev/core,maplibre-gl,prosemirror-commands,prosemirror-keymap,prosemirror-model,prosemirror-state,prosemirror-transform,prosemirror-view,xlsx \
  --target latest \
  --install never \
  --upgrade

# Update native MapLibre development consumers without changing the exact renderer source input.
for manifest in package.json packages/lyra-ui/package.json; do
  node scripts/lib/pinned-tool.mjs npm-check-updates \
    --packageManager pnpm \
    --packageFile "$manifest" \
    --dep dev \
    --filter maplibre-gl \
    --target latest \
    --install never \
    --upgrade
done

# Preserve each package's selected Node type major: runtime and tooling compatibility may require
# different majors across the workspace. Refresh minor and patch releases within those majors.
node scripts/lib/pinned-tool.mjs npm-check-updates \
  --packageManager pnpm \
  --workspaces \
  --root \
  --dep prod,dev,optional \
  --filter @types/node \
  --target minor \
  --install never \
  --upgrade

node scripts/lib/pinned-tool.mjs npm-check-updates \
  --packageManager pnpm \
  --workspaces \
  --root \
  --dep peer \
  --reject @sgratzl/chartjs-chart-boxplot,chart.js,chartjs-plugin-annotation,chartjs-plugin-datalabels,chartjs-plugin-zoom,dompurify,katex,mammoth,marked,pdfjs-dist,libphonenumber-js,maplibre-gl,papaparse,postal-mime,prosemirror-commands,prosemirror-keymap,prosemirror-model,prosemirror-state,prosemirror-transform,prosemirror-view,shiki,vite,xlsx \
  --target latest \
  --install never \
  --upgrade

echo
echo "==> Verifying authority-managed peer floors"
node scripts/check-peer-compatibility.mjs --check-managed-peer-rewrites "$peer_manifest_before"

echo
echo "==> Synchronizing package-manager documentation"
node scripts/sync-package-manager-docs.mjs --write

echo
echo "==> Synchronizing Playwright container images"
node scripts/sync-playwright-images.mjs --write

echo
echo "==> Installing workspace dependencies and refreshing pnpm-lock.yaml"
# npm-check-updates has just changed the workspace manifests, so override pnpm's CI default of a
# frozen lockfile and persist the upgraded dependency graph before building generated artifacts.
# Use the negated flag to include development dependencies; pnpm 12 rejects --prod=false.
pnpm install --no-prod --no-frozen-lockfile

echo
echo "==> Refreshing transitive dependencies within workspace manifest ranges"
# Installation can retain older compatible resolutions; update every workspace and dependency depth
# without changing the compatibility ranges declared in the manifests.
pnpm --recursive --include-workspace-root update --depth Infinity --no-save

echo
echo "==> Deduplicating refreshed workspace dependencies"
# A transitive refresh can retain older compatible copies. Normalize the final graph before
# metadata writers and VERIFY=0 return so check:lockfile sees the same deduplicated resolutions.
pnpm dedupe

echo
echo "==> Upgrading the Rust packages"
node scripts/upgrade-rust-packages.mjs

echo
echo "==> Synchronizing the DOCX engine toolchain pins"
# Vite must come from the installed graph after the transitive refresh and deduplication.
node -e '
const fs = require("node:fs");
const { createRequire } = require("node:module");
const path = require("node:path");
const lockPath = "packages/lyra-docs/scripts/engine-source.lock.json";
const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
const docsRequire = createRequire(path.resolve("packages/lyra-docs/package.json"));
lock.toolchain.pnpm = JSON.parse(fs.readFileSync("package.json", "utf8")).packageManager.replace(/^pnpm@/u, "");
lock.toolchain.vite = docsRequire("vite/package.json").version;
fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2) + "\n");
'

echo
echo "==> Verifying the pinned DOCX engine source and synchronizing shipped notices"
node scripts/sync-docx-engine-peer.mjs

echo
echo "==> Synchronizing peer-compatibility current versions"
node scripts/check-peer-compatibility.mjs --write-current-versions

if [[ "${VERIFY:-1}" == "0" ]]; then
  echo
  echo "Dependencies upgraded; generation, builds, and quality checks skipped because VERIFY=0."
  exit 0
fi

# A dependency bump (Lit, the CEM analyzer, esbuild/vite, shiki, etc.) can shift the manifest,
# framework type declarations, measured bundle/gzip sizes, or the upstream parity pins even when no
# lyra-ui source changed, so regenerate every generated artifact now and an upgrade never leaves a
# stale one for a later, unrelated commit to trip over. regen.sh owns the steps and their order.
echo
echo "==> Regenerating every derived artifact"
./scripts/regen.sh

echo
echo "Dependency upgrade, install, workspace build, and full generated-artifact regeneration complete."
echo "Review the changes (git status / git diff), then run ./scripts/ci.sh."
