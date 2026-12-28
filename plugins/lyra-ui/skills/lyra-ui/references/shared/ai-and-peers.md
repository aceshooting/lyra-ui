# AI types and optional peers

## Provider-neutral AI types: `@aceshooting/lyra-ui/ai`

The agentic components share one vocabulary, exported as types from a dedicated subpath. Use these
instead of hand-rolling state shapes — they bind field-for-field onto the components, with no
adapter layer:

```ts
import {
  createAgentStreamState,
  reduceAgentStream,
  adaptAiSdkMessage,
  AgUiStreamAdapter,
  adaptA2UiSurface,
  type AgentRun,
  type ChatMessage,
  type MessagePart,
  type RetrievalChunk,
} from "@aceshooting/lyra-ui/ai";
```

- **Run/step state** — `AgentStatusKind`, `AgentStatus`, `AgentStep`, `AgentRun`
- **Conversation** — `ChatMessage`, ordered `MessagePart` variants, `ToolInvocation`
- **Documents & grounding** — `DocumentRef`, `Citation`, `RetrievalQuery`, `RetrievalChunk`,
  `RetrievalScoreBreakdown`, `GroundedClaim`, `GroundingAssessment`, `DocumentLocator`
- **Streaming runtime** — `AgentStreamEvent`, `AgentStreamState`, `createAgentStreamState()`,
  `reduceAgentStream()`, `reduceAgentStreamEvents()`; every event carries a monotonic `generation`
  and strictly increasing `sequence`. A newer generation atomically retires the previous run, while
  an older or replayed cursor is ignored. JSON Patch input is structurally validated and rejects
  prototype-mutating paths.
- **Structural adapters** — `adaptAiSdkMessage()` maps structural provider messages and
  `AgUiStreamAdapter` maps events onto the neutral runtime without pulling vendor SDKs into the
  package. Feed AG-UI events through `new AgUiStreamAdapter().push(event)`; the constructor accepts
  `(limits?: LimitOverrides<AgUiAdapterLimits>, options?: AgUiAdapterOptions)`.
  `adaptA2UiSurface()` is a limited A2UI-like graph helper, described below; it does not implement
  the native A2UI protocol or its surface lifecycle.
  Adapter inputs are treated as untrusted data, recursively snapshotted, and rejected without
  throwing when malformed, non-serializable, or over their configured budgets.
  `adaptAiSdkMessage()` maps AI SDK tool states structurally: `output-error` → `error`,
  `output-available` → `success`, `approval-requested` → `pending`, `output-denied` → `denied`
  (a complete part), `approval-responded` with `approval.approved === false` → `denied` (still
  streaming until the SDK moves it on), and every other state, including an approved
  `approval-responded`, → `running`. The denial reason is not mapped.
- **Tool invocation timing and redaction** — `ToolInvocation` optionally carries `startedAt` and
  `endedAt` (epoch milliseconds; together they derive the duration `<lr-message-parts
  tool-display="block">` and `<lr-tool-timeline>` show) and `redactedFields` (dotted paths within
  `args`/`result`/`error` masked wherever Lyra renders the invocation's payload). The stream runtime
  validates them on `tool-upsert` events and `tool-call` parts: a non-finite or non-number time, or
  a `redactedFields` that is not an array of at most 100 strings of at most 4,096 characters, fails
  the event as `invalid_stream_event`.
- **Tool display name and incomplete calls** — `ToolInvocation.displayName` is the
  application's own, already-translated tool label; `<lr-message-parts>` (both `tool-display`
  modes) and `<lr-tool-timeline>` show it in place of `name`, which still selects the result
  renderer. `status: 'incomplete'` marks a call that ended without a result (an interrupted stream,
  a cancelled run); set it yourself on a `tool-upsert` or `tool-call` part, since the adapters never
  infer it. The runtime accepts both on `tool-upsert` events, `tool-call` parts and message
  snapshots; a `displayName` that is not a string of at most `maxIdentifierCharacters` fails the
  event as `invalid_stream_event`, and a later upsert that omits it keeps the retained one.
- **Resource limits** — pass a partial `AgentStreamLimits` to `createAgentStreamState()`, or adapter
  limit options to the relevant adapter. The exported `DEFAULT_AGENT_STREAM_LIMITS`,
  `DEFAULT_AI_SDK_ADAPTER_LIMITS`, `DEFAULT_AG_UI_ADAPTER_LIMITS`, and
  `DEFAULT_A2UI_ADAPTER_LIMITS` constants document the defaults; invalid limit values fall back to
  them. Runtime breaches become an explicit error state/event, while snapshot/A2UI rejection
  returns `null` or an empty adapter result as documented by that boundary.
- **Message-part invariants** — `MessagePartState` is transport-only
  (`'streaming' | 'complete' | 'interrupted'`): failures use an `ErrorMessagePart` or the owning
  domain error. Tool results are a success/error union, and a `type: 'data'` part contains exactly
  one of `data` or `widget`.
- **Event payloads** — `RunLifecycleEventDetail`, `RetrievalProgressEventDetail`,
  `CitationSelectEventDetail`, `ToolApprovalEventDetail`, `CancelEventDetail`, `RetryEventDetail`,
  `ExportEventDetail`

These structural, provider-agnostic types correspond to the component inputs above; map a vendor
payload onto them at the edge.

### AG-UI reasoning, activity, and custom events

`AgUiLikeEvent` is the structural input shape; `push()` also accepts unknown input for guarded
admission. Visible `REASONING_MESSAGE_*` events become reasoning parts. `ACTIVITY_SNAPSHOT`
uses `messageId`, `activityType`, object `content`, and optional `replace`; `replace: false`
keeps an existing message. `ACTIVITY_DELTA` uses `patch` against a prior snapshot with the same
`messageId` and `activityType`. Activity content becomes a named data part and remains subject to
the adapter's snapshot and buffered-content budgets.

`CUSTOM` requires `name` and `value` plus explicit host routing. Set
`AgUiAdapterOptions.customEventTarget` to receive an `AgUiCustomEvent { name, value }` and return
an `AgUiCustomEventTarget { messageId, partId }`, or `null` to ignore it. Repeated targets replace
their data part. The callback owns those identities; the application registers named data renderers
and controls which event names it accepts. An omitted callback ignores custom events. Named data values remain data,
including values that resemble widgets or actions.

`AgUiAdapterLimits.maxBufferedMessages` bounds retained message identities, including activity
patch baselines; its default is 512. `maxBufferedTools`, `maxToolArgumentBytes`,
`maxTextDeltaCharacters`, and the inherited provider snapshot limits remain independently bounded.
Run boundaries and `reset()` clear retained buffers. Compact chunks require upstream expansion;
phase, encrypted, raw, step, subagent, deprecated thinking, and unknown events are ignored.
See the [AG-UI adapter guide](https://github.com/aceshooting/lyra-ui/blob/main/docs/ag-ui-adapter.md)
for event mappings, routing examples, error behavior, and the supported subset.

### Limited A2UI-like graph helper

`adaptA2UiSurface(surface, typeMap, limits?)` accepts one structural graph:
`{ rootId, components: [{ id, type, props?, text?, children?: string[], action?: { id, payload? } }], data? }`.
The host-owned `typeMap` maps those type names to allowlisted widget types. Unsupported native
A2UI lifecycle messages are not accepted as graphs; the helper does not maintain surfaces,
process native data-model updates, or provide native A2UI catalog compatibility.

The result is `A2UiAdapterResult | null`: a widget-compatible `{ version: '2', root }` plus
`bindingState` when `surface.data` is present. Assign `bindingState` separately; the widget-v2
document itself never supplies controlled state. Explicit `data: null` remains `bindingState: null`.
The former `state` alias of `bindingState` was removed in 32.0.0. Input, props, action payloads and state are detached under the adapter budgets.

```ts
import { adaptA2UiSurface } from "@aceshooting/lyra-ui/ai";
import "@aceshooting/lyra-ui/components/lr-message-parts.js";
import "@aceshooting/lyra-ui/components/lr-input.js";
import { createWidgetTypeRegistry } from "@aceshooting/lyra-ui/components/lr-widget-renderer.js";

const registry = createWidgetTypeRegistry([["field", {
  tag: "lr-input", interaction: "control", props: { label: "string", value: "string" },
  bindings: { value: { event: "lr-input" } },
}]]);
const adapted = adaptA2UiSurface({
  rootId: "name-field",
  components: [{ id: "name-field", type: "Field", props: {
    label: "Name", value: { $bind: "/name" },
  } }],
  data: { name: "Ada" },
}, { Field: "field" });
const message = document.querySelector("lr-message-parts")!;
if (adapted) {
  message.widgetRegistry = registry;
  message.widgetBindingState = adapted.bindingState;
  message.parts = [{ id: "name-form", type: "data", widget: adapted.root }];
}
message.addEventListener("lr-widget-state-change", (event) => {
  if (event.detail.path === "/name") message.widgetBindingState = { name: event.detail.value };
});
```

For host-specific content, keep using `renderPart(part, index)`: return `undefined` to delegate
one part, or return a template to replace it and own its interaction. No extra part registry is
required. Widget type registries control the existing widget renderer's allowed component types,
separately from the message-part rendering hook.

### Interrupting and resuming a streamed run

`stream-interrupt` and `stream-resume` are reducer events for the host-owned transport lifecycle;
they do not open, close, or reconnect a network stream. Both carry the current `runId` and the
stream's `generation` plus next `sequence`. The reducer ignores events for a different run without
consuming its cursor. An interrupt takes `{ resumable, reason? }`, where `reason` is caller-owned,
already-localized text. It marks currently streaming message parts as interrupted and attaches that
context to those parts. Resume is accepted only while the current run interruption has
`resumable: true`, and restores only interrupted parts whose own context has `resumable: true`;
non-resumable parts stay interrupted. Keep sequence numbers increasing within a generation, and
advance the generation when starting a replacement run. `AgentStreamState.interruption` exposes
the current run context; `MessagePartBase.interruption` retains the context on each unfinished
part. Both use `MessagePartInterruption { resumable: boolean; reason?: string }`. Resuming clears
the run context and the context on resumed parts; it leaves non-resumable parts unchanged.

```ts
state = reduceAgentStream(state, {
  type: 'stream-interrupt', generation: 4, sequence: 12, runId: 'run-7',
  interruption: { resumable: true, reason: localizedDisconnectReason },
});
// Reconnect the transport in application code, then resume the same run:
state = reduceAgentStream(state, {
  type: 'stream-resume', generation: 4, sequence: 13, runId: 'run-7',
});
```

### Task-first AI composition guide

- **Render one model response:** `lr-message-parts`; use `lr-chat-message` only when the message
  shell (avatar, author, actions) is also needed.
- **Build the main prompt affordance:** `lr-prompt-input`; it already composes attachments,
  model/voice/source controls, mentions/commands, and `lr-prompt-queue`.
- **Run an agent workspace:** `lr-agent-workspace` + `reduceAgentStream()`; add
  `lr-subagent-panel` for nested runs and `lr-mcp-app` only for executable MCP App resources.
- **Show grounded output:** `lr-rag-answer`; pass claim records for `lr-claim-evidence`, use
  `lr-retrieval-compare` for retrieval tuning and `lr-rag-eval-dashboard` for run metrics.
- **Develop prompts/tools:** `lr-prompt-studio` and `lr-json-schema-viewer`.
- **Build voice sessions:** `lr-realtime-session`; it composes the existing audio visualizer,
  push-to-talk control, and transcript feed while leaving transport ownership with the host.

For catalog-bound generated views, use the independently versioned `@aceshooting/lyra-gen`
companion; its format differs from widget-v2. Read its
[integration guide](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-gen/README.md)
and installed explicit `exports` map before importing runtime modules. The
[compatibility guide](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-gen/docs/compatibility.md)
defines its 3.x contract and qualification limits; only the A2UI candidate entry is separately
experimental. Its
[guided demo](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-gen/docs/guided-demo.md)
is shipped application source with simulated data and scripted en/fr/ar replies, not an exported
runtime entry or a model service. Core locale catalogs do not translate that example-owned copy.

To connect a model to those views, use the independently versioned `@aceshooting/lyra-live`
companion: `<lr-live-chat>` (scripted, bring-your-own-key and server modes), provider connectors
over plain `fetch` (Anthropic, OpenAI-compatible presets, Gemini, Ollama, vLLM), a bounded agent
loop, a Fetch API server handler and the `lyra-live/1` wire protocol for non-Node backends. Read its
[README](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/README.md) and
[protocol](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-live/docs/protocol.md).

Family registration entry points are additive: importing
`@aceshooting/lyra-ui/components/conversation`, `/agent-tools`, or `/retrieval` registers and
exports that complete family. Granular component entry points remain the smallest bundles and are
preferred in production.

## Optional peer dependencies

All 42 peers are optional, in two groups. The 39 component-facing peers remain outside the default
install; components load them on demand where applicable. React, Svelte, and Vue are
compile-time-only peers for their matching
opt-in declaration entries (`custom-elements-jsx`, `svelte`, and `vue`): those entries emit empty
JavaScript, no component loads a framework, and Lyra ships no runtime wrapper. `llms/peers.md` is the
generated peer-role/component table. Loading and failure UI for component peers is
component-specific: viewer sections document their localized loading/error/notice states, while
`lr-include` preserves its light-DOM fallback/live region and emits `lr-include-error` when its
sanitizer is unavailable. Some components additionally issue a deduped warning. Consult the owning
component section instead of assuming every peer user renders an `<lr-skeleton>` or the same
degraded state. `lr-phone-input` is the exception to dynamic peer import: it takes a consumer-built
adapter (`loadLibphonenumberAdapter()`) rather than importing `libphonenumber-js` itself.

`@aceshooting/lyra-3d` declares `three` (`>=0.188.0 <1`) as its own optional peer dependency:
zero-Three entries (`@aceshooting/lyra-3d/graph-gl2`, `@aceshooting/lyra-3d/graph-layout`,
`@aceshooting/lyra-3d/xr`) install with `pnpm add @aceshooting/lyra-3d` alone, while
Three.js-backed entries (`/core`, `/graph`, `/points`, `/panorama`, `/model`, `/map`) also require
`three` (`pnpm add @aceshooting/lyra-3d three`). See `llms/peers.md` for component mappings.

### Bundling without an optional peer

A peer you do not install needs no bundler configuration: published peer imports build without it.
Using a component that needs a missing peer then shows that component's documented failure state at
run time, so sanitized content stays unrendered rather than falling back to raw markup.

| Toolchain | Missing peer at build time |
|---|---|
| esbuild, Angular `application` builder, Vite, Bun, Next.js | Builds. |
| webpack, Rspack, Rollup | Builds, with an unresolved-module warning for each peer. |
| Parcel | Fails. Alias the peer to nothing, as below. |

One case needs configuration: `@aceshooting/lyra-3d` installed without `three` in an application that uses
`<lr-graph>` or `<lr-knowledge-graph-explorer>`. The bundler follows the companion's `/graph` entry into
`three` and fails. Mark `three` as external: esbuild `external: ['three']`, webpack and Rspack
`externals: { three: 'three' }`. Custom node meshes and glow then fall back to the built-in drawing.

For Parcel, list each peer it reports, and its subpaths, in the application's `package.json`:

```json
{
  "alias": {
    "dompurify": false,
    "maplibre-gl": false,
    "@aceshooting/lyra-map": false,
    "@aceshooting/lyra-map/*": false
  }
}
```

To silence the webpack or Rspack warnings, ignore the peers:

```js
new webpack.IgnorePlugin({ resourceRegExp: /^(dompurify|maplibre-gl|@aceshooting\/lyra-map)(\/|$)/ });
```

A bundler that resolves a peer you did install still places it in its own lazy chunk, so installing
one does not grow the initial bundle.

<a id="experimental-docx-editing-companion"></a>

### Experimental DOCX and XLSX editing companion

Use `@aceshooting/lyra-docs` for editing; `lr-docx-viewer` and `lr-spreadsheet-viewer` remain
viewers in Lyra UI. The companion ships `<lr-docx-editor>` and `<lr-xlsx-editor>` with lazily
loaded document engines. Its installed README and
[spreadsheet editor guide](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-docs/docs/xlsx-editor.md)
own installation, admission limits, lifecycle, exact supported structures and save receipts.

```ts
import '@aceshooting/lyra-ui/theme.css';
import '@aceshooting/lyra-docs/docx/editor';
import '@aceshooting/lyra-docs/docx/editor.css';
import { createDocxSession } from '@aceshooting/lyra-docs/docx';
import '@aceshooting/lyra-docs/xlsx/editor';
import { createXlsxSession } from '@aceshooting/lyra-docs/xlsx';
```

`lr-docx-editor` provides command search (Ctrl/Command+K), bounded find excerpts and
replace-and-advance, Outline, Checks and Review panels, table formatting and local raster
image tools. Set `document-tools-placement="first-row"` to put document tools after insertion.
With `toolbar-placement="layout"`, a parent grid can place `::part(toolbar-area)` across the
page and `::part(workspace)` between sidebars. The toolbar follows its own width, and
`zoom="fit"` follows the document column. Set `--lr-docx-editor-tool-border` to style toolbar
icon borders. `toolbar-layout="auto"` fits the toolbar groups to their contents; `density="compact"`
shrinks tools without changing dialog fields. `file-actions` selects toolbar file buttons, and
cancelable `lr-new-request`/`lr-open-request` events let the host supply a template or file chooser.
[Page-wide toolbar example](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-docs/README.md#page-wide-toolbar-layout).

`createDocxSession({ mount })` supports a host-owned toolbar; it requires a
connected empty light-DOM mount. Both routes expose `can()`/`execute()`, `find()`/
`selectMatch()`/`replaceMatch()`, `outline()`/`selectOutlineItem()`, `inspectDocument()`/
`selectDiagnostic()`, and `review()`/`selectReviewItem()`. Await `execute()` before inspecting its
result or issuing a dependent command; it includes any required feature preparation. Query rows are copied, bounded
and revision-scoped; refresh after edits and pass the returned `expectedRevision` when
navigating. Queries do not save or fetch. Inspection covers body metadata only; capability
fields `preserved`, `renderable` and `editable` remain `unverified`, and the report is not
an accessibility certification.

`insertImage(source, options)` copies local raster bytes and requires explicit dimensions;
its narrow package profile includes visible styles and plain table cells at existing
paragraph/run boundaries. `replaceImage(bytes, options)` preserves selected image size,
title and description. Both use `DocxInsertImageOptions` for retained selection, revision
and cancellation. `canInsertImage()` and `canReplaceImage()` are advisory; unsupported
content refuses unchanged after canonical qualification.

Table actions cover simple topology, explicit first-row headers, current-cell vertical
alignment/shading/borders, and equal-column table width. Adding or replying to comments
and changing tracking mode require an explicit author; supported comments can be replied
to, resolved/reopened and deleted.
Only bounded simple body text insertion/deletion revisions support accept/reject;
unsupported revisions remain `readOnly`. These contracts do not qualify every native
engine gesture or promise arbitrary DOCX fidelity.

The host persists bytes explicitly: `save()` returns a receipt; call
`acknowledgeSaved(receipt)` only after durable persistence. Disconnect destroys the
session and undo history.

**Spreadsheet editing (`<lr-xlsx-editor>` and `createXlsxSession()`).** Import
`@aceshooting/lyra-docs/xlsx/editor` to register `<lr-xlsx-editor>` (no separate stylesheet is
required), or `@aceshooting/lyra-docs/xlsx/editor.class` for the class only. For headless or
host-owned UI flows, import `createXlsxSession()`, `inspectXlsxPackage()`, and `fetchXlsxBytes()`
from `@aceshooting/lyra-docs/xlsx`. The editor opens, edits and saves `.xlsx`, `.xlsm`, `.xltx` and
`.xltm` workbooks in place, changing only edited cells while preserving styles, charts, comments,
macros and custom parts (formulas are retained and editable without being recalculated; macros never
run). It exposes `open()`, `openUrl()`, `close()`, `setCells()`, `undo()`, `redo()`, `save()`,
`exportBytes()`, and `acknowledgeSaved(receipt)`, emits cancelable `lr-open-request`,
`lr-before-open` and `lr-cell-edit-request`, and reads translations from the `xlsx-editor` family in
`@aceshooting/lyra-translations`. See the
[companion README](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-docs/README.md)
and [spreadsheet editor guide](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-docs/docs/xlsx-editor.md)
for complete public types, bounds and guarded examples.
