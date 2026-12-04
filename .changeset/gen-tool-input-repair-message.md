---
'@aceshooting/lyra-gen': minor
---

`formatRepairMessage()` opens a `tool-input.*`-only repair with the neutral preamble "The tool input could not be read as the expected JSON object." instead of the node-replacement one, since no node is involved. `parseToolInput()` diagnostics now carry a `hint` naming the action: send the object itself, send a smaller object within the stated limit, or send a JSON object for the member.
