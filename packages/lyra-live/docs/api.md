# API reference

One section per entry point of `@aceshooting/lyra-live`. Every export carries JSDoc in its `.d.ts`
file; this page is the map, with the defaults and limits a host most often needs. Import from the
subpath named in each heading (for example `@aceshooting/lyra-live/providers.js`).

## types.js

Provider-neutral contracts shared by everything else: `LiveMessage` (role `user`, `assistant` or
`tool`, with `text`, `tool-call`, `tool-result` and opaque `provider` parts), `LiveUsage`,
`LiveEffort` (`low` to `max`), the closed `LiveErrorCode` union, and `LiveWireEvent`, the events a
transport delivers for one turn (`start`, `text`, `status`, `tool`, `dashboard`,
`dashboard-candidate`, then exactly one `done` or `error`). `addUsage()` sums two usage records.

## providers.js

The single entry point for provider I/O.

- `createConnector(preset, { apiKey?, anthropicVersion?, browser?, baseUrl?, fetch? })` builds the
  connector a preset describes. Throws a `TypeError` for a missing key (hosted presets), a missing
  `anthropicVersion`, a missing or non-http base URL, or an unknown preset.
- `providerPresets`: `anthropic`, `openai`, `mistral`, `ovh`, `gemini` (native), `gemini-openai`,
  `ollama` (`http://localhost:11434/v1`), `vllm` (`http://localhost:8000/v1`) and `custom` (any
  OpenAI-compatible base URL). Each preset gives its label, base URL, connector kind, key URL,
  whether it is self-hosted (key optional) and `dataLeavesHost`.
- `resolvePreset(preset, baseUrl?)` points a preset at another base URL and recomputes
  `dataLeavesHost`; `isLoopbackUrl(url)` is the loopback test it uses.
- `createAnthropicConnector({ apiKey, version, baseUrl?, browser?, serverTools?, betas?, extraBody?, fetch? })`:
  Messages API streaming. `version` (the `anthropic-version` header) is required; the package never
  picks one. With an effort, requests use adaptive thinking and `output_config.effort`, never a
  thinking token budget. Prompt caching is automatic, with a 1-hour breakpoint on the system
  prompt. `serverTools` adds provider-run web search and fetch; `extraBody(model)` adds request
  fields but never replaces `model`, `messages`, `system`, `tools` or `stream`.
- `createOpenAiCompatibleConnector({ provider, apiKey, baseUrl, includeUsage?, effortParam?, maxTokensParam?, fetch? })`:
  Chat Completions streaming for OpenAI, Mistral, OVHcloud, Gemini's compatibility endpoint and
  self-hosted servers. The stream reader tolerates missing tool-call `index`/`id`, whole calls in one
  chunk and missing usage (reported as estimated). An empty key omits `Authorization`.
- `createGeminiConnector({ apiKey, baseUrl?, fetch? })`: the native `streamGenerateContent` API,
  key in the `x-goog-api-key` header only, with thought signatures replayed.
- `toAnthropicMessages`, `toOpenAiMessages` and `toGeminiContents` show how neutral history maps onto
  each API.

A connector (`LiveConnector`) has `provider`, `stream(request, signal)` and optionally
`listModels(signal)`. Every failure is a `LiveProviderError` whose message names only a code and an
HTTP status.

## loop.js

`runAgentTurn(options)` runs one user turn and never rejects. Required: `connector`, `model`,
`system`, `history`, `prompt`, `tools`, `signal`, `onEvent`. Optional: `effort`, `viewContext`
(untrusted view state), `locale`, `context` (host text, at most 2048 bytes), `limits`,
`usageSource` and `price(provider, model, usage)`. It returns
`{ ok, history, usage, stopReason, error?, costUsd? }`; on failure or abort `history` is the input
history unchanged, so a half exchange is never stored.

`LiveLimits` (resolved by `clampLimits()`; out-of-range values use the default, larger ones clamp):

| Limit | Default | Cap | Over it |
| --- | --- | --- | --- |
| `maxRounds` (model calls per turn) | 6 | 12 | `too-many-rounds` |
| `maxToolCallsPerRound` | 8 | 32 | extra calls get an error result |
| `toolTimeoutMs` | 15000 | 60000 | error result to the model |
| `maxTokens` (output per call) | 16000 | 64000 | `too-long` |
| `maxPromptChars` | 4000 | 16000 | `request` |
| `maxTurns` (user turns per conversation) | 10 | 50 | `conversation-full` |
| `maxServerToolUses` (per turn) | 6 | 50 | `search-limit` |

Unknown tools and unparseable tool input become short error results the model can act on.

## tools.js

- `defineTool({ name, description, inputSchema, validate?, run })` checks the name
  (`^[A-Za-z0-9_-]{1,64}$`) and the schema, then returns the tool. `inputSchema` is lyra-gen's
  bounded JSON-schema subset; with a `validate(input)` hook it may be any object schema, sent to the
  provider as is, and `validate` owns input checking.
- `runTool(tool, input, { signal, conversation }, timeoutMs)` validates, runs under a timeout
  (default 15000, at most 60000) and never rejects: every failure is an `isError` result.
- `LiveToolError`: throw it when the message is written for the model (for example a repair list);
  it reaches the model up to **8000** characters. Messages from `validate` failures reach it up to
  **2000** characters; any other thrown error is cut to **500**.
- `remoteTool({ name, description, inputSchema, url, fetch?, maxResponseBytes? })` runs on your
  server: it posts `{ name, input }` to `url` (the handler's `POST {base}/tools`) and expects
  `{ output, isError? }`. Default response cap 262144 bytes.

## Dashboard tools (root entry)

From `@aceshooting/lyra-live`:

- `renderDashboardTool(catalog, { surfaceId, onDashboard, nextRevision })`: the `render_dashboard`
  tool, input `{ title, board }`. A rejected board returns lyra-gen's repair message; isolated
  defects come back as non-error results asking for one more render. Only an accepted board calls
  `onDashboard`.
- `readElementDocsTool(catalog)`: the `read_element_docs` tool, input `{ element, query? }`
  (`element: 'overview'` lists the catalog roles).
- `buildLiveSystemPrompt(catalog, { preamble? })`: lyra-gen's `buildDashboardAgentPrompt()` rules plus
  the catalog prompt; `preamble` replaces the opening sentence.

The handler and the browser transport add both tools themselves; tool names `render_dashboard` and
`read_element_docs` are reserved.

## history.js

- `HistoryRecord`: one stored turn (`conversationId`, `mode` `byok` or `hosted`, provider, model,
  prompt, reply, dashboards, tool calls, usage and its source, `outcome`, `errorCode`, `costUsd`).
  Failed turns are stored with their prompt only.
- `ConversationStore`: `append`, `list({ limit, offset, mode? })`, `read`, `export` and `delete`.
  The package ships no database; the `init` server starter includes a JSON-file store.
- `validateHistoryRecord(input, catalog)` bounds and normalizes an untrusted record (see
  [Security](security.md#conversations-and-history)); `createHistoryRecord()` adds an id and a
  timestamp.
- `httpConversationStore(baseUrl, { fetch? })`: a store over the handler's `/history` routes.

## server.js

`createLiveChatHandler(options)` returns `(request: Request) => Promise<Response>`. Required:
`providers`, `catalog`, `authorize`.

| Option | Purpose |
| --- | --- |
| `providers` | id → `{ connector, models, label?, efforts?, preset?, baseUrl?, dataLeavesHost? }`; `models` is a list of ids (or `{ id, label, efforts }`) or `'list'` |
| `defaultProvider` | provider used when a request names none; default the first |
| `tools` | host tools for the model and for `POST {base}/tools` |
| `catalog`, `system`, `surfaceId` | dashboard catalog; system prompt (default `buildLiveSystemPrompt(catalog)`); view surface (default `live`) |
| `authorize(request, signal)` | runs before any body read; only `true` admits |
| `rateLimit(request, kind, signal)` | `kind` is `chat`, `tool` or `history-append`; return a boolean or `{ ok, retryAfterMs?, remaining? }` (`remaining` becomes `done.turnsLeft`) |
| `context(request, body)` | per-turn host text (at most 2048 bytes), for example today's date |
| `price(provider, model, usage)` | US-dollar cost, reported as `done.costUsd` and stored in records |
| `onTurn(report)` | per-turn metrics (provider, model, usage, `ms`, `rounds`, `outcome`, `errorCode`, `costUsd`); never content or keys |
| `dashboardValidation` | `'server'` (default) or `'client'` |
| `transcripts` | a `LiveTranscriptStore` (`load`, `save`); makes the handler stateful |
| `store` | a `ConversationStore`; enables the history routes |
| `historyAppend` | `'public'` (default, rate-limited only) or `'authorized'` |
| `allowedOrigins` | origins allowed to call; others get 403 |
| `basePath` | route prefix, for example `/api/live` |
| `limits` | `LiveLimits` plus `maxBodyBytes` (default 262144, 1024 to 4194304), `maxMessages` (default 40, at most 200) and `timeoutMs` (default 120000, 1000 to 600000) |

Routes under `basePath`: `GET /config`, `POST /chat` (NDJSON stream), `POST /tools`,
`POST /dashboard-result` (client validation only), `GET` and `POST /history`,
`GET` and `DELETE /history/:id`, `GET /history/:id/export`. Gate order: route (404), method (405),
origin (403), `x-lyra-live: 1` on `DELETE` (403), `authorize` (401), `rateLimit` (429), content type
(415), bounded body (413), validation (400). Request and event shapes are in
[the protocol](protocol.md).

Also exported: `LIVE_PROTOCOL` (`'lyra-live/1'`), `encodeNdjson` and `readNdjson`.

## transports.js

The contract between the element and whatever answers a turn: `LiveTransport` has a `mode`, an
optional `config(signal)` (the `/config` shape) and `send(request, signal)`, which yields the turn's
events and never throws.

- `scriptedTransport({ tree, catalog, step, label?, thinkMs?, surfaceId?, controls?, controlsOnNavigate? })`
  wraps lyra-gen's scripted conversation. A prompt picks a choice by label or id; `choices()`,
  `canGoBack()`, `back()`, `restart()` and `setControls()` drive it outside turns.
- `browserTransport({ keys, catalog, presets?, baseUrls?, anthropicVersion?, tools?, system?, history?, limits?, price?, surfaceId?, fetch? })`
  runs the loop in the page. Default presets: `anthropic`, `openai`, `mistral`, `gemini`. A hosted
  provider without a stored key fails with `provider-auth`.
- `serverTransport({ url, fetch?, credentials?, catalog?, surfaceId?, maxLineBytes? })` talks to a
  `lyra-live/1` server; `credentials` defaults to `same-origin`. HTTP 401 or 403 yields
  `unauthorized`; `config()` then rejects with a `LiveTransportError`.
- `createKeyStorage({ namespace?, session?, local? })`: `get`, `set(provider, key, remember)`,
  `remembered` and `forget`.

The element builds the browser and server transports itself; pass `transport` only for scripted
mode or a custom transport.

## open-data.js

`openDataTools({ fetch?, timeoutMs?, now? })` returns keyless example tools: `get_crypto_prices`
(CoinGecko), `get_fao_agriculture` (Our World in Data), `get_football` (OpenLigaDB),
`get_weather_forecast` and `get_weather_history` (Open-Meteo) and `get_world_bank_indicator`.
Outputs are trimmed to at most 70 points per series. They run on the server (the providers' APIs do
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

`live-chat.js` registers `<lr-live-chat>` and the elements it renders; `live-chat.class.js` exports
`LyraLiveChatElement` without registering. Members, events, slots and parts are listed in the
[README](../README.md#the-element) and in `custom-elements.json`.

## localization.js

`LYRA_LIVE_STRINGS` holds the English defaults and `LIVE_ERROR_KEYS` maps each `LiveErrorCode` to its
message key. Translations ship in `@aceshooting/lyra-translations`.

## sse.js

`parseSse(stream, options)` is the bounded Server-Sent Events parser the connectors use; an event
over the byte ceiling raises `SseLimitError`.
