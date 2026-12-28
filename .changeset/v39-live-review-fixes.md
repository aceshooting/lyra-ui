---
'@aceshooting/lyra-live': minor
---

Approvals show what a tool really gets, and several limits and failures are handled.

- **Breaking:** the arguments of an approval (`args` in `requiresApproval`, `approveTool` and the `approval-request` event) are typed `JsonValue` instead of a record, and hold the exact value the tool runs with. A string, a list or `null` was shown as `{}` before. Before: `requiresApproval: args => args['amount'] > 100`. After: `requiresApproval: args => !isRecord(args) || !(Number(args['amount']) <= 100)`, with your own `isRecord` check. The page shows such a value too.
- **Breaking:** the `code` of an `error` event is typed `LiveErrorCode | (string & {})`, because a backend can send its own codes. Before: `LIVE_ERROR_KEYS[event.code]`. After: `Object.hasOwn(LIVE_ERROR_KEYS, event.code) ? LIVE_ERROR_KEYS[event.code as LiveErrorCode] : 'liveErrorFailed'`.
- **Breaking:** `parseSse()` accepts at most 16 MiB per event, also when `maxEventBytes` is larger, and counts comments, blank lines and events without data between two events against the same limit. Send a larger payload as several events.
- **Breaking:** every request of `httpConversationStore()` is aborted after 30 seconds, `read` and `export` included. For long conversations over slow connections use `httpConversationStore(url, { timeoutMs: 120_000 })`.
- `lr-live-chat`: opening a conversation that was deleted meanwhile keeps the one on screen, reports `failed` and reads the list again. `httpConversationStore().read()` resolves with `[]` for a conversation the server does not know.
- `/config` always fits the 1 MiB that the page reads, in the Node and the Rust server: long model lists are shortened further, then the providers, and the defaults stay. A page with very many long model names could not start before.
- `serverTransport()` skips a `done` line without a stop reason, a usage source or valid token counts, so the turn ends with `network` instead of counting as a success.
- `POST /tools` checks the input once. A `validate` that throws is reported to `onToolError` and answered as a failed tool.
- `runAgentTurn()` sends exactly one last event and returns its result when `onEvent` throws or rejects.
- OpenAI-compatible streams that name a tool call first by index and then by id, or the reverse, give one call, in the Rust server too. The turn failed before.
- A request that cannot be built, for example because `extraBody` throws, fails with a `LiveProviderError`.
- MCP tools accept an object that equals a `const` or `enum` value with its fields in another order.
- Exported tool results have a column for every field, also one that only a later record has. A result over 5 million cells is not exported, and the chat says that it failed.
- The count of hidden tool steps no longer grows when they finish.
- A rate-limit slot is released when the caller leaves in the moment it is granted.
- `protocolStreamErrors()` reports a `dashboard` outside every tool call.
- `lyra-live check-server --model` accepts a model that a shortened list leaves out.
- `lyra-live init`: the Vite proxy and `npm run check` follow `LYRA_LIVE_PORT` and `LYRA_LIVE_HOST` in `.env`, exported conversations are written without indentation so that they fit the export limit, and paths of local packages may hold any character.
