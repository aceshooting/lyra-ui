# Changelog

## 0.3.0

### Minor Changes

- aaf702e: `<lr-live-chat>` starts lighter: the dashboard view, the default catalog and the tool step list load with the first question instead of with the page, and each control loads when it is first shown.

  `browserTransport()` and `serverTransport()` accept `catalog` as a function that loads it (new type `LiveCatalogSource`), called with the first turn that needs it.
- aaf702e: More reliable turns with every provider.

  - Dashboards and tools work with Gemini 3 through its OpenAI-compatible address: the thought signature it attaches to a tool call is kept and sent back.
  - Tool-call ids are unique within a conversation, and an id that the next provider would refuse is renamed. `createOpenAiCompatibleConnector()` accepts `strictCallIds` for servers that take only nine letters or digits, as Mistral does; it is on for the provider `mistral` and for `mistral.ai` addresses.
  - A reply that reaches the output limit is kept and marked as cut (new string `liveReplyCut`); the turn ends with `stopReason: 'max-tokens'`. A reply cut before it had any text, or inside a tool call, still fails with `too-long`.
  - `usage` and `costUsd` of a failed or stopped turn cover every model call it made, marked `estimated` when the last one did not finish. Connectors of your own should emit `usage` as soon as the provider reports the input tokens, and again when it grows: the last event counts.

### Patch Changes

- 35ab860: `<lr-live-chat>` calls the area beside the conversation "Live Dashboard" instead of "Data canvas", in all languages. The string key `liveCanvas` and the parts keep their names.
- aaf702e: A provider that does not answer no longer holds up the page: the server waits at most 10 seconds for a model list, counts the provider as unavailable until then, and asks it again 10 seconds later.
- 94cbac2: A conversation store that does not answer no longer holds up a reply or a history request. A call that takes too long now counts as failed:

  - `store` and `transcripts` of `createLiveChatHandler()` have 10 seconds. The handler cannot cancel a call, so give your database calls a shorter limit. When the empty first save of a new conversation fails, the turn goes on under another conversation id, so that save cannot replace the finished conversation when it arrives late.
  - An append to the `history` of `browserTransport()` has 30 seconds. The turn then ends with the status `history-failed`, and the next turn is stored again. `httpConversationStore().append()` aborts its request at that point and rejects.

## 0.2.0

### Minor Changes

- b7225f1: `<lr-live-chat>` gets a new layout. One top bar spans the element: Back and Start over (scripted mode) and the segmented mode switch at its start; icon buttons with localized names and tooltips for New conversation, Save dashboard, Export data, Settings (browser mode) and History at its end. Scripted choices, example prompts and quick tools are suggestion chips at the end of the transcript. The composer is one rounded card: the textarea, compact provider, model and effort selects, and a round Send button, with the "sent to {provider}" note as a muted line under it. In browser mode Settings opens a dialog with the API key; the dialog opens on its own once when a key is missing, and the button stands out until one is saved. The look is rounded by default (tinted user bubbles, neutral reply bubbles with their tool steps and usage inside, soft tool-step and table cards; `--lr-live-chat-assistant-bubble-bg` sets the reply fill, `transparent` unboxes replies), with `--lr-live-chat-radius`, `--lr-live-chat-bubble-radius` and `--lr-live-chat-composer-radius` to override the corners; the pane divider is a hairline. Tabular tool results format numeric columns for the element's locale with aligned decimals, right-aligned, captioned with the tool label when there is one. Sign-in is now a modal dialog around the `auth` slot that blocks the chat: Cancel switches to scripted mode when `modes` offers it, otherwise it keeps the composer disabled with a Sign in button to reopen the dialog. Save dashboard fires the cancelable `lr-live-save` event (`title`, `view`) and by default downloads the dashboard as Lyra Gen's saved-dashboard JSON. New parts: `header`, `modes`, `more`, `settings-dialog`, `settings`, `notices`, `pickers`, `data-note`, `auth-dialog`, `auth-prompt` and `save`.

  Browser mode no longer contacts a self-hosted provider (Ollama, vLLM) until it is selected: `LiveTransport.config` takes the selected provider as an optional second argument, and the browser transport lists a local preset's models only for it. Example and choice chips wrap to at most two lines with rounded corners instead of a full pill. The top bar gains a `header-start` slot for a title or logo, and below 32rem it stays one row: short mode labels and a More menu (new `more` part) for Save, Export and History. Every user message and reply gets a Copy button (revealed on hover or keyboard focus, always shown without hover) that copies its plain text. In a right-to-left page, message bodies and suggestion chips follow their own text direction, so English text keeps its punctuation in place; the key dialog opens with focus on the API key field.
- 350b7ee: `<lr-live-chat>` is more reliable over long conversations. A second dashboard now replaces the first one with stateless servers, after a mode switch and from `toolResultView`; streamed text no longer restarts a dashboard's render. Stop, New conversation, a mode switch and removing the element also end a question that still waits for the configuration, and running tools; a double press sends one question. Typed text and copied messages no longer bubble out of the element, so ordinary listeners on the page receive neither a key nor a question. Changing `mode`, or the `transport` or `endpoint` in use, starts a new conversation. In browser mode `lr-live-tool` and `toolResultView` receive the `result` of tools the model called (up to 64 KiB), `requestContext` is limited to 2 KiB before sending, and a provider that cannot list its models shows why (`modelsError` in the transport configuration). Try again sends the prompt as edited; a full conversation offers New conversation instead. Keyboard focus moves on when a used control disappears, and screen readers hear each finished reply. A server whose `/config` names another protocol is refused, and a stateful server's conversation id is kept only once its first turn finished.
- 317d604: `createLiveChatHandler()` keeps callers apart and fails more predictably; the Rust reference server follows the same rules.

  - With an `identify` hook each caller lists, reads, exports, deletes and continues only their own conversations. Stores receive the caller as `scope` (`LiveOwnerScope`), which a store of your own must honor, and tools as `ctx.owner`. Without the hook nothing changes.
  - `POST {base}/history` needs `authorize` unless you configure a `rateLimit` or set `historyAppend: 'public'`.
  - Only a `LiveToolError` message reaches the model and the page. Any other error a tool throws becomes `tool failed`, and the original goes to the new `onToolError(error, tool)` option, also of `browserTransport()`.
  - `limits.maxMessages` defaults to what `maxTurns` turns can write (120 instead of 40), a longer history answers `conversation-full`, and `done.turnsLeft` agrees with it. A `done` too long for one line becomes the error `too-large`, and the new `limits.maxToolOutputBytes` (128 KiB) bounds each tool output.
  - On a stateful server a first turn that failed or was stopped can be sent again. Silent streams carry an empty line every 15 seconds, so proxies keep them open. A failed model listing keeps the last good one.
  - Client-sent provider blocks are accepted only in assistant messages, and the Anthropic connector replays only the block types the API streams.
  - The `init` server starter refuses requests that a proxy or tunnel passes on, orders conversations by when they were stored and records owners; `liveRequestHost(request)` returns a request's `Host`.

### Patch Changes

- 11614f9: `lyra-live check-server` reports a server that answers `/config` with 401 or 403 as `needs credentials` (status `auth`, `authRequired: true` in `--json`, exit code 3) instead of a protocol failure; rerun it with `--header` to check the rest.
- 11614f9: `<lr-live-chat>` spaces its messages apart (`--lr-live-chat-message-gap`, default `--lr-space-m`) and keeps the conversation and the dashboard clear of the split divider (`--lr-live-chat-divider-gap`, default `--lr-space-m`; below and above the divider when the panes stack).
- d5c7d32: The README documents the Rust reference server for `lyra-live/1` (`packages/lyra-live/server-rust`, outside the npm tarball): it passes the published schemas, every conformance transcript but the server-side dashboard validation one, and `check-server --chat`.

## 0.1.1

### Patch Changes

- 69f4528: Trim trailing slashes from caller-supplied base URLs, paths and origins with a linear scan instead of a backtracking regular expression, so a long run of slashes can no longer slow down a connector, transport, history store or server handler.

## 0.1.0

### Minor Changes

- 8150994: First release of `@aceshooting/lyra-live`: live chat dashboards for Lyra UI. `<lr-live-chat>` puts a chat beside a validated `lr-gen-view` dashboard canvas and runs in three modes: `scripted` (a choice tree with Back and Start over, no model or key), `browser` (each visitor brings their own key, kept in session storage unless they choose to remember it) and `server` (your server holds the keys). Provider connectors over plain `fetch` cover Anthropic, OpenAI, Mistral, OVHcloud AI Endpoints, Google Gemini (native or OpenAI-compatible) and local OpenAI-compatible servers such as Ollama and vLLM, with no provider SDK. Pieces load lazily, so a scripted-only page stays small. `createLiveChatHandler` from `server.js` is a Fetch API handler for the documented `lyra-live/1` wire protocol, with several server-held providers (or none, for a tools-only server), remote tools, optional history routes, a Node listener adapter and authorize, identify (string or object owners), public tool access, rate-limit, pricing and logging hooks; backends in other languages can implement the protocol from its JSON schemas and conformance fixtures and verify themselves with `npx @aceshooting/lyra-live check-server <url>`. Also included: a stateless agent loop with bounded rounds and dashboard repair, a conversation history contract, keyless open-data example tools, strings in every Lyra UI locale, `testing.js` fake provider streams for app tests, and `npx @aceshooting/lyra-live init` to scaffold a server or browser starter.
