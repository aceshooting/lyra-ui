# Security

How `@aceshooting/lyra-live` handles keys, cross-origin requests, stored conversations, tools and
errors. The wire-level rules for any backend are in [the protocol](protocol.md#security-rules).

## Keys

**Browser mode.** The visitor's key is kept by `createKeyStorage()` (`key-storage.js`):

- `sessionStorage` by default, so it is gone when the tab closes.
- `localStorage` as well only after the visitor ticks "Remember on this device", which the element
  shows only with the `remember-key` attribute. Unticking it removes the remembered copy and keeps
  the session one.
- "Forget key" removes it from both storages and from memory.
- Entries are named `<namespace>:key:<provider>` (namespace from `storage-namespace`, default
  `lyra-live`). Give each app sharing an origin its own namespace.
- When storage throws (privacy mode, a sandboxed frame, a full quota) the key is kept in the page's
  memory only, so entering a key still works for the current page.

The key field is a password input emptied as soon as the key is stored. Each turn reads the key into
that turn's connector only. It is sent to the provider's own endpoint and nowhere else: never in
events, history records, attributes, DOM text, tool calls or history appends.

**Server mode.** Keys live in the connectors passed to `createLiveChatHandler`. The page sees
provider ids and labels only; keys never appear in `/config`, events, history records, error bodies,
the `onTurn` report or logs. No key is ever relayed through a Lyra server.

## Provider headers and CORS

A browser-mode request goes straight from the page to the provider, so the provider's CORS policy
decides whether it is allowed. The connectors send the smallest header set each provider accepts:

| Preset | Headers sent | Notes |
| --- | --- | --- |
| `anthropic` | `x-api-key`, `anthropic-version`, `content-type`, `anthropic-dangerous-direct-browser-access: true` (browser only), `anthropic-beta` (only when `betas` is set) | `anthropic-version` is a required option; set it with the element's `anthropic-version` attribute. |
| `openai`, `mistral`, `ovh`, `gemini-openai` | `Authorization`, `Content-Type` | Mistral accepts only a fixed header list and Gemini's compatibility endpoint refuses unknown headers, so nothing else is sent. |
| `deepseek`, `kimi` | `Authorization`, `Content-Type` | Server mode or a backend proxy only: neither `api.deepseek.com` nor `api.moonshot.ai` sends browser CORS headers, so direct browser requests are blocked. Point `kimi` at `https://api.moonshot.cn/v1` via `baseUrl` for the mainland China endpoint. |
| `gemini` (native) | `x-goog-api-key`, `Content-Type` | The key never goes in a `?key=` query parameter, so it stays out of URLs, logs and referrers. |
| `ollama`, `vllm`, `custom` | `Content-Type`, plus `Authorization` only when a key is given | Self-hosted servers: the key is optional. |

Provider calls are `fetch` requests that never send cookies, not even to a gateway on your own
origin, and never follow a redirect. If you serve the page under a Content
Security Policy, add each offered provider's origin to `connect-src` (the browser starter lists the defaults; add a
`custom` provider's origin).

## Local models from a page

Server mode always works with local models. Browser mode calls the model server from the page, which
needs extra setup:

- **Ollama** accepts pages from other origins only when listed in `OLLAMA_ORIGINS`, for example
  `OLLAMA_ORIGINS=https://app.example ollama serve`.
- **vLLM** needs `--allowed-origins '["https://app.example"]'`, and
  `--enable-auto-tool-choice --tool-call-parser <parser>` for tool calls (dashboards need them).
- **Private networks.** Browsers may block a page on a public site from reaching `localhost` or a
  private-network address even when CORS allows it. The element then shows its localized network
  error (code `network`). Serve the page from localhost, or use server mode.

For a loopback base URL (`localhost`, `127.0.0.1`, `::1`), `dataLeavesHost` is false and the element
shows no "Questions and tool results are sent to …" notice. Pointing a self-hosted preset at any
other host (a LAN server, a remote Ollama) counts as leaving the machine. A server entry can
override the flag with `dataLeavesHost`.

## Conversations and history

OpenAI Responses uses `store: false`. To continue a conversation without a provider-side response
id, the neutral transcript in `done.history` or your transcript store can contain encrypted reasoning,
summary text and message phases. Treat the whole transcript as private. Only the OpenAI Responses
connector replays these items, including when you configure a gateway for that protocol. Choose a
trusted endpoint before moving a conversation. History records and their exports omit these items.

- Without a `ConversationStore` nothing is stored: the conversation lives in the element.
- In browser mode with `history` set, finished turns are appended as `byok` records and the element
  shows "This site stores this conversation". Usage in those records is labelled as counted by the
  browser. A failed append never fails the turn.
- The handler validates every browser-mode append with `validateHistoryRecord()`: bounded fields
  (prompt 4000 characters, reply 64 KiB, at most 8 dashboards each validated against the catalog,
  at most 32 tool calls, 512 KiB in total) and unknown keys dropped at every level, so a stray
  `apiKey` field cannot be persisted.
- `POST {base}/history` needs `authorize` like every other route, with or without a `rateLimit`.
  `historyAppend: 'public'` opens it, so browser-mode pages without a sign-in can store their turns;
  add a `rateLimit`, or any visitor can fill the store. Reading, exporting and deleting always
  pass `authorize`, and `DELETE` also needs the `x-lyra-live: 1` header.
- **Who sees what.** A handler that stores conversations (`store` or `transcripts`) must say whose they
  are, or `createLiveChatHandler()` throws at start. `sharedHistory: true` gives every caller
  `authorize` admits one history: they can list, read, export, delete and continue each other's
  conversations. With an `identify` hook, a conversation
  belongs to the caller who started it and is 404 for everyone else. A caller the hook does not name
  reaches only conversations without an owner, which includes everything stored before you added the
  hook. The starter's JSON-file store and the Rust stores apply this; your own store must honor
  `scope` (see [`ConversationStore`](api.md#historyjs)).
- `identify` must verify what it reads (a session, a signed token), never trust a plain header or
  field: on a public append nothing else has checked the request.
- A public append can never add turns to a server-run conversation: a record naming a conversation
  that holds `hosted` turns, whoever owns it, answers 409 `conflict`. Stores that know owners should
  throw `LiveHistoryConflictError` for another owner's conversation too.
- A page chooses the `createdAt` of the records it appends. Order and evict by when your store
  received a record, or a public append could pin itself to the top or push real conversations out.
- With `toolsAccess: 'public'`, `POST {base}/tools` skips `authorize`: expose only tools safe for anonymous callers and rate-limit the `tool` kind.
- Stored conversations are private data: protect the store and its backups.

## Tools

- `remoteTool()` posts exactly `{ name, input }` with a `content-type` header and same-origin
  credentials. It never carries a provider key or provider header. Its response is capped
  (256 KiB by default) and a failed call reports only the HTTP status.
- `POST {base}/tools` runs only the host tools you configured (never the dashboard tools and never a
  model), after `authorize`, `rateLimit` and the tool's input check.
- Tool input is validated before `run`: against the tool's lyra-gen schema subset, or by its own
  `validate` hook. A tool that serves one user's data takes the user from `ctx.owner` or trusted
  server-side `ctx.extensions`, never from its input (which the model writes) or from
  `ctx.requestContext` (which comes from the client).
- **Origin separation:** `ctx.requestContext` / `ctx.request_context`, `ctx.locale`, and
  `ctx.extensions` originate strictly from the server's validated HTTP request envelope, middleware
  or `authorize` callback — never from model tool-call arguments. `ctx.requestContext` is shared
  read-only (`Arc<Json>` in Rust) or deep-cloned per tool invocation (TypeScript), so one tool call
  cannot mutate another's snapshot.
- **Request extensions are server-only:** `LiveRequestExtensions` (TypeScript) and
  `RequestExtensions` (Rust) hold trusted server-side state such as signed-in principals, workspace
  handles or internal tokens. They are never serialized into model prompts, `<context>` blocks,
  `done.history`, stored transcripts, history records, NDJSON wire events, turn reports, HTTP error
  bodies or `Debug`/`util.inspect` output. On a public `POST {base}/tools` route (`toolsAccess:
  'public'` / `Access::Public`), `authorize` never runs and `owner` is absent; do not rely on
  middleware-attached user principals on a public `/tools` route without enforcing authorization.
- A tool's output reaches the model provider and the page. Chat tool outputs over
  `maxToolOutputBytes` (128 KiB by default, cap 512 KiB) are refused; direct `POST {base}/tools`
  outputs may be configured up to `maxDirectToolOutputBytes` (cap 2 MiB, matched by `<lr-live-chat>`'s
  2 MiB output + 1 KiB JSON-envelope cap) without widening chat tool outputs sent to model providers. Every
  configurable limit (`maxRounds` ≤ 24, `toolTimeoutMs` / `directToolTimeoutMs` ≤ 300 s,
  `dashboardVerdictTimeoutMs` ≤ 60 s, `maxToolCallsPerTurn` ≤ 256, `maxTurnInputTokens` ≤ 10M,
  `maxTurnOutputTokens` ≤ 500k) enforces an immutable hard upper ceiling at construction time.
  When using structured tool outputs (`toolOutput()` /
  `ToolOutput`), `result` (capped at 384 KiB on the wire, never emitted on error and never stored in
  history records) and `summary` (truncated to 200 UTF-16 code units) are sent directly to the
  browser; tools MUST NEVER put secrets, credentials, stack traces, or raw upstream response bodies
  in either.
- **Candidate board checks (`checkDashboard` / `Host::check_dashboard`):** Host checks run after
  envelope parsing and before any board is validated or emitted as `dashboard` or
  `dashboard-candidate` (for both `render_dashboard` and host-tool emitted dashboards). TypeScript
  clones `board` and `requestContext` before invoking `checkDashboard` and fails closed with a
  terminal `'failed'` turn error if the hook throws, times out (10 s), or returns a malformed
  result — an unchecked board is never admitted. Repair messages from `render_dashboard` rejections
  reach the model (up to 8000 characters) and the page (`tool.summary`, up to 200 characters), and
  host-tool rejection messages reach `onToolError` / `Host::on_tool_error`, so never include
  secrets, PII, or raw upstream bodies in repair text.
- The open-data tools need no keys. Each request is https-only, limited to `OPEN_DATA_HOSTS`, refuses
  redirects, is byte-capped while streaming and is retried once; outputs are numbers and short
  labels, and failures never include a response body.

## Untrusted input

The prompt, `history`, `viewContext` (the dashboard on screen), `requestContext` (request `context`),
`locale` and dashboard verdicts all come from the client. The handler bounds and validates each one
(including `context` nesting depth ≤ 64 and `maxContextBytes` on both `POST {base}/chat` and
`POST {base}/tools`) and passes the view context to the model as untrusted data. Provider blocks in
a `history` are accepted only in assistant messages. The Anthropic connector replays only the block
types the API itself streams. OpenAI Responses reconstructs only encrypted reasoning items and
recognized assistant phases from those blocks. The Chat Completions connector replays only validated
`thinking` blocks (text sub-items plus optional `closed` or `signature` fields), validated
`reasoning-content` blocks (string `text` only, replayed as assistant `reasoning_content`), and
tool-call `extra_content` belonging to the same provider, dropping any smuggled media, document,
audio or tool blocks. When `prompt_cache_key` is enabled, server turns pass only the validated
conversation id, never user content or credentials. A stateless server cannot tell whether a user
edited the history it receives; a server that needs a trusted transcript should be stateful
(`transcripts`). Never use `requestContext` for authorization or tenancy; validate domain values
before using them in tools.

## Errors

Every failure is a stable code (`LiveErrorCode`, or a host code of the same shape). The element
maps each code to localized text and never shows a server message, a provider response body or an
exception message. `LiveProviderError` messages name only a code and an HTTP status. Only a
`LiveToolError`, written for the model, passes its message on (up to 8000 characters); any other
error a tool throws becomes `tool failed` for the model and the page, and the original goes to your
`onToolError` hook. Log it there with care: it may hold tool data. The `onTurn` report carries metrics
only, never prompt text, replies, tool data or keys.

## Server checklist

- `authorize` runs before the body is read; only `true` or `{ ok: true, extensions? }` admits a
  request (`{ ok: false, status: 403 }` answers 403 `forbidden`; everything else fails closed as 401
  `unauthorized`). In Rust, `Host::authorize` returns `AuthVerdict` (`Allow`, `AllowWith`,
  `Unauthorized`, or `Forbidden`).
- `createLiveChatHandler` ignores any runtime 2nd argument (Deno, Bun, Workers, routers) unless its
  `extensions` property is a real `LiveRequestExtensions` instance from `createRequestExtensions()`,
  so a runtime `env` object can never accidentally populate tool extensions.
- With more than one user, add `identify`, or they all share one history.
- Set `allowedOrigins` when the handler is reachable from other sites.
- Add `rateLimit` for public pages; a refusal answers 429 with `retry-after` when you give
  `retryAfterMs`.
- Responses carry `cache-control: no-store`, and the chat stream `x-accel-buffering: no`.
- Keep the scaffold's loopback-only `authorize` only for local development. It admits direct requests
  from this machine and refuses those that name another `Host` or carry a forwarding header, as a
  reverse proxy or tunnel passes them on. A proxy that hides both is not noticed, so replace
  `authorize` before you put one in front.
