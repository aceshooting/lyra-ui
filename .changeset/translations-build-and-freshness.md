---
'@aceshooting/lyra-translations': patch
---

The workspace `pnpm build` now re-assembles the locale catalogs after lyra-ui (the package gains a `build` script), and its lint adds a freshness check that fails, naming the locale modules and missing message keys, when the assembled catalogs differ from what lyra-ui's current build produces. Regional variants that inherit from a parent stay current by matching their own fresh assembly.
