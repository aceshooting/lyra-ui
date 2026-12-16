#!/usr/bin/env bash
# Runs the complete browser-driven test surface on every browser engine currently
# used in CI/platform coverage: Chromium, Firefox, Chrome, Edge, Safari (mapped
# to webkit here). Uses the same full-engine shard runner and keeps all
# browser lanes parallel unless requested otherwise.
#
# Usage:
#   ./scripts/test_all_browsers.sh                     # all browsers in parallel
#   ./scripts/test_all_browsers.sh --serial             # run lanes one by one
#   ./scripts/test_all_browsers.sh --browser chrome      # run only Chrome
#   ./scripts/test_all_browsers.sh --browsers chromium,firefox,edge,safari
#   ./scripts/test_all_browsers.sh --browser firefox --shards 1,2
#   TEST_ALL_BROWSERS_SKIP_INSTALL=1 ./scripts/test_all_browsers.sh
#   TEST_ALL_BROWSERS_SKIP_BUILD=1 ./scripts/test_all_browsers.sh   # reuse an existing lyra-ui dist/
set -euo pipefail
cd "$(dirname "$0")/.."

export CI=true

DEFAULT_BROWSERS=(chromium firefox chrome edge safari)
SERIAL=0
declare -a REQUESTED_BROWSERS=()
declare -A BROWSER_SEEN=()
declare -a REQUESTED_SHARDS=()
declare -A SHARD_SEEN=()
SHARD_TOTAL=4

step() { printf '\n\033[1m== %s\033[0m\n' "$*"; }

usage() {
  cat <<'USAGE'
Usage:
  ./scripts/test_all_browsers.sh [options]

Options:
  --serial                  Run browser lanes one at a time
  --browser <name>          Add a browser to the run (can be repeated)
  --browsers <name,name>    Comma-separated browser list to run
  --shards <index,index>    Run selected shards from the fixed 1-4 partition
  -h, --help               Show this help text

Supported browsers:
  chromium, firefox, chrome, edge, safari, webkit
USAGE
  exit 0
}

add_shards() {
  local shard
  local -a shards
  IFS=',' read -r -a shards <<< "$1"
  for shard in "${shards[@]}"; do
    shard="$(printf '%s' "$shard" | xargs)"
    case "$shard" in
      1|2|3|4)
        if [[ -z "${SHARD_SEEN[$shard]:-}" ]]; then
          SHARD_SEEN[$shard]=1
          REQUESTED_SHARDS+=("$shard")
        fi
        ;;
      *)
        echo "Unsupported shard '$shard'. Use a comma-separated subset of 1,2,3,4."
        exit 1
        ;;
    esac
  done
}

normalize_browser() {
  local browser="$1"
  browser="${browser,,}"
  browser="$(printf '%s' "$browser" | xargs)"
  case "$browser" in
    webkit) echo safari ;;
    *) echo "$browser" ;;
  esac
}

add_browser() {
  local browser
  local normalized
  IFS=',' read -r -a browser <<< "$1"
  for browser in "${browser[@]}"; do
    normalized="$(normalize_browser "$browser")"
    case "$normalized" in
      chromium|firefox|chrome|edge|safari)
        if [[ -z "${BROWSER_SEEN[$normalized]:-}" ]]; then
          BROWSER_SEEN[$normalized]=1
          REQUESTED_BROWSERS+=("$normalized")
        fi
        ;;
      *)
        echo "Unsupported browser '$browser'. Use chromium, firefox, chrome, edge, safari, or webkit."
        exit 1
        ;;
    esac
  done
}

while [[ "$#" -gt 0 ]]; do
  case "$1" in
    --serial|-s)
      SERIAL=1
      shift
      ;;
    --browser)
      if [[ $# -lt 2 ]]; then
        echo "--browser requires a browser name argument."
        exit 2
      fi
      add_browser "$2"
      shift 2
      ;;
    --browser=*)
      add_browser "${1#*=}"
      shift
      ;;
    --browsers)
      if [[ $# -lt 2 ]]; then
        echo "--browsers requires a comma-separated browser list argument."
        exit 2
      fi
      add_browser "$2"
      shift 2
      ;;
    --browsers=*)
      add_browser "${1#*=}"
      shift
      ;;
    --shards)
      if [[ $# -lt 2 ]]; then
        echo "--shards requires a comma-separated shard list argument."
        exit 2
      fi
      add_shards "$2"
      shift 2
      ;;
    --shards=*)
      add_shards "${1#*=}"
      shift
      ;;
    -h|--help)
      usage
      ;;
    *)
      echo "unknown argument: $1" >&2
      exit 2
      ;;
  esac
done

if (( ${#REQUESTED_BROWSERS[@]} == 0 )); then
  REQUESTED_BROWSERS=("${DEFAULT_BROWSERS[@]}")
fi
if (( ${#REQUESTED_SHARDS[@]} == 0 )); then
  REQUESTED_SHARDS=(1 2 3 4)
fi

require_primary_toolchain() {
  local actual_node_major
  actual_node_major="$(node -p 'process.versions.node.split(".")[0]')"
  if [[ "$actual_node_major" != "22" ]]; then
    echo "scripts/test_all_browsers.sh requires Node 22 (active: $(node --version)); activate Node 22 first" >&2
    exit 1
  fi

  local expected_pnpm actual_pnpm
  expected_pnpm="$(node -p 'require("./package.json").packageManager.replace(/^pnpm@/, "")')"
  actual_pnpm="$(pnpm --version)"
  if [[ "$actual_pnpm" != "$expected_pnpm" ]]; then
    echo "scripts/test_all_browsers.sh requires pnpm $expected_pnpm (active: $actual_pnpm)" >&2
    exit 1
  fi
}

map_install_browser() {
  case "$1" in
    edge) echo msedge ;;
    safari) echo webkit ;;
    *) echo "$1" ;;
  esac
}

# WTR's automatic port probe is not atomic with its later server bind (see scripts/test.sh's own
# copy of this note): concurrent lanes can both select the same apparently-free port, then one
# fails with EADDRINUSE. Running the default five browsers in parallel with no port assigned here
# has every lane race for the same auto-discovered port -- reproduced locally as three of five
# lanes crashing immediately on `EADDRINUSE: address already in use :::8000`. Keep each supported
# browser on its own deterministic, distinct port below the platform's ephemeral range, matching
# scripts/test.sh's WTR_LANE_PORTS pattern.
declare -Ar WTR_LANE_PORTS=(
  [chromium]=18090
  [firefox]=18091
  [chrome]=18092
  [edge]=18093
  [safari]=18094
)

# Test All Browsers partitions each browser's complete non-coverage suite into four shards. The
# workflow assigns each shard to a separate browser-specific runner, while an ordinary local
# invocation still runs all four. This is distinct from full-engine.yml's ten Firefox
# and six WebKit shards, each on its own runner. The smaller split matters because a handful of tests (see
# src/performance.test.ts's own large-graph/large-flow benchmarks) have been observed to time out
# only when accumulated load from hundreds of preceding files in one giant run pushes them past
# their deadline, never when run in a ~120-file shard or standalone.
run_browser_lane() {
  local browser="$1"
  local shard
  for shard in "${REQUESTED_SHARDS[@]}"; do
    WTR_BROWSER="$browser" WTR_PORT="${WTR_LANE_PORTS[$browser]}" \
      WTR_SHARD_INDEX="$shard" WTR_SHARD_TOTAL="$SHARD_TOTAL" WTR_STRICT_CONSOLE=1 \
      pnpm --filter @aceshooting/lyra-ui test:full-engine-shard
  done
}

require_primary_toolchain

if [[ "${TEST_ALL_BROWSERS_SKIP_INSTALL:-0}" != "1" ]]; then
  step "pnpm install --frozen-lockfile"
  pnpm install --frozen-lockfile
  declare -a install_browsers=()
  declare -A install_seen=()
  for browser in "${REQUESTED_BROWSERS[@]}"; do
    install_browser="$(map_install_browser "$browser")"
    if [[ -z "${install_seen[$install_browser]:-}" ]]; then
      install_seen[$install_browser]=1
      install_browsers+=("$install_browser")
    fi
  done
  step "playwright install ${install_browsers[*]}"
  pnpm --filter @aceshooting/lyra-ui exec playwright install --with-deps "${install_browsers[@]}"
fi

if [[ "${TEST_ALL_BROWSERS_SKIP_BUILD:-0}" == "1" ]]; then
  # The browser suite reads only lyra-ui's dist/; never test without one.
  if [[ ! -f packages/lyra-ui/dist/lyra.js ]]; then
    echo "TEST_ALL_BROWSERS_SKIP_BUILD=1 requires an existing packages/lyra-ui/dist (lyra.js missing)" >&2
    exit 1
  fi
  step "reusing the existing lyra-ui dist/"
else
  step "pnpm build"
  pnpm build
fi

LOG_DIR="$(mktemp -d)"

# A failing sweep keeps the lane logs its summary points to.
cleanup_logs() {
  local exit_status=$?
  trap - EXIT
  if [[ "$exit_status" != "0" ]]; then
    echo "lane logs kept for inspection: $LOG_DIR" >&2
    exit "$exit_status"
  fi
  if ! rm -rf -- "$LOG_DIR"; then
    echo "failed to remove temporary lane logs: $LOG_DIR" >&2
    exit_status=1
  fi
  exit "$exit_status"
}

# Each lane runs in its own process group (`set -m` around its start), so an interrupted sweep can
# stop every lane with all of its descendants instead of leaving browsers and servers behind.
LANE_GROUPS=()
stop_lanes() {
  local group attempt alive
  for group in "${LANE_GROUPS[@]}"; do kill -TERM -- "-$group" 2>/dev/null || true; done
  for (( attempt = 0; attempt < 30; attempt += 1 )); do
    alive=0
    for group in "${LANE_GROUPS[@]}"; do if kill -0 -- "-$group" 2>/dev/null; then alive=1; fi; done
    if (( !alive )); then return; fi
    sleep 0.1
  done
  for group in "${LANE_GROUPS[@]}"; do kill -KILL -- "-$group" 2>/dev/null || true; done
}

interrupted() { # exit-status
  trap '' TERM INT HUP
  stop_lanes
  exit "$1"
}

trap 'interrupted 143' TERM
trap 'interrupted 130' INT
trap 'interrupted 129' HUP
trap cleanup_logs EXIT
echo "lane logs: $LOG_DIR"

declare -A LANE_PIDS=()
declare -A LANE_STATUS=()

if [[ "$SERIAL" == "1" ]]; then
  for browser in "${REQUESTED_BROWSERS[@]}"; do
    step "lane: $browser (serial)"
    # Start the lane outside an if-condition, which would disable errexit inside its shard loop;
    # only the `wait` is guarded. Waiting for a background lane also lets a signal interrupt the
    # sweep at once.
    set -m
    ( set -o pipefail; ( set -euo pipefail; run_browser_lane "$browser" ) 2>&1 | tee "$LOG_DIR/$browser.log" ) </dev/null &
    LANE_GROUPS=("$!")
    set +m
    LANE_STATUS[$browser]=0
    wait "$!" || LANE_STATUS[$browser]=$?
    LANE_GROUPS=()
  done
else
  for browser in "${REQUESTED_BROWSERS[@]}"; do
    step "starting lane: $browser"
    set -m
    ( set -euo pipefail; run_browser_lane "$browser" ) >"$LOG_DIR/$browser.log" 2>&1 </dev/null &
    LANE_PIDS[$browser]=$!
    LANE_GROUPS+=("$!")
    set +m
  done

  for browser in "${REQUESTED_BROWSERS[@]}"; do
    if wait "${LANE_PIDS[$browser]}"; then
      LANE_STATUS[$browser]=0
    else
      LANE_STATUS[$browser]=1
    fi
  done
fi

overall=0
printf '\n\033[1m== summary ==\033[0m\n'
for browser in "${REQUESTED_BROWSERS[@]}"; do
  if [[ "${LANE_STATUS[$browser]}" == "0" ]]; then
    printf '  \033[32mPASS\033[0m  %s\n' "$browser"
  else
    printf '  \033[31mFAIL\033[0m  %s   (log: %s/%s.log)\n' "$browser" "$LOG_DIR" "$browser"
    overall=1
  fi
done

if [[ "$overall" != "0" ]]; then
  for browser in "${REQUESTED_BROWSERS[@]}"; do
    if [[ "${LANE_STATUS[$browser]}" != "0" ]]; then
      printf '\n\033[1;31m-- failure details from %s log (%s/%s.log) --\033[0m\n' "$browser" "$LOG_DIR" "$browser"
      if grep -q '❌' "$LOG_DIR/$browser.log"; then
        grep -B 15 -A 40 '❌' "$LOG_DIR/$browser.log"
      else
        tail -n 200 "$LOG_DIR/$browser.log"
      fi
    fi
  done
  exit 1
fi

printf '\n\033[32mBrowser sweep complete: %s.\033[0m\n' "${REQUESTED_BROWSERS[*]}"
