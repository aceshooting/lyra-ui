---
'@aceshooting/lyra-gen': minor
---

Fix fr_InLXSaA5iREhIpHt0gCeOQ (security): `parseModelContext()` (`model-context.js`) validates a model
context received from an untrusted client before `toPromptText()`: bounded plain JSON, known members
only, well-formed ids and JSON Pointers, agreement with the server's view (surface, revision, node ids,
types and children), and removal of private and sensitive-field state; failures are `model-context.*`
diagnostics. `toPromptText()` now writes the surface id, node ids, types, child ids and edited paths
as escaped JSON strings unless they are plain (letters, digits and `_ . : / ~ -`, output unchanged for
those), and escapes `<`, `>`, `&` and line separators in every embedded JSON value, so newlines or
markup in an id or path cannot start a new prompt line or tag.
