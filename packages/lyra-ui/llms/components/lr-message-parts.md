<!-- GENERATED from llms/conversation/lr-message-parts.md -->

# `lr-message-parts`

- **Import** `import '@aceshooting/lyra-ui/components/lr-message-parts.js';` (stable alias, registers tag)
- **Class** `LyraMessageParts`, unregistered from `@aceshooting/lyra-ui/components/conversation/message-parts/message-parts.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `7.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `dompurify`, `marked`; `katex`, `shiki` only for extra features — see `llms/peers.md`
- **Themeable via** 27 parts, 5 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-message-parts`

Set `label` to name the message-part group. A non-empty host `aria-label` takes precedence (whitespace-only values fall through to `label`; an explicit empty value suppresses the default name). Retry and Resume buttons whose names would be equal also get their position, such as "(1 of 2)". `.strings` forwards to built-in composed children. When `max-rendered-parts` hides earlier parts, `::part(window-notice)` displays a localized count and exposes the number in `data-omitted`. The Resume control accepts the shared `--lr-button-*` tokens and exposes the operable button through `::part(resume)`.

Ordered renderer for provider-neutral `MessagePart[]`: text, reasoning, tool call/result, citation,
attachment, data/widget, audio, and error parts can interleave without flattening stream order.
Built-in text and reasoning Markdown receives each part's `state === 'streaming'` hint and renders
as Markdown while it arrives. Until the Markdown element has loaded, or when it cannot be loaded, the source text shows. `streaming-render="plain"` displays accumulated plain text without
parsing or highlighting instead. Replacing that same-id part with `state: 'complete'`
parses and renders the final content.
Built-in reasoning, tool, citation, attachment, JSON, widget and retry-button renderers register
on first use. A localized loading placeholder is visible while the import is pending; a failed
import shows a localized error and emits `lr-render-error`. Text-only messages do not load those
renderer implementations. Audio uses the browser's native audio element. A custom `renderPart`
that replaces a part does not load that part's built-in renderer.
Citation badge ranks are precomputed in one linear pass per render, rather than rescanning and
allocating every preceding part for each citation in a citation-heavy or growing message.

Direction: built-in text and reasoning parts inherit `<lr-markdown>`'s code direction, so code reads
left-to-right inside a right-to-left document. `lr-message-parts` forwards no Markdown part, so that
nested code direction cannot be overridden from outside with `::part()`. In plain mode each text
and reasoning part uses its own first-strong text direction.

**Properties:** `parts: MessagePart[] = []` (attribute: false); `contentMode: MessagePartsContentMode =
'markdown'` (attribute `content-mode`, reflected) and `withoutReasoning: boolean = false` (attribute
`without-reasoning`, reflected) — omits reasoning parts;
`streamingRender: MarkdownStreamingRender = 'progressive'` (attribute `streaming-render`, not reflected)
and `codeBlockHeader: boolean = false` (attribute `code-block-header`) — forwarded to built-in text
and reasoning Markdown parts while `contentMode="markdown"`. The default renders
Markdown during a streaming part, `plain` shows its source as text; the header adds the
source language label and localized copy action to built-in code blocks.
These settings do not replace the `MessagePart.state` lifecycle or affect `contentMode="plain"`.
The untrusted-content switches reach the same built-in Markdown parts, with `<lr-markdown>`'s own
defaults: `htmlMode: 'sanitize' | 'escape' | 'trusted' = 'sanitize'` (attribute `html-mode`),
`withoutImages: boolean = false` (attribute `without-images`), `linkTarget: string | null = '_blank'`
(attribute `link-target`), `linkSchemes?: string` (attribute `link-schemes`) and `maxHeight: string = ''`
(attribute `max-height`). For model-authored messages set `without-images` (and narrow
`link-schemes`) here instead of re-implementing text parts through `renderPart`:
`<lr-message-parts without-images link-schemes="https"></lr-message-parts>`.
`without-images` also covers widget parts: an image widget shows its file name instead of the image.
It knows `lr-media-card` and the Markdown elements in `widgetRegistry`. A media card type of your own
keeps its source only when its `forcedProps` set `kind` to `'video'` or `'file'`, because a `kind` from
the message is not trusted. Any other element that you register there, and everything that
`renderPart` or `fenceRenderers` returns, stays yours.
`fenceRenderers?: MarkdownFenceRenderers` (attribute: false) — forwarded the same way; renders fenced
blocks of chosen languages, such as Mermaid diagrams (see `<lr-markdown>`).
`maxRenderedParts: number = 0` (attribute `max-rendered-parts`) — `0` (the default) renders every
part, unbounded; a positive value windows rendering to the newest N
parts without touching the host's `parts` data. Citation ranks are unaffected by the window: they
are still derived from the full sequence first, in the same linear prepass, so a badge's number
stays stable even once an earlier citation rolls out of the rendered window. Opt in for a message
that can grow an unusually large number of interleaved parts (e.g. a long agentic run with many
tool-call/tool-result pairs), where unbounded live DOM can visibly stall the main thread.
`renderPart?: MessagePartRenderer` (attribute: false) — returning `undefined` for a part delegates
it to the built-in renderer, keeping every built-in affordance intact; any other return fully
replaces that part's built-in rendering, including every interactive affordance the built-in
renderer would otherwise wire up for it (the `error` part's retry button's `lr-part-retry`, a
`citation` part's activation `lr-citation-select`, and the composed `<lr-tool-call-chip>`/
`<lr-tool-result-view>`/`<lr-attachment-chip>`/`<lr-widget-renderer>` children's own events) — a
host overriding an interactive part type must reimplement whatever of that interaction it still
wants; `label?: string` (sets the group's accessible name, overridden by a host `aria-label` and
suppressed by an explicit empty string);
`toolDisplay: MessagePartsToolDisplay = 'chip'` (attribute `tool-display`, reflected, including the
default — every instance carries `tool-display="chip"` until set, like `content-mode="markdown"`).
`renderPart` is called exactly once per rendered part, in order, in both tool displays, and its
output is the host's own: it is never masked by `redactedFields`. A `renderPart` that throws falls back to the built-in rendering of that part.

`widgetRegistry: LyraWidgetTypeRegistry = DEFAULT_WIDGET_TYPE_REGISTRY` (property only) forwards
an immutable registry created by `createWidgetTypeRegistry()` to every built-in widget part.
`widgetBindingState?: unknown` (property only) forwards explicit controlled state; `null` is a real
value. This state takes a bounded, clone-owned snapshot on assignment. Handle
`lr-widget-state-change` and reassign the next state yourself. Parts share this state, so their
JSON Pointer bindings must refer to the intended host-owned paths. Registry entries only describe
allowed types: applications must still register custom mapped components using granular imports.
Parts are compared by id and content. When a new `parts` array changes one part, such as text that
grows while it streams, every other part keeps its rendered content and state: its component gets no
new data, so its renderers do not run and its events (`lr-search-change`, `lr-render-error`) do not
fire again. A part that holds a `Map` or `Set` always counts as changed.

Widget documents are cached by the unique part id and their bounded snapshot content. Unrelated
text writes preserve the existing widget document, while a changed widget root invalidates it.
Removing a part, windowing it out, or disconnecting releases its cached document. This cache does
not change widget-v2 validation, identity rejection, or controlled-state ownership.


Unsupported direct or `content-mode` attribute values normalize and reflect as `markdown`;
unsupported `tool-display` values normalize and reflect as `chip`.

**Interruption.** `MessagePartState` also accepts `interrupted`, with optional
`interruption: { resumable: boolean; reason?: string }`. The accumulated content stays visible,
alongside localized interruption text and the host-provided reason. A resumable interrupted part
shows a resume button that emits controlled `lr-part-resume` (`{ part }`, clone-owned snapshot,
bubbling and composed). It does not mutate the part or reconnect. `disabled: boolean = false`
disables built-in retry and resume actions; custom renderers own their controls. Custom rendering
replaces interruption controls too. An interrupted tool result remains a separate visible part in
block display so its interruption and resume action stay reachable.

**Tool display.** `MessagePartsToolDisplay = 'chip' | 'block'` (exported from the class module).
`chip` (the default) renders a `tool-call` part as `<lr-tool-call-chip>` and a
`tool-result` part as a separate `<lr-tool-result-view>`. `tool-display="block"` renders each
`tool-call` through one collapsed `<lr-tool-call-block>` (header `Used web_search`, status glyph,
duration; expanding shows arguments, error and result in place) and pairs it with its result:

- The first rendered, non-custom `tool-call` per non-blank `invocation.id` pairs with the first
  rendered, non-custom `tool-result` whose `invocationId` matches, wherever that result sits in the
  window (a result before its call still folds into the call's position). The folded result part
  renders nothing — no wrapper — but still counts toward `max-rendered-parts`.
- Everything else renders as in chip display: unpaired results, a result whose call is outside the
  rendered window, duplicate results after the first, and custom-rendered calls or results. A
  second call part with the same invocation id renders its own unpaired block.
- The block binds `name`, `displayName`, `callId` and `args` from the invocation, and `redactedFields` from the
  invocation-level paths described under redaction below; `result` from
  the paired part (else `invocation.result`); `error` from the paired part when it carries one (else
  `invocation.error`); and `durationMs = endedAt - startedAt` when both are set (else no duration).
  `expanded` is never bound, so a user-expanded block stays open across `parts` updates.
- Block status, first match wins: invocation `denied` → `denied`; invocation `incomplete` (a call
  that ended without a result, 21.1.0) → `incomplete`, whatever result part is paired; invocation
  `error` or a paired error result → `error`; a paired result still `streaming` → `running`; any paired result →
  `success`; otherwise the invocation's own status (an unknown value → `pending`), so a call still
  waiting on its result keeps showing `pending`/`running`.
- The tool-call wrapper stretches to the message width in block display.

**Display name in both displays** (21.1.0). An invocation's `displayName` (the application's own,
already-translated tool label) is bound to the chip's or the block's `displayName`, so the visible
and announced tool name is the translated one while `name` still selects the result renderer and
is still what `lr-tool-call-chip-select` and `lr-render-error` report. A non-string value is not
forwarded.

**Redaction in both displays.** An invocation's `redactedFields` (dotted paths rooted at
`args`/`result`/`error`, see `<lr-tool-call-block>`) masks every built-in rendering of its payload
with the localized `Value hidden`: in block display the block's details; in chip display, and for
unfolded results in block display, the chip's `summary` (the invocation error) and a standalone
result part's result and error text. The paths come from the first `tool-call` part for that
invocation id in the full `parts` sequence — for blocks too — so a windowed-out call still masks its
standalone result, and a later call part for the same id cannot unmask what the first one hid. With no `redactedFields` anywhere, nothing is cloned and every binding receives the
original reference.

`MessagePartRenderer = (part: MessagePart, index: number) => unknown`; `MessagePartsToolDisplay =
'chip' | 'block'`; `MessagePart` and its discriminated part shapes come from the
`@aceshooting/lyra-ui/ai` subpath. `MessagePartsToolDisplay` is exported from the component module
(`@aceshooting/lyra-ui/components/lr-message-parts.js`, or the side-effect-free
`message-parts.class.js`). `MarkdownStreamingRenderMode = 'plain' | 'progressive'` is exported from the `lr-markdown` and
`lr-markdown-core` component modules. Tool results are a strict
success/error union: a success has `result` and cannot have `error`; an error has `error` and may
retain partial `result`. Audio is a single `{ type: 'audio'; src?; transcript?; mimeType? }` part,
and data parts carry exactly one of `data` or `widget`. Empty ids and later duplicate occurrences
are ignored so each rendered identity and announcement remains unambiguous.

**Events:** `lr-citation-select` (`{ citation }`), `lr-part-retry` (`{ part }`), `lr-part-resume` (`{ part }`). Composed child
events pass through unchanged: `lr-anchor-result`, `lr-citation-open`, `lr-copy`, `lr-copy-error`,
`lr-highlight-activate`, `lr-link-activate`, `lr-preview-request`, `lr-remove`, `lr-render-error`, `lr-retry`,
`lr-search-change`, `lr-text-select`, the cancelable `lr-toggle-request` and committed `lr-toggle`
(from reasoning panels and tool-call blocks), `lr-tool-call-chip-select`, `lr-widget-action`,
and `lr-widget-state-change`.
In block display, `lr-toggle` also arrives from tool-call blocks (`{ expanded, callId }`) and
`lr-render-error` from an expanded block carries `callId`; `lr-tool-call-chip-select` is not
emitted. Tool errors are never announced; only `error` parts are.

**CSS parts:** `window-notice` (count of omitted items), `base`, `part`, `part-streaming`, `part-interrupted`, `interruption`, `resume`, `resume-host` (the element around the resume button), `text`, `reasoning`, `tool-call`, `tool-result`,
`tool-result-error`, `citation`, `attachment`, `data`, `audio`, `audio-control`,
`audio-transcript`, `error`, `retry`, `limit` (localized notice shown when `parts` or `widgetBindingState` exceeds the collection input limit). Block display forwards five block parts:
`tool-block-header`, `tool-block-body`, `tool-block-args`, `tool-block-result`,
`tool-block-error`.

**Themeable custom properties:** `--lr-message-parts-streaming-color` (default
`var(--lr-color-text-quiet)`) controls a streaming wrapper's inherited text color.
`--lr-message-parts-audio-transcript-color` (default `var(--lr-color-text-quiet)`) controls an
audio transcript's text color. Error parts have separate
`--lr-message-parts-error-border-color` (default `var(--lr-color-danger)`),
`--lr-message-parts-error-bg` (default `var(--lr-color-danger-quiet)`), and
`--lr-message-parts-error-color` (default `var(--lr-color-danger)`) hooks. All five are inline
fallbacks, so setting one on an ancestor rethemes only that state longhand.

**Slots:** none. **Optional peer deps:** those of composed content only: Markdown can use
`marked`/`dompurify`, and code content can use `shiki`; every composed primitive retains its own
fallback.

Error parts remain ordinary visible content. After the initial baseline, each newly added error-part
`id` is also appended through the shared assertive light-DOM announcement sink, using the caller's
message or the localized fallback. Existing history and reconnect renders stay silent; removing an
error id and later adding it again creates a new announcement.

```ts
import "@aceshooting/lyra-ui/components/lr-message-parts.js";
```

```html
<lr-message-parts
  tool-display="block"
  code-block-header
></lr-message-parts>
```

**Additional API surface:**

- `lr-anchor-result` event — Passthrough from rendered Markdown.
- `lr-citation-open` event — Passthrough from a rendered citation's full-preview action.
- `lr-copy` event — Passthrough from rendered JSON content or a Markdown code-block header.
- `lr-copy-error` event — Passthrough from rendered JSON content or a Markdown code-block header.
- `lr-highlight-activate` event — Passthrough from rendered Markdown.
- `lr-link-activate` event — Passthrough from rendered Markdown.
- `lr-preview-request` event — Passthrough from a rendered attachment. Not cancelable.
- `lr-remove` event — Passthrough from a rendered attachment.
- `lr-render-error` event — Passthrough from rendered Markdown, tool-result, or widget content, or
  tool-call block (`callId` included).
- `lr-retry` event — Passthrough from a rendered attachment.
- `lr-search-change` event — Passthrough from rendered JSON content.
- `lr-text-select` event — Passthrough from rendered Markdown.
- `lr-toggle-request` event — Cancelable passthrough from a rendered reasoning panel or tool-call
  block, before its header activation commits.
- `lr-toggle` event — Passthrough from a rendered reasoning panel or tool-call block.
- `lr-tool-call-chip-select` event — Passthrough from a rendered tool-call chip.
- `lr-widget-action` event — Passthrough from a rendered declarative widget.
- `lr-widget-state-change` event — Passthrough from a rendered controlled widget.

`codeBlockHeader: boolean = false` (attribute `code-block-header`) forwards to both built-in
text and reasoning Markdown elements. A custom `renderPart` replaces the built-in renderer and
its header. `lr-copy-error` passes through the immutable failed clipboard outcome.
