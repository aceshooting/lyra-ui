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
