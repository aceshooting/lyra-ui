# API reference

One section per entry point of `@aceshooting/lyra-live`. Every export carries JSDoc in its `.d.ts`
file; this page is the map, with the defaults and limits a host most often needs. Import from the
subpath named in each heading (for example `@aceshooting/lyra-live/providers.js`).

## types.js

Provider-neutral contracts shared by everything else: `LiveMessage` (role `user`, `assistant` or
`tool`, with `text`, `tool-call`, `tool-result` and opaque `provider` parts), `LiveUsage`,
`LiveEffort` (`low` to `max`), the closed `LiveErrorCode` union (including `token-limit`, `context-too-large` and `conflict`), and `LiveWireEvent`, the events a
transport delivers for one turn (`start`, `text`, `status`, `tool`, `dashboard`,
`dashboard-candidate`, then exactly one `done` or `error`). `LiveUsage.cacheWrite1h` is the part of
`cacheWrite` written with a one-hour lifetime. `addUsage()` sums two usage records.
The `code` of an `error` event is a `LiveErrorCode` or a code of your own backend, so look it up with a
fallback: `Object.hasOwn(LIVE_ERROR_KEYS, code) ? LIVE_ERROR_KEYS[code as LiveErrorCode] : 'liveErrorFailed'`.

## providers.js

The single entry point for provider I/O.

- `createConnector(preset, { apiKey?, anthropicVersion?, browser?, baseUrl?, anthropic?, openai?, chatCompletions?, fetch? })` builds the
  connector a preset describes; `anthropic: { betas?, extraBody?, serverTools?, retryPolicy? }` reaches the
  Anthropic connector and `chatCompletions: { defaultReasoningEffort?, promptCacheKey?, retryPolicy? }`
  configures Chat Completions presets. Throws a `TypeError` for a missing key (hosted presets), a missing
  `anthropicVersion`, a missing or non-http base URL, or an unknown preset.
- `providerPresets`: `anthropic`, `openai`, `mistral`, `deepseek`, `kimi`, `ovh`, `gemini` (native), `gemini-openai`,
  `ollama` (`http://localhost:11434/v1`), `vllm` (`http://localhost:8000/v1`) and `custom` (any
  OpenAI-compatible base URL). Each preset gives its label, base URL, connector kind, key URL,
  whether it is self-hosted (key optional) and `dataLeavesHost`. `deepseek`
  (`https://api.deepseek.com`, `max_tokens`) and `kimi` (`https://api.moonshot.ai/v1`,
  `max_completion_tokens`; pass `baseUrl: 'https://api.moonshot.cn/v1'` for the mainland China
  endpoint) both enable `includeUsage` and `reasoning_effort`, and are server/proxy presets
  because neither endpoint sends browser CORS headers.
- `resolvePreset(preset, baseUrl?)` points a preset at another base URL and recomputes
  `dataLeavesHost`; `isLoopbackUrl(url)` is the loopback test it uses.
- `createAnthropicConnector({ apiKey, version, baseUrl?, browser?, serverTools?, betas?, extraBody?, retryPolicy?, fetch? })`:
  Messages API streaming. `version` (the `anthropic-version` header) is required; the package never
  picks one. With an effort, requests use adaptive thinking and `output_config.effort`, never a
  thinking token budget. Prompt caching is automatic, with a 1-hour breakpoint on the system
  prompt. `serverTools` adds provider-run web search and fetch (`{ type, maxUses?, options? }`;
  `options` adds tool fields such as `max_content_tokens` or `citations`, never replacing `type` or
  `name`), left out of any request with `serverTools: false`; `betas` is a list or a
  `(model) => string[]` function; `extraBody(model)` adds request fields but never replaces `model`,
  `messages`, `system`, `tools` or `stream`. Usage reports `cacheWrite1h`, and a refusal stop carries
  the provider's policy `category` (never its explanation). A request with `reasoning` (`'titles'` or
  `'summary'`) asks for adaptive thinking with that display, also without an effort. When one with
  `'titles'` is refused with status 400, the connector repeats it once without them and, if that works,
  leaves them out for that model. `retryPolicy` (`LiveRetryPolicy`, default 0 retries; hard caps 4 retries
  and 30 s per wait) retries transient HTTP overload (`429`, `500`, `502`, `503`, `504`, `529`, network)
  and pre-output stream failures while respecting `Retry-After` and cancellation; completed thinking
  blocks (`thinking` / `redacted_thinking`) are buffered until the first visible event (or clean finish)
  so pre-output retries still run when reasoning display is off, and once visible output starts a stream
  never retries.
- `createOpenAiResponsesConnector({ apiKey, baseUrl?, reasoningEffort?, fetch? })` streams
  `POST /responses` with `store: false`. It defaults to `https://api.openai.com/v1`. The
  `openai` preset selects this connector on `api.openai.com` and Chat Completions on other
  hosts. Set `openai: { api: 'responses' }` or `openai: { api: 'chat-completions' }` in
  `createConnector` or `browserTransport` to choose explicitly. A failed request never
  switches protocols. Other presets ignore `openai`.
  - `openai.reasoningEffort` supplies a default for Responses when the turn omits `effort`.
    `'none'` is sent only to models known to accept it. `listModels` includes the supported
    selectable efforts for known models, up to `'max'` on Astra, Sol, Terra and Luna. The
    connector limits requests to the model's range. For unknown models it maps `'max'` to
    `'xhigh'` and otherwise leaves the selected effort alone. Both `'titles'` and `'summary'`
    request the provider's automatic summary.
  - The system prompt is the first developer input. On the official endpoint the connector
    adds an explicit cache breakpoint for known models that support it. Usage reports ordinary
    input, cache reads and cache writes separately. Output includes reasoning tokens.
  - Function calls and results share a `call_id`. The transcript keeps encrypted reasoning
    items and assistant message phases for reuse with Responses. Existing Chat Completions
    history works without conversion. See [Conversations and history](security.md#conversations-and-history).
- `createOpenAiCompatibleConnector({ provider, apiKey, baseUrl, includeUsage?, effortParam?, defaultReasoningEffort?, maxTokensParam?, promptCacheKey?, strictCallIds?, retryPolicy?, fetch? })`:
  Chat Completions streaming for OpenAI, Mistral, DeepSeek, Kimi (Moonshot AI), OVHcloud,
  Gemini's compatibility endpoint and self-hosted servers. The stream reader tolerates missing
  tool-call `index`/`id`, whole calls in one chunk, missing usage (reported as estimated),
  context-cache usage fields (`prompt_tokens_details.cached_tokens`, DeepSeek's
  `prompt_cache_hit_tokens`, legacy top-level `cached_tokens`, and Kimi's
  `prompt_tokens_details.cache_write_tokens`), `delta.reasoning_content` (streamed as
  `reasoning-delta` only when `reasoning` is requested, captured as bounded `reasoning-content`
  provider blocks and replayed as assistant `reasoning_content` to the same provider through a
  strict allowlist), and Mistral structured `thinking` content chunks (streamed as
  `reasoning-delta` only when `reasoning` is requested, and captured as bounded `provider-block`
  entries replayed in ordered `content` arrays to the same provider). An empty key
  omits `Authorization`. The `extra_content` of a tool call (Gemini's thought signature) is kept and
  returned to the same provider only. `strictCallIds` limits call ids to nine letters or digits,
  sends `"name"` on `role: "tool"` messages when a tool name is present, and guards empty assistant
  turns with `(done)`, which Mistral requires; it is on by default for the provider `mistral` and
  for a `mistral.ai` address. The `mistral` preset enables `reasoning_effort`
  (mapping `low`/`medium` to `none` for Mistral Small 4, Medium 3.5 and their `-latest` aliases that
  only toggle reasoning on or off),
  `promptCacheKey` (populated from the conversation id during server turns), and bounded transient
  retries (`maxRetries: 2`, `downgradeEffortOnRetry: true`), while direct construction and other
  presets default to `0` retries. Completed thinking and `reasoning-content` provider blocks are
  buffered until the first visible event or clean stream finish, so pre-output length cuts and stream
  errors can still retry cleanly when reasoning display is off. Lowered-effort retries run only when the initial request sent
  `reasoning_effort`, and usage from dropped retry attempts is summed into subsequent and terminal
  `usage` events. In Rust, `OpenAiCompatibleConnector` exposes `.reasoning_effort(bool)`,
  `.default_reasoning_effort(Option<Effort>)`, `.prompt_cache_key(bool)` and `.retry_policy(RetryPolicy)`,
  `AnthropicConnector` exposes `.retry_policy(RetryPolicy)`, and connectors targeting a parsed loopback
  host (`localhost`, `127.0.0.0/8` or `::1`) automatically bypass system HTTP proxies (`no_proxy`) while
  refusing redirects.
- `createGeminiConnector({ apiKey, baseUrl?, fetch? })`: the native `streamGenerateContent` API,
  key in the `x-goog-api-key` header only, with thought signatures replayed. A request with
  `reasoning: 'summary'` asks for thought summaries; `'titles'` is ignored.
- `toAnthropicMessages`, `toOpenAiMessages`, `toOpenAiResponsesInput` and `toGeminiContents` show how neutral history maps onto
  each API.

A connector (`LiveConnector`) has `provider`, `stream(request, signal)` and optionally
`listModels(signal)`. Every failure is a `LiveProviderError` whose message names only a code and an
HTTP status. Tool call ids are unique within a conversation: the built-in connectors number calls that
arrive without an id or with a used one, and rewrite an id the next provider would refuse. A connector
should emit `usage` as soon as the provider reports the input, and again when it grows: the last one
counts, also for a reply that is stopped or breaks off. It may emit `reasoning-delta` events with reasoning
text when the request has `reasoning`; a connector without such text ignores that member.

## loop.js

`runAgentTurn(options)` runs one user turn and never rejects. Required: `connector`, `model`,
`system`, `history`, `prompt`, `tools`, `signal`, `onEvent`. Optional: `effort`, `reasoning`
(`'off'`, `'titles'` or `'summary'`; [what each provider offers](../README.md#show-the-models-reasoning)), `viewContext`
(untrusted view state), `locale` (canonicalized BCP 47 tag; asks the model to reply in, for example, `French (fr)` and reaches tools as `ctx.locale`),
`context` (host text, at most 2048 bytes), `requestContext` (validated client context JSON passed to
tools as a deep-cloned `ctx.requestContext`), `extensions` (trusted `LiveRequestExtensions` passed
to tools as `ctx.extensions`, never serialized), `limits`, `turnEndings` (opt-in `wrapUp`, `drawReminder`,
and `preserveAcceptedDashboard` policies, all disabled by default), `turnDeadlineMs`, `serverTools` (`false` strips provider-run
server tools from every call), `usageSource`, `price(provider, model, usage)`, `owner` (handed to
tools as `ctx.owner`) and `onToolError(error, tool)` (see [tools.js](#toolsjs)). It returns
`{ ok, history, usage, stopReason, error?, costUsd?, refusalCategory? }`; on failure or abort `history` is the input
history unchanged, so a half exchange is never stored. `usage` and `costUsd` then still cover every
model call the turn made, marked `estimated` when the last one did not finish. A reply that reaches
the output limit ends the turn with `stopReason: 'max-tokens'` and is kept; the element notes that it
was cut.

`LiveLimits` (resolved by `clampLimits()`; out-of-range values use the default or `undefined` for optional bounds, larger ones clamp):

| Limit | Default | Cap | Over it |
| --- | --- | --- | --- |
| `maxRounds` (model calls per turn) | 6 | 24 | `too-many-rounds` |
| `maxToolCallsPerRound` | 8 | 32 | extra calls get an error result |
| `maxToolCallsPerTurn` (non-`render_dashboard`, across rounds) | unset | 256 | error result (`ms: 0`, `summary: 'tool-call limit reached'`); `render_dashboard` exempt |
| `toolTimeoutMs` | 15000 | 300000 | error result to the model |
| `maxTurnInputTokens` (`input + cacheRead + cacheWrite`) | unset | 10000000 | `token-limit` |
| `maxTurnOutputTokens` | unset | 500000 | `token-limit` |
| `maxTokens` (output per call) | 16000 | 64000 | `stopReason: 'max-tokens'`; `too-long` when the reply has no text or stops inside a tool call |
| `maxPromptChars` | 4000 | 16000 | `request` |
| `maxTurns` (user turns per conversation) | 10 | 50 | `conversation-full` |
| `maxServerToolUses` (per turn) | 6 | 50 | `search-limit` |
| `maxToolOutputBytes` (serialized, per call) | 131072 | 524288 | error result asking for less data |

`LiveTurnEndings` (all opt-in and off by default):

- `wrapUp` (`LiveWrapUpConfig`): `{ roundsLeft?, callsLeft?, timeLeftMs?, lightEffort?, note? }`.
  After a tool step, when remaining steps `<= roundsLeft`, remaining tool calls `<= callsLeft`
  (with `maxToolCallsPerTurn`), or remaining wall time `< timeLeftMs` (with `turnDeadlineMs`),
  appends a budget note (custom `note` supports `{rounds_left}` substitution, max 1000 characters)
  to the last `tool-result` sent to the model (never emitted on `WireEvent` `tool` events) and
  lowers subsequent steps' effort to `lightEffort` when absent or stronger (on the server, applied
  only when the chosen model offers `lightEffort`, or when no efforts are advertised and the
  provider configures `defaultEffort`).
- `drawReminder` (`LiveDrawReminderConfig`): `{ timeoutMs?, minRoundsLeft?, lightEffort?, message? }`
  (`timeoutMs` default 60000, clamped 5000 to 120000; `minRoundsLeft` default 2, min 1; `message`
  max 1000 characters). Triggers at most once when a step ends without tool calls or `pause`, no
  dashboard has been accepted yet, remaining steps `>= minRoundsLeft`, and a tool marked the turn
  `drawable: true` (not cleared by a later `drawable: false`). Tightens the remaining deadline,
  mutes follow-up `text` events and stored reply text, lowers effort to `lightEffort` (when allowed
  for the model), and prompts once to render a dashboard; on acceptance, closes immediately and
  truncates the hidden reminder prompt from stored and returned history (keeping the written reply
  and accepted dashboard), or rolls back cleanly to the written reply on a text-only reply or any
  failure other than an outer caller abort.
- `preserveAcceptedDashboard` (`boolean`, default `false`): if at least one dashboard was already
  accepted in the turn and a later step fails with a recoverable error (`provider-unavailable`,
  `provider-rate-limit`, `provider-stream`, `network`, `too-long`, `too-many-rounds`, `token-limit`),
  truncates history to the last clean completed boundary (never past a `pause` stop), appends
  `"(dashboard rendered)"` to preserve role alternation, and finishes cleanly with `done`
  (`stopReason: 'end'`), preserving usage, transcript persistence and history records. `aborted`,
  `timeout`, `refusal`, `provider-auth`, `provider-rejected`, `context-full` and other
  non-recoverable errors always emit `error` and roll back.

Unknown tools and unparseable tool input become short error results the model can act on.

## tools.js

- `defineTool({ name, description, inputSchema, validate?, run })` checks the name
  (`^[A-Za-z0-9_-]{1,64}$`) and the schema, then returns the tool. `inputSchema` is lyra-gen's
  bounded JSON-schema subset; with a `validate(input)` hook it may be any object schema, sent to the
  provider as is, and `validate` owns input checking. `run` returns a JSON value, string, or a
  branded `LiveToolOutput` created by `toolOutput()`.
- `toolOutput({ output, result?, summary?, dashboard?, drawable? })` and `isToolOutput(value)`
  (exported from the root entry, `tools.js`, and `server.js`) wrap structured tool results using a
  private symbol brand so plain JSON objects containing `output`/`result`/`summary` keys never
  collide:
  - `output`: payload sent to the model in `tool-result` (subject to `maxToolOutputBytes`) and
    returned as `{"output": ...}` on direct `POST {base}/tools`.
  - `result`: optional browser-facing payload emitted on closing `tool` events (`state: 'done'`) up
    to **384 KiB** (never sent to the model, never emitted on error, never stored in history
    records, never substituted on direct `POST {base}/tools`). In `browserTransport`, explicit
    `result` overrides the 64 KiB implicit plain-tool fallback.
  - `summary`: optional short success summary emitted on `state: 'done'` (truncated to 200 UTF-16
    code units; omitted when absent or empty).
  - `dashboard`: optional `LiveToolDashboard` (`{ title, board, modelNote?, verdictTimeoutMs? }`)
    validated and emitted during `/chat` (and `browserTransport`) strictly before the tool's closing
    `tool` event using the tool's own `callId`, sharing the turn's monotonic revision gate with
    `render_dashboard`. Acceptance appends a model note (with optional `modelNote`) when the noted
    output fits within `maxToolOutputBytes`, and omits the note without failing the tool if
    appending it would exceed that limit. Envelope, validation, rejection, and timeout failures
    soft-fail without failing the data tool. Ignored on direct `POST {base}/tools`.
  - `drawable`: optional boolean hint indicating chart-worthy data.
- `runTool(tool, input, { signal, conversation, owner?, requestContext?, locale?, extensions?, direct? }, timeoutMs, onError?)` validates, runs under
  a timeout (default 15000, at most 300000) and never rejects: every failure is an `isError` result.
- `LiveToolError`: throw it when the message is written for the model (for example a repair list);
  it reaches the model up to **8000** characters, and the page, so keep secrets out of it. Messages
  from `validate` failures reach both up to **2000** characters. Any other thrown error becomes
  `tool failed`; the original goes only to `onError(error)`, in the handler to `onToolError`.
- `LiveToolContext` carries `signal`, `conversation`, `owner` (as named by `identify`; absent on a
  public `POST {base}/tools`), `requestContext` (validated client `context` JSON from the HTTP
  request, deep-cloned per tool invocation; never populated from model arguments), `locale`
  (canonicalized BCP 47 tag from the HTTP request), `extensions` (trusted opaque
  `LiveRequestExtensions` from middleware and/or `authorize`), and `direct` (`true` for direct
  `POST {base}/tools` or `runLiveTool()` calls, `false` during a `/chat` turn).
- `LiveRequestExtensions`, `createRequestExtensions(entries?)` and `isRequestExtensions(value)`
  (exported from the root entry and `server.js`) provide an immutable, opaque container keyed by
  `symbol | string` (`get`, `has`, `size`, `with`, `merge`). `toJSON()` returns `undefined` and
  `toString()` / `util.inspect()` return `LiveRequestExtensions(..)`.
- `remoteTool({ name, description, inputSchema, url, fetch?, maxResponseBytes? })` runs on your
  server: it posts `{ name, input }` to `url` (the handler's `POST {base}/tools`) and expects
  `{ output, isError? }`. Default response cap 262144 bytes.

- `requiresApproval` on a tool (`true` or `(args) => boolean`) asks a person before each call. The turn
  sends `approval-request`, waits for `approveTool({ turnId?, callId, name, args }, signal)` and sends
  `approval-decision`; anything but `true` denies the call. The tool runs with a copy of the arguments
  that were shown, made after its check, so a later change of the input or of `args` has no effect;
  arguments that `structuredClone()` cannot copy fail the call. `args` is any JSON value: a tool whose
  `validate` returns a string or `null` asks about exactly that, so check for an object before you read
  a field. Pass `approveTool` to the handler, the
  browser transport or the server transport. Without the handler's hook, the page answers with
  `POST {base}/approval-decision` and `{ turnId, callId, approved }`, before the tool timeout.

## mcp-tools.js

`mcpTools(client, options?)` lists the tools of a connected MCP client, page by page, and returns them as live tools.
Options: `allow`, `deny`, `prefix`, `requiresApproval`, `maxTools`, `maxOutputBytes` and `signal`.

## Dashboard tools (root entry)

From `@aceshooting/lyra-live`:

- `renderDashboardTool(catalog, { surfaceId, onDashboard, nextRevision, renderWith?, checkDashboard? })`: the
  `render_dashboard` tool, input `{ title, board }`, answered with lyra-gen's
  `describeDashboardInputOutcome()`. A rejected board returns lyra-gen's repair message; isolated
  defects and blocking layout warnings come back as non-error results asking for one more render.
  `nextRevision()` returns the revision the next shown board gets and is also called for boards that
  are not shown, so advance the counter in `onDashboard`, which only a shown board calls.
  `renderWith: { isolated?, warnings? }` also shows such a board (with lyra-gen isolation markers, or
  as laid out) and passes it to `onDashboard` with `provisional: true`. Optional `checkDashboard`
  runs before validation/emission (see `LiveDashboardChecker` below).
- `readElementDocsTool(catalog)`: the `read_element_docs` tool, input `{ element, query? }`
  (`element: 'overview'` lists the catalog roles).
- `buildLiveSystemPrompt(catalog, { preamble? })`: lyra-gen's `buildDashboardAgentPrompt()` rules plus
  the catalog prompt; `preamble` replaces the opening sentence.

The handler and the browser transport add both tools themselves; tool names `render_dashboard` and
`read_element_docs` are reserved.

## history.js

- `HistoryRecord`: one stored turn (`conversationId`, `mode` `byok` or `hosted`, provider, model,
  prompt, reply, dashboards, tool calls, usage and its source, `outcome`, `errorCode`, `costUsd`, `truncated`).
  Failed turns are stored with their prompt only; `truncated` is `true` when a part of the turn did not fit.
- `ConversationStore`: `append(record, { owner? })`, `list({ limit, offset, mode? }, scope?)`,
  `read(id, scope?)`, `export(id, scope?)` and `delete(id, scope?)`. `append` may throw
  `LiveHistoryConflictError` to refuse a record (the handler answers 409 `conflict`). List the
  conversation stored to last first, by your own clock: a browser-mode page sends `createdAt`.
  A store that takes too long counts as failed: after 10 seconds [behind the handler](#serverjs), after
  30 seconds in `browserTransport`.
  The package ships no database; the `init` server starter includes a JSON-file store.
- `LiveOwnerScope`: `{ owner }`, passed by a handler with an `identify` hook. Store the `owner` given
  to `append` with the conversation and treat every conversation of another owner as unknown;
  `owner: null` is a caller the hook did not name, who reaches only conversations without an owner.
  Without a scope a call covers every owner. Compare object owners by value. A store that ignores
  `scope` shows every caller everyone's conversations.
- `validateHistoryRecord(input, catalog)` bounds and normalizes an untrusted record (see
  [Security](security.md#conversations-and-history)); `createHistoryRecord()` adds an id and a
  timestamp.
- `httpConversationStore(baseUrl, { fetch?, credentials?, timeoutMs?, signal? })`: a store over the
  handler's `/history` routes. A 409 append rejects with `LiveHistoryConflictError`, and `read()` of a
  conversation the server does not know resolves with `[]`. Every request (`append`, `list`, `read`,
  `export` and `delete`) is aborted after 30 seconds, the transfer of the answer included. For long
  conversations over slow connections raise that: `httpConversationStore(url, { timeoutMs: 120_000 })`.

## server.js

`createLiveChatHandler(options)` returns `(request: Request, context?: LiveRequestContext) => Promise<Response>`.
Outer middleware may pass `{ extensions: createRequestExtensions(...) }` as the optional second
argument; any other second argument passed by a Fetch runtime (Deno, Bun, Workers, routers) is
ignored so runtime objects never fail requests or populate extensions. Required options:
`providers`, `catalog`, `authorize`; with a `store` or `transcripts` also `identify` or
`sharedHistory: true`.

| Option | Purpose |
| --- | --- |
| `providers` | id → `{ connector, models, label?, efforts?, defaultModel?, defaultEffort?, maxTokens?, preset?, baseUrl?, dataLeavesHost? }`; `models` is a list of ids (or `{ id, label, efforts?, tags? }`) or `'list'`. `defaultEffort` preselects the effort picker when efforts are advertised and supplies the server-side effort whenever `POST /chat` omits `effort`. It may be set even when `efforts` is empty (omitting `defaultEffort` from `/config` to keep the picker hidden while still sending that default effort to the provider); when `efforts` or static model `efforts` are non-empty, `defaultEffort` must name an offered effort. Optional `maxTokens` (1 to 64000; invalid or `<= 0` falls back) overrides `limits.maxTokens` for every call and retry of that provider. May be `{}` when `tools` is set: a tools-only server |
| `defaultProvider` | provider used when a request names none; default the first one with a usable id that lists its models or has a model with a usable id |
| `tools` | host tools for the model and for `POST {base}/tools` |
| `catalog`, `system`, `surfaceId` | dashboard catalog; system prompt (default `buildLiveSystemPrompt(catalog)`); view surface (default `live`) |
| `authorize(request, signal)` | runs before any body read; returns `true` or `{ ok: true, extensions? }` to admit (layering `extensions` on top of middleware extensions without mutating them), `{ ok: false, status: 403 }` to answer 403 `forbidden`, or `false` / `{ ok: false, status?: 401 }` to answer 401 `unauthorized`. Any other value fails closed as 401 `unauthorized` |
| `identify(request)` | names the caller after `authorize`, on every route but a public `/tools`; each caller then lists, reads, exports, deletes and continues only their own conversations (the `store` and `transcripts` get the owner as `scope`), and tools get `ctx.owner`; a throw is 401. The owner is a string (1 to 200 characters) or a JSON object (at most 2048 characters serialized, `LiveOwner`); anything else is unnamed. Required with a `store` or `transcripts`, unless `sharedHistory` is `true`. Return only what the hook verified: it also runs on public appends, which `authorize` does not check |
| `toolsAccess` | `'authorized'` (default) or `'public'`: whether `POST {base}/tools` needs `authorize`; public stays rate-limited as `tool` |
| `rateLimit(request, kind, signal)` | `kind` is `chat` (checked after body validation), `tool` or `history-append`; return a boolean or `{ ok, retryAfterMs?, remaining?, release? }`. `remaining` caps `done.turnsLeft`; `release()` runs once when the admitted work ends (a chat turn when its stream closes), for one-turn-per-session limits |
| `turnOptions(request, body)` | per-turn `{ serverTools?: false }` after validation, for example no web search for one user |
| `context(request, body)` | per-turn host text (at most 2048 bytes), for example today's date |
| `price(provider, model, usage)` | US-dollar cost, reported as `done.costUsd` and stored in records; synchronous throws and rejected promises are ignored |
| `onTurn(report)` | per-turn metrics (provider, model, usage, `ms`, `rounds`, `outcome`, `errorCode`, `costUsd`, `owner`, `refusalCategory`); never content or keys; synchronous throws and rejected promises are ignored |
| `onToolError(error, tool)` | the original error of a tool that failed without a `LiveToolError`, for your logs; the model and the page only get `tool failed`; synchronous throws and rejected promises are ignored |
| `dashboardValidation` | `'server'` (default) or `'client'` |
| `checkDashboard(ctx, signal)` | optional host check invoked before validating or emitting any candidate board (both `render_dashboard` and host-tool emitted dashboards) in server validation, client validation, and `browserTransport`. Receives `{ title, board, source, owner?, locale?, requestContext?, extensions?, conversation }` (`board` and `requestContext` cloned). Returns `{ ok: true }`, `{ ok: false, repair }`, or `{ ok: false, abort: true, code? }` (terminal `error` event). For `render_dashboard`, `{ ok: false, repair }` returns the repair text to the model as a guided error result; for a host-tool automatic board (`source.kind === 'host-tool'`), rejection is silent for the model — it soft-fails the automatic board and reports the rejection to `onToolError` without failing the data tool or sending `repair` to the model. Fails closed as terminal `'failed'` on throw, timeout (10 s), or malformed return |
| `reasoning` | `'off'` (default), `'titles'` or `'summary'`: streams the model's reasoning as `reasoning` events, at most 32,768 characters per turn; [what each provider offers](../README.md#show-the-models-reasoning) and where its text is kept |
| `renderWith` | server validation: `{ isolated?, warnings? }` shows boards with isolated components or layout advice as `provisional` while asking the model for a fix |
| `transcripts` | a `LiveTranscriptStore` (`load(id, scope?)`, `save(id, transcript, scope?)`); makes the handler stateful. A new conversation is saved empty before its first turn, so a turn that fails or is stopped can be sent again |
| `store` | a `ConversationStore`; enables the history routes |
| `sharedHistory` | `true` states that every admitted caller may list, read, export, delete and continue all conversations. A handler with a `store` or `transcripts` and neither this nor `identify` throws a `TypeError` at start; it has no effect with `identify` |
| `historyAppend` | `'authorized'` (default) or `'public'`: whether `POST {base}/history` needs `authorize`; public stays rate-limited as `history-append` |
| `allowedOrigins` | origins allowed to call; others get 403 |
| `basePath` | route prefix, for example `/api/live` |
| `limits` | `LiveLimits` plus `maxBodyBytes` (default 262144, 1024 to 4194304), `maxMessages` (history messages per request; default `min(maxTurns × 2 × maxRounds, 1200)`, 120 with defaults, at most 1200; over it 400 `conversation-full`), `timeoutMs` (default 120000, 1000 to 600000), `maxContextBytes` (default 4096, at most `maxBodyBytes`; over it 413 `context-too-large`), `directToolTimeoutMs` (direct `POST {base}/tools` timeout; inherits `toolTimeoutMs`, 1 to 300000; advertised in `/config` `limits` when set or when `toolTimeoutMs > 60000`), `dashboardVerdictTimeoutMs` (client verdict wait; inherits `max(50, min(toolTimeoutMs, 60000) - 100)`, 50 to 60000; `render_dashboard` runs under at least `dashboardVerdictTimeoutMs + 100`), and `maxDirectToolOutputBytes` (direct `POST {base}/tools` serialized output ceiling; inherits `maxToolOutputBytes`, 1024 to 2097152) |
| `turnEndings` | optional `LiveTurnEndings` (`wrapUp`, `drawReminder`, `preserveAcceptedDashboard`), all disabled by default |

Routes under `basePath`: `GET /config`, `POST /chat` (NDJSON stream), `POST /tools`,
`POST /dashboard-result` (client validation only), `GET` and `POST /history`,
`GET` and `DELETE /history/:id`, `GET /history/:id/export`. Gate order: route (404), method (405),
origin (403), `x-lyra-live: 1` on `DELETE` (403), `authorize` (401), `identify` (401 on a throw),
`rateLimit` (429), content type (415), bounded body (413), validation (400); on `POST /chat` the rate
limit runs after validation. `done` carries `turnsLeft` (the least of the conversation's remaining
turns, the turns that fit under `maxMessages` and the limiter's `remaining`; 0 when the history no
longer fits in a request of `maxBodyBytes`) and, with a `store`,
`saved` (whether the turn's record was stored, written before `done`). A turn whose `done` would not
fit in one 512 KiB line ends with the error `too-large`. A browser-mode append naming a hosted
conversation answers 409 `conflict`. While a turn is silent the stream carries an empty line every
15 seconds, so proxies keep it open. A model list of `'list'` is refreshed after 10 minutes; when that
fails the last good one stays for another minute. A provider that does not list its models within 10
seconds counts as unavailable and is asked again 10 seconds later. `onTurn` and stored records of a
failed or stopped turn carry the usage and cost it caused until then, marked `estimated`. Request and
event shapes are in [the protocol](protocol.md).

Each call a chat turn makes to `transcripts` or `store` has 10 seconds, and so have all calls of one
history request together, and each host request hook (`authorize`, `identify`, `rateLimit`,
`turnOptions` and `context`). A hook or store that takes longer is treated like one that throws:
`authorize` and `identify` answer 401 `unauthorized`, `rateLimit` answers 429 `rate-limited` (and
releases any slot that resolves late), `turnOptions` and `context` answer 500 `failed` and release
the rate-limit slot, and a connector that ignores its abort signal ends at `limits.timeoutMs` with
the stream error `timeout` and releases the slot. When `load` or a
history route fails, the request answers 500 `failed`. When the `save` at the end of a turn fails, the
turn ends with the error `failed`. When the empty one before a first turn fails, the turn goes on with
the rest of its `timeoutMs`, under another conversation id than your `context` and `turnOptions` hooks
saw: an empty save that arrives late then replaces nothing. When `append` fails, the turn ends with
`done` and `saved: false`. A reader who stops the turn or leaves does not shorten the wait. The handler
cannot cancel a call it no longer waits for, so give your database calls a shorter limit: until a late
call ends, its conversation takes no other turn.

With `transcripts`, a conversation takes one turn at a time, as two would each save over the other's
exchange. A second turn, or a `DELETE` of the conversation, waits up to 2 seconds for the running one and
is then 429 `rate-limited` with `retry-after: 2`; nothing of it was run or counted. This covers one
handler. When several processes share a store, send the requests of a conversation to the same one, or
let `save` reject a transcript that does not continue the stored one.

- `toNodeListener(handler, { origin?, extensions? })` adapts the handler to `node:http`:
  `createServer(toNodeListener(handler))`. It streams the body in and out with backpressure, aborts
  `request.signal` when the client disconnects and answers 500 `failed` if the handler throws.
  Optional `extensions(req)` extracts trusted server-side extensions (`LiveRequestExtensions`,
  `Map<symbol | string, unknown>`, or plain object) from each incoming Node request, converts them
  with `createRequestExtensions()` (returning 500 `failed` on an invalid shape), and passes them to
  `handler(request, { extensions })`.
- `livePeerAddress(request)` returns the socket address of a request built by `toNodeListener`, for
  `authorize`, `identify` or `rateLimit`; `liveRequestHost(request)` returns its `Host` header;
  `liveRequestExtensions(request)` returns the `LiveRequestExtensions` attached by middleware and/or
  `authorize` (updated after `authorize` resolves, so `identify`, `rateLimit`, `turnOptions` and
  `context` see the merged extensions).

Also exported: `LIVE_PROTOCOL` (`'lyra-live/1'`), `LiveRequestExtensions`,
`createRequestExtensions`, `isRequestExtensions`, `encodeNdjson` and `readNdjson`.

In the Rust server crate (`packages/lyra-live/server-rust/`):

- `ProviderConfig::max_tokens` (and builder `.max_tokens(u32)`) sets an optional per-provider
  output-token cap (1 to 64000; `0` falls back to `Limits::max_tokens`), applied to every model call
  and retry for that provider.
- `Host::authorize(&self, request: &RequestInfo) -> AuthVerdict` returns `AuthVerdict::Allow`,
  `AuthVerdict::AllowWith(RequestExtensions)` (or `AuthVerdict::allow_with(...)`),
  `AuthVerdict::Unauthorized` (401 `unauthorized`), or `AuthVerdict::Forbidden` (403 `forbidden`).
- `RequestExtensions` (`Arc`-backed, opaque `Debug` printing `RequestExtensions(..)`, `get::<T>()`,
  `contains::<T>()`, `merge()`, `RequestExtensions::builder()` / `RequestExtensionsBuilder::insert()`)
  captures Axum `parts.extensions` on `LiveServer::handle()` and layers `AuthVerdict::AllowWith` on
  top without mutating middleware extensions. Both `RequestInfo` and `ToolContext` expose
  `extensions` and `.extension::<T>()`.
- `Tool::run(&self, input: Json, ctx: ToolContext) -> BoxFuture<'_, Result<ToolOutput, ToolError>>`
  returns `ToolOutput` (`ToolOutput::new(Json)`, `ToolOutput::text(...)`, `From<Json|String|&str>`,
  `.with_result(Json)`, `.with_summary(...)`, `.with_dashboard(ToolDashboard)`, `.with_drawable(bool)`).
  `ToolDashboard::new(title, board)` supports `.with_model_note(...)` and `.with_verdict_timeout(...)`.
  When an automatic host-tool board is accepted, the acceptance note is appended to the tool's model
  output only if the noted output fits within `max_tool_output_bytes`, and is omitted without
  failing the tool otherwise.
- `Host::check_dashboard(&self, ctx: &DashboardCheckContext<'_>) -> DashboardCheck` checks every
  candidate board (`DashboardSource::RenderTool` or `DashboardSource::HostTool(&str)`) before
  client emission, returning `DashboardCheck::Accept`, `DashboardCheck::Reject(String)`, or
  `DashboardCheck::Abort(ErrorCode)`. For `DashboardSource::RenderTool`, `Reject(msg)` returns the
  repair text to the model as a guided error result; for `DashboardSource::HostTool`, rejection is
  silent for the model — it soft-fails the automatic board and reports the message to
  `Host::on_tool_error` without failing the data tool or sending the repair text to the model.
  Default: `DashboardCheck::Accept`.
- `Limits` exposes configurable ceilings (`max_rounds` 1..=24, `tool_timeout` 1 ms..=300 s,
  `direct_tool_timeout` 1 ms..=300 s, `dashboard_verdict_timeout` 50 ms..=60 s,
  `max_tool_calls_per_turn` 1..=256, `max_turn_input_tokens` 1..=10_000_000,
  `max_turn_output_tokens` 1..=500_000, `max_direct_tool_output_bytes` 1024..=2_097_152) with
  unchanged defaults and auto-computed `max_messages` clamped to 1200. `ProviderConfig::default_effort`
  works both with advertised picker efforts and with empty `efforts` (hidden picker) to supply the
  turn effort whenever `POST /chat` omits `effort`.
- `LiveServerBuilder::turn_endings(TurnEndings)` configures opt-in `WrapUpConfig`,
  `DrawReminderConfig` (triggered only when a tool marked `ToolOutput::with_drawable(true)` and no
  later tool cleared it), and `preserve_accepted_dashboard`.
- Parallel dashboard candidate submissions within one turn share a single deadline covering both
  gate acquisition and verdict wait so queued host-tool boards never stack `N × verdict_timeout`.

## transports.js

The contract between the element and whatever answers a turn: `LiveTransport` has a `mode`, an
optional `config(signal, provider?)` (the `/config` shape; `provider` is the user's current choice,
and the browser transport lists a self-hosted preset's models only for it, so an idle local server is
never contacted) and `send(request, signal)`, which yields the turn's events and never throws. `request.conversationId` is absent for a stateful server until its `start`
event supplied one. Each transport also has its own subpath (`scripted-transport.js`,
`server-transport.js`, `browser-transport.js`, `key-storage.js`), so a page loads only the one it uses.
The browser and server transports take `catalog` as a catalog or as a function that loads one, called
with the first turn that needs it.

- `scriptedTransport({ tree, catalog, step, label?, thinkMs?, surfaceId?, controls?, controlsOnNavigate? })`
  wraps lyra-gen's scripted conversation. A turn picks a choice by the request's
  `choiceId`, which the element sends for a pressed chip, or by a prompt with its label or id; `choices()`,
  `canGoBack()`, `back()`, `restart()` and `setControls()` drive it outside turns. The element
  wires `back()` and `restart()` to its Back and Start over buttons and binds `conversation` to
  its canvas with lyra-gen's `connectScriptedConversation`, so focus returns to the matching
  choice chip after each navigation renders. A custom scripted transport needs only `choices()`;
  the buttons appear when it also has `back()` (and `restart()` for Start over). `step` may return
  `view: null` for an empty step (choices over an empty canvas); choosing it, Back and Start over then empty
  the canvas and focus the first choice, and the next step must return a full view, not a patch.
- `browserTransport({ keys, catalog, presets?, baseUrls?, anthropicVersion?, openai?, tools?, system?, history?, limits?, turnEndings?, reasoning?, price?, onToolError?, approveTool?, checkDashboard?, surfaceId?, fetch? })`
  runs the loop in the page. Default presets: `anthropic`, `openai`, `mistral`, `gemini` (`deepseek`
  and `kimi` are excluded because their APIs do not send browser CORS headers; use them in server mode
  or behind a proxy). A hosted
  provider without a stored key fails with `provider-auth`. A provider that refuses to list its
  models, or takes longer than 10 seconds, gets that code as `modelsError` in the config. A `context`
  over 2 KiB fails the turn with `context-too-large` before anything is sent. The finished event of a
  plain non-built-in tool that succeeded carries its `result` up to 64 KiB of JSON; an explicit
  `toolOutput({ result })` overrides that fallback (capped at 384 KiB). Host tools may also attach a
  `dashboard` via `toolOutput({ dashboard })`, checked by `checkDashboard` and sharing the turn's
  revision gate with `render_dashboard`. A tool that throws anything but a
  `LiveToolError` only reports `tool failed`, and `onToolError(error, tool)` receives the original. A
  store that fails after `done`, or takes longer than 30 seconds, yields a trailing `status` event
  `history-failed` (`history-conflict` for a `LiveHistoryConflictError`). `reasoning` is the option of
  `createLiveChatHandler`.
- `serverTransport({ url, fetch?, credentials?, catalog?, surfaceId?, maxLineBytes? })` talks to a
  `lyra-live/1` server; `credentials` defaults to `same-origin`. HTTP `403 {"error":"forbidden"}`
  yields `forbidden` (and `config()` rejects with `LiveTransportError('forbidden', 403)`); HTTP 401
  and HTTP 403 without a readable `{"error":"forbidden"}` body yield `unauthorized` (`config()`
  rejects with `LiveTransportError`, as it does with `failed` for a server whose `/config` names
  another protocol). The config keeps each
  provider's `defaultModel` and `defaultEffort`, model `tags`, `limits.maxContextBytes` and
  `limits.directToolTimeoutMs`, and may
  list no provider (a tools-only server). A `context` over `maxContextBytes` (default 4096) fails the
  turn with `context-too-large` before anything is sent. `<lr-live-chat>.runTool()` aligns its
  client-side direct-tool wait to `min(305000, max(65000, (directToolTimeoutMs ?? 60000) + 5000))`
  and reads direct-tool responses carrying outputs up to 2 MiB (plus 1 KiB JSON-envelope headroom).
- `createKeyStorage({ namespace?, session?, local? })`: `get`, `set(provider, key, remember)`,
  `remembered` and `forget`.

The element builds the browser and server transports itself; pass `transport` only for scripted
mode or a custom transport.

## open-data.js

`openDataTools({ fetch?, timeoutMs?, now? })` returns keyless example tools: `get_crypto_prices`
(CoinGecko), `get_fao_agriculture` (Our World in Data), `get_football` (OpenLigaDB),
`get_weather_forecast` and `get_weather_history` (Open-Meteo) and `get_world_bank_indicator`.
Prices and agriculture have at most 70 points per series, a forecast at most 47 days (31 past and 16
ahead), and daily weather history at most 93 days (a start and an end up to 92 days apart); weekly and
monthly history has every period asked for. They run on the server (the providers' APIs do
not all allow browser calls); browser mode reaches them through `remoteTool`. `safeJsonFetch()`
is the guarded fetch they use, and `OPEN_DATA_HOSTS` its allowlist.

## protocol.js

Network-free checks for `lyra-live/1`, usable in Node or a browser:

- `PROTOCOL_SCHEMA_KINDS`: the schema files in the package's `protocol/` directory.
- `validateProtocolValue(kind, value, schemas)`: errors for one value against one schema.
- `protocolSchemaErrors(schemas)`: checks that a schema set uses only the supported keywords.
- `protocolStreamErrors(events, validation)`: ordering errors in a chat stream.

You pass the schemas in (read them from `node_modules/@aceshooting/lyra-live/protocol/`), so the
module never touches the file system or the network.

## The element

`live-chat.js` registers `<lr-live-chat>` and its chat chrome; `live-chat.class.js` exports
`LyraLiveChatElement` without registering. Everything else loads on first use, holding its place
meanwhile (a reserved box or a working indicator): the top bar's icon buttons and tooltips, the mode
switch when two modes are offered, the
composer's pickers once the configuration offers a choice, the settings dialog when Settings first
opens (or a key is missing), the history and
sign-in dialogs when first needed (sign-in content shows in place until its dialog loads), the reasoning panel with the first reasoning a provider sends, Export with
the first dashboard or data, lyra-gen's saved-dashboard validator on the first Save dashboard and the
provider connectors on the first browser-mode request. The first question starts loading `lr-gen-view`,
the tool step list, `liveDashboardCatalog` (with no `catalog` set) and, when `/config` declares
`dashboardValidation: 'client'`, the dashboard validator, so they are ready when the first dashboard
arrives. Members, events, slots and parts are listed in the
[README](../README.md#the-element) and in `custom-elements.json`.

## localization.js

`LYRA_LIVE_STRINGS` holds the English defaults and `LIVE_ERROR_KEYS` maps each `LiveErrorCode` to its
message key. Keys with placeholders: `liveToolSteps` (`{tools}`), `liveMetrics` (`{ms}`, an
already formatted number), `liveTurnsLeft` (`{count}`, likewise), `liveUsage` (`{input}`, `{output}`), `liveToolStatus` (`{tool}`),
`liveDashboardReady` (`{title}`), `liveKeyNotice` and `liveProviderDataNotice` (`{provider}`). Translations ship in `@aceshooting/lyra-translations`.

## testing.js

Network-free test doubles; no keys involved.

- `openAiResponsesTextStream(text)` and `openAiResponsesToolStream(name, args)` build SSE bodies
  for the native OpenAI preset. Use `openAiTextStream(text)` and `openAiToolStream(name, args)`
  for Chat Completions.
- `anthropicTextStream`,
  `anthropicToolStream`, `geminiTextStream`, `geminiToolStream`: SSE bodies in each provider's shape.
- `ndjsonBody(events)`: a `lyra-live/1` chat body for server-transport tests.
- `sseResponse(body, status?)`: a `Response` served in small chunks, so events split across reads.
- `fakeProviderFetch(routes, requests?)`: a `fetch` answering by longest URL prefix (404 otherwise)
  and recording each request in `.requests`; pass it as a connector's or transport's `fetch`.

In Playwright:

```ts
await page.route('**/v1/responses', route => route.fulfill({
  status: 200,
  headers: { 'content-type': 'text/event-stream' },
  body: openAiResponsesTextStream('Hello'),
}));
```

## sse.js

`parseSse(stream, { maxEventBytes?, signal? })` is the bounded Server-Sent Events parser the connectors
use. `maxEventBytes` is 1 MiB by default and at most 16 MiB; a larger value counts as 16 MiB. It bounds
each event with all its lines, and also everything between two events with data: comments, blank lines
and events without data count together. More raises `SseLimitError`. A payload over 16 MiB must be sent
as several events.
