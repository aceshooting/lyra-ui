---
'@aceshooting/lyra-live': patch
---

`lyra-live check-server` reports a server that answers `/config` with 401 or 403 as `needs credentials` (status `auth`, `authRequired: true` in `--json`, exit code 3) instead of a protocol failure; rerun it with `--header` to check the rest.
