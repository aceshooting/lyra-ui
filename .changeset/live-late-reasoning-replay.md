---
'@aceshooting/lyra-live': patch
---

OpenAI Responses: encrypted reasoning that arrives only with the end of a response, between two messages without a phase, is sent back on the next turn instead of being left out. The Rust server does the same.
