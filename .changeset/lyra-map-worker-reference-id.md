---
"@aceshooting/lyra-map": patch
---

The Vite worker plugin inserts the emitted worker reference verbatim, so a reference id containing `$` sequences no longer corrupts the built worker URL.
