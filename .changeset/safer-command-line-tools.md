---
"@aceshooting/lyra-ui": patch
---

The command line tools are safer and more exact:

- `lyra-ui init-agents` replaces only its own block. If `AGENTS.md` has several start or end marker lines, it changes nothing and says so. A sentence that mentions a marker no longer counts as one.
- `lyra-ui-migrate` refuses a `--report` path that is one of the scanned files, and a directory target now includes `.mts` and `.cts` files.
- `lyra-ui-migrate` no longer reports `lr-datum-activate` as new on the charts that already dispatched it before version 38.
- `registrations.json` lists the message keys a component inherits, for example `inputLabel` for `lr-input`.
