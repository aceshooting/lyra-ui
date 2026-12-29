---
'@aceshooting/lyra-live': minor
---

A live chat can receive the model's reasoning while it works. The new option `reasoning` of `createLiveChatHandler()`, `browserTransport()` and `runAgentTurn()` is `'off'` by default. `'titles'` streams short titles while a Claude model thinks, and `'summary'` streams the summary of a Claude or native Gemini model; other providers ignore the setting. The text arrives as a new `reasoning` event of the `lyra-live/1` protocol, which older pages skip. The Rust server has the same setting as `LYRA_LIVE_REASONING`, for Claude models.
