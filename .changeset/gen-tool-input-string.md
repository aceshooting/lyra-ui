---
'@aceshooting/lyra-gen': minor
---

Fix fr_aivG6rw5BmPypRqMcO71tg: `parseToolInput()` (`provider-tools.js`) is an opt-in, bounded parser
for a tool-call argument that a model sent as a JSON string, optionally with up to four stray
trailing brackets. It never evaluates anything, requires an object, and reports
`tool-input.stringified` / `tool-input.trimmed` warnings or `tool-input.too-large` /
`tool-input.invalid` errors; validation stays strict. Hosts can drop their own detect-and-parse
step before `validateView()`.
