---
'@aceshooting/lyra-live': minor
---

More reliable turns with every provider.

- Dashboards and tools work with Gemini 3 through its OpenAI-compatible address: the thought signature it attaches to a tool call is kept and sent back.
- Tool-call ids are unique within a conversation, and an id that the next provider would refuse is renamed. `createOpenAiCompatibleConnector()` accepts `strictCallIds` for servers that take only nine letters or digits, as Mistral does; it is on for the provider `mistral` and for `mistral.ai` addresses.
- A reply that reaches the output limit is kept and marked as cut (new string `liveReplyCut`); the turn ends with `stopReason: 'max-tokens'`. A reply cut before it had any text, or inside a tool call, still fails with `too-long`.
- `usage` and `costUsd` of a failed or stopped turn cover every model call it made, marked `estimated` when the last one did not finish. Connectors of your own should emit `usage` as soon as the provider reports the input tokens, and again when it grows: the last event counts.
