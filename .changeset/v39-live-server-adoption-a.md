---
"@aceshooting/lyra-live": minor
---

`lyra-live` now passes validated request `context`, canonical `locale`, a `direct` flag, and trusted server-side request extensions to host tools on both `POST {base}/chat` and `POST {base}/tools`, and lets `authorize` return `403 forbidden` alongside `401 unauthorized`:

- **Protocol & `<lr-live-chat>`:** `POST {base}/tools` accepts an optional BCP 47 `locale` (`protocol/tool-request.schema.json`), validates both `locale` and `context` (nesting depth ≤ 64 and `maxContextBytes`) with the same rules as `POST {base}/chat`, and `<lr-live-chat>.runTool()` forwards the element's effective locale when valid.
- **TypeScript (`@aceshooting/lyra-live`, `@aceshooting/lyra-live/server.js`):**
  - `LiveToolContext` exposes validated `requestContext` (deep-cloned per tool invocation), canonical `locale`, opaque `extensions`, and `direct` (`true` on direct tool calls, `false` during chat turns). `AgentTurnOptions` accepts `requestContext` and `extensions`.
  - `LiveRequestExtensions`, `createRequestExtensions()`, `isRequestExtensions()`, and `liveRequestExtensions(request)` provide an immutable, non-JSON-serializable extension bag (`toJSON()` returns `undefined`; `toString()` / `util.inspect()` stay opaque).
  - `createLiveChatHandler()` accepts optional middleware `{ extensions: createRequestExtensions(...) }` (ignoring any other runtime 2nd argument from Deno, Bun, Workers or routers), `toNodeListener(handler, { extensions })` adapts Node middleware extensions, and `authorize` accepts `boolean | { ok: true; extensions? } | { ok: false; status?: 401 | 403 }` (failing closed as 401 on any unexpected value).
- **Rust server crate (`packages/lyra-live/server-rust/`):**
  - **Breaking for crate callers:** `Host::authorize(&self, request: &RequestInfo) -> AuthVerdict` now returns `AuthVerdict` (`Allow`, `AllowWith(RequestExtensions)` / `AuthVerdict::allow_with(...)`, `Unauthorized` → 401, `Forbidden` → 403) instead of `bool`.
  - Added `RequestExtensions` (`Arc`-backed, opaque `Debug`, `.get::<T>()`, `.contains::<T>()`, `.merge()`) and `RequestExtensionsBuilder` populated from Axum `parts.extensions` on `LiveServer::handle()` and layered with `AuthVerdict::AllowWith` (auth wins over middleware without mutating shared `Arc`s).
  - `RequestInfo` and `ToolContext` expose `extensions` and `.extension::<T>()`, and `ToolContext` adds `request_context: Option<Arc<Json>>`, `locale: Option<String>`, `direct: bool`, and `Default`.
