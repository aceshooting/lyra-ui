# The `lyra-live/1` wire protocol

`<lr-live-chat mode="server">` talks to its backend over a small HTTP + NDJSON protocol. The protocol,
not the Node code, is the contract: `createLiveChatHandler` from `@aceshooting/lyra-live/server.js` is
the reference implementation, and a backend in any language (Rust, Python, GreyCat, Cygnus or
anything else that speaks HTTP) can serve the element by implementing this page.

The package ships the machine-readable parts next to this page:

- [`protocol/*.schema.json`](../protocol/) — JSON Schema 2020-12 for every request body, response
  body and event. Resolve each `$ref` relative to the schema's own file name
  (`common.schema.json#/$defs/usage`); with Ajv, add each file under its file name as its id.
- [`protocol/fixtures/`](../protocol/fixtures/) — conformance transcripts (see
  [Conformance fixtures](#conformance-fixtures)).

The key words MUST, MUST NOT, SHOULD and MAY are used as in RFC 2119.

## Versioning

`GET {base}/config` returns `"protocol": "lyra-live/1"`. The element reads it before anything else
and makes no other request to a server that answers a different or missing value; it shows the
generic localized error (`failed`) instead.

Within `lyra-live/1`, changes are additive only: new optional request members, new optional response
members, new event types and new error codes. So:

- Clients MUST ignore response members and NDJSON event types they do not know, and MUST skip
  NDJSON lines that are not JSON objects.
- Servers MUST ignore request members they do not know.
- A change that removes, renames or retypes a member, or changes an ordering rule, is `lyra-live/2`.

The schemas list members with `additionalProperties: false` so a conformance run catches typos; the
compatibility rules above still govern what a client or server accepts at run time.

## Routes

`{base}` is the URL the element's `endpoint` attribute names (for example `/api/assistant`). All
bodies are UTF-8 JSON with `content-type: application/json`, except the chat stream.

| Route | Gate | Request | Success |
| --- | --- | --- | --- |
| `GET {base}/config` | authorize | — | 200 [`config.schema.json`](../protocol/config.schema.json) |
| `POST {base}/chat` | authorize, rate limit (`chat`) | [`chat-request.schema.json`](../protocol/chat-request.schema.json) | 200 NDJSON of [`event.schema.json`](../protocol/event.schema.json) |
| `POST {base}/tools` | authorize, rate limit (`tool`) | [`tool-request.schema.json`](../protocol/tool-request.schema.json) | 200 [`tool-response.schema.json`](../protocol/tool-response.schema.json) |
| `POST {base}/dashboard-result` | authorize | [`dashboard-result.schema.json`](../protocol/dashboard-result.schema.json) | 204 |
| `GET {base}/history?limit&offset&mode` | authorize | — | 200 array of [`history-summary.schema.json`](../protocol/history-summary.schema.json) |
| `GET {base}/history/:id` | authorize | — | 200 array of [`history-record.schema.json`](../protocol/history-record.schema.json) |
| `GET {base}/history/:id/export` | authorize | — | 200 download (below) |
| `DELETE {base}/history/:id` | authorize, `x-lyra-live: 1` | — | 204 |
| `POST {base}/history` | rate limit (`history-append`); authorize when configured | [`history-record.schema.json`](../protocol/history-record.schema.json) | 204 |

Any other path answers 404 `{"error":"request"}`; a known path with another method answers 405
`{"error":"request"}` with an `allow` header. History routes exist only when `/config` says
`"history": true`; otherwise they answer 404.

A server checks a request in this order, and stops at the first failure: method, `Origin` (when it
restricts origins), authorization, rate limit, `content-type`, bounded body read, body validation.
Authorization runs before the body is read, so an anonymous caller cannot make the server buffer a
body.

### `GET {base}/config`

```json
{
  "protocol": "lyra-live/1",
  "stateful": false,
  "dashboardValidation": "server",
  "history": true,
  "defaultProvider": "anthropic",
  "providers": [
    { "id": "anthropic", "label": "Anthropic", "models": [{ "id": "model-a", "label": "Model A", "efforts": ["low", "high"] }], "dataLeavesHost": true },
    { "id": "local", "label": "Local model", "models": [{ "id": "model-b", "label": "Model B" }], "dataLeavesHost": false }
  ],
  "limits": { "maxPromptChars": 4000 }
}
```

- `providers` fills the element's provider and model pickers. Adding a server-held key is a server
  configuration change; the response never carries a key, a base URL with credentials or any other
  secret.
- `dataLeavesHost` is `true` when prompts and tool results leave the server's machine (a hosted
  provider) and `false` for a loopback or self-hosted model. The element shows a localized
  "questions and tool results are sent to {provider}" notice for each provider with `true`, none for
  `false`.
- `stateful` and `dashboardValidation` are described in
  [Stateless and stateful servers](#stateless-and-stateful-servers) and
  [Dashboard validation](#dashboard-validation).
- `limits` is optional and informative (the composer counter); the server enforces its own bounds
  either way.

### `POST {base}/chat`

```json
{
  "provider": "anthropic",
  "model": "model-a",
  "effort": "high",
  "prompt": "Compare this week's highs in Paris and Lyon.",
  "history": [],
  "conversationId": "c2b7d3a0-5f7e-4b8e-9d55-2f0c8a1e6b11",
  "viewContext": "…",
  "locale": "fr-BE",
  "context": { "period": "2026-W51" }
}
```

- `provider` defaults to the server's `defaultProvider`; `provider` and `model` MUST name a provider
  and model the server lists in `/config`, otherwise 400 `request`.
- `history` is the neutral conversation so far (stateless servers only), at most 40 messages.
- `conversationId` matches `^[A-Za-z0-9_-]{8,64}$`. Stateless servers echo it in `start` (or create
  one when it is absent); stateful servers use it to find the conversation.
- `viewContext` is the serialized state of the dashboard on screen, at most 6144 bytes. It is
  untrusted: the server parses it again (the reference handler uses lyra-gen `parseModelContext`),
  labels it untrusted in the model prompt and drops it when it fails to parse.
- `locale` is the element's effective locale, a BCP 47 tag of at most 35 characters. The server
  canonicalizes it (`Intl.getCanonicalLocales` or equivalent) and answers 400 `request` when it does
  not parse; the reference handler then asks the model to reply in that language.
- `context` is the element's `requestContext` property: host page data such as a period or a
  scenario, at most 4 KiB serialized. It is client data, so a server MUST NOT use it for
  authorization or trust it more than the prompt. The reference handler passes it to the host's
  `context(request, body)` hook, whose string result (at most 2 KiB) is added to the turn's context
  block.

The request is validated completely before the response starts. Every failure up to that point is an
HTTP error with an `{error}` body; after the 200 the only way to fail is the `error` event.

### `POST {base}/tools`

Runs one configured tool without a model: `remoteTool()` calls from a browser-mode page and the
element's `runTool(name, input)`.

- `{"name": "lookup_population", "input": {"city": "Paris"}}` → 200 `{"output": {…}}`.
- The tool ran and failed → 200 `{"output": "upstream unavailable", "isError": true}`, with a short
  message the model can act on (never a stack, provider body or secret).
- `input` fails the tool's `inputSchema` → 400 `request`. An unknown tool → 404 `request`.
- A tool that outlives the server's tool timeout → 504 `timeout`.

### `POST {base}/dashboard-result`

The element's verdict on a `dashboard-candidate` event; see
[Dashboard validation](#dashboard-validation). Answers 204, or 404 `request` when the turn or call is
unknown, finished, already answered or timed out.

### History routes

- `GET {base}/history?limit=20&offset=0&mode=byok` lists conversations, newest `updatedAt` first.
  `limit` is 1 to 100 (default 20), `offset` ≥ 0, `mode` optional (`byok` or `hosted`).
- `GET {base}/history/:id` returns the conversation's records, oldest first; an unknown id answers 404
  `request`.
- `GET {base}/history/:id/export` answers `content-type: application/json`, `content-disposition:
  attachment; filename="conversation-<id>.json"`, and the same record array as the read route.
- `DELETE {base}/history/:id` MUST carry the request header `x-lyra-live: 1`, otherwise 403
  `forbidden`. A cross-site form cannot send a custom header, and a cross-origin script needs a CORS
  preflight the server does not grant, so the header blocks cross-site deletion.
- `POST {base}/history` appends one browser-mode (BYOK) record. The server validates it with the same
  bounds as `validateHistoryRecord` (prompt 4000 characters, reply 64 KiB, at most 8 dashboards each
  valid against the catalog, at most 32 tool calls, 512 KiB in total), drops unknown members (a
  stray `apiKey` is never stored), and forces `mode: "byok"` and `usageSource: "browser"` whatever
  the body says. Too large → 413 `too-large`; malformed → 400 `request`.

Records carry `outcome` (`ok`, `error` or `refusal`) and `errorCode` when the turn failed, so failed
turns are recorded with their prompt only; `costUsd` appears when the host prices turns.

## The chat stream

A successful `POST {base}/chat` answers 200 with:

```
content-type: application/x-ndjson
cache-control: no-store
x-accel-buffering: no
```

The body is newline-delimited JSON: one event object per line, each line at most 512 KiB, `\n`
terminated. The server SHOULD flush after every line. Clients skip malformed lines. When the client
disconnects, the server MUST abort the turn (and its provider request and tool calls).

### Event ordering

1. The first event is `start`, exactly once.
2. The last event is exactly one terminal event, `done` or `error`. Nothing follows it.
3. A stream that ends without a terminal event failed: the client reports `network` and discards
   the turn.
4. Every tool call is announced by `tool` with `state: "running"` and later closed by exactly one
   `tool` event with the same `id` and `name` and `state` `done` or `error`. Call ids are unique within
   a turn. Several calls may run at once, so their events interleave.
5. `status` names a tool that is running.
6. `dashboard` appears only under `dashboardValidation: "server"`, `dashboard-candidate` only under
   `"client"`. Both come between the `running` and closing `tool` events of the call that produced
   them.
7. When `done` arrives, no tool call is still running. After an `error`, running calls are void.
8. `text` events may appear anywhere between `start` and the terminal event; their concatenation is
   the visible reply.

### `start`

`{"type":"start","conversationId":"…","turnId":"…"}`. `conversationId` is the request's, or the new
one a stateful server created. `turnId` identifies the turn; it is optional for stateless servers
with server-side validation and required otherwise. A `turnId` MUST be unguessable (at least 122
random bits, for example a UUID v4), because `POST {base}/dashboard-result` names it.

### `text`

`{"type":"text","text":"Paris"}`: a non-empty fragment of the reply, appended in order.

### `status`

`{"type":"status","tool":"lookup_population"}`: the named tool started working. Kept for simple
clients; `tool` events carry the same information and more.

### `tool`

```json
{"type":"tool","id":"call-1","name":"lookup_population","state":"done","input":{"city":"Paris"},"ms":42}
```

The element shows one collapsible step per call. `input` is the call's input; `summary` (at most 200
characters) is a short error description on `state: "error"`; `ms` is the call's duration;
`result` is optional and, when tabular (`{columns, rows}` or `exportViewData`-compatible), is shown
in the element's data canvas. A server MUST NOT put secrets or raw upstream bodies in any of them.

### `dashboard`

`{"type":"dashboard","title":"Weather","view":{…}}`: a board the server validated (with lyra-gen
`validateDashboardInput` against its catalog) and accepted, as a lyra-gen view with its revision
stamped. The element renders it with `lr-gen-view`, which validates it again.

### `dashboard-candidate`

`{"type":"dashboard-candidate","turnId":"…","callId":"call-1","title":"Weather","board":{…},"revision":3}`:
a board the server cannot validate itself. See [Dashboard validation](#dashboard-validation).

### `done`

```json
{"type":"done","provider":"anthropic","model":"model-a","usage":{"input":1200,"output":310},"usageSource":"provider","stopReason":"end","history":[…],"costUsd":0.004,"turnsLeft":7}
```

`usage` sums every model call of the turn; `usageSource` is `provider` for server turns. `history` is
the whole appended conversation for stateless servers and `[]` for stateful ones. `costUsd` appears
when the host prices turns; `turnsLeft` when its rate limiter reports what is left.

### `error`

`{"type":"error","code":"provider-stream"}`: the turn failed. The event carries only a code (see
[Error codes](#error-codes)), never a message, provider body or secret. The client discards the
partial turn and keeps the prompt in the composer.

## Stateless and stateful servers

- **Stateless** (`"stateful": false`, the Node handler's default): the client owns the conversation.
  Each request carries `history`; `done.history` is the appended conversation, which the client
  stores and sends with the next turn. A failed turn returns nothing to store, so the client keeps the
  history it had.
- **Stateful** (`"stateful": true`): the server owns the conversation. The client sends no `history`.
  Without `conversationId` the server starts a conversation and returns its id in `start`; with one,
  it continues that conversation (unknown id → 404 `request`). `done.history` is `[]`; the element
  lists and replays conversations through the history routes, so a stateful server SHOULD serve them.

## Dashboard validation

`"dashboardValidation": "server"`: the server runs the model's `render_dashboard` call through
lyra-gen and emits `dashboard` for an accepted board. Use it when the backend can run lyra-gen
(JavaScript).

`"dashboardValidation": "client"`: for backends that cannot run lyra-gen. The round trip:

1. The model calls `render_dashboard` with `{title, board}`. The server emits `tool` (`running`) and
   `dashboard-candidate` with the turn's `turnId`, the call id, the title, the board as the model sent
   it, and the `revision` the board gets if accepted (the server's counter for this conversation; a
   rejected board does not consume a revision). The server then waits, keeping the stream open.
2. The element validates with `validateDashboardInput(catalog, {title, board}, {surfaceId, revision})`
   against its own catalog. It accepts the board only when the result is `ok`, isolates no component
   and carries no `layout.last-row` warning — the same rule the server-side tool applies — and then
   renders it.
3. The element posts the verdict to `{base}/dashboard-result` while it keeps reading the stream:
   - accepted: `{"turnId", "callId", "ok": true, "view": <the storable view it rendered>}`;
   - rejected: `{"turnId", "callId", "ok": false, "repairMessage"?, "isolated"?, "warnings"?}` with
     lyra-gen's English repair text, the isolated nodes and the warnings.
4. The server answers 204, turns the verdict into the tool result for the model — `"Dashboard accepted
   and rendered."`, or an error result with the repair text, or a non-error result asking for one
   more render — and emits the closing `tool` event (`done` when accepted, `error` otherwise). A
   stateful server stores the accepted `view` in the turn's history record. The view came from the
   client, so the server stores it as untrusted data; every replay validates it again.

Timeouts and duplicates: the server waits at most its tool timeout (default 15 s, at most 60 s). With
no verdict by then it answers the model with the error result `dashboard validation timed out`,
emits `tool` with `state: "error"` and that summary, and continues the turn. The first verdict for a
call wins; a second one, one for a finished or timed-out call, or one naming an unknown turn answers
404 `request`. When the chat stream closes, every pending candidate is dropped.

The verdict request MUST pass the same authorization as the chat request that created the turn, and
a server SHOULD bind `turnId` to the caller's session.

## Authorization

The server decides who may call it (session cookie, bearer token, network position); the protocol
only fixes the answer. An unauthorized request gets 401 `{"error":"unauthorized"}` before the body is
read.

The element sends `credentials: 'same-origin'`, so cookie sessions work without configuration; a
host using tokens passes its own `fetch`. When `GET {base}/config` (or `/chat`) answers 401 or 403,
the element fires `lr-live-unauthorized`, keeps any pending prompt and shows its `auth` slot. After
the host's own login flow it calls `retry()`, which fetches `/config` again and then re-sends the
pending prompt.

Servers SHOULD use 401 for missing or expired credentials and 403 for a refused `Origin` or a missing
`x-lyra-live` header; on `/config` and `/chat` the element treats both as the login flow above.

## Headers

- Every response, success or error, carries `cache-control: no-store`.
- Error and JSON bodies carry `content-type: application/json`; the chat stream
  `content-type: application/x-ndjson` and `x-accel-buffering: no` (so reverse proxies do not buffer
  it).
- A 429 SHOULD carry `retry-after` (seconds).
- Requests: `content-type: application/json` on every body (anything else → 415 `request`);
  `x-lyra-live: 1` on `DELETE`.
- When the server restricts origins, a request whose `Origin` is not allowed answers 403
  `forbidden`.

## Bounds

| Bound | Default | Over the bound |
| --- | --- | --- |
| Request body (history included) | 256 KiB | 413 `too-large` |
| History messages | 40 | 400 `request` |
| Prompt | 4000 characters (server may allow up to 16000) | 400 `request` |
| `viewContext` | 6144 bytes | dropped (untrusted) or 400 `request` |
| `context` | 4 KiB serialized | 400 `request` |
| `locale` | 35 characters | 400 `request` |
| NDJSON line | 512 KiB | the client skips the line |
| Turn duration | 120 s | `error` event `timeout` |
| Tool call | 15 s (at most 60 s) | error result to the model |
| Model calls per turn | 6 (at most 12) | `error` event `too-many-rounds` |
| User turns per conversation | 10 (at most 50) | `error` event `conversation-full` |
| Provider server-tool uses per turn | 6 | `error` event `search-limit` |
| History record | 512 KiB | 413 `too-large` |

## Error codes

Every non-2xx JSON response body is exactly `{"error": "<code>"}`
([`error.schema.json`](../protocol/error.schema.json)); every failed stream ends with
`{"type":"error","code":"<code>"}`. The element maps each code to localized text and never shows a
server message. A host may send further codes of the same shape (`^[a-z][a-z0-9-]{0,47}$`) and
localize them through the element's `errorText` hook; codes nobody maps show the generic error.

| Code | HTTP status (before the stream) | Meaning |
| --- | --- | --- |
| `request` | 400, 404, 405, 415 | Malformed, out-of-bounds or unknown request, route, provider, model, tool, conversation or turn |
| `too-large` | 413 | Body or record over its byte bound |
| `unauthorized` | 401 | Not logged in, or the session expired |
| `forbidden` | 403 | Origin not allowed, or `x-lyra-live` missing |
| `rate-limited` | 429 | The host's rate limit refused the request |
| `timeout` | 504 | The turn or a direct tool run took too long (stream: the turn timed out) |
| `failed` | 500 | Anything else; also the client's code for an unsupported protocol |
| `provider-unavailable` | 503 | The provider (or its model list) is unreachable or overloaded |
| `provider-auth` | stream only | The server's provider key was refused |
| `provider-rate-limit` | stream only | The provider rate-limited the server |
| `provider-rejected` | stream only | The provider refused the request as invalid |
| `provider-stream` | stream only | The provider stream broke off |
| `too-many-rounds` | stream only | The model kept calling tools past the round limit |
| `too-long` | stream only | The reply hit the output token limit |
| `context-full` | stream only | The conversation no longer fits the model's context |
| `refusal` | stream only | The model refused to answer |
| `tool-failed` | stream only | A tool failure ended the turn |
| `conversation-full` | stream only | The conversation reached its turn limit |
| `search-limit` | stream only | Too many provider server-tool uses in one turn |
| `aborted` | stream only | The turn was cancelled |
| `network` | never sent | Client-side: the connection failed or the stream ended without a terminal event |

## Security rules

- A provider key never leaves the server: not in `/config`, events, history records, error bodies,
  logs or headers. The browser sees provider ids and labels only.
- Error bodies and `error` events carry a code only — never a provider response body, an exception
  message, a stack, a request echo or a secret. Tool `summary` text is short and written by the
  server or tool, not copied from an upstream body.
- The prompt, `history`, `viewContext`, `context` and dashboard verdicts are client data. Validate and
  bound all of them; never treat them as instructions to the server or as authorization.
- `history` from a stateless client may be edited by its user; a server that needs a trusted
  transcript is stateful.
- Responses carry `cache-control: no-store`; conversations are private data.

## Conformance fixtures

Each `protocol/fixtures/<name>.json` describes one scenario; streamed responses live in a sibling
`.ndjson` file named by the step's `response.events`.

| Fixture | Covers |
| --- | --- |
| `plain-text-turn` | A text-only stateless turn |
| `tool-turn` | A host tool round: `tool`, `status`, then the answer |
| `server-dashboard` | `dashboardValidation: "server"` and the `dashboard` event |
| `client-dashboard` | The `dashboard-candidate` → `dashboard-result` round trip, a repair, and a refused second verdict |
| `client-dashboard-timeout` | No verdict: the timeout result and a refused late verdict |
| `provider-error` | A provider stream breaking after some text |
| `unauthorized-config` | 401 before login, then the config |
| `stateful-conversation` | `start.conversationId` from a stateful server, reused by the next turn |
| `history-routes` | History list, read, export, BYOK append and the guarded delete |
| `direct-tools` | `POST {base}/tools` success, tool failure, invalid input, unknown tool |
| `request-errors` | Request-level failures and their statuses |

A fixture file has:

- `server` — how to configure the backend under test: `stateful`, `dashboardValidation`, `history`,
  `providers` (as `/config` lists them), `tools` (scripted tools with a fixed `output` or `error`; the
  name `render_dashboard` means the built-in dashboard tool), `auth` (the header and value the test's
  authorization accepts), optional `allowedOrigins`, `limits`, `surfaceId`, `catalog` and a `store`
  of history records to seed.
- `model` — the scripted model: one array of neutral stream events per model call (`text-delta`,
  `tool-call`, `usage`, `stop`), plus the fixture-only `{"type":"fail","code":…}` for a provider
  failure at that point.
- `steps` — requests in order. Each has `request` (`method`, `path` relative to `{base}`, `headers`,
  `body`, or `rawBody` for a non-JSON body) and the expected `response` (`status`, `headers` that must
  be present, `body` or `events`). The `auth` header is sent on every request unless the step says
  `"anonymous": true`. `generate` (`pointer`, `repeat`, `count`) builds a large body member;
  `afterEvent` (`step`, `index`) sends the request once that event of the named stream has arrived,
  while the stream stays open. `bodyViolatesSchema` marks a body that breaks its request schema on
  purpose.
- `volatile` — `<event type>.<member>` values that vary between runs (`start.turnId`, `tool.ms`, …).
  Compare every other member exactly. A string `{{<step>.<event type>.<member>}}` in a request stands
  for that value as the server sent it; `same` lists values that must be equal across steps.

Run the fixtures against a backend by wiring a fake provider that replays `model`, sending the steps
and comparing responses; `done.history` is volatile but must begin with the request's `history`.
`createLiveChatHandler` runs the same fixtures in its own test suite, and the package's protocol test
checks every fixture against the schemas and the ordering rules above.
