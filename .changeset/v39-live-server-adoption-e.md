---
"@aceshooting/lyra-live": minor
---

Provider output limits, Mistral tool-message naming, loopback proxy bypass, buffered thinking-block retries, consistent `403 forbidden` handling, and tool step summaries in `@aceshooting/lyra-live` and its Rust server crate:

- **Per-provider `maxTokens` / `max_tokens`:** `LiveServerProvider.maxTokens` (TypeScript) and `ProviderConfig.max_tokens` / `.max_tokens(u32)` (Rust) allow overriding the server's `limits.maxTokens` / `Limits::max_tokens` per provider (clamped 1 to 64,000; invalid or `<= 0` falls back), preserved across all rounds and low-effort retries.
- **Mistral `role: "tool"` naming:** when `strictCallIds` / `strict_call_ids` is enabled and a tool result carries a non-empty name, serialized `role: "tool"` messages include `"name"`. All other providers stay byte-identical.
- **Rust loopback `.no_proxy()`:** connectors targeting a parsed loopback host (`localhost`, `127.0.0.0/8` or `::1`, never substring lookalikes) bypass system HTTP proxies via `.no_proxy()` while `http_client::build()` unconditionally refuses redirects (`Policy::none()`).
- **Buffered thinking `ProviderBlock`s:** completed thinking blocks (`thinking`, `redacted_thinking`, `reasoning-content`) are held in a pending buffer until the first visible event (`TextDelta`, shown `ReasoningDelta`, `ToolCall`, or non-thinking `ProviderBlock`) or clean stream finish, preserving exact relative order while allowing pre-output retries (such as Mistral `max-tokens` cuts and Anthropic pre-text overload errors) when reasoning display is off.
- **Consistent `403 {"error":"forbidden"}` handling:** `serverTransport`, `httpConversationStore`, and direct `/tools` calls share one bounded response error-code reader so `403 {"error":"forbidden"}` reports `forbidden` without opening the sign-in dialog in `<lr-live-chat>`, while `401` and unreadable `403` responses keep reporting `unauthorized`.
- **Tool step summaries in `<lr-live-chat>`:** successful tool steps (`state: "done"`) render their optional `summary` as plain text in both the waiting activity list and the collapsible step list (safe at narrow widths and RTL; unchanged when absent) and forward `summary` on `lr-live-tool` and `toolResultView`.
- **Updated element JSDoc, manifest, and docs:** `live-chat.class.ts`, `custom-elements.json`, `README.md`, and `docs/{api,protocol}.md` document server-side `tool.result`, `tool.summary`, and `403 forbidden` behavior accurately.
