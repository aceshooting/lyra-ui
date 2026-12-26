---
"@aceshooting/lyra-live": minor
---

Tools that need approval, provider addresses and the Rust server are stricter by default.

- **Breaking:** `POST /tools`, and so `runTool()` with a server, answers 403 `forbidden` for a tool that needs approval. Migration: pass `approveTool` to `createLiveChatHandler()`, or drop `requiresApproval` from tools anyone may run.
- **Breaking:** a connector `baseUrl` with credentials, a query or a fragment throws a `TypeError`. Migration: pass the key as `apiKey` and keep only the origin and path in `baseUrl`.
- **Breaking:** provider requests refuse redirects and send no cookies. Migration: set `baseUrl` to the final address.
- **Breaking (Rust server):** `AnthropicConnector::base_url()` returns a `Result`. Migration: add `?` after the call.
- **Breaking (Rust server):** with a password set, `POST /history` needs a signed-in session. Migration: sign in first, or set `LYRA_LIVE_PUBLIC_HISTORY_APPEND=1`.
- **Breaking (Rust server):** `POST /logout` answers 403 without a JSON content type or the header `x-lyra-live: 1`. Migration: send one of them.
- **Breaking (Rust server):** `LYRA_LIVE_ALLOWED_ORIGINS` also applies to sign-in and sign-out, and wins over `LYRA_LIVE_LOGIN_ORIGIN`. Migration: add the sign-in page's origin to `LYRA_LIVE_ALLOWED_ORIGINS`.
- The Rust file store refuses a turn that would make a conversation's file larger than 32 MiB, and keeps the earlier turns readable.
- An owner can delete a conversation whose file an earlier Rust server let grow past 32 MiB. A `ConversationStore` of your own may implement the new `contains()`; by default it reads the conversation.
- **Breaking (Rust server):** `TranscriptStore` has a new required method `exists()`. Migration: a store of your own answers whether the conversation is stored under any owner.
- `POST /tools` waits for `approveTool()` until the caller leaves, instead of refusing after 10 seconds.
- `POST /chat` never sends a line over 512 KiB, which clients skip: long text is split, a tool step with a very large input goes without it, and a call whose approval request does not fit is denied.
- Token counts from Anthropic stay when a later event repeats them as `null`; before, the input count became 0 and the cache counts were lost (also in the Rust server).
- Reading a chat stream that arrives in small pieces no longer slows down with the length of a line.
- An event of a provider stream without data is skipped instead of ending the turn (also in the Rust server).
- `listModels()` of the Gemini connector reports an invalid key as `provider-auth`.
- An approval request without `turnId` is answered for the turn that `start` named.
- **Breaking (Rust server):** `OpenAiCompatibleConnector::new()` and `OpenAiPreset::connector()` refuse a base URL with credentials, a query or a fragment. Migration: pass the key as the API key and keep only the origin and path in the base URL.
- A new conversation of the Rust server gets another id when its first save fails, so a late save cannot replace the finished conversation.
- The JSON file store of the server starter writes files that only its own user can read.
- `<lr-live-chat>`: a replayed or `legacy` dashboard that the canvas repairs can be saved. Before, saving failed, or the file was refused when it was opened.
- `<lr-live-chat>`: a refreshed history list keeps the focus on its conversation. After a delete, focus goes to the conversation that takes its place.
- `<lr-live-chat>`: when a tool result has more than 200 rows or 32 columns, a note under the table says how much is shown, a cut cell ends in "…", and the CSV and JSON exports hold the complete result. A turn with more than 32 tool steps shows how many earlier ones are not listed.
- No `pattern` in the schema of an MCP tool can freeze `mcpTools()`: it is checked in linear time, or left to the MCP server when it has nested repetition.
- A tool that needs approval runs with exactly the arguments the person approved, defaults included. Before, the input was read and checked again afterwards, so a change made while the question was open took effect.
- `<lr-live-chat>`: the `input` of `lr-live-tool` after `runTool()` is what the tool ran with, as its check admitted it.
- `<lr-live-chat>`: `requestContext = false` sends no context. Before, `runTool()` and every turn failed with `context-too-large`.
- `<lr-live-chat>`: `runTool()` keeps its documented result when an `lr-live-error` listener calls `reset()`; before, the promise was rejected.
- The scripted quickstart of the README works as written: a choice tree needs at least three steps and two choices per step.
- `<lr-live-chat>`: a control that cannot be loaded is reported with `lr-live-error` (`failed`) and a message, until it loads.
