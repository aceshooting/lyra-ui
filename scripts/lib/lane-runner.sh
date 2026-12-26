# shellcheck shell=bash
# Shared lane-log cleanup and process-group teardown for multi-lane test sweep scripts.
# Sourced by scripts/test.sh and scripts/test_all_browsers.sh.

LANE_GROUPS=()
LOG_DIR=''

# Keep temporary lane logs when the sweep fails so callers can inspect the full output.
cleanup_logs() {
  local exit_status=$?
  trap - EXIT
  if [[ "$exit_status" != '0' ]]; then
    echo "lane logs preserved for inspection: $LOG_DIR" >&2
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

init_lane_runner() {
  LOG_DIR="$(mktemp -d)"
  LANE_GROUPS=()
  trap 'interrupted 143' TERM
  trap 'interrupted 130' INT
  trap 'interrupted 129' HUP
  trap cleanup_logs EXIT
  echo "lane logs: $LOG_DIR"
}
