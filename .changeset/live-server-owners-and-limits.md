---
'@aceshooting/lyra-live': minor
---

`createLiveChatHandler()` keeps callers apart and fails more predictably; the Rust reference server follows the same rules.

- With an `identify` hook each caller lists, reads, exports, deletes and continues only their own conversations. Stores receive the caller as `scope` (`LiveOwnerScope`), which a store of your own must honor, and tools as `ctx.owner`. Without the hook nothing changes.
- `POST {base}/history` needs `authorize` unless you configure a `rateLimit` or set `historyAppend: 'public'`.
- Only a `LiveToolError` message reaches the model and the page. Any other error a tool throws becomes `tool failed`, and the original goes to the new `onToolError(error, tool)` option, also of `browserTransport()`.
- `limits.maxMessages` defaults to what `maxTurns` turns can write (120 instead of 40), a longer history answers `conversation-full`, and `done.turnsLeft` agrees with it. A `done` too long for one line becomes the error `too-large`, and the new `limits.maxToolOutputBytes` (128 KiB) bounds each tool output.
- On a stateful server a first turn that failed or was stopped can be sent again. Silent streams carry an empty line every 15 seconds, so proxies keep them open. A failed model listing keeps the last good one.
- Client-sent provider blocks are accepted only in assistant messages, and the Anthropic connector replays only the block types the API streams.
- The `init` server starter refuses requests that a proxy or tunnel passes on, orders conversations by when they were stored and records owners; `liveRequestHost(request)` returns a request's `Host`.
