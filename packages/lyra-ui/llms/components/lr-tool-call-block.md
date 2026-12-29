<!-- GENERATED from llms/agent-tools/lr-tool-call-block.md -->

# `lr-tool-call-block`

- **Import** `import '@aceshooting/lyra-ui/components/lr-tool-call-block.js';` (stable alias, registers tag)
- **Class** `LyraToolCallBlock`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/tool-call-block/tool-call-block.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `21.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 16 parts, 7 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `header`: `--lr-tool-call-block-header-hover-bg`
- [Shared guides](../index.md#library-wide-topics)

---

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
- `frame: LyraFrame = 'card'` (reflected; `'card' | 'plain'`) — `plain` drops the border, fill and
  rounded corners. The row then has the same box as `<lr-thinking-panel frame="plain">` and the
  disclosure entries of `<lr-activity-feed>`, so a mixed stream lines up. The divider above an
  expanded body stays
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
- `lr-copy`, `lr-copy-error`, `lr-search-change` — passthrough from the composed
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

When the code of a part it uses cannot be loaded, the component shows and announces a notice
and retries on the next update.

**CSS parts:** `load-error` (notice when a dependency fails to load),
`base` (the card), `header` (the disclosure `<button>`), `toggle` (the chevron,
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
