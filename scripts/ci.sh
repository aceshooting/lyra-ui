#!/usr/bin/env bash
# Run the blocking CI gates locally, following the commands in
# .github/workflows/ci.yml. The workflow file remains the authoritative gate
# list -- when it changes, change this script to match.
#
# Usage:
#   ./scripts/ci.sh                 # aggregate the six primary Node 22/Chromium CI jobs
#   CI_SH_SKIP_INSTALL=1 ./scripts/ci.sh   # skip primary install + Chromium download
#                                          # (platform modes still install their own engines)
#   ./scripts/ci.sh --platform      # ALSO run the platform-contracts subset locally
#                                   # (firefox + chromium + chrome + edge + safari; browsers downloaded on demand)
#   ./scripts/ci.sh --platform-matrix # primary jobs plus CI's Node 22 browser matrix
#                                   # requires Node 22 and the pinned pnpm locally
#   ./scripts/ci.sh --all           # alias for --platform-matrix
#   ./scripts/ci.sh --keep-going    # (-k) don't abort at the first STALE GENERATED ARTIFACT;
#                                   # collect every freshness failure and report them together at
#                                   # the end, still exiting non-zero. Useful before a release,
#                                   # where several artifacts are typically stale at once and the
#                                   # default fail-fast costs a full rebuild per staleness.
#                                   # Real test/lint/build failures still abort immediately.
#
# The platform matrix can use non-default executable names/paths when needed:
#   CI_SH_NODE22_BIN=/path/to/node22 CI_SH_PNPM22_BIN=/path/to/pnpm \
#   ./scripts/ci.sh --platform-matrix
set -euo pipefail
cd "$(dirname "$0")/.."
CI_SH_ROOT="$PWD"

# GitHub Actions sets this for every job. Several tools change their behavior
# when running in CI, so make the local run use the same setting.
export CI=true

RUN_PLATFORM=0
RUN_PLATFORM_MATRIX=0
KEEP_GOING=0
for arg in "$@"; do
  case "$arg" in
    --platform) RUN_PLATFORM=1 ;;
    --platform-matrix|--all) RUN_PLATFORM_MATRIX=1 ;;
    --keep-going|-k) KEEP_GOING=1 ;;
    *) echo "unknown argument: $arg" >&2; exit 2 ;;
  esac
done

if [[ "$RUN_PLATFORM" == "1" && "$RUN_PLATFORM_MATRIX" == "1" ]]; then
  echo "use either --platform or --platform-matrix, not both" >&2
  exit 2
fi

step() { printf '\n\033[1m== %s\033[0m\n' "$*"; }

require_primary_toolchain() {
  node scripts/check-node-version.mjs

  local expected_pnpm
  local actual_pnpm
  expected_pnpm="$(node -p 'require("./package.json").packageManager.replace(/^pnpm@/, "")')"
  actual_pnpm="$(pnpm --version)"
  if [[ "$actual_pnpm" != "$expected_pnpm" ]]; then
    echo "primary CI jobs require pnpm $expected_pnpm (active: $actual_pnpm); install/activate the packageManager-pinned version" >&2
    exit 1
  fi
}

# Regenerated-artifact freshness checks. Every one of these follows the same shape -- run a
# generator, then `git diff --exit-code` its outputs -- and every one has the same fix: the
# generator has ALREADY rewritten the files by the time the diff fails, so they just need
# committing. A bare `git diff --exit-code` says none of that; it prints a raw diff and exits 1,
# which reads like a content regression rather than "commit this".
#
# These checks are also mutually independent and near-instant, but `set -e` makes the first one
# to fail abort the whole run -- including the multi-minute docs/Storybook/visual stages after
# it. A release that left three separate artifacts stale therefore needed three full rebuilds to
# discover that, one staleness at a time. With --keep-going they are all reported in one pass and
# the script still exits non-zero at the end.
FRESHNESS_FAILURES=()
freshness_diff() {
  local label="$1"; shift
  if git diff --exit-code -- "$@"; then return 0; fi
  printf '\n\033[1;31m!! %s is stale\033[0m\n' "$label"
  printf '   The generator above already rewrote these files -- commit them:\n'
  printf '     git add %s\n\n' "$*"
  FRESHNESS_FAILURES+=("$label")
  [[ "$KEEP_GOING" == "1" ]] || exit 1
}

# Deliberately an `if`, not `(( ... )) && return 0`: under `set -e` that form exits the whole
# script when the arithmetic is false, which is exactly the case where we still need to print.
report_freshness_failures() {
  if (( ${#FRESHNESS_FAILURES[@]} > 0 )); then
    printf '\n\033[1;31m== %s stale artifact(s), all recorded under --keep-going:\033[0m\n' \
      "${#FRESHNESS_FAILURES[@]}"
    printf '   - %s\n' "${FRESHNESS_FAILURES[@]}"
    printf '\n   Regenerate + commit them, then re-run.\n'
    exit 1
  fi
}

resolve_command() {
  local requested="$1"
  local resolved=""
  if [[ "$requested" == */* ]]; then
    resolved="$requested"
  else
    # `command -v` may resolve aliases, functions, builtins, or a relative PATH
    # entry. Platform toolchains must always be external executable files.
    resolved="$(type -P -- "$requested" 2>/dev/null || true)"
  fi
  [[ -n "$resolved" ]] || return 0

  [[ "$resolved" == /* ]] || resolved="$PWD/$resolved"
  local resolved_directory
  if ! resolved_directory="$(cd -P -- "$(dirname -- "$resolved")" 2>/dev/null && pwd)"; then
    return 0
  fi
  resolved="$resolved_directory/$(basename -- "$resolved")"
  if [[ -f "$resolved" && -x "$resolved" ]]; then
    printf '%s\n' "$resolved"
  fi
  return 0
}

node_patch_for_binary() {
  local node_bin="$1"
  "$node_bin" -p 'process.versions.node' 2>/dev/null || true
}

resolve_node_for_version() {
  local version="$1"
  local override=""
  case "$version" in
    22) override="${CI_SH_NODE22_BIN:-}" ;;
  esac

  if [[ -n "$override" ]]; then
    resolve_command "$override"
    return
  fi

  # Node 22 is the primary, exact-patch authority. Prefer the already-active
  # exact runtime, ignore wrong versioned shims, and then select only the NVM
  # installation named by .nvmrc. A newer 22.x installation is not equivalent
  # to the reviewed patch and will be rejected by validate_platform_toolchain.
  if [[ "$version" == "22" ]]; then
    local expected_node_patch
    expected_node_patch="$(<"$CI_SH_ROOT/.nvmrc")"
    expected_node_patch="${expected_node_patch%$'\r'}"
    if [[ ! "$expected_node_patch" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]; then
      echo "$CI_SH_ROOT/.nvmrc does not contain one canonical exact Node patch" >&2
      return 1
    fi

    local requested
    local candidate
    for requested in node node22 node-22; do
      candidate="$(resolve_command "$requested")"
      if [[ -n "$candidate" && "$(node_patch_for_binary "$candidate")" == "$expected_node_patch" ]]; then
        printf '%s\n' "$candidate"
        return
      fi
    done

    if [[ -n "${NVM_DIR:-}" ]]; then
      candidate="$NVM_DIR/versions/node/v$expected_node_patch/bin/node"
      if [[ -x "$candidate" && "$(node_patch_for_binary "$candidate")" == "$expected_node_patch" ]]; then
        printf '%s\n' "$candidate"
        return
      fi
    fi
    return
  fi


}

CI_SH_ACTIVE_TOOLCHAIN_PID=""

run_with_toolchain() {
  local worker_status=0
  _run_with_toolchain_worker "$@" &
  CI_SH_ACTIVE_TOOLCHAIN_PID="$!"
  if wait "$CI_SH_ACTIVE_TOOLCHAIN_PID"; then
    worker_status=0
  else
    worker_status=$?
  fi
  CI_SH_ACTIVE_TOOLCHAIN_PID=""
  return "$worker_status"
}

forward_active_toolchain_signal() {
  local signal_name="$1"
  local signal_status="$2"
  local worker_pid="${CI_SH_ACTIVE_TOOLCHAIN_PID:-}"
  # A selected command may handle the forwarded signal and send another one
  # upward while the worker is still terminating it. Keep every supported
  # termination signal inert until the worker's bounded teardown completes.
  trap '' HUP INT TERM
  if [[ -n "$worker_pid" ]]; then
    kill -s "$signal_name" "$worker_pid" 2>/dev/null || true
    wait "$worker_pid" 2>/dev/null || true
    CI_SH_ACTIVE_TOOLCHAIN_PID=""
  fi
  exit "$signal_status"
}

trap 'forward_active_toolchain_signal HUP 129' HUP
trap 'forward_active_toolchain_signal INT 130' INT
trap 'forward_active_toolchain_signal TERM 143' TERM

_run_with_toolchain_worker() {
  local node_bin="$1"
  local pnpm_bin="$2"
  shift 2
  local selected_node_proxy_dir=""
  local selected_node_proxy_parent="${TMPDIR:-/tmp}"
  local selected_command_pid=""

  # shellcheck disable=SC2329 # runs through the EXIT trap below
  cleanup_selected_toolchain() {
    local original_status="$1"
    local cleanup_status=0
    # The top-level shell may forward a signal after the selected command has
    # exited but while this worker is removing its private proxies. Defer those
    # signals for the bounded cleanup so they cannot strand executable debris;
    # the top-level handler still exits with the original signal status.
    trap '' HUP INT TERM
    trap - EXIT
    if [[ -n "$selected_node_proxy_dir" ]]; then
      rm -f -- "$selected_node_proxy_dir/script-shell" || cleanup_status=$?
      rm -f -- "$selected_node_proxy_dir/pnpm" || cleanup_status=$?
      rm -f -- "$selected_node_proxy_dir/node" || cleanup_status=$?
      rmdir -- "$selected_node_proxy_dir" || cleanup_status=$?
    fi
    if [[ "$cleanup_status" -ne 0 ]]; then
      echo "could not clean selected-Node proxy directory $selected_node_proxy_dir" >&2
      [[ "$original_status" -ne 0 ]] || original_status="$cleanup_status"
    fi
    exit "$original_status"
  }
  trap 'cleanup_selected_toolchain "$?"' EXIT

  # shellcheck disable=SC2329 # runs through the HUP, INT and TERM traps below
  terminate_selected_command() {
    local signal_name="$1"
    local signal_status="$2"
    local escalation_pid=""
    trap '' HUP INT TERM
    if [[ -n "$selected_command_pid" ]]; then
      kill -s "$signal_name" -- "-$selected_command_pid" 2>/dev/null || \
        kill -s "$signal_name" "$selected_command_pid" 2>/dev/null || true

      # Give the selected process one second to handle the original signal,
      # then fail closed with SIGKILL. The timer has its own process group under
      # job control, so killing the selected group cannot kill the escalation.
      (
        trap '' HUP INT TERM
        sleep 1
        kill -KILL -- "-$selected_command_pid" 2>/dev/null || \
          kill -KILL "$selected_command_pid" 2>/dev/null || true
      ) &
      escalation_pid="$!"
      wait "$selected_command_pid" 2>/dev/null || true
      kill -KILL -- "-$escalation_pid" 2>/dev/null || \
        kill -KILL "$escalation_pid" 2>/dev/null || true
      wait "$escalation_pid" 2>/dev/null || true
      selected_command_pid=""
    fi
    exit "$signal_status"
  }
  trap 'terminate_selected_command HUP 129' HUP
  trap 'terminate_selected_command INT 130' INT
  trap 'terminate_selected_command TERM 143' TERM

  local selected_node_bin
  if ! selected_node_bin="$("$node_bin" -p 'process.execPath')"; then
    echo "could not resolve the selected Node executable through $node_bin" >&2
    return 1
  fi
  if [[ "$selected_node_bin" != /* || ! -f "$selected_node_bin" || ! -x "$selected_node_bin" ]]; then
    echo "$node_bin resolved an invalid Node process.execPath: $selected_node_bin" >&2
    return 1
  fi
  local selected_script_shell="${CI_SH_SCRIPT_SHELL:-/bin/sh}"
  if [[ "$selected_script_shell" != /* || ! -f "$selected_script_shell" || ! -x "$selected_script_shell" ]]; then
    echo "selected lifecycle script shell is not an absolute executable: $selected_script_shell" >&2
    return 1
  fi

  # A CI_SH_NODE*_BIN override may be a versioned shim in a directory with no
  # executable literally named `node`. pnpm's env shebang and nested lifecycle
  # pnpm calls still resolve `node` through PATH, so give them a private proxy
  # to the executable that the selected shim actually launched.
  [[ "$selected_node_proxy_parent" == /* ]] || selected_node_proxy_parent="$PWD/$selected_node_proxy_parent"
  if ! selected_node_proxy_parent="$(cd -P -- "$selected_node_proxy_parent" 2>/dev/null && pwd)"; then
    echo "could not resolve the selected-Node proxy parent directory" >&2
    return 1
  fi
  if ! selected_node_proxy_dir="$(mktemp -d "$selected_node_proxy_parent/lyra-ci-selected-node.XXXXXXXX")"; then
    echo "could not create the selected-Node proxy directory" >&2
    return 1
  fi
  if ! ln -s "$selected_node_bin" "$selected_node_proxy_dir/node"; then
    echo "could not create the selected-Node proxy for $selected_node_bin" >&2
    return 1
  fi

  # pnpm may prepend lifecycle-specific node_modules/.bin paths and may run a
  # nested command from a different cwd. The wrapper is itself found through
  # the selected directory and re-prepends that absolute directory before the
  # selected pnpm shebang is evaluated again.
  # shellcheck disable=SC2016 # the single-quoted lines are the generated script's text: expanded when it runs
  if ! printf '%s\n' \
      '#!/bin/sh' \
      'set -eu' \
      ': "${CI_SH_SELECTED_PNPM_BIN:?selected pnpm executable is required}"' \
      ': "${CI_SH_SELECTED_TOOLCHAIN_DIR:?selected toolchain directory is required}"' \
      'PATH="$CI_SH_SELECTED_TOOLCHAIN_DIR:$PATH"' \
      'export PATH' \
      'exec env npm_config_manage_package_manager_versions=false npm_config_scripts_prepend_node_path=false npm_config_script_shell="$CI_SH_SELECTED_TOOLCHAIN_DIR/script-shell" PNPM_CONFIG_SCRIPT_SHELL="$CI_SH_SELECTED_TOOLCHAIN_DIR/script-shell" "$CI_SH_SELECTED_PNPM_BIN" --config.script-shell="$CI_SH_SELECTED_TOOLCHAIN_DIR/script-shell" "$@"' \
      > "$selected_node_proxy_dir/pnpm"; then
    echo "could not create the nested pnpm proxy" >&2
    return 1
  fi
  chmod 700 "$selected_node_proxy_dir/pnpm"
  # shellcheck disable=SC2016 # the single-quoted lines are the generated script's text: expanded when it runs
  if ! printf '%s\n' \
      '#!/bin/sh' \
      'set -eu' \
      ': "${CI_SH_SELECTED_SCRIPT_SHELL:?selected lifecycle shell is required}"' \
      ': "${CI_SH_SELECTED_TOOLCHAIN_DIR:?selected toolchain directory is required}"' \
      'PATH="$CI_SH_SELECTED_TOOLCHAIN_DIR:$PATH"' \
      'export PATH' \
      'exec "$CI_SH_SELECTED_SCRIPT_SHELL" "$@"' \
      > "$selected_node_proxy_dir/script-shell"; then
    echo "could not create the selected lifecycle shell proxy" >&2
    return 1
  fi
  chmod 700 "$selected_node_proxy_dir/script-shell"

  # Lifecycle scripts can invoke `pnpm` again. The proxy reapplies the selected
  # package manager on every nested invocation; pnpm serializes a false boolean
  # config value as an empty environment variable, which otherwise re-enables
  # packageManager switching in the child process. pnpm also resolves the
  # temporary directory again after `--dir` changes its cwd, so a relative
  # TMPDIR that was valid here dangles there; hand it the resolved absolute
  # parent that already hosts the proxy directory.
  # pnpm 12 reads PNPM_CONFIG_SCRIPT_SHELL; retain npm_config_script_shell for the pinned pnpm.
  set -m
  PATH="$selected_node_proxy_dir:$PATH" \
    TMPDIR="$selected_node_proxy_parent" \
    CI_SH_SELECTED_PNPM_BIN="$pnpm_bin" \
    CI_SH_SELECTED_SCRIPT_SHELL="$selected_script_shell" \
    CI_SH_SELECTED_TOOLCHAIN_DIR="$selected_node_proxy_dir" \
    CI=true npm_config_manage_package_manager_versions=false \
    npm_config_script_shell="$selected_node_proxy_dir/script-shell" \
    PNPM_CONFIG_SCRIPT_SHELL="$selected_node_proxy_dir/script-shell" \
    npm_config_scripts_prepend_node_path=false \
    "$selected_node_proxy_dir/pnpm" "$@" &
  selected_command_pid="$!"
  local selected_command_status=0
  if wait "$selected_command_pid"; then
    selected_command_status=0
  else
    selected_command_status=$?
  fi
  selected_command_pid=""
  set +m
  return "$selected_command_status"
}

validate_platform_toolchain() {
  local node_version="$1"
  local node_bin="$2"
  local pnpm_bin="$3"
  local manifest="package.json"

  if [[ "$node_version" != "22" ]]; then
    echo "Unsupported platform Node major: $node_version" >&2
    return 1
  fi
  "$node_bin" scripts/check-node-version.mjs || return

  local expected_pnpm
  local actual_pnpm
  expected_pnpm="$("$node_bin" -p "require('./$manifest').packageManager.replace(/^pnpm@/, '')")"
  actual_pnpm="$(run_with_toolchain "$node_bin" "$pnpm_bin" --version)"
  if [[ "$actual_pnpm" != "$expected_pnpm" ]]; then
    echo "$pnpm_bin is pnpm $actual_pnpm under Node $node_version, expected pnpm $expected_pnpm" >&2
    return 1
  fi
}

run_platform_matrix_leg() {
  local node_version="$1"
  local node_bin="$2"
  local pnpm_bin="$3"
  local browser="$4"
  local shard_index="$5"
  local shard_total="$6"
  local install_browser="$7"
  step "platform contracts: Node $node_version / $browser / shard $shard_index/$shard_total"
  run_with_toolchain "$node_bin" "$pnpm_bin" install --frozen-lockfile || return
  run_with_toolchain "$node_bin" "$pnpm_bin" \
    --filter @aceshooting/lyra-ui exec playwright install --with-deps "$install_browser" || return
  WTR_BROWSER="$browser" WTR_TEST_SUITE=platform WTR_SHARD_INDEX="$shard_index" WTR_SHARD_TOTAL="$shard_total" \
    WTR_STRICT_CONSOLE=1 \
    run_with_toolchain "$node_bin" "$pnpm_bin" --filter @aceshooting/lyra-ui test:platform-shard || return
}

require_primary_toolchain

if [[ "${CI_SH_SKIP_INSTALL:-0}" != "1" ]]; then
  step "pnpm install --frozen-lockfile"
  pnpm install --frozen-lockfile
  step "playwright install chromium firefox webkit"
  pnpm --filter @aceshooting/lyra-ui exec playwright install --with-deps chromium firefox webkit
fi

# Workspace lint checks generated provenance and published package exports.
# Build first so these checks also work on a clean checkout; later tests reuse it.
step "pnpm build"
pnpm build
pnpm --filter @aceshooting/lyra-translations assemble

step "pnpm lint"
pnpm lint

step "workflow syntax and policy"
pnpm check:workflows

step "workflow security audit"
pnpm check:workflow-security

step "spelling"
pnpm check:spelling

step "pre-push tooling tests"
pnpm test:push-checks

step "Markdown links"
pnpm check:links

step "shell scripts"
pnpm check:shell

step "authored file sizes"
pnpm check:file-sizes

step "workspace dependency consistency"
pnpm check:workspace-deps

step "lockfile deduplication and peer dependencies"
pnpm check:lockfile

step "release SBOM generator"
pnpm check:sbom

step "release qualification manifest and workflow contract"
pnpm check:release-qualification

step "release tooling checks"
pnpm check:release-tooling

step "dependency security patches and audit"
pnpm check:dependency-security

step "CI scope and local CI tooling tests"
node --test scripts/ci-change-scope.test.mjs scripts/ci-local.test.mjs

step "shared coverage tooling"
pnpm test:coverage-tooling

step "benchmark harness tests"
pnpm test:benchmarks

# This mirrors static-checks' networked upstream contract: direct public npm fetches are pinned by
# package identity, exact version, tarball SHA-512 and manifest SHA-256, with no lifecycle process.
step "pinned upstream public manifests"
pnpm --filter @aceshooting/lyra-ui check:pinned-upstream-manifests

step "optional look and theme builder contracts"
pnpm --filter @aceshooting/lyra-ui test:optional-looks
pnpm test:theme-builder

step "built component-quality evidence"
pnpm --filter @aceshooting/lyra-ui check:component-quality:built

step "SSR import/render matrix"
pnpm --filter @aceshooting/lyra-ui test:ssr

step "SSR hydration crawl"
pnpm --filter @aceshooting/lyra-ui test:hydration

step "hydrated SSR fixtures (chromium, firefox, webkit)"
WTR_STRICT_CONSOLE=1 pnpm --filter @aceshooting/lyra-ui test:hydration-fixtures

step "bundle-size budgets"
pnpm --filter @aceshooting/lyra-ui check:bundle-size

step "deterministic scale budgets"
WTR_STRICT_CONSOLE=1 pnpm --filter @aceshooting/lyra-ui test:scale
pnpm --filter @aceshooting/lyra-ui check:scale-budgets

# lyra-ui's own Chromium suite runs once, below, via test:coverage (identical
# file set with coverage instrumentation on) -- this step only covers the
# other workspace package(s), e.g. lyra-flags.
step "workspace tests (non-lyra-ui)"
pnpm --filter '!@aceshooting/lyra-ui' -r test

step "flags and CDN companion package checks"
pnpm --filter @aceshooting/lyra-flags lint
pnpm --filter @aceshooting/lyra-cdn lint

step "map and 3D companion type and package checks"
pnpm --filter @aceshooting/lyra-map lint
pnpm --filter @aceshooting/lyra-3d lint

step "document companion type and package checks"
pnpm --filter @aceshooting/lyra-docs lint
pnpm --filter @aceshooting/lyra-gen lint
pnpm --filter @aceshooting/lyra-gen check:catalog
pnpm --filter @aceshooting/lyra-gen check:examples
pnpm --filter @aceshooting/lyra-gen check:bundles
pnpm --filter @aceshooting/lyra-gen check:api
pnpm test:gen-profile

step "live chat companion type checks"
pnpm --filter @aceshooting/lyra-live lint
pnpm --filter @aceshooting/lyra-live check:bundles

step "generated views and saved dashboards across browser engines"
# The complete lyra-gen and lyra-live coverage commands below run these suites in Chromium.
for gen_browser in firefox webkit; do
  WTR_BROWSER="$gen_browser" WTR_STRICT_CONSOLE=1 pnpm --filter @aceshooting/lyra-gen test:browser
  WTR_BROWSER="$gen_browser" pnpm --filter @aceshooting/lyra-gen test:saved-dashboard
  WTR_BROWSER="$gen_browser" WTR_STRICT_CONSOLE=1 pnpm --filter @aceshooting/lyra-live test:browser
done

step "recorded generated-view visual baselines"
gen_visual_dir="$(mktemp -d "${TMPDIR:-/tmp}/lyra-gen-visual.XXXXXXXX")"
if pnpm --filter @aceshooting/lyra-gen test:visual --output="$gen_visual_dir/report.json"; then
  rm -rf -- "$gen_visual_dir"
else
  printf 'Recorded replay visual failure evidence retained at %s\n' "$gen_visual_dir" >&2
  exit 1
fi

step "editor-data and translation companion package checks"
pnpm --filter @aceshooting/lyra-ide lint
pnpm --filter @aceshooting/lyra-translations lint

step "check:dead-code"
pnpm run check:dead-code

step "check:secrets"
pnpm run check:secrets

step "registration artifact freshness"
pnpm registrations
freshness_diff "registration artifacts (pnpm registrations)" \
  packages/lyra-ui/src/all.ts \
  packages/lyra-ui/src/ssr/all.ts \
  packages/lyra-ui/src/components/lr-*.ts \
  packages/lyra-ui/src/internal/root-registration-allowlist.ts \
  packages/lyra-ui/package.json

step "lyra-ui test:coverage"
pnpm --filter @aceshooting/lyra-ui test:coverage
# The per-metric floors in packages/lyra-ui/scripts/coverage-floors.json are the blocking gate the
# CI build-and-coverage job runs right after test:coverage; without it this aggregate silently
# accepts a coverage regression that CI rejects.
step "lyra-ui check:coverage-floors"
pnpm --filter @aceshooting/lyra-ui check:coverage-floors

# Mirror the hosted companion reports, including Chromium in the Map, 3D, CDN, DOCX, generated-view and live chat commands.
# Codecov uploads remain hosted-only; report preparation is a blocking local path contract too.
step "lyra-ui Codecov source paths"
node scripts/prepare-codecov-lcov.mjs lyra-ui
for coverage_package in lyra-3d lyra-map lyra-docs lyra-gen lyra-live lyra-flags lyra-ide lyra-translations lyra-cdn; do
  step "$coverage_package complete coverage"
  WTR_STRICT_CONSOLE=1 LYRA_MAP_COVERAGE_BROWSER=1 LYRA_3D_COVERAGE_BROWSER=1 pnpm --filter "@aceshooting/$coverage_package" test:coverage
  node scripts/prepare-codecov-lcov.mjs "$coverage_package"
done

step "manifest freshness"
pnpm manifest
freshness_diff "custom-elements.json (pnpm manifest)" packages/lyra-ui/custom-elements.json

step "framework type freshness"
pnpm --filter @aceshooting/lyra-ui run framework-types
freshness_diff "framework types (pnpm framework-types)" \
  packages/lyra-ui/src/framework-types.ts \
  packages/lyra-ui/src/custom-elements-jsx.ts \
  packages/lyra-ui/src/vue.ts \
  packages/lyra-ui/src/svelte.ts

step "registration graph and scoped definition freshness"
pnpm --filter @aceshooting/lyra-ui run registration-graph
pnpm --filter @aceshooting/lyra-ui run scoped-definitions
freshness_diff "registration graph and scoped definitions" \
  packages/lyra-ui/registrations.json \
  packages/lyra-ui/src/internal/scoped-definitions.generated.ts

step "locale metadata freshness"
pnpm --filter @aceshooting/lyra-ui run locale-manifest
freshness_diff "locale metadata (pnpm locale-manifest)" \
  packages/lyra-ui/locales.json \
  packages/lyra-ui/src/internal/locale-loaders.generated.ts

step "editor data freshness"
pnpm --filter @aceshooting/lyra-ui run generate-editor-data
freshness_diff "editor data (pnpm generate-editor-data)" packages/lyra-ui/vscode-html-data.json packages/lyra-ui/vscode-css-data.json packages/lyra-ui/web-types.json packages/lyra-ui/custom-elements.slim.json

step "readme:check"
pnpm readme:check

step "plugin reference sync"
./package.sh
freshness_diff "plugin skill package (./package.sh)" \
  plugins/lyra-ui/skills/lyra-ui/CHANGELOG.md \
  plugins/lyra-ui/skills/lyra-ui/references/ \
  packages/lyra-ui/skills/
# The archives are compared by content: deflate output depends on the zlib build.
node scripts/check-skill-bundles.mjs skills/lyra-ui.skill skills/compose-lyra-interfaces.skill

step "skill:check"
pnpm skill:check

step "docs:build"
pnpm docs:build

step "docs:check"
freshness_diff "Storybook sitemap (pnpm docs:build)" .storybook/sitemap.xml
pnpm docs:check

step "storybook:check"
pnpm storybook:check

step "theme builder browser contracts"
for builder_browser in chromium firefox webkit; do
  pnpm check:theme-builder --browser "$builder_browser"
done

step "docs:check-show-code"
pnpm docs:check-show-code

step "storybook:check-theme"
pnpm storybook:check-theme

# This is a blocking CI job. Keep the local aggregate gate equally strict so a
# screenshot mismatch cannot pass here and fail only after the push.
step "visual regression"
pnpm --filter @aceshooting/lyra-ui test:visual

step "map legend compositor"
for legend_browser in chromium webkit; do
  MAP_LEGEND_BROWSER="$legend_browser" pnpm --filter @aceshooting/lyra-ui test:map-legend-compositor
done

step "lyra-ui check:package-size"
pnpm --filter @aceshooting/lyra-ui check:package-size

step "companion package archive budgets"
node scripts/check-companion-package-sizes.mjs

step "check:packed-consumer"
pnpm check:packed-consumer

step "peer compatibility profiles"
node scripts/check-peer-compatibility.mjs

step "workspace public API semver gates"
pnpm --filter @aceshooting/lyra-ui check:public-api
pnpm --filter @aceshooting/lyra-flags check:public-api

if [[ "$RUN_PLATFORM" == "1" ]]; then
  for browser in firefox chromium chrome edge safari; do
    install_browser="$browser"
    case "$browser" in
      edge) install_browser=msedge ;;
      safari) install_browser=webkit ;;
    esac
    step "platform contracts: $browser"
    pnpm --filter @aceshooting/lyra-ui exec playwright install --with-deps "$install_browser"
    WTR_BROWSER="$browser" WTR_TEST_SUITE=platform WTR_STRICT_CONSOLE=1 pnpm --filter @aceshooting/lyra-ui test:platform
  done
fi

if [[ "$RUN_PLATFORM_MATRIX" == "1" ]]; then
  platform_failures=0
  # shellcheck disable=SC2043 # one Node major is supported today; keeping a loop makes adding another a one-word change
  for node_version in 22; do
    node_bin="$(resolve_node_for_version "$node_version")"
    if [[ -z "$node_bin" ]]; then
      echo "could not find Node $node_version; install it or set CI_SH_NODE${node_version}_BIN" >&2
      exit 1
    fi

    pnpm_request="${CI_SH_PNPM22_BIN:-pnpm}"
    pnpm_bin="$(resolve_command "$pnpm_request")"
    if [[ -z "$pnpm_bin" ]]; then
      echo "could not find $pnpm_request for Node $node_version; install it or set CI_SH_PNPM${node_version}_BIN" >&2
      exit 1
    fi
    if ! validate_platform_toolchain "$node_version" "$node_bin" "$pnpm_bin"; then
      exit 1
    fi

    if ! run_platform_matrix_leg "$node_version" "$node_bin" "$pnpm_bin" chromium 1 1 chromium; then
      platform_failures=$((platform_failures + 1))
      printf '\033[31mFAILED: Node %s / %s / shard 1/1\033[0m\n' "$node_version" "chromium" >&2
    fi
    if ! run_platform_matrix_leg "$node_version" "$node_bin" "$pnpm_bin" chrome 1 1 chrome; then
      platform_failures=$((platform_failures + 1))
      printf '\033[31mFAILED: Node %s / %s / shard 1/1\033[0m\n' "$node_version" "chrome" >&2
    fi
    if ! run_platform_matrix_leg "$node_version" "$node_bin" "$pnpm_bin" edge 1 1 msedge; then
      platform_failures=$((platform_failures + 1))
      printf '\033[31mFAILED: Node %s / %s / shard 1/1\033[0m\n' "$node_version" "edge" >&2
    fi
    for shard in 1 2; do
      if ! run_platform_matrix_leg "$node_version" "$node_bin" "$pnpm_bin" firefox "$shard" 2 firefox; then
        platform_failures=$((platform_failures + 1))
        printf '\033[31mFAILED: Node %s / %s / shard %s/2\033[0m\n' "$node_version" "firefox" "$shard" >&2
      fi
    done
    if ! run_platform_matrix_leg "$node_version" "$node_bin" "$pnpm_bin" safari 1 1 webkit; then
      platform_failures=$((platform_failures + 1))
      printf '\033[31mFAILED: Node %s / %s / shard 1/1\033[0m\n' "$node_version" "safari" >&2
    fi
  done
  if ((platform_failures > 0)); then
    echo "$platform_failures platform-contract leg(s) failed" >&2
    exit 1
  fi
fi

# Only reachable under --keep-going: without it, freshness_diff already exited at the first
# stale artifact. Exits non-zero if any were recorded, so --keep-going changes how much you
# learn per run, never whether a stale artifact fails the gate.
report_freshness_failures

printf '\n\033[32mCI gate complete.\033[0m\n'
