---
'@aceshooting/lyra-gen': minor
---

`formatRepairMessage()` opens a `tool-input.*`-only repair with a tool-input preamble ("The tool input could not be read as the expected JSON object. Send the object itself, not a JSON string.") instead of the node-replacement one, since no node is involved.
