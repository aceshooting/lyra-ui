---
'@aceshooting/lyra-live': minor
---

A live chat can receive the model's reasoning while it works. The new option `reasoning` of `createLiveChatHandler()`, `browserTransport()` and `runAgentTurn()` is `'off'` by default. `'titles'` streams short titles while a Claude model thinks, `'summary'` streams the summary of a Claude or native Gemini model, and OpenAI Responses models stream their reasoning summary for either setting; other providers ignore the setting. The text arrives as a new `reasoning` event of the `lyra-live/1` protocol, which older pages skip. The Rust server has the same setting as `LYRA_LIVE_REASONING`, for Claude and OpenAI Responses models. In your own Rust code, a `ModelRequest` literal now needs the field `reasoning`, for example `reasoning: Reasoning::Off`, and a `match` over `StreamEvent` needs an arm for `ReasoningDelta`.
