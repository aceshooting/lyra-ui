<!-- GENERATED from llms/agent-tools/lr-stack-trace.md -->

# `lr-stack-trace`

- **Import** `import '@aceshooting/lyra-ui/components/lr-stack-trace.js';` (stable alias, registers tag)
- **Class** `LyraStackTrace`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/stack-trace/stack-trace.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `withoutCopyButton` / `without-copy-button` since `unreleased`; use property `without-copy`; removal not before `41.0.0` — Every component with a copy control uses the same name to remove it.
- **Optional peers** none
- **Themeable via** 10 parts, 11 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-stack-trace-bg`, `--lr-stack-trace-compact-padding`, `--lr-stack-trace-max-height`; `group`: `--lr-stack-trace-compact-gap`; `internal-toggle`: `--lr-stack-trace-internal-toggle-hover-bg`; `message`: `--lr-stack-trace-compact-gap`
- [Shared guides](../index.md#library-wide-topics)

---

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

Removing the `trace` attribute clears parsed content and copies empty text; the property then
reads `''`.

**Properties:**

- `trace: string = ''` — the raw stack trace text to parse and render.
- `expandInternal: boolean = false` (attribute: `expand-internal`, reflected) — shows runs of
  internal frames inline instead of folding them behind a count-labeled toggle.
- `internalPatterns: readonly (string | RegExp)[] = DEFAULT_INTERNAL_PATTERNS` (attribute: false) —
  clone-owned, bounded, frozen file-path substrings/`RegExp`s that mark a frame as internal.
  Reassign a new array after changing the matcher sequence.
- `withoutCopy: boolean = false` (attribute: `without-copy`, reflected) — hides the
  copy-to-clipboard button for the raw trace text. `withoutCopyButton` / `without-copy-button` is its
  deprecated alias.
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
- `lr-copy-error` (`detail: { ok: false; text: string; reason:
'unsupported'|'denied'|'failed'; error: unknown }`) — the copy failed. A rejected or
  unavailable clipboard never enters the success state or emits `lr-copy`.

**Slots:** none.

**Parsing and patterns:** Python 3.11+ caret/tilde marker lines stay with their frame rather than the exception message, and WebKit `global code`/`module code` frames are selectable. Re-binding the same `internalPatterns` array keeps expanded internal runs open.

**CSS parts:** `base` (the root wrapper; respects `max-height`, tightens its padding under
`size="s"`, and drops its card chrome under `frame="plain"`), `message` (the leading error
message text for a group), `group` (one chained-error group of frames), `frame` (a selectable
frame button, carrying `data-internal` for internal frames, or a non-activatable raw row for an
unsafe location), `frame-function` (the frame's function name), `frame-location` (the frame's
`file:line:col` text), `internal-toggle` (the collapse/expand toggle for a run of internal frames),
`limit` (the resource-ceiling status when additional frames are omitted), `raw` (the verbatim fallback when zero structured frames parsed), `copy-button` (not rendered
while `without-copy`).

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
