---
"@aceshooting/lyra-live": minor
---

The OpenAI preset now uses the Responses API on `api.openai.com` in TypeScript and Rust.
Current reasoning models can call dashboard tools and continue from existing conversations.
Custom hosts keep Chat Completions by default. Choose either protocol with `openai.api` or
`LYRA_LIVE_OPENAI_API` on the Rust server.

The testing entry adds `openAiResponsesTextStream` and `openAiResponsesToolStream` for the
new default. The existing `openAiTextStream` and `openAiToolStream` still produce Chat Completions fixtures.
