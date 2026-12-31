---
"@aceshooting/lyra-live": minor
---

Mistral Chat Completions and transient overload retries in the provider connectors (TypeScript and Rust):

- **Mistral prompt caching and reasoning:** the `mistral` preset enables `prompt_cache_key` (populated from the conversation id during server turns) and `reasoning_effort`, mapping `low`/`medium` to `none` on Mistral Small 4, Medium 3.5 and their `-latest` aliases that only toggle reasoning on or off. Connectors also accept an optional default reasoning effort (`defaultReasoningEffort` / `.default_reasoning_effort(...)`) and single-boolean toggles (`.reasoning_effort(bool)`, `.prompt_cache_key(bool)`).
- **Mistral thinking capture and replay:** structured `thinking` content chunks stream as `reasoning-delta` only when reasoning display is enabled, accumulate within fixed block and character limits as `provider-block` parts, and replay as ordered `content` arrays to the same provider through a strict allowlist. Empty assistant turns without tool calls replay with `(done)` under Mistral's strict dialect.
- **Bounded transient retries:** both `OpenAiCompatibleConnector` and `AnthropicConnector` accept a bounded `RetryPolicy` / `retryPolicy` (`maxRetries` capped at 4, delays clamped to 30 s, `Retry-After` respected, immediate cancellation on abort or stream drop). Retries occur strictly before any visible text, reasoning, tool call or provider block has been yielded, lower `reasoning_effort` only when the first attempt sent it, and accumulate usage from dropped attempts into subsequent and terminal `usage` events; the `mistral` preset defaults to 2 retries with effort downgrade on pre-output length cuts or final stream-error retries, while direct construction and all other presets default to 0 retries.
