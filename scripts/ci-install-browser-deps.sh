#!/usr/bin/env bash
# Install the operating-system packages a browser needs on a hosted Linux runner.
#
# apt has no default retry count and its timeout only fires on a fully idle socket, so a degraded
# mirror can hold `playwright install-deps` until the job limit. This bounds every attempt and retries.
# Exits non-zero when every attempt failed; a caller whose image already ships the libraries decides
# for itself whether that is fatal.
set -euo pipefail

if (( $# != 1 )) || [[ "$1" != chromium && "$1" != chrome && "$1" != msedge ]]; then
  echo 'Usage: ci-install-browser-deps.sh <chromium|chrome|msedge>' >&2
  exit 2
fi
browser="$1"

sudo tee /etc/apt/apt.conf.d/99-lyra-ci >/dev/null <<'CONF'
Acquire::Retries "3";
Acquire::http::Timeout "20";
Acquire::https::Timeout "20";
CONF

for attempt in 1 2 3; do
  if timeout --kill-after=30s 420s pnpm --filter @aceshooting/lyra-ui exec playwright install-deps "$browser"; then
    exit 0
  fi
  printf '::warning::install-deps %s attempt %s failed; clearing orphaned apt state\n' "$browser" "$attempt" >&2
  # `timeout` signals only its direct child, so a killed attempt can leave an apt process that holds
  # the package locks and makes every retry fail at once with "Could not get lock".
  for process in apt-get dpkg; do sudo pkill -9 -x "$process" 2>/dev/null || true; done
  sudo rm -f /var/lib/apt/lists/lock /var/lib/dpkg/lock /var/lib/dpkg/lock-frontend \
    /var/cache/apt/archives/lock 2>/dev/null || true
  sudo dpkg --configure -a 2>/dev/null || true
done
printf '::error::install-deps %s did not succeed in three attempts\n' "$browser" >&2
exit 1
