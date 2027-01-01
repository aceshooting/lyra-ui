# @aceshooting/lyra-live

[![Coverage](https://img.shields.io/endpoint?url=https://aceshooting.github.io/lyra-ui/badges/coverage-lyra-live.json)](https://codecov.io/gh/aceshooting/lyra-ui)

Live chat dashboards for Lyra UI. A user asks a question; a model answers in a chat and draws a
validated `lr-gen-view` dashboard beside it. The package supplies:

- **Provider connectors** over plain `fetch` and Server-Sent Events: Anthropic, OpenAI, Mistral,
  DeepSeek, Kimi (Moonshot AI), OVHcloud AI Endpoints, Google Gemini (native or OpenAI-compatible),
  and local models (Ollama, vLLM, any OpenAI-compatible endpoint). No provider SDK is used.
- **A stateless agent loop** that streams a model call, runs tools, validates dashboards, sends
  repair diagnostics back and stops within bounded rounds.
- **`<lr-live-chat>`**, one element with three modes: `scripted` (a choice tree, no model, no key),
  `browser` (each user brings their own key) and `server` (your server holds the keys).
- **A Fetch API server handler** (`createLiveChatHandler`) that speaks the
  [`lyra-live/1` wire protocol](docs/protocol.md), with remote tools, history routes, rate-limit,
  pricing and logging hooks.
- **`lyra-live init`** to scaffold a runnable app, and **`lyra-live check-server`** to test any
  backend against the protocol.

The package is 0.x: minor releases may still change the API while provider differences settle.

Start with [mode selection](#choose-a-mode), the [scripted starter](#quickstart-scripted), the
[browser starter](#quickstart-browser-bring-your-own-key), the [server starter](#quickstart-server),
or [coding-agent references](#for-coding-agents).

## Install

```sh
npm install @aceshooting/lyra-live @aceshooting/lyra-ui @aceshooting/lyra-gen
```

`@aceshooting/lyra-ui` and `@aceshooting/lyra-gen` are required peers. Package tooling and the server
handler need Node 22 or later; the handler also runs on any Fetch API runtime.

Every entry point is a granular subpath (see the [table](#api-reference)). Only `live-chat.js` has
side effects: it registers `<lr-live-chat>` and its chat chrome; the icon actions, mode switch, pickers
and dialogs load when first shown, `lr-gen-view` and the default catalog with the first question. The root
entry is a curated barrel that registers nothing.

## How it relates to Lyra Gen

[`@aceshooting/lyra-gen`](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-gen/README.md)
owns everything that needs no network: catalogs, the dashboard agent prompt, view validation and
repair messages, tool input checks, data export and the scripted-conversation controller. It makes
no requests and names no provider, and stays that way. lyra-live adds only what talks to the
network: provider I/O, the loop, transports, the server handler and the element. A catalog you build
with lyra-gen (for example `dashboardCatalog()` with your own overlay) works unchanged in both the
element and the handler; the default is `liveDashboardCatalog`.

## Choose a mode

| Mode | Who holds the key | Runs the loop | Use it for |
| --- | --- | --- | --- |
| `scripted` | nobody | nobody (a host choice tree) | demos, onboarding, offline pages |
| `browser` | each visitor, in their own browser | the page | public demos where users pay for their own calls |
| `server` | your server | your server (`createLiveChatHandler` or any `lyra-live/1` backend) | products, shared keys, private data, local models behind a server |

The element can offer several modes at once (`modes = ['scripted', 'browser']` shows a mode switch in
its top row).

## Quickstart: scripted

No model, no API key and no backend: a choice tree answers each turn, and its choices appear as
suggestion chips.

```sh
npx @aceshooting/lyra-live init my-chat --mode scripted
cd my-chat && npm install && npm run dev
```

Or add it to an existing page:

```html
<lr-live-chat mode="scripted" style="display: block; block-size: 100dvh"></lr-live-chat>
<script type="module">
  import '@aceshooting/lyra-ui/theme.css';
  import '@aceshooting/lyra-live/live-chat.js';
  import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
  import { scriptedTransport } from '@aceshooting/lyra-live/transports.js';

  const eur = { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 };
  const tree = {
    start: 'start',
    steps: {
      start: { id: 'start', choices: [{ id: 'sales', next: 'sales', copy: 'Show sales' }, { id: 'costs', next: 'costs', copy: 'Show costs' }] },
      sales: { id: 'sales', choices: [] },
      costs: { id: 'costs', choices: [] },
    },
  };
  const salesView = {
    root: {
      id: 'sales-board', type: 'board', children: [
        { id: 'metrics', type: 'metric-row', children: [{ id: 'rev', type: 'stat', props: { label: 'Revenue', value: 420000, format: eur, deltaPercent: 12, goodDirection: 'up' } }] },
        { id: 'chart-panel', type: 'panel', props: { label: 'Monthly revenue', span: 'full' }, children: [
          { id: 'chart', type: 'chart', props: { label: 'Monthly revenue', type: 'bar', format: eur, labels: ['Oct', 'Nov', 'Dec'], datasets: [{ label: 'Revenue', data: [125000, 142000, 153000] }], withDataTable: true } },
        ] },
      ],
    },
  };

  document.querySelector('lr-live-chat').transport = scriptedTransport({
    tree,
    catalog: liveDashboardCatalog,
    step: ({ step }) => (step === 'sales'
      ? { reply: 'Sales reached €420,000 in Q4, up 12% from Q3.', title: 'Q4 sales', view: salesView }
      : { reply: 'Operating costs totaled €295,000 in Q4, down 4% from Q3.', title: 'Q4 costs', view: null }),
  });
</script>
```

The starter holds the full sales-and-costs example (with KPIs, charts and tables for both branches)
in [`bin/templates/scripted/demo.js`](bin/templates/scripted/demo.js).

A tree has 3 to 256 steps, all reachable from `start`. A step offers 2 to 16 choices, or none at the end
of a branch; any other tree throws a `TypeError`.

`step` returns the (already localized) reply, the dashboard title and a view body or a patch. The
element shows the current step's choices as chips, plus **Back** (undo the latest choice and drop
that exchange from the transcript) and **Start over** (clear the transcript and show the first
step). Once the step has rendered, focus moves to the choice just undone, or to the new step's
first choice. The transport also has `setControls()` for scenario controls; see
[API reference](docs/api.md#transportsjs).

## Quickstart: browser (bring your own key)

```sh
npx @aceshooting/lyra-live init my-chat --mode browser
cd my-chat && npm install && npm run dev
```

Or add it to an existing page:

```html
<lr-live-chat mode="browser" anthropic-version="2023-06-01" remember-key></lr-live-chat>
<script type="module">
  import '@aceshooting/lyra-ui/theme.css';
  import '@aceshooting/lyra-live/live-chat.js';

  const chat = document.querySelector('lr-live-chat');
  chat.providers = ['anthropic', 'openai', 'mistral', 'gemini', 'ollama'];
  chat.examples = ['Compare three database options as a table.'];
</script>
```

The visitor picks a provider, pastes a key and picks a model from the provider's own list (the
effort picker appears only for models that report efforts, offering Default plus whichever of
Low, Medium, High, Extra high and Maximum the model reports). The key stays in the tab
(`sessionStorage`), or on the device when they tick "Remember on this device" (shown only with
`remember-key`), and goes only to the provider. Read [Security](docs/security.md) before
publishing a bring-your-own-key page: it lists each provider's CORS requirements.

The page's Content Security Policy needs each offered provider's origin in `connect-src`; the
starter's `index.html` lists the defaults, so add the origin of a `custom` provider.

`anthropic-version` is required whenever `anthropic` is offered: the package never picks the
Anthropic API version for you. `2023-06-01` is Anthropic's current stable version header.

Browser-mode code (connectors, loop, key storage) is loaded with a dynamic `import()` the first time
the mode opens, so a scripted-only page does not download it.

## Quickstart: server

```sh
npx @aceshooting/lyra-live init my-chat          # --mode server is the default
cd my-chat && npm install && cp .env.example .env
# fill in one or more LYRA_LIVE_<PROVIDER>_API_KEY lines, or LYRA_LIVE_OLLAMA_URL
npm run server    # in one terminal
npm run dev       # in another
```

The starter serves `lyra-live/1` on `http://127.0.0.1:8787/api/live` behind the Vite proxy, admits
loopback requests only, keeps history in JSON files and offers the open-data tools plus a sample
tool. Replace `authorize()` in `server.mjs` with your session check before exposing it.

To add the handler to your own server:

```js
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { openDataTools } from '@aceshooting/lyra-live/open-data.js';
import { createConnector } from '@aceshooting/lyra-live/providers.js';
import { createLiveChatHandler } from '@aceshooting/lyra-live/server.js';

const env = process.env;
const ollamaUrl = 'http://localhost:11434/v1';

export const handler = createLiveChatHandler({
  providers: {
    anthropic: {
      connector: createConnector('anthropic', { apiKey: env.ANTHROPIC_API_KEY, anthropicVersion: '2023-06-01' }),
      preset: 'anthropic',
      models: 'list',
    },
    mistral: { connector: createConnector('mistral', { apiKey: env.MISTRAL_API_KEY }), preset: 'mistral', models: 'list' },
    ollama: { connector: createConnector('ollama', { baseUrl: ollamaUrl }), preset: 'ollama', baseUrl: ollamaUrl, models: 'list' },
  },
  tools: openDataTools(),
  catalog: liveDashboardCatalog,
  authorize: async request => isSignedIn(request), // your check; only `true` admits
  basePath: '/api/live',
});
```

`handler` is `(request: Request) => Promise<Response>`: export it from a Fetch runtime (Deno, Bun,
workers), or serve it from Node with `createServer(toNodeListener(handler))` (`toNodeListener` and
`livePeerAddress` come from `server.js`; the listener streams NDJSON as it is written and aborts the
turn when the browser disconnects). Then point the element at it:

```html
<lr-live-chat mode="server" endpoint="/api/live"></lr-live-chat>
```

Several server-held providers work at once: each `providers` entry is one key (or one local model
server), the element fills its provider and model pickers from `GET /api/live/config`, and adding a
provider is a configuration change. `models` is either a list of allowed ids or `'list'` (whatever
the provider's own model list reports, cached for 10 minutes). Requests naming any other provider
or model are refused before a provider is called.
`defaultModel` and `defaultEffort` preselect the pickers and model `tags` (`fast`, `recommended`, …)
label the choices. With no provider at all (`providers: {}` plus `tools`) the server is tools-only: the
element can still run tools through `runTool()`.

A server that stores conversations (`store` or `transcripts`) must say whose they are, or
`createLiveChatHandler()` throws at start. With `identify` each caller sees, exports, deletes and
continues only their own conversations; `sharedHistory: true` states that everyone `authorize` admits
shares them all. That hook, the other per-user
hooks (`turnOptions`, `rateLimit` with `release()`), `onToolError`, `renderWith`,
`limits.maxContextBytes` and the `turnsLeft` and `saved` fields of `done` are in the
[API reference](docs/api.md#serverjs).

### OpenAI and gateways

The `openai` preset uses the Responses API on `api.openai.com`. This lets current models use
dashboard tools with reasoning enabled. It keeps Chat Completions on custom hosts. Use the
`openai.api` option to choose a protocol explicitly, for example on a gateway that supports Responses.

```js
import { createConnector } from '@aceshooting/lyra-live/providers.js';

const connector = createConnector('openai', {
  apiKey,
  baseUrl: 'https://gateway.example/v1',
  openai: { api: 'responses' },
});
```

Set `openai: { api: 'chat-completions' }` to use the previous protocol. `browserTransport`
takes the same option and uses `baseUrls.openai` for the URL. Existing conversations keep
their messages, tool calls and results across a switch. Responses uses `store: false` and
keeps encrypted reasoning in the private transcript. See the [connector options](docs/api.md#providersjs).

### Show the model's reasoning

`reasoning` streams what the model thinks to the page as `reasoning` events. It is off by default. Set it on
the server, or in browser mode on the element (`<lr-live-chat mode="browser" reasoning="titles">`); a
`transport` you make yourself takes it as an option of `browserTransport()`.

```js
export const handler = createLiveChatHandler({
  // providers, catalog, authorize as above
  reasoning: 'titles',
});
```

| Value | What arrives | Providers |
| --- | --- | --- |
| `'off'` | Nothing | |
| `'titles'` | Short titles while the model thinks: the choice for a lively wait. A beta feature of Anthropic, switched on by a request header that is sent only with this value | Anthropic |
| `'summary'` | The provider's summary of the reasoning. The newest Claude models send it only after they have finished thinking, so it does not shorten the wait. Gemini sends thought summaries when it has some | Anthropic, OpenAI Responses, `gemini` |

- OpenAI Responses requests a summary for either display option. Chat Completions endpoints send
  the same request for every setting and forward streamed reasoning (`reasoning_content` from
  DeepSeek, Kimi and similar models, or Mistral structured `thinking` chunks) whenever `reasoning`
  is `'titles'` or `'summary'`. Gemini ignores `'titles'`.
- The display costs nothing extra: the provider bills the model's thinking whether it is shown or not. But
  Claude also gets `thinking: { type: 'adaptive' }` in requests without an effort, and a model that would
  have answered such a request without thinking then thinks, and bills it.
- Claude models without adaptive thinking (Haiku 4.5, Opus 4.5) refuse a request with `'summary'`
  (`provider-rejected`). For `'titles'` the connector repeats a request refused with status 400 once without
  them, and then leaves them out for that model. This also covers organizations that may not use the beta feature.
- OpenAI may require a verified organization for reasoning summaries. If it rejects the request
  with HTTP 400, the turn fails with `provider-rejected`. Leave `reasoning` set to `'off'` in that case.
- The text is untrusted model output, and a turn passes on at most 32,768 characters of it.
  History records and exports omit it. Anthropic thinking blocks and OpenAI reasoning items
  can contain it in the private transcript, either in `done.history` or in your `transcripts` store.

### Local models (Ollama, vLLM)

The `ollama` (`http://localhost:11434/v1`) and `vllm` (`http://localhost:8000/v1`) presets, and
`custom` for any other OpenAI-compatible endpoint, need no key; pass `baseUrl` to move them. For a
loopback base URL, `/config` reports `dataLeavesHost: false` and the element shows no "sent to
provider" notice. Server mode always works with them. Dashboards need a model that supports tool
calls; vLLM must be started with `--enable-auto-tool-choice --tool-call-parser <parser>`, otherwise
tool requests fail with `provider-rejected`. Browser mode needs CORS on the model server too (see
[Security](docs/security.md#local-models-from-a-page)).

## The element

`<lr-live-chat>` composes Lyra UI's split panel, chat viewport, composer, typing indicator, pickers,
segmented mode switch, suggestion chips, export button and dialogs with a Lyra Gen `lr-gen-view`
canvas.

Layout: one top bar spans the element. Its start holds the `header-start` slot (a title or logo),
Back and Start over (scripted mode) and the mode switch (when two or more modes are offered); its end holds New conversation, Save dashboard
(with a dashboard shown), Export data (with a dashboard or a data table shown), Settings (browser
mode), History and the `header-end` slot. Each action is an icon button whose localized label is its
accessible name, with a tooltip on hover and keyboard focus. Below 32rem the bar stays one row:
the mode switch shows short labels (full names stay the accessible names and tooltips) and Save,
Export and History move into a More menu (`more` part). In a narrow chat the bar also holds the switch
between conversation and dashboard (`panes`), still in one row: what has no room beside it moves into
that menu, first the mode switch, then Back and Start over, then New conversation and Settings. When even
that is not enough, the switch shows icons with its labels as names and tooltips.
Scripted choices, example prompts and quick tools are the transcript's last row of suggestion
chips. The composer is one rounded card: the textarea, then the compact provider, model and (when
the model reports efforts) effort selects beside a round Send button; a muted line under it names
the provider questions go to. In browser mode Settings opens a dialog with the API key; it opens on
its own once for a provider whose key is missing, and the button stands out until a key is saved.
The notices sit between the transcript and the composer. A tabular tool result (of `runTool()`, a
quick tool or, in browser mode, a tool the model called) formats numeric columns for the element's
locale, with each column's own fraction digits (at most 2) so decimals line up, and right-aligns
them; its caption is the `toolLabel` (none without one, as the tool step already names the tool).

The look is rounded by default: user messages are tinted bubbles at the end, replies are neutral
bubbles at the start (their tool steps and usage line inside; `--lr-live-chat-assistant-bubble-bg`
sets the fill, `transparent` unboxes them), the composer is a rounded card with a round Send button.
Each message has a Copy button (`lr-copy-button`, revealed on hover or keyboard focus and always
shown on devices without hover) that copies its plain text; a reply copies its text only, without
the tool steps or the usage line. `--lr-live-chat-radius` (tool steps, tables),
`--lr-live-chat-bubble-radius` and `--lr-live-chat-composer-radius` override the corners; their
defaults never drop below 0.75rem, 1.25rem and 1.5rem whatever the theme's radius. Give the element
a definite height (`--lr-live-chat-block-size`, default 36rem, or `100%` inside a sized parent): the
transcript takes the free space and the composer stays at the bottom.

Below 45rem the chat shows one pane at a time: the conversation, or the dashboard once there is one. A
switch above them changes between the two, a dashboard the reader has not seen is marked there, and the
answer that drew it has a card that opens it. The composer stays at the bottom of the element, above
the safe area of a phone. Both panes stay in the page, so scroll positions, charts and entered values
survive the change; the tab order stays as beside each other, with the composer before the dashboard. `narrow-layout="stacked"` puts the dashboard below the composer instead.

**On phones** give the element the visible height and let the page shrink with the keyboard:

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
<body style="margin: 0">
  <lr-live-chat mode="server" endpoint="/api/live" style="block-size: 100dvh"></lr-live-chat>
</body>
```

Then only the transcript scrolls. Where the keyboard covers the page instead (Safari on iOS), a narrow
chat keeps its composer above it by itself. Under a finger the chat never moves the focus into the
composer, because the keyboard would cover the answer.

While a reply is awaited, one block shows what happens: a headline ("Thinking…", or the running
tool) with the seconds from the third on, and the tool steps with their result and, from one second
on, their time. A failed step says so in words. The steps take at most `activity-rows` lines; older
ones scroll, and the list follows the newest step until the reader scrolls up. Equal calls in a row
share a line with a count. With the first words the block folds into the closed "Tools used" list.
Screen readers hear each change of the headline, never the seconds, and nothing moves under reduced
motion. Restyle it through the `activity*` parts, `--lr-live-chat-activity-row-size` and
`--lr-live-chat-activity-shimmer` (`100%` for a still headline):

```html
<lr-live-chat mode="server" endpoint="/api/live" activity-rows="3" activity-after="open"></lr-live-chat>
```

| Member | Purpose |
| --- | --- |
| `mode` (attribute) | `scripted` (default), `browser` or `server`; changing where turns go (`mode`, or the `transport` or `endpoint` in use) stops the turn and starts a new conversation |
| `modes` | modes the user may switch between; two or more show a mode switch in the top row |
| `transport` | a transport for the mode it declares (required for `scripted`); keep one object, as one created on every render of your page starts a new conversation each time |
| `endpoint` (attribute) | server mode: the `lyra-live/1` base URL |
| `providers`, `baseUrls`, `anthropic-version` | browser mode: offered presets, per-preset base URLs, Anthropic API version |
| `remember-key`, `storage-namespace` | browser mode: offer "Remember on this device"; prefix of the storage entries (default `lyra-live`) |
| `catalog` | dashboard catalog or a lazy `LiveCatalogSource` loader function (`() => LyraGenCatalog \| Promise<LyraGenCatalog>`) called on first need; default `liveDashboardCatalog` |
| `tools` | browser mode: host tools the model may call, usually `remoteTool`s |
| `approveTool` | `(request, signal) => boolean \| Promise<boolean>`: answer a tool's approval request yourself; without it the element asks the reader in its `approval` bar |
| `history` | a `ConversationStore`; enables the history panel (server mode uses the server's history routes when `/config` says `history: true`) |
| `without-history`, `system` | hide the history panel for a store the reader may append to but not list; browser mode: the system prompt (default `buildLiveSystemPrompt(catalog)`) |
| `examples` | example prompts shown as chips (labelled "Example questions") before the first turn |
| `viewOptions` | passed to the canvas `lr-gen-view`: `recovery` (default `isolate`), `enabledActions`, `legacy`, `locale`, `viewStyles` |
| `ask-action` | the view action whose `question` fills the composer (default `ask`); never sent automatically |
| `requestContext` | host data sent with every turn and `runTool()` as `context`; over the server's `maxContextBytes` (default 4 KiB as JSON; 2 KiB in browser mode) the turn fails with `context-too-large` and keeps the prompt. `undefined` and `false` send no context |
| `errorText` | `(code) => string \| undefined` to localize your own error codes |
| `with-metrics` | show "Rendered in {ms} ms" for the latest dashboard |
| `without-usage` | hide the token usage line (and turns left) under replies |
| `narrow-layout` (attribute) | below 45rem: `switch` (default: conversation or dashboard, composer at the bottom) or `stacked` (dashboard below the composer) |
| `reasoning` (attribute) | browser mode: `off` (default), `titles` or `summary` [asks the provider for the model's reasoning](#show-the-models-reasoning) and shows it while a reply is awaited, from the next question on; a server and a `transport` you pass have their own option |
| `activity` (attribute) | what shows until the first words of a reply: `steps` (default: headline and tool steps), `line` (headline only), `dots` (typing indicator, closed steps and a status line) or `none`; screen readers hear that work goes on with each of them |
| `activity-rows` | visible lines of the steps, 1 to 10 (default 4) |
| `activity-reasoning-lines` | visible lines of the reasoning a provider offers for display, 0 to 10 (default 3); 0 hides it |
| `activity-after` | what stays of steps and reasoning once the reply begins: `collapse` (default), `open` or `hide` |
| `without-activity-time` | leave out the seconds and the time each tool took |
| `toolLabel` | `(name) => string \| null \| undefined`: tool names in steps, the activity and table captions; `null` keeps the tool out of the activity and the steps |
| `toolResultView` | `(step) => view \| TemplateResult \| undefined`: render a finished tool step `{ name, input, result, summary? }` as a canvas view or a data-area template; undefined keeps the default table. `result` is there for `runTool()`, quick tools, up to 64 KiB of JSON in browser mode, and up to 384 KiB when a server-side tool emits `result` via `toolOutput()` / `ToolOutput` |
| `quickTools` | `{ name, input, label? }[]` shown as "Quick tools" chips that call `runTool()`; with a tools-only server (no providers) they replace the composer and the pickers, and no chat turn is ever sent |
| `exportFormats` | export button formats: `csv` (default), `json` (the same tables) and `png` (the first chart) |
| `fetch` | the fetch the built transports, the server history store and `runTool()` use |
| `liveView` (read-only) | the canvas `lr-gen-view` of the current dashboard, or `null` |
| `stop()`, `reset()`, `retry()` | stop the turn (its prompt returns to the composer); start over; send the prompt again, with the reader's edits, after a failure or login |
| `runTool(name, input)` | run one host tool without a model; a tabular result shows in the live dashboard. It resolves with the code `aborted` when a new conversation, a mode switch or removal ended the run, and with `timeout` when a server did not answer within 65 seconds |

Events (all bubbling and composed): `lr-live-turn` (usage, usage source, provider, model, `ms`,
`components`, `costUsd`, `turnsLeft`; never prompt text), `lr-live-dashboard` (`title`, `view`,
`provisional`; each dashboard shown by a turn, a `toolResultView`, a scripted step or an opened conversation), `lr-live-tool` (`{ name, input, result, summary? }` of each finished tool step, including `result` and `summary` emitted by server-side tools via `toolOutput()` / `ToolOutput`), `lr-live-export` (`format`; cancel it to export yourself),
`lr-live-save` (`title`, `view`; cancel it to store the dashboard yourself, otherwise it downloads
as lyra-gen's saved-dashboard JSON, a `lyra-dashboard` version 1 `DashboardDefinition`; the view is
complete, with its bindings and actions. A component the canvas isolated is kept as it is: open such a
file with `recovery="isolate"`, because `validateDashboardDefinition()` refuses it), `lr-live-error` (`code` only),
`lr-live-unauthorized`, `lr-live-mode-change` and `lr-live-prompt` (`source`: `composer`, `example`
or `ask`). Slots: `auth`, `empty`, `header-start`, `header-end`, `notice`. Parts: `header` (the top row), `modes`
(the mode switch), `settings-dialog`, `settings` (its key controls), `key` (the API key fields), `notices`,
`conversation`, `canvas`, `composer`, `pickers` (in the composer's toolbar), `data-note`, `history`, `history-open` (a history entry's open button),
`auth-dialog`, `auth`, `auth-prompt`, `error`, `save`, `more` (the narrow bar's menu), `scripted-nav` (the Back and Start over
buttons), `provisional` (the "being revised" hint over a provisional dashboard), `approval` (the tool approval bar), `panes` (the switch between conversation and dashboard in a narrow chat), `dashboard-card` (below the answer that drew the dashboard, there), `activity` (the block shown while a reply is awaited), `activity-label`, `activity-time`, `activity-steps`, `activity-step`, `activity-mark` (also `activity-mark-running`, `-asking`, `-done` and `-error`), `reasoning` (an `lr-thinking-panel`), `steps` (a reply's tool steps), `usage` (its token usage line), `data` (a tool result's table or template), `metrics` (the render time). A turn's tool calls collapse into an `lr-details`
headed "Tools used: {tools}"; `done.turnsLeft` shows as "Turns left: {count}", and `done.saved:
false` (or a browser-mode store failure) as a "not saved" notice.

If the reader clears a restored question, Try again or `retry()` forgets that question,
dismisses the error and focuses the composer without sending anything. When an example fails
while a separate draft is in the composer, Try again resends the example and keeps the draft.

The pickers preselect a provider's `defaultModel` and `defaultEffort` and show the model tags they
know (`recommended`, `fast`, `vision`), localized; other tags are hidden. In browser mode the key
field is stored with Enter or the "Save key" button. Tests and host scripts may rely on these
hooks inside the shadow root: `[data-control=mode|provider|model|effort|key|save-key|forget|remember]`,
`[data-action=back|restart|reset|save|settings|settings-done|history|sign-in|sign-in-cancel]`, option rows
`[data-provider]` and `[data-model]`, and
`[data-notice=key|key-needed|data|stored|not-saved|provisional]`.

Strings come from `LYRA_LIVE_STRINGS` (`@aceshooting/lyra-live/localization.js`) and ship in every
locale of `@aceshooting/lyra-translations`; override them with `.strings` or
`registerLyraLocale()` like any Lyra UI element. Errors always show localized text for their code,
never a server or provider message. When the conversation has no room left (`conversation-full`,
`context-full`, `too-large`) the message offers New conversation instead of Try again. A provider
that refuses to list its models, or takes longer than 10 seconds, shows its error too. Screen readers
hear each finished reply (its first 1,000 characters) and the title of each new dashboard.

What a reader types, pastes or copies in the key field and the composer does not bubble out of the
element: neither the text events nor the printable key presses of those fields reach an ordinary
listener on the page, such as analytics or a shortcut handler. This is no protection from scripts on
your page. A capturing listener still sees those events and any script can read a field, so load only
code you trust beside a key.

When the server answers 401 (or 403 without `{"error":"forbidden"}`), the element fires `lr-live-unauthorized`, keeps the prompt and
shows the `auth` slot in a modal "Sign in" dialog that blocks the chat. A `403 {"error":"forbidden"}`
response reports `forbidden` without opening the sign-in dialog. Run your login flow, then
call `retry()`: it re-reads `/config`, closes the dialog and resends the pending prompt. Cancel (or
Escape) switches to scripted mode when `modes` offers it; otherwise the dialog closes, the composer
stays disabled and a Sign in button reopens it.

## Use with a non-Node backend

The wire protocol, not the Node code, is the reusable contract. A Rust, Python, Go or any other
backend that speaks `lyra-live/1` drives the element in server mode unchanged.

1. Read [`docs/protocol.md`](docs/protocol.md): routes, request and event shapes, authorization,
   headers, bounds, error codes and security rules.
2. Validate your JSON against the schemas in `protocol/` and replay the conformance
   transcripts in `protocol/fixtures/`. `@aceshooting/lyra-live/protocol.js`
   offers `validateProtocolValue()` and `protocolStreamErrors()` for doing that from JavaScript.
3. Probe the running server:

   ```sh
   npx @aceshooting/lyra-live check-server http://127.0.0.1:8080/api/assistant
   npx @aceshooting/lyra-live check-server http://127.0.0.1:8080/api/assistant --chat --header 'authorization: Bearer <token>'
   ```

   Without `--chat` it only reads (`/config`, error bodies of an unknown route and a wrong method,
   and the history list when offered); `--chat` sends one short prompt and checks the event stream
   and its ordering. Header values and response bodies are never printed. Exit code 0 means every
   check passed.

Two capabilities exist for backends that keep their own state or cannot run Lyra Gen:

- **Stateful servers** answer `stateful: true` in `/config`. They keep the conversation; the
  element then sends only `conversationId`, never `history`, and reads history from the server.
- **Client-side dashboard validation**: a server answering `dashboardValidation: 'client'` emits
  `dashboard-candidate` events; the element validates each board with Lyra Gen, renders it when
  valid, and posts the verdict (with the repair message when invalid) to
  `POST {base}/dashboard-result` for the backend to feed back to its model.

### Rust reference server

The repository holds a Rust implementation of `lyra-live/1` in
[`server-rust/`](https://github.com/aceshooting/lyra-ui/tree/main/packages/lyra-live/server-rust)
(not in the npm tarball): a library crate plus a `lyra-live-server` binary configured from the
environment. Its test suite replays every conformance transcript and validates each response and
event against the schemas; CI also runs `check-server --chat` against the release binary. It always
answers `dashboardValidation: 'client'`, so the element validates boards, and it skips the one
transcript that needs server-side validation.

The crate exports `OpenAiResponsesConnector::new(key)?` for direct use. Call `.base_url(url)?`
to target a gateway, `.extra_body(callback)` to supply model-specific fields and
`.with_no_reasoning()` to request `none` on supported models when the turn omits an effort.
`.model_info(id)` supplies the model's selectable efforts and an editable label.
`OpenAiPreset::OpenAi.connector(Some(key), base_url)?` follows the same host rule as the
TypeScript preset. Use `.with_responses()` or `.with_chat_completions()` to override it.

```sh
cd packages/lyra-live/server-rust && cargo build --release
LYRA_LIVE_ANTHROPIC_API_KEY=... LYRA_LIVE_HISTORY=memory LYRA_LIVE_SHARED_HISTORY=1 LYRA_LIVE_BASE_PATH=/api/live \
  target/release/lyra-live-server            # http://127.0.0.1:8787/api/live
```

HTTPS requests to providers trust the certificate authorities of the operating system. A minimal container
image needs its CA certificate package (`ca-certificates` on Debian and Alpine). Without it the server starts and
logs `ca_certificates_missing`; models over plain `http` work, and every HTTPS request fails with the provider
error `network`. Install the package and restart the server. A program that embeds the
library logs nothing about this itself: after it has created its connectors, `ca_certificates_missing()` tells
whether the certificates are missing. The build needs a C compiler.

| Variable | Effect |
| --- | --- |
| `LYRA_LIVE_<PROVIDER>_API_KEY` | Hosted providers: `ANTHROPIC`, `OPENAI`, `MISTRAL`, `DEEPSEEK`, `KIMI`, `OVH`, `GEMINI_OPENAI`; `_MODELS` (comma list) pins the models, otherwise the provider lists them |
| `LYRA_LIVE_<PROVIDER>_BASE_URL` | Self-hosted `OLLAMA`, `VLLM`, `CUSTOM`, or another endpoint for a hosted one |
| `LYRA_LIVE_OPENAI_API` | `responses` or `chat-completions`. By default the OpenAI preset uses Responses on `api.openai.com` and Chat Completions on other hosts |
| `LYRA_LIVE_PASSWORD`, `LYRA_LIVE_SESSION_SECRET` | Shared-password sign-in (`POST {base}/login`, `/logout`) with a signed `HttpOnly` cookie; `/logout` needs a JSON content type or the header `x-lyra-live: 1`; a password names nobody, so stored history is shared (`LYRA_LIVE_SHARED_HISTORY`). Otherwise every caller is admitted, so keep the default loopback bind |
| `LYRA_LIVE_HISTORY` | `memory`, or a directory for one JSON file per conversation; a conversation keeps its last 50 turns, and its file at most 32 MiB (a larger file from an earlier version can only be deleted). Unset turns history off |
| `LYRA_LIVE_SHARED_HISTORY=1` | Required with `LYRA_LIVE_HISTORY` or `LYRA_LIVE_STATEFUL=1`: the binary cannot tell its callers apart, so everyone it admits can read, continue and delete every stored conversation. Without it the server refuses to start |
| `LYRA_LIVE_PUBLIC_HISTORY_APPEND=1` | With a password set, `POST {base}/history` needs a signed-in session; `1` lets anyone store turns. Without a password every caller is admitted anyway |
| `LYRA_LIVE_REASONING` | `off` (default), `titles` or `summary` [streams the reasoning](#show-the-models-reasoning) of Claude models or summaries from OpenAI Responses |
| `LYRA_LIVE_STATEFUL=1` | The server keeps conversations (`stateful: true`) |
| `LYRA_LIVE_TURNS_PER_HOUR`, `LYRA_LIVE_TOOLS_PER_HOUR`, `LYRA_LIVE_APPENDS_PER_HOUR` | Per-caller windows (30, 120, 60), plus one turn in flight per caller. A caller is a signed-in session, or an address |
| `LYRA_LIVE_ADDRESS_TURNS_PER_HOUR` | Turns per address over all its sessions (default 4 × `LYRA_LIVE_TURNS_PER_HOUR`), so signing in again does not reset the limit |
| `LYRA_LIVE_TRUST_PROXY=1` | Behind a reverse proxy: takes the caller's address from its `X-Real-IP` header. Without it, everyone behind the proxy counts as one address; set it only when the proxy always overwrites that header |
| `LYRA_LIVE_OPEN_DATA=1` | Offers the keyless open-data tools |
| `LYRA_LIVE_HOST`, `LYRA_LIVE_PORT`, `LYRA_LIVE_BASE_PATH`, `LYRA_LIVE_ALLOWED_ORIGINS` | Bind address (`127.0.0.1:8787`), route prefix and accepted `Origin` values (comma list), for sign-in and sign-out too |
| `LYRA_LIVE_LOGIN_ORIGIN` | One accepted `Origin` for sign-in and sign-out only; ignored when `LYRA_LIVE_ALLOWED_ORIGINS` is set |

A Rust host with its own access rules, store or tools uses the crate directly: implement `Host`
(authorization, caller names, rate limits, pricing, tool errors, turn reports) and
`ConversationStore`, add `Tool`s, and pass its own prompt and catalog reference to
`LiveServer::builder`. A server with a store or
transcripts needs either `Host::identify` with `Host::identifies_callers` returning `true`, so each
caller reaches only their own conversations, or `.shared_history(true)`; otherwise `build()` fails.

Migrating a hand-written assistant UI usually reduces to mapping the existing routes onto
`lyra-live/1` and replacing the UI with
`<lr-live-chat mode="server" endpoint="/api/assistant">` plus `requestContext` for page state.

## Security

The short version; [docs/security.md](docs/security.md) has the details.

- A key reaches only its provider. Browser keys live in `sessionStorage` (local storage only after
  "Remember on this device"); "Forget key" clears both. Server keys never appear in `/config`,
  events, history records, error bodies or logs.
- Anthropic from a page needs its direct-browser-access header, which the connector adds. Other
  OpenAI-compatible requests carry only `Authorization` and `Content-Type`, and native Gemini only
  `x-goog-api-key` and `Content-Type`, so the providers' CORS policies accept them.
- Ollama needs `OLLAMA_ORIGINS` and vLLM `--allowed-origins` before a page on another origin can
  call them; browsers may also block a public site from reaching a private-network address.
- With a history store in browser mode, the element shows "This site stores this conversation".
- Remote tools carry no key or provider header; the open-data tools need no keys at all.
- Errors are codes. Provider response bodies and exception messages never reach the user or the
  model.

## API reference

Each subpath's exports, options, defaults and limits are in [docs/api.md](docs/api.md); every export
also carries JSDoc in its `.d.ts`.

| Subpath | Main exports |
| --- | --- |
| [`providers.js`](docs/api.md#providersjs) | `createConnector`, `providerPresets`, `resolvePreset`, `createAnthropicConnector`, `createOpenAiResponsesConnector`, `createOpenAiCompatibleConnector`, `createGeminiConnector` |
| [`loop.js`](docs/api.md#loopjs) | `runAgentTurn`, `clampLimits`, `LiveLimits` |
| [`tools.js`](docs/api.md#toolsjs) | `defineTool`, `remoteTool`, `runTool`, `LiveToolError` |
| [root](docs/api.md#dashboard-tools-root-entry) | `renderDashboardTool`, `readElementDocsTool`, `buildLiveSystemPrompt` |
| [`mcp-tools.js`](docs/api.md#mcp-toolsjs) | `mcpTools`: the tools of a connected MCP client as live tools |
| [`history.js`](docs/api.md#historyjs) | `ConversationStore`, `HistoryRecord`, `validateHistoryRecord`, `httpConversationStore` |
| [`server.js`](docs/api.md#serverjs) | `createLiveChatHandler` and its options, hooks, limits and routes |
| [`transports.js`](docs/api.md#transportsjs) | `scriptedTransport`, `browserTransport`, `serverTransport`, `createKeyStorage` (also one subpath each: `scripted-transport.js`, `browser-transport.js`, `server-transport.js`, `key-storage.js`) |
| [`testing.js`](docs/api.md#testingjs) | fake provider streams and `fakeProviderFetch` for tests |
| [`localization.js`](docs/api.md#localizationjs), [`sse.js`](docs/api.md#ssejs), `types.js`, `live-chat.class.js` | strings, SSE parser, neutral types, the unregistered class |
| [`open-data.js`](docs/api.md#open-datajs) | `openDataTools`, `safeJsonFetch` |
| [`protocol.js`](docs/api.md#protocoljs) | protocol schema and stream checks |
| [`live-chat.js`](docs/api.md#the-element) | registers `<lr-live-chat>` |

## For coding agents

Install this package with both peers, then run `npx --package @aceshooting/lyra-ui lyra-ui init-agents` in the application to
install Lyra UI's bundled skills. For an existing installation, use the references under
`node_modules/@aceshooting/lyra-live/` so they match the installed version:

| Task | Read |
| --- | --- |
| Choose scripted, browser or server mode; create an app | `README.md` and the quickstarts above |
| Find exported functions, options and defaults | `docs/api.md` and `dist/*.d.ts` |
| Look up `<lr-live-chat>` properties, events, slots and parts | `custom-elements.json` |
| Implement a backend in any language | `docs/protocol.md`, `protocol/*.schema.json` and `protocol/fixtures/` |

The focused [`lr-live-chat` reference](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/components/lr-live-chat.md)
is indexed by Lyra UI's `llms.txt`. Lyra Live ships its own API and protocol files, with no
standalone `llms.txt`. Import `@aceshooting/lyra-live/live-chat.js` to register the element;
the root import registers nothing.

## Command line

```sh
npx @aceshooting/lyra-live init [directory] [--mode server|browser|scripted] [--smoke] [--local-tarballs <dir>]
npx @aceshooting/lyra-live check-server <url> [--chat] [--provider id] [--model id] [--header 'name: value']... [--json]
```

`init` never prompts and never overwrites: when any starter file already exists it refuses with
`init.exists`; otherwise it prints `{ ok, directory, files, next }`. Starters pin this package's
version and Lyra UI and Lyra Gen to its peer ranges; the package name is the directory name made a
valid npm name. `--smoke` (`browser` or `scripted`) adds a Playwright test (against a fake provider
in browser mode, or offline with no off-origin requests in scripted mode); `--local-tarballs` pins
the three packages to the `aceshooting-lyra-<ui|gen|live>-<version>.tgz` files in a directory. Bad
arguments exit with code 2 and the usage.

`check-server` exits 0 when every check passes, 1 when any check fails, and 3 when the server
answered `/config` with 401 or 403: the report then says `needs credentials` (`authRequired: true` in
`--json`), and you rerun it with `--header` to check the rest.

## License

MIT
