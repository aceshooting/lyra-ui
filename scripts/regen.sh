#!/usr/bin/env bash
# Regenerates the repository's derived artifacts in dependency order: source metadata and
# localization slices, public manifests and inventory metadata, registration/autoloader/event/
# framework/token surfaces, build-derived quality and size statistics, editor/LLM data, packaged
# skills, and Storybook. Visual baselines remain an explicit reviewed opt-in. Run this before
# committing any public-surface change so every downstream artifact is derived from the same source.
#
# This script only WRITES files; it does not fail on drift the way scripts/ci.sh's freshness checks
# do. Run scripts/ci.sh afterward (or just `git status --short` + review the diff) to confirm
# everything landed clean before committing.
#
# Usage:
#   ./scripts/regen.sh                 # regenerate all non-visual derived artifacts
#   ./scripts/regen.sh --with-history  # reconcile immutable release history during regeneration
#   ./scripts/regen.sh --visual        # promote an already-reviewed candidate set (guarded)
#   ./scripts/regen.sh --visual --filter <story-slug>   # scope promotion to one reviewed story
#
# Visual baselines are NOT promoted by default. `--visual` copies the exact hash-bound candidates
# from a preceding normal harness run and refuses to act until manifest.json contains a real,
# complete human-review record. See packages/lyra-ui/visual-baselines/README.md; never fabricate the
# reviewer/date fields or use this switch for agent-only inspection.
set -euo pipefail
cd "$(dirname "$0")/.."

node scripts/check-node-version.mjs

read_expected_pnpm_version() {
  # shellcheck disable=SC2016 # JavaScript source: its template literal must reach node unexpanded
  node -e '
    const value = require("./package.json").packageManager;
    const match = /^pnpm@((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$/.exec(String(value ?? ""));
    if (!match) throw new Error(`package.json#packageManager must pin one exact pnpm patch; found ${JSON.stringify(value)}`);
    process.stdout.write(match[1]);
  '
}

verify_regen_pnpm() {
  local expected_pnpm_version
  local actual_pnpm_version
  expected_pnpm_version="$(read_expected_pnpm_version)"
  actual_pnpm_version="$(pnpm --version)"
  if [[ "$actual_pnpm_version" != "$expected_pnpm_version" ]]; then
    echo "regeneration requires exact pnpm $expected_pnpm_version; active pnpm is $actual_pnpm_version" >&2
    exit 1
  fi
}

verify_regen_pnpm

RUN_VISUAL=0
WITH_HISTORY=0
VISUAL_FILTER=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --visual) RUN_VISUAL=1; shift ;;
    --with-history) WITH_HISTORY=1; shift ;;
    --filter)
      [[ $# -ge 2 ]] || { echo "--filter needs a value" >&2; exit 2; }
      VISUAL_FILTER=(--filter "$2")
      shift 2
      ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

step() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
warn() { printf '\033[33m%s\033[0m\n' "$*"; }

step "current-major changelog and release history archive"
pnpm --filter @aceshooting/lyra-ui archive-changelog

step "package metadata (src/internal/package-metadata.ts)"
pnpm --filter @aceshooting/lyra-ui package-metadata

step "default-string component slices"
pnpm --filter @aceshooting/lyra-ui default-string-slices

step "per-family translation slices"
pnpm --filter @aceshooting/lyra-ui translation-slices

step "locale metadata and optional loader map"
pnpm --filter @aceshooting/lyra-ui locale-manifest

step "initial manifest (custom-elements.json)"
pnpm manifest

step "component inventory from digest-pinned public upstream manifests"
pnpm --filter @aceshooting/lyra-ui component-inventory

# Tag-shaped registration entries are source modules included by the manifest analyzer.
step "tag-shaped registration entries for the manifest module graph"
pnpm --filter @aceshooting/lyra-ui tag-aliases

# Metadata predicts the annotated manifest hash from this complete module set.
step "manifest including registration entries"
pnpm manifest

step "companion package manifests (lyra-docs, lyra-gen)"
pnpm --filter @aceshooting/lyra-ui manifest:companions

step "component release metadata and source annotations"
if [[ "$WITH_HISTORY" == "1" ]]; then
  pnpm --filter @aceshooting/lyra-ui component-metadata:history
else
  # Column 0 keeps default sequence discovery aligned across tooling tests.
pnpm --filter @aceshooting/lyra-ui component-metadata
fi

step "registration entries, root allowlist, tag aliases, and sideEffects"
pnpm registrations

step "final manifest after component metadata annotations and registration aliases"
pnpm manifest

step "final component inventory after the annotated manifest"
pnpm --filter @aceshooting/lyra-ui component-inventory

step "visual manifest from authored family sources"
pnpm --filter @aceshooting/lyra-ui visual-manifest

step "autoloader manifest"
pnpm --filter @aceshooting/lyra-ui autoloader-manifest

step "registration graph (registrations.json)"
pnpm --filter @aceshooting/lyra-ui registration-graph

step "scoped custom-element definitions"
pnpm --filter @aceshooting/lyra-ui scoped-definitions

step "typed global event surface"
pnpm --filter @aceshooting/lyra-ui events

step "tag-keyed testing event registry (src/testing/lyra-tag-event-map.ts)"
pnpm --filter @aceshooting/lyra-ui testing-event-registry

step "framework type surfaces"
pnpm --filter @aceshooting/lyra-ui framework-types

step "semantic, chart, and terminal palette artifacts, and style axes"
pnpm --filter @aceshooting/lyra-ui exec node scripts/generate-palette.mjs
pnpm --filter @aceshooting/lyra-ui exec node scripts/generate-chart-palette.mjs
pnpm --filter @aceshooting/lyra-ui exec node scripts/generate-terminal-palette.mjs
pnpm --filter @aceshooting/lyra-ui style-axes
pnpm --filter @aceshooting/lyra-ui option-presets

step "design-token artifacts"
pnpm --filter @aceshooting/lyra-ui design-tokens

step "theme-scope markers in tests and stories (RFC 0002)"
pnpm --filter @aceshooting/lyra-ui theme-scopes

step "adoptable reservation stylesheet (src/styles/reservations.styles.ts)"
pnpm --filter @aceshooting/lyra-ui generate-reservation-styles

step "editor data (vscode-html-data.json / vscode-css-data.json / web-types.json / custom-elements.slim.json)"
pnpm --filter @aceshooting/lyra-ui generate-editor-data

step "Claude/Codex plugin manifest versions"
pnpm plugin:sync

step "pnpm build"
pnpm build

step "measured bundle-size statistics (reviewed budgets are never generated)"
pnpm --filter @aceshooting/lyra-ui exec node scripts/check-bundle-size.mjs --write-stats

step "component qualification and integration evidence"
pnpm --filter @aceshooting/lyra-ui component-quality

# The LLM index reads standalone gzip measurements from component-integration.json.
step "plugin skill packages (generated API references + skills/*.skill)"
./package.sh

step "Storybook + sitemap (storybook-static/, .storybook/sitemap.xml)"
pnpm docs:build

if [[ "$RUN_VISUAL" == "1" ]]; then
  step "promote reviewed visual candidates (packages/lyra-ui/visual-baselines/**)"
  warn "Promotion requires a complete human-review record and copies only the exact hash-bound candidates from the preceding reviewed run."
  pnpm --filter @aceshooting/lyra-ui exec node scripts/visual-regression.mjs --update-snapshots "${VISUAL_FILTER[@]}"
else
  step "visual regression baselines (skipped -- pass --visual to update)"
fi

step "freshness reports for hand-maintained content (not auto-fixable -- read the output)"
if ! pnpm readme:check; then
  warn "README.md's \"## Status\" version/tag-count line or its Web-Awesome-comparison paragraph is stale -- edit README.md by hand, see the message above."
fi
if ! pnpm docs:check; then
  warn "docs/index.md and/or .storybook/Introduction.mdx has a hand-counted custom-element total that no longer matches the manifest -- bump both by hand, see the message above."
fi
if ! pnpm skill:check; then
  warn "The Claude/Codex plugin manifests, marketplace entries, or repo-local skill links are invalid -- repair the reported structural mismatch."
fi

step "summary: what changed"
CHANGED_PATHS=(
  packages/lyra-ui/src/internal/package-metadata.ts
  packages/lyra-ui/src/internal/default-strings.generated.ts
  packages/lyra-ui/src/components/
  packages/lyra-ui/src/internal/autoloader-tags.ts
  packages/lyra-ui/src/internal/autoloader-manifest.ts
  packages/lyra-ui/registrations.json
  packages/lyra-ui/src/internal/tokens/palette.styles.ts
  packages/lyra-ui/src/internal/tokens/specialist-tokens.styles.ts
  packages/lyra-ui/src/events.ts
  packages/lyra-ui/src/testing/lyra-tag-event-map.ts
  packages/lyra-ui/src/custom-elements-jsx.ts
  packages/lyra-ui/src/vue.ts
  packages/lyra-ui/src/svelte.ts
  packages/lyra-ui/src/theme.css
  packages/lyra-ui/src/all.ts
  packages/lyra-ui/src/ssr/all.ts
  packages/lyra-ui/src/components/lr-*.ts
  packages/lyra-ui/src/internal/root-registration-allowlist.ts
  packages/lyra-ui/src/translations/
  packages/lyra-ui/src/styles/design-tokens.css
  packages/lyra-ui/src/styles/tokens-root.css
  packages/lyra-ui/src/internal/document-tokens.generated.ts
  packages/lyra-ui/scripts/theme-scope-vocabulary.generated.mjs
  packages/lyra-ui/src/styles/reservations.styles.ts
  packages/lyra-ui/design-tokens.json
  packages/lyra-ui/tokens/
  .storybook/token-preview.generated.js
  packages/lyra-ui/scripts/fixtures/token-docs.generated.json
  packages/lyra-ui/scripts/fixtures/token-editor.generated.json
  packages/lyra-ui/scripts/fixtures/component-inventory.json
  packages/lyra-ui/scripts/fixtures/component-metadata.json
  packages/lyra-ui/scripts/fixtures/component-metadata/
  packages/lyra-ui/scripts/fixtures/component-qualification.json
  packages/lyra-ui/scripts/fixtures/component-integration.json
  docs/component-quality.md
  docs/component-integration.md
  packages/lyra-ui/package.json
  packages/lyra-ui/custom-elements.json
  packages/lyra-ui/vscode-html-data.json
  packages/lyra-ui/vscode-css-data.json
  packages/lyra-ui/web-types.json
  packages/lyra-ui/custom-elements.slim.json
  packages/lyra-ui/llms.txt
  packages/lyra-ui/llms-full.txt
  packages/lyra-ui/llms/
  .claude-plugin/marketplace.json
  .agents/plugins/marketplace.json
  .agents/skills/
  plugins/lyra-ui/.claude-plugin/plugin.json
  plugins/lyra-ui/.codex-plugin/plugin.json
  plugins/lyra-ui/skills/lyra-ui/CHANGELOG.md
  plugins/lyra-ui/skills/lyra-ui/references/
  packages/lyra-ui/skills/
  skills/lyra-ui.skill
  skills/compose-lyra-interfaces.skill
  packages/lyra-ui/scripts/bundle-stats.json
  storybook-static/
  .storybook/sitemap.xml
  packages/lyra-ui/visual-baselines/
)
git status --short -- "${CHANGED_PATHS[@]}"
# shellcheck disable=SC2016 # the backticks are literal Markdown-style quoting in the message
printf '\n\033[32mRegeneration complete.\033[0m Review the diff above, then run ./scripts/ci.sh (or at least `pnpm lint`) before committing.\n'
