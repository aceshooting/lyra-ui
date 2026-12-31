# The `lyra-live/1` wire protocol

`<lr-live-chat mode="server">` talks to its backend over a small HTTP + NDJSON protocol. The protocol,
not the Node code, is the contract: `createLiveChatHandler` from `@aceshooting/lyra-live/server.js` is
the reference implementation, and any backend that speaks HTTP can serve the element by implementing
this page.

The package ships the machine-readable parts next to this page:

- `protocol/*.schema.json` — JSON Schema 2020-12 for every request body, response
  body and event. Resolve each `$ref` relative to the schema's own file name
  (`common.schema.json#/$defs/usage`); with Ajv, add each file under its file name as its id.
- `protocol/fixtures/` — conformance transcripts (see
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
| `POST {base}/tools` | authorize (a server MAY make it public), rate limit (`tool`) | [`tool-request.schema.json`](../protocol/tool-request.schema.json) | 200 [`tool-response.schema.json`](../protocol/tool-response.schema.json) |
| `POST {base}/dashboard-result` | authorize | [`dashboard-result.schema.json`](../protocol/dashboard-result.schema.json) | 204 |
| `POST {base}/approval-decision` (servers with tools that need approval) | authorize | [`approval-decision.schema.json`](../protocol/approval-decision.schema.json) | 204 |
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
body. On `POST {base}/chat` the rate limit SHOULD run after body validation instead, so a malformed
request never consumes one of the caller's turns (the reference handler does).

### `GET {base}/config`

```json
{
  "protocol": "lyra-live/1",
  "stateful": false,
  "dashboardValidation": "server",
  "history": true,
  "defaultProvider": "anthropic",
  "providers": [
    { "id": "anthropic", "label": "Anthropic", "models": [{ "id": "model-a", "label": "Model A", "efforts": ["low", "high"], "tags": ["recommended"] }], "defaultModel": "model-a", "defaultEffort": "high", "dataLeavesHost": true },
    { "id": "local", "label": "Local model", "models": [{ "id": "model-b", "label": "Model B" }], "dataLeavesHost": false }
  ],
  "limits": { "maxPromptChars": 4000, "maxContextBytes": 8192 }
}
```

- `providers` fills the element's provider and model pickers. Adding a server-held key is a server
  configuration change; the response never carries a key, a base URL with credentials or any other
  secret. It has at most 200 entries; the TypeScript server lists the first 200 of more and keeps the
  default one among them, the Rust server refuses to start with more. Provider and model ids have 1 to
  200 characters. `providers` MAY be empty: a tools-only server serves `POST {base}/tools` (the element's
  `runTool()`) but no chat turn, omits `defaultProvider` and answers `POST {base}/chat` with 400
  `request`.
- `defaultModel` and `defaultEffort` (optional) name the model and effort the pickers preselect;
  servers emit `defaultEffort` in `/config` only when at least one listed model advertises picker
  efforts (so configuring a server-side `defaultEffort` without picker `efforts` keeps the effort
  picker hidden while still applying that default when `POST /chat` omits `effort`).
  `models` has at most 200 entries: the reference servers send the first 200 of a longer list and keep
  `defaultModel` among them, so name the models to offer when a provider has more. Such a provider
  carries `modelsTruncated: true`; without it the list is complete. A model left out of the list
  still answers when a request names it. The whole answer has at most 1 MiB, which is what the element
  reads: the reference servers shorten the model lists further when it would be larger, then the list of
  providers, and keep the default ones. `defaultModel` is one of the
  provider's `models`. `tags` (optional, at most 8 codes matching
  `^[a-z][a-z0-9-]{0,31}$`) are short labels such as `fast`, `recommended` or `vision`; the element
  localizes the tags it knows and hides the others.
- `dataLeavesHost` is `true` when prompts and tool results leave the server's machine (a hosted
  provider) and `false` for a loopback or self-hosted model. The element shows a localized
  "questions and tool results are sent to {provider}" notice for each provider with `true`, none for
  `false`.
- `stateful` and `dashboardValidation` are described in
  [Stateless and stateful servers](#stateless-and-stateful-servers) and
  [Dashboard validation](#dashboard-validation).
- `limits` is optional and lists the bounds that differ from the defaults in [Bounds](#bounds)
  (plus `directToolTimeoutMs` whenever configured separately or above 60000 ms). It is
  informative (the composer counter, the element's own `context` check against
  `maxContextBytes`, and `<lr-live-chat>.runTool()` timeout alignment against `directToolTimeoutMs`);
  the server enforces its own bounds either way.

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
  and a model configured on the server, otherwise 400 `request`. Those are the ones `/config` lists,
  plus, for a provider with `modelsTruncated: true`, the models left out of its list.
- `history` is the neutral conversation so far (stateless servers only), at most `limits.maxMessages`
  messages (default 120). A longer one answers 400 `conversation-full`. `provider` parts belong in
  `assistant` messages only; the reference handler answers 400 `request` to one in another role.
- `conversationId` matches `^[A-Za-z0-9_-]{8,64}$`. Stateless servers echo it in `start` (or create
  one when it is absent); stateful servers use it to find the conversation. A stateful server
  SHOULD accept the id from `start` also when that turn failed or was cancelled, so the client can
  send the prompt again.
- `viewContext` is the serialized state of the dashboard on screen, at most 6144 bytes. It is
  untrusted: the server parses it again (the reference handler uses lyra-gen `parseModelContext`),
  labels it untrusted in the model prompt and drops it when it fails to parse.
- `locale` is the element's effective locale, a BCP 47 tag of at most 35 characters. The server
  canonicalizes it (`Intl.getCanonicalLocales` or equivalent) and answers 400 `request` when it does
  not parse; the reference handler then asks the model to reply in that language.
- `context` is the element's `requestContext` property: host page data such as a period or a
  scenario, at most `limits.maxContextBytes` serialized UTF-8 bytes (default 4096, never more than the
  body bound). A larger one answers 413 `context-too-large`, never a silent drop, so the element can
  say so. It is client data, so a server MUST NOT use it for
  authorization or trust it more than the prompt. The reference handler passes it to the host's
  `context(request, body)` hook, whose string result (at most 2 KiB) is added to the turn's context
  block.

The request is validated completely before the response starts. Every failure up to that point is an
HTTP error with an `{error}` body; after the 200 the only way to fail is the `error` event.

### `POST {base}/tools`

Runs one configured tool without a model: `remoteTool()` calls from a browser-mode page and the
element's `runTool(name, input)`, which also sends its `requestContext` as `context` and its
effective locale as `locale`. A server MAY serve it without authorization (rate-limited only) so
anonymous browser-mode pages can call it.

- `{"name": "lookup_population", "input": {"city": "Paris"}, "locale": "fr-FR", "context": {"period": "2026-Q4"}}` → 200 `{"output": {…}}`. When a tool returns structured output (`ToolOutput` / `toolOutput()`), this route always returns `output` — never substituting `result` and ignoring `summary`, `dashboard`, and `drawable`.
- `context` and `locale` are optional and validated with the same rules as `POST {base}/chat`:
  `context` with JSON nesting depth over 64 → 400 `request`, serialized UTF-8 length over
  `limits.maxContextBytes` → 413 `context-too-large`; invalid or over-long `locale` → 400 `request`.
- The tool ran and failed → 200 `{"output": "upstream unavailable", "isError": true}`, with a short
  message the model can act on (never a stack, provider body or secret).
- `input` fails the tool's `inputSchema` → 400 `request`. An unknown tool → 404 `request`.
- A tool that needs approval and is not approved → 403 `forbidden`. This route never asks the page: the
  reference handler asks its `approveTool` hook, and refuses when there is none.
- A tool that outlives the server's tool timeout → 504 `timeout`.

### `POST {base}/dashboard-result`

The element's verdict on a `dashboard-candidate` event; see
[Dashboard validation](#dashboard-validation). Answers 204, or 404 `request` when the turn or call is
unknown, finished, already answered or timed out.

### `POST {base}/approval-decision`

The user's answer to an [`approval-request`](#approval-request) event. Answers 204, or 404 `request`
when the turn or call is unknown, finished, already answered or timed out.

### History routes

- `GET {base}/history?limit=20&offset=0&mode=byok` lists conversations, the one stored to last first
  (by the server's clock; a page sends the times of its own records). `limit` is 1 to 100 (default
  20), `offset` ≥ 0, `mode` optional (`byok` or `hosted`).
- A server that knows its callers SHOULD give each only their own conversations: the list omits the
  others, and reading, exporting, deleting or continuing one answers 404 `request`.
- `GET {base}/history/:id` returns the conversation's records, oldest first; an unknown id answers 404
  `request`.
- `GET {base}/history/:id/export` answers `content-type: application/json`, `content-disposition:
  attachment; filename="conversation-<id>.json"`, and the same record array as the read route; an unknown id
  answers 404 `request` there too.
- `DELETE {base}/history/:id` MUST carry the request header `x-lyra-live: 1`, otherwise 403
  `forbidden`. A cross-site form cannot send a custom header, and a cross-origin script needs a CORS
  preflight the server does not grant, so the header blocks cross-site deletion.
- `POST {base}/history` appends one browser-mode (BYOK) record. The server validates it with the same
  bounds as `validateHistoryRecord` (prompt 4000 characters, reply 64 KiB, at most 8 dashboards each
  valid against the catalog, at most 32 tool calls, 512 KiB in total), drops unknown members (a
  stray `apiKey` is never stored), and forces `mode: "byok"` and `usageSource: "browser"` whatever
  the body says. Too large → 413 `too-large`; malformed → 400 `request`. A record whose
  `conversationId` names a conversation holding hosted turns answers 409 `conflict`: a public append
  MUST NOT add turns to a server-run conversation. A server MAY also answer `conflict` for a
  conversation that belongs to another caller.

Records carry `outcome` (`ok`, `error` or `refusal`) and `errorCode` when the turn failed, so failed
turns are recorded with their prompt only; `costUsd` appears when the host prices turns.
`truncated: true` marks a turn that was too large for a record: a part of its prompt, reply, dashboards,
tool calls or their input was shortened or left out. Records written before the member existed do not
have it, so its absence does not prove that an old record is complete. Clients MUST accept records
without it.

## The chat stream

A successful `POST {base}/chat` answers 200 with:

```
content-type: application/x-ndjson
cache-control: no-store
x-accel-buffering: no
```

The body is newline-delimited JSON: one event object per line, each line at most 512 KiB, `\n`
terminated. The server SHOULD flush after every line, and SHOULD write an empty line after about 15
seconds without an event, so proxies keep the connection open. Clients skip empty and malformed
lines. When the client disconnects, the server MUST abort the turn (and its provider request and tool calls).

### Event ordering

1. The first event is `start`, exactly once.
2. The last event is exactly one terminal event, `done` or `error`. Nothing follows it.
3. A stream that ends without a terminal event failed: the client reports `network` and discards
   the turn.
4. Every tool call is announced by `tool` with `state: "running"` and later closed by exactly one
   `tool` event with the same `id` and `name` and `state` `done` or `error`. Call ids are unique within
   a turn, and within a conversation when its history goes back to a provider. Several calls may run at
   once, so their events interleave.
5. `status` names a tool that is running: it follows that call's `tool` event with `state: "running"`
   and precedes its closing `tool` event.
6. `dashboard` appears only under `dashboardValidation: "server"`, `dashboard-candidate` only under
   `"client"`. Both come between the `running` and closing `tool` events of the call that produced
   them — whether that call is `render_dashboard` or a host tool emitting a candidate dashboard
   directly (using that host tool call's own `callId`).
7. When `done` arrives, no tool call is still running. After an `error`, running calls are void.
8. `text` events may appear anywhere between `start` and the terminal event; their concatenation is
   the visible reply. `reasoning` events may appear anywhere between them.

### `start`

`{"type":"start","conversationId":"…","turnId":"…"}`. `conversationId` is the request's, or the new
one a stateful server created. `turnId` identifies the turn; it is optional for stateless servers
with server-side validation and required otherwise. A `turnId` MUST be unguessable (at least 122
random bits, for example a UUID v4), because `POST {base}/dashboard-result` names it.

### `text`

`{"type":"text","text":"Paris"}`: a non-empty fragment of the reply, appended in order.

### `reasoning`

`{"type":"reasoning","text":"Reading the question\n"}`: a non-empty piece of the model's reasoning, sent only
by a server that was set up to show it. Pieces are appended in order. A title, and the end of a longer
passage, end with a newline. The text is untrusted model output for display during the turn: it is no part of
the reply, and neither `done` nor a history record has a member for it. A provider's own signed
block in the history may contain it, and goes back to that provider unchanged.

### `status`

`{"type":"status","tool":"lookup_population"}`: the named tool started working. It comes after the
call's `running` `tool` event (rule 5), never before it. Kept for simple clients; `tool` events carry
the same information and more.

### `tool`

```json
{"type":"tool","id":"call-1","name":"lookup_population","state":"done","input":{"city":"Paris"},"ms":42}
```

The element shows one collapsible step per call. `input` is the call's input; `summary` (at most 200
UTF-16 code units) is a short error description on `state: "error"` or an optional short success
summary on `state: "done"` (omitted when absent or empty; rendered as plain text in the element's
step view and forwarded on `lr-live-tool` and `toolResultView`); `ms` is the call's duration; `result` is
optional on `state: "done"` (up to 384 KiB serialized UTF-8, never emitted on error and never stored
in `HistoryRecord.toolCalls`) and, when tabular (`{columns, rows}` or `exportViewData`-compatible),
is shown in the element's live dashboard. If a closing `tool` event exceeds the 512 KiB NDJSON line
ceiling, a server drops `result` first and then `input` rather than omitting the closing `tool`
event. A server MUST NOT put secrets or raw upstream bodies in any of them.

### `dashboard`

`{"type":"dashboard","title":"Weather","view":{…}}`: a board the server validated (with lyra-gen
`validateDashboardInput` against its catalog) and accepted, as a lyra-gen view with its revision
stamped. The element renders it with `lr-gen-view`, which validates it again.

`"provisional": true` (optional) marks a board shown while the model was asked for a corrected one:
its broken components appear as lyra-gen isolation markers, or its layout carries advice. The
element shows it with a "being revised" hint; the next `dashboard` replaces it. The reference
handler sends provisional boards only with `renderWith` set.

### `dashboard-candidate`

`{"type":"dashboard-candidate","turnId":"…","callId":"call-1","title":"Weather","board":{…},"revision":3}`:
a board the server cannot validate itself. See [Dashboard validation](#dashboard-validation).

### `approval-request`

`{"type":"approval-request","turnId":"…","callId":"call-1","name":"delete_row","args":{"id":42}}`:
a tool flagged with `requiresApproval` paused before running and awaits a user decision. On a server
using client-interactive approvals, the client posts `{"turnId","callId","approved":true|false}` to
`POST {base}/approval-decision`.

### `approval-decision`

`{"type":"approval-decision","callId":"call-1","approved":true}`: records whether the pending
approval request for `callId` was approved (`true`) or denied (`false`). When denied, the tool does
not run and its closing `tool` event reports `state: "error"`.

### `done`

```json
{"type":"done","provider":"anthropic","model":"model-a","usage":{"input":1200,"output":310},"usageSource":"provider","stopReason":"end","history":[…],"costUsd":0.004,"turnsLeft":7}
```

`usage` sums every model call of the turn; `usageSource` is `provider` for server turns. `history` is
the whole appended conversation for stateless servers and `[]` for stateful ones. `costUsd` appears
when the host prices turns. `turnsLeft` is the smaller of the conversation's remaining user turns
(`maxTurns` minus the turns so far) and what the host's rate limiter reports, and 0 when the returned
`history` leaves no room under `maxBodyBytes` for another question sent with the same other members;
the reference handler always sends it. `saved` (servers with a conversation store) is `true` when the turn's record was
stored and `false` when storing failed, so the element can say the conversation was not saved; the
record is stored before `done` is sent.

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
  Without `conversationId` the server starts a conversation and returns its id in `start` (the
  element sends none until a `start` event supplied one); with one,
  it continues that conversation (unknown id → 404 `request`). `done.history` is `[]`; the element
  lists and replays conversations through the history routes, so a stateful server SHOULD serve them.
  A server MUST NOT let two overlapping turns of one conversation replace each other's exchange. The
  reference servers refuse the second turn, and a `DELETE` meanwhile, with 429 `rate-limited`.

## Dashboard validation

`"dashboardValidation": "server"`: the server runs the model's `render_dashboard` call through
lyra-gen and emits `dashboard` for an accepted board. Use it when the backend can run lyra-gen
(JavaScript).

`"dashboardValidation": "client"`: for backends that cannot run lyra-gen. The round trip:

1. The model calls `render_dashboard` with `{title, board}`. The server emits `tool` (`running`) and
   `dashboard-candidate` with the turn's `turnId`, the call id, the title, the board as the model sent
   it, and the `revision` the board gets if accepted (the server's counter for this conversation; a
   rejected board does not consume a revision, so a server sends the boards of one reply one after
   another, each once the verdict before it is in). The server then waits, keeping the stream open.
2. The element validates with `validateDashboardInput(catalog, {title, board}, {surfaceId, revision})`
   against its own catalog. It accepts and renders the board when the result is `ok` and isolates no
   component, layout warnings (`layout.last-row`) included. This matches the server-side tool with
   `renderWith: { warnings: true }`; the server-side default instead refuses such a board unrendered.
3. The element posts the verdict to `{base}/dashboard-result` while it keeps reading the stream:
   - accepted: `{"turnId", "callId", "ok": true, "view": <the storable view it rendered>, "warnings"?}`,
     with the board's layout warnings when it had any;
   - rejected: `{"turnId", "callId", "ok": false, "repairMessage"?, "isolated"?, "warnings"?}` with
     lyra-gen's English repair text (a board that did not validate) or the isolated nodes, and the
     warnings.

   Each warning is `{"code", "message", "blocking"?}`; `blocking: true` (lyra-gen's
   `warning.blocking`, today only `layout.last-row`) asks the model for one more render.
4. The server answers 204, turns the verdict into the tool result for the model with lyra-gen's
   `describeDashboardInputOutcome()` — `"Dashboard accepted and rendered."` (or, for an accepted board
   with a blocking warning, a non-error result that says it was rendered and asks for one more render
   with the advice), an error result with the repair text, or a non-error result naming the isolated
   components and asking for one more render — and emits the closing `tool` event (`error` for an
   error result, `done` otherwise). A stateful server stores the accepted `view` in the turn's history record. The view came from the
   client, so the server stores it as untrusted data; every replay validates it again.

Timeouts and duplicates: the server waits at most its dashboard verdict timeout (default
`min(toolTimeout, 60 s) - 100 ms`, at least 50 ms; configurable separately up to 60 s). For
`render_dashboard`, with no verdict by then it answers the model with the error result
`dashboard validation timed out`, emits `tool` with `state: "error"` and that summary, and continues
the turn. For a host tool emitting an optional candidate dashboard directly, a verdict timeout or
client rejection soft-fails the board (no revision increment, no acceptance note) while the host
tool still closes with `state: "done"`; clients therefore settle non-`render_dashboard` candidates
from the `POST {base}/dashboard-result` status (`204` accepted vs `404` expired/dropped) rather than
assuming acceptance from `state: "done"`. The first verdict for a call wins; a second one, one for a
finished or timed-out call, or one naming an unknown turn answers 404 `request`. When the chat
stream closes, every pending candidate is dropped.

The verdict request MUST pass the same authorization as the chat request that created the turn, and
a server SHOULD bind `turnId` to the caller's session.

## Authorization

The server decides who may call it (session cookie, bearer token, network position); the protocol
only fixes the answer. An unauthenticated request gets 401 `{"error":"unauthorized"}` before the
body is read; an authenticated caller lacking permission MAY receive 403 `{"error":"forbidden"}`
before the body is read.

The element sends `credentials: 'same-origin'`, so cookie sessions work without configuration; a
host using tokens passes its own `fetch`. When `GET {base}/config`, `POST {base}/chat` or
`POST {base}/tools` answers 401 (or 403 without a readable `{"error":"forbidden"}` JSON body),
the element fires `lr-live-unauthorized`, keeps any pending prompt and shows its `auth` slot. After
the host's own login flow it calls `retry()`, which fetches `/config` again and then re-sends the
pending prompt. When any route answers `403 {"error":"forbidden"}`, the transport reports
`forbidden` without opening the sign-in dialog, and the element shows the localized `forbidden`
error.

Servers SHOULD use 401 for missing or expired credentials and 403 `{"error":"forbidden"}` for a
valid caller lacking permission, a refused `Origin`, or a missing `x-lyra-live` header.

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

Two kinds of bound appear below. A **MUST** bound is part of the protocol: clients and the schemas
rely on it, so a server MUST enforce it as written (and MUST NOT accept more). A **reference
default** is what `createLiveChatHandler` uses unless configured; another server MAY choose its own
value, SHOULD report the ones `/config` `limits` can carry (`maxPromptChars`, `maxMessages`,
`maxBodyBytes`, `maxTurns`, `maxContextBytes`, `directToolTimeoutMs`), and answers with the same code when it is exceeded.

| Bound | Kind | Value | Over the bound |
| --- | --- | --- | --- |
| Request body (history included) | reference default | 256 KiB (1 KiB to 4 MiB) | 413 `too-large` |
| History messages | reference default | 120: `min(maxTurns × 2 × maxRounds, 1200)` (at most 1200) | 400 `conversation-full` |
| Prompt | reference default, MUST at most 16000 | 4000 characters | 400 `request` |
| `viewContext` | MUST | 6144 bytes | dropped (untrusted) or 400 `request` |
| `context` | reference default, MUST at most the body bound | 4096 bytes serialized | 413 `context-too-large` |
| `locale` | MUST | 35 characters | 400 `request` |
| NDJSON line | MUST | 512 KiB | the client skips the line; a server whose `done` would not fit sends the `error` event `too-large` instead |
| Tool `summary` | MUST | 200 characters | the event fails the schema |
| Turn duration | reference default | 120 s (1 s to 600 s) | `error` event `timeout` |
| Chat tool call | reference default | 15 s (1 ms to 300 s) | error result to the model |
| Direct `POST {base}/tools` call | reference default | inherits chat tool timeout (1 ms to 300 s) | 504 `timeout` |
| Dashboard verdict wait | reference default | `max(50 ms, min(toolTimeout, 60 s) - 100 ms)` (50 ms to 60 s) | `render_dashboard`: error result; host tool: soft-fail |
| Chat tool output | reference default | 128 KiB serialized (1 KiB to 512 KiB) | error result to the model |
| Direct `POST {base}/tools` output | reference default | inherits chat tool output (1 KiB to 2 MiB) | error result in `{ output, isError: true }` |
| Model calls per turn | reference default | 6 (1 to 24) | `error` event `too-many-rounds` |
| Total non-`render_dashboard` tool calls per turn | reference default | unbounded (optional 1 to 256) | error result (`ms: 0`, `summary: "tool-call limit reached"`); `render_dashboard` exempt |
| Cumulative turn input tokens (`input + cacheRead + cacheWrite`) | reference default | unbounded (optional 1 to 10,000,000) | `error` event `token-limit` |
| Cumulative turn output tokens | reference default | unbounded (optional 1 to 500,000) | `error` event `token-limit` |
| User turns per conversation | reference default | 10 (1 to 50) | `error` event `conversation-full` |
| Provider server-tool uses per turn | reference default | 6 (0 to 50) | `error` event `search-limit` |
| History record | MUST | 512 KiB | 413 `too-large` |

## Error codes

Every non-2xx JSON response body is exactly `{"error": "<code>"}`
([`error.schema.json`](../protocol/error.schema.json)); every failed stream ends with
`{"type":"error","code":"<code>"}`. The element maps each code to localized text and never shows a
server message. A host may send further codes of the same shape and localize them through the
element's `errorText` hook. The shape is a MUST: a code matches `^[a-z][a-z0-9-]{0,47}$` (lowercase
ASCII letter first, then lowercase letters, digits and hyphens, at most 48 characters). The element
ignores a code of any other shape: an HTTP failure falls back to the code its status implies, and
an `error` event carrying one is skipped like a malformed line. A well-formed code that neither the
element nor `errorText` maps shows the generic error, so name host codes with a prefix of your own
(`acme-quota`) to keep clear of future protocol codes.

| Code | HTTP status (before the stream) | Meaning |
| --- | --- | --- |
| `request` | 400, 404, 405, 415 | Malformed, out-of-bounds or unknown request, route, provider, model, tool, conversation or turn |
| `too-large` | 413 | Body or record over its byte bound (stream: the conversation no longer fits the `done` line) |
| `context-too-large` | 413 | The request `context` is over `maxContextBytes` |
| `conflict` | 409 | A browser-mode history append names a hosted (or another caller's) conversation |
| `unauthorized` | 401 | Not logged in, or the session expired |
| `forbidden` | 403 | Authenticated caller lacks permission, origin not allowed, `x-lyra-live` missing, or a direct tool call that was not approved |
| `rate-limited` | 429 | The host's rate limit refused the request, or another turn of the same stateful conversation still runs |
| `timeout` | 504 | The turn or a direct tool run took too long (stream: the turn timed out) |
| `failed` | 500 | Anything else; also the client's code for an unsupported protocol |
| `provider-unavailable` | 502, 503 | The provider (or its model list) is unreachable or overloaded |
| `provider-auth` | stream only | The server's provider key was refused |
| `provider-rate-limit` | stream only | The provider rate-limited the server |
| `provider-rejected` | stream only | The provider refused the request as invalid |
| `provider-stream` | stream only | The provider stream broke off |
| `too-many-rounds` | stream only | The model kept calling tools past the round limit |
| `too-long` | stream only | The reply hit the output token limit before it had any text, or inside a tool call. A reply cut later ends with `done` and `stopReason: "max-tokens"` |
| `context-full` | stream only | The conversation no longer fits the model's context |
| `refusal` | stream only | The model refused to answer |
| `tool-failed` | stream only | A tool failure ended the turn |
| `conversation-full` | 400 | The history holds more messages than the server accepts (stream: the conversation reached its turn limit) |
| `search-limit` | stream only | Too many provider server-tool uses in one turn |
| `token-limit` | stream only | Cumulative turn input or output tokens exceeded the configured limit |
| `aborted` | stream only | The turn was cancelled |
| `network` | never sent | Client-side: the connection failed or the stream ended without a terminal event |

## Security rules

- A provider key never leaves the server: not in `/config`, events, history records, error bodies,
  logs or headers. The browser sees provider ids and labels only.
- Error bodies and `error` events carry a code only — never a provider response body, an exception
  message, a stack, a request echo or a secret. Tool `summary` text is short and written by the
  server or tool, not copied from an upstream body.
- The prompt, `history`, `viewContext`, `context`, `locale` and dashboard verdicts are client data.
  Validate and bound all of them (including `context` nesting depth ≤ 64); never treat them as
  instructions to the server or as authorization.
- **Origin separation:** Request-scoped `context`, `locale` and server-side request extensions MUST
  originate strictly from the server's validated HTTP request envelope, middleware or authorization
  callback — never from model tool-call arguments. Trusted server-side extensions (principals,
  workspaces, credentials) MUST NEVER be serialized into prompts, history records, transcripts, wire
  events, logs or HTTP error responses.
- `history` from a stateless client may be edited by its user; a server that needs a trusted
  transcript is stateful.
- Responses carry `cache-control: no-store`; conversations are private data.

## Conformance fixtures

Each `protocol/fixtures/<name>.json` describes one scenario; streamed responses live in a sibling
`.ndjson` file named by the step's `response.events`.

| Fixture | Covers |
| --- | --- |
| `plain-text-turn` | A text-only stateless turn |
| `reasoning-turn` | `reasoning` events before the reply, none of their text in `done.history` |
| `tool-turn` | A host tool round: `tool`, `status`, then the answer |
| `server-dashboard` | `dashboardValidation: "server"` and the `dashboard` event |
| `client-dashboard` | The `dashboard-candidate` → `dashboard-result` round trip, a repair, and a refused second verdict |
| `client-dashboard-timeout` | No verdict: the timeout result and a refused late verdict |
| `provider-error` | A provider stream breaking after some text |
| `unauthorized-config` | 401 before login, then the config |
| `stateful-conversation` | `start.conversationId` from a stateful server, reused by the next turn |
| `history-routes` | History list, read, export, BYOK append, the 409 `conflict` append to a hosted conversation and the guarded delete |
| `direct-tools` | `POST {base}/tools` success, tool failure, invalid input, unknown tool |
| `request-errors` | Request-level failures and their statuses |
| `tools-only` | A server with no provider: empty `providers`, a direct tool run, and chat refused |
| `config-defaults` | `defaultModel`, `defaultEffort`, model `tags`, `limits.maxContextBytes` and 413 `context-too-large` |

A fixture file has:

- `server` — how to configure the backend under test: `stateful`, `dashboardValidation`, `history`,
  `providers` (as `/config` lists them), `tools` (scripted tools with a fixed `output` or `error`; the
  name `render_dashboard` means the built-in dashboard tool), `auth` (the header and value the test's
  authorization accepts), optional `allowedOrigins`, `limits`, `reasoning`, `surfaceId`, `catalog` and a `store`
  of history records to seed.
- `model` — the scripted model: one array of neutral stream events per model call (`text-delta`,
  `reasoning-delta`, `tool-call`, `usage`, `stop`), plus the fixture-only `{"type":"fail","code":…}` for a provider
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
