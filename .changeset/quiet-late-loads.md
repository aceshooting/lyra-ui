---
'@aceshooting/lyra-ui': patch
---

Work that nobody waits for any more no longer reports anything. A viewer whose `src`, `code` or `format` changes while the former document loads does not fire `lr-load` or `lr-render-error` for that former document. Code for an optional part that fails to load after the part was turned off, such as map drawing, Markdown fences or a tool approval, shows no error and is requested again on the next use. A sequence strip or flow canvas whose code failed to load while it was out of the page loads it again when it returns. The autoloader skips elements that left its root before their turn.
