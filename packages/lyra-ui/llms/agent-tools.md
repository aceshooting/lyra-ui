## `lr-tool-call-chip`

Event details include `invocationId` alongside `callId` for correlation. Activation also emits `lr-tool-activate` with `{ invocationId }`.

A compact inline pill representing one tool/function call an agent made mid-conversation, e.g.
`web_search: Searching web…` with a `running` spinner. First-party invention (no Web Awesome
equivalent). It owns no detail surface of its own — activating it (click or Enter/Space while
focused) fires `lr-tool-call-chip-select`; a consumer wires that to opening a
`<lr-tool-result-dialog>` (or anything else) at the call site, keeping the chip reusable wherever
a compact call summary is useful, with or without a detail surface behind it.

Removing `category` or `summary` hides that optional text; assigning either attribute again restores
its content.

**Properties:**

- `name: string = ''` — the tool/function name, e.g. `web_search`
- `accessibleLabel: string | null = null` (attribute `aria-label`) — names the chip's button in place
  of its computed name (category, name, summary, status and duration); an empty or whitespace-only
  value keeps the computed name, since the button must stay named
- `displayName?: string` (attribute `display-name`, 21.1.0) — the application's own,
  already-translated label for the tool (e.g. `Lecture d’un fichier`). It replaces `name` in the
  visible `name` part and the chip's accessible name only; `lr-tool-call-chip-select` still reports
  the raw `name`. Unset or empty shows `name`
- `category: string = ''` — optional grouping label, e.g. `research`
- `status: 'pending'|'running'|'success'|'error'|'denied'|'incomplete' = 'pending'` (reflected) —
  drives the glyph, accent color, and `status-text`; same status vocabulary as
  `<lr-tool-result-dialog>` so a call's chip and its detail dialog always agree; `incomplete`
  (21.1.0) is a call that ended without a result (an interrupted stream, a cancelled run) and reads
  `Incomplete` (`statusIncomplete`) with its own static glyph in the neutral `pending` tone; an
  unknown value normalizes and reflects as `pending`
- `summary: string = ''` — short human-readable status text, e.g. `Searching web…`
- `durationMs?: number` (attribute `duration-ms`) — how long the call took, in milliseconds; the
  `duration` part is omitted entirely when unset
- `icon: string = ''` — literal icon hint (e.g. an emoji) rendered when the `status-icon` slot is empty;
  ignored once anything is assigned to `slot="status-icon"`
- `callId: string = ''` (attribute `call-id`) — unique identifier for this invocation, echoed back
  in `lr-tool-call-chip-select`'s detail so a listener can correlate the click with the call it fired for
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — shows the open detail tooltip in the browser top layer, placed `fixed` whatever
  `--lr-positioning-strategy` resolves to, so it paints above a sibling surface stacked higher than a
  `z-index`ed fixed or sticky header, toolbar or rail it sits in. No DOM node moves; it leaves the top
  layer once it settles closed, applies live while open, and without Popover API support keeps its
  ordinary `z-index`.
  The tooltip stacks at the chip's leased `--lr-overlay-stack-index`, falling back to
  `--lr-layer-dropdown`

**Events:** `lr-tool-call-chip-select` (`detail: { name: string; callId: string; invocationId: string }`) — fired on
click or Enter/Space activation of the pill, exactly once per activation. `lr-tool-activate`
(`detail: { invocationId: string }`) identifies the activated invocation.

**Methods:** `focus(options?)`, `blur()`, and `click()` delegate to the internal native chip
button, so programmatic focus/activation reaches the same semantic owner as pointer and keyboard
interaction.

**Slots:** default (rich tooltip/detail content — e.g. the tool's raw arguments or a short preview —
shown in a floating tooltip on hover or keyboard focus (the focused control matches `:focus-visible` and no pointer press preceded it); nothing renders at all, no hover affordance, when this
slot is empty), `status-icon` (overrides the built-in per-status glyph; otherwise the `icon` prop or
built-in glyph appears)

**CSS parts:** `base` (the clickable `<button>`), `icon`, `label` (wrapper around `category`, `name`,
`summary`), `category`, `name` (the tool name, or `display-name` when set), `summary`, `meta` (wrapper around `status-text` and `duration`),
`status-text`, `duration`, `tooltip` (the floating detail popup, only meaningful while open)

**Themeable custom properties:** `--lr-tool-call-chip-spin` (default `var(--lr-duration-ambient) linear`,
i.e. `1.8s linear` at the shipped token value and `0.001ms linear` under
`prefers-reduced-motion` — running-icon animation duration/timing) and `--lr-transition-ambient`
(default `1.8s ease-in-out` — pending-icon pulse duration/timing).
`--lr-tool-call-chip-accent`, `--lr-tool-call-chip-bg`, and `--lr-tool-call-chip-border` are public
component hooks whose private defaults follow `status` (e.g. `pending` and `incomplete` →
`--lr-color-text-quiet`/`--lr-color-surface`/`--lr-color-border`; `running` → brand; `success` →
success; `error` → danger; `denied` → warning). Set them on an ancestor to retheme a subtree or
directly on one chip; either public value remains authoritative in every status. Shared tokens
referenced: `--lr-color-text-quiet`, `--lr-color-surface`, `--lr-color-border`,
`--lr-color-brand`/`-brand-quiet`, `--lr-color-success`/`-success-quiet`,
`--lr-color-danger`/`-danger-quiet`, `--lr-color-warning`/`-warning-quiet`, `--lr-color-text`,
`--lr-space-xs/-s/-m`, `--lr-radius-pill`, `--lr-shadow-m`, `--lr-focus-ring-*`,
`--lr-transition-interactive`.

> Retheming a group of chips from outside `<lr-tool-call-chip>` (e.g. per-tool or per-status
> colors)? Set the component hooks above on their ancestor wrapper. Use `--lr-theme-*` instead only
> when changing a shared semantic palette input for the entire subtree.

The anchored detail tooltip is a floating surface and paints from the **shared overlay-surface family** (16.0.0):
`--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default
`var(--lr-color-border-subtle)`) and `--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`). None is
declared on `:host`, so one declaration on `:root` — or on any ancestor, to scope it — retints this
surface together with every other floating surface in the library. `--lr-overlay-radius` (default `var(--lr-radius-container)`) is the matching corner radius.

`--lr-positioning-strategy` (16.0.0) — the detail tooltip reads this same cascading
`absolute`/`fixed` override documented on `<lr-popover>` when it is (re)positioned, falling back to
its own `fixed` default when nothing is set. There is no per-instance `positioning-strategy`
property on `<lr-tool-call-chip>`; set the custom property on `:root`, a theme, or one clipping
ancestor to change every unset chip beneath it.

**Optional peer deps:** none.

```html
<lr-tool-call-chip
  name="web_search"
  category="research"
  status="running"
  summary="Searching web…"
  duration-ms="820"
  call-id="call_123"
>
  <code>{"query": "lyra ui components"}</code>
</lr-tool-call-chip>
<script type="module">
  document
    .querySelector("lr-tool-call-chip")
    .addEventListener("lr-tool-call-chip-select", (e) => openDetail(e.detail.callId));
</script>
```

The default slot's tooltip uses the same `'top-start'` placement as `<lr-combobox>`'s listbox, and
appears/disappears instantly
on hover or keyboard focus, and on blur/mouseleave, with no fade transition and no "pointer moved into the tooltip"
tracking — it's documented as read-only preview content, not an interactive surface meant to retain
focus of its own. `denied` gets its own warning-toned glyph and color (a policy rejection, not a
runtime failure) distinct from `error`'s danger tone, matching `<lr-tool-result-dialog>`'s
identical status vocabulary so a call reads the same way in both places. Duration formatting is
sub-1000ms `"820ms"`, else trimmed to at most one decimal of seconds (`"1.5s"`, `"2s"`).

**Known gotchas:**

- meaningful default-slot text or element content enables the preview tooltip; whitespace-only
  text does not. A text preview needs no wrapper, and the preview remains inert and noninteractive
- the native button always keeps its purpose-specific generated name (`"name — summary — Status —
duration"`). A host `aria-label` remains on the host and is not cloned onto that button; even an
  explicit empty host label never leaves the actionable button unnamed
- the `status-icon` slot is decorative by contract. Its wrapper is both `aria-hidden` and `inert`, so do
  not place links, buttons, or other controls there; use the chip activation or detail slot instead
- Escape only dismisses the tooltip when it's open; it does not fire any event or otherwise affect
  `status`/`open` state, since the chip has no "open" state of its own beyond the tooltip
- An open tooltip participates in shared Escape ordering even while only hovered, deferring to a
  genuinely topmost overlay opened on top of it

---

**Pointer-state tokens:** `--lr-tool-call-chip-hover-border-color` (default `var(--lr-color-brand)`).

## `lr-tool-result-view`

Unknown status values resolve to `success`. A committed status change emits `lr-status-change` with `{ status }`.

Renders a tool call's result via whichever custom renderer a host app has registered for it,
falling back to `<lr-json-viewer>` whenever no renderer matches, a candidate renderer's
`matches()` predicate throws during dispatch, a renderer's optional `load()` rejects, or its
`render()` throws. First-party invention (no Web Awesome equivalent). This component
owns none of the actual visual weight of a populated tool result — that's entirely whatever the
registered renderer returns; `<lr-tool-result-view>` is just the dispatch + fallback + loading-state
shell around it.

Direction: a text fallback (`::part(fallback-text)`) uses `unicode-bidi: plaintext`, so each line takes the direction of its own first strong character — JSON reads left-to-right and an Arabic line right-to-left inside either document direction. WebKit resolves this once per block from its first strong character rather than per line.

**Properties:**

- `registry?: ToolRendererRegistry` (property only, no attribute) — a custom
  `ReadonlyMap<string, ToolRendererDefinition>` to dispatch against instead of the module-level
  default registry (see `registry.ts` below). Assignment synchronously copies at most 10,000
  entries behind a frozen readonly facade. Later mutation of the source map is not observed;
  create and reassign a new map to update dispatch. Definition records are cloned and frozen while
  callback identities are retained; lazy-load caching remains stable per assigned snapshot.
- `toolName: string = ''` (attribute `tool-name`) — the tool's name; the primary dispatch key
- `result: unknown` (property only, no attribute) — the tool call's result payload, handed to the
  matched renderer's `render()` (and to `matches()` for shape-based dispatch, and to the
  `<lr-json-viewer>` fallback)
- `args: unknown` (property only, no attribute) — the tool call's original arguments, if available,
  handed to the matched renderer's `render()` alongside `result`
- `fallback: ToolResultFallback = 'json'` (reflected), where exported `ToolResultFallback =
'json' | 'text'` — fallback-kind selector. `"json"` (the default) is
  an unconditional `<lr-json-viewer>`. `"text"` renders a _string_ `result` as preformatted text
  instead — falling back to the `"json"` behavior when `result` isn't a string, so setting
  `fallback="text"` defensively against an unpredictable result shape never renders broken output.
  Foreign runtime values normalize to the reflected `"json"` default.
- `copyable: boolean = false` (reflected) — shows a copy-to-clipboard affordance alongside the
  fallback view, for either `fallback` kind: forwarded to `<lr-json-viewer>`'s own `copyable` for
  `"json"`, or a `<lr-copy-button>` rendered next to the text for `"text"`.
- `status: 'pending'|'running'|'success'|'error'|'denied'|'incomplete' = 'success'` (reflected) — the outcome of
  the currently-rendered result, as reported by the matched renderer's own `context.reportStatus()`
  (see below). Reset to `'success'` immediately before every `render()` call, so a renderer that
  never calls `reportStatus` — including any 2-arg renderer — leaves it at that default, and a later renderer that stays quiet doesn't
  inherit a stale outcome left behind by a previous one. Same status vocabulary as
  `<lr-tool-result-dialog>`/`<lr-tool-call-chip>`.

**Events:** `lr-render-error` (`detail: { toolName: string; error: unknown }`) — fired immediately
before falling back to `<lr-json-viewer>`, whether because no renderer matched, a candidate
renderer's `matches()` predicate threw during dispatch, a renderer's `load()` rejected, or its
`render()` threw. `lr-status-change` (`detail: { status: ToolStatus }`) reports a committed
status change with its normalized status.

**Registration:** In browser bundles, the JSON viewer, standalone copy button, and loading skeleton
register only when their corresponding fallback or loading view renders. A successful synchronous custom
renderer and plain text with copying disabled load none of those children. The host's
`updateComplete` waits for the deferred registration and its child's first update when needed. On Node,
the standard `@aceshooting/lyra-ui/components/lr-tool-result-view.js` entry registers its fallback
children before server rendering.

**Slots:** none.

**CSS parts:** `base` — the root wrapper around the resolved renderer's output (or the loading/
fallback view); it keeps `aria-busy="true"` while a lazy renderer is loading and explicitly returns
to `aria-busy="false"` afterward. `fallback-text` — the `<pre>` element for the `fallback="text"` kind's preformatted
result text (only present in that mode). `fallback-copy` — the `<lr-copy-button>` shown when
`copyable` is set alongside the `fallback="text"` kind (only present when both are set).

**Themeable custom properties:** `--lr-tool-result-view-font` (default `var(--lr-font-mono)`, the
library's shared monospace stack, so a `--lr-theme-font-family-mono` override reaches it) — only used by the
`fallback="text"` kind's `[part='fallback-text']`. Otherwise none — the component's own styling is
deliberately minimal; all visible styling comes from whatever renderer/`<lr-skeleton>`/
`<lr-json-viewer>`/`<lr-copy-button>` child is currently mounted.

**Optional peer deps:** none required by the component itself — individual registered renderers may
of course pull in whatever they need (a charting library, a markdown renderer), which is exactly what
the lazy `load()` path in the registry exists for.

```html
<lr-tool-result-view tool-name="get_weather"></lr-tool-result-view>
<script type="module">
  const view = document.querySelector("lr-tool-result-view");
  view.result = { tempC: 21, condition: "cloudy" };
  view.args = { city: "Brussels" };
  view.addEventListener("lr-render-error", (e) => console.warn("renderer failed", e.detail));
</script>
```

### `registerToolRenderer()` and the tool-renderer registry (`registry.ts`)

A type-keyed dispatch registry — a tiny plugin system so a host app can teach
`<lr-tool-result-view>` how to draw the result of e.g. a `get_weather` or `run_query` tool call
without this library knowing anything about either. Every registered instance dispatches against
this same module-level registry unless a given `<lr-tool-result-view>`'s `registry` property is
set to a different readonly map snapshot.

**`ToolRendererDefinition`** — an exclusive
`DirectToolRendererDefinition | LazyToolRendererDefinition` union. Runtime registration, custom
registry lookup, and loaded-module boundaries validate the same shape, so plain JavaScript cannot
silently register `{}`, combine `render` with `load`, or cache an invalid loaded definition:

- direct: `render: (result: unknown, args: unknown, context?: ToolRenderContext) => unknown` and
  `load?: never` — renders the
  result (and the args that produced it) as UI. Typed as `unknown` rather than Lit's
  `TemplateResult` so any lit-html-renderable value works (a plain string, a DOM node, an array of
  templates) — consumers already own their own Lit import and don't need this module to add one.
  The 3rd `context` argument is additive: it's the _last_ positional parameter, so a pre-existing
  2-arg `render(result, args)` function stays assignable to this type unchanged — JS/TS function
  assignability allows an implementation with fewer parameters than its declared type. Direct
  callers may omit `context`; component invocations always provide it. Use
  `context?.reportStatus(status)` (see `ToolRenderContext` below) to signal a non-throwing outcome
  — e.g. an application-level failure the renderer still drew real UI for — instead of throwing,
  which discards that UI for the `<lr-json-viewer>` fallback instead
- either branch may include `matches?: (payload: unknown) => boolean` — facade/shape-based dispatch predicate, consulted only
  when no exact `toolName` key matches (see dispatch order below); only ever consulted _before_
  `load` resolves when supplied inline at registration time — a definition that needs shape-based
  dispatch and also wants to lazy-load its `render` should register a lightweight synchronous
  `matches` up front alongside `load`
- lazy: `load: () => Promise<DirectToolRendererDefinition | { default:
DirectToolRendererDefinition }>` and `render?: never` — lazy loader
  for a code-split renderer, so a host app can defer the cost of a rarely-used or heavy renderer
  (e.g. one pulling in a charting library) instead of paying for it on every page that merely
  registers it. Resolves to either a definition directly, or a `{ default }`-shaped module namespace
  object, so `load: () => import('./my-renderer.js')` works unmodified when that module's default
  export is itself a `ToolRendererDefinition`

**`ToolRenderContext`** — the shape of `render()`'s 3rd argument:

- `reportStatus: (status: ToolStatus) => void` — reports this render's outcome without
  throwing. `ToolStatus` is `'pending' | 'running' | 'success' | 'error' | 'denied' |
  'incomplete'`, the same union `<lr-tool-result-dialog>`/`<lr-tool-call-chip>` use, re-exported
  from this module. Calling
  it is entirely optional: a renderer that never calls it leaves `<lr-tool-result-view>`'s `status`
  property at its default, `'success'`. This threads through the lazy `load()` path exactly the
  same way — a `render()` resolved via `load()` receives the same 3rd `context` argument as one
  registered directly.

```ts
registerToolRenderer("run_query", {
  render: (result, _args, context) => {
    if ((result as { rows?: unknown[] })?.rows === undefined) {
      context?.reportStatus("error");
      return html`<p class="query-error">The query returned no result set.</p>`;
    }
    return html`<query-result-table
      .rows=${(result as { rows: unknown[] }).rows}
    ></query-result-table>`;
  },
});
```

**Exports:**

- `registerToolRenderer(name: string, def: ToolRendererDefinition): void` — registers (or
  overwrites) the renderer for `name` in the module-level default registry
- `getDefaultToolRendererRegistry(): ToolRendererRegistry` — returns the default `Map` that
  `registerToolRenderer()` writes to and every `<lr-tool-result-view>` reads from unless its own
  `registry` prop is set
- `findToolRenderer(toolName: string, payload: unknown, registry?: ToolRendererRegistry):
ToolRendererDefinition | undefined` — the dispatch function `<lr-tool-result-view>` calls
  internally on every resolve; exposed for direct use too
- `loadToolRenderer(def: ToolRendererDefinition): Promise<DirectToolRendererDefinition>` — resolves `def`
  to a definition guaranteed to carry a real `render`, awaiting/unwrapping `def.load()` when present
  (or returning `def` unchanged otherwise)
- `clearToolRenderers(): void` — clears the default registry and its `load()` cache; a reset for
  test isolation or hot-module reload (mounted views keep their resolved renderer until they resolve again)

**Dispatch order** (`findToolRenderer`), exactly as `<lr-tool-result-view>`'s own `resolve()` uses
it:

1. An exact `toolName` key match in the registry.
2. Failing that, the first entry — in registration order, since a `Map` already iterates that way —
   whose `matches(payload)` returns `true`. Useful when several tool names share one result shape
   (e.g. every `*_search` tool returning `{ results: [...] }`) or when the caller doesn't reliably
   know the tool name at all.
3. `undefined` if neither matches — `<lr-tool-result-view>` falls back to `<lr-json-viewer>` and
   fires `lr-render-error`.

Once a definition is found, if it carries `load`, `<lr-tool-result-view>` shows a
decorative `<lr-skeleton shape="rect" height="4rem">` while `loadToolRenderer()` resolves it.
The nested skeleton has announcements disabled; the stable `base` busy state and an ordinary,
visually hidden localized Loading label expose the in-progress state without creating a shadow-root
live region. The resolved
`load()` promise is cached keyed by _definition object identity_ (a `WeakMap`, not by tool-name
string) — two different registries that happen to reuse the same tool-name string get independently
cached loads, and any given lazy definition's `load()` runs at most once no matter how many times
it's dispatched to, across every `<lr-tool-result-view>` instance that resolves to it. A **rejected**
`load()` is _not_ cached — nor is a load that resolves to an invalid/another-lazy definition. The
definition stays registered, so a later resolution attempt (e.g. after a transient network failure)
gets a fresh `load()` call rather than being stuck replaying one failed promise forever.

```ts
import { registerToolRenderer } from "@aceshooting/lyra-ui/components/agent-tools/tool-result-view/registry.js";

registerToolRenderer("get_weather", {
  render: (result, args) =>
    html`<weather-card .data=${result} .city=${args?.city}></weather-card>`,
});

// Lazily loaded, shape-based fallback for every *_search tool:
registerToolRenderer("web_search", {
  matches: (payload) =>
    typeof payload === "object" && payload !== null && "results" in payload,
  load: () => import("./search-result-renderer.js"), // default export is a ToolRendererDefinition
});
```

**Known gotchas:**

- `<lr-tool-result-view>` re-resolves (re-runs the full dispatch → load → render pipeline)
  whenever `toolName`, `result`, `args`, or `registry` changes, or on first update — a stale
  in-flight `load()` superseded by a newer change is detected via an internal generation counter and
  its result is discarded rather than clobbering a more recent render
- registering under the same `name` twice silently overwrites the earlier definition — there is no
  warning or error
- `matches` is a linear scan over every registered definition's `matches` in registration order; it
  only runs when the exact-name lookup misses, so tool names with a direct registration never pay
  that scan cost
- `status` is reset to `'success'` immediately before every `render()` call, not merely at
  construction — a renderer that reported `'error'` on one result does not leave that status
  behind once dispatch moves on to a different (quiet) renderer; a `reportStatus()` call that
  arrives asynchronously after a _newer_ resolve has already started (a stale promise the previous
  render kicked off) is detected via the same generation counter as the `load()` staleness guard
  and discarded rather than clobbering the newer status
- **don't type a custom renderer against a hand-rolled, over-generic function signature** (e.g.
  `render: (...args: any[]) => unknown`, or a locally-declared narrower alias then cast to
  `ToolRendererDefinition`) — write the registration as a plain object literal (as in every example
  above) or annotate it as `ToolRendererDefinition` directly, so TypeScript checks the actual
  current `render`/`matches`/`load` shape, including the `context: ToolRenderContext` 3rd
  parameter and the exact `ToolStatus` string union `reportStatus` accepts. A loosened/`any`
  signature type-checks either way but silently gives up the compiler's ability to catch a typo'd
  status string or a dropped `context` parameter
- `fallback` implements exactly two kinds, `"json"` and `"text"`; any _other_ runtime value
  normalizes to reflected `"json"`, while `"text"` with a non-string result uses the JSON view.
  Only `"text"` renders
  `[part="fallback-text"]`/`[part="fallback-copy"]`

---

## `lr-tool-result-dialog`

User dismissal emits cancelable `lr-request-close` with `{ source }` before closing. The maximize button emits `lr-after-maximize-change` with `{ maximized }` after an accepted toggle.

The panel accepts `--lr-overlay-surface`, `--lr-overlay-border`, `--lr-overlay-radius`, and `--lr-overlay-shadow-modal`.

Opening above an existing native `dialog.showModal()` keeps this dialog interactive, including
pointer input, keyboard focus, and Escape dismissal. Its host and slotted children remain in their
authored DOM locations, and closing leaves the underlying native modal open.

A full tool-call detail overlay: a status/duration header plus a `body` slot where a consumer
typically places a `<lr-tab-group>` with Input/Preview/JSON/Raw panels. First-party invention (no Web
Awesome equivalent). This component knows nothing about what's inside that slot — it only supplies
the modal chrome around it. It keeps its own shadow template rather than nesting a `<lr-dialog>`,
so slot-forwarding does not put a forwarding `<slot>` where a slotted `<lr-tab-group>`'s own light-DOM
child scan expects real projected content, while its modal behavior participates in the shared
overlay stack.

Closing returns focus to the element that held it when the dialog opened, including an opener the host re-shows only after the close.

A non-empty host `aria-label` names the dialog before a direct `accessibleLabel` value; without
either, the visible tool title names it. This precedence applies in ordinary and native modal contexts.

**Properties:**

- `open: boolean = false` (reflected) — whether the dialog is open; set it directly or use the
  lifecycle methods below
- `lightDismiss: boolean = false` (attribute `light-dismiss`) — opt in to backdrop-click
  dismissal; Escape and the built-in close button remain available without it
- `accessibleLabel: string | null = null` (attribute `aria-label`) — a non-empty host attribute names
  the semantic dialog owner, taking precedence over a direct property value. Without either, its
  visible heading supplies the accessible name.
- `toolName: string = ''` (attribute `tool-name`) — the tool's name, rendered prominently in the
  header
- `status: 'pending'|'running'|'success'|'error'|'denied'|'incomplete' = 'pending'` (reflected) —
  drives the header's status badge; same status vocabulary as `<lr-tool-call-chip>`. `incomplete`
  (21.1.0) is a call that ended without a result; its badge reads `Incomplete` in the neutral
  pending look, through its own `--lr-tool-result-dialog-incomplete-*` pair; an unknown value
  normalizes and reflects as `pending`
- `durationMs?: number` (attribute `duration-ms`) — how long the call took, in milliseconds; omitted
  from the header entirely when unset
- `maximized: boolean = false` (reflected) — near-fullscreen presentation of the same open dialog

**Methods:** `show(): void` opens the dialog; `hide(reason: ToolResultDialogCloseReason = 'api'):
void` is the reasoned API dismissal;
`close(reason: ToolResultDialogCloseReason = 'api'): void` closes the dialog (no-op if already
closed), emits `lr-close` with `{ reason }`, and returns focus to whatever had it before
the dialog opened. Built-in triggers call this with `'escape'`, `'backdrop'` when `lightDismiss` is
enabled, or `'close-button'`; a
consumer's own close affordance (e.g. a footer action button) should call it directly with its own
reason string so every dismissal path funnels through the same event.

**Events:** `lr-close` (`detail: { reason: ToolResultDialogCloseReason }` — `'escape'|'backdrop'|
'close-button'|'api'|string`) fired exactly once per dismissal (`'backdrop'` requires
`lightDismiss`). This name is not dialog-scoped: nesting this dialog inside a consumer's own
`<lr-dialog>` means that dialog's `lr-close` listener also observes this event — see
`<lr-dialog>`'s `lr-close` section (in `overlays.md`) for the full list of emitters and the
target-filtering guard. `lr-maximize-change-request` (cancelable, `detail:
{ readonly maximized: boolean }`, the would-be new `maximized` state) fired when the header's
maximize/restore toggle is clicked, before `maximized` changes. `preventDefault()` vetoes the toggle.
`lr-after-maximize-change` (`detail: { readonly maximized: boolean }`) reports the committed toggle
after the update. `lr-request-close` is cancelable before user dismissal. Its `detail.source` is
`'escape'`, `'backdrop'`, or `'close-button'`, and `preventDefault()` keeps the dialog open.

**Slots:** `body` (the dialog's main content — typically a `<lr-tab-group>` with Input/Preview/JSON/Raw
panels, entirely consumer-assembled), `footer` (optional action buttons, rendered in a bottom row —
the footer row itself is hidden via `[hidden]` when nothing is slotted)

**CSS parts:** `backdrop`, `panel` (`role="dialog"` while open), `header`, `title` (wrapper around
tool name/status/duration), `tool-name`, `status`, `duration`, `header-actions`, `maximize-button`,
`close-button`, `body`, `footer`

**Themeable custom properties:** `--lr-tool-result-dialog-overlay-color` (default
`var(--lr-color-overlay)` — the backdrop scrim color, the shared token `<lr-dialog>` and
`<lr-widget>` also read, so one theme override restyles every scrim in the app),
`--lr-tool-result-dialog-maximized-inset` (default `max(var(--lr-space-l),
var(--lr-safe-area-*))` on each side — the inset applied to the panel while `[maximized]`, so the
panel clears a notch or home indicator; overridable e.g. to leave a persistent app rail visible), and
`--lr-tool-result-dialog-spin` (default `var(--lr-duration-ambient) linear`, i.e. `1.8s linear`,
and effectively stopped under reduced motion because that duration collapses to `0.001ms`), plus shared
tokens `--lr-color-surface/-border/-text-quiet/-brand/-brand-quiet/-success/-success-quiet/
-danger/-danger-quiet/-warning/-warning-quiet`, `--lr-space-*`, `--lr-radius`, `--lr-shadow-xl`,
`--lr-icon-button-size`, `--lr-focus-ring-*`, `--lr-transition-base`.

**Optional peer deps:** none.

```html
<lr-tool-result-dialog tool-name="run_query" status="success" duration-ms="1240">
  <lr-tab-group slot="body">
    <lr-tab panel="preview">Preview</lr-tab>
    <lr-tab panel="json">JSON</lr-tab>
    <lr-tab-panel name="preview">Query results</lr-tab-panel>
    <lr-tab-panel name="json"><lr-json-viewer></lr-json-viewer></lr-tab-panel>
  </lr-tab-group>
  <button slot="footer">Rerun</button>
</lr-tool-result-dialog>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-tool-result-dialog.js";
  import "@aceshooting/lyra-ui/components/lr-tab-group.js";
  import "@aceshooting/lyra-ui/components/lr-tab.js";
  import "@aceshooting/lyra-ui/components/lr-tab-panel.js";
  import "@aceshooting/lyra-ui/components/lr-json-viewer.js";

  const dialog = document.querySelector("lr-tool-result-dialog");
  dialog.querySelector("lr-json-viewer").data = { rows: [] };
  dialog.open = true;
  dialog.addEventListener("lr-close", () => (dialog.open = false));
  dialog.addEventListener("lr-maximize-change-request", (e) =>
    console.log("maximized:", e.detail.maximized)
  );
</script>
```

While open, the panel (or its native carrier) owns `role="dialog"` + `aria-modal="true"`, with the
explicit accessible name or its tool-name heading as the fallback. Document scroll is locked, and
Tab/Shift+Tab are bounded to the
panel's own focusable content in header-buttons → `body` slot → `footer` slot order (resolved
shadow-piercingly, so a slotted custom element's real focusable target inside its own shadow root is
found too). On open, focus moves to the first focusable element (falling back to the panel itself);
on close, focus returns to whatever element triggered the open (captured at open time via the active
element, since the trigger typically lives entirely outside this component). `maximized` toggles
between the constrained modal size and a near-fullscreen size within the same open dialog and
open/close lifecycle — unlike `<lr-widget>`'s fullscreen mode there's no separate non-modal resting
state, so no additional scroll-lock/focus-trap bookkeeping is needed for that transition alone.
Backdrop clicks leave the dialog open by default; add `light-dismiss` to opt in, matching
`<lr-dialog>`, `<lr-drawer>`, and `<lr-lightbox>`.

**Known gotchas:**

- a reconnect that preserves the same element instance (e.g. a drag-and-drop reparent) resumes its
  shared overlay registration and re-acquires the scroll lock if `open` was still `true` across the
  move — `disconnectedCallback`/`connectedCallback` fire back-to-back with no intervening update, so
  `willUpdate` never reruns to notice `open` did not change
- this component deliberately does **not** compose `<lr-dialog>` internally; it keeps its own
  panel template so a slotted `<lr-tab-group>` (or any other light-DOM-scanning child) sees real
  projected content rather than a forwarding `<slot>`, while still sharing the overlay stack
- `close()` is a no-op when `open` is already `false` — calling it twice in a row only fires
  `lr-close` once
- the `maximize`/`close` buttons are always the first elements in the Tab order while open,
  regardless of visual position, followed by `body` then `footer` content

**Additional API surface:**

- `--lr-tool-result-dialog-running-color` — Running status foreground. Default: `var(--lr-color-brand)`.
- `--lr-tool-result-dialog-running-bg` — Running status background. Default: `var(--lr-color-brand-quiet)`.
- `--lr-tool-result-dialog-pending-color` — Pending status foreground. Default: `var(--lr-color-text-quiet)`.
- `--lr-tool-result-dialog-pending-bg` — Pending status background. Default: `transparent`.
- `--lr-tool-result-dialog-success-color` — Success status foreground. Default: `var(--lr-color-success)`.
- `--lr-tool-result-dialog-success-bg` — Success status background. Default: `var(--lr-color-success-quiet)`.
- `--lr-tool-result-dialog-error-color` — Error status foreground. Default: `var(--lr-color-danger)`.
- `--lr-tool-result-dialog-error-bg` — Error status background. Default: `var(--lr-color-danger-quiet)`.
- `--lr-tool-result-dialog-denied-color` — Denied status foreground. Default: `var(--lr-color-warning)`.
- `--lr-tool-result-dialog-denied-bg` — Denied status background. Default: `var(--lr-color-warning-quiet)`.
- `--lr-tool-result-dialog-incomplete-color` — Incomplete status foreground (21.1.0). Default: `var(--lr-color-text-quiet)`.
- `--lr-tool-result-dialog-incomplete-bg` — Incomplete status background (21.1.0). Default: `transparent`.

---

**Shared tokens:** the close and action buttons read the shared icon-button tokens `--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`, `--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color` and `--lr-icon-button-radius`; the dialog panel paints the shared floating surface through `--lr-overlay-surface`, `--lr-overlay-border` and `--lr-overlay-radius`.

## `lr-tool-select-dialog`

The polite announcement after search reports the total number of matches, including matches outside the rendered page.

The title defaults to heading level 2. Set `heading-level` to 1–6 or `none` to control its place in the outline.

User dismissal emits cancelable `lr-request-close` with `{ source }` before closing. The built-in search folds accents. Custom filters receive the trimmed, lowercased query.

The panel accepts `--lr-overlay-surface`, `--lr-overlay-border`, `--lr-overlay-radius`, and `--lr-overlay-shadow-modal`.

Opening above an existing native `dialog.showModal()` keeps this dialog interactive, including
pointer input, keyboard focus, and Escape dismissal. Its host and slotted children remain in their
authored DOM locations, and closing leaves the underlying native modal open.

A category-grouped, filterable, searchable tool-enablement dialog for picking which agent tools are
available in a conversation. It keeps its own panel template rather than nesting `<lr-dialog>`, so
it has no dependency on the general-purpose dialog, while its modal behavior participates in the
shared overlay stack. First-party invention (no Web Awesome equivalent).

Closing returns focus to the element that held it when the dialog opened, including an opener the host re-shows only after the close.

Programmatic `selectedToolIds` and `useDefaults` replacements synchronize the live checkbox and
switch state after user edits without emitting change events. Removing `search-placeholder` restores
localized copy, while an explicitly empty placeholder stays empty.

**Exported types:**

- `ToolSelectDialogTool { id: string; name: string; description?: string; category?: string; icon?:
string; disabled?: boolean; disabledReason?: string }` — one selectable agent tool. `category` groups
  the row into a heading; tools with no `category` (or an empty/whitespace-only one) fall into a
  trailing localized "Other" bucket. A caller category literally named `"Other"` remains its own
  ordinary, first-seen category and is not merged into or reordered with that uncategorized bucket.
  `icon` is a literal glyph (e.g. an emoji) rendered next to `name` — an opaque string, not a registry
  lookup, the same convention `<lr-tool-call-chip>`'s `icon` uses. `disabled` individually gates a
  tool regardless of `useDefaults`/`selectedToolIds` (e.g. a tool requiring admin approval);
  `description` and `disabledReason` are supporting descriptions associated with the checkbox
  through its stable `aria-describedby` owner; only `name` contributes to the checkbox's accessible
  name. `disabledReason` is ignored when `disabled` is falsy.
- `ToolSelectFilter = (tool: ToolSelectDialogTool, query: string) => boolean` — a predicate deciding
  whether `tool` matches an already-trimmed, already-lowercased `query`. Assign `filter` to replace the
  built-in case-insensitive name/description substring match entirely (mirrors `<lr-combobox>`'s
  `OptionFilter` convention).
- `ToolSelectionChangeDetail { selectedToolIds: string[]; useDefaults: boolean }` — the `lr-change-request` and `lr-change` detail
  shape.
- `ToolSelectDialogCloseReason = 'escape' | 'backdrop' | 'api' | string` — the `lr-close` detail.reason;
  `'escape'`/`'backdrop'` come from the dialog's own built-in dismiss triggers, any other string is
  whatever a caller passes to `close()` directly.

**Properties:**

- `open: boolean = false` (reflected) — set it directly or use the lifecycle methods below.
- `lightDismiss: boolean = false` (attribute `light-dismiss`) — opt in to backdrop-click
  dismissal; Escape remains available without it.
- `tools: ToolSelectDialogTool[] = []` (attribute: false) — the full set of tools a consumer offers,
  across all categories. `id` is the public identity: empty/blank ids are omitted and when provider
  data repeats one, the first occurrence wins consistently for grouping, filtering, counts,
  selection, and emitted ids.
- `selectedToolIds: string[] = []` (attribute: false) — the currently-enabled tool ids. Empty/blank ids
  are omitted and repeated ids are treated as one selection.
- `useDefaults: boolean = false` (attribute `use-defaults`, reflected) — whether the conversation is
  using the default tool set (`true`) or a custom selection (`false`).
- `label?: string` — the dialog's visible heading and accessible name. Omission uses localized
  `selectTools`; every supplied string, including `"Select tools"` and `""`, remains literal (a blank
  one still names the dialog with `selectTools`).
- `accessibleLabel: string | null = null` (attribute `aria-label`) — a non-empty host attribute names
  the semantic dialog owner, taking precedence over a direct property value. Without either, its
  visible heading supplies the accessible name.
- `searchPlaceholder?: string` (attribute `search-placeholder`) — omission uses localized
  `searchToolsPlaceholder`; every supplied string, including `"Search tools…"` and `""`, remains
  literal as placeholder copy. Empty/whitespace-only copy leaves the field visually empty while
  its accessible name falls back to localized `searchToolsPlaceholder`.
- `filter: ToolSelectFilter | null = null` (attribute: false) — overrides the built-in
  case-insensitive name/description substring match.
- `autocomplete: string = ''`, `spellcheck: boolean = true`, `autocapitalize: string = ''`,
  `autoCorrect: string = ''` (`autocorrect`), `inputMode: string = ''` (`inputmode`), and
  `enterKeyHint: string = ''` (`enterkeyhint`) — forwarded to the search `<input>`.

**Methods:** `show(): void` opens the dialog; `hide(reason: ToolSelectDialogCloseReason = 'api'):
void` performs the reasoned API dismissal;
`close(reason: ToolSelectDialogCloseReason = 'api'): void` closes the dialog, emits `lr-close` with
`reason`, and returns focus to whatever had it before the dialog opened.

**Events:** `lr-change-request` (`detail: ToolSelectionChangeDetail` — the proposed enabled-tool selection and
`useDefaults` state) is cancelable and fires before either property changes. Calling
`preventDefault()` retains the current `selectedToolIds`/`useDefaults` values, and the built-in
checkbox or switch never flips at all — the proposal is raised from that control's own
`lr-checkbox-toggle-request`/`lr-switch-toggle-request`, before it writes its `checked` state, so a
refused change shows no flip-and-snap-back. A host can prevent a proposal while it validates or
persists it, then assign the desired detail values after that work succeeds. After acceptance,
noncancelable `lr-change` carries the same complete state, with the host properties already
updated. A synchronous host replacement of the selection, defaults, or catalog takes precedence
over the request; recursive requests are ignored. `lr-close`
(`detail: { reason: ToolSelectDialogCloseReason }` — fired exactly once per dismissal, via Escape, a backdrop
click when `lightDismiss` is enabled, or a `close()` call; not dialog-scoped — nesting this dialog
inside a consumer's own `<lr-dialog>` means that dialog's `lr-close` listener also observes this
event, see `<lr-dialog>`'s `lr-close` section in `overlays.md` for the full list of emitters and the
target-filtering guard). `lr-request-close` is cancelable before user dismissal.
Its `detail.source` is `'escape'` or `'backdrop'`, and `preventDefault()` keeps the dialog open.
The dialog re-dispatches no-detail `focus` and `blur` events when the search input gains or loses focus.
Native `input`/`change` and prefixed `lr-input`/`lr-change` events from the built-in checkbox and
switch controls stop at the dialog boundary, as do their own
`lr-checkbox-toggle-request`/`lr-switch-toggle-request` proposals; listen for the single aggregate
`lr-change-request` proposal.

**Slots:** `footer` — optional action buttons (e.g. a "Done" button), rendered in a bottom row. Changes
already apply live via `lr-change`, so this slot is purely optional; only visually shown once it has
assigned elements.

**CSS parts:** `backdrop`, `panel`, `header`, `title`, `subtitle`, `search-row`, `search-input`,
`search-clear` (replaces the native search-cancel glyph the component resets; rendered only while
the field has text), `defaults-row`, `defaults-toggle`, `defaults-hint`, `body` (the
keyboard-focusable scroll region), `empty`, `category`, `category-heading`,
`category-count`, `category-list`, `tool-row`, `tool-checkbox`, `tool-name`, `tool-icon`,
`tool-description`, `tool-disabled-reason`, `limit`, `load-more`, `footer`

**Themeable custom properties:** `--lr-tool-select-dialog-overlay-color` (default
`var(--lr-color-overlay)` — the backdrop scrim color, the same shared token
`<lr-dialog>`/`<lr-tool-result-dialog>` read). `--lr-tool-select-dialog-search-min-height` (default
`var(--lr-form-control-height)`), `--lr-tool-select-dialog-search-font-size` (default
`var(--lr-form-control-font-size)`), `--lr-tool-select-dialog-search-padding-inline` (default
`var(--lr-form-control-padding-inline)`), `--lr-tool-select-dialog-search-padding-block` (default
`var(--lr-form-control-padding-block)`) and `--lr-tool-select-dialog-search-radius` (default
`var(--lr-form-control-radius)`) size the search field, so by default it follows the same
form-control chain as `<lr-tool-param-form>`'s fields; point the height at another
`--lr-form-control-height-*` tier to pick a different density. The trailing
inline gutter is reserved for the overlaid `search-clear` button and is not a knob. When a
component-specific geometry hook is unset, the field honors matching `--lr-form-control-*`
hooks. Its clear action honors the shared `--lr-icon-button-*` paint hooks.
The search field remains a filter toolbar, with the native editing hints listed above. The scrollable
tool list's mouse-hover preview on `[part="body"]` has its own four-longhand outline shape:
`--lr-tool-select-dialog-body-hover-outline-width` (default `var(--lr-border-width-thin)`),
`--lr-tool-select-dialog-body-hover-outline-style` (default `solid`),
`--lr-tool-select-dialog-body-hover-outline-color` (default `var(--lr-color-border)`, set to
`transparent` to opt out entirely), and `--lr-tool-select-dialog-body-hover-outline-offset`
(default `calc(-1 * var(--lr-border-width-thin))`, kept inward so the ring isn't clipped by the
body's own scrolling); when unset, width and color fall back through
`--lr-theme-scroll-region-hover-outline-width` and `--lr-theme-scroll-region-hover-outline-color`
before their literal defaults. Plus shared
`--lr-space-*`, `--lr-color-surface/-border/-border-subtle/-text/-text-quiet/-warning`, `--lr-radius`,
`--lr-shadow-xl`, `--lr-focus-ring-width/-color/-offset`, `--lr-opacity-disabled`.

**Optional peer deps:** none — internally renders `<lr-checkbox>` and `<lr-switch>`, both bundled
dependencies of this package imported directly, not optional peers.

```html
<lr-tool-select-dialog label="Select tools">
  <button slot="footer" id="done-btn">Done</button>
</lr-tool-select-dialog>
<script type="module">
  const dialog = document.querySelector("lr-tool-select-dialog");
  dialog.tools = [
    { id: "search", name: "Web search", category: "Research" },
    { id: "python", name: "Python", category: "Code", description: "Run sandboxed Python" },
    { id: "admin", name: "Admin console", disabled: true, disabledReason: "Requires admin approval" },
  ];
  dialog.selectedToolIds = enabledToolIds;
  dialog.useDefaults = usingDefaults;
  dialog.open = true;
  dialog.addEventListener("lr-change", (e) =>
    updateTools(e.detail.selectedToolIds, e.detail.useDefaults)
  );
  dialog.addEventListener("lr-close", () => (dialog.open = false));
  dialog.querySelector("#done-btn").addEventListener("click", () => dialog.close("done"));
</script>
```

`useDefaults` is a single top-level switch: while `true`, every per-tool checkbox renders disabled
(still reflecting whatever `selected` holds — populate that with the actual default tool set whenever
`useDefaults` is true) alongside a hint explaining that turning the switch off is how to customize.
Turning it off is the only control that both flips `useDefaults` to `false` _and_ unlocks the per-tool
checkboxes for editing.

**Known gotchas:**

- No built-in footer/close button — dismissal happens via Escape, an opted-in (`light-dismiss`)
  backdrop click, or a consumer's own `footer`-slotted action calling `close()` directly.
- A row is effectively disabled whenever _either_ its own `tool.disabled` is true _or_ the top-level
  `useDefaults` switch is on — a tool without `disabled` set can still render as a locked checkbox while
  `useDefaults` is true.
- `disabledReason` text only renders when both `tool.disabled` and `tool.disabledReason` are set.
- Tool descriptions and disabled reasons are checkbox descriptions, not label content: the tool
  name remains the concise accessible name and the supporting text is linked through the checkbox's
  stable description bridge.
- Categories are grouped in first-seen order across `tools`; an empty/whitespace-only `category` folds
  into a trailing "Other" bucket that's always rendered last. A category left with zero matches after
  filtering is dropped entirely, not rendered as an empty heading. A caller-supplied category
  literally named `"Other"` is not the internal uncategorized sentinel: it stays in first-seen order
  and remains separate even when uncategorized tools are also present.
- Reconnecting the element while still `open` (e.g. a drag-and-drop reparent that keeps the same
  instance) resumes its shared overlay registration and re-acquires the scroll lock dropped in
  `disconnectedCallback`.
- The search input is the first focusable element in the panel and receives focus automatically on open.
- Matching rows mount in batches of 200. Selected matches reserve positions in the current batch,
  and a localized `[part="limit"]` notice plus `[part="load-more"]` button mounts the next 200;
  searching always considers the complete first-wins tool catalog. Rows are keyed by tool id, and a
  toggle never removes a shown row.

---

**Heading level:** `headingLevel` (attribute `heading-level`, default `'2'`) sets the outline level of the title; `'none'` preserves its text without a heading role.

**Shared tokens:** the icon buttons read `--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`, `--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color` and `--lr-icon-button-radius`; the panel reads `--lr-overlay-surface`, `--lr-overlay-border` and `--lr-overlay-radius`.

**Pointer-state tokens:** `--lr-tool-select-dialog-search-hover-border-color` (default `var(--lr-color-brand)`).

## `lr-thinking-panel`

A collapsible panel for an AI agent's intermediate reasoning/"thinking" transcript, kept visually
and semantically distinct from its final response. First-party invention (no Web Awesome
equivalent). Same collapsible header-button-plus-region shape as `<lr-source-list>`; the default
slot is entirely free-form (a consumer-composed `<lr-streaming-text>`, `<lr-markdown>`, or
plain text) — this component has no dependency on either.

A host `aria-label` names the scrollable transcript. The visible header continues to use `label`.

**Properties:**

- `label?: string` — omitted localizes `thinkingPanelLabel` (`'Thinking'` in the built-in English
  catalog). Any supplied string is an explicit override and renders verbatim, including
  `label="Thinking"` under a non-English `.strings` catalog and `label=""`.
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller
  `xs`/`2xs`) tightens the header/body padding, the header's internal gap, and the header/body font
  size for dense transcript rows; `m` and larger keep the regular density. This is only a density
  control: its card border and surface remain, so use `frame="plain"` when surrounding message
  chrome already supplies them.
- `frame: LyraFrame = 'card'` (reflected) — the library-wide container-frame vocabulary
  (`'card' | 'plain'`). `'card'` keeps the bordered, filled outer container. `'plain'` removes its
  border, background, and corner radius so a nested panel does not double an existing frame;
  it retains the header/body divider and the active regular or dense padding. The exported
  `ThinkingPanelAppearance` alias names this same union.
- `expanded: boolean = false` (reflected) — starts collapsed, matching `<lr-source-list>`'s
  default.
- `mode: 'live' | 'post-hoc' = 'live'` (reflected) — `'live'` while reasoning is actively streaming
  in; `'post-hoc'` once it's complete and being reviewed after the fact. Drives two concrete
  behavior differences, see prose below.
- `durationMs?: number` (attribute `duration-ms`) — how long the reasoning took. Omitted entirely
  (nothing rendered in `'post-hoc'`, a pulsing placeholder in `'live'`) while unset.
- `follow: boolean = true` (reflected) — whether live, expanded content follows the transcript tail.
  A user scroll updates this property and emits `lr-follow-change`; a direct assignment is
  controlled input and emits nothing. Being a `true`-defaulting boolean, `follow="false"` in plain
  HTML is honoured (it uses `trueDefaultBooleanConverter`), so the attribute form is load-bearing.

**Methods:**

- `focus(options?: FocusOptions)` and `blur()` move focus to and from the disclosure button.
- `click()` activates the rendered disclosure button and sends the cancelable toggle request.
- `scrollToBottom()` jumps to the latest content immediately without smooth scrolling.

**Events:** cancelable `lr-toggle-request` (`detail: { expanded: boolean }`) fires before a header
activation changes state. Prevent it to retain the current `expanded` value. An accepted request
then updates `expanded` and emits the non-cancelable committed `lr-toggle` with the same detail;
vetoed requests never emit the committed event. `lr-follow-change` (`detail: { following: boolean }`)
reports user scroll release or re-engagement; direct `follow` assignments do not echo it.

**Slots:** default (the reasoning/thinking content; entirely free-form)

**CSS parts:** `base`, `header`, `label`, `duration`, `toggle`, `body`

`[part="body"]` takes `tabindex="0"` while its content overflows the cap: it is a capped-height,
independently scrollable region whose content (plain text, a non-interactive `<lr-streaming-text>`)
is often not focusable itself, so without its own tab stop a keyboard user could never scroll it. A
body that fits adds no tab stop; it stays a `role="group"` named from `label` either way. While it
is a tab stop it carries both affordances that go with one: an inward `--lr-focus-ring-*` outline while
`:focus-visible` (inward so the region's own `overflow` cannot clip it), and a subtler
`--lr-color-border` outline on pointer hover, so a mouse user also sees that the transcript is a
separately scrollable region. Collapsing the panel moves focus from the body or its slotted content
to the disclosure header.

**Themeable custom properties:** `--lr-thinking-panel-max-block-size` (default
`var(--lr-size-16rem)`, i.e. `16rem` — consumer-overridable cap on how tall `[part="body"]` grows
before it scrolls internally; not
exposed as a component property since it's a pure layout knob, not something a template branches
on), and `--lr-thinking-panel-pending-color` (default `var(--lr-color-brand)`) — the live-mode
pending duration/toggle accent without changing the shared brand token;
`--lr-thinking-panel-compact-header-padding` (default `var(--lr-space-2xs) var(--lr-space-s)`) —
`[part="header"]` padding while `size` is `s` or smaller; `--lr-thinking-panel-compact-header-gap`
(default `var(--lr-space-2xs)`) — gap between the toggle, label, and duration at that size; and
`--lr-thinking-panel-compact-header-font-size` (default `var(--lr-font-size-sm)`) — font size of
`[part="header"]` at that size; and
`--lr-thinking-panel-compact-body-padding` (default `var(--lr-space-s)`) — `[part="body"]`
padding at that size; and `--lr-thinking-panel-compact-body-font-size` (default
`var(--lr-font-size-sm)`) — font size of `[part="body"]` at that size.
`--lr-thinking-panel-bg` (default `var(--lr-color-surface)`),
`--lr-thinking-panel-border-color` (default `var(--lr-color-border)`) and
`--lr-thinking-panel-radius` (default `var(--lr-radius)`) retune `[part="base"]`'s card chrome
without a `::part(base)` override; the border-color hook also colors the header/body divider that
`frame="plain"` keeps. The mouse-hover preview on `[part="body"]` mentioned above has its own
four-longhand outline shape: `--lr-thinking-panel-body-hover-outline-width` (default
`var(--lr-focus-ring-width)`), `--lr-thinking-panel-body-hover-outline-style` (default `solid`),
`--lr-thinking-panel-body-hover-outline-color` (default `var(--lr-color-border)`, set to
`transparent` to opt out entirely), and `--lr-thinking-panel-body-hover-outline-offset` (default
`calc(-1 * var(--lr-focus-ring-offset))`). Unset, all four resolve to the rule's previous literal
paint. Plus shared
`--lr-color-border`/`-border-subtle`/`-surface`/`-text`/`-text-quiet`/`-brand`/`-brand-quiet`,
`--lr-space-xs`/`-s`/`-m`, `--lr-radius`, `--lr-focus-ring-width`/`-color`/`-offset`,
`--lr-transition-interactive`, `--lr-transition-base`.

**Optional peer deps:** none.

```html
<lr-thinking-panel label="Reasoning" mode="live" expanded>
  <lr-streaming-text
    content="Considering the user's constraints…"
    streaming
  ></lr-streaming-text>
</lr-thinking-panel>

<lr-thinking-panel label="Reasoning" mode="post-hoc" duration-ms="4200">
  <p>Finished reasoning, collapsed by default.</p>
</lr-thinking-panel>

<div class="message-frame">
  <lr-thinking-panel size="s" frame="plain" expanded>
    Reasoning nested inside message chrome without a second card frame.
  </lr-thinking-panel>
</div>
```

`mode` drives two concrete behavior differences, not just a styling hook. **Header hint:** while
`duration-ms` is unset, `'live'` shows a pulsing "Thinking…" placeholder in `[part="duration"]`;
`'post-hoc'` shows nothing there. Once `duration-ms` is set, both modes show the same static
"Thought for …" text. **Auto-scroll:** only `'live'` mode auto-follows new content appended to the
default slot while `expanded`; `'post-hoc'` never scrolls on its own.

Live-mode auto-scroll ("stick to bottom") is the classic chat-transcript convention: while
`mode="live"` and `expanded`, new content keeps the panel scrolled to its latest line — unless the
user has manually scrolled up to re-read earlier content (tracked via a `scroll` listener on
`[part="body"]`: every user-driven scroll records whether the body was left within 48px of its own
max scroll position, and only a mutation that arrives while that's still true triggers a follow-up
scroll). Opening an already-`'live'` panel — or a still-`expanded` panel later becoming `'live'` —
always resets this to "anchored" and jumps to the latest content. New content is detected two
ways, both feeding the same coalesced (at most one per animation frame) scroll-to-bottom:

- A `MutationObserver` on this element's own light DOM (`childList`+`subtree`+`characterData`),
  not `slotchange`, since a plain-text producer typically appends chunks to an existing node's
  `textContent` rather than re-slotting a whole new element per token. This cannot see a mutation
  that happens entirely inside a slotted custom element's own shadow root.
- A listener for `lr-content-settled`, a composed, bubbling, signal-only event this library's own
  streaming renderers (`<lr-streaming-text>`, `<lr-markdown>`, `<lr-markdown-core>`) emit at their
  own settle points. Being composed, it crosses exactly the shadow boundary the
  `MutationObserver` cannot, covering every property- or attribute-driven producer that renders
  into its own shadow root instead of mutating visible light-DOM text — which is exactly what the
  example above's `<lr-streaming-text content="…">` does, and why composing it there auto-follows
  correctly.

**Known gotchas:**

- The `MutationObserver` half only watches this element's own light-DOM subtree — it cannot see a
  mutation that happens entirely inside a slotted custom element's own shadow root (e.g. a
  `<lr-markdown>` re-rendering its shadow tree after a `content` change). That gap is exactly what
  the `lr-content-settled` listener covers for this library's own streaming renderers (see above).
  A bespoke slotted element that is neither a plain light-DOM text producer nor one of those three
  needs to append/mutate visible light-DOM text itself, emit its own `lr-content-settled`, or have
  the host call `scrollToBottom()` directly.
- Either half of the pair can trigger the jump-to-bottom/reset-stickiness behavior, as long as the
  _other_ half already holds: an `expanded` transition to `true` while `mode` is already `'live'`,
  **or** a `mode` transition to `'live'` while the panel is already `expanded`, both jump to the
  bottom and reset stickiness. Only a change that leaves the panel in some other combination
  (collapsed, or `mode !== 'live'`) skips it.
- The sticky-bottom flag starts `true` internally, so a panel that mounts already `expanded` and
  `mode="live"` follows its very first content mutation even before any `scroll` event has fired.

---

**Pointer-state tokens:** `--lr-thinking-panel-header-hover-bg` (default `var(--lr-color-brand-quiet)`), `--lr-thinking-panel-header-active-bg`.

## `lr-stack-trace`

Parses common V8/JS-TS, Firefox/Safari, and Python stack traces into a leading message plus
activatable frames, splitting chained/caused-by errors (`Caused by:`, `[cause]:`, Python's "direct
cause"/"During handling" separators) into separate groups. Frames matching `internalPatterns` fold
behind a count-labeled toggle. A malformed or non-safe-integer location remains visible as raw,
non-activatable text. Falls back to verbatim raw text when nothing parses. First-party invention
(no Web Awesome equivalent).

The internal-frame disclosure keeps the same count-based name while `aria-expanded` reports
its state. Customize that name with `stackTraceInternalFrames` and its `{count}` placeholder.

Direction: function names (`::part(frame-function)`) and locations (`::part(frame-location)`) carry `dir="ltr"`, so `Object.<anonymous>` and file paths read left-to-right inside a right-to-left document; the frame button itself follows the page direction.

Removing the `trace` attribute clears parsed content and copies empty text; the property retains
`null` until assigned again.

**Properties:**

- `trace: string = ''` — the raw stack trace text to parse and render.
- `expandInternal: boolean = false` (attribute: `expand-internal`, reflected) — shows runs of
  internal frames inline instead of folding them behind a count-labeled toggle.
- `internalPatterns: readonly (string | RegExp)[] = DEFAULT_INTERNAL_PATTERNS` (attribute: false) —
  clone-owned, bounded, frozen file-path substrings/`RegExp`s that mark a frame as internal.
  Reassign a new array after changing the matcher sequence.
- `withoutCopyButton: boolean = false` (attribute: `without-copy-button`, reflected) — hides the
  copy-to-clipboard button for the raw trace text.
- `maxHeight: string = ''` (attribute: `max-height`) — caps the rendered block size and enables an
  internal scrollbar once content exceeds it (any valid CSS length). Empty string (the default)
  grows with content.
- `frame: LyraFrame = 'card'` (reflected) — container treatment, in the library-wide `frame`
  vocabulary (`'card' | 'plain'`). `'card'` keeps the bordered, filled, padded box. `'plain'` removes
  the border, background, padding and corner radius, so a trace nested inside an
  `lr-result-card`/`lr-agent-run` — which already draws a border — doesn't double the frame. The
  `max-height` scroll cap and the copy/frame affordances are unaffected either way, and `'plain'`
  wins over the dense `size` tier when both are set. The exported alias `StackTraceAppearance` is
  retained as a name for the same union.
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller
  `xs`/`2xs`) tightens the root padding and between-group spacing for dense contexts (a trace as a
  row in an error list, a side panel), the same density convention `lr-agent-run`,
  `lr-commit-card`, `lr-result-card`, `lr-task-list`, `lr-terminal` and `lr-thinking-panel` already
  pair with `frame`; `m` and larger keep the full padding. Purely density: the border, corner radius
  and background stay, so reach for `frame="plain"` to drop the chrome.

**Events:**

- `lr-frame-select` (`detail: { file: string; line: number; column?: number; raw: string }`) — a
  frame with a safe parsed location was activated. `column` is always undefined for Python frames,
  which carry no column information. Malformed or unsafe locations render as raw text and never
  emit this event.
- `lr-copy` (`detail: { ok: true; text: string }`) — the raw, unparsed trace text, fired only after the
  clipboard write resolves successfully.
- `lr-error` (no detail) and `lr-copy-error` (`detail: { ok: false; text: string; reason:
'unsupported'|'denied'|'failed'; error: unknown }`) — compatibility and detailed failure signals. A rejected or
  unavailable clipboard never enters the success state or emits `lr-copy`.

**Slots:** none.

**Parsing and patterns:** Python 3.11+ caret/tilde marker lines stay with their frame rather than the exception message, WebKit `global code`/`module code` frames are selectable, and `DEFAULT_INTERNAL_PATTERNS` no longer lists the never-matching `'(native)'`. Re-binding the same `internalPatterns` array keeps expanded internal runs open.

**CSS parts:** `base` (the root wrapper; respects `max-height`, tightens its padding under
`size="s"`, and drops its card chrome under `frame="plain"`), `message` (the leading error
message text for a group), `group` (one chained-error group of frames), `frame` (a selectable
frame button, carrying `data-internal` for internal frames, or a non-activatable raw row for an
unsafe location), `frame-function` (the frame's function name), `frame-location` (the frame's
`file:line:col` text), `internal-toggle` (the collapse/expand toggle for a run of internal frames),
`limit` (the resource-ceiling status when additional frames are omitted), `raw` (the verbatim fallback when zero structured frames parsed), `copy-button` (not rendered
while `without-copy-button`).

**Themeable custom properties:** `--lr-stack-trace-max-height` (default `none`),
`--lr-stack-trace-font` (default `var(--lr-font-mono)`),
`--lr-stack-trace-internal-frame-color` (default `var(--lr-color-text-quiet)`) — internal-frame
foreground, `--lr-stack-trace-interactive-color` (default `var(--lr-color-brand)`) — frame
hover/focus, internal-toggle, and copy-button-hover accent, plus the two density hooks
`--lr-stack-trace-compact-padding` (default `var(--lr-space-2xs)`, `[part="base"]` padding while
`size` is `s` or smaller, overridden entirely by `frame="plain"`) and `--lr-stack-trace-compact-gap`
(default `var(--lr-space-2xs)`, the space below `[part="message"]` and between `[part="group"]`s at
that size). The scoped color hooks avoid changing
the shared quiet/brand tokens used by surrounding UI. `--lr-stack-trace-bg` (default
`var(--lr-color-surface)`), `--lr-stack-trace-border-color` (default `var(--lr-color-border-subtle)`) and
`--lr-stack-trace-radius` (default `var(--lr-radius)`) retune `[part="base"]`'s card chrome without a
`::part(base)` override; `frame="plain"` still removes all three outright. Plus shared tokens
`--lr-color-border`/`-border-subtle`/`-surface`/`-text`/`-text-quiet`/`-brand`, `--lr-radius`,
`--lr-border-width-thin`, `--lr-space-xs`/`-s`/`-2xs`, `--lr-font-size-sm`/`-xs`,
`--lr-font-weight-bold`/`-semibold`, `--lr-focus-ring-*`.

**Optional peer deps:** none.

```html
<lr-stack-trace></lr-stack-trace>
<script type="module">
  const stackTrace = document.querySelector("lr-stack-trace");
  stackTrace.trace = "TypeError: boom\n    at doThing (/app/src/util.js:10:5)";
  stackTrace.addEventListener("lr-frame-select", (e) =>
    console.log(e.detail.file, e.detail.line)
  );
</script>
```

The package root also exports the pure
`parseStackTrace(trace: string, options?: StackTraceParseOptions): StackTraceParseResult` helper
(plus `DEFAULT_INTERNAL_PATTERNS`, `STACK_TRACE_LIMITS`, and the `StackFrame`, `StackGroup`,
`StackTraceParseOptions`, and `StackTraceParseResult` types) — the same parser this component uses,
exposed standalone so a consumer can parse or unit-test traces without instantiating the element.
Pass custom classifiers as `{ internalPatterns: ['node_modules/', /vendor\//] }`. The result is
`{ groups, truncated, source }`, where `source` is the bounded raw-text fallback.

**Known gotchas:**

- an internal-frame run only collapses behind the `internal-toggle` when it is two or more
  consecutive internal frames; a single isolated internal frame renders as a normal `frame` button
  (there is nothing useful to fold).
- when `trace` doesn't match any supported format, `parseStackTrace().groups` is empty and the
  component renders the result's bounded `source` verbatim in a `raw` part instead of silently
  dropping content.
- every coordinate of an activatable frame must be a JavaScript safe integer. A malformed or
  overlarge location remains visible as a non-activatable raw row; if no safe frame is left, the
  component uses the verbatim `raw` fallback.

---

**Pointer-state tokens:** `--lr-stack-trace-internal-toggle-hover-bg` (default `var(--lr-color-brand-quiet)`), `--lr-stack-trace-internal-toggle-active-bg`.

## `lr-tool-approval-dialog`

Escape and backdrop dismissal emit cancelable `lr-request-close` with `{ source }`. Prevent it to keep the current proposal open.

The title defaults to heading level 2. Set `heading-level` to 1–6 or `none` to control its place in the outline.

`disabled` blocks both decision buttons and argument editing.

The panel accepts `--lr-overlay-surface`, `--lr-overlay-border`, `--lr-overlay-radius`, and `--lr-overlay-shadow-modal`.

Opening above an existing native `dialog.showModal()` keeps this dialog interactive, including
pointer input, keyboard focus, and Escape dismissal. Its host and slotted children remain in their
authored DOM locations, and closing leaves the underlying native modal open.

A human-in-the-loop gate: presents one proposed tool/function call (`toolName` + `args`) and blocks an
agent from executing it until a person explicitly approves or denies it, with an optional inline
"edit the arguments before approving" step. First-party invention (no Web Awesome equivalent). It
keeps its own panel template rather than nesting `<lr-dialog>`, so it has no dependency on the
general-purpose dialog component, while its modal behavior participates in the shared overlay stack.

Closing returns focus to the element that held it when the dialog opened, including an opener the host re-shows only after the decision.

Approve/Deny/Edit are built-in chrome, not a `footer` slot a consumer must assemble — there is exactly
one correct action set for "approve this call". The `footer` slot is offered only for _supplementary_
content alongside those buttons (e.g. a "remember this choice for this tool" checkbox); its content
renders at the start of the action row, before Deny/Edit/Approve.

**Exported types:**

- `ApprovalAction = 'approve' | 'deny'` — shared imperative vocabulary for an approval operation
  that is proposed or awaiting persistence
- `ApprovalDecision = 'approved' | 'denied'` — shared final-outcome vocabulary, deliberately
  separate from `ApprovalAction`
- `ToolApprovalDialogCloseReason = 'escape' | 'backdrop' | 'approve' | 'deny' | 'api' | string` — the
  `lr-close` detail; `'escape'`/`'approve'`/`'deny'` come from the dialog's built-in triggers,
  `'backdrop'` requires `lightDismiss`, and any other string is whatever a caller passes to
  `close()` directly.

**Properties:**

- `open: boolean = false` (reflected) — set it directly or use the lifecycle methods below
- `lightDismiss: boolean = false` (attribute `light-dismiss`) — opt in to backdrop-click
  dismissal; Escape and the built-in decision buttons remain available without it
- `accessibleLabel: string | null = null` (attribute `aria-label`) — a non-empty host attribute names
  the semantic dialog owner, taking precedence over a direct property value. Without either, its
  visible heading supplies the accessible name.
- `proposalKey: string = ''` (attribute `proposal-key`) — immutable identity/generation for the
  open proposal. Change it whenever a source reuses the same visible tool name/arguments for a new
  proposal; draft, editing, validation-announcement, and pending-decision state reset immediately
- `toolName: string = ''` (attribute `tool-name`) — the proposed call's name, e.g. `web_search`;
  drives the heading and the dialog's accessible name
- `args: unknown = {}` (attribute: false) — the proposed call's arguments, rendered via
  `<lr-json-viewer>` read-only, or stringified into a `<textarea>` while editing
- `readonly: boolean = false` (reflected) — withholds the "Edit" affordance: `args` is always shown
  read-only and can never be changed before approval.
- `spellcheck: boolean = false`, `autocapitalize: string = 'off'`,
  `autoCorrect: string = 'off'` (attribute `autocorrect`), `autocomplete: string = 'off'`,
  `wrap: 'hard'|'soft'|'off' = 'soft'`, `inputMode: string = ''` (attribute `inputmode`),
  and `enterKeyHint: string = ''` (attribute `enterkeyhint`) — forwarded to the raw-JSON
  `<textarea>` while editing; the defaults keep browser editing assistance from changing JSON text.
- `pendingAction: 'approve' | 'deny' | null = null` (attribute `pending-action`, reflected; unknown
  values read as `null`) — which
  decision is awaiting host resolution while an `lr-approve-request`/`lr-deny-request` listener has called
  `preventDefault()` on the now-cancelable event; the pending button shows `loading`, the other is
  `disabled` (Approve is also still `disabled` while an in-progress edit is invalid JSON,
  independent of `pendingAction`). Escape and an enabled backdrop dismissal are suppressed while
  `pendingAction` is set. Finalize by calling `close('approve'|'deny')`, or clear `.pendingAction`
  back to `null` to bounce back to the undecided state; `pendingAction`, `editing` and any draft
  also reset whenever the dialog opens or closes (`close()`/`hide()` reset them before emitting
  `lr-close`; setting `open = false` directly resets them in that update) or its open proposal
  changes. If that same listener resolves the decision itself synchronously
  (calling `close('approve'|'deny')` or setting `.pendingAction` directly before returning), that
  wins outright: the component's own built-in `pendingAction` bookkeeping only applies when the
  listener left both `.pendingAction` and `.open` untouched.

**Methods:** `show(): void` opens the dialog; `hide(reason: ToolApprovalDialogCloseReason = 'api'):
void` and `close(reason = 'api'): void` close through the same reasoned lifecycle, emit `lr-close`,
and return focus to whatever had it before opening; all are no-ops when already in the target state.

**Events:** `lr-approve-request` (`detail: { args: unknown, waitUntil }` — the current, already-parsed arguments: the
original `args` prop, or the user's edited-and-validated version if an edit was in progress.
Cancelable: a listener calling `preventDefault()` sets `pendingAction` to `'approve'` instead of
closing; otherwise followed by `lr-close` with reason `'approve'`), `lr-deny-request`
(`detail: { waitUntil }`, cancelable, with the same `pendingAction` mechanism,
setting `pendingAction` to `'deny'`; otherwise followed by `lr-close` with reason `'deny'`), `lr-close`
(`detail: { reason: ToolApprovalDialogCloseReason }` — fired exactly once per dismissal, via Escape, an opted-in
backdrop click, the Approve/Deny buttons, or a `close()` call; not dialog-scoped — nesting this
dialog inside a consumer's own `<lr-dialog>` means that dialog's `lr-close` listener also observes
this event, see `<lr-dialog>`'s `lr-close` section in `overlays.md` for the full list of emitters
and the target-filtering guard), and no-detail `focus`/`blur` events
re-dispatched when the raw-JSON editor gains or loses focus.
`lr-request-close` is cancelable before user dismissal.
Its `detail.source` is `'escape'` or `'backdrop'`, and `preventDefault()` keeps the dialog open.
`lr-close` remains the non-cancelable dismissal notification. Non-cancelable `lr-decision-settled`
(`detail: { decision: 'approved' | 'denied' }`) follows the `lr-close` whose reason is `'approve'` or
`'deny'` on every path that reaches a decision.

`waitUntil(promise: Promise<unknown>) => void` is ExtendableEvent-style and has the same contract as
`<lr-confirm-bar>`'s (see that section): call it synchronously from an `lr-approve-request`/
`lr-deny-request` listener to hold the decision pending (`pendingAction`) until every passed promise
settles; a rejection restores the undecided state, a later call warns and does nothing. The event names
are shared with the confirm bar, so a listener bound to the shared name should still narrow on
`event.target`. Alternatively hold a decision open with `preventDefault()` + `pendingAction`, then
finalize with `close('approve'|'deny')` or bounce back by clearing `.pendingAction`.

**Slots:** `footer` — optional supplementary content (e.g. a "remember this choice" checkbox),
rendered before the built-in Deny/Edit/Approve buttons.


**CSS parts:** `backdrop`, `panel`, `header`, `tool-name`, `body`, `args-view`, `args-editor`, `error`,
`footer`, `deny-button`, `edit-button`, `approve-button`,
`deny-button-base`, `deny-button-label`, `deny-button-start`, `deny-button-end`,
`deny-button-spinner`, `approve-button-base`, `approve-button-label`, `approve-button-start`,
`approve-button-end`, `approve-button-spinner` (`deny-button`/`approve-button` are each an
`<lr-button>` host; these five per-button parts are re-exported from its own `lr-button` parts via
`exportparts`. Each `*-button-base` route accepts the button's same-node `base` and `button`
wrapper aliases, so either name survives the nested shadow boundary). `edit-button` is an
`<lr-button>` too, re-exporting `edit-button-base` and `edit-button-label`.

**Themeable custom properties:** `--lr-tool-approval-dialog-overlay-color` (default
`var(--lr-color-overlay)` — the backdrop scrim color, the same shared token `<lr-dialog>` and
`<lr-tool-select-dialog>` read), `--lr-tool-approval-dialog-mono-font` (default
`var(--lr-font-mono)`, the library's shared monospace stack — used by both `tool-name` and the
raw-JSON editor), `--lr-tool-approval-dialog-invalid-border-color` (default
`var(--lr-color-danger)` — border color of the invalid raw-JSON editor, independently retunable
without changing error text or other danger-coloured surfaces), and
`--lr-tool-approval-dialog-hover-border-color` (default `var(--lr-color-brand)` — border color of
the raw-JSON args editor on hover, giving mouse users the same "this is editable" affordance every
other text-entry surface in the library provides), plus shared tokens
`--lr-space-xs/-s/-m/-l`, `--lr-color-surface`, `--lr-color-border`, `--lr-color-border-subtle`,
`--lr-radius`, `--lr-shadow`, `--lr-color-brand`, `--lr-color-on-brand`, `--lr-color-danger`,
`--lr-color-text`, `--lr-focus-ring-width/-color/-offset`, `--lr-opacity-disabled`.

**Optional peer deps:** none — internally renders `<lr-json-viewer>`, a bundled dependency of this
package, not an optional peer.

```html
<lr-tool-approval-dialog tool-name="send_email"></lr-tool-approval-dialog>
<script type="module">
  const dialog = document.querySelector("lr-tool-approval-dialog");
  dialog.args = { to: "ops@example.com", subject: "Deploy finished" };
  dialog.addEventListener("lr-approve-request", (e) => runTool(e.detail.args));
  dialog.addEventListener("lr-deny-request", () => console.log("denied"));
  dialog.addEventListener("lr-close", (e) => console.log("closed:", e.detail));
  dialog.open = true;
</script>
```

Unless `readonly` is set, an Edit button swaps the read-only `<lr-json-viewer>` for a plain `<textarea>`
pre-filled with `JSON.stringify(args, null, 2)`. Every keystroke re-validates with `JSON.parse` — the
Approve button is `disabled` for as long as the current textarea content fails to parse, so a
malformed edit can never be silently approved as either the broken text or a stale copy of the
original args. The same button relabels to "Cancel" while editing; clicking it discards the draft
entirely and returns to the read-only view of the _original_ `args` — there is no separate "save"
step independent of Approve itself. Both `editing` and any in-progress draft reset back to the
read-only view whenever the dialog opens or closes, or `proposalKey`/`toolName`/`args` identifies a
replacement proposal, so a reused instance never leaks one proposal's half-finished edit into the next.

The raw-JSON editor deliberately fixes native `resize` to `vertical`, so a user can make a long
draft taller without changing the dialog's constrained inline size. This focused approval flow has
no generic resize property or auto-grow mode; compose a dedicated editor around the approval UI
when either behavior is required.

The visible JSON error remains ordinary descriptive text. A transition from a valid draft into
invalid JSON is additionally appended once to the shared assertive light-DOM announcement sink;
further invalid keystrokes do not repeat it. An invalid draft already present at initial mount or
reconnect establishes a silent baseline rather than replaying stale context.

Initial focus deliberately does _not_ land on Approve: approving a tool call is a consequential,
potentially irreversible action, so a user who opens the dialog and reflexively presses Enter/Space
before reading anything should deny, not approve. Deny gets the initial focus instead — the same
"focus the safe action" convention a native destructive-confirmation dialog typically follows for its
own Cancel button. The same holds when a listener reopens the dialog for the next proposal while an
approval is settling. Tab/Shift+Tab are bounded to the panel's own focusable content, and
`<lr-json-viewer>`'s internal controls plus slotted custom-element controls are found through the
shared composed-tree focus traversal used by the other modal families.

**Known gotchas:**

- `lr-deny-request` carries `{ waitUntil }` (and `lr-approve-request` carries `{ args, waitUntil }`),
  allowing listeners to register an async settlement promise during dispatch.
- a consumer turning `readonly` on while an edit is already in progress automatically exits edit mode
  and discards the draft, so an unreachable "Cancel" affordance is never left stranded on screen.
- reconnecting the element while still `open` (e.g. a drag-and-drop reparent that keeps the same
  instance) resumes its shared overlay registration and re-acquires the ref-counted scroll lock
  dropped in `disconnectedCallback` — `willUpdate()` alone wouldn't otherwise notice, since
  disconnect/reconnect fire back-to-back with no update in between.
- the Approve button's native `disabled` attribute (while the draft is invalid JSON) automatically
  excludes it from the shared Tab trap, whose focusable-set computation skips disabled controls.
- the raw-JSON `args-editor` textarea defaults to `spellcheck="false"`, `autocapitalize="off"`,
  `autocorrect="off"`, and `autocomplete="off"` because its content is JSON, never prose. These
  native editing-assistance values remain configurable through the corresponding properties for
  integrations that intentionally need different browser behavior.
- `deny-button`/`approve-button` are `<lr-button>` hosts (`variant="neutral"`/`"brand"` — the dialog
  itself has no `variant` property, unlike its in-flow sibling `<lr-confirm-bar>`, so the Approve
  button is always `brand` here) — `--lr-button-*` theming reaches them directly. A consumer
  previously styling `::part(deny-button)`/`::part(approve-button)` for
  padding/border/font/`:hover`/`:focus-visible` must move that CSS onto the re-exported
  `deny-button-base`/`approve-button-base` sub-parts instead, and `edit-button` CSS onto
  `edit-button-base`.
- Backdrop clicks leave the dialog open by default; add `light-dismiss` to opt in, matching
  `<lr-dialog>`, `<lr-drawer>`, `<lr-lightbox>`, and the sibling tool dialogs.
- An `lr-approve-request`/`lr-deny-request` listener can call `preventDefault()` to keep the decision open while
  its own async work is in flight — see `pendingAction` above. While `pendingAction` is set, Escape
  and an enabled backdrop dismissal are suppressed, so a consumer that never resolves the pending
  decision leaves the dialog open until it clears `.pendingAction` or calls `close()` directly
  itself.

---

**Heading level:** `headingLevel` (attribute `heading-level`, default `'2'`) sets the outline level of the title; `'none'` preserves its text without a heading role.

**Shared tokens:** the panel paints the shared floating surface through `--lr-overlay-surface`, `--lr-overlay-border` and `--lr-overlay-radius`.

## `lr-tool-param-form`

Set `.strings` on the host to override messages in its composed fields as well as its own controls.

Parameter inputs use the shared form-control sizing tokens. Validation messages update with the active locale or `.strings` override.

Its supported flat schema now additionally includes: `minLength`/`maxLength` (Unicode code points),
`format: 'email' | 'uri' | 'date' | 'date-time'`, finite inclusive `minimum`/`maximum`, `enumNames`,
string `oneOf: [{ const, title }]`, and `type:'array'` for multiple string-enum choices.
Array items are `{ type:'string', enum:[...] }` or `{ anyOf:[{ const,title }] }`, bounded to 500
choices. `minItems`/`maxItems` constrain selection counts; duplicate selections are invalid.
Malformed constraints invalidate even absent optional fields. Defaults populate all supported
shapes. Arbitrary nested objects/arrays/combinators, regex patterns, `$ref` and additionalProperties
validation remain outside its scope. `lr-agent-question` rejects unknown keywords before rendering.

Renders one form control per top-level property of a JSON Schema object, for ad hoc tool invocation or
approval-editing UIs (e.g. "the agent wants to call `create_event(title, attendees, allDay)` — let the
user tweak the arguments before running it"). First-party invention (no Web Awesome equivalent).
With no host name, the `base` part is the accessible `role="group"`; a native external `<label for>`
can name the form-associated host. A non-empty host `aria-label` is forwarded onto the `base`
`role="group"` so the fieldset group carries the author's name. The individual generated fields
keep their own purpose-specific names in every case.

Choosing Boolean Unset keeps an explicit `undefined` value when a schema default exists; deleting
that key or replacing the value with an absent key restores default materialization. Without a
schema default, Unset removes the key.

**Supported schema subset:** a _flat_ object whose properties use string, number, integer, boolean,
or bounded arrays of string-enum choices. String fields support `enum`/`enumNames`, titled `oneOf`
choices, Unicode `minLength`/`maxLength`, and `email`, `uri`, `date`, or `date-time` formats;
numeric fields support finite inclusive `minimum`/`maximum`; enum arrays support `items.enum` or
titled `items.anyOf` plus `minItems`/`maxItems`. `required`, primitive `const`, and the
`title`/`description`/`default` annotations are also supported. Free-form string inputs may forward
native `autocomplete`, `spellcheck`, `autocapitalize`, `autoCorrect`, `inputMode`, and
`enterKeyHint` hints. Nested objects, arbitrary arrays, type unions, `anyOf`/`allOf`, `$ref`, regex
patterns, and schema-valued `additionalProperties` are not interpreted. An unsupported property
type renders a visible fallback and makes the form invalid instead of being silently accepted.
Schemas are bounded to 100 fields and 500 choices per field; exceeding either ceiling leaves only
the bounded prefix mounted and fails the form closed with a localized form-wide error. A null,
array, or other malformed property definition is a schema-shape error, never misreported as a
value-serialization failure.

**Exported types:**

- `ToolParamFormPropertyType = 'string' | 'number' | 'integer' | 'boolean' | 'array'` — the
  supported leaf and string-enum-array property types
- `ToolParamFormPrimitive = string | number | boolean` — values accepted by the supported `const`
- `ToolParamStringFormat = 'email' | 'uri' | 'date' | 'date-time'` — the supported string formats.
- `ToolParamEnumOption` and `ToolParamEnumItems` — titled string constants for a single-select
  `oneOf` or array `items.anyOf`, and the supported string-enum array item shape, respectively.
- `ToolParamFormProperty { readonly type: ToolParamFormPropertyType; readonly enum?: readonly
  string[]; readonly enumNames?: readonly string[]; readonly oneOf?: readonly ToolParamEnumOption[];
  readonly items?: ToolParamEnumItems; readonly minLength?: number; readonly maxLength?: number;
  readonly format?: ToolParamStringFormat; readonly minimum?: number; readonly maximum?: number;
  readonly minItems?: number; readonly maxItems?: number; readonly description?: string;
  readonly title?: string; readonly default?: unknown; readonly const?: ToolParamFormPrimitive;
  readonly autocomplete?: string; readonly spellcheck?: boolean; readonly autocapitalize?: string;
  readonly autoCorrect?: string; readonly inputMode?: string; readonly enterKeyHint?: string }` —
  one `schema.properties` entry. `enum`/`enumNames` describe string select options; `oneOf` uses
  titled constants, while array `items` uses `enum` or `anyOf` choices. `const` enforces one exact
  primitive value. `title` is the display label, `description` helper text, and `default` pre-fills
  a field when `value` has no corresponding key. String length limits count Unicode code points;
  formats and inclusive numeric/selection bounds are validated. `const` locks string (non-enum),
  number, and integer controls to its value, taking precedence over `default`; for boolean and enum
  selects it is validated after the field is touched. For free-form text inputs, the native editing
  hints are forwarded when supplied; `spellcheck` defaults to `true`.
- `FlatToolParamSchema { readonly type: 'object'; readonly $schema?: string; readonly properties:
  Readonly<Record<string, ToolParamFormProperty>>; readonly required?: readonly string[] }` — the
  intentionally flat schema shape this component can render; `$schema` identifies a dialect but
  does not expand the supported keyword subset.
- `ToolParamFormValue = Readonly<Record<string, unknown>>` — the clone-owned argument model.

**Properties:**

- `schema: FlatToolParamSchema = { type: 'object', properties: {} }` (attribute: false) — a
  detached, deeply frozen assignment snapshot, capped at 100 fields and required keys and 500 enum
  choices per field. Exceeding a cap keeps the bounded prefix but fails validation closed. Create
  and reassign a new schema after changes; mutating the caller's prior object has no effect. A
  structurally different schema starts a fresh form (visited fields and revealed errors clear, so a
  same-named field stays quiet until touched); an identical rebuilt object keeps them.
- `value: ToolParamFormValue = {}` (attribute: false) — a detached, deeply frozen assignment
  snapshot, capped at 10,000 entries per array/plain record, 50,000 total nodes, and 16 nested
  levels. Unsafe or oversized assignments fail serialization closed. Create and reassign a new
  value after changes; mutating the caller's prior object has no effect. It represents exactly
  what the consumer last assigned. A new object that leaves a number field's value unchanged (such
  as writing `lr-input`'s `detail.value` back) keeps the partial or unparseable text being typed
  there. A changed value for that field replaces it, including a schema `default` that applies
  because the new object omits the key, and so does an object that cannot be retained. Every control
  shows the assigned value, even when it is assigned from an `lr-input` listener to reject the edit.
  A field with no entry in `value` but a schema `default` _displays_ (and is _emitted_, via
  `lr-input`) as that default, but the `value` property itself is left alone until the user actually
  edits that field. JSON Schema ordinarily treats `default` as an annotation; this renderer
  deliberately materializes it before validation/submission, so a valid default can satisfy
  `required`. A `const` on a `'string'` (non-enum) or `'number'`/`'integer'` field takes priority
  over `default` for this same materialization, and additionally renders that field's control
  `readonly` so the locked value is visible and submitted but not editable.
- `name: string = ''` — submission key for optional native `<form>` participation
- `disabled: boolean = false` (reflected)
- `customError: string | null = null` (attribute `custom-error`) — reflected consumer validation
  message
- `form: HTMLFormElement | null = null` — browser-resolved owner (and an assignable external owner);
  readonly `labels: NodeList`, `validity: ValidityState`, `validationMessage: string`,
  `willValidate: boolean`, and `effectiveDisabled: boolean` expose the native FACE state

**Getters:**

- `effectiveValue: ToolParamFormValue` — a detached, deeply frozen `value` snapshot with every
  property missing from it filled in
  from `schema`'s own `const` (when present) or `default`; this is what actually renders and what
  `lr-input`'s detail carries.
  A key the user has explicitly cleared (a real own property set to `undefined`) stays cleared rather
  than snapping back to its `const`/default — only a key genuinely absent from `value` falls back.
- `errors: Readonly<Record<string, string>>` — a frozen effective validation-error snapshot.
  Intrinsic errors use their schema property key; a schema-wide/serialization error or consumer
  custom-validity message uses `base`, the whole-control part. It is independent of which fields
  have been visited.
- `formError: string` — a schema-wide/JSON-serialization error that has no honest field key; empty
  when the current effective value is safe to submit.

**Methods:**

- `getForm(): HTMLFormElement | null` — returns the browser-resolved owning form.
- `checkValidity(): boolean` — synchronously updates `ElementInternals` from the current assigned
  snapshots and returns validity without revealing inline errors.
- `reportValidity(): boolean` — performs the same synchronization, reveals all current field/root
  errors, focuses the first invalid generated field when one exists, and delegates to native
  `ElementInternals.reportValidity()`. If `required` contains an unmet key absent from
  `properties`, there is no generated control to focus, so a localized, programmatically focusable
  root error names that dangling key instead.
- `setCustomValidity(message: string): void` — the standard channel for a rejection the schema
  cannot express ("the tool rejected these arguments"). A non-empty `message` raises `customError`
  and becomes `validationMessage`, so the form fails `checkValidity()`, blocks submission, and
  matches `:state(invalid)`; `''` clears it. A disabled form matches `:state(disabled)`. Two independent layers: this control already raises
  `customError` intrinsically for a malformed schema or an unsupported field type, and
  `setCustomValidity('')` clears only the consumer's layer — a still-malformed schema stays invalid
  with its own message restored, and clearing never forces a form with an unmet `required` property
  valid. The consumer's error survives every intrinsic recomputation in between (each field edit
  re-runs the validity sync) and a `form.reset()`, matching a native control. The message is
  whole-control state exposed as `errors.base`; it is caller-supplied content and is used verbatim,
  never localized.
- `click(): void` — forwards a host click to the first generated field's control, so the form
  behaves like a single control under both a `<label>`-driven and a programmatic click; a no-op
  while `disabled`.
- `focus(options?: FocusOptions): void` — moves focus to the first generated field's control,
  mirroring `click()`; a no-op while `disabled`.
- `blur(): void` — blurs whichever generated field currently holds focus.

**Events:** `lr-input` (deeply frozen `detail: { value: ToolParamFormValue }` — the full detached
current value snapshot, every property with defaults resolved, not just the field that changed),
`lr-validity-change` (deeply frozen
`detail: { valid: boolean; errors: Readonly<Record<string, string>> }` — deduplicated on
effective native validity, including consumer custom errors and own/fieldset validation barring;
fired once up front at connect time and after every effective change; serialization-only failures
publish their root message as `errors.base` and `formError`), `lr-change` (same deeply frozen
`detail: { value: ToolParamFormValue }` on committed field changes), native `input`/`change`
re-dispatches, and no-detail `focus`/`blur` events for generated text inputs. The composed
`<lr-select>` and `<lr-number-input>` controls already bubble their own focus/blur bridges through the host.
Nested control events (`lr-show`/`lr-after-show`/`lr-hide`/`lr-after-hide`, and option mutation) are
contained at the form boundary; consumers receive the form-level `lr-input`/`lr-change` contract.
`lr-invalid` (no detail) is the bubbling/composed, cancelable alias emitted when the complete
parameter form fails a native validity check; preventing it also prevents the native `invalid`
event's default validation UI.

`lr-tool-param-form` publishes native `input` and typed `lr-input` after live field edits, followed
by native `change` and typed `lr-change` when an edit commits. Discrete choices publish both pairs.
The typed events contain the complete effective `{ value }` snapshot, including schema defaults;
child value events remain contained. Programmatic value changes and form reset remain silent.

The dataset search field and other small internal editors intentionally use native controls to
keep granular imports lean. They share native field surface, focus, sizing, editing, and accessible
relationship helpers while retaining their existing parts and geometry tokens. Composing a full
form control is appropriate when its public validation, selection, or form behavior is needed.

**Slots:** none.

**The required marker.** A field whose key is listed in `schema.required` marks its `[part="label"]`
with the library's shared required marker — the same `::after` rule and the same three properties
every labelled control in the library uses (`--lr-form-control-required-content`,
`--lr-form-control-required-color` and `--lr-form-control-required-offset`), so retuning or
suppressing the marker application-wide reaches this form's fields
too (see `llms/shared.md` → "The required-field marker"). Requiredness here is **per field**, not per host:
the host carries no `required` attribute, so the marker keys off a `data-required` attribute the
component sets on each `[part="field"]` wrapper. That attribute is component-owned bookkeeping —
never write it, and note that `::part(field)[data-required]` is invalid CSS (an attribute selector
cannot follow `::part()`), so it is not a selector hook you can use from outside. Enum and boolean
fields render as `<lr-select>` controls (number fields as `<lr-number-input>`) with their own
label, hint and error, so `description`/`error` parts belong to text fields and the form. A choice
error lists the displayed labels of up to 10 single-choice options, else a short invalid-selection
message. Required fields set the nested control’s `required` property, which paints its marker and
exposes `aria-required="true"` on the inner control. Use the aggregate form’s `checkValidity()` to
validate JSON Schema property presence. A blank field title falls back to its property key.

**CSS parts:** `base` (the aggregate `role="group"`), `field`, `label`, `control`, `description`,
`error`, `unsupported`, `empty`.
`control` is the native `<input>` for a `'string'` (non-enum) field or the composed `<lr-number-input>`
for a `'number'`/`'integer'` field — one shared part name across both text and number inputs, and
deliberately _not_ present on the `'boolean'`/enum (`<lr-select>`), or unsupported-type fallback
branches, which are composed components with their own part surfaces rather than raw natives. It is
purely an additive external theming hook: the internal `.control` class the stylesheet targets is unchanged.

**Themeable custom properties:** `--lr-tool-param-form-invalid-border-color` (default
`var(--lr-color-danger)`) — border color of an invalid generated native text input (number fields
inherit `--lr-input-*` / `--lr-color-danger` through `<lr-number-input>`).
This component-scoped indirection retints invalid borders without changing error text, required
markers, or other danger-coloured surfaces. Shared tokens remain available for the rest of the
form: `--lr-space-l/-xs/-s`, `--lr-color-border`, `--lr-radius`, `--lr-color-surface`,
`--lr-color-danger`, `--lr-color-text-quiet`, `--lr-focus-ring-width/-color/-offset`,
`--lr-opacity-disabled`.

**Optional peer deps:** none — internally renders `<lr-select>`, `<lr-option>`, and `<lr-number-input>`,
all bundled dependencies of this package imported directly, not optional peers.

```html
<lr-tool-param-form></lr-tool-param-form>
<script type="module">
  const form = document.querySelector("lr-tool-param-form");
  form.schema = {
    type: "object",
    properties: {
      title: { type: "string", title: "Title" },
      attendees: { type: "string", enum: ["team", "everyone"], default: "team" },
      allDay: { type: "boolean", title: "All day" },
    },
    required: ["title"],
  };
  form.value = draftArgs;
  form.addEventListener("lr-input", (e) => (draftArgs = e.detail.value));
  form.addEventListener("lr-validity-change", (e) => (formIsValid = e.detail.valid));
</script>
```

This component owns no Submit/Cancel/Approve chrome — a consumer composes it inside their own dialog
(e.g. `<lr-tool-approval-dialog>`) and reads `.value`/`.errors`/`checkValidity()` (or calls
`reportValidity()` right before acting). Fields render in `Object.keys(schema.properties)` order
(insertion order). A `'string'` property with a non-empty `enum` renders as a `<lr-select>` of
`<lr-option>`s; a plain `'string'` renders a text `<input>`; `'number'`/`'integer'` render a localized
`<lr-number-input>` (`step="1"` for integer, `step="any"` for number); `'boolean'` renders a
tri-state `<lr-select>` with localized Unset/True/False choices. This preserves the semantic
difference between an absent optional property and an explicit `false`. Enum and boolean
descriptions/errors flow through `<lr-select>`'s `.hint`/`.errorText` control chrome. The outer
component owns JSON Schema validity: `required` means an own property is present, so `''`, `0`, and
`false` are valid present values. Use `{ type: 'boolean', const: true }` together with `required`
for a must-confirm field. The outer validator enforces both presence and the exact `true` value.

Visible field and root validation errors remain ordinary descriptive text. When user interaction or
`reportValidity()` makes one or more new errors visible, their distinct messages are coalesced into
one addition to the shared assertive light-DOM announcement sink. Initial and reconnect renders
establish a silent baseline, so pre-existing validation state is not replayed.

Optional native `<form>` participation is implemented via `ElementInternals` attached directly in the
constructor (`static formAssociated = true`) rather than a string-value mixin, since this component's
value is a whole object: the value present at the first render is captured as the native default, and
`formResetCallback()` restores a fresh clone of that default while clearing touched/interaction state.
Consumer-set custom validity remains in force until explicitly cleared, matching native controls. The
`formDisabledCallback(disabled)` tracks inherited fieldset state separately from the author-owned
`disabled` property. JSON serialization is guarded: circular values, `BigInt`, throwing getters/`toJSON`, and
non-finite numbers cannot escape from an assignment or leave stale form data; the form entry is
temporarily removed and `formError`/custom validity are set until a serializable value replaces it.
This is layered on top of the primary `value` + `lr-input`/`lr-validity-change` contract.
The same safe serialized object is used as session-history/autofill state. Restoration accepts only
a JSON object, falls back to `{}` for malformed/non-object state, and does not emit `lr-input`.

**Known gotchas:**

- a schema property whose `type` isn't `'string'`/`'number'`/`'integer'`/`'boolean'`/`'array'` renders an inline
  "Unsupported field type" message exposed as `[part="unsupported"]` and fails closed with custom
  validity instead of throwing or being silently dropped.
- inline per-field errors only render once a field has been visited (`focusout`) at least once, or
  after an explicit `reportValidity()` call — `checkValidity()` alone never reveals them, matching
  every other form control in this library (`<lr-select>`/`<lr-combobox>`/`<lr-model-select>`
  all avoid flashing red before the user has touched anything).
- a key listed in `schema.required` but absent from `schema.properties` still fails closed. Because
  no field exists for that dangling reference, `reportValidity()` renders and focuses a localized
  root error naming the key rather than leaving an invisible, unreachable validity failure.
- `effectiveValue` distinguishes "key absent from `value`" (falls back to `default`) from "key present
  but `undefined`" (stays cleared and counts as absent for `required`) via `hasOwnProperty`, not an
  `=== undefined` fallback check.
- additional value keys are retained and submitted (matching JSON Schema's default open-object
  behavior), but schema-valued/false `additionalProperties` is outside this renderer's subset.
- `value` and `schema` are detached, deeply frozen assignment-time snapshots. Reassign either
  property after changing caller-owned input; direct in-place mutation cannot alter the component,
  and neither its own `checkValidity()`/`reportValidity()` nor native form validation resnapshots the
  original object. Re-assigning the same object is not a change (a parent re-render keeps the user's
  edits); assign a new object to discard them.
- `lr-validity-change` fires once immediately at connect time even before any user interaction, so a
  form with an unmet required field announces `valid: false` on mount, not only after the first edit.

---

**Pointer-state tokens:** `--lr-tool-param-form-control-hover-border-color` (default `var(--lr-color-brand)`).

## `lr-result-card` / `lr-result-field`

A small, tightly-coupled pair giving any custom `lr-tool-result-view` renderer (registered via
`registerToolRenderer()` in `../tool-result-view/registry.js`) a consistent "small bordered card +
label/value row" visual language, without each one hand-rolling its own box. Neither component has
any code dependency on the tool-result-view registry itself — they're generically usable anywhere a
small card/field shell is useful.

Removing `heading` or a result field `label` hides that text while preserving the card actions and
field value.

### `lr-result-card`

A small bordered card shell. Purely visual, with no state of its own beyond slot-presence tracking.

**Properties:**

- `heading: string = ''` — small heading for the card. Leave unset for an untitled card (e.g. a bare
  block of `lr-result-field` rows with no natural heading).
- `headingLevel: LyraHeadingLevel = 'none'` (attribute `heading-level`) — semantic level of
  `[part="heading"]`. The default `none` keeps it a plain label; `1`–`6` also exposes it to heading
  navigation at that level (`role="heading"` with `aria-level`).
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller
  `xs`/`2xs`) tightens the header/body padding for dense contexts (a card rendered as a row in a
  transcript or result list), same convention as `<lr-agent-run>`'s own `size`; `m` and larger keep
  the full padding. Purely a density knob: the border and background stay, so use `frame="plain"`
  instead to drop the chrome entirely. When both are set, plain leaves the dense padding and gaps
  intact.
- `frame: LyraFrame = 'card'` (reflected) — container treatment, in the library-wide `frame`
  vocabulary (`'card' | 'plain'`), the same property `<lr-agent-run>`/`<lr-card>` carry. `'card'`
  (the default) keeps the bordered, filled box. `'plain'` removes the border, background, and corner
  radius, so a card nested inside a host frame that already draws a border (e.g.
  `<lr-tool-result-view>`'s own chrome) doesn't double it. Plain controls only the chrome; the
  dense `size` tier's padding and gaps still apply when both are set. The exported alias `ResultCardAppearance` is
  retained as a name for the same union.
- `withActions: boolean = false` (attribute `with-actions`, reflected) — explicit first-render
  presence hint for the `actions` slot. Client-only markup normally does not need it because the
  component detects assigned actions during upgrade; set it before both server and browser first
  render when an actions-only header must be present in the no-JavaScript response and reused by
  hydration.

**Events:** none.

**Slots:** default (the card body — typically one or more `lr-result-field` rows, though any
content is accepted), `actions` (small header controls, e.g. a copy button, rendered alongside the
heading).

**CSS parts:** `base` (outer bordered container), `header` (present in the DOM at all times so a
later `slotchange` on `actions` is still observed, but `hidden` whenever there's no `heading` and no
`actions` content), `heading` (truncates with an ellipsis when it overflows; carries its own native
`title` attribute — the full string — so hovering the truncated text reveals it via the browser's
default tooltip, scoped to just this element rather than the whole card), `actions` (`hidden`
whenever the slot has no assigned content), `body`.

**Themeable custom properties:** `--lr-result-card-compact-header-padding` (default
`var(--lr-space-xs)`) — `[part="header"]` block/inline padding while `size` is `s` or smaller;
`--lr-result-card-compact-header-gap` (default `var(--lr-space-xs)`) — gap between
`[part="header"]`'s heading and actions at that size, one step tighter than the regular
`--lr-space-s`; `--lr-result-card-compact-body-padding` (default `var(--lr-space-xs)`) —
`[part="body"]` padding at that size; `--lr-result-card-compact-body-gap` (default
`var(--lr-space-2xs)`) — gap between `[part="body"]`'s children at that size, one step tighter
than the regular `--lr-space-xs`. The two gap knobs mean the dense tier tightens interior spacing,
not only the padding box — a dense card no longer keeps full-size gaps inside a shrunken frame.
`--lr-result-card-bg` (default `var(--lr-color-surface)`), `--lr-result-card-border-color`
(default `var(--lr-color-border-subtle)`) and `--lr-result-card-radius` (default `var(--lr-radius-container)`) retune
the card chrome without a `::part(base)` override. The border-color hook also colors
`[part="header"]`'s divider, so a retuned card doesn't strand a mismatched interior rule;
`frame="plain"` still drops the outer chrome and that divider.
Plus shared tokens — `--lr-space-2xs`/`-xs`/`-s`, `--lr-color-border-subtle`,
`--lr-color-surface`/`-text`, `--lr-radius-container`.

### `lr-result-field`

A single label/value row — e.g. "Status: 200 OK" or "Duration: 340ms" — rendered as a dense
"label: value" line by default, matching the compact, small-card presentation this pair exists for.

**Properties:**

- `label: string = ''` — the field name, e.g. "Status". Leave unset to render a value with no label.
- `value: string = ''` — plain-text value, e.g. "200 OK". Ignored once the default slot carries real
  content.

**Events:** none.

**Slots:** default — rich value content (e.g. a `lr-chip` status badge, or a plain text override),
taking precedence over `value` whenever it has any assigned content. "Real content" means any
assigned _element_ (even one with no text of its own, like an attribute-driven status badge) or any
non-whitespace text node — both a rich slotted badge and a plain-text override are caught.

**CSS parts:** `base` (row container), `label` (including its trailing colon), `value` (wrapper
around either the slotted content or the plain `value` text).

**Themeable custom properties:** shared tokens only — `--lr-space-xs`, `--lr-color-text`/
`-text-quiet`, `--lr-font`, `--lr-font-size-sm`, `--lr-line-height-1-4`.

**Optional peer deps:** none (either component).

```html
<lr-result-card heading="Weather">
  <lr-result-field label="Status" value="200 OK"></lr-result-field>
  <lr-result-field label="Duration" value="340ms"></lr-result-field>
  <lr-result-field label="Provider">
    <lr-chip variant="success">OpenWeather</lr-chip>
  </lr-result-field>
</lr-result-card>
```

**Known gotchas:**

- `HTMLElement.textContent` read on a shadow-DOM wrapper containing a `<slot>` does NOT include the
  slot's assigned/projected light-DOM content — only literal fallback children of the `<slot>` tag
  itself (there are none here). Reading `[part="value"]`'s own `.textContent` yields an empty value
  even when slotted content is rendering correctly; use the slot's
  `assignedNodes()`/`assignedElements()` instead.

---

## `lr-compare-panel`

Side-by-side A/B output comparison with a winner vote (LMSYS-arena / LangSmith-pairwise style): two
slotted panes, a vote bar, synchronized reading.

Disabled vote buttons retain their resting colors during hover and press, including an existing
selected vote.

At narrow widths, stacked response panes size to their content up to
`--lr-compare-panel-max-height`. Short responses remain fully readable; longer responses retain the
configured height limit and scrolling.

**Properties:** `labelA: string = ''` (attribute `label-a`) and `labelB: string = ''` (attribute
`label-b`) — pane headings. `vote: 'a' | 'b' | 'tie' | 'both-bad' | null = null` (reflected) — the
recorded winner, host-writable to reflect a previously-recorded vote back. `itemId: string = ''`
(attribute `item-id`) — an opaque id round-tripped through `lr-vote-request`. Changing only `itemId` clears
the prior vote; assigning both `itemId` and a controlled `vote` in one update preserves the explicit
vote regardless of property assignment order. `allowedVotes: readonly CompareVote[] = ['a', 'b',
'tie', 'both-bad']` (attribute: false) is the positive list of choices to render, always projected
in that canonical order; repeated/foreign values do not create controls. The list is clone-owned,
bounded, and frozen; reassign a new array after changing the allowed choices. `syncScroll: boolean =
false` (attribute `sync-scroll`) links both panes'
scroll position. `disabled: boolean = false` (reflected) disables every vote button and suppresses
`lr-vote-request`.

**Slots:** `a` (the first output — any content, a chat message, markdown, a viewer), `b` (the second
output), and `prompt` (optional shared-input header above both panes).

**Events:** `lr-vote-request` — `detail: { choice: 'a' | 'b' | 'tie' | 'both-bad'; itemId: string }`.
This is a cancelable veto point emitted before `vote` changes; call `preventDefault()` to preserve
the prior vote. `lr-vote-change` (`detail: { vote, itemId }`) follows once an accepted user vote is
committed; it never fires for a vetoed request or a host assignment. Pressing the button of the vote
already held emits neither event and announces nothing. Each pane is a tab stop only
while its response overflows the height cap.


**CSS parts:** `base` (the outer wrapper), `prompt` (the optional prompt header, hidden when the
`prompt` slot is empty), `panes` (the row, or under 640px column, wrapping both panes), `pane-a`,
`pane-b` (each pane's labeled scroll region), `pane-header` (a pane's visible heading), `vote-bar`
(the `role="group"` row of vote buttons), `vote-button` (one vote button), and `live-region` (the
internal vote-announcement live region).

**Themeable custom properties:** `--lr-compare-panel-max-height` (default `var(--lr-size-24rem)`) —
cap on each pane's scroll region before it scrolls internally;
`--lr-compare-panel-selected-bg` (default `var(--lr-color-brand-quiet)`),
`--lr-compare-panel-selected-border-color` (default `var(--lr-color-brand)`), and
`--lr-compare-panel-selected-color` (default `var(--lr-color-brand)`), and
`--lr-compare-panel-selected-font-weight` (default `var(--lr-font-weight-semibold)`) style the
selected vote button without changing shared brand tokens.

## `lr-span-waterfall`

For `lr-span-waterfall`, `lr-trace-tree`, `lr-agent-trace`, `lr-tool-timeline`, `lr-activity-feed`,
and `lr-test-results` (and likewise `lr-task-list` and `lr-eval-dataset`), assigning a new array
refreshes the rendered projection. Item objects keep their identity, but assigning the same array
again, even after mutating an item or the array itself, is ignored: create a new array to publish
a change. Unrelated property updates reuse the current projection where possible.

Use `maxNodes` (attribute `max-nodes`) to set the array projection limit from 1 to 5000.
It defaults to 500. The default `frame="plain"` has no outer border. Use `frame="card"`
for a bordered timeline. Small sizes reduce row height from the default `size="m"`.

The horizontal-timeline projection of the same `LyraSpan[]` `<lr-trace-tree>` consumes: a time
axis, one row per legacy span in start order, status-toned bars (Langfuse timeline / Temporal
event-history style).

With `treeSource` unset, span views omit whitespace-only IDs and preserve every nonblank business ID exactly, including
surrounding whitespace. The first valid admitted duplicate continues to win.

**Complete provider timeline:** `treeSource: TraceTreeSource | undefined`
(attribute: false) takes precedence over `spans`; invalid defined providers show a localized failure.
Setting `undefined` restores current legacy spans. The exact alias is shared with `lr-trace-tree`:
`LyraHierarchySource<LyraSpan, LyraHierarchyQuery, LyraTraceSourceSummary>`. The provider controller, its view and `<lr-virtual-list>` load the first time a source is assigned; `updateComplete` waits for them, and array-mode hosts never load them.

```ts
import type { TraceTreeSource, LyraSpan } from
  "@aceshooting/lyra-ui/components/agent-tools/span-waterfall/span-waterfall.class.js";
import type { LyraTraceSourceSummary } from "@aceshooting/lyra-ui/data-sources.js";
```

The immutable provider revision is a nonempty string or finite number. Its `project` receives
revision/locale/abort signal, prior opaque state, provider reset/toggle/reveal/item-select actions,
and `{ search: '', hiddenKinds: [] }`. Return `{ state, total, rows, summary, focusIndex? }` as in
the trace-tree contract. `total` counts all logical nodes including collapsed ones; `rows.count`
is the complete visible preorder. Counts are safe nonnegative integers with `rows.count <= total`.
Rows use indexed `itemAt`/`keyAt`/`indexOfKey`, or ranged `read` with required direct `indexOfKey`.
Provider preorder is displayed as supplied, without local start-time sorting or a full topology
scan. Each row's `key === value.id`, parent/depth/sibling/child metadata, expanded, selected and
disabled states are authoritative; span `parentId` does not rebuild source topology.

Required `summary: LyraTraceSourceSummary { startMs, endMs }` describes the complete trace,
independently of the loaded window. Endpoints are finite nonnegative trace-relative milliseconds,
end is at least start and their difference is finite. Missing/invalid summaries fail visibly;
current rows and stale legacy extents never substitute. Equal global endpoints remain valid.
Default axis/bar extent uses that global start/end, so an offscreen tail does not stretch visible
bars. `viewStartMs`/`viewEndMs` override the display window without reloading the provider: null
uses the corresponding global endpoint, nonfinite input falls back, finite explicit start/end
clamp to `0..Number.MAX_SAFE_INTEGER - 1` / `0..Number.MAX_SAFE_INTEGER`, and an end at/before start
uses `start + 1` for drawing. Source summary values remain unchanged by display overrides.

Closed source display records retain id/name/kind/status/start/end; start is finite/nonnegative
and an explicit end finite and at least start. Existing kind/status normalization applies.
Oversized strings/rows fail without clipping: keys/state/display strings are at most 65,536 UTF-16
units each, row text including key/parent accounting at most 65,536, and cache/staging/focused-row
plus projection state share 2,000,000 payload units. Four 100-row pages (400 rows) plus one focused
ready row are retained; at most 301 rows mount. Range reads request at most 100 rows with two
physical reads pending; projection calls serialize with only the latest intent queued. Global
uniqueness, immutable consistency and full trace summary truth remain provider obligations.

`revealSourceKey(key: string): Promise<boolean>` directly resolves a full-source key, opens its
ancestors and focuses its row. It returns false for missing, disabled, invalid, failed, revoked or
unset-source targets. Home/End reaches full visible-preorder endpoints; branch navigation is
RTL-aware and disabled-row traversal is bounded to 32 candidates. Controlled `activeSpanId` paints
current state and reveals once per binding/ID without changing on activation. Accepted item
activation emits only existing `lr-span-select { spanId }`. Expansion uses provider actions;
there is no new public toggle event. `source-row` owns the single treeitem/focus/activation target,
while its duration bar is decorative, unlike the legacy interactive bar below.

Reassign even the same provider, or call a keyless `requestUpdate()`, after revision/state changes.
Named display/selection/view-window paints reuse accepted data. Locale/lifecycle/source changes
revoke obsolete requests, controls, reveal effects and announcements; ignored aborts keep physical
permits until settlement. Localized loading/error/empty/retry and source counts do not turn newly
loaded historical spans into status-change announcements. Source-only parts are `source-list`,
`source-row`, `source-label`, `source-toggle`, `source-status` and `source-error`; existing axis,
name/bar/meta/status/duration parts remain applicable. The following array admission/sorting and
interactive-bar descriptions apply with `treeSource` unset.

**Properties:** `spans: LyraSpan[] = []` (attribute: false) — `LyraSpan { id: string; parentId?:
string; name: string; kind: 'agent' | 'llm' | 'tool' | 'retriever' | 'embedding' | 'other';
startMs: number; endMs?: number; status: 'pending' | 'running' | 'success' | 'error' | 'denied' | 'incomplete' | 'unknown';
tokensIn?: number; tokensOut?: number; costText?: string; detail?: string }`, exported from
`trace-tree/span.ts`. `startMs`/`endMs` are milliseconds **relative to the trace start**, not
wall-clock timestamps; `endMs` is absent while the span is still running. `costText` is preformatted
by the host (e.g. `"$0.0012"`) and rendered verbatim, never parsed or summed. One flat array powers
both this component (timeline projection via `startMs`/`endMs`) and `lr-trace-tree` (hierarchy
projection via `parentId`) — never two shapes. Foreign runtime `kind` values render as `'other'`;
explicitly unrecognized `status` values render the localized neutral `'unknown'` state, while an
absent status renders `'pending'`. Raw provider status text is never shown. Assignment retains the
first 10,000 source entries in a bounded readonly outer snapshot; admitted row identities feed a
descriptor-safe copy of the closed span display schema, so opaque provider fields do not consume
the shared deep-copy budget. Reassign the collection after record changes. By default, at most 500 unique valid
spans mount; when `activeSpanId` resolves beyond
the ordinary input-order budget, that span and its ancestor path reserve positions so the
controlled active state remains visible. A localized `[part="limit"]` note reports the actual
number shown and the assigned source count when either ceiling omits entries. Counts use the
effective locale; initial truncation stays silent and a later transition into truncation is
announced politely. The time axis scales to the full admitted trace, measured before the row
cap is applied, so spans omitted only by that render cap cannot shrink the axis and stretch the
surviving bars across the track. Active changes within the ordinary window reuse the existing
projection and sort; reserving an outside active path can change the projection.
`activeSpanId: string | null = null`
(attribute `active-span-id`), `viewStartMs: number | null = null` (attribute `view-start-ms`) and
`viewEndMs: number | null = null` (attribute `view-end-ms`) — override the auto-computed time
window, `withoutAxis: boolean = false` (attribute `without-axis`) — hides the time-ruler row, and
`label?: string` (omission localizes the default; `''` is used verbatim).

The granular `@aceshooting/lyra-ui/components/lr-trace-tree.js` entry also
type-exports `LyraSpanKind` and `LyraSpanStatus`, and exports
`normalizeLyraSpanKind(value)` / `normalizeLyraSpanStatus(value)` for normalizing provider data
before assigning `spans`. These helpers are intentionally granular-only rather than root-barrel
exports.

**Events:** `lr-span-select` — `detail: { spanId: string }`, a bar/row was activated (click, Enter,
Space).

**Accessible name, label and active colour:** each bar's accessible name includes its start offset, and moving between bars no longer announces through a live region (the `live-region` part is removed). `label` is used verbatim including `''` (omission localizes the default, as in `lr-trace-tree`). `--lr-span-waterfall-row-active-color` (default `var(--lr-color-text)`) colours the active row's status and duration text.

**CSS parts:** `base`, `axis` (the time-ruler row, hidden when `without-axis` is set), `tick`, `tick-label`,
`row`, `name` (the row's name gutter), `bar-track`, `bar` (the interactive, focusable status-toned
bar), `meta` (secondary row info; status text and duration show at every width, beside the bar when wide and under it when narrow), `status-text`, `duration`, `empty` (shown
when `spans` is empty), `limit` (the actual shown/source count for projection or input truncation).
The painted bar follows the visible span duration, with a one-border-width floor. Its transparent
pointer target extends to the shared icon-button size inside the track (36px by default).

With `treeSource` set, additional CSS parts are `source-list` (bounded provider virtual viewport), `source-row` (flat
logical tree item and focus owner), `source-label` (row content), `source-toggle` (expand/collapse
or retry button), `source-status` (loading, full-source count or empty text), and `source-error`
(localized projection or row failure).

The terminal axis tick is end-aligned so its label remains inside the allocated chart width, and an
interior tick label that would overprint a neighbour is hidden (the terminal label is kept). Roving
keyboard focus is computed from the currently rendered/filtered span ids, so a hidden active span
cannot leave the component with no `tabindex="0"` stop.

**Themeable custom properties:** `--lr-span-waterfall-name-width` (default `8rem`),
`--lr-span-waterfall-stripe-speed` (a `running` span's striped-bar animation duration; defaults to
`--lr-duration-ambient` — the bare-duration token, not the `--lr-transition-ambient`
duration+easing shorthand, which is invalid in an `animation-duration` slot), and
`--lr-span-waterfall-row-active-bg` (default
`var(--lr-color-brand-quiet)`) — the background of the active (`activeSpanId`) row.
Status-scoped bar hooks are `--lr-span-waterfall-success-color` (default
`var(--lr-color-success)`), `--lr-span-waterfall-error-color` (default
`var(--lr-color-danger)`), `--lr-span-waterfall-denied-color` (default
`var(--lr-color-warning)`), `--lr-span-waterfall-running-color` (default
`var(--lr-color-brand)`) for the running stripe foreground,
`--lr-span-waterfall-running-stripe-color` (default `var(--lr-color-brand-quiet)`) for its
contrasting background, and `--lr-span-waterfall-pending-border-color` (default
`var(--lr-color-border-strong)`) for pending bars. In forced colors, running bars retain their
stripes and pending, incomplete and unknown spans retain a dashed outline with a transparent fill.

That last one follows the convention every **state-scoped** custom property in this family uses, and
it is worth reading once: it is an inline `var()` fallback at its point of use and is deliberately
**not** declared on `:host`, so it can be set on the element _or on any ancestor_ and still reach the
rule that consumes it. It exists because Shadow Parts forbids an attribute selector after `::part()`
— `::part(row)[data-active]` and every selector like it is invalid CSS — so before it, the only way
to restyle a state-dependent surface was to override a library-wide `--lr-color-*` token, which repaints
every other surface reading that token. Every `*-active-*`, `*-selected-*` and per-state color
property below works the same way.

## `lr-task-list`

A live, collapsible tracker for an agent's plan: ordered steps with per-step lifecycle status and one
level of nested sub-steps, embedded in the transcript. `items` is controlled and never mutated by this
component. Unlike `<lr-stepper>`'s single-`current` navigation, task-list has no selection and
several steps may be `running` at once. By default it is a status report; with `treeSource` unset,
`reorderable` adds controlled keyboard reorder requests without changing ownership of `items`.
Legacy status changes and confirmed moves are announced through an internal `<lr-live-region>`.

In a reorderable array, one row is in the tab sequence. Up, Down, Home and End move focus
through visible tasks and subtasks. Ctrl/Cmd with Up or Down requests a sibling reorder.

**Methods:** `focus(options?)` and `blur()` target the disclosure button. A connected focus request
before the first render waits for the button. Host `click()` activates the rendered button and
honors cancellation of `lr-toggle-request`. With `without-collapse`, all three methods use
native host behavior.

**Complete source tasks:** `treeSource: TaskListSource | undefined`
(attribute: false) takes precedence over `items`; invalid defined sources fail visibly without
falling back to the array. Only `undefined` restores current legacy items. The provider controller, its view and `<lr-virtual-list>` load the first time a source is assigned; `updateComplete` waits for them, and array-mode hosts never load them.

```ts
import "@aceshooting/lyra-ui/components/lr-task-list.js";
import type { TaskListSource, TaskItem, TaskStatus } from
  "@aceshooting/lyra-ui/components/agent-tools/task-list/task-list.class.js";
import type { LyraHierarchySource, LyraHierarchyQuery, LyraTaskSourceSummary } from
  "@aceshooting/lyra-ui/data-sources.js";
```

`TaskListSource = LyraHierarchySource<TaskItem, LyraHierarchyQuery, LyraTaskSourceSummary>`.
The exact shared hierarchy/request/row protocols and
`LyraTaskSourceSummary` declaration are in [shared source contracts](shared/events-and-types.md).
The required summary has readonly `total` and `completed` safe nonnegative integers with
`completed <= total <= projection.total`. Its counts describe all top-level tasks, independently
of the current visible preorder and mounted rows. `projection.total` counts all logical tasks,
including collapsed children; `projection.rows.count` counts the complete currently visible
preorder and cannot exceed that total. The header uses the provider's summary, never counts
from a loaded window; unavailable summaries do not paint a fabricated 0-of-0 header.

The provider implements `project({ revision, locale, signal, query, state, action })`; query stays
`{ search: '', hiddenKinds: [] }`. Revision is a nonempty string or finite number. Each immutable
projection supplies a nonempty `state` token of at most 65,536 UTF-16 units,
`total`, `rows`, required `summary` and optional `focusIndex`. Rows use either indexed
`count`/`itemAt`/`keyAt`/`indexOfKey`, or ranged `count`/`read`/`indexOfKey`; ranged reads return
exactly the requested in-bounds range. Keys resolve directly without a full-source scan.
Provider preorder, parent keys, one-based `level`/`position`/`setSize`, `childCount`, `expanded`,
`selected`, optional `disabled` and `selectionState` own topology and semantic metadata.
Task rows must be level 1 with null parent, or level 2 with a nonempty parent and no children;
deeper source rows fail visibly. The component never traverses `value.children` or opaque task
metadata, and `row.key` must equal the nonblank `value.id`.

Source values copy only own data fields `id`, `label`, `status` and optional `detail`.
Accessor-backed fields reject; nonstring label/detail normalize to empty text. The shared terminal spellings are accepted for
`status` (`done`/`completed`/`complete` as `success`, `failed` as `error`, `cancelled` as `incomplete`);
any other unknown status becomes `'pending'`. A normalized row's key, parent key, id, label and detail share a 65,536 UTF-16-unit
budget. Retained rows, focused reserve and pending admission share a 2,000,000-unit payload
ceiling. Four 100-row pages retain at most 400 rows plus one focused row; at most 301 rows mount,
with at most two physical range reads. Projection work permits one physical call and only the
latest queued intent; ignored aborts keep their physical permits until settlement. Provider
storage and indexing remain caller-owned.

The virtualized tree navigates the complete visible preorder, with global Home/End, Up/Down,
RTL-aware expansion/parent keys and disabled-row handling. `revealSourceKey(key: string):
Promise<boolean>` requests a provider reveal and focuses its returned `focusIndex`; it resolves
false when no source is set, the key is invalid/absent/disabled, focus cannot be transferred, or
the operation is obsolete. Reveal, refresh and row focus emit no task action or selection event.
Row activation does not request provider selection. Provider expansion controls remain available,
but emit no new task toggle event; the existing `lr-toggle-request`/`lr-toggle` pair controls only
the outer panel. `reorderable` and `maxNodes` govern legacy items; source mode disables reorder,
clears pending moves and never replays historical per-item status changes as fresh announcements.

`heading`, `headingLevel`, `frame`, `size` and panel collapse remain local presentation. The
header's existing cancelable toggle proposal/veto behavior remains; a superseded proposal cannot
change a replacement view. Source rows retain status icons, text/detail and `detail-<id>` slots.
Their native treeitem accessible names derive from the rendered status, label, detail and rich
slot content, each once; the focus owner is `source-row`, rather than a legacy reorder row.
Source parts are `source-list`, `source-row`, `source-label`, `source-toggle`, `source-status` and
`source-error`. Localized loading, complete visible/logical counts, empty, projection failure and
per-row retry states stay distinct. Initial status is quiet; later current source status/failure
changes use light-DOM announcements without historical task-status replay.

Reassign even the same source or call a keyless `requestUpdate()` after revision/state changes.
Named presentation paints reuse accepted data unless revision or effective locale changes.
Source/revision replacement, reveal/expansion supersession, disconnect and adoption revoke old
rows, callbacks and effects; reconnect requests the current source. Retained controls cannot act
on a replacement row that reuses the same key. Provider results and displayed records must remain
immutable for their captured revision.

**Legacy array admission:** with `treeSource` unset, the list renders at most `maxNodes` tasks
(default 500) across top-level rows and direct children;
`[part="limit"]` explains when source admission or rendering omits tasks. The summary counts every
valid admitted top-level task. Initial limit notices are silent; a later transition into truncation is announced politely.
Assignment examines the first 10,000 outer entries; direct-child arrays share a separate 10,000-position
budget. Display fields are copied without invoking accessors or traversing opaque metadata. Reassign
a new array after changing task data; unrelated updates and reconnects retain the assigned snapshot.

**Properties:** `items: readonly TaskItem[] = []` (attribute: false) — `TaskItem { id: string; label: string;
status: TaskStatus; detail?: string; children?: readonly TaskItem[] }` with `TaskStatus = 'pending' |
'running' | 'success' | 'error' | 'incomplete'` (both exported here). `incomplete` is a step that stopped
without finishing (a cancelled run): a neutral level-dash glyph, the localized `statusIncomplete` text,
a polite announcement, and it is not counted as completed. `detail` is an optional secondary plain-text
line; `children` is exactly **one** level of sub-steps — a child's own `children` is ignored with a
`console.warn`. Runtime non-record rows and rows without a nonempty string `id` are omitted before
rendering, summaries, announcements, and reorder validation. While `reorderable`, every retained
top-level task and direct child must additionally have a globally unique `id`; duplicate data stays
visible but fails closed, with no row keyboard stops or reorder requests.
`maxNodes: number = 500` (attribute `max-nodes`) sets the rendered parent-plus-child budget,
normalized to `1..5000`; unset or non-finite values restore 500.
`reorderable: boolean = false` (reflected) enables Ctrl/Cmd+ArrowUp/ArrowDown on a focused task.
It emits a request only; the host must assign a new reordered `items` array before the task visibly
moves or an announcement is made. `heading?: string` — the visible section title; omission
localizes `taskListLabel` (`'Tasks'` in the built-in English catalog); any supplied value is an
explicit verbatim override, including `'Tasks'` under a non-English `.strings` catalog and `''`.
`headingLevel: LyraHeadingLevel = 'none'`
(attribute `heading-level`, reflected) — `1`–`6` expose the visible header as that semantic heading
level around either its disclosure button or static content, and `none` (the default, which invalid
untyped values also resolve to) keeps the header visual-only. `collapsed: boolean = false` (reflected) — hides the
body; the list starts shown. `withoutCollapse: boolean = false` (attribute
`without-collapse`) — renders the header as a static heading with no toggle; `collapsed` can still
be set programmatically. `size: LyraSize = 'm'` (reflected)
— density on the shared size scale: `s` (and the smaller `xs`/`2xs`) tightens header/body padding
and item gap for dense contexts (a plan tracker nested in an already-padded transcript row), same
convention as `<lr-agent-run>`'s `size`; purely a density knob, the border and background stay.
`frame: LyraFrame = 'card'` (reflected) — container treatment, in the
library-wide `frame` vocabulary (`'card' | 'plain'`); `'plain'` removes `[part="base"]`'s border,
background, and corner radius so a list embedded in a container that already draws a border (an
agent-run panel, a message bubble) doesn't double it. The exported alias `TaskListAppearance` is
retained as a name for the same union.

**Slots:** `detail-<id>` — dynamic, one per item id (e.g. `slot="detail-step-3"`); rich detail under
that item's label, typically a `<lr-tool-call-chip>` or file `<lr-chip>`.

**Events:** cancelable `lr-toggle-request` (`detail: { expanded }`, the requested state), `lr-toggle` — the header was activated, expanding or collapsing the panel. `detail: {
expanded }`. `lr-reorder` — Ctrl/Cmd+ArrowUp/ArrowDown requests moving the focused task within its
own sibling list. `detail: { taskId, parentTaskId, fromIndex, toIndex }`; `parentTaskId` is `null`
for a top-level task and indices are sibling-scoped. It fires only with `treeSource` unset while
`reorderable` with unique,
nonempty ids.
A boundary key is a silent no-op, so it never reparents a child; the component announces success only
after the host's rendered array confirms the exact requested swap.

**Toggle request:** `lr-toggle-request` (`detail: { expanded }`) is a cancelable proposal dispatched before the header toggles; preventing it keeps the panel as is.

**CSS parts:** `base`, `header` (a `<button>` unless `without-collapse` is set, plain content
otherwise, within the configured semantic heading), `label` (the `heading` text),
`summary` (the visible "N of M completed" summary, top-level items only), `toggle` (the chevron
indicator, not rendered while `without-collapse`), `body` (the list of items, `hidden` while collapsed),
`item` (legacy `role="listitem"`; carries `data-status`/`data-id`/`data-depth` and is focusable only for
valid `reorderable` data), `status-icon`, `item-label`, `item-detail`, `limit` (shown when the task
source or render cap is exceeded), and `item-children` (the
nested `role="list"` wrapper around a top-level item's children).

With `treeSource` set, additional CSS parts are `source-list` (bounded provider virtual viewport), `source-row` (flat
logical tree item and focus owner), `source-label` (row content), `source-toggle` (expand/collapse
or retry button), `source-status` (loading, full-source count or empty text), and `source-error`
(localized projection or row failure).

**Themeable custom properties:** `--lr-task-list-spin` (default `var(--lr-duration-ambient) linear`, i.e.
`1.8s linear`, collapsing to `0.001ms linear` under `prefers-reduced-motion`) — running-status
icon spin animation duration/timing; `--lr-task-list-compact-header-padding` (default
`var(--lr-space-2xs) var(--lr-space-s)`) — `[part="header"]` padding while `size` is `s` or smaller;
`--lr-task-list-compact-header-gap` (default `var(--lr-space-2xs)`) — gap between `[part="header"]`'s
label/summary/toggle at that size, one step tighter than the header's regular
`--lr-space-xs`, so the dense tier tightens the header's _interior_ spacing and not just its padding;
`--lr-task-list-compact-header-font-size` (default `var(--lr-font-size-sm)`) — `[part="header"]`
font size at that size, completing the dense header's typography alongside its padding and
gap;
`--lr-task-list-compact-gap` (default `var(--lr-space-2xs)`) — gap between `[part="body"]`'s item
rows at that size; `--lr-task-list-compact-body-padding` (default `var(--lr-space-2xs)
var(--lr-space-s) var(--lr-space-s)`) — `[part="body"]` padding at that size;
`--lr-task-list-pending-color` (default `var(--lr-color-text-quiet)`),
`--lr-task-list-running-color` (default `var(--lr-color-brand)`),
`--lr-task-list-success-color` (default `var(--lr-color-success)`),
`--lr-task-list-error-color` (default `var(--lr-color-danger)`), and
`--lr-task-list-incomplete-color` (default `var(--lr-color-text-quiet)`) independently retint the matching
status icons without changing shared status tokens. `--lr-task-list-bg` (default
`var(--lr-color-surface)`), `--lr-task-list-border-color` (default `var(--lr-color-border)`) and
`--lr-task-list-radius` (default `var(--lr-radius)`) retune `[part="base"]`'s card chrome without a
`::part(base)` override; the border-color hook also colors the header/body divider that
`frame="plain"` keeps.

**Pointer-state tokens:** `--lr-task-list-header-hover-bg` (default `var(--lr-color-brand-quiet)`), `--lr-task-list-header-active-bg`, `--lr-task-list-item-hover-bg` (default `var(--lr-color-brand-quiet)`), `--lr-task-list-item-active-bg`.

## `lr-terminal`

A read-only ANSI console for streamed agent/tool output. Not a PTY: no stdin/keystroke handling, no
cursor-addressed full-screen apps. An ANSI sequence split across chunks retains at most 4,096
characters; an overlong unterminated CSI/OSC sequence is dropped and the next write resumes from a
clean parser boundary. Carriage return and erase-in-line (`CSI K`, `0K`, `1K`, `2K`) support
in-place progress updates; other cursor-addressing sequences remain unsupported.

The buffer retains at most 2,000,000 UTF-16 text units and 10,000 lines, subject to
`max-scrollback`. Each `write()` or content commit accepts at most 1,000,000 UTF-16 units; each
line accepts at most 20,000 scalar columns. When a commit loses data, `lr-overflow` carries
`LyraTerminalOverflowDetail { truncated: true; inputCharactersDropped: number;
lineCharactersDropped: number; linesDropped: number }`. Character counts use UTF-16 units;
`linesDropped` includes scrollback and resource-limit pruning. `write()` remains `void`. Supply
bounded chunks and consume this event when complete capture matters.

Direction: every line is left-to-right. With `without-wrap`, the scrollport is laid out left-to-right as well, so a long line scrolls from its start and, under `dir="rtl"`, the vertical scrollbar sits on the physical right; the toolbar and jump-to-latest control still follow the page direction. By default (lines soft-wrap), the scrollport follows the page direction.

A search with no matches clears earlier rendered match markers. Removing the `content` attribute
clears output and preserves the normal `null` property readback.

**Properties:** `content: string = ''` — initial/replaceable buffer content, parsed for ANSI/SGR
codes. `replace(content: string): void` synchronously replaces the parsed buffer and reactive
`content` source, preserving commit order with same-turn `write()`/`clear()` calls.
`maxScrollback: number = 5000` (attribute `max-scrollback`), `follow: boolean = true`
(reflected) — stick-to-bottom, `withoutWrap: boolean = false` (attribute `without-wrap`, reflected)
— keeps each line on one horizontally scrollable row instead of soft-wrapping it,
`withoutCopyButton: boolean = false` (attribute `without-copy-button`, reflected) and
`downloadable: boolean = false` (reflected) toggle the toolbar buttons, `filename:
string = 'terminal.log'`, `announceOutput: boolean = false` (attribute `announce-output`),
`accessibleLabel: string = ''` (attribute `aria-label`), `highlights: readonly LyraHighlight[] = []` (attribute:
false), and `activeHighlightId: string | null = null` (attribute: false). Empty/blank highlight ids
and later duplicates are omitted before painting, focus ownership, active lookup, and activation
events. A non-empty host `aria-label` is forwarded to the nested `role="log"`; an absent or explicit
empty value uses the localized terminal-purpose fallback, so the actionable log remains named.
`size: LyraSize = 'm'` (reflected) — density on the shared size scale: `s` (and the smaller
`xs`/`2xs`) tightens `[part="toolbar"]`'s padding and gap and each rendered line's inline padding
for a terminal embedded in an already-padded transcript row, the same convention `<lr-task-list>`
and `<lr-thinking-panel>` use; purely a density knob, the card border and background stay.
`frame: LyraFrame = 'card'` (reflected) — container treatment in the library-wide
`frame` vocabulary (`'card' | 'plain'`); `'plain'` removes `[part="base"]`'s border, corner radius,
and raised surface so a terminal nested inside a container that already draws a border (an agent-run
panel, a message bubble) doesn't double it, while keeping the toolbar/log divider and whichever
regular or dense padding applies. `anchorKinds:
LyraAnchor['kind'][] = ['line-range']` is readonly — a scrollback buffer addresses positions by line number, so `line-range` is the
only kind `scrollToAnchor()` resolves; `page`/`text-quote`/`region` belong to the paginated document
viewers, not here. `<lr-terminal>` is not registered in the document-renderer registry, so this field
is a plain readonly property rather than the `DocumentAnchorTarget` mixin's `override readonly` one.

**Methods:** `write(text)` appends ANSI-parsed text to the buffer, subject to the bounded partial
sequence behavior above. `clear()` empties the buffer.
`scrollToBottom()` and `scrollToAnchor(anchor): Promise<boolean>` control scroll position.
`search(query): Promise<number>` (resolves the match count after the resulting render),
`searchNext()`, `searchPrevious()`, and `clearSearch()` drive in-buffer text search — matching is
line-granular (a match identifies a whole line, not a character range) and capped, so `matchCount`
stops climbing on a pathologically repetitive buffer. `getPlainText()` returns the SGR-stripped
plain text of the whole buffer.

**Events:** `lr-copy` (`detail: { ok: true, text }`, emitted only after a successful clipboard write),
`lr-error` (no detail) and `lr-copy-error` (`detail: { ok: false, text, reason, error }`) on clipboard failure,
`lr-download-request` (`detail: { filename }`, cancelable — by
default the component creates a plain-text `Blob`/object URL and activates a synthetic
`<a download>`; `preventDefault()` suppresses that built-in download so the host can substitute
server-side or other handling),
`lr-overflow` (`detail: LyraTerminalOverflowDetail`, a write or content commit lost data),
`lr-follow-change` (`detail: { following }`), `lr-search-change` (`detail: { query, matchCount,
matchCountExact, activeIndex }`; `matchCountExact` is `false` once a search hits the 10,000-match
ceiling, marking `matchCount` as a lower bound rather than an exact total),
`lr-highlight-activate` (`detail: { highlightId }`), and `lr-text-select` (`detail: {
text, anchor, rects }`). The terminal reports a selection inside its viewport on key or pointer release, or once a keyboard or touch selection settles, once for unchanged endpoints.
User scrolling and the jump-to-latest control emit `lr-follow-change`. Search and anchor navigation
release following silently, and setting `follow` to `true` directly scrolls to the latest line at once,
also without an event. Copy outcomes are announced. When an input or line exceeds the character
limit, `part="limit"` displays the localized `terminalOutputTruncated` note until the buffer is replaced or cleared.

**CSS parts:** `base`, `toolbar` (only rendered when copy/download are enabled), `copy-button`,
`download-button`, `viewport` (the `role="log"` scrollable region), `line` (one rendered line; carries
`data-line-number`/`data-match`/`data-highlight-tone`, and is forwarded via `exportparts` so
`lr-terminal::part(line)` reaches the rendered lines from a consumer stylesheet despite them living
in the internal `<lr-virtual-list>`'s shadow root), `jump-to-latest` (shown while `follow` is
disengaged and new output has arrived), `line-interactive`, `line-highlight-accent`,
`line-highlight-success`, `line-highlight-warning`, `line-highlight-danger`, `line-highlight-neutral`,
`line-match`, `line-active-match`, and `announcer` (the visually-hidden, `aria-hidden` mirror
of the text last announced while `announce-output` is set).

`[part="announcer"]` is a styling and inspection surface only — it carries **no** live-region role
of its own. The announcement itself goes to the library's shared **light-DOM** polite region,
appended to the consumer's `<body>` and marked `data-lr-live-region="polite"`, because a live
region inside a shadow root is not reliably announced (JAWS with Firefox ignores one outright).
Inspect the shared region, not `::part(announcer)`, when reading an announcement; the part remains
the right hook for styling and for reading back what the terminal last announced. Also `limit` (the localized notice shown once input or a line exceeded the size limits and output was omitted).

**Themeable custom properties:** `--lr-terminal-height` (default `var(--lr-size-20rem)`) — the
viewport's block size; not declared on `:host`, so it is inherited from the host or any ancestor.
`--lr-terminal-surface-color` (default `var(--lr-color-surface-raised)`) controls the card-frame
background and the fallback foreground for inverse ANSI segments without an explicit background;
`frame="plain"` remains transparent. `--lr-terminal-border-color` (default
`var(--lr-color-border-subtle)`) and `--lr-terminal-radius` (default `var(--lr-radius)`) complete that card
chrome — the border-color hook also colors the toolbar/log divider `frame="plain"` keeps.
`--lr-terminal-surface-color` keeps its established name; nothing was renamed.
`--lr-terminal-toolbar-button-hover-bg` (default
`var(--lr-color-brand-quiet)`) and `--lr-terminal-toolbar-button-active-bg` (default
`color-mix(in oklab, var(--lr-terminal-toolbar-button-hover-bg, var(--lr-color-brand-quiet)),
var(--lr-color-mix-partner) var(--lr-color-mix-active))`) control the copy and download buttons.
`--lr-terminal-line-hover-bg` (default `var(--lr-color-brand-quiet)`) and
`--lr-terminal-line-active-bg` (default `color-mix(in oklab, var(--lr-terminal-line-hover-bg,
var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))`) control
activatable highlighted lines. `--lr-terminal-highlight-accent-bg` (default `var(--lr-color-brand-quiet)`),
`--lr-terminal-highlight-success-bg` (default `var(--lr-color-success-quiet)`),
`--lr-terminal-highlight-warning-bg` (default `var(--lr-color-warning-quiet)`),
`--lr-terminal-highlight-danger-bg` (default `var(--lr-color-danger-quiet)`), and
`--lr-terminal-highlight-neutral-bg` (default `var(--lr-color-surface)`) — the background of a
`highlights[]` entry of the matching `tone`. `--lr-terminal-compact-toolbar-padding` (default
`var(--lr-space-2xs) var(--lr-space-xs)`) and `--lr-terminal-compact-toolbar-gap` (default
`var(--lr-space-2xs)`) retune `[part="toolbar"]`'s padding and button gap while `size` is `s` or
smaller, and `--lr-terminal-compact-line-padding-inline` (default `var(--lr-space-xs)`) retunes each
rendered line's inline padding at that size — all three sit behind inline `var()` fallbacks, so a
transcript can retune every nested terminal at once without restating the rules. Each highlight
background is decoupled from the identical shared token it
falls back to (e.g. `accent`'s `--lr-color-brand-quiet` is also the copy/download-button hover tint)
so retinting one tone doesn't repaint the other surface reading that token, and from any
`::part('line')` stylesheet override — the background is applied inline, so a stylesheet rule can't
beat it without `!important`.

**The ANSI/SGR palette is two token sets, not one.** SGR gives the sixteen colour names two
different jobs, and each job is themed separately:

- `--lr-terminal-color-<name>` — **foregrounds**, i.e. `CSI 30`–`37` and `CSI 90`–`97`, drawn _on_
  the terminal panel.
- `--lr-terminal-bg-<name>` — **backgrounds**, i.e. `CSI 40`–`47` and `CSI 100`–`107`, drawn _under_
  the panel's text.

`<name>` is `black`, `red`, `green`, `yellow`, `blue`, `magenta`, `cyan`, `white` and their
`bright-` counterparts — 32 tokens in all, each with its own `--lr-theme-terminal-color-*` /
`--lr-theme-terminal-bg-*` retheme hook, and each with a separate light- and dark-mode value.

The two sets exist because each is solved against a different reference, which is what makes the two
cases a program cannot avoid legible:

1. every `--lr-terminal-color-*` clears 4.5:1 against `--lr-color-surface-raised` — the panel
   `<lr-terminal>` paints for itself — so **any foreground is legible on the panel**;
2. every `--lr-terminal-bg-*` clears 4.5:1 against the panel's default text colour, which is the
   foreground actually in effect whenever a program sets a background and no explicit colour, so
   **the default foreground is legible on any background**.

A single shared set could not do both: foregrounds solved against a light panel are all dark, so
`ESC[41m` would paint a near-black red behind near-black text. An _explicit_ foreground+background
pair (`ESC[30;47m`) is the emitting program's choice and is not guaranteed here, exactly as in a
native terminal — sixteen against sixteen is 256 combinations, several degenerate by construction.

Each colour keeps its canonical ANSI hue (a terminal's red has to look like red, or escape sequences
stop meaning what every other terminal makes them mean); only lightness is solved for. The
consequence worth stating: on a light panel every background is a light tint, so `ESC[40m` ("black
background") renders as the darkest tint that still leaves the default text readable rather than as
literal black. Extended-colour sequences follow the same split: 256-colour indices 0–15 resolve to
the role-matching named token (so `ESC[48;5;1m` gets the background red, not the foreground one),
while indices 16–255 and truecolor become literal `rgb()` values — those are content-supplied rather
than token-driven, and carry no contrast guarantee.

**Additional API surface:**

- `--lr-terminal-search-outline-color` — Inset ring color for a line containing a non-active search match; the outline stays reserved for focus. Default: `var(--lr-color-warning)`.
- `--lr-terminal-search-active-outline-color` — Inset ring color for the active search match's line. Default: `var(--lr-color-brand)`.

Only a highlight-owning (`line-interactive`) line previews hover and press tints.

While a search query is active, writes, scrollback trimming, `content` replacement, and `clear()`
recompute the exact match count and emit `lr-search-change` only when that public search snapshot
actually changes. Pending output announcements are canceled by clear/replacement, disabling
`announceOutput`, or disconnect, so stale text is never announced after it has been removed.
A multi-line highlight paints every retained covered line but exposes exactly one keyboard/click
owner at the anchor's start, or at the first surviving covered line after scrollback trims that
start. Its accessible name combines the caller label with visible line text (or a localized line
number for an empty line), avoiding duplicate tab stops for one logical highlight.

## `lr-trace-tree`

A collapsible span hierarchy for one agent/LLM trace (Langfuse/LangSmith run-tree style): kind icon,
name, status, an inline duration bar on the shared trace time scale, and optional tokens/cost
columns. Consumes the same `LyraSpan[]` as `<lr-span-waterfall>`.

The host `aria-label` names the inner trace tree. The default `frame="plain"` leaves the
outer border off. Set `frame="card"` to draw it. The default density is `size="m"`, and small
sizes use tighter spacing.

`--lr-trace-tree-row-hover-bg` and `--lr-trace-tree-row-pressed-bg`
set the row's pointer feedback.

With `treeSource` unset, span views omit whitespace-only IDs and preserve every nonblank business ID exactly, including
surrounding whitespace. The first valid admitted duplicate continues to win.

**Complete provider hierarchy:** `treeSource: TraceTreeSource | undefined`
(attribute: false) takes display precedence over `spans`, including when a defined provider is
invalid. Invalid input shows a localized source failure; setting `undefined` restores current
legacy spans. `maxNodes` limits only the legacy span projection, not complete provider counts. The provider controller, its view and `<lr-virtual-list>` load the first time a source is assigned; `updateComplete` waits for them, and array-mode hosts never load them.

```ts
import type { TraceTreeSource } from
  "@aceshooting/lyra-ui/components/agent-tools/trace-tree/trace-tree.class.js";
import type { LyraSpan } from
  "@aceshooting/lyra-ui/components/agent-tools/trace-tree/span.js";
import type { LyraHierarchySource, LyraHierarchyQuery, LyraTraceSourceSummary } from
  "@aceshooting/lyra-ui/data-sources.js";
```

`TraceTreeSource` is exactly
`LyraHierarchySource<LyraSpan, LyraHierarchyQuery, LyraTraceSourceSummary>`. Its immutable `revision`
is a nonempty string or finite number. `project(request)` receives revision, locale, abort signal,
previous opaque `state` (initially `null`), an action (`reset`, `toggle`, `reveal` or item `select`),
and `{ search: '', hiddenKinds }`. The provider applies kind filtering to the complete hierarchy;
the component has no source search or copy controls. Return
`{ state, total, rows, summary: { startMs, endMs }, focusIndex? }`: `total` counts every logical
node including collapsed nodes, and `rows.count` is the complete currently visible preorder.
Counts are safe nonnegative integers with `rows.count <= total`; `state` is a nonempty immutable
snapshot token of at most 65,536 UTF-16 units.

The required `LyraTraceSourceSummary` describes the entire trace's timing extent, independent of
loaded rows, collapsed branches and kind filters. Both endpoints are finite nonnegative
trace-relative milliseconds, `endMs >= startMs`, with finite difference. Equal endpoints remain
valid and reported unchanged. Missing/invalid summaries fail visibly; the component never derives
the global extent from the current window or legacy spans. Bars subtract the global start before
scaling; running spans retain a visible minimum width without rewriting the supplied extent.

`rows` is an immutable `LyraHierarchyView<LyraHierarchyRow<LyraSpan>>`, either indexed
`itemAt`/`keyAt`/`indexOfKey` or asynchronous `read` plus required `indexOfKey`. Each row has globally
unique nonblank `key === value.id`, `parentKey`, one-based `level`/`position`, exact sibling
`setSize`, `childCount`, `expanded`, `selected`, and optional `disabled`/`selectionState`. These
fields own topology, expansion and provider selection; span `parentId` and nested children never
rebuild a local hierarchy. Global uniqueness and immutable consistency remain provider obligations
beyond the bounded admitted window.

Only closed span display fields are copied: `id`, `name`, `detail`, `costText`, normalized
`kind`/`status`, `startMs`, optional `endMs` and valid `tokensIn`/`tokensOut`. Nonblank IDs preserve
surrounding whitespace. Source start must be finite/nonnegative; an explicit end must be finite
and at least start. Unknown kinds become `other`, absent statuses `pending`, explicit unknown
statuses `unknown`; invalid token metrics are omitted. Oversized display strings/rows fail without
clipping. Keys/state/display strings are each at most 65,536 UTF-16 units; aggregate normalized
row text including key/parent accounting is bounded to 65,536 units. Admitted cache/staging,
focused-row and projection-state payloads share 2,000,000 units. Opaque metadata is not traversed.

Four 100-row pages are retained (400 rows), plus at most one focused ready row. At most 301 rows
mount, including the focused row; range reads request at most 100 rows with two physically pending
reads. One projection call runs at a time with only the latest replacement queued. Ignored aborts
retain physical permits until settlement. No complete source array, ancestor index or count-sized
key map is built. Flat rows expose exact logical ARIA depth/sibling positions while visual
indentation remains bounded; source rows own one treeitem/focus target each.

`revealSourceKey(key: string): Promise<boolean>` directly resolves a global provider key, opens its
ancestors and focuses the returned row. Absent, disabled, invalid, failed, canceled, obsolete and
unset-source targets resolve `false`; there is no source-wide scan fallback. Source Home/End uses
the full visible preorder, parent/reveal navigation uses direct lookup and branch arrows are
RTL-aware. Disabled-row traversal examines at most 32 candidates. `activeSpanId` remains
caller-controlled: source activation emits `lr-span-select { spanId }` only after the accepted
item-selection action, without changing it. The active ID paints `aria-current` and reveals once
per binding/ID; unrelated paints do not repeatedly undo user navigation. Accepted expansion emits
exactly `lr-span-toggle { spanId, expanded }`. No additional source-selection event is introduced.
`expandAll()`/`collapseAll()` are no-ops in source mode.

Reassign even the same source, or call a keyless `requestUpdate()`, after revision/state changes.
Changing `hiddenKinds` refreshes the provider query; named selection/presentation paints reuse
accepted data. Locale/lifecycle refresh and source replacement revoke obsolete controls, requests,
announcements and reveal effects. Loading/error/empty/retry are localized; window movement does
not announce historical loaded span statuses as fresh changes. Source-only parts are `source-list`,
`source-row`, `source-label`, `source-toggle`, `source-status` and `source-error`; existing span
icon/name/detail/status/duration/token/cost/bar parts remain on their content. The following array
admission and local hierarchy rules apply with `treeSource` unset.

**Properties:** `spans: LyraSpan[] = []` (attribute: false) — the same `LyraSpan` shape documented
under `lr-span-waterfall` above (exported from `trace-tree/span.ts`); hierarchy comes from
`parentId`, and a span whose `parentId` is missing or doesn't resolve within the same array renders
as a root rather than being dropped. Duration bars scale to the whole trace, measured before the
configured span cap is applied, so a truncated tail never stretches the surviving bars across their
tracks. `maxNodes: number = 500` (attribute `max-nodes`) sets that cap, normalized to `1..5000`;
unset or non-finite values restore 500. `activeSpanId: string | null = null`
(attribute `active-span-id`), `label?: string`, `withTokens: boolean = false` (attribute
`with-tokens`, reflected) — surfaces `tokensIn`/`tokensOut`, `withCost: boolean = false` (attribute
`with-cost`, reflected) — surfaces `costText`, and `withoutBars: boolean = false` (attribute
`without-bars`, reflected) — suppresses the inline duration bar.
`label` is an optional accessible-name override for the `role="tree"` element: omission localizes
the default, and any supplied string — including `''` — is rendered verbatim.
Token counts render only when finite and non-negative; invalid metrics are omitted rather than
reaching `Intl.NumberFormat`. Counts of 100,000 or more render in locale compact notation
(`1.2M`); the duration, token and cost columns are fixed tracks shared by every row, so a longer
value (a long `costText`) is ellipsized with its full text on `title`. The row's accessible name
always carries the exact figures. A row's accessible name includes its optional `detail` text as well
as its name/status/metrics, and updates when the supplied span data changes. Every trace view uses
the same bounded runtime projection: provider records are normalized with deterministic first-wins
identity, then at most `maxNodes` mount. The controlled `activeSpanId` and its nearest resolvable
ancestors reserve positions inside that budget before ordinary input-order spans. Non-object records, empty/blank ids, non-finite
starts/ends, and later duplicate ids are omitted; negative starts clamp to zero, ends clamp to at
least their start, unknown kinds become `other`, and explicit unknown statuses become `unknown`;
an absent status defaults to `pending`. A localized
`[part="limit"]` note exposes source or projection truncation. The first 10,000 outer input entries
are admitted by identity; canonical display fields are copied without traversing opaque provider
metadata. The active span cannot reserve an entry excluded by source admission. Initial limit
notices are silent; a later transition into truncation is announced politely.

**Methods:** with `treeSource` unset, `expandAll()` and `collapseAll()` set every row's expanded
state at once; `revealSourceKey(key)` is the provider navigation method described above.

**Events:** `lr-span-select` (`detail: { spanId: string }`, a row was activated) and `lr-span-toggle`
(`detail: { spanId: string; expanded: boolean }`, a row was expanded or collapsed).

**Hidden kinds and focus with `treeSource` unset:** `hiddenKinds: readonly LyraSpan['kind'][] = []` (attribute: false) leaves those kinds out of the tree; a span whose parent is hidden becomes a root, and the duration bars and configured limit notice keep following the whole admitted trace (`lr-agent-trace` forwards its own `hiddenKinds` here). Opaque provider metadata does not consume a deep-field budget. The browsed row stays the tab stop across `spans`/collapse changes, and the active row scrolls into view only when `active-span-id` changes.

**CSS parts:** `base` (`role="tree"`), `header` (the column-header row, only when
`with-tokens`/`with-cost`), `row` (`role="treeitem"`), `toggle`, `icon`, `name`, `detail`, `status-text`,
`duration`, `tokens-in`, `tokens-out` (when `with-tokens`), `cost` (when `with-cost`), `bar-track`,
`bar`, `empty` (shown when `spans` is empty), `limit` (source or projection truncation notice), and
`live-region`.

With `treeSource` set, additional CSS parts are `source-list` (bounded provider virtual viewport), `source-row` (flat
logical tree item and focus owner), `source-label` (row content), `source-toggle` (expand/collapse
or retry button), `source-status` (loading, full-source count or empty text), and `source-error`
(localized projection or row failure).

**Themeable custom properties:** `--lr-trace-tree-row-active-bg` (default
`var(--lr-color-brand-quiet)`) — the background of the active (`activeSpanId`) row, and the base
its hover/press mixes from — and
`--lr-trace-tree-row-active-color` (default `var(--lr-color-text)`) — the color of that row's
secondary text (`detail`, `duration`, `tokens-in`, `tokens-out`, `cost`, and the `pending`
`status-text` label). Same state-scoped-property convention described under `lr-span-waterfall`
above: an inline `var()` fallback rather than a `:host` declaration, so either can be set on the
element or any ancestor, and they exist because `::part(row)[data-active]` is invalid CSS.
`--lr-trace-tree-stripe-speed` (default `var(--lr-duration-ambient)`) is a `running` span's
striped-bar animation duration, the same bare-duration hook as `--lr-span-waterfall-stripe-speed`;
the stripe crawls at a constant rate. In forced colors, the miniature bar keeps the stripe in system colors.
`--lr-trace-tree-max-indent` (default `var(--lr-size-12rem)`) caps visual nesting indentation;
semantic `aria-level` remains exact at deeper levels.

**Contrast note:** the active row is more than a tint. Its secondary text would sit at ~4.17:1
against the default tint if it stayed at `--lr-color-text-quiet`, so it rises to full-strength
`--lr-color-text` while the row is active, and the semantic `status-text` labels are rendered as
`color-mix(in srgb, var(--lr-color-<tone>) 75%, var(--lr-color-text))` — keeping the status hue
(an error row stays red) while clearing the 4.5:1 floor with a full point of margin or more for
every currently shipped default tone. The exact ratio moves with every palette ramp revision
(`src/internal/tokens/palette.styles.ts`), so no specific number is pinned here — recompute against
the live tokens before quoting one. Both adjustments are theme-symmetric, because `--lr-color-text`
flips with the color scheme. `[part='bar']` is deliberately untouched: it is a non-text graphic on
a 3:1 floor, and its
saturation is the row's primary status signal.

The two properties are a **pair**. The defaults assume the active background stays on the same
side of the lightness midpoint as the ambient surface, so a consumer who sets
`--lr-trace-tree-row-active-bg` to a dark tint in light mode (or a light one in dark mode) must
set `--lr-trace-tree-row-active-color` to match, and should re-check the status-label tones
against the new tint as well.

**Additional API surface:**

- `--lr-trace-tree-toggle-hover-bg` — Toggle hover background. Default: `var(--lr-color-brand-quiet)`.
- `--lr-trace-tree-success-color` — Success status text and bar. Default: `var(--lr-color-success)`.
- `--lr-trace-tree-error-color` — Error status text and bar. Default: `var(--lr-color-danger)`.
- `--lr-trace-tree-denied-color` — Denied status text and bar. Default: `var(--lr-color-warning)`.
- `--lr-trace-tree-running-color` — Running status text and stripe. Default: `var(--lr-color-brand)`.
- `--lr-trace-tree-pending-color` — Pending and incomplete status text and bar. Default: `var(--lr-color-text-quiet)`.
- `--lr-trace-tree-bar-track-bg` — Duration bar track. Default: `var(--lr-color-surface-raised)`.
- `--lr-trace-tree-running-stripe-bg` — Running stripe contrast. Default: `var(--lr-color-brand-quiet)`.

## `lr-activity-feed`

An append-only streaming log of granular agent actions ("Searching the web…", "Read the
application entry point"), collapsing to a localized "Completed N steps" summary once the run is over. Entries
never change state once added — a step whose status mutates in place belongs to `<lr-task-list>`
instead. Implements the shared follow (stick-to-bottom) contract. Focus is repaired rather than
silently dropped when the control holding it disappears: collapsing (`expanded` becoming `false`)
moves focus already inside the body to `[part="header"]` before the body is hidden, and removing
the specific `entries` row that held focus does the same once that render (and, while virtualized,
the internal `<lr-virtual-list>`'s own follow-up render) has settled. Focus that is elsewhere is
left alone — appending a live entry never steals focus from an unrelated, still-present control.
Above `virtualizeAt`
entries, the body renders through an internal `<lr-virtual-list>` instead of a plain keyed list.
The plain list's `[part="body"]` is a tab stop only while it overflows its cap, so a keyboard user
can scroll a long log while a short one adds no stop; the virtual list is its own keyboard target.

**Methods:** `focus(options?)` and `blur()` target the header button. A connected focus request
before the first render waits for the button. Host `click()` activates the rendered button and
honors cancellation of `lr-toggle-request`.

`--lr-activity-feed-header-hover-bg` and `--lr-activity-feed-header-active-bg`
set the header's pointer feedback.

`entries` retains the newest 10,000 identities. The visible `limit` part discloses omitted entries
through `activityFeedInputLimit`, with `count` and `total` placeholders. The existing follow and
tail controls reach the newest retained entry. After changing external state read by a stable
`renderText` or `formatTimestamp` callback, call `requestUpdate()` to refresh rendered rows. A
`formatTimestamp` that throws, or returns `null`/`undefined`, falls back to the default time.

**Properties:** `entries: ActivityEntry[] = []` (attribute: false) — `ActivityEntry { id: string;
text: string; icon?: string; timestamp?: Date | string; variant?: LyraVariant; data?: unknown }`
(exported here). `icon` is a literal glyph hint (e.g. an emoji), the same convention
`lr-tool-call-chip.icon` uses; a small variant dot renders in its place when omitted. Empty/blank
ids and later duplicate ids are omitted before the summary, keyed render, or virtualization path is
chosen. `LyraVariant = 'neutral' | 'brand' | 'success'
| 'warning' | 'danger'` is the library-wide semantic vocabulary, so an entry is toned with the same
five values as every other `variant` in the library. An invalid `timestamp` string is treated as
unset. `data` is an opaque caller payload (e.g. the source record an entry summarizes) — never read
or rendered by this component. It is retained by reference, never deep-cloned, through the owned
`entries` snapshot, and handed back to `renderText` on every render, so a consumer needing richer
per-entry context does not have to re-derive it by re-scanning its own source array by id. `mode: 'live' | 'post-hoc' =
'live'` (reflected), `follow: boolean = true` (reflected), `expanded: boolean = false` (reflected),
`label?: string` — omission localizes `activityFeedLabel` (`'Activity'` in the built-in English
catalog), while any supplied string is a verbatim override, including `'Activity'` under a
non-English `.strings` catalog and `''`. A present host `aria-label` names the owned list in both
plain and virtualized rendering paths while `label` remains the visible header text. Host
`aria-labelledby` and `aria-describedby` likewise reach that semantic list in both rendering paths —
`withTimestamps: boolean = false` (attribute `with-timestamps`) — adds a trailing `<time>` per
entry,
`formatTimestamp?: (date: Date) => string` (attribute: false), `renderText?: (entry: ActivityEntry)
=> TemplateResult` (attribute: false) — overrides the default plain-text `entry-text` rendering with
arbitrary rich content (e.g. rendered markdown, or markdown plus a trailing tool-call chip list),
identically whether or not the feed is currently virtualized; replaces the plain text **inside**
the persistent `[part="entry-text"]` wrapper rather than removing that part, and `virtualizeAt: number = 199` (attribute
`virtualize-at`). `size: LyraSize = 'm'` (reflected) — density on the shared size scale: `s` (and
the smaller `xs`/`2xs`) tightens the header and entry-row padding and gap for dense transcript
contexts, the same density-only convention `<lr-confirm-bar>`'s and `<lr-thinking-panel>`'s own
`size` establish: the outer border and surface stay, so pair it with `frame="plain"` to remove card
chrome. Retune it through
`--lr-activity-feed-compact-header-padding`, `--lr-activity-feed-compact-header-gap`,
`--lr-activity-feed-compact-entry-padding`, and `--lr-activity-feed-compact-entry-gap`.
`frame: LyraFrame = 'card'` (reflected) — `'card' |
'plain'`, imported from the library's shared container-frame vocabulary and behaving exactly as
it does on `lr-confirm-bar`/`lr-thinking-panel`/`lr-agent-run`/etc.: `'plain'` removes the outer
border, background, and corner radius so a feed nested inside existing message chrome doesn't
double it. The header/body divider and entry-row padding are unaffected by `frame` — only the
outer card goes.

**Events:** cancelable `lr-toggle-request` (`detail: { expanded }`, the requested state), `lr-toggle` (`detail: { expanded }`, the header was activated) and
`lr-follow-change` (`detail: { following }`, `follow` released or re-engaged).

**Toggle request, follow and threshold:** `lr-toggle-request` (`detail: { expanded }`) is a cancelable proposal dispatched before the header toggles. `follow` reflects like every `true`-defaulting boolean: absent while following, `follow="false"` once released. The body virtualizes when entries exceed (not equal) `virtualize-at`.

**CSS parts:** `base`, `header` (a `<button>`), `status-dot` (pulses while `mode="live"`), `label`,
`summary`, `toggle`, `limit` (input-loss notice), `body` (the scrollable region, or the internal virtual-list), `entry` (carries
`data-variant`), `entry-icon`, `variant-dot` (the dot rendered inside `entry-icon` when the entry
sets no literal `icon`), `variant-dot-neutral`/`variant-dot-brand`/`variant-dot-success`/
`variant-dot-warning`/`variant-dot-danger` (each also carries `variant-dot`), `entry-text`, and
`entry-timestamp` (only while `with-timestamps` and a valid `timestamp` is set). Every entry-level
part is reachable in both rendering paths, virtualized or not.

**Themeable custom properties:** `--lr-activity-feed-max-height` (default `16rem`) — cap on how
tall the expanded body grows before it scrolls internally; and
`--lr-activity-feed-live-status-color` (default `var(--lr-color-brand)`) — background color of
`status-dot` while `mode="live"`, independently retunable without changing other brand surfaces.
The dense `size` tier is retunable through four properties: `--lr-activity-feed-compact-header-padding`
(default `var(--lr-space-2xs) var(--lr-space-s)`) and `--lr-activity-feed-compact-header-gap`
(default `var(--lr-space-2xs)`) both scoped to `[part="header"]` while `size` is `s` or smaller, and
`--lr-activity-feed-compact-entry-padding` (default `var(--lr-space-2xs) var(--lr-space-s)`) and
`--lr-activity-feed-compact-entry-gap` (default `var(--lr-space-2xs)`) both scoped to
`[part="entry"]` at that size. All four are inline `var()` fallbacks at their point
of use, so any can be set on the element or on an ancestor, same as `lr-confirm-bar`'s and
`lr-thinking-panel`'s own dense-tier tokens. `renderText`'s returned content is otherwise unreachable
by selector from outside the shadow root it renders into (the plain or the internal
`<lr-virtual-list>`'s), so a returned anchor specifically is given
`--lr-activity-feed-entry-text-link-color` (default `var(--lr-color-brand)`), mirroring
`lr-table`'s identical `cell(row)`-anchor hook; set it to `revert` for the UA default link color.
The card chrome itself is retunable the same way:
`--lr-activity-feed-bg` (default `var(--lr-color-surface)`) fills `[part="base"]`,
`--lr-activity-feed-border-color` (default `var(--lr-color-border-subtle)`) colors both its border and the
header/body divider that `frame="plain"` keeps, and `--lr-activity-feed-radius` (default
`var(--lr-radius)`) sets its corner radius — so retuning a nested feed no longer needs a
`::part(base)` override. `frame="plain"` still removes the border, radius and fill outright; the
hooks tune the card presentation rather than reinstating chrome you asked to drop.

**Known gotchas:**

- The variant dot's color is selected by its _part name_, not by `[data-variant]`: `::part()` cannot
  be followed by an attribute selector, so
  `lr-activity-feed::part(variant-dot)[data-variant='success']` never matches. Target
  `lr-activity-feed::part(variant-dot-success)` instead. `data-variant` remains on both the entry
  and the dot for DOM queries.
- `size`/`frame` render byte-identically to the pre-existing default when unset — neither
  property changes anything about the plain-card presentation.
- A `renderText`-returned anchor is the only descendant markup given a default styling hook
  (`--lr-activity-feed-entry-text-link-color`); other rich descendants (`<code>`, `<em>`, custom
  chips) stay reachable only through inheritance or an inline style on the callback's own return
  value, since `::part(entry-text)` cannot select past the wrapper.
- Focus repair after an `entries` change is asynchronous while virtualized (it waits on the
  internal `<lr-virtual-list>`'s own follow-up render before deciding whether the previously
  focused row actually disappeared), but synchronous when collapsing (`expanded` going `false`)
  — the header renders regardless of `expanded`, so there's nothing to wait for there.

## `lr-commit-card`

A compact commit summary (subject, author/time, diffstat, per-file changes) that links file rows out
to a diff view.
An expanded commit renders its first 500 files and shows `[part="limit"]` when more exist;
the diffstat and fold count still reflect the full file list.

The file rows share one Tab stop. ArrowUp, ArrowDown, Home and End move between files.

Removing the `message` attribute clears the displayed subject and body; the property retains the
normal `null` readback of a removed string attribute.

**Properties:** `hash: string = ''`, `message: string | null = ''`, `author: string = ''`, `timestamp?:
number` (attribute: false, epoch milliseconds), `files: CommitFileChange[] = []` (attribute: false) —
`CommitFileChange { path: string; additions: number; deletions: number; status?: GitStatus }`
(exported here), where `GitStatus = 'added' | 'modified' | 'deleted' | 'renamed' | 'untracked' |
'conflicted' | 'ignored'` (shared with `lr-file-tree`); the diffstat is summed from `additions`/
`deletions` across `files`. Counts are normalized to finite non-negative integers before per-file
display, total arithmetic, localization, and accessible summaries. `path` is the file identity;
empty/blank paths and later duplicates are omitted before both diffstat arithmetic and row events. `filesExpanded:
boolean = false` (attribute `files-expanded`, reflected), and `withoutCopyButton: boolean = false` (attribute
`without-copy-button`, reflected) — hides the hash copy button.
`size: LyraSize = 'm'` (reflected) — density on the shared size scale: `s` (and the smaller
`xs`/`2xs`) tightens `[part="base"]` padding for a commit rendered as a row in a list or PR
timeline, same convention as `<lr-agent-run>`'s own `size`; the border stays, so pair it with
`frame="plain"` to drop the chrome entirely. `frame: LyraFrame = 'card'` (reflected)
— container treatment, in the library-wide `frame` vocabulary (`'card' | 'plain'`), the same
property `<lr-agent-run>`/`<lr-card>` carry: `'card'` keeps the bordered, padded box, `'plain'`
removes the border, padding, and corner radius so a commit nested in a host list that already draws
its own row chrome doesn't double it; `plain` wins over the dense `size` tier when both are set. The
exported alias `CommitCardAppearance` is retained as a name for the same union.

**Slots:** `actions` — trailing header controls (e.g. an "open PR" button).

**Events:** `lr-file-select` (`detail: { filePath: string }`), cancelable `lr-toggle-request` (`detail: { expanded: boolean }`), `lr-toggle` (`detail: { expanded: boolean; collapsed: boolean }`), and `lr-copy` (`detail: { ok: true; text: string }`, fired only after the full-hash clipboard write
resolves successfully). A failed or unavailable write emits the compatibility `lr-error` event
(no detail) and `lr-copy-error` (`detail: { ok: false; text: string; reason:
'unsupported'|'denied'|'failed'; error: unknown }`) instead; failure never emits `lr-copy`.

**Toggle request and colours:** `lr-toggle-request` (`detail: { expanded }`) is a cancelable proposal dispatched before the file list folds; preventing it keeps the list as is. File rows, the copy button and the per-file counts follow `--lr-color-text`, `--lr-color-success` and `--lr-color-danger`.

**CSS parts:** `base`, `subject`, `body`, `hash`, `meta`, `author`, `time`, `diffstat`, `additions`,
`deletions`, `files-toggle` (its visible name is the constant `commitCardChangedFiles` count,
`{count} changed files`, while `aria-expanded` reports the state), `file` (carries `data-status`), `file-path`, `file-status`,
`file-additions`, `file-deletions`, `copy-button` (not rendered while `without-copy-button`),
`limit` (shown when the expanded file list exceeds the render cap), and `actions`.

`file-status` is the one-letter git-status badge (`A`/`M`/`D`/`R`/`U`/`C`/`!`) rendered inside
`[part="file-path"]`, present only for a file that has a `status`. The letter alone is meaningless to
a screen reader, so visually hidden text supplies the localized expansion — "Modified", "Added",
… — in the file button's name, while the visual letter is hidden from assistive technology.
It reuses `<lr-file-tree>`'s shared `gitStatusAdded`/`gitStatusModified`/
`gitStatusDeleted`/`gitStatusRenamed`/`gitStatusUntracked`/`gitStatusConflicted`/`gitStatusIgnored`
message keys, so one `registerLyraLocale()` registration (or one `.strings` override) translates the
badge in both components at once.

**Themeable custom properties:** `--lr-commit-card-compact-padding` (default `var(--lr-space-s)`) —
`[part="base"]` padding while `size` is `s` or smaller. `--lr-commit-card-border-color` (default
`var(--lr-color-border-subtle)`) and `--lr-commit-card-radius` (default `var(--lr-radius-container)`) retune the
card's border and corner radius, and `--lr-commit-card-bg` (default `transparent`) gives it
a fill of its own — this card has never painted one, so it still takes the surface it sits on unless
you opt in. `frame="plain"` still removes the border and radius.

## `lr-test-results`

A pass/fail suite summary with per-status counts, status filter toggles, and per-test rows whose
failures auto-expand by default and can host rich slotted detail (e.g. a diff or code block)
alongside the plain failure message.

The default entry registers the source pager the first time the results page a `dataSource`.

Visible test-name buttons share one Tab stop across suites. ArrowUp, ArrowDown, Home and End move
between them. Detail toggles and other controls have their own Tab stops.

Direction: a failure message (`::part(failure-message)`) uses `unicode-bidi: plaintext`, so each line takes the direction of its own first strong character — assertion text reads left-to-right and a translated message right-to-left. WebKit resolves this once per block from its first strong character rather than per line.

**Full-source paging:** `dataSource: TestResultsSource | undefined` (attribute:
false) takes display precedence over `suites`; invalid defined providers fail visibly.
Setting `undefined` restores the current legacy suites. `sourcePage: number = 0` (`source-page`)
is zero-based; `sourcePageSize: number = 100` (`source-page-size`) normalizes to 1–500.
Readonly `sourceTotal: number | null` is the exact filtered record count after success, and `null`
while unavailable or without a source. Filter/page-size changes reset page zero; an out-of-range
page receives at most one corrective last-page request.

```ts
import type {
  TestResultsSource, TestResultsSourceQuery, TestResultsSourceRow, TestResultsSourceSummary,
} from "@aceshooting/lyra-ui/components/agent-tools/test-results/test-results.class.js";
import type { LyraPageSource, LyraPageResult, LyraSourceRecord } from
  "@aceshooting/lyra-ui/data-sources.js";
```

`TestResultsSource` is `LyraPageSource<TestResultsSourceRow, TestResultsSourceQuery,
TestResultsSourceSummary>`. The provider has immutable `revision` (nonempty string or finite
number), `query({ revision, locale, signal, page, pageSize, query })`, `lookup(keys, context)` and
`locate(key, query, context)`. Ordinary paging uses only `query`; it does not lookup or locate
records. Query contains `{ statuses: readonly TestStatus[] }`, empty for all statuses, and returns
`{ rows, total, summary }`. Each row is `{ key, order, value: { suiteId, suiteName, test } }`, with
`key === JSON.stringify([suiteId, test.id])`, nonblank original suite/test IDs and safe canonical
`order`. Page keys/orders are unique; the response must contain exactly the requested in-bounds
records. The provider applies filtering to the complete logical result set before paging.

Required `TestResultsSourceSummary` is `{ total, passed, failed, skipped, running }` for the complete
unfiltered run, regardless of the current page/filter. All counts are safe nonnegative integers
and status counts sum to summary total. Page `total` equals the selected status counts' sum, or
summary total for an empty filter. Admitted rows must match the filter and cannot exceed the full
summary's per-status counts. Pending/error states show unknown counts, never a partial page count
as a complete summary. Complete-source truth remains provider-owned beyond these consistency checks.

At most 500 source records are admitted and mounted per page, with suite headings following
provider order even when suites interleave. Closed own-data row fields exclude arbitrary provider
output/attachments. `suiteId`, `suiteName`, test ID/name/message share a 65,536 UTF-16-unit bound;
oversized or accessor-backed records reject atomically. Record keys are at most 65,536 units and
share the page helper's 2,000,000-unit key budget. Source mode retains bounded page/in-progress
results and current-page expansion rather than flattening the complete run. It does not run the
legacy projection when filters change. Each page/lookup/locate lane allows one physical provider
call plus only the latest queued intent; ignored aborts occupy their permit until settlement.

Source name activation and toggle events preserve exact original `{ suiteId, testId }` values;
the canonical JSON key is navigation identity rather than a replacement event ID. Existing
suite-scoped detail slots and cancelable toggle-request contracts apply. Source expansion resets
with the current page binding and remains separate from legacy manual expansion. Explicit
`runState` completion waits for a current authoritative full summary; resuming the run, changing
run/source or lifecycle revocation cancels obsolete deferred completion announcements.

Reassign even the same source, or call a keyless `requestUpdate()`, after revision/state changes.
Named presentation updates reuse accepted data; source/lifecycle/locale changes revoke obsolete
requests, controls and announcements. Source-only parts are `source-status`, `source-retry` and
`source-pagination`; existing summary/filter/test/detail parts remain applicable. A failed page
has a localized retry and light-DOM announcement. The following `suites` behavior describes the
legacy route.

**Exported test-results source declarations:**

These types use the existing `TestStatus` and `TestCaseResult` declarations.

`TestResultsSourceQuery { readonly statuses: readonly TestStatus[]; }`

`TestResultsSourceRow { readonly suiteId: string; readonly suiteName: string; readonly test: TestCaseResult; }`

`TestResultsSourceSummary { readonly total: number; readonly passed: number; readonly failed: number; readonly skipped: number; readonly running: number; }`

**Properties:** `suites: readonly TestSuiteResult[] = []` (attribute: false) — `TestSuiteResult { id: string;
name: string; tests: readonly TestCaseResult[] }` and `TestCaseResult { id: string; name: string; status:
TestStatus; durationMs?: number; message?: string }`, with `TestStatus = 'passed' | 'failed' |
'skipped' | 'running'` (all three exported here). `statusFilter: readonly TestStatus[] =
[]` (attribute: false) — empty shows every status. `runId: string | null = null` (attribute
`run-id`) identifies the source run, and `runState: TestRunState = 'idle'` (attribute `run-state`,
reflected) exposes its lifecycle. `withoutAutoExpandFailures: boolean = false`
(attribute `without-auto-expand-failures`) keeps failed rows collapsed until the user expands them.
A duration renders only when it is finite and non-negative;
invalid/negative values are omitted rather than reaching `Intl.NumberFormat`. Empty/blank suite and
test ids are omitted; retained suite ids, then test ids within each suite, use deterministic
first-wins identity. The vocabulary is deliberately a test runner's four outcomes: `error`,
`timedOut` and `broken` count as `failed`, and every other runtime status — including the
`pending`, `incomplete` and `cancelled` states of `lr-task-list`, `lr-research-progress` and the
agent-run family — normalizes once to the localized neutral `skipped` state, so every accepted row
contributes to one coherent summary count and renders a label/glyph.

Legacy normalization retains the complete canonical input once with O(n) rows/indexes, yielding
after at most 500 combined suite/test positions. It normalizes status once per corpus; filtering
may still traverse O(n) records. New input/source entry cancels older staged work, and
`updateComplete` waits for the current normalization and render. Oversized aggregate row text or
identity fails visibly with unknown counts in `input-error`; caller arrays and slotted DOM remain
host-owned. Summary counts cover the complete normalized input. At most 1,000 rows mount for the active filter;
manually expanded identities reserve positions first, failed rows next, then ordinary input-order
rows. A localized `[part="limit"]` note exposes truncation without losing the complete counts.

**Slots:** `detail-{encodedSuiteId}:{encodedTestId}` — collision-free suite-scoped rich detail for
a test. Derive the complete name with the exported
`testResultDetailSlotName(suiteId, testId)` helper. Well-formed ids use `encodeURIComponent`
segments; isolated UTF-16 surrogates, which that built-in rejects, use deterministic uppercase
`%uXXXX` code-unit escapes. It renders after the plain `message` once expanded (for example, suite
`unit` and test `same` use `slot="detail-unit:same"`). This is the only detail slot the component
reads, and exactly one is mounted per row. Derive the slot name with
`testResultDetailSlotName(suiteId, testId)`; other `detail-*` spellings are never slotted. Slot listeners remain mounted while detail is absent,
so appending matching slotted content after the component's first render immediately enables the
row's disclosure.

**Events:** cancelable `lr-toggle-request` (`detail: { suiteId, testId, expanded }`, the requested state), `lr-test-select` (`detail: { suiteId: string; testId: string }`, a test row's name was
activated), cancelable `lr-filter-request` (`detail: { statuses: TestStatus[] }`, the requested filter set; `preventDefault()` keeps the current filter), `lr-filter-change` (`detail: { statuses: TestStatus[] }` — the complete next filter set; the
component updates its own `statusFilter` first, then emits). A filter change announces how many tests remain shown
(with `dataSource`, once the filtered page settles: its `total` out of the whole-run `summary.total`),
and `lr-toggle` (`detail: { suiteId: string; testId: string; expanded: boolean }`, a row's failure
detail was expanded/collapsed). The suite-scoped identity shape is invariant even when `testId` is
globally unique. Manual expansion state is keyed by that same suite+test pair.
Each expand/collapse action's localized accessible name includes both suite and test names, so
repeated row controls remain distinguishable. The name is the constant `testResultsToggleTest`
(`Details: {name}`) in both states while `aria-expanded` carries the state, and the visible label
reads `details`; override the visible word and its contextual name together so the visible words
stay inside the accessible name. Provider rows of one suite share a single named list.

Passed, failed, and skipped rows use language-neutral decorative marks (`✓`, `×`, and `–`); the
adjacent localized status word carries the meaning. Running rows use the decorative spinner.

**Statuses, durations and toggles:** a result whose `status` is `error`, `timedOut` or `broken` counts as `failed` (other unknown values stay `skipped`), and durations use the shared short format (`850ms`, `65.4s`). `lr-toggle-request` (`detail: { suiteId, testId, expanded }`) is a cancelable proposal dispatched before a failure detail toggles; preventing it keeps the row unchanged.

**CSS parts:** `base`, `summary` (the status-count strip), `count` (carries `data-status`), `filter`,
`filter-toggle` (carries `data-status`/`aria-pressed`), `suite`, `suite-header`, `test` (carries
`data-status`), `test-status`, `test-name`, `test-duration`, `test-expand-toggle`, `failure`
(hidden while collapsed), `failure-message`, `limit`, `input-error` (rejected legacy snapshot), and `empty`.

With `dataSource` set, additional CSS parts are `source-status` (provider loading or failure text), `source-retry` (retry
the current failed provider request), and `source-pagination` (provider page controls).

**Themeable custom properties:** `--lr-test-results-filter-active-bg` (default
`var(--lr-color-brand-quiet)`), `--lr-test-results-filter-active-border-color` (default
`var(--lr-color-brand)`) and `--lr-test-results-filter-active-color` (default
`var(--lr-color-brand)`) — the background, border color and text color of a pressed (active) status
filter toggle. The background is also the base its hover/press mixes from. All three follow the state-scoped-property convention described under
`lr-span-waterfall`: inline `var()` fallbacks rather than `:host` declarations, so each can be set on
the element or on any ancestor. They exist because
`::part(filter-toggle)[aria-pressed='true']` is invalid CSS — Shadow Parts forbids an attribute
selector after `::part()` — so restyling the pressed state otherwise meant overriding the
library-wide brand tokens. Per-result status foregrounds are independently exposed through
`--lr-test-results-passed-color` (default `var(--lr-color-success)`),
`--lr-test-results-failed-color` (default `var(--lr-color-danger)`),
`--lr-test-results-skipped-color` (default `var(--lr-color-text-quiet)`), and
`--lr-test-results-running-color` (default `var(--lr-color-brand)`).
`--lr-test-results-spinner-size` (default `var(--lr-size-1em)`) controls the composed spinner's
diameter in a running test row without requiring an override of `lr-spinner`'s token.

## `lr-confirm-bar`

Set `--lr-decision-positive-color` and `--lr-decision-negative-color` to theme the two settled states across decision panels.

Argument disclosure and JSON viewer elements register on the first client render with `args`. For server-rendered argument viewers, import the `details` and `json-viewer` registration entries before rendering.

An inline, non-modal approve/deny block for one proposed action — the in-flow sibling of
`lr-tool-approval-dialog` for confirmations that should sit in the transcript instead of hijacking
focus. Both controls emit `lr-approve-request` and `lr-deny-request` with `detail.waitUntil()`. They share the
`toolApprovalHeading`/`toolApprovalArgsLabel`/`deny`/`approve` localization keys, so the two always
translate in lockstep. Non-modal by contract: no focus trap, no scroll lock, no Escape/backdrop
semantics, and it never steals focus when it appears in the transcript. "Never steals focus" and
"no Escape semantics" describe the bar's behavior when `autofocus` and `escape-denies` are both
left unset (the default). A host that swaps a focused control out for this bar can opt into either
or both instead of hand-rolling them, as `<lr-memory-panel>` still does internally
(`focusPendingConfirmation`/`onConfirmKeyDown`). DOM and tab order put Deny before Approve. On
activation, focus moves synchronously to the first available of `returnFocusTo` and
`[part="status"]` (an always-rendered, `tabindex="-1"` element) before the Deny/Approve buttons
unmount, so focus never has a gap where it would fall back to `<body>`. Unset, `returnFocusTo`
leaves that handoff landing on `[part="status"]` exactly as it always has.

**Properties:** `toolName: string = ''` (attribute `tool-name`) — drives the default heading through
the existing `toolApprovalHeading`/`toolApprovalGenericTool` dialog keys. `heading: string = ''` —
free-form heading override for non-tool proposals; wins over `toolName`. `headingLevel:
LyraHeadingLevel = 'none'` (attribute `heading-level`) — the heading labels the `role="group"` and
is not a document heading by default; `1`–`6` also expose it to heading navigation at that level.
`args: unknown = undefined`
(attribute: false) — shown read-only inside a collapsed `lr-details` + `lr-json-viewer` when
defined. `decision: 'approved' | 'denied' | null = null` (reflected) — decided state, set by the
component on activation and host-writable (an externally-resolved decision renders identically and
emits no `lr-approve-request`/`lr-deny-request` of its own; `lr-decision-settled` still fires, because the status
really did render). `denyAppearance: ButtonAppearance = 'outlined'` (attribute `deny-appearance`)
and `approveAppearance: ButtonAppearance = 'accent'` (attribute `approve-appearance`) set each
button's fill treatment. `variant: ConfirmBarVariant = 'neutral'` (reflected) — `'neutral' | 'danger'`, a
genuine two-member subset of the library-wide `LyraVariant` vocabulary (spelled as an `Extract` of
it, so the two can never drift): a confirmation is either routine or destructive, and
`brand`/`success`/`warning` have no meaning for a proposal awaiting a yes/no. `size: LyraSize = 'm'`
(reflected) — density on the shared size scale: `s` (and the smaller `xs`/`2xs`) collapses the bar
from a stacked `display: block` card into a single tightly-padded inline row, for a confirmation
that has to live inside an existing container: a table cell, a card's action row, a toolbar. The
host becomes `inline-flex`, and the narrow-allocation `@container` treatment is switched off — a
dense bar is _expected_ to be narrow, so stretching the buttons to fill would be exactly wrong. It
is a density knob only: the border, corner radius and background stay. Retune it through
`--lr-confirm-bar-compact-padding`/`-gap`. Everything else is unchanged: the
event shapes, the focus-to-`[part="status"]`-before-unmount contract, and `role="group"` with its
heading label. `frame: LyraFrame = 'card'` (reflected) — `'card' | 'plain'`, imported from the
library's shared container-frame vocabulary and behaving exactly as it does on `lr-agent-run`,
`lr-commit-card`, `lr-result-card`, `lr-task-list`, `lr-terminal` and `lr-thinking-panel`:
`'plain'` removes the border, background, padding and corner radius so a bar nested inside a
container that already draws a border doesn't double it, and wins over the dense `size` tier when
both are set. `ConfirmBarDecision = ApprovalDecision | null` names the final-state type.
`pendingAction: ApprovalAction | null = null` (attribute `pending-action`, reflected) — which action
is awaiting host resolution while an `lr-approve-request`/`lr-deny-request` listener has called `preventDefault()` on
the now-cancelable event; the pending button shows `loading`, the other is `disabled`. Set
`.decision` to finalize, or clear `.pendingAction` back to `null` to bounce back to the undecided
state. Unknown `decision`/`pendingAction` values read as `null`.
`waitUntil(promise)` in the event detail is the declarative form of that same state machine and
needs no `preventDefault()`: the bar sets `pendingAction` itself, and the promise's settlement
finalizes `decision` or clears `pendingAction` and returns focus to the control that can retry.
`disabled: boolean = false` (reflected) — disables both Deny and Approve and makes activating either
a no-op, without discarding any in-flight `decision`/`pendingAction` state. Distinct from
`pendingAction`, which marks the chosen action as awaiting the host (putting a loading spinner on
that button while both buttons are disabled); `disabled` blocks both regardless of `pendingAction`. `autofocus: boolean = false` (reflected) — opt-in
focus-on-mount: moves focus into the bar after its own first render, once this element and (when
present) the Deny `<lr-button>` have both completed it. Named after the native global attribute it
stands in for, since the platform's own `autofocus` algorithm only fires for an element already in
the document when it finishes parsing, never for one a host swaps in afterward — this bar's primary
use. Focuses the Deny control when it's present and actually focusable (not `disabled`, not
hidden), else the always-present `[part="status"]`. `escapeDenies: boolean = false` (attribute
`escape-denies`, reflected) — maps Escape on `[part="base"]` to the same outcome as clicking Deny.
An Escape handled by a popup inside the bar (or typed during IME composition) never denies.
A no-op while `disabled`, already decided, or `pendingAction` is set, exactly like clicking Deny itself, and
never stops propagation when it was a no-op, so an unrelated enclosing dialog's own Escape handling
still sees the event. Scoped to this element's own `[part="base"]` rather than `document`: this bar
is inline and non-modal, not a member of the shared `activateOverlay()` Escape/stacking contract
real overlays use.
`returnFocusTo: ConfirmBarReturnFocusTarget = null` (attribute: false) — where focus goes once a
decision lands, instead of parking on `[part="status"]`.
`ConfirmBarReturnFocusTarget = HTMLElement | null | (() => HTMLElement | null)`; the thunk form is
called at handoff time, because a host that swaps a focused control out for this bar often
re-creates that control on the way back — and, because every supported host framework re-renders
asynchronously relative to that synchronous handoff, the control frequently does not exist yet at
that first call. When the first call does not yet name a live, focusable element, the same handoff
calls the thunk again once the host has had a real chance to react (its own re-render committed),
and moves focus there if it has since appeared and nothing else has claimed focus in the meantime —
this is what makes the swap-a-trigger-for-this-bar case actually work, rather than only working when
the host happens to re-create its control before the decision lands. A plain element value is
resolved once, synchronously, and never retried: it names something that either already exists or
never will. It applies to every path that reaches a decision, a pending decision finalized
externally included. A named target that is missing, detached, `inert`, or otherwise refuses focus
falls back to `[part="status"]` rather than to `<body>` — an `inert` element refuses `focus()`
silently. Left unset, the handoff is byte-identical to the shipped one. The pending state is
deliberately *not* affected: while a decision is awaiting resolution, focus still parks on
`[part="status"]`, because that is not the return journey yet.

**Slots:** default — supplementary body content between the heading and the actions (e.g. a
`lr-diff-view`). `footer` — extra content at the start of the action row.

**Events:** `lr-approve-request` (`detail: { args, waitUntil }` — `args` is the `args` prop as-is, matching
`lr-tool-approval-dialog`'s own `args` detail; cancelable), `lr-deny-request` (`detail: { waitUntil }`, the
same resolver and no denial data of its own; cancelable), `lr-decision-settled`
(`detail: { decision }`; non-cancelable).

`waitUntil(promise: Promise<unknown>) => void` is ExtendableEvent-style. Calling it from the
listener holds the bar in its `pendingAction` presentation — `loading` on the activated control,
`disabled` on the other — until the promise settles: a resolution finalizes `decision`, a rejection
restores the undecided state and returns focus to the control that can retry. Several `waitUntil()`
calls, from one listener or from several, are awaited together. Calling it after its own dispatch
has finished does nothing (and warns in dev mode); the promise it receives may settle whenever it
likes. It needs no `preventDefault()`, and the imperative path it replaces — `preventDefault()`,
then writing `pendingAction` and later `decision` by hand — still works unchanged. A listener that
resolves the decision itself synchronously, by writing `decision` or `pendingAction` during the dispatch,
wins outright over both: the bar applies no bookkeeping of its own, `waitUntil()`'s included.

`<lr-tool-approval-dialog>` emits the same `lr-approve-request`/`lr-deny-request` names with the same
`waitUntil`, so a listener bound to the shared name rather than to one component should still narrow on
`event.target` — see that component's Events section.

`lr-decision-settled` fires after the decided `[part="status"]` has rendered and its live-region
announcement has been made, on every path that reaches a decision — the bar's own, a `waitUntil()`
settlement, and a host writing `.decision` directly. It is the signal to swap the bar out on:
awaiting a single `updateComplete` after your own promise resolves is not enough, because the
promise chain and Lit's update queue interleave. A `decision` present in the initial markup
announces and settles nothing — it never transitioned.

`lr-deny-request`'s detail is `{ waitUntil }` and `lr-approve-request`'s is `{ args, waitUntil }`.
Read the fields rather than comparing the whole detail object.


**CSS parts:** `base` (`role="group"`), `heading`/`tool-name`, `body`, `args` (the
details/json-viewer wrapper, only rendered when `args` is defined), `footer`, `deny-button`,
`approve-button` (each an `<lr-button>` host, named identically to the dialog's parts),
`deny-button-base`, `deny-button-label`, `deny-button-start`, `deny-button-end`,
`deny-button-spinner`, `approve-button-base`, `approve-button-label`, `approve-button-start`,
`approve-button-end`, `approve-button-spinner` (re-exported from each button's own
`lr-button` parts via `exportparts`; each `*-button-base` route accepts the same-node `base` and
`button` wrapper aliases), `status` (the decided-state text, always present in the DOM as a focus
landing spot).

**Themeable custom properties:** `--lr-confirm-bar-bg` (default `var(--lr-color-surface)`) is
`[part="base"]`'s RESTING background — the default tier every approval prompt renders at, and the
companion to the dense-tier levers below; `frame="plain"` still drops the fill entirely.
`--lr-confirm-bar-border-color` and `--lr-confirm-bar-radius` set the frame border color and corner
radius. The defaults are `var(--lr-color-border-subtle)` (or `var(--lr-color-danger)` in the danger
variant) and `var(--lr-radius)`. Use `--lr-confirm-bar-heading-font-size` (default `inherit`) and
`--lr-confirm-bar-heading-font-weight` (default `var(--lr-font-weight-semibold)`) to style the heading.
The dense `size` tier is retunable through two further properties, both
scoped to `[part="base"]` while `size` is `s` or smaller: `--lr-confirm-bar-compact-padding` (default
`var(--lr-space-s)`, any padding shorthand — overridden entirely by `frame="plain"`) and
`--lr-confirm-bar-compact-gap` (default `var(--lr-space-s)`, the gap between the row's items). They
are inline `var()` fallbacks at their point of use rather than `:host` declarations, so either can
be set on the element _or on any ancestor_, which is what makes "tighten every dense confirm bar
in this panel" a one-rule change on the panel. Chrome is `frame`'s job, so keep the default `frame="card"` (and restyle via `::part(base)`) instead of
re-chroming a chrome-less dense bar.

Two further properties recolor the decided state: `--lr-confirm-bar-approved-color` (default
`var(--lr-color-success)`) and `--lr-confirm-bar-denied-color` (default `var(--lr-color-danger)`) —
`[part="status"]`'s text/icon color under `:host([decision='approved'])` and
`:host([decision='denied'])` respectively. Same inline-`var()`-fallback shape as the dense-tier set.
They exist because `::part(status)[decision]` is invalid CSS, so recoloring just this component's
decided state previously meant re-pointing the library-wide `--lr-color-success`/`-danger` tokens and
repainting everything else that reads them.

**Known gotchas:**

- `[part="status"]` is always rendered and must never be given `display: none`. Deciding moves focus
  to it synchronously, before the Deny/Approve buttons unmount, so hiding it would drop focus to
  `<body>`. The shipped `:empty` rule on it has never matched, and that is load-bearing.
- `[part="deny-button"]`/`[part="approve-button"]` are `<lr-button>` hosts. Deny is
  `variant="neutral"`; Approve is `variant="brand"` (`"danger"` under this component's own
  `variant="danger"`). Their default appearances are `outlined` and `accent`, respectively.
  `--lr-button-*` theming
  reaches both directly. A
  consumer previously styling `::part(deny-button)`/`::part(approve-button)` for
  padding/border/font/`:hover`/`:focus-visible` must move that CSS onto the re-exported
  `deny-button-base`/`approve-button-base` sub-parts instead — the outer part now resolves to the
  `<lr-button>` host, where those declarations either do nothing or must be re-expressed through
  `lr-button`'s own parts/custom properties.
- An `lr-approve-request`/`lr-deny-request` listener can call `preventDefault()` to keep the decision open while
  its own async work is in flight — see `pendingAction` above. If that same listener resolves the
  decision itself synchronously (setting `.decision` or `.pendingAction` directly before returning),
  that wins outright: the component's own built-in `pendingAction` bookkeeping only applies when the listener
  left both untouched, so a listener finalizing out of band is never silently clobbered back into
  the built-in loading/disabled presentation.
- `disabled` blocks both Deny and Approve and makes activating either a no-op — see `disabled`
  above. It is independent of, and composes with, `pendingAction`.
- `autofocus`/`escape-denies` are both opt-in and default to `false`; neither changes any
  existing bar's behavior unless a host sets it. `escape-denies` is intentionally *not* routed
  through the shared overlay Escape manager (`src/internal/overlay-manager.ts`) — this component
  is explicitly non-modal (see the class doc), so binding Escape on its own `[part="base"]` is
  the correct scope, not a shortcut around the shared contract.

```html
<lr-tool-call-chip status="pending"></lr-tool-call-chip>
<lr-confirm-bar tool-name="run_shell"></lr-confirm-bar>
<script type="module">
  const bar = document.querySelector("lr-confirm-bar");
  bar.args = args;
  bar.addEventListener("lr-approve-request", (e) => run(e.detail.args));
  bar.addEventListener("lr-deny-request", () => cancel());
</script>
```

An `lr-approve-request`/`lr-deny-request` listener that needs to await its own async work before finalizing calls
`preventDefault()` and sets `.decision` (or clears `.pendingAction`) once it resolves:

```ts
bar.addEventListener("lr-approve-request", (e) => {
  e.preventDefault();
  runApproval(e.detail.args)
    .then(() => {
      bar.decision = "approved";
    })
    .catch(() => {
      bar.pendingAction = null;
    }); // bounce back, retry
});
```

A host that reveals this bar in place of a control it just hid — the `returnFocusTo` motivating
case — does not need to order that swap relative to the line above. A reactive host's own re-render
(replacing this bar with its trigger again) runs on its own update cycle, which lands asynchronously
either way, so `returnFocusTo`'s thunk is written to be called twice: once immediately, in case the
control already exists, and once more after the host has had a chance to react if the first call
found nothing yet:

```ts
bar.returnFocusTo = () => document.querySelector('[data-action="delete"]');
bar.addEventListener("lr-approve-request", (e) => {
  e.preventDefault();
  runApproval(e.detail.args)
    .then(() => {
      bar.decision = "approved"; // the host's own state clear can happen before or after this
    })
    .catch(() => {
      bar.pendingAction = null;
    });
});
```

## `lr-browser-frame`

Presentational "agent computer" viewport: a screenshot/frame stream (or slotted live media), a
read-only URL display, action-ping overlays, and take-over/stop affordances. No automation transport
(no CDP/WebRTC/WebSocket) and no input relay — take-over is an event; the host swaps in its own
interactive element (e.g. an iframe). No replay scrubber (compose `lr-sequence-playback` with
`itemCount` set to the screenshot count, then drive `frameSrc` from `currentIndex` whenever
`lr-sequence-step` emits `detail: { currentIndex }`); no console/network drawers (compose
`lr-terminal`/`lr-json-viewer`); no
pan/zoom of the frame content (slot the image/video inside a `lr-zoomable-frame` instead, though
the pings overlay assumes the unzoomed content box in that composition).

**Properties:** `frameSrc: string = ''` (attribute `frame-src`) — image/MJPEG stream URL rendered as
an `<img>` (safe-URL-gated via `safeMediaSrc`; its alt falls back to the frame label without a
`url`); ignored once the default slot has content. `url:
string = ''` — address shown read-only in the toolbar (`dir="ltr"`, truncating, full value in
`title`). `phase: LyraStreamPhase = 'idle'` (reflected; `'idle' | 'connecting' | 'streaming' |
'stalled'`). `controller:
'agent' | 'user' = 'agent'` (reflected) — who is driving; switches the take-over button's label.
Unknown values normalize and reflect as `'agent'`.
`pings: BrowserPing[] = []` (attribute: false, each `{ id, x, y, kind: 'click' | 'type' | 'scroll' |
'move' }` — `x`/`y` are percent (0–100) of the frame's `object-fit: contain` content box,
letterboxing-aware). After dropping blank ids and later duplicates, only the last 500 markers in
the admitted snapshot render, in input order. `part="limit"` shows the localized overflow notice. Entering overflow after
mount also announces the notice politely.
`withoutControls: boolean = false` (attribute `without-controls`, reflected) — hides the built-in
take-over/stop buttons, for a read-only viewer; the `actions` slot still renders.

**Slots:** default — host-owned live element (e.g. `<video>` or an interactive `<iframe>`), replacing
the `frame-src` image. `actions` — extra toolbar controls.

**Events:** `lr-take-over` — `detail: { controller }`, the _requested_ controller (`'user'` when
"Take over" is pressed, `'agent'` when "Hand back" is). `lr-stop` — stop the agent's browser
session, no detail.

**CSS parts:** `base` (`role="group"`), `toolbar`, `url`, `status` (visible, non-live text),
`controller-badge`, `actions`, `take-over-button` and `stop-button` (themed through the shared
`--lr-button-*` tokens, neither rendered while `without-controls`), `viewport`, `frame` (the
`frame-src` `<img>`, absent once the default slot is populated), `ping` (one action-ping marker,
carries `data-kind`).

After mount, each `phase` transition is appended to the shared polite light-DOM announcement sink.
The phase already shown on initial mount or reconnect establishes a silent baseline, including a
phase write queued while detached. Also `limit` (the localized notice shown once the action-marker window omits older entries).

**Themeable custom properties:** `--lr-browser-frame-aspect-ratio` (default `16 / 9`) — the
viewport's aspect ratio.

```html
<lr-browser-frame phase="streaming" url="https://example.com"></lr-browser-frame>
<script type="module">
  const frame = document.querySelector("lr-browser-frame");
  frame.pings = pings;
  frame.addEventListener("lr-take-over", (e) => setController(e.detail.controller));
  frame.addEventListener("lr-stop", () => stopSession());
</script>
```

**Additional API surface:**

- `--lr-browser-frame-controller-bg` — Controller badge background. Default: `var(--lr-color-brand-quiet)`.
- `--lr-browser-frame-controller-color` — Controller badge text color. Default: `var(--lr-color-brand)`.
- `--lr-browser-frame-ping-click-color` — Click-ping border color. Default: `var(--lr-color-brand)`.
- `--lr-browser-frame-ping-type-color` — Type-ping border color. Default: `var(--lr-color-success)`.
- `--lr-browser-frame-ping-scroll-color` — Scroll-ping border color. Default: `var(--lr-color-warning)`.
- `--lr-browser-frame-ping-move-color` — Move-ping border color. Default: `var(--lr-color-text-quiet)`.

## `lr-artifact-panel`

Shell around one agent-generated artifact: a title/kind header, a preview↔code toggle, version
navigation with restore, a streaming indicator, and built-in copy/download actions. Renders none of
the artifact itself — content is slotted. No content rendering of its own (slots own it), no
dialog/dock chrome (compose `lr-dialog`/`lr-dock-panel`/`lr-multi-split`), no version storage or
diffing (host state; diffs via `lr-diff-view`), no code editing (`lr-code-editor`).

**Properties:** `label?: string` — the artifact's title, shown in the header; omitting it reads back
`undefined` and localizes the `artifactPanelLabel` default for the view-toggle group's accessible name
(with no visible title), while an explicit empty string renders no visible or accessible label.
`kind: string = ''`
— a short kind label (e.g. `document`, `code`), shown as a badge next to `label`. `view: 'preview' |
'code' = 'preview'` (reflected) — which slot is currently visible. `versions: ArtifactVersion[] = []`
(attribute: false, each `{ id, label? }`) — the artifact's version history, oldest first; the last
entry is the latest version. Empty/blank ids and later duplicate ids are omitted before navigation, active lookup,
position counts, and restore events. The active entry's optional `label` renders beside its localized
position. `activeVersionId: string | null = null` (attribute `active-version-id`) — the currently
viewed version's id, or `null` for "the latest version." Removing the named version reconciles the
property to `null` (and emits `lr-version-change` with the latest version id unless empty or
disabled), so reinserting that id cannot unexpectedly repin it.
`hideRestore: boolean = false` (attribute `hide-restore`, reflected) — omit the built-in Restore
action while keeping version navigation, labels, and announcements available. Toggling it preserves
the selected version and history. The host still authorizes restoration.
`disabled: boolean = false` (reflected) — disables preview/code, previous/next, Restore, Copy, and
Download. Slotted content and slotted actions stay interactive. The host can still assign the
view and version state. A disabled panel reconciles version changes silently and clears pending
copy feedback.
`streaming: boolean = false` (reflected) — whether the artifact is still being generated; sets
`aria-busy` on the body and shows a text indicator (not animated, so it stays legible under reduced
motion). Set `disabled` alongside `streaming` when generation should also disable the built-in controls.
`copyText: string = ''` (attribute `copy-text`) — the text copied to the clipboard by the
copy button; empty hides the button. `downloadSrc: string = ''` (attribute `download-src`) — the
download URL, sanitized through `safeDownloadHref()` (`http:`/`https:`/`blob:` only — narrower than
the media/resource allowlist, which also permits `data:`); an empty value hides the button. The
sanitizer runs at click time, not render time, so a _non-empty but rejected_ URL still renders the
button and simply emits nothing when pressed. The component never navigates on its own: it emits
non-cancelable `lr-download` with the sanitized `src`; the host owns the actual download.
`downloadName: string = ''` (attribute `download-name`) — the suggested filename reported in the
`lr-download` event detail.

**Slots:** default — preview-view content (markdown/html-viewer/browser-frame/image). `code` —
code-view content (typically a `lr-code-block`); the preview/code toggle only renders once this
slot has assigned content. Assigning `view='code'` without assigned code content normalizes back to
`preview`, including after mount. `actions` — extra header controls, rendered between the version
navigation and the built-in copy/download buttons.

**Events:** cancelable `lr-artifact-view-change-request` (`detail: { view, previousView }`, before a toggle
press changes `view`; `preventDefault()` keeps the current view), `lr-artifact-view-change` (`detail: { view }`), `lr-version-change` (`detail: { versionId }`,
fired when the previous/next navigation moves to a different version, and after an update in which a
`versions` reassignment dropped the active version id — `activeVersionId` resets to `null`, meaning "the
latest version", and the event names that latest version; an empty `versions` list or a disabled panel fires nothing), `lr-restore` (`detail: {
versionId }`, fired by the restore-this-version button only while `hideRestore` is false; mutates
nothing itself), `lr-copy`
(`detail: { ok: true, text }`, after the clipboard write fulfills), `lr-error` plus
`lr-copy-error` (`detail: { ok: false, text, reason, error }`) on a localized failure, and
non-cancelable `lr-download` (`detail: { filename, src }`, with the required sanitized download URL).

**View changes:** `lr-artifact-view-change` fires only when the view actually changes, and the `code` slot is read hydration-safely. Buttons follow `--lr-color-text`. When the `code` slot disappears while `view="code"`, the view falls back to `preview` and `lr-artifact-view-change` reports it. Copy shows visible `Copied!`/`Copy failed` feedback on the button, and Restore acts only on the version it was rendered for.

**CSS parts:** `base`, `header`, `label`, `kind`, `view-toggle` (rendered only once the `code` slot
has content), `view-button` (carries `data-view="preview"` or `data-view="code"`), `version-nav`
(rendered only once `versions` is non-empty), `version-previous`, `version-previous-glyph` (the SVG
chevron inside `version-previous`, mirrored via `scaleX(-1)` under `:dir(rtl)`), `version-next`,
`version-next-glyph` (the SVG chevron inside `version-next`, mirrored the same way), `version-position`
(the "Version N of M" text), `version-label` (the active version's optional caller-supplied label),
`restore-button` (rendered only while the active version isn't the latest and `hideRestore` is false),
`actions`, `copy-button`
(rendered only while `copyText` is non-empty), `download-button`
(rendered only while `downloadSrc` is non-empty), `body`, `streaming-indicator` (rendered only while
`streaming`).

**Themeable custom properties:** `--lr-artifact-panel-view-active-bg` (default
`var(--lr-color-brand-quiet)`) and `--lr-artifact-panel-view-active-color` (default
`var(--lr-color-brand)`) — the background and text color of the pressed (active) preview/code toggle
button. Both follow the state-scoped-property convention described under `lr-span-waterfall`: inline
`var()` fallbacks rather than `:host` declarations, so either can be set on the element or on any
ancestor. They exist because `::part(view-button)[aria-pressed='true']` is invalid CSS, leaving the
library-wide brand tokens as the only prior lever.

```html
<lr-artifact-panel label="report.md" kind="document">
  <lr-markdown id="preview"></lr-markdown>
  <lr-code-block slot="code" id="code" language="markdown"></lr-code-block>
</lr-artifact-panel>
<script type="module">
  const panel = document.querySelector("lr-artifact-panel");
  panel.versions = versions;
  panel.querySelector("#preview").content = markdown;
  panel.querySelector("#code").code = markdown;
  panel.addEventListener("lr-restore", (e) => restoreVersion(e.detail.versionId));
</script>
```

## `lr-agent-run`

The header keeps the model and metrics together while the current step label ellipsizes.
When the summary no longer fits beside the status it moves below it, following the run's
inline direction.

Top-level shell for one agent run: status, elapsed time, current step, model/cost summary, arbitrary
metrics, and Cancel/Retry actions. Built-in and application-defined lifecycle statuses are supported;
`statusLabels` and `statusVariants` customize unknown status kinds. Named `header` and `summary` slots
replace the corresponding built-in chrome, while `tasks`, `tools`, `reasoning`, `output`, and
`actions` support host-controlled composition.

The nine built-in status kinds are `idle`, `queued`, `collecting`, `running`, `waiting-input`,
`waiting-approval`, `done`, `error`, and `cancelled`; arbitrary application-defined string kinds are
also accepted. Live elapsed time and Cancel are available for `running`, `collecting`,
`waiting-input`, and `waiting-approval`. `queued` is pending rather than actively ticking or
cancelable. Retry is available for `error` and `cancelled`.

The default `tasks` slot maps each step's `done` to task status `success`, `error` to `error`, and
`cancelled` to `incomplete`. A cancelled step uses a neutral glyph and the localized Incomplete
label, and its transition is announced politely. It does not count as completed. The run's own
status badge still reads Cancelled.

**Properties:**

- `run: AgentRun | null = null` (attribute: false) — **`AgentRun`, imported from
  `@aceshooting/lyra-ui/ai`**: `{ id: string; status: AgentStatus; startedAt?:
number; endedAt?: number; model?: string; costEstimate?: number; steps: readonly AgentStep[] }`, where
  `AgentStatus { kind: AgentStatusKind; message?: string }` and `AgentStep { id: string; kind:
string; label: string; status: AgentStatus; startedAt?: number; endedAt?: number }`. All timestamps
  are epoch milliseconds; `AgentStep.kind` is deliberately free-form (an agent's own step taxonomy is
  application-defined) — unlike `LyraSpan['kind']`'s closed union. The record and its nested step
  collection are clone-owned, bounded, and frozen; pass a new object to update it. `null` renders
  the shared `lr-empty` `noData` state. A runtime summary record that has not loaded `steps` yet
  renders with an empty task slot, and a step whose status has not arrived yet renders as pending
- `metrics: readonly AgentRunMetric[] = []` (attribute: false) — `AgentRunMetric { id: string; label: string;
value: string | number | bigint; format?: Intl.NumberFormatOptions; variant?: BadgeVariant }` (exported here).
  Finite numbers and bigint counts use the effective locale; strings keep their supplied text.
  Use `format: { style: 'percent' }` for a ratio. Invalid format options use the default locale format.
  `variant` tones `[part="metric-value"]` via `data-variant`, including the full
  `neutral`/`brand`/`success`/`warning`/`danger` badge vocabulary; `primary` renders as `brand`. Empty/blank ids and later duplicates are omitted
  before metric rendering
- `formatCost?: (cost: number) => string` (attribute: false) — overrides the default plain
  `Intl.NumberFormat` rendering of `run.costEstimate` fed to the composed `lr-usage-badge`'s
  `cost-text`; use it to add a currency symbol, which this library never assumes on a host's behalf.
  A formatter that throws, or returns `null`/`undefined`, falls back to the default
- `statusLabels: Readonly<Record<string, string>> = {}` (attribute: false) — clone-owned label
  overrides keyed by `AgentStatusKind` (including built-in and application-defined kinds)
- `statusVariants: Readonly<Record<string, BadgeVariant>> = {}` (attribute: false) — clone-owned
  badge variants for application-defined kinds; unknown kinds default to `neutral`

The collection and status-map properties above are bounded frozen snapshots. Mutating a previously
assigned array or record has no effect; create and reassign a new value after changes.

- `withoutCancel: boolean = false` (attribute `without-cancel`) / `withoutRetry: boolean = false`
  (attribute `without-retry`) — suppress the built-in buttons, which otherwise render while the
  run's own status allows them (a read-only viewer sets both).
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale: `s` (and the smaller
  `xs`/`2xs`) tightens the root padding and header/body gap for dense contexts (a run rendered as a
  row in a list, or in a side panel); `m` and larger keep the full padding. Purely a density knob:
  the border and background stay, so reach for `frame="plain"` instead when the goal is to drop the
  chrome entirely.
- `frame: LyraFrame = 'card'` (reflected) — container treatment, in the library-wide `frame`
  vocabulary (`'card' | 'plain'`), the same property `<lr-card>` and every other card-shaped
  component carries. `'card'` keeps the bordered, filled, padded box; `'plain'` removes the
  border, background, padding and corner radius, so a run nested inside a host container that
  already draws a border doesn't double it. `plain` wins over the dense `size` tier when both are set
  — there is no padding left to tighten. The built-in Cancel/Retry buttons draw their own border and background
  and stay visibly interactive either way. The exported alias `AgentRunAppearance` is retained as a
  name for the same union

**Events:** `lr-run-cancel` (`detail: { runId }`, extending `CancelEventDetail` = `{ reason?: string }` from
`@aceshooting/lyra-ui/ai`; `reason` is `undefined` from the built-in button), `lr-run-retry`
(`detail: AgentRunRetryDetail` = `{ runId: string; attempt: number; messageId?: string }`, extending
`RetryEventDetail` — `attempt` is this component's own retry counter, reset when `run.id` changes). A visible action belongs to
the run that rendered it. Replacing the run before the click handler runs discards that action.

**Slots:** `header` and `summary` replace the corresponding built-in chrome; `tasks`, `tools`,
`reasoning`, `output`, and `actions` are host-controlled composition regions.

The fallback task list keeps its state across equivalent step updates and handles its toggle events internally. Cancel applies to in-progress runs. A queued subagent can also be cancelled from its panel.

**Events and status:** `lr-run-cancel` (`detail: { runId }`) and `lr-run-retry` (`detail: { runId, attempt }`) carry the run id. A run whose `status` is missing or the compact string form renders through the same status normalizer as its steps.

**CSS parts:** `base`, `header`, `status`, `status-badge`, `status-message`,
`elapsed` (the live ticker), `elapsed-static` (a terminal run's frozen duration), `summary`, `model`,
`usage`, `current-step`, `current-step-icon`, `current-step-label`, `body`, `tasks`, `tools`,
`reasoning`, `output`, `actions`, `cancel-button`, `retry-button`, `metric-label`, `metric-value`
(carries `data-variant`), `metric` (one metric label/value pair), `empty`.

**Themeable custom properties:** `--lr-agent-run-spin` (default `var(--lr-duration-ambient) linear`, i.e.
`1.8s linear`, collapsing to `0.001ms linear` under `prefers-reduced-motion`) — the
current-step icon's rotation duration/timing. `--lr-agent-run-compact-padding` (default
`var(--lr-space-s)`) and `--lr-agent-run-compact-gap` (default `var(--lr-space-s)`) — `[part="base"]`'s
padding, and the gap between its header and body, while `size` is `s` or smaller; both are ignored
at `m` and larger. Like the other density/state properties in this family they are inline `var()`
fallbacks at their point of use rather than `:host` declarations, so either can be set on the element
_or on any ancestor_ — one rule on a run list retunes every dense run inside it.
`--lr-agent-run-bg` (default `var(--lr-color-surface)`), `--lr-agent-run-border-color`
(default `var(--lr-color-border-subtle)`) and `--lr-agent-run-radius` (default `var(--lr-radius)`) retune
`[part="base"]`'s card chrome without a `::part(base)` override; `frame="plain"` still removes all
three outright.

**Additional API surface:**

- `--lr-agent-run-metric-brand-color` — Brand metric value. Default: `var(--lr-color-brand)`.
- `--lr-agent-run-metric-danger-color` — Danger metric value. Default: `var(--lr-color-danger)`.
- `--lr-agent-run-metric-success-color` — Success metric value. Default: `var(--lr-color-success)`.
- `--lr-agent-run-metric-warning-color` — Warning metric value. Default: `var(--lr-color-warning)`.

## `lr-agent-trace`

Provider-neutral agent/LLM trace view combining span-kind filters, handoff quick-jumps, and a
hierarchical trace tree from one shared `spans` array.

The host `aria-label` names the inner trace tree. The default `frame="plain"` leaves the
outer border off. Set `frame="card"` to draw it. The default density is `size="m"`, and small
sizes use tighter spacing.

`--lr-agent-trace-handoff-hover-bg` and `--lr-agent-trace-handoff-pressed-bg`
set the handoff's pointer feedback.

With `treeSource` unset, span views omit whitespace-only IDs and preserve every nonblank business ID exactly, including
surrounding whitespace. The first valid admitted duplicate continues to win.

**Complete provider trace:** `treeSource: TraceTreeSource | undefined` (attribute:
false) forwards the exact trace-tree provider contract above to the existing single child. It takes
precedence over `spans`; invalid defined input fails visibly without restoring legacy content.
Setting `undefined` restores current legacy spans, kind inventory and handoff quick-jumps.

```ts
import type { TraceTreeSource } from
  "@aceshooting/lyra-ui/components/agent-tools/agent-trace/agent-trace.class.js";
```

The child owns the complete preorder, authoritative topology, required global trace extent,
provider actions and bounded 400-row cache plus focused row/301 mounted rows/two range-read
permits. The wrapper creates no second provider controller, loaded-span collection, topology index
or window-derived summary. It never scans source rows to discover kinds or handoffs. Provider mode
shows the fixed six public choices, in order: `agent`, `llm`, `tool`, `retriever`, `embedding`,
`other`. Existing `hiddenKinds` is forwarded globally to the child. Handoff quick-jumps and the
outer legacy admission notice are absent; provider rows and key reveal provide global navigation.

`revealSourceKey(key: string): Promise<boolean>` waits for the current child binding and delegates
to that child once, resolving `false` for missing, invalid, disabled, failed, obsolete, disconnected
or unset-source targets. It does not activate or change selection. Same-identity assignment and
keyless `requestUpdate()` forward a single refresh; named presentation/active-ID paints reuse the
child. Source replacement/removal and lifecycle changes revoke obsolete child and wrapper controls.
`label`, `withTokens`, `withCost`, `withoutBars`, `activeSpanId` and strings forward to the child;
locale and direction inherit normally.

The child remains caller-controlled when used alone. This wrapper preserves its two-way active
binding: an accepted child's `lr-span-select` updates wrapper `activeSpanId` before that original
event bubbles to external listeners, without re-emission. `lr-span-toggle` also bubbles once.
Kind filtering keeps the existing veto/containment behavior and emits only the domain
`lr-span-visibility-change { hiddenKinds }` after a current accepted change. No second source event
or provider summary/filter API is added. The following span-array projection/handoff details apply
with `treeSource` unset.

**Properties:**

- `spans: LyraSpan[] = []` (attribute: false) — the full, unfiltered array; identical contract to
  `lr-trace-tree.spans` (see `lr-span-waterfall` above for the `LyraSpan` shape). Controlled and
  never mutated. Assign a new array to update; mutating an array and assigning it again does not.
- `activeSpanId: string | null = null` (attribute `active-span-id`) — controlled selection forwarded
  into the composed `lr-trace-tree`; tree activation updates it before the original
  `lr-span-select` bubbles, while a legacy handoff quick-jump updates it and emits that event.
  Both routes support two-way binding
- `maxNodes: number = 500` (attribute `max-nodes`) — projected span budget forwarded to the tree,
  normalized to `1..5000`; unset or non-finite values restore 500
- `hiddenKinds: LyraSpan['kind'][] = []` (attribute: false) — span kinds hidden from the tree
  (`'agent' | 'llm' | 'tool' | 'retriever' | 'embedding' | 'other'`). Empty shows every kind;
  pre-settable (e.g. to hide `retriever`/`embedding` by default) and readable back after
  `lr-span-visibility-change`
- `label?: string` — forwarded to the composed `lr-trace-tree`. Omission leaves that tree's own
  `label` unset so it localizes its own default; any supplied string (including `''`) is
  forwarded verbatim
- `withTokens: boolean = false` (attribute `with-tokens`), `withCost: boolean = false` (attribute
  `with-cost`) and `withoutBars: boolean = false` (attribute `without-bars`) — forwarded verbatim to
  the composed `<lr-trace-tree>`'s own `with-tokens`/`with-cost`/`without-bars`.

**Events:** `lr-span-select` (`detail: { spanId: string }`), `lr-span-toggle` (`detail: { spanId: string;
expanded: boolean }`), and `lr-span-visibility-change` (`detail: { hiddenKinds:
LyraSpan['kind'][] }`). The internal graph legend's generic `lr-visibility-change` event is
contained; consumers receive this trace-domain event instead.

With `treeSource` unset, `spans` is normalized through the same bounded projection as `<lr-trace-tree>` before
filtering, handoff lookup, and tree rendering. The controlled active span and its ancestor path
reserve positions, and malformed records plus later duplicate ids are omitted, so the composed
surfaces cannot disagree. The first 10,000 outer entries are admitted without traversing opaque
provider metadata; active reservation stays inside admitted data and `maxNodes`. A visible limit
notice discloses source or projection loss without duplicating the composed tree's notice. It is
silent on initial mount; a later transition into truncation is announced politely.

**CSS parts:** `base`, `filter` (the composed `lr-graph-legend` filter row, only rendered while
legacy `spans` is non-empty, or while a provider is defined), `handoffs` (the quick-jump list wrapper, only rendered while at least one
visible span has `kind: 'agent'`), `handoff` (one entry — a `<button>` wrapping an
`lr-handoff-divider`, carrying `data-active`), `tree` (the composed `lr-trace-tree`), and `limit`
(source truncation notice when the tree does not already show its own notice).

**Themeable custom properties:** `--lr-agent-trace-handoff-active-bg` (default
`var(--lr-color-brand-quiet)`) — the background of the active (`activeSpanId`) handoff quick-jump
entry. Same state-scoped-property convention described under `lr-span-waterfall`: an inline `var()`
fallback rather than a `:host` declaration, settable on the element or any ancestor, and it exists
because `::part(handoff)[data-active]` is invalid CSS. The composed tree's own
`--lr-trace-tree-row-active-bg` and `--lr-trace-tree-row-active-color` are separate knobs and
inherit straight through, so restyling both surfaces means setting both — and they carry the
pairing caveat documented under `lr-trace-tree` above: the tree's active-row defaults assume the
active background stays on the same side of the lightness midpoint as the ambient surface, so a
tint that crosses it needs the matching text color set too.

## `lr-context-inspector`

Inspection view of model-call context segments, with token estimates, source citations, redaction
markers, and copy/export controls.

**Properties:**

- `segments: readonly ContextInspectorSegment[] = []` (attribute: false) — `ContextInspectorSegment { id:
string; label: string; text: string; tokens: number; tone?: ContextMeterTone; citation?: Citation;
truncated?: boolean; omittedTokens?: number; redactions?: readonly ContextInspectorRedaction[] }` (exported
  here). One entry per piece of the assembled final prompt (system prompt, retrieved chunk, one
  history turn, …). `text` is the segment's **final** text, exactly as sent to the model
  (post-redaction/post-truncation). `tokens` is the estimated count, fed straight to
  `lr-context-meter`'s segment `value`; `label` feeds both the segment heading and the meter's
  segment label. `citation` is **`Citation` from `@aceshooting/lyra-ui/ai`** and renders an
  `lr-citation-badge` carrying its `sourceId`/`label`. `omittedTokens` is shown in the
  truncation-boundary marker when `truncated` is set. `ContextInspectorRedaction { start: number;
end: number; reason?: string }` marks character ranges within `text` that are redaction
  placeholders; `reason` becomes the marker's `title`/accessible reason, falling back to a localized
  "Redacted". Segment `id` is the stable public identity; empty/blank ids and later duplicates are omitted before
  meter values, rendering, copy/export serialization, and citation events are derived. A valid-id
  streaming segment whose `text` is not available yet remains visible with an empty body and empty
  copy/export text rather than rejecting the render.
- `total: number = 0` — the full token budget `segments` are measured against; passed straight to
  `lr-context-meter.total`
- `label?: string` — accessible group name (`''` is used verbatim), and the embedded meter's visible caption (e.g.
  "128K context window")
- `exportFormats: readonly LyraExportFormatOption[] = ['json']` (attribute: false) — forwarded to the embedded
  `lr-export-button`; one id renders a plain button, more than one a format-choice menu
- `exportFilename: string = 'context'` (attribute `export-filename`) — download filename (no
  extension) passed to `lr-export-button`
- `exportDelimiter: LyraExportDelimiter = ','` (attribute `export-delimiter`; `tab` for a tab),
  `exportLineEnding: LyraExportLineEnding = '\r\n'` (attribute `export-line-ending`: `crlf`/`lf`)
  and `exportBom: boolean = false` (attribute `export-bom`) — forwarded to `lr-export-button`'s
  `delimiter`/`lineEnding`/`bom`; they shape a CSV download only
- `exportDecimal?: '.' | ',' | 'auto'` (attribute `export-decimal`; default unset) — forwarded to
  `lr-export-button`'s `decimal`: the decimal mark of numbers in a CSV download; unset follows
  `exportDelimiter` (the locale's mark with `'auto'`, otherwise `'.'`)

**Events:** `lr-citation-activate` (`detail: { sourceId: string; index: number }`, surfaced by a
segment's embedded `lr-citation-badge`), `lr-citation-open` (`detail: { sourceId: string; index:
number; href?: string }`, the "full preview" signal), `lr-copy` (`detail: { ok: true; text: string }`, from the
embedded `lr-copy-button`), cancelable `lr-export-request` (`detail: { format: string }`, surfaced by
the embedded `lr-export-button`; call `preventDefault()` to handle the request without its built-in
download), `lr-export-complete` (`detail: { format: 'csv' | 'json' }`, after a non-cancelled export
finishes), `lr-error` (the embedded clipboard write failed), `lr-copy-error` (`detail: { ok: false;
text: string; reason: string; error: unknown }`, the detailed clipboard failure),
`lr-toolbar-actions-change` (no detail, surfaced unchanged when the embedded copy button's logical
toolbar action changes availability or backing trigger),
`lr-export-error` (`detail: { format: ExportFormat; error: unknown }`, the embedded export could not
complete), and the cancelable `lr-show` / `lr-hide` lifecycle events from the embedded export-format
menu. These composed child events surface unchanged; the inspector does not emit duplicate copies.

**CSS parts:** `base`, `toolbar`,
`segments`, `segment`, `segment-header`, `segment-label`, `segment-text`, `segment-tokens`,
`meter` (the embedded `lr-context-meter`), `citation`, `redaction` (one redaction placeholder
marker), `truncation-boundary`, `copy-button`, `export-button`, `empty`, `limit` (localized notice
shown when `segments` exceeds the 500-row render ceiling).

## `lr-eval-dataset`

Its native search field honors the shared `--lr-input-*` search hooks and `--lr-icon-button-*` action hooks listed in the component reference.

Filterable and taggable evaluation-example list with add, remove, import, and export affordances.
The default entry registers the search field's `lr-input` the first time `searchable` is set;
`updateComplete` waits for that registration and the child's first render.
With `dataSource` unset, if the public collection boundary truncates an oversized dataset, `[part="limit"]` names the
number of retained examples. Pagination within those examples remains available in the table.
After a search or tag-filter change, the matching count (`viewerSearchMatchCount`; the provider's
`sourceTotal` once it settles with `dataSource`) is announced politely, coalesced while typing.

**Properties:**

- `dataSource: EvalDatasetSource | undefined` (property only) — a host-owned full
  logical source; takes display precedence over `examples`. Invalid defined sources fail visibly;
  unsetting restores the current legacy examples without overwriting their getter.
- `sourcePage: number = 0` (`source-page`) — zero-based source page.
- `sourcePageSize: number = 100` (`source-page-size`) — source page size, normalized to 1–500.
- readonly `sourceTotal: number | null` — exact accepted query total, or `null` until a current
  authoritative result is available.

- `examples: readonly EvalExample[] = []` (attribute: false) — `EvalExample { id: string; input: string;
expectedOutput?: string; tags?: readonly string[]; metadata?: Record<string, unknown> }` (exported here).
  It is a dedicated dataset-row shape; no shared agent type models a labeled evaluation row.
  `input`/`expectedOutput` are plain
  strings (not structured payloads), rendered as plain text by every column's `cell()`. Fully
  controlled: add/remove/import/export are all _requests_; the host mutates and passes the array
  back. The bounded readonly outer snapshot retains at most the first 10,000 examples; records and
  opaque `metadata` retain identity. Assign a new `examples` array after editing records;
  assigning the same array again is ignored. A keyless `requestUpdate()` also refreshes the normalized rows and
  search corpus. Other clone-owned collections retain the 10,000-entry/50,000-node safety budgets.
  Empty/blank ids and later duplicate ids are omitted before selection, filtering, mutation requests, and the
  nested grid are derived. Distinct tag chips are ordered with the component's effective-locale
  collation; at most 500 distinct tags render. Active tags reserve places within that budget so
  their deselection controls remain visible; the remaining places show the earliest unselected
  tags. A localized `limit` note reports the omitted count. Search and tag filtering still use all
  admitted examples and tags, including tags
  outside the displayed facet window. Filtering and the tag corpus are reused across unrelated
  disabled or selection changes. Assign a new array to update; mutating an array and assigning it again does not.
- `searchable: boolean = false` (reflected) — built-in free-text search over `input`,
  `expectedOutput`, and `tags` (case-insensitive substring)
- `autocomplete: string = ''`, `spellcheck: boolean = true`, `autocapitalize: string = ''`,
  `autoCorrect: string = ''` (attribute `autocorrect`), `inputMode: string = ''` (attribute
  `inputmode`), and `enterKeyHint: string = ''` (attribute `enterkeyhint`) — native
  editing-assistance and virtual-keyboard hints forwarded only to the internal search input while
  `searchable`; empty string leaves the corresponding browser default in effect
- `accept: string = ''` — forwarded to the internal `lr-file-input`'s `accept` (e.g. `'.json,.csv'`);
  empty accepts any type
- `exportFormats: readonly LyraExportFormatOption[] = ['csv', 'json']` (attribute: false) — forwarded to the
  internal `lr-export-button`
- `disabled: boolean = false` (reflected) — disables every add/remove/import/export affordance, e.g.
  while a host-side mutation is still in flight
- `label?: string` — purpose-specific accessible name for the nested grid; omission localizes
  `evalDatasetLabel`, and an explicit empty string leaves the grid unnamed. A host `aria-label` remains on the custom-element host as its
  overall name and is not cloned onto the independently interactive grid

The provider query type is `EvalDatasetSourceQuery { readonly search: string;
readonly tags: readonly string[]; readonly sortKey: string | null;
readonly sortDir: 'asc' | 'desc' }`.

**Full-source paging:** `EvalDatasetSource = LyraPageSource<EvalExample, EvalDatasetSourceQuery>`;
both types are exported from the component entry and package root. `EvalDatasetSourceQuery`
contains `search`, readonly `tags`, `sortKey: string | null`, and `sortDir: 'asc' | 'desc'`.
The provider owns complete-source text filtering, OR-tag filtering combined with that text query,
and ordering. The nested table uses server sorting and one-based paging while `sourcePage` remains
zero-based. Query and page-size changes reset source page zero; an invalid page receives at most
one corrective last-page request. Loading, unknown totals and failures use the composed table's
localized states; stale rows cannot be activated.

The shared `LyraPageSource` contract comes from `@aceshooting/lyra-ui/data-sources.js`. Its page
must include explicit global `tags` metadata, even for an empty catalogue. Facets have
`{ values, total, unavailableSelected }`; at most 500 values retain global labels and counts.
Available active tags must reserve positions in that budget so they remain removable. Only
`unavailableSelected`, not absence from one page, removes an active filter. Source rows allow at
most 500 tags and 65,536 display-text UTF-16 units per row; opaque `metadata` is not traversed or
rendered. Invalid or oversized responses fail visibly rather than becoming a partial dataset.

Source page/query transitions clear the private selected example once, keeping Remove restricted
to a visible current row. Existing import/export/add events remain requests for the host; export
does not silently serialize just the loaded page. A source-mode sort both issues the provider
query and preserves the single existing `lr-sort` pass-through event. `disabled` also prevents
source sorting and mutations. Instance `strings` reach the composed table.

The source is retained by identity. Reassign it, including the same object, or call unnamed
`requestUpdate()` after source/revision mutation. Replacement, explicit refresh, locale change,
disconnect and adoption revoke obsolete responses; unrelated named presentation updates reuse
the current data. No million-row snapshot or whole-source filter/index is created by this route.

**Events:** cancelable `lr-example-select-request` (`detail: { exampleId, previousExampleId }`,
before a row activation selects it; `preventDefault()` keeps the selection; activating the
already-selected row emits neither event), `lr-example-select` (`detail: { exampleId: string | null }`),
`lr-example-add-request` (`detail: null` — no payload; `emit()`
normalizes an omitted detail to `null`, never `undefined`), `lr-example-remove-request` (`detail: { exampleId:
string }`), `lr-import-request` (`detail: { files: File[] }`), `lr-export-request` (`detail: {
format: string }`), and the deliberate nested-table pass-through `lr-sort` (`detail: { phase:
'commit'; sortKey: string; sortDir: 'asc' | 'desc' }`). `focus`/`blur` —
re-dispatched (no detail) when the internal search field (only rendered while `searchable`) gains or
loses focus, since native focus neither bubbles nor crosses the shadow boundary.
All three built-in columns are sortable; activating one of their headers produces that commit for
the host to apply to its controlled `examples` array, or for the source to order its query result.

**CSS parts:** `base`, `toolbar`, `search`, `search-input` (the composed `lr-input type="search"`),
`search-input-field` (its native `<input>`), `search-clear` (its clear button, rendered only while the field has text), `tag-filter`,
`grid`, `add-button`, `remove-button`, `limit` (shown for source examples beyond the snapshot
cap or distinct tags beyond the 500-facet ceiling), `import` (the internal `compact` `lr-file-input`; its
dropzone text and accessible name are the localized `evalDatasetImportLabel`), `export`.

**Themeable custom properties:** the built-in search field is a composed `lr-input`, so it is themed through the shared `--lr-input-*` and `--lr-form-control-*` tokens (the former `--lr-eval-dataset-search-*` hooks are removed).
The search field remains a filter toolbar, with the native editing hints listed above.

**Known gotchas:**

- With `dataSource` unset, shrinking `examples` out from under live UI state is handled: a `selectedId` that no longer matches
  any row resets to `null`, and an active tag filter that no longer matches any row's `tags` is
  dropped rather than silently matching zero rows forever.
- A search or tag filter that hides the selected row also clears that selection and emits
  `lr-example-select` with `{ exampleId: null }`, so the Remove control never acts on an invisible
  row.

## `lr-eval-result`

Rubric scoring and human-review surface for comparing the runs of one evaluation example.

For a table-only state, import `components/agent-tools/eval-result/eval-result-register.js` and
set `selectedRunId` to an unmatched id. It registers the table; import `lr-rubric-form.js` and
`lr-diff-view.js` before allowing a run to become selected. A null selection automatically selects
the first run, so a normal populated evaluation needs both children. The default entry registers
`lr-table` eagerly and lazily registers `lr-rubric-form` and `lr-diff-view` on first selection
(awaited by `updateComplete`).

Composes `lr-table` (the comparison table), `lr-rubric-form` (the review surface), and
`lr-diff-view` (baseline↔selected output diff) rather than re-deriving any of their behavior.
The table uses `label?: string`, or the localized purpose-specific evaluation-runs name when it is omitted
(an explicit empty string leaves the table unnamed). A host `aria-label`
on `<lr-eval-result>` remains the overall host name and is not cloned onto the independently
interactive table; use `label` to distinguish several comparison grids on one page.

**Full-source comparison runs:** `dataSource: EvalResultSource | undefined`
(attribute: false) takes precedence over `runs`; invalid defined providers fail visibly.
Setting `undefined` restores current legacy runs. `sourcePage: number = 0` (`source-page`) is
zero-based; `sourcePageSize: number = 100` (`source-page-size`) normalizes to 1–500. Readonly
`sourceTotal: number | null` is the accepted current-query total, or null while unavailable/without
a source. Page-size and accepted sort changes reset page zero. An out-of-range page receives at
most one corrective last-page request.

```ts
import type { EvalResultSource, EvalResultSourceQuery, EvalRunResult } from
  "@aceshooting/lyra-ui/components/agent-tools/eval-result/eval-result.class.js";
import type { LyraPageSource, LyraPageResult, LyraSourceRecord } from
  "@aceshooting/lyra-ui/data-sources.js";
```

`EvalResultSource` is `LyraPageSource<EvalRunResult, EvalResultSourceQuery>`. The immutable provider
revision is a nonempty string or finite number. `query({ revision, locale, signal, page, pageSize,
query })` returns `{ rows, total }`; query is `{ sortKey: string | null, sortDir: 'asc' | 'desc' }`,
initially null/asc. Each record is `{ key, order, value }`, with `key === value.id`, nonblank original
ID and safe canonical source `order`; page keys/orders are unique and rows exactly fill the
requested in-bounds page. `lookup(keys, context)` returns complete globally present requested
records, omitting absent IDs; `locate(key, query, context)` supplies the shared page-source
contract but ordinary comparison paging does not use it. Provider order/sorting applies globally,
without sorting a partial page locally.

Source mode forwards the table's original cancelable `lr-sort-request`
`{ phase: 'request', sortKey, sortDir }` and accepted `lr-sort`
`{ phase: 'commit', sortKey, sortDir }` once. Veto prevents a source order change; only a current
commit updates the server query and resets page zero. These sort events remain contained in the
legacy route. Existing columns define the sorting choices rather than a new sort property API.

`selectedRunId` and `baselineRunId` stay fully controlled and are never rewritten. A null ID means
the first global row of the current query, not the first row of whichever page is displayed.
Starting on a nonzero page can therefore request a size-one page-zero primer before the requested
page; only its fallback key is retained and its row/total never becomes the displayed page.
Paging preserves that fallback; sort/locale/source refresh recomputes it. Explicit selected and
baseline IDs resolve off-page through one deduplicated lookup of at most two keys. A missing
explicit ID does not fall back to the first row; an absent selection suppresses review/diff, while
missing baseline retains the existing selected-output comparison behavior. Empty-source success
and failed lookup remain distinct. Controlled ID changes and fallback resolution emit no activation.
Same-revision paging/sorting and locale-only formatting retain explicit comparison records;
source revision/rebind/lifecycle changes revoke old pair data before it can drive review/diff.

The current page holds at most 500 rows and the selected/baseline cache at most two records;
pending replacement work is separately bounded by those same limits. There is no full runs array
or secondary corpus. Page, selected-pair and locate work share the source's existing fixed
lanes: one physical call per lane plus only the latest queued intent. The primer uses the same
page lane, and ignored aborts keep physical permits until settlement. Fixed own-data fields
`id`, `label`, optional `model`/`promptVersion` and `output` share a 65,536 UTF-16-unit row budget;
a missing streaming output becomes `''`. Oversized/accessor-backed rows reject without clipping.
Keys are at most 65,536 units and share the page helper's 2,000,000-unit key admission budget.

Source `scores`/`review` dictionaries remain complete opaque provider references. Custom column
cell/style/title/value callbacks and footers receive borrowed original provider records; built-in
identity/diff/review uses closed frozen projections. Source `lr-run-activate { runId, run }`
freezes the event envelope/run shell while preserving the complete scores/review identities,
without deeply cloning or freezing those maps. Legacy activation retains its whole-detail deep
snapshot and existing exhaustion-to-null behavior. Built-in review reads only configured
`rubricKeys`, bounded to 10,000 combined scalar/category entries and 65,536 UTF-16 text units;
it never JSON-serializes the complete source review dictionary. Existing review events retain
original run IDs and their current selected-pair ownership. Disabled review stays inactive while
the comparison grid remains usable.

Initial source loading uses `source-status`. Current page errors/retry use the composed table;
selected/baseline or review-projection failure uses `selection-status`/`selection-retry` and retries
the pair without refetching the page. Initial failure is quiet; later page failures are announced
by the table and pair failures by the parent, without duplicated announcements. Reassign even the
same source, or call a keyless `requestUpdate()`, after revision/state changes. Named presentation
updates reuse accepted records. Source/lifecycle replacement and obsolete page/pair changes revoke
old controls, callbacks and review effects. The following run-array normalization/fallback details
apply to the legacy route; columns/rubric/presentation contracts apply to both.

**Exported source query declaration:**

`EvalResultSourceQuery {
  readonly sortKey: string | null;
  readonly sortDir: 'asc' | 'desc';
}`

**Properties:**

- `runs: EvalRunResult[] = []` (attribute: false) — `EvalRunResult { id: string; label: string;
model?: string; promptVersion?: string; output: string; scores?: RubricValue; review?: RubricValue }`
  (exported here). One entry per model or prompt version being compared for a single evaluation
  example. `scores`/`review` use the same `RubricValue` shape `lr-rubric-form` itself reads and
  writes, so a `TableColumn`'s `cell()` accessor and the rubric form's own `value` binding read a
  run's fields with no conversion. Empty/blank ids and later duplicate run ids are omitted before selection, diff,
  grid, and review-event lookup. A valid-id streaming run whose `output` has not arrived yet remains
  selectable and supplies an empty output to the diff
- `columns: TableColumn<EvalRunResult>[] = []` (attribute: false) — plain pass-through to
  `lr-table.columns`, not re-derived here; malformed, empty/blank, and later duplicate column keys are omitted
- `rubricKeys: RubricKey[] = []` (attribute: false) — plain pass-through to `lr-rubric-form.keys`;
  empty/blank and later duplicate rubric keys are omitted
- `label?: string` — accessible name for the independently interactive comparison grid;
  omitted, it is the localized evaluation-runs name; an explicit empty string leaves the grid unnamed
- `selectedRunId: string | null = null` (attribute `selected-run-id`) — the run open for review and the diff's
  **new** side; null falls back to the first legacy run, or the first global current-query run
  in source mode
- `baselineRunId: string | null = null` (attribute `baseline-run-id`) — the run compared against and the
  diff's **old** side; null uses the same first-run fallback described above
- `reviewSkippable: boolean = false` (attribute `review-skippable`) — shows a Skip control on the
  review form (forwarded to `lr-rubric-form.skippable`)
- `disabled: boolean = false` (reflected) — disables the review form's controls only; the comparison
  grid stays interactive (selecting a run to inspect is not a mutation)

**Events:** `lr-run-activate` (`detail: { runId: string; run: EvalRunResult }`), `lr-review-input` (`detail: { runId:
string; value: RubricValue }`), `lr-review-validity-change` (`detail: { runId: string; valid:
boolean; errors: Record<string, string> }`), `lr-review-submit` (`detail: { runId: string; value:
RubricValue }`), `lr-review-skip` (`detail: { runId: string }`).
In source mode, `lr-sort-request` is the original cancelable table proposal with frozen
`TableSortRequestDetail { phase: 'request', sortKey, sortDir }`; `sortDir` is `'asc' | 'desc'`.
`lr-sort` is the accepted, noncancelable table commit with frozen
`TableSortCommitDetail { phase: 'commit', sortKey, sortDir }`. Preventing the request suppresses
the commit and leaves the current source sort unchanged.

**CSS parts:** `base`, `empty`, `grid`, `source-status`, `selection-status`, `selection-retry`, `diff`, `diff-view`,
`diff-labels`, `diff-label-old`, `diff-label-new`, `review`.

## `lr-eval-run`

Evaluation-batch progress view with overall progress and one disclosure per example. Inputs and
outputs may render as Markdown or code, with optional grounding and tool-trace sections.

**Properties:**

- `examples: readonly EvalExampleResult[] = []` (attribute: false) — `EvalExampleResult { id:
string; label?: string; status: AgentStatusPresentation; input: EvalContent; output:
EvalContent; grounding?: GroundingAssessment; citations?: readonly Citation[]; toolTrace?:
readonly ToolTimelineEntry[] }`
  (exported here). `AgentStatusPresentation` extends the shared **`AgentStatus` from
  `@aceshooting/lyra-ui/ai`** with optional caller presentation `{ label?, variant?, terminal?,
active? }`. `label` and `variant` customize application-defined lifecycle display, `message`
  renders as status detail, and `terminal` controls completion counting (falling back to the built-in
  `done`/`error`/`cancelled` map). This preserves the shared run-lifecycle vocabulary rather than
  inventing a parallel pass/fail enum; rubric scoring is `lr-eval-result`'s job, not this one's.
  `EvalContent { text: string; format?: EvalContentFormat; language?: string }` keeps
  each payload's rendering metadata together. `EvalContentFormat = 'markdown' | 'code'` —
  `'markdown'` (the default when unset) renders via `lr-markdown`; `'code'` uses `lr-code-block`
  and consults that payload's `language` for shiki.
  `grounding`/`citations` (both from `@aceshooting/lyra-ui/ai`) compose directly into
  `lr-grounding-summary`'s `assessment`/`citations`, and `toolTrace` directly into
  `lr-tool-timeline.entries` — no adapters. `citations` is consulted only while `grounding` is also
  set; an omitted `grounding` or empty `toolTrace` renders no such section for that example. `label`
  falls back to a localized "Example {index}" (1-based, array order). Controlled and never mutated;
  empty/blank ids and later duplicate example ids are omitted before progress, disclosure state, and correlated child
  events are derived. A valid-id streaming example whose `status`, `input`, or `output` has not
  arrived yet remains visible: status defaults to idle and either missing content payload renders
  as empty Markdown until the host replaces the collection. Assign a new array to update; mutating an array and assigning it again does not.
- `total: number | null = null` — the batch's expected total example count. `null` derives it from
  `examples.length`; set it explicitly while a batch is still streaming and the eventual total is
  already known. An explicit total below the current observed count is raised to `examples.length`,
  so progress never reports an impossible total
- `label?: string` — header label and accessible-name source; omission localizes "Evaluation run",
  and an explicit `''` is kept
- `headingLevel: LyraHeadingLevel = '4'` (attribute `heading-level`) — level of each example's
  section headings (input, output, grounding, tool trace); `'none'` drops heading semantics

**Announcements:** nothing is announced for the first render. After it, a change of an example's status
is announced politely, and `error` assertively. `running`, `done`, `error`, `cancelled`, `waiting-input`
and `waiting-approval` have their own localized sentence ("{label} started", "{label} needs input", ...);
`queued`, `collecting` and application-defined statuses announce "{label}: {status}" using the status's
localized name or its `label`; `idle` is silent.

**Events:** cancelable `lr-toggle-request` (`detail: EvalExampleToggleDetail`, the proposed state)
before a summary activation expands or collapses an example — preventing it keeps the example as is
and no `lr-example-toggle` fires; `lr-example-toggle` (`detail: EvalExampleToggleDetail` =
`{ exampleId: string; expanded: boolean }`), `lr-example-citation-select` (`detail: EvalCitationSelectDetail` = `{ exampleId:
string; citation: Citation }` — the nested `lr-grounding-summary`'s own `{ citation }` correlated
with the example it came from, so a host needn't walk the DOM), `lr-example-citation-open` (same
detail, for a citation's full-preview request), `lr-example-tool-approval-decide-request`
(`detail: EvalToolApprovalDetail` = `ToolTimelineApprovalDetail & { exampleId: string }` =
`{ invocationId: string; approved: boolean; args?: unknown; sourceKey?: string; exampleId: string
}`). The approval
event is cancelable: calling `preventDefault()` propagates the veto to the nested
`lr-tool-approval-decide-request`, preserving its pending dialog and current edited arguments while the
host resolves asynchronous validation. The component also contains and correlates other composed
child events as `lr-example-claim-select` (`{ exampleId, claim }`),
`lr-example-tool-activate` (`{ exampleId, invocationId, sourceKey? }`), and
`lr-example-tool-render-error` (`{ exampleId, invocationId, sourceKey?, toolName, error }`).
The cancelable `lr-example-tool-approval-decide-request` propagates its veto to the nested approval.

**Methods:** `finalizePendingApproval(exampleId: string): void` closes the vetoed approval of that
example's nested timeline after the host persisted it, and `revertPendingApproval(exampleId: string):
void` releases it for a retry; both are no-ops while the example is collapsed or gone.

**Registration:** an expanded example registers only the views it uses. Markdown and code follow
the input and output formats. Grounding and the tool timeline load only with their corresponding
data. If a download fails, expanded examples that need that view show `part="load-error"`
(`evaluationRunDetailsLoadError`). Other examples continue rendering. The failure is announced,
and reopening an affected example retries it. The render-limit notice is a `role="note"` and
is announced when it first appears.


**CSS parts:** `base`, `header`,
`header-label`, `progress`, `summary`, `counts`, `count`, `examples`, `example`, `example-summary`,
`example-label`, `example-status`, `example-status-message`, `input-section`, `input`, `output-section`, `output`,
`grounding-section`, `grounding-summary`, `tool-trace-section`, `tool-trace`, `section-heading`,
`live-region`, `empty`, `limit` (localized notice shown when `examples` exceeds the 500-row render
ceiling). Also `load-error` (the localized notice in an expanded example whose detail views failed to load).

## `lr-policy-summary`

A nonblank host `aria-label` names the decision list. Omit it to use the localized `policySummaryLabel`.

Read-only list of guardrail, permission, privacy, and tool-policy decisions with accessible
allow, deny, or needs-review explanations.

**Properties:** `decisions: PolicyDecision[] = []` (attribute: false) — `PolicyDecision { id: string;
category: PolicyDecisionCategory; label: string; state: PolicyDecisionState; explanation: string;
detail?: string }`, with `PolicyDecisionCategory = 'guardrail' | 'permission' | 'privacy' | 'tool'`
and `PolicyDecisionState = 'allow' | 'deny' | 'needs-review'` (all three exported here). `label` is
host-supplied data rendered as-is, never localized (a rule name, or a tool name for `category:
'tool'`). `explanation` is an **always-visible** plain-text reason — `state` is never conveyed by
color alone; it tones the badge as `allow` → success, `deny` → danger, `needs-review` → warning,
while the always-visible explanation remains plain text. `detail` is optional richer evidence
(matched rule text, policy id) revealed through
progressive disclosure. Controlled and never mutated — pass a new array to update it.
`id` is the stable decision identity; empty/blank ids and later duplicates are omitted before counts, disclosure state,
and rows are derived.

**Events:** none. Read-only and display-only: this component never mutates a decision and offers no
resolve/acknowledge action — see `lr-tool-approval-dialog`/`lr-confirm-bar` for a real approve/deny
gate.

**CSS parts:** `base`, `empty`, `summary`, `count`, `state-badge`,
`list`, `decision`, `decision-header`, `category`, `label`, `detail`, `explanation`, `limit`
(localized notice shown when `decisions` exceeds the 500-row render ceiling).

**Themeable custom properties:** `--lr-policy-summary-count-allow-color` (default
`var(--lr-color-success)`), `--lr-policy-summary-count-deny-color` (default
`var(--lr-color-danger)`) and `--lr-policy-summary-count-needs-review-color` (default
`var(--lr-color-warning)`) — the text color of each state's count in the summary strip. All three
follow the state-scoped-property convention described under `lr-span-waterfall`: inline `var()`
fallbacks rather than `:host` declarations, so each can be set on the element or on any ancestor.
They exist because `::part(count)[data-state='deny']` is invalid CSS — Shadow Parts forbids an
attribute selector after `::part()` — so retoning one state's count otherwise meant overriding the
library-wide status tokens and repainting every other surface reading them.

## `lr-tool-timeline`

If a review or result view fails to load, `part="load-error"` displays `toolTimelineLoadError`. Activating the review or reopening the details retries the download.

`disabled` prevents review actions. `lr-tool-approval-open` and `lr-tool-approval-close` identify the invocation. Decision request listeners can call `detail.waitUntil(promise)` during dispatch to defer settlement. A close event from content inside the review dialog leaves the review open.

Chronological list of agent tool/function calls composed from tool-call, result, and approval
primitives, with retry counts and sensitive-field redaction.

**Properties:**

- `entries: readonly ToolTimelineEntry[] = []` (attribute: false) — `ToolTimelineEntry` **extends
  `ToolInvocation` from `@aceshooting/lyra-ui/ai`** (`{ id: string; name: string; displayName?:
string; args: Record<string, unknown>; status: ToolStatus; result?: unknown; error?: string }`, where
  `ToolStatus = 'pending' | 'running' | 'success' | 'error' | 'denied' | 'incomplete'`) with `{ startedAt?:
number; endedAt?: number; retryCount?: number; redactedFields?: readonly string[]; needsApproval?: boolean;
approved?: boolean; sourceKey?: string; icon?: string }`. `sourceKey` identifies the owning run or
  source generation when invocation ids can be reused; every expansion, activation, renderer error,
  and approval draft is correlated by `(sourceKey, id)`. Entries with empty/blank invocation ids
  are omitted; a blank optional `sourceKey` is treated as absent. Duplicate occurrences of the same
  pair are normalized before any lookup with a deterministic first-occurrence-wins policy. `icon` is a
  literal hint forwarded to the composed tool-call chip. A foreign runtime `status` normalizes once
  to `pending` before both the timeline row and its composed chip render. `displayName` (21.1.0),
  the application's own translated tool label, is forwarded to the chip's `displayName` and names
  the entry's details disclosure (`Details for Lecture d’un fichier`); an empty, omitted or
  non-string value shows `name`. `name` still selects the result renderer, is still the `toolName`
  in `lr-tool-render-error`, and still names the tool in the approval dialog, so the reviewer
  authorizes the exact tool.
  Timestamps are epoch milliseconds; entries sort ascending by `startedAt`,
  and an entry with none sorts after every timed entry (keeping its relative position among other
  untimed ones) and renders no visible timestamp. `startedAt`+`endedAt` derive the `durationMs`
  handed to the per-entry `lr-tool-call-chip`. `retryCount: 2` means the call reached its current
  state on its third try; `0`/omitted renders no retry indicator. `redactedFields` are dotted paths
  within `args`/`result`/`error` to mask in the rendered detail view (e.g.
  `['args.apiKey', 'result.rows.0.ssn']`, or a bare `'args'`/`'result'`/`'error'` to mask a whole
  branch); an unmatched path is a no-op, never an error — and redaction is **never** applied to the
  copy of `args` handed to the approval dialog. While `needsApproval` is `true` and `approved` is
  still `undefined`, activating the entry's chip opens the shared approval dialog instead of merely
  firing the chip's own selection event. Assign a new array to update; mutating an array and assigning it again does not.
- `disabled: boolean = false` (reflected) — disables review actions across the timeline and its
  approval dialog.
- `approvalReadonly: boolean = false` (attribute `approval-readonly`, reflected) — forwarded to the
  shared approval dialog's `readonly`: withholds editing an entry's arguments before approving.
- `grouped: boolean = false` (reflected) — wraps the timeline in one initially closed disclosure. Its
  default summary words the group by its worst status (`toolCallBlockHeader*`), like a single call block.
  The summary lists distinct tool display names in chronological order with a locale-aware
  conjunction. The first status present in `error`, `denied`, `running`, `pending`, `incomplete`,
  `success` order supplies the group glyph and accessible status text. Empty timelines still show
  the empty state.
- `groupSummary?: string` (attribute `group-summary`) — overrides the generated summary text
  in grouped mode; an explicit empty string shows no summary text. The `summary` slot takes precedence over this property.
- `formatTimestamp?: (date: Date) => string` (attribute: false) — overrides the default
  `hour:minute` rendering of each entry's `startedAt`; a formatter that throws, or returns
  `null`/`undefined`, falls back to the default
- `pendingApproval: ToolTimelineApprovalPending = null` (read-only) — `'approve'` or `'deny'` while
  a listener has vetoed `lr-tool-approval-decide-request` and the timeline is holding the shared dialog for
  host persistence; otherwise `null`

**Methods:** `finalizePendingApproval(): void` closes a held dialog after the host has persisted and
applied its controlled `entries` update (it never mutates `entries` itself). `revertPendingApproval():
void` releases a held dialog after persistence fails, retaining the reviewer’s current argument edit
so they can retry. Both are no-ops when no decision is held.

Assignment retains the newest 10,000 source entries (the array end is newest) in a bounded readonly
outer snapshot. Source records and opaque `args`/`result` payloads retain identity, while a closed
descriptor-safe projection copies the display fields once per admitted array. Reassign the
collection to publish record changes; approval lookups reuse canonical identity indexes.

After first-wins duplicate canonicalization, the newest 500 unique entries are selected before
timestamp sorting. Open disclosures and the entry under approval review reserve positions within
that same 500-row budget, displacing the oldest unreserved rows. Separate localized
`[part="limit"]` notes disclose input retention and the rendered window; their counts use the
effective locale. Initial truncation stays silent; a later transition into either limit is
announced politely. Redaction is deferred until a disclosure opens and memoized while the entry's
payload and path list are unchanged. It is bounded to 100 paths, 64 levels, 10,000 visited nodes,
and 4,096 characters per path; crossing a ceiling masks the affected branch instead of exposing
data or exhausting the page.

**Events:** `lr-tool-activate` (`detail: { invocationId: string; sourceKey?: string }`) for a
non-approval entry activation and `lr-tool-render-error` (`detail: { invocationId: string;
sourceKey?: string; toolName: string; error: unknown }`) for a contained nested renderer failure.
`lr-tool-approval-open` (`detail: { invocationId: string; sourceKey?: string }`) reports an
opened approval review. `lr-tool-approval-close` adds `reason: string` to that detail when the
review closes: the review dialog's own close reason (`'approve'`, `'deny'`, `'escape'`,
`'backdrop'`, `'api'`), or `'superseded'` when another pending entry is selected for review,
`'request-invalidated'` when an `entries` update removes the reviewed entry or settles its
approval, and `'load-error'` when the approval surface fails to load. The timeline contains the raw child chip-selection, renderer-error, details, and
dialog events. `lr-tool-approval-decide-request` (`detail: ToolTimelineApprovalDetail` =
`ToolApprovalEventDetail & { args?: unknown; sourceKey?: string; waitUntil?: ApprovalWaitUntil }` =
`{ invocationId: string; approved: boolean; args?: unknown; sourceKey?: string; waitUntil?: ApprovalWaitUntil }`,
extending the shared detail from `@aceshooting/lyra-ui/ai`). `args` is present only when
`approved` is `true`, and may differ from what the entry originally proposed — the dialog's inline
edit step can hand back different arguments. A listener that only needs `{ invocationId, approved }`
can ignore it; one actually executing the tool needs it. This is a cancelable veto point:
`preventDefault()` preserves the pending approval dialog and its current inline argument edits
instead of closing/resetting them, sets `pendingApproval`, and requires the host to call
`finalizePendingApproval()` after persistence succeeds or `revertPendingApproval()` after it fails.
A host may instead resolve the decision synchronously by reassigning `entries` (with the entry's
`approved` field set) from within that same listener, without ever calling
`finalizePendingApproval()`: the entry's live state is re-checked immediately after dispatch, so
`pendingApproval` — and the shared dialog's pending presentation — is never set or left set for
an entry that no longer needs a decision.

```ts
timeline.addEventListener("lr-tool-approval-decide-request", async (event) => {
  event.preventDefault();
  try {
    await persistDecision(event.detail);
    timeline.entries = applyDecision(timeline.entries, event.detail);
    timeline.finalizePendingApproval();
  } catch {
    timeline.revertPendingApproval();
  }
});
```


**Registration:** `lr-tool-result-view` registers when the first entry's details open, and `lr-tool-approval-dialog` registers when the first entry needs approval, so timelines that never open details or review approvals do not load them; both upgrade in place.

**Slots:** `summary` supplies custom content for the grouped disclosure while retaining the
group status.

**CSS parts:** `base`,
`entry`, `entry-marker`, `entry-header`, `entry-timestamp`, `entry-body`, `entry-details`,
`entry-result`, `entry-error`, `entry-retries`, `entry-retries-count`, `entry-retries-label`,
`entry-redacted-indicator`, `entry-approval-status`, `approval-dialog`, `empty`, `limit` (input-retention
and rendered-window notices), `group` (the grouped disclosure), and `group-summary` (its glyph and
summary content, with the aggregate status in `data-status`).
Each entry's `lr-details` disclosure has a localized contextual summary naming that tool call, not a
repeated bare "Details" label. Also `load-error` (the localized fallback shown when a review or result view fails to load).

**Themeable custom properties:** `--lr-tool-timeline-gap` (default `var(--lr-space-l)`) — vertical
gap between entries; `--lr-tool-timeline-marker-size` (default `var(--lr-size-0-625rem)`) — the
per-entry timeline marker dot's size, which also sets the entry grid's leading column width;
`--lr-tool-timeline-denied-marker-color` (default `var(--lr-color-warning)`) — rail-dot color for a
`status="denied"` entry, decoupled from the pending-approval border color below so either can be
retinted independently; `--lr-tool-timeline-pending-marker-color` (default
`var(--lr-color-text-quiet)`) — rail-dot color for a `status="pending"` entry;
`--lr-tool-timeline-incomplete-marker-color` (21.1.0, default `var(--lr-color-text-quiet)`) —
rail-dot color for a `status="incomplete"` entry, independent of the pending one;
`--lr-tool-timeline-pending-approval-border-color` (default
`var(--lr-color-warning)`) — color of the entry body's leading border while that entry's
`data-pending-approval` is `"true"`.

**Additional API surface:**

- `--lr-tool-timeline-running-marker-color` — Running rail dot. Default: `var(--lr-color-brand)`.
- `--lr-tool-timeline-success-marker-color` — Success rail dot. Default: `var(--lr-color-success)`.
- `--lr-tool-timeline-error-marker-color` — Error rail dot. Default: `var(--lr-color-danger)`.
- `--lr-tool-timeline-approved-bg` — Approved badge background. Default: `var(--lr-color-success-quiet)`.
- `--lr-tool-timeline-approved-color` — Approved badge foreground. Default: `var(--lr-color-success)`.
- `--lr-tool-timeline-denied-bg` — Denied badge background. Default: `var(--lr-color-danger-quiet)`.
- `--lr-tool-timeline-denied-color` — Denied badge foreground. Default: `var(--lr-color-danger)`.
- `--lr-tool-timeline-error-color` — Expanded error text. Default: `var(--lr-color-danger)`.

## `lr-agent-eval-dashboard`

Controlled evaluation overview with metric cards, a dependency-free trend chart, and run-status
history. It never launches or scores evaluations.

The run history shares one Tab stop. ArrowUp, ArrowDown, Home and End move between runs.

**Properties:** `metrics: AgentEvaluationMetric[] = []` (attribute: false), where each metric is
`{ id, label, value, format?: 'number' | 'percent' | 'milliseconds' | 'currency' }`; `currency:
string = 'USD'` is the ISO 4217 code used by currency-formatted metrics (invalid codes safely fall
back to USD). `runs:
AgentEvaluationDashboardRun[] = []` (attribute: false), where each run is `{ id, label, status:
AgentStatusValue, metrics?: Record<string, number> }`. `AgentStatusValue` accepts either a compact
`AgentStatusKind` string or an `AgentStatusPresentation` object (`{ kind, message?, label?,
variant?, terminal?, active? }`), preserving explicit caller labels/messages and badge variants.
`metricId: string | null = null` (attribute `metric-id`) — `null`, `''` and an unmatched id select the first valid metric.
A non-empty unmatched id also shows the localized `metric-unavailable` note until the id matches
or is cleared. `label?: string` — omission localizes the heading while an
explicit empty string renders no heading/name; `withoutChart: boolean = false` (attribute
`without-chart`, reflected) suppresses the metric trend chart; `chartHeight: string =
'220px'` (attribute `chart-height`); `maxRenderedRuns: number = 100` (attribute `max-rendered-runs`, clamped to 1–500) bounds
both the run list and the chart projection.
Supply runs newest-first: when the list exceeds that window, `[part="limit"]` explains that the
displayed rows and chart show only the most recent runs.
Empty metric/run ids are omitted and later duplicates use deterministic first-occurrence-wins
normalization before cards, selectors, chart series, row lookup, and emitted events are derived.
At most the first 100 metrics render as cards (plus the active metric's card when it sits later);
`[part="metrics-limit"]` then notes that only the first 100 are shown.

**Events:** `lr-metric-change-request` (`{ metricId }`, emitted when a metric selector is activated; the host decides whether to change `metricId`), and
`lr-run-activate` (`{ runId, run }`).

**Heading, events and window:** `headingLevel: LyraHeadingLevel = '2'` (attribute `heading-level`) sets the title level, with the run history heading one level below (`'none'` drops heading semantics); an empty `label` renders no title. `lr-metric-change-request` (`detail: { metricId }`) is the request. `format: 'milliseconds'` metrics render as a localized short duration (`850ms`, `1.2s`). `max-rendered-runs` keeps the first N runs in input order, so pass newest-first history to chart the latest runs.

**CSS parts:** `base`, `heading`, `metrics`, `metric`, `chart`, `runs`, `runs-heading`, `run`,
`run-label`, `run-meta`, `run-status`, `run-status-message`, `metric-unavailable`, `limit` (shown when run history exceeds
`maxRenderedRuns`), `metrics-limit` (shown when more than 100 metrics are supplied), `empty`.

**Additional API surface:**

- `--lr-agent-eval-dashboard-active-border-color` — Active metric border. Default: `var(--lr-color-brand)`.
- `--lr-agent-eval-dashboard-active-bg` — Active metric background, and the base its hover/press mixes from. Default: `var(--lr-color-brand-quiet)`.

## `lr-approval-queue`

The title defaults to heading level 2. Set `heading-level` to 1–6 or `none` to control its place in the outline.

`disabled` prevents review actions. `lr-approval-open` and `lr-approval-close` identify the invocation. Decision request listeners can call `detail.waitUntil(promise)` during dispatch to defer settlement. A close event from content inside the review dialog leaves the review open.

Keyboard-accessible queue of pending tool calls backed by one reusable `lr-tool-approval-dialog`,
which the default entry registers the first time a request opens;
`updateComplete` waits for that registration and the child's first render.
The host executes tools and persists decisions. The queue reports the outcome through
`lr-approval-close` and contains the nested dialog’s `lr-decision-settled` event.

**Properties:** `requests: ToolApprovalRequest[] = []` (attribute: false), where each request is
`{ id, toolName, args, status?: 'pending' | 'approved' | 'denied' }`;
`selectedInvocationId: string | null = null` (attribute `selected-invocation-id`);
`open: boolean = false`; `readonly: boolean = false` withholds argument editing in the nested
approval dialog; `label?: string` — omission localizes the
heading while an explicit empty string hides the visible heading (the `<section>` keeps the localized
accessible name unless host `aria-label=""` is set). Later duplicate request
ids and empty/blank ids are omitted before count, selection, dialog lookup, or decision events are
derived.

**Events:** `lr-approval-select` and `lr-approval-open` (each `{ invocationId }`),
`lr-approval-decision-request` (`{ invocationId, approved, args?, waitUntil? }`), and `lr-approval-close`
(`{ invocationId, reason }`).
`lr-approval-decision-request` is cancelable; calling `preventDefault()` vetoes the nested approve/deny
request and keeps the decision dialog pending.
The selection, open, and close events are non-cancelable notifications.

**Settling a vetoed decision:** `pendingApproval` (read-only, `'approve' | 'deny' | null`) is the
held decision; after persisting it call `finalizePendingApproval()` (or resolve the request), after a
failure `revertPendingApproval()` to retry in the same dialog.

Resolved rows (`approved`/`denied`) are never actionable. Replacing `requests` reconciles stale
selection and dialog state before another activation can use it; a request that disappears or is
resolved while open closes the dialog, and reentrant host updates during selection cannot reopen a
stale request. An open request with unchanged arguments keeps its draft and pending decision across
new arrays. A resolved decision is announced once, and focus lost with it moves to the next pending row
(else the `count` part). A held decision that its `waitUntil()` promise rejected, that was reverted, or
whose review the host closed or deselected is not announced when the request resolves later. Newly arriving pending requests (after the first render) announce the
updated `approvalQueuePendingCount` politely. Rows are keyed by request id.


**CSS parts:** `base`, `heading-row`, `heading`, `count`, `list`, `request`, `request-info`,
`tool-name`, `request-id`, `status`, `empty`, `limit` (localized notice shown when `requests`
exceeds the 500-row render ceiling). The `[part='request']` row matching
`selectedInvocationId`
carries both `data-selected="true"` (the styling hook) and `aria-current="true"` (the semantic
state), so the selection is announced, not merely painted. Other request rows explicitly render
`data-selected="false"` and `aria-current="false"`.

**Additional API surface:**

- `--lr-approval-queue-selected-border-color` — Selected request border. Default: `var(--lr-color-brand)`.

**Heading level:** `headingLevel` (attribute `heading-level`, default `'2'`) sets the outline level of the title; `'none'` preserves its text without a heading role.

**Pointer-state tokens:** `--lr-approval-queue-row-hover-bg` (default `var(--lr-color-surface-raised)`), `--lr-approval-queue-row-active-bg`.

## `lr-mcp-app`

The loading message overlays the frame. Set `--lr-mcp-app-frame-height` to override the negotiated frame height.

Sandbox host for executable MCP App-style resources. Inline documents run in a unique-origin iframe
with a trusted CSP meta placed before every caller-controlled HTML token; comment and script-text
head decoys therefore cannot bypass the policy. Remote documents accept only relative or HTTP(S)
URLs and use a fixed `no-referrer` policy; active-document `data:` and `blob:` URLs are rejected.
The frame can only request tool calls, messages, navigation, logs, and clamped resizing through
typed events. Browser API permissions are denied unless explicitly enabled in `resource.permissions`.

The default `protocol="legacy"` uses Lyra's existing nonce/port envelope. Set
`protocol="mcp-apps"` for the supported JSON-RPC host subset of the
[MCP Apps 2026-01-26 protocol](https://github.com/modelcontextprotocol/ext-apps/blob/v2.0.3/specification/2026-01-26/apps.mdx).
The wire contract is pinned against the public `@modelcontextprotocol/ext-apps` 2.0.3 types.
An SDK-built interoperability fixture exercises initialization, tools, resources, context, text messages,
links, inline display fallback, cancellation, error responses and teardown with `App` from the pinned
SDK. This is a bounded host implementation, not a claim of full MCP Apps conformance: server
connections and discovery execution belong to the embedding application; sampling, downloads,
fullscreen/PiP presentation and host calls into app-exposed tools are unsupported. Unsupported
optional host capabilities are omitted from the initialization result, even if untyped input offers
them; their incoming requests fail with method-not-found and do not dispatch host work. App-exposed
tools use the separate app capability direction: advertising them does not grant server-tool access,
and this host does not discover or invoke them.

**Official protocol mode:**

- `hostCapabilities: McpAppHostCapabilities = {}` (attribute: false) is a clone-owned grant snapshot.
  Supported grants are `serverTools: {}`, `serverResources: {}`, `openLinks: {}`, `logging: {}`,
  `message: { text: {} }`, and
  `updateModelContext: { text?: {}, structuredContent?: {} }`. Unadvertised methods return JSON-RPC
  method-not-found. Changing capabilities or protocol remounts the app and cancels pending work.
- The app sends `ui/initialize`; the host returns the pinned revision, host identity, supported
  capabilities, locale and inline display context. The app's `ui/notifications/initialized`
  notification emits `lr-mcp-initialized` with `{ uri, frameGeneration }`. Host notifications are
  rejected before that point; `lr-mcp-ready` alone only reports frame load.
- `lr-mcp-request` carries `{ requestId, requestToken, method, params, frameGeneration, signal }` for `tools/call`,
  `tools/list`, `resources/list`, `resources/templates/list`, `resources/read`, `ui/message`,
  `ui/open-link`, and `ui/update-model-context`. IDs retain their string
  or numeric type, including `0`. The host authorizes and executes each request. Links must be
  absolute HTTP(S) or mailto; message content supports text blocks only. Resource methods delegate
  authorization and actual server reads to the host listener; they never fetch on their own.
- `ui/request-display-mode` accepts the standard mode vocabulary and returns `{ mode: "inline" }`,
  the only display mode advertised by this host, including when the app requests fullscreen or PiP.
- `postMcpResponse(requestId, options): boolean` requires `{ frameGeneration, requestToken, result }` or
  `{ frameGeneration, requestToken, error: { code, message, data? } }`. Results are objects. Unknown, duplicate,
  cancelled, timed-out and stale replies return `false`. Each event has a fresh opaque `requestToken`;
  return it unchanged so a late reply cannot answer a newer request that reuses the same wire ID.
  No external action is automatic.
- `postMcpNotification(method, params, frameGeneration): boolean` supports
  `ui/notifications/tool-input`, `tool-input-partial`, `tool-result`, `tool-cancelled` and
  `host-context-changed` under that same prefix. Keep the initialized event's generation for
  asynchronous deliveries. `postHostContext()` sends a context-changed notification in this mode.
- `teardownApp(): Promise<boolean>` sends `ui/resource-teardown` and waits at most one second for
  acknowledgement. Await it before removing the resource when graceful cleanup is needed. The
  session closes regardless of acknowledgement. Abrupt removal closes immediately.
- Each pending request has a 30-second deadline; cancellation, timeout and teardown abort its
  `signal`. There are at most 64 pending requests; messages are bounded to 10,000 values, 32 nesting
  levels and 1,048,576 UTF-16 code units across keys and strings. This bounds processing and retained requests, not the
  browser's initial structured-clone allocation. Optional undefined object members are omitted
  during bounded JSON normalization; sparse/undefined arrays, cyclic values and accessors are rejected.

In official mode, inline resources can load external JavaScript and stylesheets only from the
HTTP(S) origins explicitly granted in `resource.csp.resourceDomains`. The embedding host must vet
those origins before assigning the resource; server-provided metadata is not itself authorization.
Empty, malformed and unmatched origins do not enable external assets. This adds no evaluation,
blob-script or wildcard allowances. Legacy mode keeps script and stylesheet execution inline-only,
even when its resource domains permit images, fonts or media. Remote `src` resources still follow
the remote server's own CSP rather than receiving an injected policy.

The official app runs in an inner opaque-origin iframe within a trusted outer sandbox proxy.
The trusted proxy enforces an ancestor CSP: inline app navigation is limited to the explicitly
approved `frameDomains` (none by default), including redirects. For remote `src`, the ancestor
permits only its initial HTTP(S) origin. This blocks unapproved destinations before a network
request is sent; the inner document cannot remove or relax the ancestor policy. Inline srcdoc
frames inherit the approved policy, including any approved nested-frame origins.
The app uses standard parent-window JSON-RPC messages; the proxy checks the app window and opaque
origin and relays through the host's document-bound message port. Loaded inner-frame navigation
closes that relay and remounts the sandbox. Treat all app documents and navigations as untrusted;
window transport does not authenticate a document during the interval before a permitted navigation
loads. The origin allowlist constrains that interval but does not prove document identity. Do not deliver credentials or secrets as host context or tool data.

```ts
element.protocol = "mcp-apps";
element.hostCapabilities = { serverTools: {} };
element.addEventListener("lr-mcp-request", async event => {
  const { requestId, requestToken, method, params, frameGeneration, signal } = event.detail;
  if (method !== "tools/call") {
    element.postMcpResponse(requestId, {
      frameGeneration, requestToken, error: { code: -32601, message: "Unsupported method" }
    });
    return;
  }
  const result = await callAuthorizedTool(params, { signal });
  element.postMcpResponse(requestId, { frameGeneration, requestToken, result });
});
```

**Properties:**

- `resource: McpAppResource | null = null` (attribute: false) — a non-empty logical `uri` plus
  exactly one executable source: `{ uri, html, src?: never, csp?, ... }` for inline content or
  `{ uri, src, html?: never, csp?: never, ... }` for a relative/HTTP(S) document URL (a remote
  document follows its own server's CSP). Shared optional fields are `title`, `permissions`, and
  `metadata`. Runtime validation enforces the non-empty identity, exact-one-source invariant, and
  remote URL scheme even for untyped JavaScript callers. CSP domain arrays accept HTTP(S) origins
  with a plain DNS or IP host only. The resource and nested CSP arrays are clone-owned, bounded,
  and frozen; reassign a new resource record after changes (an equal record keeps the frame).
  Permissions are optional booleans for camera, microphone, geolocation, clipboard read, and
  clipboard write.
- `height: number | string = 320`, `maxHeight: number | string = 800` (attribute `max-height`) —
  requested and maximum frame heights: a number of pixels, or a CSS length in `px`, `rem`, `em`,
  `vw` or `vh` (resolved when set; a numeric attribute stays a number). Runtime values and resize
  requests clamp to 120–10,000 pixels; an unresolvable length uses the default.
- `label: string = ''`; `accessibleLabel: string | null = null` (attribute `aria-label`). A present
  host `aria-label` stays on the custom-element host as its overall name instead of being cloned
  inward. The iframe title uses `label`, then resource title, then the localized fallback; an
  explicitly empty host label does not suppress those fallbacks, so the executable frame remains
  named. A direct non-empty `accessibleLabel` property value names the frame when no host attribute
  is present.

**Methods:** `postHostContext(context: unknown): void` posts host state into the active frame;
`postToolResult(requestId: string, options: McpAppToolResultOptions): void` resolves a prior tool
request with exactly one of `{ frameGeneration, result }` or `{ frameGeneration, error }`. Missing,
stale, or ambiguous correlation fails closed. Both methods are no-ops before a frame exists.

In legacy mode, the initial `host-context` message includes a document-bound nonce and transfers a `MessagePort` to
the executable document; that port is the only channel (window messages are ignored). A same-frame
navigation closes the port, invalidates the nonce and generation, and mounts a fresh sandbox before
host data can be delivered.

**Exported types:** `McpAppResource`, `McpAppCsp`, `McpAppPermissions`,
`McpAppToolCallDetail`, `McpAppToolResultOptions`, `McpAppProtocol`, `McpAppHostCapabilities`,
`McpAppRequestId`, `McpAppRequestMethod`, `McpAppRequestDetail`, `McpAppResponseOptions`,
`McpAppNotificationMethod`, and `LyraMcpAppEventMap`.

**Events:** `lr-mcp-ready` (`{ uri }`), `lr-mcp-initialized` (`{ uri, frameGeneration }`),
`lr-mcp-request` (`{ requestId, requestToken, method, params, frameGeneration, signal }`), `lr-mcp-tool-call`
(`{ requestId?, name, args, frameGeneration }`), `lr-mcp-send-message` (`{ message }`),
`lr-mcp-open-link` (`{ href }`, an absolute http(s) or mailto URL), `lr-mcp-log`
(`{ level, value }`), and `lr-mcp-resize` (`{ height }`). These are host-authorized requests; the
component does not execute tools, send messages, or navigate itself.

Changing `resource` to a different document, adopting the host into another document, or
reconnecting it mounts a fresh iframe/window generation; messages from the prior `contentWindow` are ignored even when two
opaque-origin inline documents otherwise look alike.

The host-to-frame direction is correlated the same way. `lr-mcp-tool-call`'s
`detail.frameGeneration` is an opaque id for the frame generation that raised the request; passing
it in `postToolResult()`'s required options makes the component drop a reply whose generation no
longer matches the mounted frame. That matters because a tool call is inherently asynchronous — the
host does real work before replying, and a conversation UI can replace or reconnect `resource` on
the same element meanwhile. An uncorrelated reply would otherwise reach a completely unrelated app.

```ts
element.addEventListener("lr-mcp-tool-call", async (event) => {
  const { requestId, name, args, frameGeneration } = event.detail;
  if (!requestId) return;
  const result = await runTool(name, args);
  element.postToolResult(requestId, { frameGeneration, result });
});
```

Changing only `height`/`maxHeight` updates frame geometry without returning an already-ready frame
to its loading state. The initial host context reports `effectiveLocale`, so inherited/document
locale and per-element locale overrides follow the same precedence as the rest of Lyra UI.

Loading and unavailable messages remain ordinary visible text. After the initial baseline, adding
or replacing a valid resource announces the localized loading state through the shared polite
light-DOM sink; changing from an available resource to no resource announces unavailability through
the shared assertive sink. Initial and reconnect renders stay silent.

**CSS parts:** `base`, `frame`, `loading`, `error`.

**Slots:** none. **Optional peer deps:** none.

```ts
import "@aceshooting/lyra-ui/components/lr-mcp-app.js";
```

## `lr-prompt-studio`

Prompt-development workbench for ordered role messages, `{{variable}}` substitution, saved
versions, resolved preview, and save/run intents. Message and variable edits emit a cancelable
`lr-change-request` proposal carrying their complete next state before updating the component's current
arrays. Synchronous host replacement of either array takes precedence over the proposal, and
recursive change requests are ignored. Persistence and execution remain host-owned.

Variable values resolve recursively; undefined and cyclic placeholders remain literal within preview
bounds. Each preview projection permits at most 64 nested variable resolutions, 10,000 placeholder
substitutions, and 1,048,576 UTF-16 code units each of aggregate resolved message output and
aggregate memoized intermediate text. Limits are checked before constructing oversized text.
Exceeding a limit replaces the resolved preview with a localized visible fallback; raw messages,
variables, editing and save/run payloads are unchanged.

**Properties:** `messages: readonly PromptStudioMessage[] = []` and
`variables: readonly PromptStudioVariable[] = []` are property-only editor state: user edits emit a
cancelable `lr-change-request` before updating the current arrays, while the host remains responsible for
persistence.
`versions: readonly PromptStudioVersion[] = []` is a property-only host-controlled input;
empty/blank message and version ids are omitted and later duplicates use deterministic first-wins
identity before rendering, editing, focus, selection, and events;
runtime `null`/non-array values for any of the three not-yet-loaded collections render as empty;
`selectedVersionId: string | null = null` (attribute `selected-version-id`); `label?: string` (accessible region name, `''` used verbatim; omission uses the heading);
`heading?: string` — visible toolbar heading, falling back to the localized Prompt Studio
label when omitted (an explicit `''` is kept); `headingLevel: LyraHeadingLevel = 'none'` (attribute `heading-level`) — its semantic
level (`none`, the default, keeps the visual heading text without heading semantics; `1`–`6` render that heading level);
`running: boolean = false`, `disabled: boolean = false`, and `reorderable: boolean = false`
(all reflected). `reorderable` adds native move-up/move-down controls for each message. A move first
emits a cancelable request, so a host can veto it while persisting the proposed order and later
assign the accepted `messages` array. Native prose-editing assistance is forwarded to every message
textarea and variable input through `spellcheck: boolean = true`, `autocapitalize: string = ''`,
and `autoCorrect: string = ''` (attribute `autocorrect`); `wrap: PromptStudioWrap = 'soft'` applies
to message textareas only.

**Exported types:** `PromptStudioRole = ChatMessageRole | 'tool'`, where the shared
`ChatMessageRole` is `'system' | 'user' | 'assistant'`;
`PromptStudioMessage = { id, role, content, name? }`; `PromptStudioVariable = { name, value,
description? }`; `PromptStudioVersion = { id: string; label: string; messages:
readonly PromptStudioMessage[]; variables?: readonly PromptStudioVariable[]; createdAt?: string }`; and
`PromptStudioState = { messages, variables }`; `PromptStudioWrap = 'hard' | 'soft' | 'off'`; and
`PromptStudioMessageReorderDetail = { messages, messageId, fromIndex, toIndex }`.

**Events:** cancelable `lr-change-request` (`{ messages, variables }`, the complete proposed next state,
fired before it is applied — prevent it to keep the current state unchanged), noncancelable
`lr-change` with the accepted complete state after both arrays have been updated, `lr-run`, `lr-save`
(both carry complete messages/variables); `lr-version-select` (`{ version }`); and cancelable
`lr-message-reorder-request` (`{ messages, messageId, fromIndex, toIndex }`) before an accepted move
updates the component and emits `lr-change`. Prevent `lr-message-reorder-request` to keep the
current order; the listener may persist `detail.messages` and assign it back when ready. Once the
move request is accepted, the general `lr-change-request` follows by design, so a single handler can
validate every edit including reorders; only its acceptance updates the arrays and emits `lr-change`. Plus `focus` and
`blur` (no detail), re-dispatched
from the host — bubbling and composed — whenever a message role selector, a message textarea, or a variable input gains or
loses focus. They exist because the native `focus`/`blur` events neither bubble nor cross the shadow
boundary, so without the re-dispatch an
`editor.addEventListener('focus', …)` would never fire at all. They are re-dispatches of real
focus movement, not a synthetic host-level focus signal: moving between two fields inside the
studio emits a `blur` and then a `focus`.

**Headings and malformed rows:** `heading-level` defaults to `none`; `heading` is used verbatim including `''` (omission localizes “Prompt studio”), and the Variables and Preview titles sit one level below `heading-level` (no heading semantics under `none`). A `null` variable row, or one without a string `name`/`value`, is skipped instead of blanking the studio.

Workspace inputs follow the shared collection ceiling of 10,000 entries per array and 50,000
values per assignment. When messages, variables and versions total more than 500 admitted rows,
`size-notice` shows a localized performance advisory. Every admitted row remains available, and
save and run events still carry the workspace in full.

**CSS parts:** `base`, `toolbar`, `editor`, `size-notice`, `messages`, `message`, `message-role`,
`message-content`, `message-actions`, `move-message-up`, `move-message-down`, `remove-message`,
`add-message`, `variables`, `variable`, `versions`, `version`, `preview`, `save`, `run`.

Each `message-content` textarea deliberately keeps native vertical resizing. Prompt Studio exposes
neither a configurable `resize` surface nor auto-grow behavior; use a dedicated editor when either
is required.

Each message's role select and content editor has a localized contextual accessible name containing
its one-based message index and purpose (plus the current role for content), so repeated controls do
not collapse to indistinguishable generic names.
The remove button is named `promptStudioRemoveMessageNumbered` (`Remove message {index}`) while
several messages exist and `promptStudioRemoveMessage` for a single message.

**Slots:** none. **Optional peer deps:** none.

```ts
import "@aceshooting/lyra-ui/components/lr-prompt-studio.js";
```

**Additional API surface:**

- `--lr-prompt-studio-field-hover-border-color` — Enabled field hover border. Default: `var(--lr-color-brand)`.
- `--lr-prompt-studio-version-selected-border-color` — Selected version border. Default: `var(--lr-color-brand)`.
- `--lr-prompt-studio-version-selected-bg` — Selected version background. Default: `var(--lr-color-brand-quiet)`.
- `--lr-prompt-studio-version-selected-color` — Selected version foreground. Default: `var(--lr-color-text)`.
- `--lr-prompt-studio-version-selected-hover-bg` — Selected version hover background. Unset, mixes from `--lr-prompt-studio-version-selected-bg` (its own default shown). Default: `color-mix(in oklab, var(--lr-color-brand-quiet), var(--lr-color-mix-partner) var(--lr-color-mix-hover))`.

## `lr-json-schema-viewer`

Recursive JSON Schema inspector with property/branch selection, required and constraint display,
validation issues, `$ref` visibility, composition branches, cycle protection, and a depth ceiling.
It intentionally does not fetch remote references or validate values.

**Properties:** clone-owned, bounded, frozen `schema: JsonSchemaNode | null = null` and
`issues: readonly SchemaValidationIssue[] = []` (attribute: false); reassign a new schema record or
issue array after changes. `selectedPath: string | null = null` (attribute `selected-path`) —
`null` means no selection, while the empty string is the valid JSON Pointer for the schema root;
`maxDepth: number = 20` (attribute `max-depth`, clamped to 100); `label: string = ''` (the
region's accessible name; no visible heading, so an empty value falls back to the localized default).

**Exported types:** `JsonSchemaNode` covers `$ref`, type/title/description, properties/items,
readonly required/enum/examples and oneOf/anyOf/allOf collections, and const/default while preserving unknown schema
keywords. `SchemaValidationIssue = { path: string; message: string; severity?: 'error' | 'warning'
| 'info' }`. At runtime, a Swagger-style boolean or string `required` keyword is treated as no
JSON-Schema required-property list instead of rejecting the entire tree.

**Events:** `lr-schema-select` (`{ schemaPath, schema }`, with an RFC 6901-style JSON Pointer).

**Keyboard:** the tree is one tab stop; ArrowUp/ArrowDown and Home/End move between node triggers.

**CSS parts:** `base`, `tree`, `node`, `node-selected`, `node-trigger`, `name`, `type`, `required`,
`description`, `constraints`, `issue`, `limit`, `issue-limit`, `empty`. `issue-limit` is the
localized resource-ceiling status shown when caller-supplied validation issues exceed the rendered
issue cap.

Each issue also begins with visually hidden localized severity text (`Error:`, `Warning:`, `Note:`) and a distinct border style, so severity never depends on colour alone. `[part='issue']` carries `data-severity` and each severity has its own styling: `error` reads the
danger tokens, `warning` the warning tokens, and `info` its own pair —
`--lr-json-schema-viewer-info-border-color` (default `var(--lr-color-brand)`) and
`--lr-json-schema-viewer-info-bg` (default `var(--lr-color-brand-quiet)`). Brand rather than a dedicated info palette because this
library has no `--lr-color-info-*` token, so an `info` issue stays distinguishable from an `error`. Both are inline `var()` fallbacks at their point of use,
so either can be set on the element or on any ancestor — `::part(issue)[data-severity='info']` is
invalid CSS, so this is the only way to recolor one severity without touching the others.

**Themeable custom properties:** `--lr-json-schema-viewer-max-indent` (default
`var(--lr-size-12rem)`) caps visual nesting indentation while preserving complete JSON Pointer paths;
`--lr-json-schema-viewer-info-border-color`, `--lr-json-schema-viewer-info-bg` (see above), and the
selected/error/warning hooks listed under Additional API surface below; otherwise shared tokens only.

Rendering is capped independently at 500 schema nodes and 500 validation issues; `limit` and
`issue-limit` show their respective truncation as ordinary, non-live status text. When `selectedPath`
resolves beyond the 500-node ceiling, that node and its resolvable ancestor chain reserve positions
inside the cap ahead of ordinary traversal order, so the controlled selection remains visible. Newly
reaching or changing either ceiling after the initial baseline appends the localized message to the
shared polite light-DOM announcement sink; initial and reconnect renders stay silent. Issues are
indexed by path once before recursive rendering instead of rescanning the full input for every node.
Cycles stop at the repeated node rather than recursing. **Slots:** none. **Optional peer deps:** none.

```ts
import '@aceshooting/lyra-ui/components/lr-json-schema-viewer.js';
```

**Additional API surface:**

- `part="limit"` — Resource-ceiling status shown when additional nodes are omitted.
- `part="issue-limit"` — Resource-ceiling status shown when additional validation issues are omitted.
- `--lr-json-schema-viewer-selected-border-color` — Selected node branch. Default: `var(--lr-color-brand)`.
- `--lr-json-schema-viewer-selected-bg` — Selected trigger fill and base color for its hover and press states. Default: `var(--lr-color-brand-quiet)`.
- `--lr-json-schema-viewer-error-border-color` — Error issue border. Default: `var(--lr-color-danger)`.
- `--lr-json-schema-viewer-error-bg` — Error issue background. Default: `var(--lr-color-danger-quiet)`.
- `--lr-json-schema-viewer-warning-border-color` — Warning issue border. Default: `var(--lr-color-warning)`.
- `--lr-json-schema-viewer-warning-bg` — Warning issue background. Default: `var(--lr-color-warning-quiet)`.

## `lr-subagent-panel`

Controlled nested-agent hierarchy with lifecycle badges, task/model context, guarded progress,
selection, cancel, and retry intents. `SubagentRun.parentId` creates nesting; cycles and orphan
parents remain renderable instead of recursing forever.

Arrow keys navigate the tree from a row or its main trigger. Cancel and Retry keep native
button keyboard behavior. The displayed truncation notice has the `note` role.

**Properties:** `runs: readonly SubagentRun[] = []` (attribute: false);
`selectedRunId: string | null = null` (attribute `selected-run-id`); `label?: string` — an
accessible-name override for the tree or navigation list, where omission reads back `undefined` and
localizes the default while any supplied string, including `''`, renders verbatim; `size: LyraSize
= 'm'` (reflected) — density on the shared size scale: `s` (and the smaller `xs`/`2xs`) tightens
run-row padding/gaps and shrinks the task/model text, the same density convention
`lr-task-list`/`lr-stack-trace`/`lr-thinking-panel`/`lr-terminal` already pair with `frame`; purely a
density knob, since each run's own border stays, so reach for `frame="plain"` to drop the chrome
entirely. `frame: LyraFrame = 'card'` (reflected) — container treatment for each run
row, in the library-wide `frame` vocabulary (`'card' | 'plain'`). `'card'` keeps each run's own
border/radius; `'plain'` drops it, for a transcript or message-bubble context that already draws its
own border around a nested `<lr-subagent-panel>` and would otherwise double it.
`SubagentRun = { id: string; parentId?: string; label: string; status: AgentStatusKind; task?:
string; model?: string; readonly progressRatio?: number; startedAt?: number; endedAt?: number;
metadata?: Record<string, unknown> }`. `progressRatio` represents completion from `0` to `1`,
inclusive.
Empty/blank run ids are omitted and later duplicate ids are ignored before hierarchy, focus,
counts, selection, and events.

**Events:** `lr-run-activate` (`{ runId, run }`), `lr-run-cancel` (`{ runId }`), and
`lr-run-retry` (`{ runId, attempt }`; `attempt` counts requests for that displayed run,
starting at 1. Removing a run from the displayed set resets its counter). Cancel and Retry check that the rendered run still exists and allows
that action before emitting.

**Keyboard, selection and events:** the tree has one tab stop: only the focused row's trigger, cancel and retry buttons are tabbable, and ArrowRight/ArrowLeft move to the first child / parent (swapped under RTL) beside ArrowUp/Down, Home/End and Enter/Space. The selected run is `aria-selected` on its tree item (the trigger no longer carries `aria-pressed`), and a selection made after mount is reserved inside the 500-row cap. `lr-run-cancel` (`detail: { runId }`) is the cancellation request. Unknown status kinds render title-cased.

**CSS parts:** `base`, `list`, `run`, `run-selected`, `run-row`, `run-trigger`, `label`, `status`,
`task`, `model`, `progress`, `actions`, `cancel`, `retry`, `limit`, `empty`, `run-link`, `detail`.

At most 500 runs render, and visual indentation is capped at 12 levels while ARIA hierarchy keeps
the logical depth. When `selectedRunId` names a run beyond the 500-run ceiling, that run and its
resolvable ancestor chain reserve positions inside the cap ahead of ordinary array order, so the
controlled selection remains visible. The visible `limit` text is ordinary and non-live; newly
reaching or changing the run ceiling after the initial baseline appends the localized message to the
shared polite light-DOM announcement sink, while initial and reconnect renders stay silent. The
roving treeitem accepts
Enter/Space as well as pointer activation for `lr-run-activate`; cancel/retry action names include the
run label so repeated row actions remain distinguishable to assistive technology. Progress is finite
and clamped. **Slots:** none.
**Optional peer deps:** none.

`navigationRuns: readonly SubagentNavigationRun[] | null = null` is a property-only input.
An array switches the panel to nested-list navigation, including `[]` for the empty state.
Assign `null` to return to the `runs` tree.

`SubagentNavigationRun` has `id: string`, `label: string`, and optional `parentId`, `task`,
`model`, `detail`, `href`, `target`, and `rel` strings, `status: AgentStatusKind`, and
`progressRatio: number`. A usable `href` renders a native link (`run-link`) with the run's visible
label. Omitted or rejected URLs render structural rows. Set the property-only
`navigationDetailRenderer: ((run: SubagentNavigationRun) => TemplateResult | undefined) | undefined`
to render inline content inside the row's `detail` part. An omitted renderer or an `undefined` return
uses the run's plain `detail` text. Links support normal browser link interactions and apply the
library's guarded `rel` when `target` is set. A matching `selectedRunId` sets `aria-current="page"`
on a linked row's link and `aria-current="true"` on a structural row's list item.
The application controls `selectedRunId` from its current route. Navigation uses the links'
native tab order and emits no run activation, cancellation, or retry events.

```ts
import '@aceshooting/lyra-ui/components/lr-subagent-panel.js';
import type { SubagentNavigationRun } from '@aceshooting/lyra-ui/components/lr-subagent-panel.js';
import { html } from 'lit';

const navigationRuns: readonly SubagentNavigationRun[] = [
  { id: 'report', label: 'Report preparation' },
  { id: 'research', parentId: 'report', label: 'Research', href: '/runs/research', detail: '12 sources' },
  { id: 'review', parentId: 'report', label: 'Review', href: '/runs/review', status: 'running' },
];

const panel = html`
  <lr-subagent-panel
    label="Report runs"
    selected-run-id="research"
    .navigationRuns=${navigationRuns}
  ></lr-subagent-panel>
`;
```

**Additional API surface:**

- `part="limit"` — Resource-ceiling status shown when additional runs are omitted.
- `--lr-subagent-panel-selected-border-color` — Selected run border; under `frame="plain"` it paints the
  selected row's inline-start rule instead. Default: `var(--lr-color-brand)`.
- `--lr-subagent-panel-progress-track` — Progress track. Default: `var(--lr-color-border)`.
- `--lr-subagent-panel-progress-fill` — Progress fill. Default: `var(--lr-color-brand)`.
- `--lr-subagent-panel-compact-trigger-padding` — `[part="run-trigger"]` padding while `size` is
  `s` or smaller. Default: `var(--lr-space-2xs) var(--lr-space-s)`.
- `--lr-subagent-panel-compact-trigger-gap` — Gap between `[part="run-trigger"]`'s
  label/status/task/model/progress at that size. Default: `var(--lr-space-2xs)`.
- `--lr-subagent-panel-compact-font-size` — `[part="task"]`/`[part="model"]` font size at that
  size. Default: `var(--lr-font-size-2xs)`.
- `--lr-subagent-panel-compact-action-padding` — `[part="cancel"]`/`[part="retry"]` padding at that
  size. Default: `var(--lr-space-2xs)`.
- `--lr-subagent-panel-bg` — Resting fill of each run row's trigger and action buttons.
  Hover and press follow `--lr-subagent-panel-hover-bg`, so retune both together.
  Default: `var(--lr-color-surface)`.
- `--lr-subagent-panel-hover-bg` — Hovered fill of each run row's trigger and action
  buttons. The pressed fill is this value mixed a further `--lr-color-mix-active` toward
  `--lr-color-mix-partner`, so retuning hover carries the press with it.
  Default: `var(--lr-color-surface-raised)`.
- `--lr-subagent-panel-border-color` — Each run row's border and its action divider. A selected row
  still uses `--lr-subagent-panel-selected-border-color`. Default: `var(--lr-color-border)`.
- `--lr-subagent-panel-radius` — Each run row's corner radius; `frame="plain"` still squares them.
  Default: `var(--lr-radius)`.

## Consumer integration notes

- **Tool selection:** `lr-tool-select-dialog` inspects at most 10,000 supplied positions. A usable
  row is a plain or null-prototype record with nonblank string `id` and `name`; malformed rows are
  omitted and the first usable duplicate wins. `selectedToolIds` independently retains its first
  nonblank ids, including ids that are not presently offered, and `lr-change` carries that bounded
  canonical sequence.
- **Parameter schemas:** `lr-tool-param-form` recursively admits only own-data fields from arrays,
  plain records, and null-prototype records. Unsafe branches are omitted while safe siblings remain;
  they cannot enter serialized values or `FormData`. A malformed enum omits only that field and
  leaves schema-shape validity false. Its semantic owner renders `aria-invalid="true"` only after
  interaction or `reportValidity()` when invalid and not barred from validation; otherwise it
  explicitly renders `"false"`.
- **Localized metrics:** `lr-span-waterfall` and `lr-test-results` format visual and spoken metrics
  with the effective locale, joining row and toggle labels with the localized accessible-label
  separator.
- **Terminal styling:** `--lr-terminal-surface-color` defaults to
  `var(--lr-color-surface-raised)` for the card frame and inverse ANSI fallback foreground; a plain
  frame stays transparent. `--lr-terminal-toolbar-button-hover-bg`,
  `--lr-terminal-toolbar-button-active-bg`, `--lr-terminal-line-hover-bg`, and
  `--lr-terminal-line-active-bg` independently theme toolbar-button and ordinary-line hover/pressed
  states; highlighted lines retain their tone-specific backgrounds.
- **Approval lifecycle:** when a selected pending request disappears or resolves,
  `lr-approval-close.detail.reason` can be `'request-invalidated'`; selection and open state clear
  before that noncancelable event.
- **Tool result slots:** explicitly assigning `slot=""` is default detail content and can enable the
  tool-call tooltip; named slots do not. A renderer's synchronous `reportStatus()` applies only to
  its current render attempt, so late or stale reports are ignored.
- **Trace visibility:** `lr-agent-trace` contains the nested graph legend's proposal event. Its
  public `lr-span-visibility-change` event reports the resulting `{ hiddenKinds }` state. If an
  integration exposes the nested `lr-graph-legend`, attach a veto listener to that legend rather
  than to the wrapper.
- **Empty `label` overrides:** an empty `label` on `lr-json-schema-viewer` falls back to its
  localized default, because that region must stay named. On `lr-eval-dataset` and `lr-eval-result`
  an explicit empty `label` leaves the grid unnamed; omit it to keep the default. Visible heading text (`label` on
  `lr-eval-run`, `lr-agent-eval-dashboard` and `lr-change-review`; `heading` on `lr-prompt-studio`)
  renders any supplied string verbatim, so an empty string removes it; omit the property to keep
  the default.
- **Schema viewer input:** `lr-json-schema-viewer` uses a bounded descriptor-safe own-data snapshot.
  It recurses through arrays, plain records, and null-prototype records only; unsupported or unsafe
  branches are omitted while valid siblings and the valid prefix remain available.

## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-agent-tools-activity-feed-activity-feed-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/activity-feed/activity-feed.class.js`.
  `ActivityEntry {
    id: string;
    text: string;
    icon?: string;
    timestamp?: Date | string;
    variant?: LyraVariant;
    data?: unknown;
  }`
  `data` is an opaque caller payload, never read or rendered by `<lr-activity-feed>` itself. It is
  carried through the owned `entries` snapshot and handed back to `renderText` **by reference,
  never deep-cloned** — the whole point of the field is that a consumer can look up richer
  per-entry context without re-scanning its own source array by id on every render.
  Import: `@aceshooting/lyra-ui/components/agent-tools/activity-feed/activity-feed.class.js`.
  `ActivityFeedFollowChangeDetail {
    following: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/activity-feed/activity-feed.class.js`.
  `ActivityFeedToggleDetail {
    expanded: boolean;
  }`

- **`components-agent-tools-agent-eval-dashboard-agent-eval-dashboard-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-eval-dashboard/agent-eval-dashboard.class.js`.
  `AgentEvaluationDashboardRun {
    readonly id: string;
    readonly label: string;
    readonly status: AgentStatusValue;
    readonly metrics?: Readonly<Record<string, number>>;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-eval-dashboard/agent-eval-dashboard.class.js`.
  `AgentEvaluationMetric {
    readonly id: string;
    readonly label: string;
    readonly value: number;
    readonly format?: EvaluationMetricFormat;
  }`

- **`components-agent-tools-agent-run-agent-run-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-run/agent-run.class.js`.
  `AgentRunCancelDetail extends CancelEventDetail {
    runId: string;
    // Inherited from CancelEventDetail.
    reason?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-run/agent-run.class.js`.
  `AgentRunMetric {
    id: string;
    label: string;
    value: string | number | bigint;
    format?: Intl.NumberFormatOptions;
    variant?: BadgeVariant;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-run/agent-run.class.js`.
  `AgentRunRetryDetail extends RetryEventDetail {
    runId: string;
    // Inherited from RetryEventDetail.
    attempt: number;
    messageId?: string;
  }`

- **`components-agent-tools-agent-status-presentation-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-status-presentation.js`.
  `agentStatusKind(status: AgentStatusValue): AgentStatusKind`
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-status-presentation.js`.
  `agentStatusLabel(status: AgentStatusValue): string | undefined`
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-status-presentation.js`.
  `agentStatusMessage(status: AgentStatusValue): string | undefined`
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-status-presentation.js`.
  `AgentStatusPresentation extends AgentStatus {
    label?: string;
    variant?: BadgeVariant;
    terminal?: boolean;
    active?: boolean;
    // Inherited from AgentStatus.
    kind: AgentStatusKind;
    message?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-status-presentation.js`.
  `agentStatusVariant(status: AgentStatusValue, fallback: BadgeVariant): BadgeVariant`
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-status-presentation.js`.
  `isAgentStatusActive(status: AgentStatusValue): boolean`
  Import: `@aceshooting/lyra-ui/components/agent-tools/agent-status-presentation.js`.
  `isAgentStatusTerminal(status: AgentStatusValue): boolean`

- **`components-agent-tools-approval-queue-approval-queue-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/approval-queue/approval-queue.class.js`.
  `ToolApprovalRequest {
    id: string;
    toolName: string;
    args: unknown;
    status?: ApprovalRequestStatus;
  }`

- **`components-agent-tools-approval-state-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/approval-state.js`.
  `approvalAction(decision: ApprovalDecision): ApprovalAction`
  Import: `@aceshooting/lyra-ui/components/agent-tools/approval-state.js`.
  `approvalDecision(action: ApprovalAction): ApprovalDecision`

- **`components-agent-tools-artifact-panel-artifact-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/artifact-panel/artifact-panel.class.js`.
  `ArtifactVersion {
    id: string;
    label?: string;
  }`

- **`components-agent-tools-browser-frame-browser-frame-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/browser-frame/browser-frame.class.js`.
  `BrowserPing {
    id: string;
    x: number;
    y: number;
    kind: 'click' | 'type' | 'scroll' | 'move';
  }`

- **`components-agent-tools-commit-card-commit-card-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/commit-card/commit-card.class.js`.
  `CommitFileChange {
    path: string;
    additions: number;
    deletions: number;
    status?: GitStatus;
  }`

- **`components-agent-tools-context-inspector-context-inspector-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/context-inspector/context-inspector.class.js`.
  `ContextInspectorRedaction {
    start: number;
    end: number;
    reason?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/context-inspector/context-inspector.class.js`.
  `ContextInspectorSegment {
    id: string;
    label: string;
    text: string;
    tokens: number;
    tone?: ContextMeterTone;
    citation?: Citation;
    truncated?: boolean;
    omittedTokens?: number;
    redactions?: readonly ContextInspectorRedaction[];
  }`

- **`components-agent-tools-eval-dataset-eval-dataset-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/eval-dataset/eval-dataset.class.js`.
  `EvalExample {
    id: string;
    input: string;
    expectedOutput?: string;
    tags?: readonly string[];
    metadata?: Record<string, unknown>;
  }`

- **`components-agent-tools-eval-result-eval-result-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/eval-result/eval-result.class.js`.
  `EvalRunResult {
    readonly id: string;
    readonly label: string;
    readonly model?: string;
    readonly promptVersion?: string;
    readonly output: string;
    readonly scores?: RubricValue;
    readonly review?: RubricValue;
  }`

- **`components-agent-tools-evaluation-run-evaluation-run-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/evaluation-run/evaluation-run.class.js`.
  `EvalCitationSelectDetail {
    exampleId: string;
    citation: Citation;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/evaluation-run/evaluation-run.class.js`.
  `EvalClaimSelectDetail {
    exampleId: string;
    claim: GroundedClaim;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/evaluation-run/evaluation-run.class.js`.
  `EvalContent {
    text: string;
    format?: EvalContentFormat;
    language?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/evaluation-run/evaluation-run.class.js`.
  `EvalExampleResult {
    id: string;
    label?: string;
    status: AgentStatusPresentation;
    input: EvalContent;
    output: EvalContent;
    grounding?: GroundingAssessment;
    citations?: readonly Citation[];
    toolTrace?: readonly ToolTimelineEntry[];
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/evaluation-run/evaluation-run.class.js`.
  `EvalExampleToggleDetail {
    exampleId: string;
    expanded: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/evaluation-run/evaluation-run.class.js`.
  `EvalToolActivateDetail extends ToolTimelineActivateDetail {
    exampleId: string;
    // Inherited from ToolTimelineActivateDetail.
    invocationId: string;
    sourceKey?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/evaluation-run/evaluation-run.class.js`.
  `EvalToolApprovalDetail extends ToolTimelineApprovalDetail {
    exampleId: string;
    // Inherited from ToolTimelineApprovalDetail.
    waitUntil?: ApprovalWaitUntil;
    args?: unknown;
    sourceKey?: string;
    invocationId: string;
    approved: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/evaluation-run/evaluation-run.class.js`.
  `EvalToolRenderErrorDetail extends ToolTimelineRenderErrorDetail {
    exampleId: string;
    // Inherited from ToolTimelineRenderErrorDetail.
    toolName: string;
    error: unknown;
    invocationId: string;
    sourceKey?: string;
  }`

- **`components-agent-tools-mcp-app-mcp-app-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/mcp-app/mcp-app.class.js`.
  `McpAppCsp {
    readonly connectDomains?: readonly string[];
    readonly resourceDomains?: readonly string[];
    readonly frameDomains?: readonly string[];
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/mcp-app/mcp-app.class.js`.
  `McpAppPermissions {
    readonly camera?: boolean;
    readonly microphone?: boolean;
    readonly geolocation?: boolean;
    readonly clipboardRead?: boolean;
    readonly clipboardWrite?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/mcp-app/mcp-app.class.js`.
  `McpAppToolCallDetail {
    requestId?: string;
    name: string;
    args: unknown;
    frameGeneration: number;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/mcp-app/mcp-app.class.js`.
  `McpAppHostCapabilities {
    readonly serverTools?: Readonly<Record<string, never>>;
    readonly serverResources?: Readonly<Record<string, never>>;
    readonly openLinks?: Readonly<Record<string, never>>;
    readonly logging?: Readonly<Record<string, never>>;
    readonly message?: { readonly text?: Readonly<Record<string, never>> };
    readonly updateModelContext?: {
      readonly text?: Readonly<Record<string, never>>;
      readonly structuredContent?: Readonly<Record<string, never>>;
    };
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/mcp-app/mcp-app.class.js`.
  `McpAppRequestDetail {
    requestId: McpAppRequestId;
    requestToken: string;
    method: McpAppRequestMethod;
    params: Readonly<Record<string, unknown>>;
    frameGeneration: number;
    signal: AbortSignal;
  }`

- **`components-agent-tools-policy-summary-policy-summary-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/policy-summary/policy-summary.class.js`.
  `PolicyDecision {
    id: string;
    category: PolicyDecisionCategory;
    label: string;
    state: PolicyDecisionState;
    explanation: string;
    detail?: string;
  }`

- **`components-agent-tools-prompt-studio-prompt-studio-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/prompt-studio/prompt-studio.class.js`.
  `PromptStudioMessage {
    id: string;
    role: PromptStudioRole;
    content: string;
    name?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/prompt-studio/prompt-studio.class.js`.
  `PromptStudioMessageReorderDetail {
    readonly messages: readonly PromptStudioMessage[];
    readonly messageId: string;
    readonly fromIndex: number;
    readonly toIndex: number;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/prompt-studio/prompt-studio.class.js`.
  `PromptStudioState {
    messages: PromptStudioMessage[];
    variables: PromptStudioVariable[];
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/prompt-studio/prompt-studio.class.js`.
  `PromptStudioVariable {
    name: string;
    value: string;
    description?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/prompt-studio/prompt-studio.class.js`.
  `PromptStudioVersion {
    id: string;
    label: string;
    messages: readonly PromptStudioMessage[];
    variables?: readonly PromptStudioVariable[];
    createdAt?: string;
  }`

- **`components-agent-tools-run-events-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui`.
  `AgentRunActivateDetail<TRun = unknown> {
    readonly runId: string;
    readonly run?: TRun;
  }`

- **`components-agent-tools-schema-viewer-schema-viewer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/schema-viewer/schema-viewer.class.js`.
  `JsonSchemaNode {
    readonly $ref?: string;
    readonly type?: string | readonly string[];
    readonly title?: string;
    readonly description?: string;
    readonly properties?: Readonly<Record<string, JsonSchemaNode>>;
    readonly items?: JsonSchemaNode | readonly JsonSchemaNode[];
    readonly required?: readonly string[];
    readonly enum?: readonly unknown[];
    readonly const?: unknown;
    readonly default?: unknown;
    readonly examples?: readonly unknown[];
    readonly oneOf?: readonly JsonSchemaNode[];
    readonly anyOf?: readonly JsonSchemaNode[];
    readonly allOf?: readonly JsonSchemaNode[];
    readonly [key: string]: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/schema-viewer/schema-viewer.class.js`.
  `SchemaValidationIssue {
    path: string;
    message: string;
    severity?: 'error' | 'warning' | 'info';
  }`

- **`components-agent-tools-stack-trace-stack-trace-parse-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/stack-trace/stack-trace-parse.js`.
  `parseStackTrace(trace: string, options?: StackTraceParseOptions): StackTraceParseResult`
  Import: `@aceshooting/lyra-ui/components/agent-tools/stack-trace/stack-trace-parse.js`.
  `StackFrame {
    functionName?: string;
    file?: string;
    line?: number;
    column?: number;
    internal: boolean;
    raw: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/stack-trace/stack-trace-parse.js`.
  `StackGroup {
    message: string;
    frames: StackFrame[];
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/stack-trace/stack-trace-parse.js`.
  `StackTraceParseOptions {
    internalPatterns?: readonly (string | RegExp)[];
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/stack-trace/stack-trace-parse.js`.
  `StackTraceParseResult {
    groups: StackGroup[];
    truncated: boolean;
    source: string;
  }`

- **`components-agent-tools-subagent-panel-subagent-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/subagent-panel/subagent-panel.class.js`.
  `SubagentRun {
    readonly id: string;
    readonly parentId?: string;
    readonly label: string;
    readonly status: AgentStatusKind;
    readonly task?: string;
    readonly model?: string;
    readonly progressRatio?: number;
    readonly startedAt?: number;
    readonly endedAt?: number;
    readonly metadata?: Readonly<Record<string, unknown>>;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-subagent-panel.js`.
  `SubagentNavigationRun {
    readonly id: string;
    readonly parentId?: string;
    readonly label: string;
    readonly task?: string;
    readonly model?: string;
    readonly progressRatio?: number;
    readonly status?: AgentStatusKind;
    readonly href?: string;
    readonly target?: string;
    readonly rel?: string;
    readonly detail?: string;
  }`

- **`components-agent-tools-task-list-task-list-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/task-list/task-list.class.js`.
  `TaskItem {
    id: string;
    label: string;
    status: TaskStatus;
    detail?: string;
    children?: readonly TaskItem[];
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/task-list/task-list.class.js`.
  `TaskListToggleDetail {
    expanded: boolean;
  }`

- **`components-agent-tools-test-results-test-results-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/test-results/test-results.class.js`.
  `TestCaseResult {
    id: string;
    name: string;
    status: TestStatus;
    durationMs?: number;
    message?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/test-results/test-results.class.js`.
  `testResultDetailSlotName(suiteId: string, testId: string): string`
  Import: `@aceshooting/lyra-ui/components/agent-tools/test-results/test-results.class.js`.
  `TestSuiteResult {
    id: string;
    name: string;
    tests: readonly TestCaseResult[];
  }`

- **`components-agent-tools-thinking-panel-thinking-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/thinking-panel/thinking-panel.class.js`.
  `ThinkingPanelToggleDetail {
    expanded: boolean;
  }`

- **`components-agent-tools-tool-call-block-tool-call-block-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-call-block/tool-call-block.class.js`.
  `ToolCallBlockRenderErrorDetail {
    toolName: string;
    error: unknown;
    callId: string;
    invocationId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-call-block/tool-call-block.class.js`.
  `ToolCallBlockToggleDetail {
    expanded: boolean;
    callId: string;
    invocationId: string;
  }`

- **`components-agent-tools-tool-call-chip-tool-call-chip-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-call-chip/tool-call-chip.class.js`.
  `ToolChipSelectDetail {
    name: string;
    callId: string;
    invocationId: string;
  }`

- **`components-agent-tools-tool-result-view-registry-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-result-view/registry.js`.
  `DirectToolRendererDefinition extends ToolRendererDefinitionBase {
    readonly render: (result: unknown, args: unknown, context?: ToolRenderContext) => unknown;
    readonly load?: never;
    // Inherited from ToolRendererDefinitionBase.
    readonly matches?: (payload: unknown) => boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-result-view/registry.js`.
  `findToolRenderer(toolName: string, payload: unknown, registry?: ToolRendererRegistry): ToolRendererDefinition | undefined`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-result-view/registry.js`.
  `getDefaultToolRendererRegistry(): ToolRendererRegistry`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-result-view/registry.js`.
  `LazyToolRendererDefinition extends ToolRendererDefinitionBase {
    readonly render?: never;
    readonly load: () => Promise<DirectToolRendererDefinition | {
      default: DirectToolRendererDefinition;
    }>;
    // Inherited from ToolRendererDefinitionBase.
    readonly matches?: (payload: unknown) => boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-result-view/registry.js`.
  `loadToolRenderer(def: ToolRendererDefinition): Promise<DirectToolRendererDefinition>`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-result-view/registry.js`.
  `registerToolRenderer(name: string, def: ToolRendererDefinition): void`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-result-view/registry.js`.
  `ToolRenderContext {
    reportStatus: (status: ToolStatus) => void;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-result-view/registry.js`.
  `clearToolRenderers(): void`

- **`components-agent-tools-tool-select-dialog-tool-select-dialog-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-select-dialog/tool-select-dialog.class.js`.
  `ToolSelectDialogTool {
    id: string;
    name: string;
    description?: string;
    category?: string;
    icon?: string;
    disabled?: boolean;
    disabledReason?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-select-dialog/tool-select-dialog.class.js`.
  `ToolSelectionChangeDetail {
    readonly selectedToolIds: readonly string[];
    readonly useDefaults: boolean;
  }`

- **`components-agent-tools-tool-timeline-tool-timeline-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-timeline/tool-timeline.class.js`.
  `ToolTimelineActivateDetail {
    invocationId: string;
    sourceKey?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-timeline/tool-timeline.class.js`.
  `ToolTimelineApprovalDetail extends ToolApprovalEventDetail {
    waitUntil?: ApprovalWaitUntil;
    args?: unknown;
    sourceKey?: string;
    // Inherited from ToolApprovalEventDetail.
    invocationId: string;
    approved: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-timeline/tool-timeline.class.js`.
  `ToolTimelineEntry extends ToolInvocation {
    sourceKey?: string;
    icon?: string;
    startedAt?: number;
    endedAt?: number;
    retryCount?: number;
    redactedFields?: readonly string[];
    needsApproval?: boolean;
    approved?: boolean;
    // Inherited from ToolInvocation.
    id: string;
    name: string;
    displayName?: string;
    args: Record<string, unknown>;
    status: ToolStatus;
    result?: unknown;
    error?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/tool-timeline/tool-timeline.class.js`.
  `ToolTimelineRenderErrorDetail extends ToolTimelineActivateDetail {
    toolName: string;
    error: unknown;
    // Inherited from ToolTimelineActivateDetail.
    invocationId: string;
    sourceKey?: string;
  }`

- **`components-agent-tools-trace-tree-span-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/agent-tools/trace-tree/span.js`.
  `LyraSpan {
    id: string;
    parentId?: string;
    name: string;
    kind: LyraSpanKind;
    startMs: number;
    endMs?: number;
    status: LyraSpanStatus;
    tokensIn?: number;
    tokensOut?: number;
    costText?: string;
    detail?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/trace-tree/span.js`.
  `LyraSpanProjection {
    spans: LyraSpan[];
    byId: Map<string, LyraSpan>;
    truncated: boolean;
    extentEndMs: number;
  }`
  Import: `@aceshooting/lyra-ui/components/agent-tools/trace-tree/span.js`.
  `normalizeLyraSpanKind(value: unknown): LyraSpanKind`
  Import: `@aceshooting/lyra-ui/components/agent-tools/trace-tree/span.js`.
  `normalizeLyraSpans(values: readonly unknown[], activeSpanId?: string | null, limit?: number): LyraSpanProjection`
  The optional limit defaults to 500, is normalized to `1..5000`, and falls back to 500 for
  non-finite input. Each call returns independent mutable `spans` and `byId` containers;
  normalized span records remain immutable. Existing two-argument calls retain the 500-row default.
  Import: `@aceshooting/lyra-ui/components/agent-tools/trace-tree/span.js`.
  `normalizeLyraSpanStatus(value: unknown): LyraSpanStatus`

## `lr-tool-call-block`

Event details include `invocationId` alongside `callId` for correlation.

One tool call shown inline as a collapsed-by-default disclosure. The header reads a status-aware
verb (`Used web_search`, `Failed to use web_search`, …) beside a status glyph and an optional
duration; activating it expands the block in place to show the call's arguments, then its error,
then its result. First-party invention (no Web Awesome equivalent). `<lr-message-parts
tool-display="block">` renders each paired tool-call/tool-result through one of these blocks.

Details are deferred: a collapsed block renders an empty `body` and never reads `args` or
`result`. Expanded, `args` render through `<lr-json-viewer>` and `result` through
`<lr-tool-result-view>`, so any renderer registered with `registerToolRenderer()` still applies.
With no details yet the body reads the localized `Pending`/`Running` while the call is in
progress, and `No data` only for a terminal status.

In browser bundles, collapsed calls do not load detail views. An expanded call registers the JSON
viewer only for supplied arguments and the result view only for a supplied result. On Node, the
standard `@aceshooting/lyra-ui/components/lr-tool-call-block.js` entry registers both detail views
before server rendering.

**Properties:**

- `name: string = ''` — tool name; an empty name renders the localized generic `Tool call` label
- `displayName?: string` (attribute `display-name`, 21.1.0) — the application's own,
  already-translated label for the tool. It replaces `name` inside the localized header verb only
  (`Used Lecture d’un fichier`), so the status wording stays localized; `name` still selects the
  result renderer and is still reported in `lr-render-error`. Unset or empty shows `name`; a
  `label` override replaces the whole header, this included
- `callId: string = ''` (attribute `call-id`) — invocation id echoed in `lr-toggle` and
  `lr-render-error` details
- `status: ToolStatus = 'pending'` (reflected, including the default) —
  `'pending'|'running'|'success'|'error'|'denied'|'incomplete'`; selects the header verb, glyph
  and accent. `incomplete` (21.1.0) is a call that ended without a result (an interrupted stream, a
  cancelled run): it reads `Did not finish using {name}` (`toolCallBlockHeaderIncomplete`), or
  `Incomplete` (`statusIncomplete`) in `status-text` beside a `label`, with a static glyph and the
  neutral accent. Values outside the set normalize and reflect as `pending`
- `expanded: boolean = false` (reflected) — whether the details are shown
- `label?: string` — header override, used verbatim (including `''`); when set, the localized
  status text renders beside it in `status-text`. Unset renders the localized status verb
- `durationMs?: number` (attribute `duration-ms`) — shown only when finite; negative values clamp
  to `0`. Formatted in the effective locale (`820ms`, `1.5s`)
- `args: unknown` (property only) — call arguments; the identity is kept and never snapshotted
- `result: unknown` (property only) — call result; `undefined` means no result yet
- `errorText?: string` (attribute `error-text`) — a non-empty string renders the error section
  (caller text, verbatim).
- `redactedFields: readonly string[] = []` (property only) — dotted paths within
  `args`/`result`/`error` to mask with the localized `Value hidden` placeholder. A bare
  `'args'`/`'result'`/`'error'` masks the whole branch, arrays are walked by index
  (`result.rows.0.ssn`), and a path with no match is a no-op. The same bounded rules as
  `<lr-tool-timeline>`: more than 100 paths, a path over 4,096 characters or 64 segments, or a walk
  past 10,000 nodes fails closed to the placeholder, as does an unreadable list (it reads back as
  an empty list, and writing that list back keeps everything masked). Clone-owned: assign a new array
  to change it

**Events:**

- `lr-toggle-request` (`detail: ToolCallBlockToggleDetail`, the proposed `expanded`) — cancelable;
  fires before a header activation changes `expanded`, never for programmatic writes.
  `preventDefault()` keeps the block as is and no `lr-toggle` fires; a listener may instead resolve
  it by assigning `expanded` itself, which also suppresses the built-in commit
- `lr-toggle` (`detail: ToolCallBlockToggleDetail = { expanded: boolean; callId: string; invocationId: string }`) —
  after a header activation changes `expanded`; never for programmatic writes. Not cancelable
- `lr-render-error` (`detail: ToolCallBlockRenderErrorDetail = { toolName: string; error: unknown;
  callId: string; invocationId: string }`) — the composed result view's `lr-render-error`, contained and re-emitted from
  the host with `callId` added. The result view fires it whenever no registered renderer matches
  (not only when one fails), so an expanded block with an unregistered tool name emits it on each
  expand and on each `result`/`args` identity change while expanded. A collapsed block renders no
  result view and emits nothing
- `lr-copy`, `lr-copy-error`, `lr-error`, `lr-search-change` — passthrough from the composed
  arguments `<lr-json-viewer>`

**Methods:**

- `focus(options?: FocusOptions)` and `blur()` move focus to and from the disclosure button.
- `click()` activates the rendered disclosure button and sends the cancelable toggle request.

**Slots:** none.

**Keyboard:** Tab reaches the header; Enter or Space toggles it. When expanded, Tab continues into
the arguments viewer, then to the `result` section — which is a keyboard stop (`tabindex="0"`)
only while a wide custom renderer overflows it, so it can be scrolled — then into the result's own
controls. If a focused `result` stops overflowing, focus returns to the header. Collapsing while
focus is inside the details returns focus to the header.

**CSS parts:** `base` (the card), `header` (the disclosure `<button>`), `toggle` (the chevron,
first in the header), `icon` (status glyph wrapper), `label`, `status-text` (only while `label` is
set), `duration` (only while finite), `body` (the disclosed region), `args`, `args-label`,
`result`, `result-label`, `error`, `error-label`, `empty` (the no-details message).

**Themeable custom properties:**

- `--lr-tool-call-block-bg` (default `var(--lr-color-surface)`) — card fill.
- `--lr-tool-call-block-border-color` (default `var(--lr-color-border)`) — card edge and
  header/body divider
- `--lr-tool-call-block-radius` (default `var(--lr-radius)`) — card radius
- `--lr-tool-call-block-accent` — status glyph colour; its private default follows `status`
  (`--lr-color-text-quiet` while pending or incomplete, then brand while running, success, danger
  on error, warning when denied)
- `--lr-tool-call-block-error-color` (default `var(--lr-color-danger)`) — error section text

The running glyph spins at `--lr-duration-ambient` and the pending glyph pulses at `--lr-transition-ambient`; both stop under
`prefers-reduced-motion: reduce`.

**Optional peer deps:** none.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-tool-call-block.js';
</script>

<lr-tool-call-block name="web_search" call-id="call-1" status="success" duration-ms="1450"></lr-tool-call-block>
<script type="module">
  const block = document.querySelector('lr-tool-call-block');
  block.args = { query: 'lyra', apiKey: 'sk-secret' };
  block.result = { hits: 3 };
  block.redactedFields = ['args.apiKey'];
</script>
```

**Pointer-state tokens:** `--lr-tool-call-block-header-hover-bg` (default `var(--lr-color-brand-quiet)`), `--lr-tool-call-block-header-active-bg`.

## `lr-change-review`

Import `@aceshooting/lyra-ui/components/lr-change-review.js`. Multi-file review of
already-separated hunks. Bind `.files` to `ChangeReviewFile[]`: `{ id, path, previousPath?, hunks }`,
where each hunk is `{ id, label?, before, after, decision?: 'pending' | 'keep' | 'discard' }`.
Files and per-file hunks need nonblank, unique ids; malformed duplicates normalize first-wins.
An unlabeled hunk shows `changeReviewHunk` (`Change {index}`); while several files render, its
region and keep/discard names use `changeReviewHunkInFile` (`Change {index} in {file}`) so they
stay distinguishable across files. The accessible action name also includes the visible localized
button wording when an override changes it.
At most 200 files and 200 hunks total render, with a visible limit notice; a file whose hunks all
fall past that cap is omitted rather than shown empty, and nothing renders once the cap is spent.
When an update removes the focused file header, focus moves to the same file's header, then a
neighbouring file's, then the review group. The limit notice is announced once when it first
appears, not again when only its localized text changes. Diff inputs use
`lr-diff-view`'s own line limit. Arrays are clone-owned snapshots: reassign after changes.

`lr-change-decision-request` provides `{ fileId, hunkId, decision }`. The host acknowledges by replacing
`files`; there is no patch parser, filesystem access or optimistic decision update. `disabled`
(default false) disables decision buttons; `readonly` (default false) hides them. File disclosures
remain readable in both states. Optional `label` overrides the localized heading; a host
`aria-label` names the internal group.

**Heading and events:** `headingLevel: LyraHeadingLevel = '2'` (attribute `heading-level`); an empty `label` renders no title. `lr-change-decision-request` is the keep/discard request.

**CSS parts:**

| Part | Purpose |
| --- | --- |
| `base` | Named review group. |
| `heading` | Review heading. |
| `file` | One file disclosure. |
| `file-header` | File disclosure summary. |
| `previous-path` | Previous path for a renamed file. |
| `hunk` | One change region. |
| `hunk-header` | Hunk label and decision state. |
| `status` | Localized current decision. |
| `actions` | Hunk decision controls. |
| `decision` | Keep or discard button. |
| `empty` | Empty review message. |
| `limit` | Render-limit notice. |


**Events:** non-cancelable `lr-change-decision-request` (`detail: { fileId, hunkId, decision }`), reports a keep/discard action; the host applies it by replacing `files`.
**Custom properties:** `--lr-change-review-file-border-color` (default `var(--lr-color-border)`),
`--lr-change-review-file-radius` (default `var(--lr-radius-container)`) and
`--lr-change-review-header-hover-bg` (default `var(--lr-color-surface-raised)`; the pressed fill mixes from it).
```js
import '@aceshooting/lyra-ui/components/lr-change-review.js';
const review = document.querySelector('lr-change-review');
review.files = [{ id: 'config', path: 'config.ts', hunks: [
  { id: 'timeout', before: 'timeout = 1000', after: 'timeout = 3000' }
] }];
review.addEventListener('lr-change-decision-request', ({ detail }) => {
  review.files = review.files.map(file => file.id === detail.fileId
    ? { ...file, hunks: file.hunks.map(hunk => hunk.id === detail.hunkId
      ? { ...hunk, decision: detail.decision } : hunk) } : file);
});
```

## `lr-agent-question`

Import `@aceshooting/lyra-ui/components/lr-agent-question.js`. Structured questions
and MCP form-elicitation actions. Set `request-id`, `requester` (server/agent provenance), `message`,
`.schema: FlatToolParamSchema`, and optional `.value: ToolParamFormValue`. `label` overrides the
localized heading; `disabled` defaults false and `status` defaults `'pending'`.

Without a schema, the action buttons can submit an empty response. Supplying a supported
schema loads the field controls before the question's `updateComplete` resolves. For
server-rendered fields, import `@aceshooting/lyra-ui/components/lr-tool-param-form.js` before rendering.

The component composes `lr-tool-param-form` with the flat MCP 2025-11-25 schema subset: strings,
numbers/integers, booleans, titled or untitled single/multiple string-enum choices, defaults,
required fields, Unicode string lengths, supported formats, numeric bounds and selection counts.
Unknown keywords (including arbitrary nested schemas, `$ref` and regex patterns) visibly block
acceptance. URL-mode elicitation and protocol transport remain application responsibilities.
Malformed required-field entries and accessor-bearing schema data remain invalid; the form never
silently treats them as optional. Unknown or accessor-bearing schemas visibly block acceptance.
Validation callbacks are bound to the rendered request identity and cannot redirect a response to a
replacement request.

`lr-question-input` supplies `{ requestId, value }`; typing updates `value`. `lr-question-response`
supplies `{ requestId, action: 'accept' | 'decline' | 'cancel', content? }`. Acceptance validates
and returns only schema-declared fields. Decline/cancel omit content. A response immediately sets
`status='submitted'` to prevent duplicates; set it back to `'pending'` after a failed send.
If submission disables the focused response button, focus moves to the visible submitted message.
The message is skipped during ordinary Tab navigation. A response handler can move focus to
another control and retain it.
Changing `requestId` resets draft and status, preserving explicit same-update property assignments.
Stale rendered request actions are ignored. This request interaction is not outer-form-associated;
the composed parameter form owns field validation. Collection values and emitted details are owned.

**Heading and rebinding:** `headingLevel: LyraHeadingLevel = '2'` (attribute `heading-level`); an empty `label` renders no heading. Re-binding the same `schema` or `value` object does not discard the typed draft; assign a new object to replace it.

**CSS parts:**

| Part | Purpose |
| --- | --- |
| `base` | Named question group. |
| `heading` | Question heading. |
| `message` | Caller-provided question text. |
| `requester` | Requesting server or agent. |
| `actions` | Response controls. |
| `action` | One response button. |
| `status` | Submitted-state message. |
| `error` | Unsupported-schema explanation, or the notice that the response form could not load. |


The nested parameter form's `lr-validity-change` (`detail: { valid, errors }`) passes through the host for synchronous validation observers; its other field events stay contained. A blank heading preserves the localized group name.

**Events:** non-cancelable `lr-question-input` (`detail: { requestId, value }`) reports draft edits. Non-cancelable `lr-question-response` (`detail: { requestId, action, content? }`) reports a response; accepted content contains validated fields, while decline/cancel omit `content`. Non-cancelable `lr-validity-change` (`detail: { valid, errors }`) passes through from the nested parameter form.
```html
<lr-agent-question request-id="contact" requester="Research server"
  message="How should we contact you?"></lr-agent-question>
```
```js
import '@aceshooting/lyra-ui/components/lr-agent-question.js';
const question = document.querySelector('lr-agent-question');
question.schema = { type: 'object', properties: {
  email: { type: 'string', title: 'Email', format: 'email' }
}, required: ['email'] };
question.addEventListener('lr-question-response', event => {
  // Map the correlation id and action/content to the application's transport.
  console.log(event.detail);
});
```

## `lr-permission-rules`

`frame: LyraFrame = 'card'` (reflected) is the shared container-frame knob: `'plain'` drops the
panel's border, fill, padding and radius for embedding in a container that already draws a border.
The card itself paints from `--lr-panel-frame-bg` (default `var(--lr-color-surface)`),
`--lr-panel-frame-border-color` (default `var(--lr-color-border)`), `--lr-panel-frame-radius`
(default `var(--lr-radius-xs)`) and `--lr-panel-frame-padding` (default `var(--lr-space-s)`),
shared by `lr-permission-rules`, `lr-permission-grant`, `lr-connector-manager` and
`lr-background-runs`, so one declaration retunes all four. The panel is a `div` with
`role="group"`, named by its `legend` part (the first line inside the frame) or by a host
`aria-label`, not a native `<fieldset>`; `disabled` disables each rendered control directly.

`lr-permission-rule-change-request` carries `{ ruleId, decision }`. Cancel it to suppress the subsequent `lr-permission-rule-change` notification.

Set `--lr-decision-legend-font-size` to size the panel legend.

`lr-permission-rules` presents an ordered, controlled set of host-defined permission rules. Each
rule has a stable `id`, visible `label`, optional `description`, visible caller-supplied `scope`,
and `decision: 'allow' | 'ask' | 'deny'`. The native select emits
`lr-permission-rule-change` with `{ ruleId, decision }`; the component never evaluates policy or
changes the supplied decision. Reassign a new `.rules` array after host updates. Blank identities
are skipped, duplicate identities retain the first valid item, and at most 100 rows are mounted;
reaching that cap after mount is announced politely and the `limit` notice is a `role="note"`. A rule
without a string `label` and `scope`, or whose `decision` is outside `allow | ask | deny`, is omitted.
Tab visits each decision select in rule order. When an update removes, disables or makes readonly
the focused select, focus moves to the same rule's select, then a neighbouring rule's, then the
legend while it has visible text, then the group itself (`base`), or the rule list while `disabled`;
these fallbacks carry `tabindex="-1"`. A locale or `.strings` change does not re-announce the limit.
`disabled` removes the decision selects from interaction; `readonly` renders each decision as plain
text (no select, so nothing reads as operable), and refuses every change. A blank rule `label` names its select from the
`scope`. `label` names the visible group; host `aria-label` overrides the internal group name.

**CSS parts:**

| Part | Purpose |
| --- | --- |
| `base` | Labelled `role="group"` panel of the permission rules. |
| `legend` | Visible group label; while nonblank, the first focus fallback when no decision select remains operable. |
| `list` | Rendered rule rows. |
| `rule` | One rule row. |
| `rule-label` | Host-supplied rule label. |
| `rule-copy` | Rule label and description text. |
| `description` | Optional host-supplied description. |
| `scope` | Localized scope label and supplied scope. |
| `decision` | Native decision select, or plain text while `readonly`. |
| `empty` | Empty state. |
| `limit` | Notice that more than 100 valid rules were supplied. |


**Events:** Cancelable `lr-permission-rule-change-request` (`detail: { ruleId, decision }`)
proposes a decision change. Unless vetoed, non-cancelable `lr-permission-rule-change` carries
the same detail. The host evaluates policy and updates the controlled collection.
```ts
import '@aceshooting/lyra-ui/components/lr-permission-rules.js';
import type { PermissionRule } from '@aceshooting/lyra-ui/components/agent-tools/permission-rules/permission-rules.class.js';

const rules: PermissionRule[] = [
  { id: 'read', label: 'Read records', scope: 'records:read', decision: 'ask' },
];
```

```html
<lr-permission-rules></lr-permission-rules>
```

```ts
element.addEventListener('lr-permission-rule-change', (event) => {
  const { ruleId, decision } = (event as CustomEvent).detail;
  // Validate/evaluate and apply the host's own policy, then reassign a new `rules` array.
});
```

## `lr-permission-grant`

`frame: LyraFrame = 'card'` (reflected) is the shared container-frame knob: `'plain'` drops the
panel's border, fill, padding and radius for embedding in a container that already draws a border.
The card itself paints from `--lr-panel-frame-bg` (default `var(--lr-color-surface)`),
`--lr-panel-frame-border-color` (default `var(--lr-color-border)`), `--lr-panel-frame-radius`
(default `var(--lr-radius-xs)`) and `--lr-panel-frame-padding` (default `var(--lr-space-s)`),
shared by `lr-permission-rules`, `lr-permission-grant`, `lr-connector-manager` and
`lr-background-runs`, so one declaration retunes all four. The panel is a `div` with
`role="group"`, named by its `legend` part (the first line inside the frame) or by a host
`aria-label`, not a native `<fieldset>`; `disabled` disables each rendered control directly.

Set `--lr-decision-legend-font-size` to size the panel legend. Positive and negative statuses use `--lr-decision-positive-color` and `--lr-decision-negative-color`.

`lr-permission-grant` presents one host-defined permission request using its `requestId`, optional
visible `label`, `description`, and caller-supplied `scope`. Its controlled `status` is `'pending'`,
`'approved'` (alias `'granted'`), or `'denied'`; unknown values read as `'pending'`. Only a pending
request displays actions; once settled, focus on a decision button moves to the `status` text. The
buttons emit
`lr-permission-decision` with `{ requestId, decision }`, where decision is `'allow-once'`,
`'allow-session'`, or `'deny'`. A missing/blank identity and `disabled` state gate every action.
The host must validate the displayed scope, authorize the operation, persist any decision, and
update `status`; this presentation component does none of those things itself. Host `aria-label`
overrides the internal group name.

**CSS parts:**

| Part | Purpose |
| --- | --- |
| `base` | Labelled `role="group"` panel of the permission request. |
| `legend` | Visible request label. |
| `description` | Host-supplied request description. |
| `scope-label` | Localized scope label. |
| `scope` | Host-supplied requested scope. |
| `scope-row` | Scope label and value row. |
| `status` | Localized controlled request status (`tabindex="-1"`). |
| `actions` | Decision buttons, shown only while pending. |
| `decision` | One `<lr-button>` decision control, themed through the shared `--lr-button-*` tokens. |
| `decision-base` | A decision button's internal control (forwarded from `<lr-button>`). |
| `decision-label` | A decision button's label wrapper (forwarded from `<lr-button>`). |


**Events:** non-cancelable `lr-permission-decision` (`detail: { requestId, decision }`) reports the host’s authorization choice; the component does not authorize or persist the operation. The event is itself the request: a click changes no state, so there is nothing to veto. To refuse or defer a decision, leave `status` at `pending`; to settle it, assign `status`.
```ts
import '@aceshooting/lyra-ui/components/lr-permission-grant.js';

element.addEventListener('lr-permission-decision', (event) => {
  const { requestId, decision } = (event as CustomEvent).detail;
  // Validate the host-owned request and scope, then authorize and persist as appropriate.
});
```

## `lr-connector-manager`

`frame: LyraFrame = 'card'` (reflected) is the shared container-frame knob: `'plain'` drops the
panel's border, fill, padding and radius for embedding in a container that already draws a border.
The card itself paints from `--lr-panel-frame-bg` (default `var(--lr-color-surface)`),
`--lr-panel-frame-border-color` (default `var(--lr-color-border)`), `--lr-panel-frame-radius`
(default `var(--lr-radius-xs)`) and `--lr-panel-frame-padding` (default `var(--lr-space-s)`),
shared by `lr-permission-rules`, `lr-permission-grant`, `lr-connector-manager` and
`lr-background-runs`, so one declaration retunes all four. The panel is a `div` with
`role="group"`, named by its `legend` part (the first line inside the frame) or by a host
`aria-label`, not a native `<fieldset>`; `disabled` disables each rendered control directly.

Set `--lr-decision-legend-font-size` to size the panel legend. Positive and negative statuses use `--lr-decision-positive-color` and `--lr-decision-negative-color`.

`lr-connector-manager` displays host-owned connector records and emits explicit requests through
`lr-connector-action` (`{ connectorId, action: 'connect' | 'disconnect' | 'retry' }`). A
disconnected connector offers Connect, a connected connector offers Disconnect, an errored
connector offers Retry, and a connecting connector has no available action. A row whose `status`
is outside that set (a newer server state) still renders, as a neutral localized "Unknown" status
with no action, and a `kind` outside `'mcp' | 'connector'` simply omits the kind label. The component never
reads credentials, starts a server, or makes network requests. Error text is caller-supplied text
that the host has already localized. Assign a new `.connectors` array after host updates; the
component takes an owned snapshot, keeps the first nonblank identity, and renders at most 100 rows
keyed by id. `disabled` gates every action. Host `aria-label` names the internal group. An acted-on
connector's status changes are announced, and focus on its vanished action waits on `status` until
the next action appears. A host-driven loss on any other existing connector (`connected` to
`disconnected`, or into `error`) is announced politely with its name (`connectorManagerStatusChanged`).
A blank `name` falls back to the connector `id`, shown isolated left-to-right in `name` and used in
action names and announcements. The 100-row limit is announced once when it first applies, not again
when only its localized text changes. Tab visits each
row's action in order; a `connecting` or unknown row has none.

**Properties:** `label?: string` (attribute `label`) — visible group legend; when omitted or
`null`, the component uses the localized `connectorManagerLabel`, while an explicit empty string
remains empty visually, but the group keeps the localized accessible name when the legend is blank.

**CSS parts:**

| Part | Purpose |
| --- | --- |
| `base` | Labelled `role="group"` panel of the connectors. |
| `legend` | Visible component label. |
| `list` | Connector rows. |
| `connector` | One row, keyed by `data-connector-id`. |
| `connector-controls` | Action area for a row. |
| `connector-copy` | Connector name, kind and description. |
| `name` | Host-supplied connector name. |
| `kind` | Localized connector kind. |
| `description` | Optional host-supplied description. |
| `status` | Localized controlled connection status (`tabindex="-1"`). |
| `error` | Optional host-localized error text. |
| `action` | The action `<lr-button>`, themed through the shared `--lr-button-*` tokens. |
| `action-base` | The action button's internal control (forwarded from `<lr-button>`). |
| `action-label` | The action button's label wrapper (forwarded from `<lr-button>`). |
| `empty` | Empty state. |
| `limit` | Notice that more than 100 valid connectors were supplied. |


**Events:** non-cancelable `lr-connector-action` (`detail: { connectorId, action }`) requests a connect, disconnect, or retry operation; the host owns the operation and updates `connectors`. The event is itself the request: a click changes no connector state, so there is nothing to veto. To refuse an action, leave the row's `status` unchanged.
```ts
import '@aceshooting/lyra-ui/components/lr-connector-manager.js';
import type { AgentConnector } from '@aceshooting/lyra-ui/components/agent-tools/connector-manager/connector-manager.class.js';

const connectors: AgentConnector[] = [
  { id: 'files', name: 'Project files', kind: 'mcp', status: 'disconnected' },
];
element.connectors = connectors;
element.addEventListener('lr-connector-action', (event) => {
  const { connectorId, action } = (event as CustomEvent).detail;
  // Perform the approved host operation, then reassign connector status.
});
```

## `lr-background-runs`

`frame: LyraFrame = 'card'` (reflected) is the shared container-frame knob: `'plain'` drops the
panel's border, fill, padding and radius for embedding in a container that already draws a border.
The card itself paints from `--lr-panel-frame-bg` (default `var(--lr-color-surface)`),
`--lr-panel-frame-border-color` (default `var(--lr-color-border)`), `--lr-panel-frame-radius`
(default `var(--lr-radius-xs)`) and `--lr-panel-frame-padding` (default `var(--lr-space-s)`),
shared by `lr-permission-rules`, `lr-permission-grant`, `lr-connector-manager` and
`lr-background-runs`, so one declaration retunes all four. The panel is a `div` with
`role="group"`, named by its `legend` part (the first line inside the frame) or by a host
`aria-label`, not a native `<fieldset>`; `disabled` disables each rendered control directly.

`lr-background-runs` displays controlled run records with statuses `queued`, `running`,
`collecting`, `waiting-input`, `waiting-approval`, `completed`, `failed`, and `cancelled`. Open
buttons emit `lr-run-activate` (`{ runId, run }`); active (queued, running, collecting and waiting)
records also offer Cancel and emit `lr-run-cancel` (`{ runId }`). Terminal runs cannot
request cancellation. The component does not poll, schedule timers, start runs, or change status.
Assign a new `.runs` array after host updates; collection snapshots keep the first nonblank identity
and mount no more than 100 rows. `disabled` gates every action. Host `aria-label` names the group.

Set `--lr-decision-legend-font-size` to size the panel legend, as on the sibling panels.

Tab enters the current row's actions. Up, Down, Home and End move between rows and keep the
same action when available. A narrow layout stacks status and actions below the run label.
A polite announcement accompanies the first transition past the 100-row display limit; a later
locale or `.strings` change does not repeat it.

**Statuses and events:** the shared active `AgentStatusKind` states `collecting`, `waiting-input`
and `waiting-approval` render with the agent-run labels and, like `queued` and `running`, offer
Cancel. The shared agent spellings `done`/`success`/`complete` render as `completed` and `error` as
`failed`. An explicit foreign status keeps its row and shows localized
neutral `Unknown`, without a Cancel action. Existing component-specific status translations and
`.strings` overrides still name recognized states. `lr-run-activate` (`detail: { runId, run }`) requests
opening a run; `run` is a frozen snapshot of the assigned record for that id, original `status`
spelling included, the same shape `lr-subagent-panel` emits.

**CSS parts:**

| Part | Purpose |
| --- | --- |
| `base` | Labelled `role="group"` panel of the runs. |
| `legend` | Visible component label. |
| `list` | Run rows. |
| `run` | One row, keyed by `data-run-id`. |
| `run-copy` | Run label and description. |
| `label` | Host-supplied run label. |
| `description` | Optional host-supplied run description. |
| `status` | Localized controlled status. |
| `actions` | Open and optional cancel controls. |
| `open` | Native open button. |
| `cancel` | Cancel button, present only for active (queued, running, collecting or waiting) runs. |
| `empty` | Empty state. |
| `limit` | Notice that more than 100 valid runs were supplied. |


**Events:** non-cancelable `lr-run-activate` (`detail: { runId, run }`) requests opening a run. Non-cancelable `lr-run-cancel` (`detail: { runId }`) requests cancellation and is emitted only for active runs; terminal runs cannot emit it. The host performs the operation and publishes updated state.
```ts
import '@aceshooting/lyra-ui/components/lr-background-runs.js';
import type { BackgroundRun } from '@aceshooting/lyra-ui/components/agent-tools/background-runs/background-runs.class.js';

const runs: BackgroundRun[] = [
  { id: 'index', label: 'Index the project', status: 'running' },
];
element.runs = runs;
element.addEventListener('lr-run-cancel', (event) => {
  const { runId } = (event as CustomEvent).detail;
  // Request cancellation from the host's run service and publish its new status.
});
```

## `lr-budget-meter`

`lr-budget-meter` presents host-supplied `used`, `limit`, and optional `unit` values. The visible
value and percentage text preserve the actual quantities (`125% used` over budget; an overflowing
ratio reads as an infinite percentage) while the fill clamps at the limit. A zero or invalid limit
shows an unavailable state; usage above the limit shows an exceeded state. `--lr-budget-meter-value-color` (default `var(--lr-color-text-quiet)`) colours the used-of-limit readout. The component does not
price usage or enforce a budget. Assign `used`, `limit`, `unit`, and `label` as properties when
values are not plain attribute strings. A host `aria-label` names the group and its meter. Hiding the heading with `label=""` preserves
the localized meter name. Percentages near zero or full capacity retain fractional precision.

The default `frame="card"` draws an outer border. Use `frame="plain"` inside an existing
card. Small sizes reduce padding from the default `size="m"`. The custom properties
`--lr-budget-meter-border-color`, `--lr-budget-meter-radius` and `--lr-budget-meter-track-bg`
style the card and track. `--lr-budget-meter-fill` colors usage up to the limit and
`--lr-budget-meter-exceeded-fill` colors usage above it.

**Heading and unit:** `headingLevel: LyraHeadingLevel = '2'` (attribute `heading-level`); an empty `label` renders no heading. The unit is passed bare to `budgetMeterValue`, so a translated message owns the spacing around `{unit}`.

**Quantity formatting:** property-only `valueFormatter?: BudgetMeterValueFormatter` uses
`BudgetMeterValueFormatter = (value: number, context: BudgetMeterFormatContext) => string`.
`BudgetMeterFormatContext { readonly locale: string; }` contains only the effective locale and is
frozen when passed to the callback. Both types are exported from
`@aceshooting/lyra-ui/components/agent-tools/budget-meter/budget-meter.class.js`.
The callback receives `used` and `limit`
independently, each normalized to a finite nonnegative number; usage is not clamped to the limit
before formatting. It must be synchronous and side-effect-free. Return nonblank plain text of at
most 65,536 UTF-16 code units per quantity. Text is escaped normally, never interpreted as markup.

The same accepted pair feeds visible value text and `aria-valuetext`. The localized
`budgetMeterValue` sentence and optional `unit` still wrap those strings; omit `unit` when each
formatted quantity already includes one. Numeric ARIA values, percentage, fill clamping and
exceeded/unavailable state retain their numeric semantics. An unset formatter, throw, nonstring,
blank or oversized result restores numeric formatting for **both** quantities. A callback that
changes the meter or requests an update invalidates its pair and is not automatically retried in
that render chain; a later external update can retry the same callback. Formatting adds no event
or slot.

```ts
import '@aceshooting/lyra-ui/components/lr-budget-meter.js';
import { formatBytes } from '@aceshooting/lyra-ui/utilities/format.js';

const meter = document.querySelector('lr-budget-meter')!;
meter.used = 10 * 1024 ** 3;
meter.limit = 50 * 1024 ** 3;
// formatBytes supplies the unit for each quantity.
meter.unit = undefined;
meter.valueFormatter = (value, { locale }) => formatBytes(value, locale) ?? '';
```

**CSS parts:**

| Part | Purpose |
| --- | --- |
| `base` | Component wrapper and semantic group. |
| `label` | Visible meter label. |
| `meter` | Budget meter (`role="meter"`), present only for a positive finite limit. |
| `track` | Meter track. |
| `fill` | Fill clamped at the limit. |
| `percent` | Localized percentage of the limit used, unclamped above 100%. |
| `value` | Actual localized used and limit quantities. |
| `unavailable` | State for a zero or invalid limit. |
| `exceeded` | Localized over-budget state. |

```html
<lr-budget-meter used="72000" limit="100000" unit="tokens"></lr-budget-meter>
```

## `lr-gen-view`

Companion element from `@aceshooting/lyra-gen`: renders a generated, catalog-validated view and reports validation, loading and action failures through `lr-gen-error`. The package root registers nothing; import `@aceshooting/lyra-gen/gen-view.js`. Its attributes, events, parts and custom properties are in `packages/lyra-gen/custom-elements.json` and the generated per-tag page.

## `lr-gen-devtools`

Companion element from `@aceshooting/lyra-gen`: read-only developer inspector for one `lr-gen-view` (tree, revision, masked binding state, live data, bounded event log, and catalog roles). The package root registers nothing; import `@aceshooting/lyra-gen/devtools.js` in development builds (or `@aceshooting/lyra-gen/devtools.class.js` without registration). Its attributes, parts and custom properties are in `packages/lyra-gen/custom-elements.json` and the generated per-tag page.

In `lr-tool-param-form`, JSON Schema numeric editors use the effective locale for digit and decimal entry and apply finite `minimum` and `maximum` to the edited field. Integer bounds are rounded inward to the nearest admissible integer.
