## `lr-export-button`

The `exportFailed` message names a failed download in the live region. Theme a format option with
`--lr-export-button-menu-item-hover-bg`, `--lr-export-button-menu-item-hover-color`,
`--lr-export-button-menu-item-active-bg` and `--lr-export-button-menu-item-active-color`. The trigger and options use `--lr-transition-interactive`.

CSV/JSON download button with extensible event-driven formats — either single-format (click exports
immediately) or multi-format (click opens a small menu).

The format menu follows the [shared surface treatment](shared/styles-and-tokens.md).

**Properties:**

- `rows: readonly Readonly<Record<string, unknown>>[] = []` (attribute: false) — assignment takes
  shallow frozen snapshots of the collection and row records (assigning the same array again is
  ignored; assign a new array to change the data); nested cell values remain opaque; the
  built-in download reads this **after** the cancelable `lr-export-request` event, so a listener that lets
  the download proceed may assign `.rows` from inside its own handler and that data is what gets
  downloaded
- `columns: readonly Readonly<LyraCsvColumn>[] = []` (attribute: false) — assignment takes a
  shallow frozen snapshot (assigning the same array again is ignored). `{ key, label }` acts as a field allow-list **and**
  CSV header-label source for **both** export formats when non-empty. Left empty, **both** CSV and
  JSON fall back to the union of the rows' own keys (`key`/`label` both set to the key name) instead
  of CSV degrading to a header-less/blank file while only JSON had a fallback — so an unconfigured
  export still produces a proper header + data file in either format
- `filename: string = 'export'`
- `getRows?: () => readonly Record<string, unknown>[]` (attribute: false) — lazy row source,
  consulted only when a built-in CSV/JSON download is actually about to be built: after a
  non-prevented `lr-export-request`, and never for a custom format this component does not serialize itself.
  When set it replaces `rows` for that download, so a consumer can export a collection it already
  holds — an `<lr-table>`'s `viewRows`, say — without copying it into this element and keeping a
  second live copy. The `columns` fallback derives its header row from the lazily supplied rows. A
  non-array return is treated as no rows, matching how `rows` normalizes one. Holes and non-object
  entries are left out of both sources, and a sparse array costs only the entries it holds; a callback
  that throws
  is reported through `lr-export-error` and the shared failure announcement, since an export whose
  data could not be collected has failed
- `bom: boolean = false` (reflected) — prepends a UTF-8 byte-order mark (U+FEFF) to the built-in
  CSV download only. Excel on Windows ignores a downloaded file's MIME charset and decodes a
  BOM-less CSV with the system ANSI code page, so accented, Arabic, CJK, and typographic characters
  render as mojibake; the BOM makes Excel detect UTF-8 and decode correctly. Google Sheets,
  LibreOffice, and Numbers already sniff UTF-8 correctly with or without it, so leaving this `false`
  changes nothing for them. Never applies to the built-in JSON download — RFC 8259 forbids a BOM
  there
- `delimiter: ',' | ';' | '\t' | 'auto' = ','` — field separator of the built-in CSV download
  (attribute `tab` also means a tab). `'auto'` is `';'` when the effective locale's decimal
  separator is a comma, else `','`. A field containing the active delimiter, a quote, CR or LF is
  quoted; formula guarding is unchanged. Never applies to JSON
- `decimal?: '.' | ',' | 'auto'` (default unset) — decimal mark of finite numbers in the built-in
  CSV download. `'auto'` uses the effective locale's mark (the lookup `delimiter="auto"` uses);
  unset (also a blank or unknown attribute) follows `delimiter`: the locale's mark with
  `delimiter="auto"`, otherwise `'.'`, so an explicit delimiter keeps its established output. With
  `delimiter="auto"` in `fr-FR` or `de-DE`, `1234.5` is written `1234,5` and `-12.5` `-12,5`, which
  comma-decimal spreadsheets read as numbers rather than text or dates. Numbers are never
  digit-grouped, keep JavaScript's exponent form for very large or small magnitudes (`1,5e-7`), and
  stay unguarded numeric cells; strings are written as given. A comma decimal under a comma
  delimiter is quoted. Never applies to JSON
- `lineEnding: '\r\n' | '\n' = '\r\n'` (attribute `line-ending`, also `lf`/`crlf`) — CSV row
  terminator
- `formats: readonly LyraExportFormatOption[] = ['csv']` (attribute: false; shallow frozen
  snapshot; assigning the same array again is ignored), where
  `LyraExportFormatOption` is the built-in `LyraExportFormat = 'csv' | 'json'` or a
  `LyraExportFormatDescriptor = { formatId: string; label: string; description?: string;
extension?: string }`. The setter accepts `readonly LyraExportFormatInput[]`. A descriptor input
may include explicit `undefined` for `description` or `extension`. The snapshot omits those
values. Descriptor labels/descriptions are consumer-supplied, already-localized
  copy. `formatId` must be nonempty and unique; malformed options and later duplicates are omitted
  first-wins before menu state, focus reconciliation, or export events. Custom format ids are
  event-only; no custom encoder is bundled
- `size?: LyraSize` — optional density on the shared `2xs` through `xl` ladder, including the
  `small`/`medium`/`large` aliases. It changes trigger and menu-row typography and padding while
  retaining the shared `--lr-icon-button-size` minimum hit-area floor. Unset preserves the established geometry
- `appearance?: LyraExportButtonAppearance` — `outlined`, `quiet`, or `plain` trigger treatment.
  `plain` is transparent at rest and adds a background on hover and press while keeping the edge
  transparent. Unset preserves the established surface, border, and text colors
- `disabled: boolean = false` (reflected) — also disables every `[part="menu-item"]` button, not just
  the trigger
- `loading: boolean = false` (reflected) — controlled busy state for an async or server-generated
  export; sets host/trigger `aria-busy` and disables the trigger and menu items. The component does
  not toggle it automatically. Focus on the trigger while it turns on is held on the host and
  returns to the trigger when it turns off
- `label?: string` — trigger button text; omission uses the localized `exportButtonLabel` default.
  Every supplied string, including `''` and `'Export'`, remains caller-owned visible copy. An empty
  or whitespace-only visible label keeps the localized default as the trigger's accessible name;
  the effective accessible name also feeds the format-choice menu's localized name
- `iconOnly: boolean = false` (attribute `icon-only`, reflected) — shows a square trigger
  with a download glyph or a supplied `icon` slot. Its name comes from `aria-label`, `label`,
  or the localized default
- `accessibleLabel: string | null = null` (attribute `aria-label`) — overrides the trigger's
  accessible name and feeds the localized format-menu name without changing the visible label.
  Presence is authoritative, so an explicit empty string is preserved; `null` restores naming from
  a nonempty visible label or the localized fallback
- `open: boolean = false` (reflected)
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — same contract as `<lr-dropdown>`:
  shows the open format menu in the browser top layer, placed `fixed` whatever
  `--lr-positioning-strategy` resolves to, so it paints above a sibling surface stacked higher than a
  `z-index`ed fixed or sticky header, toolbar or rail it sits in. No DOM node moves; it leaves the top
  layer once it settles closed, applies live while open, and without Popover API support keeps its
  ordinary `z-index`; re-placing it never moves focus. The menu
  stacks at the button's leased `--lr-overlay-stack-index`, falling back to `--lr-layer-dropdown`

**Methods:** `focus(options?)`, `blur()`, and `click()` forward to the native trigger button.

**Events:** `lr-export-request` (`detail: { format: string }`, **cancelable** — call `preventDefault()` to
substitute your own server-generated download instead of the built-in client-side one; the rows a
non-prevented built-in download serializes are read **after** this dispatch, so `.rows` assigned from
inside the listener still reaches it, and `getRows` is consulted at the same point. Removing
the export button during the request retires that download),
`lr-export-complete` (`detail: { format: 'csv' | 'json' }`, fires only after a non-cancelled
built-in download completes), `lr-export-error` (`detail: { format: 'csv' | 'json', error:
unknown }`, fires when a built-in export cannot be serialized or downloaded; the same failure is
also shown via the trigger's `trigger-error` part and announced through the shared light-DOM live
region, so a listener is needed only for additional handling; activation does not throw into
consumer code), `lr-show`, `lr-hide` (cancelable format-menu visibility transitions; self-imposed
closes caused by disablement, loading, or an unusable format list emit neither event).

**Slots:** `icon` accepts a decorative glyph beside the label or within the icon-only trigger.
Supply non-interactive content.

**CSS parts:** `trigger`, `trigger-error` (present alongside `trigger` on the same button —
`part="trigger trigger-error"` — after a built-in CSV/JSON export fails; cleared on the next export
attempt regardless of outcome — style with `::part(trigger-error)`), `menu`, `menu-item`,
`format-label`, `format-description`

**Themeable custom properties:** the trigger's paint is settable per state. At rest,
`--lr-export-button-bg`, `--lr-export-button-color` and `--lr-export-button-border`; on
hover, `--lr-export-button-hover-bg`, `--lr-export-button-hover-color` and
`--lr-export-button-hover-border-color`; while pressed, `--lr-export-button-active-bg`,
`--lr-export-button-active-color` and `--lr-export-button-active-border-color`. Each layers over whatever
the current `appearance` resolves to and leaves the other paints alone, so they are also the way to
keep `appearance="outlined"` chrome while returning its label to neutral text — `outlined` paints
the label `--lr-color-brand` and, unlike `lr-button`, this component has no `variant` of its own to
opt out. `--lr-export-button-text-transform` (default `none`) and `--lr-export-button-letter-spacing`
(default `normal`) style only the trigger label. The trigger's type and padding take `--lr-export-button-font-size` (unset, it inherits the
host font size or takes the `size` tier's), `--lr-export-button-font-weight` (default `inherit`) and
`--lr-export-button-padding-inline` (default `var(--lr-space-m)`, also over the `size` tier's; an
`icon-only` trigger stays a padding-free square). The menu rows keep their own.
`--lr-export-button-gap` (default `var(--lr-space-xs)`, constant across the `size` ladder) and
`--lr-export-button-radius` (default `var(--lr-radius)`) retune the trigger's icon/label gap and
corner radius without a `::part(trigger)` rule. Plus shared
tokens, including `--lr-popover-viewport-clamp` (default `92vw`) — the shared narrow-viewport ceiling the `menu`'s max-inline-size is `min()`ed
against, alongside its own `20rem` cap and the positioner's available space. See `lr-tour` for the
shared-clamp note.
The menu popup is a floating surface and paints from the **shared overlay-surface family**:
`--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default
`var(--lr-color-border-subtle)`) and `--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`). None is
declared on `:host`, so one declaration on `:root` — or on any ancestor, to scope it — retints this
surface together with every other floating surface in the library. `--lr-overlay-radius` (default `var(--lr-radius-container)`) is the matching corner radius.

`--lr-positioning-strategy` — the format menu reads this same cascading `absolute`/`fixed`
override documented on `<lr-popover>` when it is (re)positioned, falling back to its own `fixed`
default when nothing is set. There is no per-instance `positioning-strategy` property on
`<lr-export-button>`; set the custom property on `:root`, a theme, or one clipping ancestor to
change every unset export button beneath it.

**Optional peer deps:** none.

```html
<lr-export-button id="exp" filename="report" label="Export"></lr-export-button>
<script type="module">
  const exp = document.getElementById("exp");
  exp.rows = [{ name: "Alpha", value: 1 }];
  exp.columns = [
    { key: "name", label: "Name" },
    { key: "value", label: "Value" },
  ];
  exp.formats = ["csv", "json"]; // shows a format-choice menu instead of exporting immediately
  exp.addEventListener("lr-export-request", (e) =>
    console.log("exporting", e.detail.format)
  );

  // Custom formats supply menu copy but remain application-handled.
  exp.formats = [
    "csv",
    {
      formatId: "xlsx",
      label: "Excel workbook",
      description: "Preserves spreadsheet data types",
      extension: "xlsx",
    },
  ];
  exp.addEventListener("lr-export-request", async (e) => {
    if (e.detail.format !== "xlsx") return;
    e.preventDefault();
    exp.loading = true;
    try {
      await exportWorkbook(exp.rows);
    } finally {
      exp.loading = false;
    }
  });
</script>
```

Package-level CSV utilities (used internally, also exported for standalone use — `import {
escapeCsvField, buildCsv, downloadBlob } from
'@aceshooting/lyra-ui/components/utility/export-button/csv.js'`):

```ts
escapeCsvField(value: unknown): string   // quotes/escapes; neutralizes leading whitespace and ASCII/fullwidth =,+,-,@ formula prefixes with an apostrophe
buildCsv(rows: readonly Readonly<Record<string, unknown>>[], columns: readonly LyraCsvColumn[], options?: LyraBuildCsvOptions): string  // CRLF-joined, header row included; options.bom prepends a UTF-8 byte-order mark, options.delimiter / options.lineEnding override `,` / CRLF, options.decimal: ',' writes finite numbers with a decimal comma (default '.')
downloadBlob(content: string | ArrayBuffer, filename: string, mime: string, ownerDocument?: Document): void // triggers a browser download in the supplied document realm
```

**Known gotchas:**

- Format options are read from their direct data fields into a frozen list. Accessor-backed, missing,
  malformed, or throwing descriptor fields are ignored rather than evaluated; later menu rendering
  and `lr-export-request` events use that snapshot. The snapshot includes only direct `formatId`, `label`,
  `description`, and `extension` fields; accepted records are frozen and never reread from the
  caller. An open multi-format menu is a non-modal overlay owned by the element's
  current document: only its topmost menu handles that document's Escape, outside pointer, or Tab.
  It rebinds after document adoption; Escape or a selected export returns focus to its own trigger,
  while a Tab close permits normal document navigation. Placement uses the current trigger and panel
  geometry and remains clamped to the current document's viewport.
- CSV and JSON are the only built-in encoders. To offer XLSX/PDF/etc., pass an
  `LyraExportFormatDescriptor` and handle its `formatId` from `lr-export-request`; custom formats never trigger a
  download or `lr-export-complete` on their own. A descriptor's optional `extension` is metadata
  for that handler, not automatic filename handling.
- CSV formula-injection guarding and the deferred (5s) `URL.revokeObjectURL` (works around Safari
  cancelling in-flight downloads on immediate revoke) are genuine, safe-to-rely-on strengths.
  Finite JavaScript numbers remain numeric CSV cells (including negative and decimal values, in
  the `decimal` mark);
  caller-supplied strings such as `"-12"` still take the formula-safe text path. `NaN` and
  infinities are non-numeric values and are escaped as text.
- `bom` addresses an Excel-on-Windows-specific defect: Excel ignores a downloaded file's MIME
  charset and falls back to decoding a BOM-less CSV with the system ANSI code page, garbling
  accented, Arabic, CJK, and typographic characters. Setting `bom` prepends U+FEFF ahead of the
  CSV header row so Excel detects UTF-8. It changes nothing for Google Sheets, LibreOffice, or
  Numbers, which already sniff UTF-8 correctly either way, and it never reaches the JSON download
  under any setting — RFC 8259 forbids a BOM in JSON.
- `open` is valid only when `formats` contains more than one choice. An invalid open request is
  normalized closed without a false `lr-show`/`lr-hide` pair; shrinking an open menu to one format,
  or becoming `disabled`/`loading`, closes it and repairs focus. JSON projection safely preserves
  an own enumerable column literally named `__proto__`.
- an empty format list, including one whose descriptors are all rejected during validation,
  disables the trigger because no export action exists.
- the multi-format menu (`role="menu"`) supports full arrow-key navigation — ArrowUp/ArrowDown move
  between items (opening the menu and seeding the right one focused, if it was closed), Home/End
  jump to the first/last item once open, Escape closes it and returns focus to the trigger button,
  and a completed export also returns focus to the trigger — not just Escape/click-outside as
  before.
- the positioned menu is constrained to the inline/block space reported by the positioner, wraps
  long localized format labels/descriptions, scrolls when necessary, and disables its transition
  under reduced motion.

---

## `lr-copy-button`

For delegated copy failures, listen for `lr-copy-error`. A slotted icon can also emit `lr-error`.
Compare `event.composedPath()[0]` with the copy button to identify its own detail-less notification.

A standalone copy-to-clipboard affordance for a plain text `value` or a source element selected by
`from`. Its built-in icon button swaps to a confirmation or failure glyph once the Clipboard API
settles; a consumer-provided default-slot trigger can replace that button. The component takes no
positioning opinion of its own.

The CopyFailure example temporarily supplies a denied clipboard operation during click capture,
including after a held pointer press, then restores the original own property descriptor or removes
its temporary override when the clipboard was inherited. Pointer gestures that end without a click
do not install an override. This example does not change the clipboard contract of ordinary copy
buttons.

**Properties:**

- `value: string = ''` — the plain text to copy.
- `valueProvider?: () => string | Promise<string>` (property only) — generates text on activation
  when both `from` and `value` are empty. The trigger shows a busy indicator while the provider
  and clipboard write are pending and ignores repeated activation. A provider returning a
  promise uses a promise-backed `ClipboardItem` when supported, so the clipboard write can start
  during activation. Otherwise the button tries `writeText()` after the value resolves, subject to
  the browser's clipboard permission and activation rules. A rejected or empty result uses the
  same localized failure feedback and events as other copy failures.
- `from: string = ''` — source expression that takes precedence over `value`. `id` copies the
  element's `textContent`, `id[attribute]` copies an attribute, and `id.property` copies a property.
  Resolution prefers an element in the button's own root, then falls back to the owner document;
  a duplicate same-root id therefore wins without preventing a shadow-contained button from
  targeting an otherwise valid document-owned source.
- `copyLabel?: string` (attribute `copy-label`) — built-in button accessible name and resting
  tooltip text; omission uses localized `copy`, while an explicit empty string suppresses it.
- `successLabel?: string` (attribute `success-label`) — confirmation name/tooltip text; omission
  uses localized `copied`, while an explicit empty string suppresses it and keeps the tooltip closed.
- `errorLabel?: string` (attribute `error-label`) — failure name/tooltip text; omission uses
  localized `copyFailed`, while an explicit empty string suppresses it and keeps the tooltip closed.
- `tooltip: 'full' | 'copy' | 'none' = 'full'` (reflected) — `full` shows the resting tooltip on
  hover or keyboard focus (the focused control matches `:focus-visible` and no pointer press preceded it) and feedback after activation, `copy` shows feedback only, and `none` disables it.
- `tooltipPlacement: 'top' | 'right' | 'bottom' | 'left' = 'top'` (attribute
  `tooltip-placement`, reflected).
- `hoist: boolean = false` (reflected) — uses fixed tooltip positioning to escape clipped
  containers.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — overrides the localized
  built-in button name while leaving tooltip/feedback labels unchanged; retained Lyra alias.
  An empty or whitespace-only value falls back to the localized state label so the built-in
  icon-only trigger always remains named; remove the attribute or assign `null` for the same
  fallback.
- `disabled: boolean = false` (reflected)
- `size?: LyraSize` (reflected) — optional built-in trigger density on the shared `2xs` through
  `xl` ladder; `small`/`medium`/`large` alias `s`/`m`/`l`. Scales the minimum hit area, glyph font
  and corner radius. Unset preserves the established icon-button footprint and inherited font;
  custom default-slot triggers keep their own geometry.
- `feedbackDuration: number = 1000` (attribute `feedback-duration`) — milliseconds before the
  confirmation **or** the failure state returns to the copy icon; the default matches
  `wa-copy-button` and `sl-copy-button`. A non-finite value falls back to `1000` rather than
  leaving the state stuck; a negative one clamps to `0`.

**Methods:** `focus(options?)`, `blur()` and `click()` forward to the active built-in or custom
trigger. `getToolbarActions(): readonly LyraToolbarAction[]` implements the public logical-toolbar
provider protocol with one stable action whose id is `copy`; its focus, roving tab index, disabled
state, and composed-event matching follow the active trigger without exposing that node. Its
`releaseTabIndex()` action method lets a parent stop managing its tab index on disconnect, adoption,
trigger replacement, and parent departure: an untouched author-supplied `tabindex` is restored,
while a newer author change is never overwritten.

**Events:**

- `lr-copy` (`detail: LyraClipboardWriteSuccess`, `{ ok: true; text: string }`) — fires only after
  the owning browsing context's clipboard write fulfills. The detail is a frozen shared outcome.
- `lr-error` (no detail) — bubbling, composed, non-cancelable notification that source resolution
  or clipboard writing failed.
- `lr-copy-error` (`detail: LyraClipboardWriteFailure`,
  `{ ok: false; text: string; reason: LyraCopyErrorReason; error: unknown }`) — the frozen detailed
  failure outcome. `reason` is `'unsupported'` (no Clipboard API), `'denied'`
  (`NotAllowedError`/`SecurityError`) or `'failed'` (including a missing/empty source and other
  platform failures); the error field contains the original platform or component-created error.
- `lr-toolbar-actions-change` (no detail) — bubbling/composed coordination event emitted when the
  logical action's disabled state or backing trigger changes, so an enclosing
  `<lr-message-actions>` can repair its roving tab stop.

The nested tooltip's `lr-show`/`lr-after-show`/`lr-hide`/`lr-after-hide` lifecycle is internal
implementation detail and is contained at the copy-button boundary; it is not part of this event
surface and cannot be canceled through an ancestor of `<lr-copy-button>`.

**Slots:** default custom trigger, plus `copy-icon`, `success-icon`, and `error-icon` overrides for
the built-in button. Exactly one named icon is rendered at a time.

**CSS parts:**

- `base` / `button` — the built-in trigger, a composed `<lr-icon-button>`. It owns the
  accessible name, the activation and every state part below; its background, radius, hover/press
  mixes, focus ring and hit-area floor come from `--lr-icon-button-*`.
- `base-control` — the composed `<lr-icon-button>`'s own native `<button>`. A rule that set
  `background`/`border`/`padding` through `::part(base)` moves here, or onto the token.
- `base-success` — added to the button's part list while the confirmation shows
  (`part="base button base-success"`).
- `base-error` — the same while the failure state shows (`part="base button base-error"`).
- `copy-icon`, `success-icon`, `error-icon` — the resting, confirmation and failure glyphs. Exactly
  one is rendered at a time; all three are `aria-hidden`.
- `feedback` — the visually hidden, `aria-hidden` mirror of the outcome text. Empty at rest, so
  nothing is announced before a real outcome. It carries no live-region role of its own: the
  announcement goes to the library's shared **light-DOM** polite region, appended to the consumer's
  `<body>` and marked `data-lr-live-region="polite"`, because a live region inside a shadow root is
  not reliably announced (JAWS with Firefox ignores one outright). Assert against that
  document-level region rather than `::part(feedback)`; the part is a styling and inspection
  surface, and still tells you what the button last announced.
- `copy-button` — the Web Awesome-named outer wrapper (the nested tooltip element holding the trigger).
- `tooltip__base`, `tooltip__base__popup`, `tooltip__base__arrow`, `tooltip__body` — exported nested
  tooltip parts.

**CSS custom states:** `success` and `error`. The retained `base-success`/`base-error` part names
remain available for shadow-part styling.

**Themeable custom properties:** `--success-color` (default `var(--lr-color-success)`) and
`--error-color` (default `var(--lr-color-danger)`), plus shared hit-area, text, focus, transition,
and disabled-opacity tokens.

**Optional peer deps:** none.

```html
<code id="install-command">npm install @aceshooting/lyra-ui</code>
<lr-copy-button
  from="install-command"
  copy-label="Copy install command"
  success-label="Install command copied"
  tooltip-placement="right"
  hoist
></lr-copy-button>
```

Handling the failure path — the button already shows and announces it, so a listener is only needed
for an application-level fallback:

```html
<lr-copy-button
  id="copy"
  value="npm install @aceshooting/lyra-ui"
></lr-copy-button>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-copy-button.js";

  const button = document.getElementById("copy");
  button.addEventListener("lr-copy", (event) =>
    trackCopySuccess(event.detail.text)
  );
  button.addEventListener("lr-error", () => showCopyFallback());
  button.addEventListener("lr-copy-error", (event) => {
    // event.detail.reason is 'unsupported' | 'denied' | 'failed'
    if (event.detail.reason === "unsupported")
      selectTextForManualCopy(event.detail.text);
  });
</script>
```

The closed-set and error-reason types are exported alongside the class:

```ts
import type {
  LyraClipboardWriteFailure,
  LyraClipboardWriteOutcome,
  LyraClipboardWriteSuccess,
  LyraCopyButtonTooltip,
  LyraCopyButtonTooltipPlacement,
  LyraCopyErrorReason,
} from "@aceshooting/lyra-ui/components/utility/copy-button/copy-button.class.js";
```

**Known gotchas:**

- The button enters "Copied" only after `navigator.clipboard.writeText()` resolves. A rejection
  renders the failure glyph, announces the localized failure text through the shared polite region
  mirrored by `[part="feedback"]`, and emits `lr-error` plus `lr-copy-error`. `lr-copy` is the
  success-only outcome; track activation attempts from the initiating click.
- An empty `value`, missing `from` target/member, or empty resolved source is an error; no clipboard
  write is attempted. `from` always wins over `value`, including when it is invalid.
- `navigator.clipboard` is absent in insecure contexts/older browsers, and some engines throw
  synchronously rather than rejecting. Both arrive at the same failure path (`unsupported` for the
  missing API, `denied`/`failed` for a real rejection) — there is no silent success left.
- Changing `value`/`from`, or disconnecting, clears any in-progress confirmation/failure
  immediately. A write that settles after that change, or after the button was disabled, is
  discarded.
- Host `aria-describedby`/`aria-labelledby` are projected onto the built-in button and restored
  after the button is moved or reconnected.
- A custom default-slot trigger supplies its own semantics and accessible name; built-in icon
  slots, `button`/`base` parts, and `aria-label` forwarding apply only to the built-in button.
- The failure is signalled on four channels — a different glyph, a different accessible name, the
  live-region announcement, and only then colour — so it survives a monochrome or high-contrast
  rendering.
- Copy affordance strings are localizable: `copy` (`'Copy'`), `copied` (`'Copied!'`) and
  `copyFailed` (`'Copy failed'`), overridable per instance through `.strings` or app-wide through
  `registerLyraLocale()` (see `llms/shared.md`). Explicit `*-label` properties take precedence.
- Native `dir`/`lang` remain inherited global attributes. The component is not form-associated.
- Use `size="2xs"` or `size="xs"` for dense metadata or action rows. A selected tier follows the
  shared form-control height, font and radius inputs (`--lr-theme-form-control-height-<tier>`,
  `--lr-theme-font-size-*`, `--lr-theme-form-control-radius`); larger icon content still grows the
  trigger beyond its minimum box. The composed icon button retains its coarse-pointer/no-hover
  floor of 2.75rem/44px for every tier. Public `--lr-icon-button-*` paint tokens and
  `::part(base-control)` still reach the native control.
- With `size` unset, the built-in trigger uses the shared `--lr-icon-button-size` floor
  (2.25rem by default). Ancestor `--lr-icon-button-size-scope` or `--lr-theme-icon-button-size`
  inputs keep working; setting `--lr-icon-button-size` on the copy-button host does not cross the
  composed child's token declaration. Removing `size` or assigning an unsupported value restores
  that established geometry and ancestor override behavior.

---

## `lr-resize-observer`

Lifecycle-managed wrapper around the native `ResizeObserver`. It observes all element children in
the default slot and emits a composed event, while adding no layout of its own.

**Properties:** `disabled: boolean = false` (reflected) and `box: 'content-box' | 'border-box' |
'device-pixel-content-box' = 'content-box'` (reflected).

**Events:** `lr-resize` with a frozen `Readonly<{ entries: readonly ResizeObserverEntry[] }>`
detail. The sequence is detached and bounded while each native observer entry retains identity.
If a target rejects observation both with the requested box and without options, the other
targets can still be observed.
Because this event bubbles and is composed, a listener on a layout ancestor can distinguish its
own resize event from an observed child's event with `event.target === event.currentTarget`.

**Slots:** default observed elements. **CSS parts:** `base`.

---

## `lr-intersection-observer`

With a named root, observation begins when the matching ID is present in the host tree or document.

Lifecycle-managed wrapper around the native `IntersectionObserver`. It observes all element children
in the default slot and emits a composed event, while adding no layout of its own.

**Properties:** `disabled: boolean = false` (reflected), `rootMargin: string = '0px'` (attribute
`root-margin`), `threshold: number | number[] | string = '0'` (the mapped attribute form accepts
space-separated values), `root: Element | string | null = null` (an element or mapped element ID, looked up in the host's
tree before the document),
`intersectClass: string = ''` (attribute `intersect-class`, toggled on each target), and `once:
boolean = false` (reflected; unobserves a target after its first intersection). A once-consumed
target is omitted from subsequent entries, including entries in the same native batch. It
stays consumed across option-driven observer rebuilds and disconnect/reconnect cycles;
setting `once` to false is the explicit reset boundary.

The browser capability is optional. A missing or throwing owner-window lookup or unavailable
constructor leaves that rebuild inert rather than leaking an exception; an initial construction
failure retries once with safe default options. Individual `observe`, `unobserve`, and `disconnect`
failures are contained, so later valid targets and later rebuilds can still observe. Callbacks are
tied to the current owner document, so a detached or adopted wrapper cannot emit a stale batch.
Threshold collections inspect at most their first 10,000 direct data entries. Malformed or
accessor-backed entries are skipped; a valid prefix remains active, while an entirely unusable value
falls back to threshold `0`. A new array with the same thresholds does not rebuild the observer.

**Events:** mapped `lr-intersect` once per entry with `{ entry }`, plus the existing batch alias
`lr-intersection` with a frozen
`Readonly<{ entries: readonly IntersectionObserverEntry[] }>` detail. The batch sequence is
detached and bounded while each native observer entry retains identity.

**Slots:** default observed elements. **CSS parts:** `base`.

---

## `lr-mutation-observer`

Lifecycle-managed wrapper around the native `MutationObserver`. All element children in the default
slot are observed and their mutation records are emitted as a composed event; the wrapper itself
adds no layout.

**Properties:** `disabled: boolean = false` (reflected), `childList: boolean = false` (attribute
`child-list`; **changed in 8.0.0** from Lyra's former `true` default, so opt in explicitly when
needed; reflected), `attr: string | null = null` (reflected; `*` observes every attribute; otherwise a
space-separated filter), `attrOldValue: boolean = false` (`attr-old-value`), `charData: boolean =
false` (`char-data`), and `charDataOldValue: boolean = false` (`char-data-old-value`); all four
mapped attributes reflect. Plus `withoutSubtree: boolean = false` (attribute `without-subtree`;
observes only the slotted elements themselves, not their descendants), and programmatic
`attributeFilter: string[] = []` (neither reflects). The native subtree option defaults to true;
set `without-subtree` to observe only the slotted elements themselves. Attribute observation is
enabled by `attr`, `attr-old-value` or `attributeFilter`; `attr="*"` selects all attributes.


The browser capability is optional. A missing or throwing owner-window lookup, or an unavailable or
throwing constructor, leaves that rebuild inert rather than leaking an exception. Individual
`observe` and `disconnect` failures are contained, so later valid targets and later rebuilds can still observe.
Callbacks from a retired document are ignored after disconnect or adoption. `attributeFilter` is
snapshotted into a bounded own-data copy when configuring the observer (examining at most its first
10,000 direct data entries; assign a new array to re-snapshot); malformed or accessor-backed entries
are skipped, a valid prefix remains active, and an entirely unusable value falls back to an empty
filter. A new array with the same names does not rebuild the observer.

**Events:** `lr-mutation`; its detail and bounded readonly record sequence are frozen. Changing the observed options delivers any records already queued under the old options first.
`detail.records` and mapped `detail.mutationList` reference the same sequence, while each native
`MutationRecord` retains identity.

**Slots:** default observed elements. **CSS parts:** `base`.

---

## `lr-json-viewer`

Its composed icon-button controls read the shared `--lr-icon-button-bg`, `--lr-icon-button-border`, `--lr-icon-button-color` and `--lr-icon-button-radius` tokens for their resting paint. Their hover and pressed paint follow `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`, `--lr-icon-button-hover-color` and `--lr-icon-button-active-color`.

Local searches ignore case and accents in keys and values. Navigating a match scrolls the viewer within
its own bounds. An overflowing tree becomes a keyboard tab stop named by the host’s `aria-label` or the
localized `jsonViewerLabel`. `--lr-json-viewer-toggle-hover-bg`, `--lr-json-viewer-toggle-hover-color`,
`--lr-json-viewer-toggle-active-bg`, `--lr-json-viewer-toggle-active-color`,
`--lr-json-viewer-copy-hover-bg`, `--lr-json-viewer-copy-hover-color`,
`--lr-json-viewer-copy-active-bg` and `--lr-json-viewer-copy-active-color` set the action colors independently of the row.

A collapsible, copyable tree view for an arbitrary JSON-serializable value (object, array, string,
number, boolean, null, or `undefined`). Serves as a fallback renderer wherever a raw payload needs
inspecting without a bespoke view. Assignment creates one bounded, frozen graph from own enumerable
data descriptors. It never invokes getters or object-conversion hooks; accessor/reflection-failed
branches and function or symbol leaves are omitted, while bigint is retained as decimal text.
Rendering, searching, toolbar copy, and per-node copy all use that same owned graph, so later
mutation or revocation of the supplied object cannot change a displayed or copied value. Ordinary
aliases, cycles, and sparse-array holes are retained. Expand/collapse state is keyed by structural path (not object
identity), so it survives a `data` reassignment that keeps the same shape — e.g. a streaming result
reassigned as a fresh object per patch. A container value that self-references (directly or through a longer cycle)
renders as a leaf `Circular reference` marker (`data-type="circular"`) instead of recursing — no
stack overflow on cyclic `data`.

**Host sizing:** the host is a block with `container-type: inline-size` so automatic row layout
responds to its own allocation. Inline-size containment replaces content-based intrinsic sizing
with `contain-intrinsic-inline-size: var(--lr-size-20rem)` (20rem by default). This fallback prevents a shrink-to-fit
viewer from collapsing, but it is not a minimum width required by the JSON content. Shrink-to-fit
parents and automatic grid tracks can size from that fallback rather than the available column.
Changing `layout` controls key/value arrangement; it does not remove host containment.

Give a narrow panel an allocation from its surrounding layout, and use a zero-minimum grid track
instead of a content-sized `auto` track (or the automatic minimum of a bare `1fr`):

```js
import '@aceshooting/lyra-ui/components/lr-json-viewer.js';
```

```html
<div class="json-panel"><lr-json-viewer aria-label="Response"></lr-json-viewer></div>
```

```css
/* The surrounding layout supplies this panel's available inline size. */
.json-panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  inline-size: 100%;
  min-inline-size: 0;
}
.json-panel > lr-json-viewer { min-inline-size: 0; }
```

The parent track/allocation is the important constraint: `min-inline-size: 0` on the viewer alone
does not change a content-sized parent's sizing rule. In a shrink-to-fit composition, first give
the panel a definite or otherwise constrained available inline size. Preserve containment so the
`layout="auto"` container query can continue following the viewer's width.

Removing `query` clears matches while retaining null property readback. Before any match is active,
`searchPrevious()` selects the final match; later next/previous navigation wraps. Navigation may
reopen the selected match’s ancestors while unrelated manual collapse remains intact.

**Complete provider hierarchy:** `treeSource: JsonViewerTreeSource | undefined`
(attribute: false) supplies a complete logical hierarchy without flattening it or copying it into
`data`. A defined provider takes display precedence; invalid defined input shows a localized source
error. Setting `undefined` restores the current `data`. A same-task DOM move keeps the loaded provider
rows, search and copy state; a genuine disconnect releases them a microtask later and reprojects on
reconnect. `maxNodes` and `expandDepth` govern only
the legacy `data` route; `maxHeight` also constrains the source scroller.

```ts
import type { JsonViewerTreeSource } from
  "@aceshooting/lyra-ui/components/utility/json-viewer/json-viewer.class.js";
import type {
  LyraHierarchyProjection, LyraHierarchyRow, LyraInspectionNode,
  LyraSourceSearchRequest, LyraSourceSearchResult,
} from "@aceshooting/lyra-ui/data-sources.js";
```

`JsonViewerTreeSource` is `LyraHierarchySource<LyraInspectionNode, LyraHierarchyQuery>`.
Its immutable `revision` is a nonempty string or finite number identifying provider state. `project(request)` receives revision, locale,
abort signal, previous opaque `state` (initially `null`), `{ search: query, hiddenKinds: [] }`, and
an action such as `reset`, `toggle` or `reveal`. It returns `{ state, total, rows, focusIndex? }`:
`total` counts every logical node, including collapsed nodes; `rows.count` is the complete visible
preorder, with `rows.count <= total`. Counts are safe nonnegative integers. The nonempty opaque
state token is at most 65,536 UTF-16 units. `rows` supports indexed `itemAt`/`keyAt`/`indexOfKey`,
or asynchronous `read` with required `indexOfKey`; there is no full-tree lookup scan.

Each `LyraHierarchyRow<LyraInspectionNode>` supplies a globally unique nonblank `key`, `parentKey`,
one-based logical `level`/`position`, exact sibling `setSize`, `childCount`, `expanded`, `selected`,
and optional `disabled`/`selectionState`. Its closed own-data `value` supplies string `name`,
string `path` equal to the row key, optional string `value`, and a `kind` from
`'object' | 'array' | 'scalar' | 'element' | 'attribute' | 'text' | 'comment' | 'processing-instruction'`.
Keys and each inspection string are at most 65,536 UTF-16 units. The admitted row cache, staging,
one separately retained focused row and opaque state share a 2,000,000-unit payload budget;
oversized rows/pages fail visibly instead of clipping a result. The source view mounts at most
301 rows and caches four 100-row pages, plus at most one focused row. Range reads request at most
100 rows with at most two physical reads pending; projection calls serialize with only the latest
replacement queued. Global key uniqueness and immutable snapshot consistency remain provider-owned.

`revealSourceKey(key: string): Promise<boolean>` asks the provider to open ancestors and focus its
exact returned row. It resolves `false` for absent, failed, canceled or obsolete targets. Compact
keys support deeply nested sources without allocating a full ancestor path; logical ARIA depth
and sibling positions remain exact while visual indentation clamps at 32 levels. Provider
projections own expansion. Reassign even the same source object, or call a keyless
`requestUpdate()`, after changing its revision/state. Locale changes, reconnect and adoption refresh
the projection; named presentation updates reuse accepted data. Replacement, refresh, query changes
and lifecycle cancellation revoke older search, reveal and copy effects. Providers should honor
abort signals; ignored aborts retain their physical request permits until settlement.

Source `query`/`runSearch()` uses optional provider `search({ revision, locale, signal, query,
limit })`, which returns `{ hits: [{ key }], total, exhaustive }`. Search covers the complete
logical hierarchy, counts matching nodes rather than separate key/value occurrences, and retains
at most 10,000 hits regardless of `maxNodes`; query length is at most 4,096 UTF-16 units. Search-hit
keys share a separate 2,000,000-unit budget. `exhaustive` means every global hit was returned;
`total` is the known global total or `null`. `lr-search-change` retains
`{ query, matchCount, matchCountExact, activeIndex }`; unavailable, partial, invalid and over-budget
results never claim exactness. The initial cursor is `-1`. `searchNext()`/`searchPrevious()` reveal
retained hit keys without rerunning global search. `search-status` discloses unavailable/partial
search, and clearing the query clears its hits and cursor.

Source copy controls require both `copyable` and a callable provider `copy`. The request includes
revision, locale, abort signal, `key`, `scope` and `maxBytes`: scalar rows use `'node'`, containers
`'subtree'`, and the toolbar uses `'document'` with `key: null`. The provider must return complete
text within 25 MiB UTF-8; the component never serializes loaded rows as a substitute. Provider or
byte-budget failures show localized copy failure without clipboard events. A current platform
write retains the frozen `lr-copy`/`lr-copy-error` outcome and clipboard-only `lr-error` contract.
Source-only parts are `source-list`, `source-row`, `source-toggle`, `source-label`, `source-status`,
`source-error`, and `search-status`; `base`, `tree`, `toolbar`, `key`, `value`, and `copy-button`
also apply. The flat source rows own logical treeitem semantics.

**Properties:**

- `data: unknown` (attribute `false` — property-only, not settable via an HTML attribute)
- `maxNodes: number = 5000` (attribute `max-nodes`) — the shared admission, search and render
  node budget for `data`; effective range 1–50,000. Finite fractions truncate and values clamp to that range;
  non-finite inputs use 5,000. Changing it re-admits the retained original `data`, so raising the
  budget does not require reassigning `data`. The depth ceiling remains 100, and the existing
  localized `limit` part discloses traversal truncation.
- `expandDepth?: number` (attribute `expand-depth`) — nodes at or beyond this nesting depth
  (root = `0`) start collapsed, so only the levels above it start expanded; omitted/`undefined`
  means nothing auto-collapses
- `maxHeight: string = ''` (attribute `max-height`) — a CSS length (e.g. `"20rem"`); once set, the
  viewer scrolls internally past this height instead of growing the page. Source mode otherwise
  uses `--lr-json-viewer-max-height`, then a `var(--lr-size-20rem)` height ceiling. Values that do not parse
  as CSS `max-height`, contain declaration breaks, or contain `url()` are ignored, leaving
  `--lr-json-viewer-max-height` in control
- `layout: 'auto' | 'inline' | 'stacked' = 'auto'` (type `LyraJsonViewerLayout`) — how a scalar row places
  its key and value. `'auto'` keeps them side by side while the viewer's own inline size is at
  least 30rem and stacks them below that, through a container query on the viewer's allocation
  (not the viewport), so a viewer in a phone-width tool-call panel stacks without configuration.
  `'stacked'` always puts the value on its own line under its key, aligned with the key, keeps
  the per-node copy button on the key's line, and tightens rows: leaf rows drop the
  icon-button-sized floor their hidden toggle spacer otherwise imposes and lines use the snug
  line height, while real expand/collapse toggles keep their full hit area. `'inline'` keeps the
  side-by-side row at every width. Unknown values fall back to `'auto'`. Applies to the `data`
  tree; `treeSource` rows keep their fixed virtualized layout. In every layout a key offers line
  breaks after `_`, `-`, `.`, `/`, `:` and `@` and between a lower-case and an upper-case letter,
  so `monthly_contribution_amount` wraps between its words; a single overlong segment still breaks
  anywhere as a last resort.

  ```html
  <lr-json-viewer layout="stacked"></lr-json-viewer>
  ```
- `copyable: boolean = false` (reflected) — shows copy-to-clipboard affordances: one for the whole
  value, plus one per node
- `query: string = ''` — with `treeSource` unset, case- and accent-insensitive substring match against
  keys/values; matches are highlighted and their ancestors auto-expanded. Source matching is
  provider-owned as described above

**Search methods:** `runSearch(query)` sets the declarative `query` property and awaits the recompute,
resolving the match count. `searchNext()`/`searchPrevious()`
advance/step back a match cursor
(wrapping), reveal that selected match even when one of its ancestors was explicitly collapsed,
mark it as the active `aria-current` result, announce its position, and scroll it into view;
they resolve `false` when there are no matches. `clearSearch()` resets `query` to `''`, clearing all
matches and the cursor.

**Events:** With `treeSource` unset, `lr-copy` (`detail: LyraClipboardWriteSuccess`, `{ ok: true; text: string }`) — fired by
the top-level copy button or a per-node one only after the owning browsing context's clipboard write
fulfills. `lr-error` (no detail) and `lr-copy-error` (`detail: LyraClipboardWriteFailure`) fire when
serialization or clipboard writing fails; the detailed frozen outcome carries `ok: false`, the
attempted text, a reason of `'unsupported' | 'denied' | 'failed'`, and the original error. Failures
announce localized `copyFailed`; the raw platform error is never rendered. The activated button also
shows the localized `copied`/`copyFailed` text for 1.5 s. Copying a circular
`data` value serializes safely, substituting the same `Circular reference` marker the tree view
renders, instead of throwing. `lr-search-change`
(`detail: { query, matchCount, matchCountExact, activeIndex }`) —
fired whenever the search query, match count, or active-match cursor changes, from
`runSearch()`/`searchNext()`/`searchPrevious()`/`clearSearch()`, or a direct `query`/`data`
property write. `matchCountExact` is `false` when the bounded traversal only proves a lower bound;
the rendered count uses an “at least” prefix in the same case.

**Slots:** none — the tree is rendered from `data` or `treeSource`.

**CSS parts:** `base` (root scroll container, respects `max-height`), `toolbar` (wrapper around the
top-level copy button, only rendered when `copyable`), `tree` (wrapper around the rendered node
tree; a host `aria-label` is forwarded here), `row` (every structural opening/value and
closing-delimiter row), `key` (an object property key or array index label, `data-match` while it matches `query`,
`data-active` while it is the current `searchNext()`/`searchPrevious()` cursor position),
`value` (a primitive value's text — carries `data-type` of
`string`/`number`/`boolean`/`null`/`undefined`/`circular` for per-type coloring, `data-match`
while it matches `query`, and `data-active` while it is the current cursor position), `bracket` (a
`{`, `}`, `[`, or `]` delimiter), `toggle` (a container node's expand/collapse button; hidden but
present for row alignment on leaf/empty nodes),
`copy-button` (a copy-to-clipboard button — the top-level one in `toolbar` (aria-label "Copy JSON to
clipboard") or a per-node one (aria-label `Copy ${key/type}`, e.g. "Copy age"); only rendered when
`copyable`), `limit` (the localized notice rendered below the tree when the depth/node traversal
budget truncates rendering or search — absent entirely for any document within budget)

With `treeSource` set, additional CSS parts are `source-list` (bounded provider virtual viewport), `source-row` (flat
logical tree item and focus owner), `source-label` (row content), `source-toggle` (expand/collapse
or retry button), `source-status` (loading, full-source count or empty text), and `source-error`
(localized projection or row failure).
`search-status` discloses unavailable or partial global provider search.

Collapsed arrays retain their exact safe `.length` while admission keeps every element; an array
truncated by `max-nodes` or the inspection budget previews “at least” its retained length. A broad object whose key count itself exceeds
the traversal budget uses an “at least” preview rather than presenting the retained prefix as a
false total. Per-row copy actions remain visible by default on coarse-pointer/no-hover devices;
fine-pointer users retain the hover/focus reveal.

Active-match position changes are appended to Lyra's shared light-DOM polite announcement sink.
The shadow tree keeps only an `aria-hidden` text mirror, so the same result is not announced twice;
initial connection and reconnection—including a detached cursor update whose render settles during
reattachment—do not replay the current cursor. Search navigation while the viewer or a composed
ancestor is accessibility-hidden also stays silent. After cross-document adoption, smooth-scroll
motion preferences and best-effort clipboard writes use the viewer's current owner window.

**Themeable custom properties:** `--lr-json-viewer-max-height` (default `none` — grows with content
until `max-height` is set), `--lr-json-viewer-font` (default `var(--lr-font-mono)`),
`--lr-json-viewer-match-bg` (default `var(--lr-color-warning-quiet)`) — background, and surrounding
box-shadow, of a key/value that currently matches `query`. Component-scoped indirection over the
shared `--lr-color-warning-quiet` token, so a consumer can retheme just this search-match highlight
without repainting every other warning-toned surface that reads the same shared token;
`--lr-json-viewer-row-hover-bg` (default `var(--lr-color-brand-quiet)`) — structural-row hover
background;
`--lr-json-viewer-active-outline` (default `var(--lr-focus-ring-color)`) — outline color for the
current imperative search match; `--lr-json-viewer-string-color` (default
`var(--lr-color-success)`), `--lr-json-viewer-number-color` (default `var(--lr-color-brand)`),
`--lr-json-viewer-boolean-color` (default `var(--lr-color-warning)`), and
`--lr-json-viewer-null-color` (default `var(--lr-color-text-quiet)`) — per-value-type color hooks.
Plus shared
tokens `--lr-color-border-subtle`,
`--lr-color-surface/-text/-text-quiet/-brand/-brand-quiet/-success/-warning/-warning-quiet`,
`--lr-radius`, `--lr-space-xs/-s/-l`, `--lr-focus-ring-width/-color/-offset`,
`--lr-transition-fast`.

**Optional peer deps:** none.

```ts
import { html } from "lit";
import "@aceshooting/lyra-ui/components/lr-json-viewer.js";

html`<lr-json-viewer
  .data=${apiResponse}
  copyable
  max-height="24rem"
  query=${query}
></lr-json-viewer>`;
```

```html
<lr-json-viewer copyable max-height="24rem"></lr-json-viewer>
<script type="module">
  document.querySelector("lr-json-viewer").data = {
    hello: "world",
    items: [1, 2, 3],
  };
</script>
```

**Known gotchas:**

- `data` is property-only (`attribute: false`) — it must be set via `.data = ...` or a lit-html `.data=${...}`
  binding, never as a plain HTML attribute.
- Search highlighting auto-expands only the _ancestors_ of a match, not the whole tree — a
  non-matching sibling subtree elsewhere stays collapsed (or expanded) exactly as it already was.
- An explicit per-node expand/collapse (from clicking a node's `toggle` button) overrides
  `expandDepth` and declarative search-driven auto-expansion for that path. Imperative
  `searchNext()`/`searchPrevious()` navigation may reopen the ancestors of the selected result so
  the active match is never hidden; otherwise the override persists until `data` is reassigned with
  a different shape.
- Per-node copy buttons call `stopPropagation()` on click so clicking one doesn't also toggle the
  row's expand/collapse state.
- Whole-value copy always produces text, including for a root `undefined`, `Symbol`, or function
  that native `JSON.stringify()` would otherwise return as no value.

---

## `lr-live-region` (+ the `Announcer` helper)

A throttled screen-reader announcement helper, split into a DOM-free coalescing engine (the
`Announcer` class), the shared light-DOM region a flush writes into (`acquireAnnouncementSink()`),
and a real custom element that composes both. The two helpers are public — part of the curated,
semver-covered `utilities/` surface documented in `llms/shared.md`, not internals:

The Basic example’s controls announce through its sibling live region; both first and repeated
messages appear in the visible log and the light-DOM announcement sink.

```ts
import {
  Announcer,
  acquireAnnouncementSink,
} from "@aceshooting/lyra-ui/utilities/announcer.js";
```

The `.js` is required (`./utilities/*` maps straight onto `./dist/utilities/*`). Both symbols are
also re-exported from the extensionless `@aceshooting/lyra-ui/utilities` barrel and from the package
root, but the single-helper subpath above is the form to copy — it reaches nothing else.

### `Announcer` — `@aceshooting/lyra-ui/utilities/announcer.js`

Not a custom element — the `Announcer` class itself is pure timing/coalescing logic with no DOM
dependency, composed by `<lr-live-region>` (below) and intended for reuse by any other component
that needs throttled announcements (a stream-status indicator, a tool-call chip's status
transitions, a chat message's streaming state). The same module also exports the DOM half a flush
writes into — `acquireAnnouncementSink()`, documented after `Announcer` below.

Streaming UIs (token-by-token chat responses, progress ticks, etc.) naturally produce far more
candidate announcements than a screen-reader user can usefully absorb — reading every incremental
chunk aloud is spam, not information. `Announcer` collapses a burst of `announce()` calls arriving
within `throttleMs` of the _first_ call in that burst down to a single trailing-edge flush of the
latest text: superseded intermediate text is dropped outright, never queued or concatenated.

- `new Announcer(options: AnnouncerOptions)` where
  `AnnouncerOptions = { throttleMs?: number /* = 500 */; onFlush: (text: string) => void;
timerHost?: AnnouncerTimerHost }`. `AnnouncerTimerHost` is the minimal numeric-handle
  `setTimeout`/`clearTimeout` surface implemented by a browser `Window`; omit it to use ambient
  timers.
- `announce(text: string, options?: AnnounceOptions)` where `AnnounceOptions = { force?: boolean }` —
  queues `text`, overwriting whatever an earlier call in the same burst queued. Only the _first_
  call of a burst schedules the flush timer, so the deadline stays anchored to that first call
  rather than being pushed back by every subsequent call. `{ force: true }` bypasses any
  in-progress window and flushes immediately, so a terminal message (e.g. "response complete") is
  never swallowed mid-burst.
- `cancel()` — drops any pending (not yet flushed) text without invoking `onFlush`.
- `setTimerHost(timerHost: AnnouncerTimerHost)` — rebinds scheduling and cancellation, for example
  after a component is adopted into another document. A pending burst is canceled on the previous
  host and rescheduled on the new one without losing its latest text.
- `pendingText: string | undefined` — the latest text awaiting flush, if a burst is in progress.
- `isPending: boolean` — whether a flush is currently scheduled.
- `throttleMs` — a plain public field, safe to change between bursts; a flush already scheduled
  keeps the deadline it was scheduled with.

### `acquireAnnouncementSink()` — `@aceshooting/lyra-ui/utilities/announcer.js`

The shared live region announcements actually land in. A live region rendered **inside a shadow
root is not reliably announced** — JAWS with Firefox ignores one entirely — so every announcement
this library makes goes into a visually hidden element in the _host document's_ light DOM instead.

- `acquireAnnouncementSink(politeness: AnnouncementPoliteness, options?: AnnouncementSinkOptions)`
  where `AnnouncementPoliteness = 'polite' | 'assertive'` and
  `AnnouncementSinkOptions = { document?: Document /* = the ambient document */; source?: Element;
messageTtlMs?: number /* = 5000 */ }`. Library components pass their host as `source`, which
  prevents a document-level region from speaking while that source or a composed ancestor is
  `hidden`, `inert`, `aria-hidden`, CSS-hidden, or in a closed `<details>` content branch;
  standalone consumers can do the same. A box-generating source also stays silent while skipped by
  `content-visibility:auto`. Browsers report every `display:contents` source as false from
  `checkVisibility()` whether its semantics are exposed or not, so the helper uses the explicit
  authored/CSS/closed-details gates for that boxless case and cannot distinguish an auto-skipped
  subtree; bind `source` to a semantic box when that exact distinction matters. A source adopted
  away from the acquired `document` also fails closed until its owner reacquires a sink.
  Returns an `AnnouncementSink` handle: `element`, `politeness`, a writable `messageTtlMs`,
  `announce(text: string): boolean` (`true` when the message is accepted, `false` when it is
  dropped) and `release(): void`.
- One region per `(document, politeness)` pair, shared by every consumer and **ref-counted**: it is
  mounted on the first `acquire()` and removed from the DOM when the last handle `release()`s.
  Mounting happens at acquire time, ahead of any text, because assistive tech has to have been
  observing a region _before_ content arrives for the change to be announced at all.
- `announce()` **appends a child node** (`aria-relevant="additions"`, `aria-atomic="false"`) rather
  than rewriting one text node. That is what makes an identical repeat announce a second time — no
  clear-then-restore-across-a-frame dance is needed — and each appended node is swept after
  `messageTtlMs`, so returning focus to the page never finds stale text to re-read. Empty text is
  ignored. Sweep and release cancellation use the selected document's `defaultView` timer realm,
  so an iframe-owned sink does not leave parent-window timers retaining its messages. `announce()`
  after `release()` is a no-op; `release()` is idempotent and removes that
  handle's own not-yet-swept nodes.
- The region carries `data-lr-live-region="<politeness>"` (exported as
  `ANNOUNCEMENT_SINK_ATTRIBUTE`) so a consumer's DOM diffing, snapshot testing or `MutationObserver`
  can recognize and ignore library-owned nodes appearing at the end of `<body>`.
- Under SSR (no `document`) the call returns an inert handle instead of throwing, so callers need
  no environment check.

### `lr-live-region`

A visually-hidden ARIA live region that throttles and coalesces announcements instead of relaying
every call verbatim, by composing an internal `Announcer` with the shared light-DOM sink above. A
consumer typically mounts one `<lr-live-region>` per page/surface (much like `<lr-toast>` is one
region per placement) and keeps a reference to call `announce()` from application code or a parent
component. The announced copy does **not** live in this element's shadow root: it is appended to
the shared, ref-counted region in the host document, while the shadow `part="region"` element stays
behind as an `aria-hidden` mirror of the latest text.

**Properties:**

- `mode: 'polite' | 'assertive' = 'polite'` (reflected) — selects which shared region announcements
  land in: `'polite'` uses the `role="status"` + `aria-live="polite"` one (waits for the user to be
  idle), `'assertive'` the `role="alert"` + `aria-live="assertive"` one (interrupts). Unsupported
  attributes and untyped property writes normalize to reflected `polite`
- `throttleMs: number = 500` (attribute `throttle-ms`) — the coalescing window; see `Announcer`
  above

**Methods:** `announce(text: string, options?: AnnounceOptions): void` — queues `text` for
announcement through the internal `Announcer`; `{ force: true }` bypasses the current throttle
window and flushes immediately.

**Events:** none.

**Slots:** none.

**CSS parts:** `region` — the visually-hidden, `aria-hidden` mirror of the latest announced text.
It carries no `role`/`aria-live` of its own: a second live region holding the same text would make
browsers that _do_ announce shadow live regions read every message twice.

**Themeable custom properties:** none component-specific — the shadow mirror is hidden by the
shared visually-hidden rule (sized from `--lr-size-1px`) and the light-DOM region by the same
visually-hidden algorithm inline (no stylesheet of this package reaches the consumer's light DOM).

**Optional peer deps:** none.

```html
<!-- once, near the root of a page/surface -->
<lr-live-region id="live" mode="polite"></lr-live-region>
<script type="module">
  const live = document.getElementById("live");
  // streaming tokens: fine to call on every chunk, only the trailing state lands
  live.announce(`${partialText} …`);
  // stream finished: always announced, even mid-throttle-window
  live.announce("Response complete", { force: true });
</script>
```

A parent Lit component would instead hold the reference via `@query('lr-live-region')`.

**Known gotchas:**

- The element mounts (and shares) a region in `document.body` for as long as it is connected — an
  expected side effect, not a leak: it is ref-counted and removed once the last `<lr-live-region>`
  of that politeness disconnects. Announcements are appended nodes, so re-announcing identical text
  is read again with no special-casing, and each node is swept a few seconds later.
- The announcement never waits on a render: it is appended as soon as the flush happens, including
  when a consumer creates, appends and `announce()`s synchronously. Only the shadow mirror waits —
  a write landing before `firstUpdated()` is buffered and applied on the next `firstUpdated()`.
- Changing `mode` re-targets the shared region synchronously at announce time, so setting `mode`
  and force-announcing in the same turn lands with the new urgency instead of racing Lit's
  re-render. Adopting the element into an iframe likewise re-targets to that document's own region.
- `disconnectedCallback()` cancels any pending (unflushed) announcement and any before-first-render
  buffered write, and releases the shared region — an element removed before a deferred write lands
  silently drops it, including across a later reconnect.
- Changing `throttle-ms` updates the live `Announcer`'s window immediately, but a flush already
  scheduled under the old window keeps the deadline it was scheduled with.

---

## `lr-poll-status`

Its composed icon-button controls read the shared `--lr-icon-button-bg`, `--lr-icon-button-border`, `--lr-icon-button-color` and `--lr-icon-button-radius` tokens for their resting paint. Their hover and pressed paint follow `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`, `--lr-icon-button-hover-color` and `--lr-icon-button-active-color`.

A "next scheduled refresh" countdown with built-in pause and optional manual refresh controls: a ticking
`M:SS` display counting down to the next scheduled action, a "Refreshing…" state at zero, and a
pause/resume toggle.
First-party invention (no Web Awesome equivalent); the closest existing component,
`<lr-stream-status>`, is scoped to transport/connection-health phases, a different concern from a
scheduled-interval countdown — this mirrors its internal `<lr-live-region>` composition for
accessible phase-transition announcements.

Long localized status labels, including unbroken words, wrap within the component’s allocated inline
size in LTR and RTL. The indicator and both actions retain their size; the 320px example
shows both inactive and refreshing states.

**Properties:**

- `nextInMs?: number` (attribute `next-in-ms`) — milliseconds until the next scheduled action, as of
  whenever this was last set; setting it (re)starts the countdown from "now." Unset (the default)
  shows no countdown.
- `active: boolean = true` (reflected) — whether the poll cycle is running at all.
- `paused: boolean = false` (reflected) — user-toggled pause; while `true`, the countdown display
  freezes and automatic `lr-poll-due` events are suppressed.
- `pauseWhenHidden: boolean = false` (attribute `pause-when-hidden`, reflected) — suspends the countdown and
  every automatic `lr-poll-due` while `document.visibilityState` is `hidden`, so a background tab stops
  hitting the API. The deadline keeps its wall-clock schedule: on return an overdue deadline fires
  `lr-poll-due` immediately, otherwise the countdown resumes. Meanwhile the countdown reads "Paused" and
  `[part="base"]` carries `data-visibility-paused`; the user `paused` toggle is untouched.
- `withRefresh: boolean = false` (attribute `with-refresh`, reflected) — show a built-in manual
  refresh action beside the pause control. It stays available while paused and is disabled while
  inactive.

**Events:** `lr-poll-due` (automatic countdowns fire once at zero with `detail: null` and are
suppressed while `paused`; activating the opt-in manual refresh button fires immediately with
`detail: { manual: true }` after restarting the countdown; TypeScript handlers see the detail as
`null | { readonly manual: true }`), `lr-pause-change` (`detail: { paused: boolean }` — fired
when `paused` changes via the built-in button).

With `next-in-ms="0"`, manual activation emits `{ manual: true }` synchronously, then the
restarted zero-delay timer emits one automatic event with `detail: null` on its next task.

**Methods:** `restart(): void` — restarts the currently configured `nextInMs` delay from now,
including after its previous deadline fired. With `nextInMs` unset it simply clears the due state.

The manual refresh control calls `restart()` before emitting `lr-poll-due`, so a listener can
replace the next delay or explicitly restart it during event handling. While paused it emits the
manual event and resets the frozen delay without resuming or starting a timer; with `nextInMs`
unset it still emits the manual event but no countdown is armed.

**Slots:** none.

**CSS parts:** `base`, `indicator` (the pulsing status dot), `countdown` (the `M:SS`, or
"Refreshing…", text), `pause-button` (the built-in pause/resume action, named `Pause`/`Resume` with no pressed state),
`refresh-button` (the optional built-in manual refresh action; its glyph is drawn inline).

**Themeable custom properties:** `--lr-poll-status-due-bg` (default `var(--lr-color-success)`) —
background of `indicator` while `data-due` is set. Component-scoped indirection over the shared
`--lr-color-success` token, so a consumer can retheme just this due-state indicator without
repainting every other component that reuses the same shared success token. `--lr-poll-status-pause-hover-bg`/`--lr-poll-status-pause-hover-color` (defaults
`var(--lr-color-brand-quiet)`/`var(--lr-color-brand)`) and
`--lr-poll-status-pause-active-bg`/`--lr-poll-status-pause-active-color` (defaults the former
brand-quiet active `color-mix()`/`var(--lr-color-brand)`) retheme the built-in `pause-button`'s
hover/pressed paint independently of those same shared brand tokens; the matching
`--lr-poll-status-refresh-hover-bg`, `--lr-poll-status-refresh-hover-color`,
`--lr-poll-status-refresh-active-bg` and `--lr-poll-status-refresh-active-color` tokens do the same
for the `refresh-button`. Plus shared tokens —
`--lr-space-xs`, `--lr-font-size-sm`,
`--lr-color-text-quiet`, `--lr-color-brand`, `--lr-color-success`, `--lr-radius`/`-pill`,
`--lr-focus-ring-*`.

**Optional peer deps:** none.

```html
<lr-poll-status with-refresh next-in-ms="30000"></lr-poll-status>
<script type="module">
  const status = document.querySelector("lr-poll-status");
  status.addEventListener("lr-poll-due", (event) => {
    const { manual } = event.detail ?? {};
    refreshData({ manual: manual === true });
  });
  status.addEventListener("lr-pause-change", (e) =>
    console.log("paused:", e.detail.paused)
  );
</script>
```

Internally, owner-window timeouts schedule both the exact deadline and the next displayed-second
boundary from a captured target timestamp, so a zero/short delay does not wait for a one-second
poll and the countdown stays accurate after background throttling. Assigning a _changed_
`nextInMs` value starts a fresh deadline; assigning the same value is a normal Lit no-op, so use
`restart()` for a new cycle with the same delay. Entering `paused` captures the bounded remaining
duration; every resume establishes a new deadline from that frozen value. Changing `nextInMs` or
calling `restart()` while paused replaces the frozen duration without starting time. Toggling
`active`, disconnecting/reconnecting, or toggling either after the due event stops/starts only an
unconsumed ticker: a consumed deadline never replays until `nextInMs` changes or `restart()` is
called. Phase transitions ("Paused.", "Resumed.", "Refreshing now.") are announced via an internal
`<lr-live-region>` in polite mode.

**Known gotchas:**

- `restart()` is the explicit reset/extend path when the configured delay value itself has not
  changed.
- `active="false"` and `paused` both stop the ticker independently, but only `paused` fires
  `lr-pause-change` — that event is scoped to the built-in pause button's own toggle, not to
  `active`.
- the countdown rounds up while time remains. If a deadline is already elapsed when the ticker is
  armed — including a due-immediately or sufficiently short cycle — it can render "0:00" for one
  update before the scheduled due tick advances it to "Refreshing…".

---

## `lr-mention-popover`

Connect a native text field, `lr-input`, `lr-textarea`, `lr-markdown-editor` or `lr-rich-text-editor` with
`attachMentionTrigger(field: LyraMentionField, popover: LyraMentionPopover, options: LyraMentionTriggerOptions): () => void`.
The binding accepts `LyraMentionTriggerOptions { trigger: string; closing?: string | undefined;
terminators?: readonly string[] | undefined; items?: readonly LyraMentionItem[] | undefined }`.

```ts
import { attachMentionTrigger } from '@aceshooting/lyra-ui/components/lr-mention-popover.js';

const dispose = attachMentionTrigger(field, popover, {
  trigger: '[[',
  closing: ']]',
  terminators: ['\n', ']]'],
  items: [{ suggestionId: 'notes', label: 'Meeting notes' }],
});
```

Typing `[[Meet` filters the popover. Choosing the item inserts `[[Meeting notes]]` and places the caret after the closing token. The binding preserves surrounding text, forwards keyboard navigation and pauses during input composition. While the binding is attached, `lr-mention-select` is cancelable so a listener can veto insertion or supply its own edit. A standalone popover emits a noncancelable selection notification. Assign a new `popover.items` array to change candidates. Call `dispose()` on teardown.

A field without a native text control, such as `lr-rich-text-editor`, connects through
`LyraMentionTextSurface { textBeforeCaret(max: number): string; caretRect(): DOMRect | null;
replaceBeforeCaret(length: number, text: string): boolean }`: the binding reads the trigger and query
from the text before a collapsed caret, the popover positions at `caretRect()`, and the completion is
inserted as plain text through `replaceBeforeCaret()`. Navigation keys move real focus into the list,
as for a textarea.

The composing text control owns the insertion range. Recheck the live caret and query before applying a selected
suggestion if the user can move the caret while the list stays open.

The `more-results` CSS part exposes the additional-results message.

Suggestion listboxes follow the [shared surface treatment](shared/styles-and-tokens.md);
the caller-owned message field retains its fill.

A caret-anchored, keyboard-navigable popover for `@`-mention and `/`-slash-command autocomplete
inside a plain-text `<textarea>`/`<input>` the host owns. First-party invention (no Web Awesome
equivalent). A textarea keeps its native textbox semantics while open and, after a consumed
navigation key, `focusActiveOption()` moves real focus to the active option in the shadow listbox.
A single-line text input retains its active-descendant element-reference route; only that route
uses `syncActiveDescendant()`, which returns `false` for a textarea.
Textarea ARIA/AOM values are restored on close, anchor replacement, disconnect, or adoption; a
cross-root string IDREF is never left behind. Later localized result-count and active-position
changes are announced once through the shared polite region; opening markup and unchanged state are
silent.

Forward native input keydown events to `handleKeyDown()` as usual. Events with `isComposing` or
legacy `keyCode === 229` return false without preventing default, moving the active suggestion,
selecting, or closing the popover. Removing `query` uses the unfiltered empty-query behavior while
preserving null readback; an explicitly empty query remains empty.

**Properties:**

- `anchor?: HTMLElement` (attribute: false) — the element to position the popup relative to. A
  plain `<textarea>` or single-line text `<input type="text"|"search">` gets caret-precise
  positioning; any other element anchors the whole popup under that element's own box.
- `items: readonly Readonly<LyraMentionItem>[] = []` (attribute: false) — the full candidate set,
  pre-`query`-filtering. Assignment admits the first 10,000 array positions into a shallow frozen
  snapshot; `items` readback exposes that admitted prefix. Additional input is omitted with a
  localized notice in `part="limit"`. Runtime rows without a string
  `label` remain in that diagnostic snapshot but are omitted from filtering/rendering before the
  built-in or custom predicate runs, so one malformed provider row cannot take down valid siblings.
  An entry's `disabled` marks that row non-actionable: `aria-disabled="true"` replaces its
  selected/active affordances, activating it (click, or Enter/Tab while highlighted) commits
  nothing and emits no `lr-mention-select`, and ArrowDown/ArrowUp highlighting -- including the
  default pre-highlighted first row -- steps past it instead of landing on it. Omitted or `false`
  renders the row normally.
- `query: string = ''` — the text typed since the trigger character; drives the built-in filtering
  (see `filter`).
- `open: boolean = false` (reflected)
- `filter: LyraMentionFilter | null = null` (attribute: false) — overrides the built-in
  case-insensitive `label`/`description` substring match entirely. Replacing `items` refreshes
  candidate search text; an explicit `requestUpdate()` refreshes a filter whose closure changed.
- `emptyText?: string` (attribute `empty-text`) — `undefined` uses localized `noMatches`; every
  supplied string, including `''` and `'No matches'`, is caller-owned
- `label?: string` — accessible name for the `role="listbox"` popup. `undefined` uses localized
  `mentionSuggestions`; every supplied string, including `''` and `'Suggestions'`, is
  caller-owned. A host-level plain `aria-label` attribute on `<lr-mention-popover>` itself takes
  priority over this property when present (checked via a plain `getAttribute()` read, not a
  reactive property) — matches the same fallback on `<lr-combobox>`/`<lr-table>`.
- `filteredItems: readonly Readonly<LyraMentionItem>[]` — read-only getter; label-valid `items`
  filtered by `query` via `filter` (or the built-in default). An empty `query` skips the query
  predicate but still omits malformed-label rows. This getter retains every match; the popup
  renders and navigates the first 50, then adds a localized count of remaining matches as a disabled,
  non-selectable option row (`role="option"`, `aria-disabled="true"`) that also describes the listbox. This visible-match limit is separate from source admission. Closed
  popups contain no suggestion rows after their exit transition settles.
- `activeDescendantId: string | null` — read-only getter; the `id` of the currently-highlighted
  internal row, or `null` while closed or when `filteredItems` is empty. Useful for diagnostics and
  same-tree consumers; do not copy it to an external control as a string IDREF.
- `activeDescendantElement: HTMLElement | null` — read-only getter; the highlighted shadow option
  for the platform's element-reference ARIA API.
- `listboxId: string` — read-only getter; the internal `id` of the `role="listbox"` element. Like
  `activeDescendantId`, it cannot form a cross-shadow string IDREF from a host input.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — same contract as `<lr-popover>`:
  shows the open listbox in the browser top layer, placed `fixed` whatever
  `--lr-positioning-strategy` resolves to, so it paints above a sibling surface stacked higher than a
  `z-index`ed fixed or sticky header, toolbar or rail it sits in. No DOM node moves; it leaves the top
  layer once it settles closed, applies live while open, and without Popover API support keeps its
  ordinary `z-index`. The listbox
  stacks at an enclosing overlay's `--lr-overlay-stack-index`, falling back to `--lr-layer-dropdown`.

**Methods:**

- `handleKeyDown(e: KeyboardEvent): boolean` — the host's own text-control `keydown` handler calls
  this while the popover is open. Handles `ArrowDown`/`ArrowUp` (moves the highlight),
  `Home`/`End` (first/last row, only once `focusActiveOption()` has moved focus into the list, so the
  text control keeps its caret keys) and
  `Enter`/`Tab` (commits the highlighted row) — both pairs return `false` with no
  `preventDefault()` when `filteredItems` is empty, letting the keystroke fall through to the
  host's own control unchanged. `Escape` closes with no selection. Returns `true` whenever the key
  was intercepted and `false` for keys the method does not recognize.
- `syncActiveDescendant(control: HTMLElement): boolean` — applies
  `ariaActiveDescendantElement` only for a retained single-line input route. For a textarea it
  returns `false` without mutating `aria-activedescendant`; the managed textarea session clears that
  value separately.
- `focusActiveOption(options?: LyraMentionFocusOptions): Promise<boolean>` — same-tree fallback
  after a consumed navigation key when `syncActiveDescendant()` returns `false`. Focuses the active
  option, lets the popover handle subsequent navigation, and restores focus to `anchor` when the
  popover closes. Pass `ownsFocus: () => boolean` when the caller has its own suggestion-session
  generation/disabled/focus-exit state; the predicate is rechecked immediately before transfer and
  during later fallback navigation. Close, candidate/query/filter/anchor replacement,
  disconnect/adoption, a newer transfer, or failed ownership resolves `false` without moving focus.

**Exported types:** `LyraMentionItem { suggestionId: string; label: string; description?: string;
icon?: string; disabled?: boolean }`; `LyraMentionFilter = (item: LyraMentionItem, query: string) => boolean`;
`LyraMentionFocusOptions { ownsFocus?: () => boolean }`;
`LyraMentionSelectDetail { suggestionId: string; index: number; label: string }`.

**Events:** `lr-mention-select` (`detail: LyraMentionSelectDetail`; `index` is the occurrence in
the assigned `items` collection before filtering and disambiguates repeated `suggestionId` values),
`lr-mention-close` (no detail payload —
`this.emit('lr-mention-close')` is called with no second argument, so `event.detail` is `null`,
not `undefined`; fires on Escape, on a popup that cannot be positioned against its anchor, or on any
other `open: true -> false` transition, but never for the
close that immediately follows a `lr-mention-select` commit, and never for markup that simply
renders `open="false"` on first paint)

**Slots:** none.

**CSS parts:** `listbox`, `option`, `option-icon` (when `icon` is set), `option-label`,
`option-description` (when `description` is set), `empty`, `more-results` (the localized count
shown when more suggestions match than the list renders), and `limit` (localized disabled option
row rendered inside the open listbox when source admission omits candidates).

**Themeable custom properties:** `--lr-mention-popover-option-active-bg` (default
`var(--lr-color-brand-quiet)`) — background of the hovered or `[data-active]`
(keyboard-highlighted) suggestion row. Component-scoped indirection over the shared
`--lr-color-brand-quiet` token, so a consumer can retheme just this highlighted/active row without
repainting every other component that reuses the same shared token.
`--lr-mention-popover-option-disabled-opacity` (default `var(--lr-opacity-disabled)`) — opacity of a row whose `items`
entry sets `disabled`. `--lr-mention-popover-option-active-color` (default `var(--lr-color-brand)`)
— text color of the `aria-selected="true"` (keyboard-highlighted) suggestion row, independent of
`--lr-mention-popover-option-active-bg`: the same component-scoped indirection over
`--lr-color-brand`, applied to the row's own sibling text-color rule. Plus shared tokens —
`--lr-space-xs`/`-s`/`-m` (popup padding,
row padding/gap), `--lr-radius`
(row corners — the popup's own corner is the overlay family's, below),
`--lr-transition-fast` (open/close
transition), `--lr-transition-interactive` (row paint),
`--lr-color-text-quiet`/`--lr-color-text` (description text, full-contrast on the active
row), and `--lr-popover-viewport-clamp` (default `92vw`) — the shared narrow-viewport ceiling the
popup's max-inline-size is `min()`ed against, alongside its own `24rem` cap and the positioner's
available space. See `lr-tour` for the shared-clamp note.

The popup is a floating surface and paints from the **shared overlay-surface family**:
`--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default
`var(--lr-color-border)`) and `--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`). None is
declared on `:host`, so one declaration on `:root` — or on any ancestor, to scope it — retints this
surface together with every other floating surface in the library. `--lr-overlay-radius` (default `var(--lr-radius-container)`) is the matching corner radius.
The edge deliberately keeps the control tier, `var(--lr-color-border)`, rather than the
decorative `var(--lr-color-border-subtle)` floating panels default to: the listbox completes the
value of the text field it is bound to and keeps that field's boundary contrast (see `<lr-popover>`).

`--lr-positioning-strategy` — the popup reads this same cascading `absolute`/`fixed`
override documented on `<lr-popover>` when it is (re)positioned, falling back to its own `fixed`
default when nothing is set. There is no per-instance `positioning-strategy` property on
`<lr-mention-popover>`; set the custom property on `:root`, a theme, or one clipping ancestor to
change every unset mention popover beneath it.

**Optional peer deps:** none.

```html
<textarea id="composer"></textarea>
<lr-mention-popover
  id="mentions"
  label="People"
  empty-text="No matches"
></lr-mention-popover>
<script type="module">
  const textarea = document.getElementById("composer");
  const popover = document.getElementById("mentions");
  let suggestionGeneration = 0;

  textarea.addEventListener("keydown", (e) => {
    if (popover.open && popover.handleKeyDown(e)) {
      if (
        !popover.syncActiveDescendant(textarea) &&
        (e.key === "ArrowDown" || e.key === "ArrowUp")
      ) {
        const generation = suggestionGeneration;
        void popover.focusActiveOption({
          ownsFocus: () =>
            generation === suggestionGeneration &&
            (document.activeElement === textarea ||
              document.activeElement === popover),
        });
      }
      return;
    }
  });
  textarea.addEventListener("input", () => {
    suggestionGeneration += 1;
    popover.anchor = textarea;
    popover.items = [
      {
        suggestionId: "ada",
        label: "Ada Lovelace",
        description: "Engineering",
        icon: "👩‍💻",
      },
      {
        suggestionId: "grace",
        label: "Grace Hopper",
        description: "Engineering",
      },
    ];
    popover.query = "a"; // detected since the trigger character
    popover.open = true;
    popover.updateComplete.then(() => popover.syncActiveDescendant(textarea));
  });
  textarea.addEventListener("blur", (event) => {
    if (event.relatedTarget !== popover) {
      suggestionGeneration += 1;
      popover.open = false;
    }
  });

  popover.addEventListener("lr-mention-select", (e) => {
    // splice `${e.detail.label}` into the textarea at the trigger offset
  });
</script>
```

For manual integration, detect a mention/command trigger in the host's
own `input` handling, set `anchor`/`items`/`query` and flip `open = true`, and forward every
`keydown` through `handleKeyDown()` while open. Anchor relationship and active-descendant syncing
are automatic; if an explicit `syncActiveDescendant()` check returns `false`, call
`focusActiveOption()` after the first consumed ArrowUp/ArrowDown so the fallback owns navigation
from then on. Setting `open = false` whenever the
query stops looking like an active mention context (a space typed, the trigger deleted, the input
blurred, …) is also the host's job — `lr-mention-close` fires automatically from that.

Positioning measures exactly where the caret currently paints via a hidden-mirror-element technique
(`caretClientRect()`) and positions against that single point with the shared anchored positioner, so the popup tracks the caret rather than sitting under the whole textarea. Re-measures
automatically only on an `anchor` or `query` change while open (a keystroke moves the caret, so a
fresh `query` is the proxy for "the caret may have moved").

**Known gotchas:**

- a host-level `aria-label` attribute on `<lr-mention-popover>` now takes priority over `label`
  (and its localized default) when resolving `[part="listbox"]`'s accessible name — previously it
  was silently ignored. Matches the same fallback on `<lr-combobox>`/`<lr-table>`.
- Never copy `activeDescendantId` or `listboxId` onto a document-owned control as a string ARIA
  IDREF; shadow-root IDs are outside that control's tree scope. Use `syncActiveDescendant()` and its
  `focusActiveOption()` fallback.
- The popover opens pre-highlighted on the top match (index 0), unlike `<lr-combobox>`'s own
  listbox which opens with nothing highlighted (`-1`) — a bare Enter right after opening commits
  immediately.
- Caret-precise positioning only applies to a plain `<textarea>` or single-line text
  `<input type="text"|"search">`; any other `anchor` element, or a text control whose caret rect
  can't be measured (e.g. `display: none`), silently falls back to whole-element anchoring against
  `anchor` itself.
- A caret that moves for a reason other than typing (e.g. a mouse click elsewhere in the text while
  the popover happens to still be open) is not separately tracked — force a re-measure by toggling
  `open` or reassigning `anchor`.
- `activeIndex` resets to `0` whenever `query`, `items`, or `filter` changes, but not when only
  `anchor` changes — reassigning `anchor` alone preserves whatever row was last highlighted. If
  fallback focus currently lives in the listbox and filtering removes every option, closing,
  emptying, or disconnecting the popover returns focus to the connected anchor before removing the
  active option.
- There's no persisted "selection" the way `<lr-combobox>`'s own listbox has one — a mention is
  either committed (closing the popover) or dismissed with nothing chosen. `aria-selected="true"`
  here marks whichever row is currently _active_ (what Enter/Tab would commit right now, per the
  WAI-ARIA combobox-with-list-autocomplete pattern), not a separate persisted value.

---

## `lr-diff-view`

Its copy and highlight-action buttons read the shared `--lr-icon-button-bg`, `--lr-icon-button-border`, `--lr-icon-button-color` and `--lr-icon-button-radius` tokens for their resting paint.

Set `copyable` by property or attribute to show the copy button. It defaults to false. Listen for `lr-copy-error` for
a clipboard failure or check `event.composedPath()[0]` to identify the origin of a bubbling `lr-error`.
Apply `max-height`, `context-lines`, `layout` and `copyable` directly to a standalone diff viewer.
An overflowing diff becomes a keyboard tab stop named by the host’s `aria-label` or the localized `diffViewLabel`.
The sides of a split diff retain their old and new content labels.
The `--lr-diff-view-copy-hover-bg`, `--lr-diff-view-copy-hover-color`, `--lr-diff-view-copy-active-bg`,
`--lr-diff-view-copy-active-color`, `--lr-diff-view-highlight-action-hover-bg`,
`--lr-diff-view-highlight-action-hover-color`, `--lr-diff-view-highlight-action-active-bg` and
`--lr-diff-view-highlight-action-active-color` tokens style its two actions.

A real two-string line diff (a classic longest-common-subsequence dynamic program, not a Myers
implementation), rendered as interleaved unified-diff output — not diff-flavored syntax highlighting
over an already-formatted string (`<lr-code-block>`'s `language="diff"` only lexically colors a
string the consumer already unified-diffed; it has no two-string-compare entry point of its own).
First-party invention (no Web Awesome equivalent).

Adopts `DocumentAnchorTarget`: a `line-range` anchor's `start` (and, for `highlights`, the optional
`end`) addresses the 0-based index into the rendered diff's own op sequence — not an old-file/
new-file source line number, since those diverge on any insertion or deletion. `scrollToAnchor()`
resolves it, and both it and search navigation transparently expand (and, for a `highlights` range,
paint through) any `contextLines` fold currently hiding the target run instead of leaving it
inaccessible behind a static marker. `search()` is a locale-aware case-insensitive substring match
over each rendered line's own text, one match per line ordered by that same op index.

**Properties:**

- `oldText: string = ''` (attribute: false) — the "before" text. Default `''` renders an
  all-additions diff of `newText`.
- `newText: string = ''` (attribute: false) — the "after" text. Default `''` renders an
  all-removals diff of `oldText`.
- `copyable: boolean = false` — shows a copy-to-clipboard button for the full unified-diff text.
  `false` (the default) renders no button.
- `maxHeight: string = ''` (attribute `max-height`) — a CSS length (e.g. `"20rem"`); once set, the
  view scrolls internally past this height instead of growing the page. Invalid values are ignored.
- `layout: 'unified' | 'split' = 'unified'` (reflected) — `'unified'` (the default) renders a single interleaved `<pre>`; `'split'` renders two side-by-side `[part="side"]` columns derived from
  the same diff alignment. Unsupported attributes and untyped property writes normalize to
  reflected `unified`.
- `language: string = ''` — a shiki-recognized language id. Highlighting activates only when this
  has a matching entry in `languages` or `languageLoaders` — there is deliberately no default full-table
  `lr-code-block`-style fallback, so this component never reaches shiki's ~200-language
  dynamic-import table.
- `languages?: Readonly<Record<string, ShikiLanguageInput>>` (attribute: false) — resolved grammar
  definitions.
- `languageLoaders?: Readonly<Record<string, ShikiLanguageLoader>>` (attribute: false) — lazy
  grammar loaders. Concrete `languages` entries take priority on duplicate keys. Only the requested
  loader runs; unused loader entries stay unresolved. Unset preserves concrete-grammar behavior.
  Assign new map objects after editing entries.
- `contextLines: number | undefined` (attribute: `context-lines`) — keeps this many unchanged
  lines around each change and collapses longer unchanged runs into a localized fold marker. The
  default `undefined` shows every line; negative and non-finite values also disable folding.
- `maxLines: number = 5000` (attribute `max-lines`) — maximum logical lines accepted on either
  side. Larger input renders the localized `diffViewTooLarge` fallback without computing or
  highlighting the diff. `Infinity` relaxes this line-count ceiling, but the fixed aggregate
  character and comparison-work ceilings remain in force. Every value, including `Infinity`,
  also enforces a hard 10,000-diff-operation render ceiling: at most 10,000 unified lines or
  20,000 split cells, including empty cells. Larger diffs show the localized `limit` fallback.
  Offscreen rows use `content-visibility: auto` to defer paint.
- `anchorKinds: readonly LyraAnchorKind[] = ['line-range']` (this viewer's supported
  `LyraAnchor.kind` values for the shared anchor-target contract).

Grammar entries are read from own enumerable data fields into a bounded frozen map. A getter,
unreadable field, non-enumerable field, or malformed proxy branch is skipped without preventing a
later valid grammar from being used; grammar values themselves remain opaque to the component.
Non-enumerable names do not consume language slots, but every inspected name counts toward the
20,000 structural ceiling.

Syntax highlighting accepts up to 8,192 UTF-16 code units on each input, inclusive. If either side
exceeds that ceiling, both sides use plain text with a localized `[part="limit"]` notice when
`language` is set. This highlighting fallback preserves admitted source text; the separate input,
comparison, and diff-operation limits still apply. The fine-grained highlighter path does not
import the default full-language-table loader.

**Methods:** `search(query)` resolves the match count via a case-insensitive substring match over
each rendered line's own text, ordered by `line-range` op index (empty/whitespace query behaves like
`clearSearch()`); `searchNext()`/`searchPrevious()` advance/step back through matches (wrapping,
resolving `false` when there are none); `clearSearch()` clears the query, matches, and painted
marks. `scrollToAnchor(target)` (inherited from `DocumentAnchorTarget`) resolves a `line-range`
anchor or a `highlights` id string.

Search/navigation work belongs to the compared inputs and current host lifecycle. If a
`lr-search-change` listener clears or replaces the search, or the compared source, connection or
document changes before scrolling, a superseded `search()` resolves zero and superseded
`searchNext()`/`searchPrevious()` resolves `false`. Retired work does not scroll a revealed fold or
borrow a newer search's active match. A fresh search can navigate the current source normally.

**Events:**

- `lr-copy` (`detail: LyraClipboardWriteSuccess`, `{ ok: true; text: string }`) — the frozen full
  unified-diff outcome, fired only after the owning browsing context's clipboard write fulfills.
- `lr-error` (no detail) — the Clipboard API was unavailable or the write failed.
- `lr-copy-error` (`detail: LyraClipboardWriteFailure`) — the frozen failure outcome contains
  `ok: false`, the text, a `LyraCopyErrorReason`, and the original error. The reason is
  `'unsupported' | 'denied' | 'failed'`.
- `lr-search-change` (`detail: { query, matchCount, matchCountExact, activeIndex }`) — from
  search/navigation/clear, and effective-locale re-evaluation. Search accepts at most 4,096 query
  code units, scans at most 4,000,000 line code units, and retains at most 10,000 matches;
  `matchCountExact=false` identifies a ceiling-truncated lower bound.
- `lr-highlight-activate` (`detail: { highlightId }`) — a `highlights` entry's
  `[part="line-highlight-action"]` button was clicked or activated via Enter/Space.
- `lr-anchor-result` (`detail: { found }`) — fired after an `anchor` assignment or a
  `scrollToAnchor()` call.

The copy button stays in its resting state until `writeText()` resolves. Success renders and
announces localized `copied`; failure renders and announces localized `copyFailed`. A newer
activation, source-text change, `copyable`/`maxLines` transition, disconnect, or document adoption
retires an older pending outcome, so stale writes cannot confirm or fail a hidden or replaced diff.

**Slots:** none.

**CSS parts:** `base` (the root wrapper), `line` (a single line; carries
`data-type="equal"|"add"|"remove"|"empty"|"fold"` — `"empty"` is an unbalanced-replace placeholder cell in
`layout="split"` and never carries a `+`/`-` prefix; `"fold"` is the localized unchanged-lines
marker — plus `data-match`/`data-active-match` while a search result covers it, and
`data-highlight` (the resolved tone, default `accent`) with `data-active-highlight` while a
`highlights` entry covers it; an added or removed line wraps its text in `<ins>`/`<del>` so assistive
technology exposes the change), `line-highlight-action` (the focusable button a resolved
`highlights` entry adds to the line it first covers; emits `lr-highlight-activate`), `copy-button`
(the copy affordance, only rendered while `copyable`; it stays pinned at the top while the view
scrolls), `limit` (the localized input/render-limit fallback or syntax-highlighting ceiling
notice), `side` (one column in `layout="split"`, `data-side="old"|"new"`), `anchor-live-region`
(an aria-hidden, non-live shadow mirror of the latest anchor-jump message; the spoken copy is
appended to the shared document-level polite sink only while the viewer and its composed ancestors
are exposed to the accessibility tree).

**Themeable custom properties:** `--lr-diff-view-max-height` (default `none` — an independently
settable scroll cap on `[part="base"]`; the `maxHeight` property writes the same custom property
inline on `[part="base"]`), `--lr-diff-view-font` (default `var(--lr-font-mono)`),
`--lr-diff-view-match-color`/`--lr-diff-view-active-match-color` (default
`var(--lr-color-warning)` for both — outline of a line carrying a non-active/active search match),
`--lr-diff-view-highlight-accent-bg` (default `var(--lr-color-brand-quiet)`),
`--lr-diff-view-highlight-success-bg` (default `var(--lr-color-success-quiet)`),
`--lr-diff-view-highlight-warning-bg` (default `var(--lr-color-warning-quiet)`),
`--lr-diff-view-highlight-danger-bg` (default `var(--lr-color-danger-quiet)`), and
`--lr-diff-view-highlight-neutral-bg` (default `var(--lr-color-surface-raised)`) —
background of a `highlights` line by tone,
`--lr-diff-view-highlight-active-outline` (default `var(--lr-color-brand)` — outline of the line
whose covering highlight is `activeHighlightId`), plus
shared tokens `--lr-color-border`/`-border-subtle`/`-surface`/`-success`/`-success-quiet`/`-danger`/
`-danger-quiet`/`-text`, `--lr-radius`, `--lr-space-xs`/`-s`, `--lr-font-size-sm`,
`--lr-line-height-snug`, `--lr-focus-ring-*`.

**Optional peer deps:** `shiki` (the same fine-grained `shiki/core`/`shiki/engine/javascript` subset
`lr-code-block-core` uses by default, never `shiki`'s full ~200-language
main entry point) — only loaded once both `language` and a matching `languages` or
`languageLoaders` entry are set;
unset/unmatched leaves the plain unhighlighted diff text untouched.

```html
<lr-diff-view copyable></lr-diff-view>
<script type="module">
  const diff = document.querySelector("lr-diff-view");
  diff.oldText = "line one\nline two\nline three";
  diff.newText = "line one\nline TWO\nline three\nline four";
  diff.addEventListener("lr-copy", (e) => console.log(e.detail.text));
  diff.addEventListener("lr-copy-error", (e) => {
    console.error(`Copy ${e.detail.reason}`, e.detail.error);
  });
</script>
```

The package root also exports the pure `computeLineDiff(oldLines: string[], newLines: string[]):
LyraDiffOp[]` helper (plus the `LyraDiffOp` type, `{ type: 'equal' | 'add' | 'remove'; text: string }`) — the
same line-diff function this component's own `render()`/copy handler call, exposed standalone so a
consumer can compute or unit-test the same alignment without instantiating the element at all.

**Known gotchas:**

- line splitting normalizes LF, CRLF, and lone CR endings before alignment and syntax-token indexing,
  so files that differ only by line-ending convention do not appear wholly changed.
- An empty document contains zero logical lines. A genuine trailing newline is still represented,
  so empty/one-sided diffs and copied unified text do not gain a phantom blank operation.
- the identical leading and trailing lines are matched directly; alignment of the lines between
  them uses Hirschberg longest-common-subsequence matching: O(k·l) time with linear working
  memory. The 5,000-line per-side default, aggregate character ceiling, and a comparison-work
  ceiling on those changed lines bound pathological inputs, so two long files that differ in a few
  lines still diff; `Infinity` opts out of only the first of those limits.
- the computed `diffOps` state is cached and recomputed only when `oldText`, `newText`, or
  `maxLines` changes. Copy-confirmation and other unrelated renders reuse the cached alignment.
- Changing either `oldText` or `newText` clears any in-progress "Copied" feedback immediately.

**Additional API surface:**

- `--lr-diff-view-add-bg` — Added-line background.
- `--lr-diff-view-add-color` — Added-line text color.
- `--lr-diff-view-remove-bg` — Removed-line background.
- `--lr-diff-view-remove-color` — Removed-line text color.
- `--lr-diff-view-fold-color` — Fold-marker text color.
- `--lr-diff-view-fold-bg` — Fold-marker background.

---

## `lr-icon`

SVG icon primitive. Left alone it is dependency-free and offline: a built-in path, no icon font, no
sprite sheet, no network access at all. **New in 8.0.0**, it can also resolve a name through a
registered icon library, or fetch a single SVG document from `src` — those paths do hit the network,
and every byte they return is capped, sanitized, and rendered only if the whole pipeline succeeds.
Pairs with `lr-icon-button` (see `llms/components/lr-icon-button.md`).

**Properties:**

- `name: string = ''` (reflected once set) — a built-in glyph: `add`, `check`, `close`, `search`, `menu`,
  `chevron-left`, `chevron-right`, `chevron-down`, `expand`, `collapse`, `external-link`, `calendar`, `command`, `trash`, `refresh`, `sun`, `moon`, `monitor`, `gem`, `sliders-horizontal`, `palette`. Only `external-link` mirrors
  itself under right-to-left (unless `flip` is set); the chevrons do not, so use `flip="rtl"` on them. An unknown name
  renders nothing (no error, no fallback glyph; `lr-help` falls back to its "?"). With a registered `library`, this is instead the
  name handed to that library's resolver. The setter accepts `undefined` to clear the name; reads
  remain the canonical non-nullable `''`.
- `path: string = ''` — raw SVG path data for a glyph the built-in set doesn't cover. Takes
  precedence over a built-in `name` (a registered `library` resolving `name` still wins).
- `label: string = ''` — accessible name. Left empty (the default) the stable semantic owner is
  `aria-hidden="true"`, which is what you want whenever adjacent text already names the control. A
  host `aria-label` wins over it. For a labeled remote icon the same semantic owner and name remain
  present through idle, loading, loaded, empty, and error states without double-naming the SVG.
- `library: string = 'default'` (reflected) — name of a library registered with `registerIconLibrary()`.
  `default` means the built-in glyph set. An **unregistered** name also falls back to the
  built-in set instead of erroring, which is what lets registration happen after first render.
- `family: string = ''` and `variant: string = ''` (reflected once set) — forwarded with `name` to
  a registered library resolver. Their vocabulary belongs to that library; for example, an icon
  host might distinguish `classic`/`sharp` families and `regular`/`solid` variants.
  While `family`/`variant` is empty the values from `setDefaultIconFamily(family, variant?)` are
  forwarded instead (`getDefaultIconFamily()`/`getDefaultIconVariant()` read them; both are `''`
  until set). Changing the defaults re-resolves every rendered icon, and an omitted `variant` keeps
  the current default variant.
- Sprite sheets: `registerIconLibrary(name, { resolver, spriteSheet: true })` makes the resolver
  return a same-origin `sheet.svg#symbol-id` URL, rendered as `<svg part="svg"><use part="use"
  href>`. Nothing is fetched or sanitized, so cross-origin, `data:`, `blob:` and fragment-less
  results fail with `lr-error` (the library `mutator` does not run). A page served from its own
  custom scheme (`app://host/`) may reference a sheet on that same origin.
- `src: string = ''` — URL of a single SVG document to fetch. It applies only when no registered
  library owns the icon: no `library` set, an unregistered one, or an empty `name`. Once a
  registered library does own the name it decides alone — a resolver that returns `''` or throws
  does **not** fall back to `src`. Assigning `undefined` aborts and clears any pending remote load,
  removes the source, and reads back as `''`.
- `rotate: number = 0` (reflected once changed) — clockwise rotation in degrees, applied to the icon box. At zero
  there is no `transform` at all, so an ordinary icon never becomes a containing block; a
  non-finite value leaves the icon unrotated.
- `flip?: 'x' | 'y' | 'both' | 'horizontal' | 'vertical' | 'rtl'` (reflected, type `LyraIconFlip`) —
  mirrors the icon about the vertical, horizontal, or both axes. `horizontal`/`vertical` are retained
  Lyra aliases for the mirrored `x`/`y` vocabulary. `rtl` is a direction-aware opt-in: it mirrors
  about the vertical axis only while the icon's resolved direction (an inherited `dir` or its own) is
  right-to-left, follows later direction changes live, and composes with `rotate`. Unset by default.
- `canvas?: 'fixed' | 'auto' | 'square' | 'roomy'` (reflected, type `LyraIconCanvas`) — sizes the
  layout box. Unset behaves as `fixed` (1.25em × 1em); `auto` follows the SVG's intrinsic width at
  1em high; `square` is 1.25em × 1.25em; `roomy` is 1.5em × 1.5em. All scale with `font-size`.
- `swapOpacity: boolean = false` (attribute `swap-opacity`, reflected) — swaps the primary and
  secondary opacity hooks on SVGs that carry `.fa-primary`/`.fa-secondary` duotone layers.
- `animation?: LyraIconAnimation` (reflected) — one of `beat`, `fade`, `beat-fade`, `bounce`,
  `flip`, `flip-360`, `shake`, `spin`, `spin-pulse`, `spin-reverse`, `spin-snap`, `spin-snap-4`,
  `spin-snap-8`, `buzz`, `wag`, `float`, `swing`, or `jello`. Every treatment stops under
  `prefers-reduced-motion: reduce`.

**Events:**

- `lr-load` (`detail: { src: string }`) — a resolved icon finished loading. A valid but empty
  document also emits this event. `src` is the name for an inline asset and the URL otherwise.
- `lr-error` (`detail: { src: string; error: unknown }`) — a resolved icon failed to load.
  `src` is the name for inline assets and resolver failures, or the attempted URL.

**Slots:** (default) — custom SVG geometry, rendered only when neither `path` nor a known `name`
resolves **and** no remote source is configured; a fetched document is never merged with slotted
nodes. Slotted nodes are cloned into the component-owned `<svg>` (Chromium does not paint SVG
geometry distributed through a slot that sits inside an SVG), so pass plain `<path>`/`<circle>`/
`<g>` elements, not a whole `<svg>`. Attribute and descendant mutations to assigned geometry are
mirrored live while connected; observation stops on detach and a reconnect synchronizes the latest
source tree.

**CSS parts:**

- `svg` — the rendered SVG, whether built-in or fetched.
- `use` — every `<use>` in the rendered SVG.
- `error` — the visually hidden, `aria-hidden` shadow mirror shown when a remote icon fails. The
  localized message (`iconLoadError`, `iconTooLarge`, or `iconSanitizerMissing`), never the raw
  platform error, is appended to Lyra's shared assertive light-DOM announcement sink when the icon
  has an accessible name (`label` or host `aria-label`); a decorative icon stays silent. The sink
  also stays silent while the icon or a composed ancestor is hidden, inert, `aria-hidden`, or hidden by
  rendered CSS.
- `empty` — the `aria-hidden` marker rendered when a remote icon resolved to an empty but valid
  document.

**Themeable custom properties:**

- `--lr-icon-size` (unset by default) — when supplied, overrides both canvas dimensions. Without
  it, the selected `canvas` uses the font-relative sizes above. Stroke color is `currentColor` and
  the host is `color: inherit`, so color comes from surrounding text with no configuration.
- `--lr-icon-stroke-width` (default `var(--lr-theme-icon-stroke-width, 1.75)`) — stroke weight of
  the built-in stroked icons and any custom paths drawn inside them, in 24-unit viewBox units. A
  look or app can set `--lr-theme-icon-stroke-width` once instead of styling `::part(svg)` on every
  icon. A fetched `src` or library SVG keeps its own stroke and fill attributes.
- `--lr-icon-rotate` (default `0deg`), `--lr-icon-flip-x` and `--lr-icon-flip-y` (default `1` each) —
  the transform inputs. `--lr-icon-rotate` is written inline from the `rotate` property and the flip
  factors are set to `-1` by `flip`, so set those properties rather than these tokens.
- Shared animation controls: `--animation-delay` (default `0s`), `--animation-direction` (default
  `normal`), `--animation-duration` (default `--lr-duration-icon`, 1s),
  `--animation-iteration-count` (default `infinite`), and `--animation-timing` (default
  `--lr-easing-emphasized`).
- Animation-specific controls: `--beat-scale` (default `1.25`, used exactly once as the beat peak; while unset, `spin-pulse` peaks at 1.1);
  `--fade-opacity`; `--beat-fade-opacity` and
  `--beat-fade-scale`; `--bounce-height`, `--bounce-jump-scale-x`, `--bounce-jump-scale-y`,
  `--bounce-land-scale-x`, `--bounce-land-scale-y`, `--bounce-rebound`,
  `--bounce-start-scale-x`, `--bounce-start-scale-y`, and `--bounce-anticipation`; `--flip-angle`,
  `--flip-x`, `--flip-y`, `--flip-z`, `--flip-anticipation-scale`, and `--flip-overshoot`;
  `--buzz-distance`; `--wag-angle`; `--swing-angle`; `--jello-scale-x` and `--jello-scale-y`; and
  `--float-height`, `--float-drift`, `--float-tilt`, `--float-squash-x`, `--float-squash-y`,
  `--float-stretch-x`, and `--float-stretch-y`.
- Duotone controls: `--primary-color`/`--secondary-color` (default `currentColor`) and
  `--primary-opacity`/`--secondary-opacity` (defaults `1`/`0.4`). `swap-opacity` exchanges which
  opacity each layer receives without exchanging its color.

**Optional peer deps:** `dompurify` — needed **only** for `library`/`src` fetching, never for the
built-in glyphs. It is imported lazily on the first remote load; if it can't be loaded the icon
fails closed (nothing rendered, localized alert, `lr-error`) rather than injecting unsanitized
markup.

### Rendering bundled SVG geometry

To render a multi-element glyph without a request, place its geometry directly in the default
slot and leave `name`, `path`, `library`, and `src` unset. Use geometry in the icon's
`0 0 24 24` viewBox. You can reuse a Lit `svg` template across icons.

```ts
import { html, svg } from "lit";
import "@aceshooting/lyra-ui/components/lr-icon.js";

const mapPin = svg`
  <path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"></path>
  <circle cx="12" cy="10" r="2.5"></circle>
`;

const icon = html`<lr-icon label="Map pin">${mapPin}</lr-icon>`;
```

Use trusted geometry authored or bundled by your application. Lyra filters the nodes and
attributes it copies into its shadow SVG. The original slot content is part of your application's
DOM.

### Registering an icon library

Register a library once at application startup. The resolver maps a name, family and variant to a
URL by default. With `inlineSvg: true`, it returns a complete SVG document string from the
application bundle. The component validates resolved URLs and caps and sanitizes SVG documents.

```ts
import "@aceshooting/lyra-ui/components/lr-icon.js"; // registers <lr-icon>
import {
  registerIconLibrary,
  unregisterIconLibrary,
  getIconLibrary,
} from "@aceshooting/lyra-ui/components/utility/icon/icon-library.js";

registerIconLibrary("material", {
  // May return a URL directly or resolve one asynchronously. All three reflected lookup fields
  // are provided, so a library decides their vocabulary and URL layout.
  resolver: async (name, family, variant) =>
    `https://cdn.example.com/material/${family}/${variant}/${name}.svg`,
  // Optional. Runs on the already-sanitized, component-owned <svg> before it is rendered —
  // recolouring, adding a viewBox, stripping a hardcoded width/height. It must not reintroduce
  // markup from an untrusted source, and a throwing mutator fails the load.
  mutator: (svg) => {
    svg.setAttribute("fill", "currentColor");
    svg.removeAttribute("width");
    svg.removeAttribute("height");
  },
});

await getIconLibrary("material")?.resolver("star", "classic", "solid");
unregisterIconLibrary("material"); // icons using it revert to the built-in glyph set
```

```html
<lr-icon
  library="material"
  family="classic"
  variant="solid"
  name="star"
  label="Favourite"
></lr-icon>
<lr-icon library="material" name="delete"></lr-icon>
<lr-icon name="search" canvas="square" animation="beat"></lr-icon>
```

Types: `LyraIconLibraryResolver = (name: string, family: string, variant: string) => string |
Promise<string>`, `LyraIconLibraryMutator = (svg: SVGElement) => void`, and
`LyraIconLibraryOptions = { resolver; mutator?; spriteSheet?; inlineSvg? }` are exported from the same module.

For a bundled icon set, look up each document by name and opt into inline SVG:

```ts
const icons = new Map([
  ["status", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="12" cy="12" r="4"/></svg>'],
]);
registerIconLibrary("bundled", {
  inlineSvg: true,
  resolver: (name) => icons.get(name) ?? "",
});
```

```html
<lr-icon library="bundled" name="status" label="Status"></lr-icon>
```

Inline libraries need the `dompurify` peer and use the same 1 MiB UTF-8 cap and passive SVG profile
as fetched icons. Each instance gets a private SVG before its optional mutator runs. For an inline
load or error, the event's `detail.src` is the icon name. Use either `inlineSvg` or `spriteSheet` for a
library.

**Known gotchas:**

- Under a Content-Security-Policy, a registered remote icon library and `src` are fetched, so their
  origin belongs in `connect-src`, not only `img-src`. The Font Awesome and Bootstrap Icons presets
  point at CDN origins (jsDelivr, Font Awesome kits); a sprite-sheet library is loaded by the browser
  through `<use>`, so check its origin against your policy too.
- Registration order doesn't matter. `registerIconLibrary()` re-resolves every currently rendered
  `<lr-icon>` using that name, so icons can be on the page first; re-registering the same name with
  a different resolver re-resolves them again, and `unregisterIconLibrary()` reverts them to the
  built-in glyph. While a remote icon resolves, nothing is drawn — the box already holds its size,
  and a placeholder glyph would be a flash of the wrong icon.
- A resolver returning an empty string (an unknown name) restores the built-in render and fetches
  nothing. A resolver that throws or rejects is a failure: localized alert plus `lr-error`.
  Resolver promises are generation-guarded: if `name`, `family`, `variant`, or `library` changes
  while one is pending, its stale URL is never fetched.
- Remote loading is fail-closed by construction: the URL must pass the shared fetch allowlist
  (`http:`, `https:`, `blob:`, `data:`, and relative URLs — a `javascript:` URL is never fetched),
  the response is capped at 1 MiB before any parser sees it, and DOMPurify's SVG profile runs
  unconditionally before its output is parsed into an inert template. A strict
  post-sanitization SVG pass then removes style/foreign-document content and every external
  `href`, image, CSS `url()`, paint, filter, mask, marker, and related resource sink; only safe
  same-document fragments survive. A response that isn't an SVG document is rejected, and its
  text never reaches the DOM.
- Matching requests, and identical bundled `inlineSvg` markup, share a bounded cache of canonical sanitized SVG nodes. Concurrent icons issue
  one fetch, a disconnected subscriber does not abort work another icon still needs, and retryable
  failures are evicted. The canonical node is never rendered or mutated: each icon deep-clones it,
  then invokes that library's trusted mutator on the private clone. This keeps one library's
  recoloring from poisoning another library, a direct `src`, or a later cache hit.
- A superseded load can never paint over a newer one, and a detached icon holds no half-finished
  remote state. Reconnecting re-resolves the library and can reuse a retained sanitized resource.
- `rotate` and the axis flips are physical, not direction-relative: `flip="x"` produces the same
  mirrored artwork in LTR and RTL. A glyph that must follow reading direction is mirrored by the
  wrapping part of the component that owns it; adding `flip="rtl"` to such a glyph would silently
  cancel that mirror out. Use `flip="rtl"` for a directional icon you place yourself, such as
  `<lr-button><lr-icon slot="start" name="chevron-left" flip="rtl"></lr-icon>Back</lr-button>`.

### Font Awesome preset

An opt-in resolver preset for Font Awesome lives at its own side-effect-free subpath. Importing it
registers and fetches nothing; the built-in glyph set stays the offline default until you call
`registerFontAwesomeIconLibrary()`, and even then an icon is requested only when an `<lr-icon>`
names that library. Every request still runs the pipeline above (fetch allowlist, 1 MiB cap,
DOMPurify, resource-sink stripping, shared bounded cache).

```ts
import "@aceshooting/lyra-ui/components/lr-icon.js";
import { setDefaultIconFamily } from "@aceshooting/lyra-ui/components/utility/icon/icon-library.js";
import { registerFontAwesomeIconLibrary } from "@aceshooting/lyra-ui/components/utility/icon/icon-library-font-awesome.js";

// Free tier from a pinned jsDelivr release: classic solid/regular and brands.
const unregister = registerFontAwesomeIconLibrary(); // library name "fa"
// Pro and Pro+ families: a kit code (Font Awesome's kit SVG host) or a self-hosted copy.
registerFontAwesomeIconLibrary({ name: "fa-pro", kitCode: "abc123" });
registerFontAwesomeIconLibrary({ name: "fa-local", basePath: "/assets/fontawesome/svgs" });
setDefaultIconFamily("sharp", "light"); // used by icons whose family/variant are unset
```

```html
<lr-icon library="fa" name="house" label="Home"></lr-icon>
<lr-icon library="fa" family="brands" name="github"></lr-icon>
<lr-icon library="fa-pro" family="duotone" variant="thin" name="house" swap-opacity></lr-icon>
```

- Options (`LyraFontAwesomeIconLibraryOptions`): `name` (default `'fa'`; `'default'` makes Font
  Awesome own every icon without a `library`), `kitCode`, `basePath` (wins over `kitCode`; icons
  resolve to `<basePath>/<folder>/<name>.svg`), `version` (exact `major.minor.patch`, default
  `FONT_AWESOME_DEFAULT_VERSION` = `7.3.1`), `defaultFamily` (default `'classic'`) and
  `defaultVariant`. Malformed options throw at the call site. The function returns an unregister
  callback that only removes its own registration.
- Families (`LyraFontAwesomeFamily`): `classic` and `brands` (free); `duotone`, `sharp`,
  `sharp-duotone` (Pro, each `solid`/`regular`/`light`/`thin`); and the single-style Pro+ packs
  `chisel`, `etch`, `graphite`, `jelly`, `jelly-duo`, `jelly-fill`, `mosaic`, `notdog`,
  `notdog-duo`, `pixel`, `slab`, `slab-press`, `slab-duo`, `slab-press-duo`, `thumbprint`,
  `utility`, `utility-duo`, `utility-fill`, `vellum`, `whiteboard`. A single-style pack always
  uses its own style (`jelly` → regular, `utility` → semibold, …), as `brands` ignores `variant`.
  Variants (`LyraFontAwesomeVariant`): `solid`, `regular`, `light`, `thin`, `semibold`.
- Precedence: the icon's `family`/`variant`, then `setDefaultIconFamily()`, then the preset's
  `defaultFamily`/`defaultVariant`, then `classic` and the family's first style. A family given
  without a variant uses that family's default style.
- The resolver fails closed **before any request**: a name other than lowercase kebab-case (the
  copy-pasted `fa-house` class form is accepted), an unknown family or variant, or a Pro family on
  the free tier throws, so the icon shows the localized `iconLoadError` alert and emits `lr-error`
  with `detail.src` set to the name. A 404, an oversized file or a missing sanitizer fails the same
  way with `iconLoadError`, `iconTooLarge` or `iconSanitizerMissing`.
- Duotone layers (`.fa-primary`/`.fa-secondary`) use the `--primary-*`/`--secondary-*` hooks and
  `swap-opacity` listed above; they inherit, so one rule on an ancestor themes every icon. The
  preset mutator only adds `fill="currentColor"` to SVGs that declare no fill.
- Helpers for custom resolvers: `createFontAwesomeIconResolver(options)` (the same validated
  resolver) and `fontAwesomeIconFolder(family, variant)` (`duotone`/`light` → `duotone-light`;
  throws `RangeError` on unknown input). `fontAwesomeIconMutator` is exported too.
- Font Awesome's icons are licensed separately (Free: CC BY 4.0); a kit code is a public,
  domain-restricted token, so restrict it to your domains in Font Awesome's kit settings.

### Bootstrap Icons preset

Bootstrap Icons (MIT) is the vocabulary Shoelace's `<sl-icon>` resolves by default. Its opt-in
preset lives at its own side-effect-free subpath and follows the same rules as the Font Awesome
preset: importing registers and fetches nothing, and every request runs the pipeline above.

```ts
import "@aceshooting/lyra-ui/components/lr-icon.js";
import { registerBootstrapIconLibrary } from "@aceshooting/lyra-ui/components/utility/icon/icon-library-bootstrap.js";

const unregister = registerBootstrapIconLibrary(); // library name "bi", pinned jsDelivr release
// Migrated Shoelace markup: own every icon that sets no library, from a self-hosted copy.
registerBootstrapIconLibrary({ name: "default", basePath: "/assets/bootstrap-icons" });
```

```html
<lr-icon library="bi" name="gear" label="Settings"></lr-icon>
<lr-icon name="house-fill"></lr-icon>
```

- Options (`LyraBootstrapIconLibraryOptions`): `name` (default `'bi'`; `'default'` matches
  Shoelace's default library), `basePath` (the package's `icons/` folder; icons resolve to
  `<basePath>/<name>.svg`) and `version` (exact `major.minor.patch`, default
  `BOOTSTRAP_ICONS_DEFAULT_VERSION` = `1.13.2`; ignored with `basePath`). Malformed options throw
  at the call site. The function returns an unregister callback that only removes its own
  registration.
- Bootstrap Icons has no families or variants, so `family`/`variant` are ignored; a filled glyph is
  its own name (`house-fill`).
- The resolver fails closed **before any request** for a name other than lowercase kebab-case (the
  copy-pasted `bi-house` class form is accepted), with the localized `iconLoadError` alert and
  `lr-error`. A 404, an oversized file or a missing sanitizer fails as described above.
- The preset mutator only adds `fill="currentColor"` to SVGs that declare no fill; the published
  files already paint with `currentColor`.
- Helpers for custom resolvers: `createBootstrapIconResolver(options)` (the same validated resolver)
  and `bootstrapIconMutator`.
- `lyra-ui-migrate` reports migrated `sl-icon`/`sl-icon-button` tags with
  `BEHAVIOR_REVIEW_REQUIRED` and names this preset as the remedy; registering it is left to the
  application, which chooses the CDN or a self-hosted copy.

## `lr-visually-hidden`

Hides its slotted content from sight while leaving it in the accessibility tree, so a screen reader
still announces it. Uses the clip-rect technique (`position: absolute` in a 1px box with
`clip-path: inset(50%)`), never `display: none` or `visibility: hidden` — either of those would
remove the content from the accessibility tree along with the viewport, which is the whole failure
mode this element exists to avoid.

The hiding applies only while nothing inside holds focus, so anything focusable inside becomes
visible, back in normal flow, the moment a keyboard user reaches it. That is what makes it usable
for a skip link.

**Properties:** none. **Events:** none. **Slots:** default (the content to hide).
**CSS parts:** none — the host itself is the box. **Themeable custom properties:** none.

```html
<lr-visually-hidden
  ><a href="#main">Skip to main content</a></lr-visually-hidden
>
```

Every hiding declaration (including a zero margin and padding) is `!important`, deliberately: the
element's contract is that the content is hidden, and a consumer stylesheet that accidentally set
`position: static` or a flow margin on it would silently expose or offset it. Style the revealed
state with `lr-visually-hidden:focus-within { ... }`; padding, border and margin set there apply.

---

## `lr-divider`

Unsupported orientation values normalize to `horizontal`. The boolean `vertical` shorthand wins while present.

A semantic separator: renders `<hr part="base" role="separator" aria-orientation="…">`. A host
`aria-label` is forwarded to that inner semantic owner.

**Properties:** `orientation: 'horizontal' | 'vertical' = 'horizontal'` (reflected),
`vertical: boolean = false` (reflected Shoelace-compatible shorthand),
`labelPlacement: 'start' | 'center' | 'end' = 'center'` (`label-placement`, reflected) and
`withLabel: boolean = false` (`with-label`, reflected).

**Label:** slotted content in the default slot is drawn on the line; the base then becomes a
`div role="separator"` with `line` / `line-start` / `line-end` and `label` parts, and the label text
names the separator unless the host sets `aria-label`. `with-label` follows the real slot content in
the browser; set it on server-rendered markup so the labeled layout exists before hydration.

**Events:** none. **Slots:** default (label). **CSS parts:** `base`, `line`, `line-start`,
`line-end`, `label`.

**Themeable custom properties:** `--color` (falls back to `--lr-color-border-subtle`, the
decorative-edge token, which itself resolves to `--lr-color-border` unless a theme sets a subtle
border), `--width` (falls back to `--lr-border-width-thin`), and `--spacing` (default `0`, applied
on the cross axis), `--label-spacing` (label padding, default `--lr-space-s`) and `--label-offset`
(short line length for a `start`/`end` label, default `2em`).

The host is `display: block` when horizontal and `display: inline-block; block-size: 100%` when
vertical, so a vertical divider fills its flex/grid row's height with no extra CSS — but it needs a
parent that actually has a resolved height.

---

## `lr-format-number`

`Intl.NumberFormat` output.

Set `scale="si"` and supply the base symbol in `unit` to display an engineering quantity.
For example, `<lr-format-number locale="fr" scale="si" unit="Wh" value="1500000"></lr-format-number>`
displays `1,5 MWh`. The default `scale="none"` keeps the standard formatter. SI mode uses decimal
notation, honors grouping and digit options, and promotes an amount that rounds to 1000.
`minPrefix` (attribute `min-prefix`) and `maxPrefix` (attribute `max-prefix`) bound the ladder of `""`, `k`, `M`, `G`, and `T`. Set both to the same
prefix to share a scale across chart labels. `unitSeparator` (attribute `unit-separator`) defaults to a narrow no-break space
and accepts an empty string. A missing unit or invalid prefix interval displays the fallback slot.

Removing `currency` preserves the removal readback while formatting with the declared USD fallback.
An explicitly blank currency also keeps its existing USD formatting fallback, and a later valid
currency takes effect normally.

Shared by the formatters (`lr-format-number`, `lr-format-date`, `lr-format-duration`, `lr-format-bytes`,
`lr-relative-time`): each is text-only — a `display: inline` host that inherits the surrounding color and font, with **no CSS parts, no events, and
no themeable custom properties of its own** — rendering one formatted string into its shadow root.
Locale comes from the shared `effectiveLocale` (this element's own `locale`, else the nearest
inherited `lang`; see `llms/shared.md`) and is passed to `Intl` as `undefined` when it resolves
empty; that resolves to the active `setLyraLocale()` locale, else English. Every `Intl` instance is pulled from the shared
memoized `internal/intl-cache.ts` (one instance per locale + options pair, LRU-capped), so these are
cheap to use per row in a large table or feed.

Malformed runtime options fall back to a safe option set without discarding an otherwise-valid
effective locale. A locale the engine rejects falls back to the active locale, then English.

**Properties:**

- `value: number | bigint | string = 0`. Decimal strings preserve exact digits within the native `Intl.NumberFormat` decimal-string exponent range. Integer strings and integral scaled amounts retain the bigint range. Blank or removed value attributes restore zero.
- `minorUnits: number = 0` (`minor-units`, reflected). A positive integer scales an integer input by a decimal power before localization. For example, `value="12345" minor-units="2"` formats 123.45. A fractional input with a positive scale or an invalid scale displays the fallback slot.
- `type: 'currency' | 'decimal' | 'percent' = 'decimal'`
- `scale: 'none' | 'si' = 'none'`, `unit: string = ''`, `minPrefix: LyraSiPrefix = ''` (`min-prefix`),
  `maxPrefix: LyraSiPrefix = 'T'` (`max-prefix`) and `unitSeparator: string = '\u202f'`
  (`unit-separator`) — the SI options described above; a non-string separator uses the default separator
- `currency: string = 'USD'` and `currencyDisplay: 'symbol' | 'narrowSymbol' | 'code' | 'name' =
'symbol'` (`currency-display`); used only by currency formatting
- `withoutGrouping: boolean = false` (`without-grouping`) and `noGrouping: boolean = false`
  (`no-grouping`) — Web Awesome/Shoelace aliases; either disables grouping separators. With both
  false, the `Intl.NumberFormat` option is omitted so each locale and notation keeps its own default
  grouping policy
- `notation: 'standard' | 'compact' | 'scientific' | 'engineering' = 'standard'`
- `minimumIntegerDigits?: number` (attribute `minimum-integer-digits`)
- `minimumFractionDigits?: number` (attribute `minimum-fraction-digits`)
- `maximumFractionDigits?: number` (attribute `maximum-fraction-digits`)
- `minimumSignificantDigits?: number` / `maximumSignificantDigits?: number` (matching kebab-case
  attributes)

**Slots:** default — fallback content, rendered when the value cannot be formatted: invalid `minorUnits` or a fractional value with positive `minorUnits`, a missing SI `unit` or invalid prefix interval, or a `value` that is not finite (`NaN`/`Infinity`,
e.g. a malformed attribute) or the formatted string is empty.

All digit properties are finite-integer guarded before `Intl` construction: integer/significant
digits clamp to `[1, 21]`, fractions to `[0, 100]`, and crossed minimum/maximum pairs are ordered.
Leaving a digit property `undefined` preserves `Intl`'s defaults. Removing its attribute restores
that `undefined` value. Closed-set values assigned through untyped JavaScript fall back to their
documented defaults.

## `lr-format-date`

`Intl.DateTimeFormat` output. Text-only host — no CSS parts, events, or own tokens; locale
resolution and `Intl`-instance caching are as described in
`llms/components/lr-format-number.md`.

**Properties:**

- `date: string | number | Date = new Date()` — removing the attribute restores the construction-time
  instant. Numeric HTML attributes are epoch milliseconds, matching numeric property assignment.
  Nonnumeric strings retain ordinary date parsing. An explicitly empty attribute renders the fallback.
- optional granular fields: `weekday`, `era`, `year`, `month`, `day`, `hour`, `minute`, `second`,
  and `timeZoneName` (attribute `time-zone-name`), each restricted to its corresponding published
  `Intl.DateTimeFormat` literal set
- `dateStyle?: 'full'|'long'|'medium'|'short'` (attribute `date-style`), `timeStyle?: …`
  (attribute `time-style`) — the preset-style set
- `timeZone?: string` (attribute `time-zone`) — an IANA zone name, forwarded through **both** option
  sets
- `hourFormat: 'auto' | '12' | '24' = 'auto'` (`hour-format`) — maps to `hour12` when explicit

Setting either `dateStyle` or `timeStyle` switches the component to the preset-style set and the
granular fields are then ignored entirely (`Intl` throws when the two are mixed); leave both unset
to use the granular set. An unparseable `date` renders the default slot. An invalid
`timeZone` throws a `RangeError` inside `Intl`, which is caught and retried once without the zone —
so the output falls back to the browser's local zone instead of failing to render. Valid output is
wrapped in semantic `<time datetime="…">`. Date input accepts primitive strings/numbers or a
genuine `Date`; arbitrary objects are rejected without calling their `valueOf()`, `toString()`, or
other conversion hooks.

Server-rendered text switches to the browser's clock and time zone right after hydration.

**Slots:** default — fallback content for an invalid/unparseable `date`.

## `lr-format-bytes`

Byte/bit output via `Intl.NumberFormat`'s `style: 'unit'`, so the unit name is localized too.
Text-only host — no CSS parts, events, or own tokens; locale resolution and
`Intl`-instance caching are as described under `lr-format-number` above.

**Properties:**

- `value: number = 0`
- `unit: 'byte' | 'bit' = 'byte'`
- `per?: 'second' | 'minute' | 'hour'` — displays a localized rate. Supply a value already measured per the selected interval.
- `display: 'long' | 'short' | 'narrow' = 'short'` — forwarded as `unitDisplay`
- `unitStep: number = 1000` (attribute `unit-step`) — mapped decimal scaling. `1024` is the opt-in binary extension
- `unitNames: 'si' | 'iec' = 'si'` (attribute `unit-names`) — `iec` switches to binary IEC symbols with a fixed step of 1024
- `decimals: number = 1` — maximum fraction digits on the scaled amount

**Slots:** default — fallback content, rendered only when `value` is not finite.

The selected ladder is `byte`/`kilobyte`… or `bit`/`kilobit`… through peta. Each unit starts at its
corresponding power of `unitStep` in absolute magnitude. The base unit includes zero, and the peta
unit covers all larger values. A non-finite `unitStep` or a step of `1` or less falls back to `1000`.
`decimals` clamps to `[0, 10]`. Setting `unit-step="1024"` prints SI-named units such as `kB` and
`MB` through `Intl`.

Set `unit-names="iec"` or pass `{ unitNames: 'iec' }` as the third argument to `formatBytes` or `formatFileSize` for binary
prefixes and a fixed step of 1024. For example, 1,572,864 bytes reads `1.5 MiB` in English
and `1,5 Mio` in French. IEC symbols compose with `per` for rates. The `formatIecUnit` message
accepts `{prefix}` and `{symbol}` for custom labels. The default `si` keeps existing unit names.

With `display="short"` the base rung uses the locale's narrow unit symbol whenever that symbol is
how the short kilo rung ends, so sizes read `20 B`, `1.5 kB` (French `20 o`, `1,5 ko`) instead of
Intl's short `20 byte`, and rates read `20 B/s` beside `1.5 kB/s`. A locale whose kilo rung is itself a word keeps Intl's short base wording;
`long` and `narrow` displays are Intl's own. `formatBytes()` and `formatFileSize()` share this.

## `lr-format-duration`

Displays elapsed seconds as localized days, hours, minutes and seconds. Use `value` for the
duration in seconds (default `0`) and `display` for the width of unit names (`short` by default,
also `long` or `narrow`). Fractional seconds truncate toward zero. Zero renders explicitly.
Non-finite values render the default slot. The element follows the effective locale and renders
bidirectionally isolated text.

- `largestUnit: LyraDurationUnit = 'day'` (attribute `largest-unit`) rolls larger units into the
  selected unit. For instance, 25 elapsed hours can display as 25 hours.
- `smallestUnit: LyraDurationUnit = 'second'` (attribute `smallest-unit`) truncates smaller units
  toward zero. If all elapsed time is below that precision, it displays zero of that unit.
- `maxUnits: number = 4` (attribute `max-units`) limits the count of displayed nonzero units,
  from largest to smallest. Finite limits truncate and clamp to 1–4. A blank attribute restores the
  default.

`LyraDurationUnit` is `'day' | 'hour' | 'minute' | 'second'`. Invalid units use their defaults.
If the smallest unit is larger than the largest unit, the largest unit governs both ends.

```html
<lr-format-duration value="1047600" display="long" lang="fr"></lr-format-duration>
<lr-format-duration value="1098120" display="narrow" smallest-unit="minute" max-units="2">
</lr-format-duration>
```

## `lr-relative-time`

`Intl.RelativeTimeFormat` output ("3 hours ago", "in 2 days"), relative to `Date.now()` at render.
Text-only host — no CSS parts, events, or own tokens; locale resolution and `Intl`-instance caching
are as described under `lr-format-number` above.

**Properties:**

- `date: string | number | Date = new Date()` — removing the attribute restores the construction-time
  instant. Numeric HTML attributes are epoch milliseconds, matching numeric property assignment.
  Nonnumeric strings retain ordinary date parsing. An explicitly empty attribute renders no text.
- `unit: 'second'|'minute'|'hour'|'day'|'week'|'month'|'quarter'|'year'|'auto' = 'auto'` — `'auto'`
  picks the largest unit whose own length fits inside the elapsed time, then rounds; naming a unit
  forces it (so a 90-minute delta with `unit="day"` rounds to "today"/0 days)
- `numeric: 'always' | 'auto' = 'auto'` — `Intl`'s own option: `'auto'` allows "yesterday"/"tomorrow"
  in place of "1 day ago"/"in 1 day"; `'always'` keeps the numeric phrasing
- `format: 'long' | 'short' | 'narrow' = 'long'` — forwarded as relative-time `style`
- `sync: boolean = false` — schedules one timeout at the next rounded-value or auto-unit boundary,
  rather than fixed polling; it is cleared on disconnect and recalculated when inputs change

Valid output is semantic `<time datetime="…">`. **Slots:** none — an unparseable `date` renders the
empty string, with no fallback-content hook (unlike the four `lr-format-*` components above).
Date input accepts primitive strings/numbers or a genuine `Date`; arbitrary objects are rejected
without calling their conversion hooks. Server-rendered text switches to the browser's clock right
after hydration.

## `lr-known-date`

Each field references the visible error before its hint. Slotted messages replace the corresponding attribute text.

The field label accepts `--lr-form-control-label-font-size`,
`--lr-form-control-label-font-weight`, and `--lr-form-control-label-color`.

A form-associated control for a date the user already knows (a birthdate, a passport expiry),
collected as three plain day/month/year number fields in the locale's natural order rather than a
calendar popup. Uses the shared `FormAssociated` mixin; the submitted value is always canonical ISO
8601 (`YYYY-MM-DD`), or `''` while any field is blank or the combination isn't a real calendar date.

Host `aria-describedby` resolves external guidance onto the aggregate date fieldset and follows live
target replacement/removal/reinsertion and document adoption. Each native field retains the
component’s local hint and error guidance. Removed `label` and `hint` render as absent. Removing
`day-label`, `month-label`, or `year-label` restores that field’s localized omitted default; an
explicitly empty label remains empty. Own or fieldset disablement preserves each field’s resting
paint on hover and press.

**Properties:**

- `value: string` — canonical `YYYY-MM-DD` or `''`. Assignment goes through a strict-ISO gate:
  a non-zero-padded (`"2007-3-27"`) or calendar-invalid (`"2007-02-30"`) literal sanitizes to `''`
  and clears all three fields. Programmatic assignment never emits `input`/`change`. Assigning the
  date the control already holds keeps the typed field text and the pending `change`
- `valueAsDate: Date | null` — the first instant of the day in `timeZone` (attribute `time-zone`), or browser-local midnight when unset. Assigning an instant selects its calendar day in that zone. Assigning `null` clears the field.
- `parts: LyraKnownDateParts` — the live raw `{ day, month, year }` strings. Assigning a complete valid set
  synchronizes the canonical `value`; assigning an incomplete or impossible set clears `value`.
  Assigning the same object, or one with the current field text, is ignored
- `valueInput: HTMLInputElement` — hidden native `type="date"` mirror kept synchronized with
  `value`, `min`, `max`, `required`, `disabled`, and `readonly` for integrations that inspect native
  date constraints
- `validationTarget: HTMLElement | undefined` (attribute: false) — the browser validation bubble's
  focus anchor; defaults to the first visible day/month/year field in locale order, never the
  hidden `valueInput` mirror. Settable to override which element the popup anchors to
- `min: string = ''`, `max: string = ''` — inclusive `YYYY-MM-DD` bounds, surfaced as
  `rangeUnderflow`/`rangeOverflow`; the validation messages show them as localized dates
- `readonly: boolean = false` (reflected) — also suspends all validity flags
- `appearance: 'filled' | 'outlined' | 'filled-outlined' = 'outlined'` (reflected) — field fill and
  border treatment; `pill: boolean = false` (reflected) rounds every field fully
- `size: '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' = 'm'` (reflected) — control density on the library's
  shared six-step ladder, scaling each field's height floor, padding, font size and corner radius
  together so a birthdate field lines up with the `lr-input`/`lr-date-input` beside it at the same
  declared size. `'small'`/`'medium'`/`'large'` are accepted as exact synonyms of `'s'`/`'m'`/`'l'`,
  so migrating from an upstream that spells them that way needs no attribute rewrite. Every tier
  resolves to at least the 24px pointer-target floor, so even `'2xs'` stays usable
- `label: string = ''`, `hint: string = ''`, `errorText: string = ''` (attribute `error-text`)
- `locale: string = ''` — BCP-47 override for field order and per-field label sampling only
  (redeclared non-reflecting over the base `locale`, like `lr-date-input`)
- `autocomplete: string = ''` — the special value `'bday'` expands to
  `bday-day`/`bday-month`/`bday-year` across the three fields; `'on'` and `'off'` apply to all three,
  while any other non-empty field-specific token is forwarded only to the year field
- `withLabel: boolean = false` (`with-label`) and `withHint: boolean = false` (`with-hint`) — SSR
  slot-presence hints. Normal client rendering detects slotted label/hint content automatically
- `dayLabel?: string` (`day-label`), `monthLabel?: string` (`month-label`), `yearLabel?: string`
  (`year-label`) — visible **and** accessible per-field labels. `undefined` uses the corresponding
  localized default; every supplied string, including `''` and the old English copy, is
  caller-owned
- `accessibleLabel: string | null = null` (attribute `aria-label`) — applied to `[part="fieldset"]`,
  which owns the group role, overriding the `<legend>`-derived name
- The shared form surface adds `defaultValue`, `customError` (`custom-error`), `getForm()`,
  `checkValidity()`, `reportValidity()`, and `setCustomValidity(message)`.

**Static constructor API:** `LyraKnownDate.validators` is the mirrored callable validator catalog.
Each access returns a fresh `LyraFormValidator<LyraKnownDate>[]`; its entry observes
`required`/`disabled`/`readonly`/`value`/`min`/`max`, and `checkValidity(element)` projects the
element's current `ValidityState` into `{ isValid, message, invalidKeys }` without changing it.

```ts
import { LyraKnownDate } from "@aceshooting/lyra-ui/components/lr-known-date.js";

const knownDate = document.querySelector("lr-known-date")!;
const result = LyraKnownDate.validators[0].checkValidity(knownDate);
```

For mapped JavaScript/TypeScript compatibility, assigning `null` to `name` clears it to the
canonical `''` read value and removes the `name` attribute. The getter remains non-nullable.

**Methods:** `focus(options?)` focuses the first empty field in locale order (or the first field when
all are filled); `blur()` blurs whichever field currently has focus; `resetValidity()` clears a
consumer-supplied custom error and republishes intrinsic constraints;
`formStateRestoreCallback(state)` restores a string state and clears for other shapes.

**Events:** native bubbling/composed `InputEvent` `input` (every keystroke, preserving the private
field edit's `inputType`) and native
bubbling/composed `Event` `change` (a field blur where the composite value newly transitioned),
plus re-dispatched bubbling/composed `focus` and `blur` (`blur` fires once when focus
leaves all three fields, not per field-to-field Tab; each field receiving focus produces exactly
one public `focus`, with the private trusted focus suppressed). A field-to-field focus event uses
`relatedTarget: null` so shadow retargeting cannot suppress the host notification; external related
targets are preserved. `input`/`change` detail is
`{ value, day, month, year, field }` — `value` is the canonical ISO date or `''`, `day`/`month`/`year`
are the live raw typed text, and `field` is `'day' | 'month' | 'year'`, whichever was last edited.
`lr-input` and `lr-change` carry the same `{ value, day, month, year, field }` detail after their
respective native events. `lr-invalid` (no detail) is emitted once as a bubbling/composed alias
when native validity fails.

**Slots:** `label`, `hint`, `error` (each replaces its matching property's text when slotted).

**CSS parts:** `base`, `known-date`, and `form-control` are aliases on the same outer wrapper;
`fieldset` (the `<fieldset>` grouping the fields —
carries `aria-label` when `accessibleLabel` is set), `legend` (the `<legend>`; hidden when there is
no label, and grows a `*` suffix while `required`), `form-control-label`, `fields` / `form-control-input` (aliases on the flex row), `field` (one field
block, repeated three times, `data-field="day"|"month"|"year"`) plus its matching `field-day`,
`field-month`, or `field-year` token, `field-input` (the native
`<input type="text" inputmode="numeric">` inside it, same `data-field` marker), `field-label` (the
small per-field text label), `hint`, `error` (visible non-live validation text and the fields'
`aria-describedby` target).

Once initial rendering and slot distribution settle, a newly visible or changed validation error
is appended exactly once to Lyra's shared assertive light-DOM announcement sink. Identical renders
are deduplicated, while clearing and later re-showing the same error announces it again. Initial
connection and reconnection do not replay an existing error. Hidden, inert, CSS-hidden, and
`aria-hidden` slotted error content is excluded; revealing meaningful error text is the change that
announces it. Within that error content, `display:none` and `content-visibility:hidden` prune a
branch; a `visibility:hidden|collapse` wrapper suppresses its own text while a descendant that
restores `visibility:visible` remains exposed. Updates also stay silent while the control or a
composed ancestor is hidden, then the current error announces if it becomes newly visible. This
tracking follows nested forwarding slots as well: mutations and reassignment of their flattened
assigned nodes update the announcement without requiring the wrapper component to re-render.

**The required marker.** The `*` the legend grows while `required` is the library's shared
required-field marker, and it takes the same three consumer-settable properties every other
labelled control in the library does: `--lr-form-control-required-content` (the glyph, as a quoted
CSS `content` string; `''` suppresses it), `--lr-form-control-required-color` (default
`var(--lr-color-danger)`) and `--lr-form-control-required-offset` (default `0`). One declaration on
an ancestor — `:root` included — retunes this marker along with every other one in the page. The
one detail specific to this component: `[part="legend"]` owns the marker, while
`[part="form-control-label"]` owns only the label content inside that legend. A
`::part(form-control-label)` rule therefore cannot retheme the marker; use the three public marker
properties above. With no label the legend is hidden and nothing is painted. Full description in
`llms/shared.md` → "The required-field marker".

**CSS states:** `:state(blank)` while the composite value is empty/incomplete;
`:state(disabled)` for direct or fieldset-cascaded disablement.

**Themeable custom properties:** `--lr-known-date-field-padding-block`,
`--lr-known-date-field-padding-inline`, `--lr-known-date-field-font-size` and
`--lr-known-date-field-min-height` all read the shared control ladder rather than a hand-kept copy
of the scale — respectively `--lr-form-control-padding-block`, `--lr-form-control-padding-inline`,
`--lr-form-control-font-size`, and `max(var(--lr-form-control-height), var(--lr-size-24px))`, each
of which the ladder re-points per `size` tier. That is what keeps the three fields the same height
as an `<lr-input>`/`<lr-date-input>` in the same form row at every tier; the
`--lr-known-date-field-*` names are unchanged and are still the documented override point. The
min-height resolves to 24px at `2xs`/`xs` (WCAG 2.2 SC 2.5.8's pointer-target floor, above the
ladder's own 1.25rem/1.5rem there), 2rem at `s`, 2.25rem at `m`, 2.5rem at `l`, 3.5rem at `xl`.
Also `--lr-known-date-field-height`,
`--lr-known-date-field-gap` (default `--lr-space-s` — gap between the three field blocks),
`--lr-known-date-day-field-width` / `--lr-known-date-month-field-width` (default `--lr-size-3-5em`)
and `--lr-known-date-year-field-width` (default `--lr-size-5em`) — the per-field input widths, not
size-scaled. `--lr-known-date-invalid-border-color` (default `var(--lr-color-danger)`) — border
color of each `field-input` while `:host([data-invalid])` is set. Component-scoped indirection over
the shared `--lr-color-danger` token, so a consumer can retheme just this invalid-field border
without repainting every other component that reads the same shared danger token. Under a coarse or
hover-less pointer, each `field-input`'s font size is floored at
`--lr-form-control-touch-font-size-min` (default `16px`; `0px` opts out) so mobile Safari does not
zoom on focus.

The two height knobs work as a pair on `[part='field-input']`, the same way
`lr-input`/`lr-select`/`lr-combobox`/`lr-date-input` expose theirs:

- `--lr-known-date-field-min-height` is a **floor** whose private default follows each `size` tier
  through the shared ladder; an inherited or direct public value remains authoritative. At the
  small tiers the default exceeds the field's own padding/font-driven height and is what
  actually pins the rendered box — that is how `2xs`/`xs` keep a 24px pointer target; at `l`/`xl`
  the content height already clears it, so it is inert there and only raising it changes anything.
- `--lr-known-date-field-height` pins an **exact** height (both floors and caps), so the three
  inputs can line up with a neighbouring control of a known height. It is **undeclared by
  default** — the field grows to fit its content. Never set it to `auto`: `auto` is a valid
  declared value that wins over the `var()` fallback arm, which would make the per-tier floor
  dead code. To go back to the default behavior, remove the declaration rather than neutralizing
  it. Because the component never declares it, it can be set inline, from an ancestor, or from an
  outer-tree rule.

**Known gotchas:**

- Field _order_ is derived from the locale by formatting a probe date (Jan 2 2026) with
  `Intl.DateTimeFormat` and reading back the part order — not from `Date.parse()`'s mm/dd/yyyy bias.
  It falls back to `month, day, year` only when that sampling fails.
- Auto-advance (typing a field's last digit moves to the next) and backspace-into-the-previous-field
  are this library's own additions, not Web Awesome parity. Auto-advance is purely digit-count
  based, never value based.
- Each `<input>` keeps exactly the digits that were typed — never zero-padded, range-clamped, or
  reverted to a previous value; only the composite `value` is normalized to zero-padded ISO.
- Non-digit characters are stripped in the `input` handler before they reach field state (the
  native `<input>`'s own value is rewritten in the same tick). Locale-specific numerals _are_
  accepted and transliterated to ASCII, not rejected: Arabic-Indic (`٠`–`٩`) and Extended
  Arabic-Indic/Persian (`۰`–`۹`) digits are mapped unconditionally, and the digits of
  `effectiveLocale`'s own numbering system are added on top via `Intl.NumberFormat`, so typing
  `٢٠٢٦` into the year field commits `2026`.
- ArrowLeft/ArrowRight cross fields at a field's text boundary, and the _physical_ key meaning
  "next field" flips under an inherited `dir="rtl"`; the locale-derived field order itself does not.
- A blank composite is `valueMissing` only when **all three** fields are blank; a partially typed
  required date reports `badInput` instead.
- The host carries a `:state(blank)` custom state whenever `value === ''`, and `data-invalid` only
  once touched (first blur out of the whole control) and actually invalid.

**Additional API surface:**

- `click()` — Activates the first native field in locale order.

Further custom properties:

- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

## `lr-random-content`

Its built-in glyph-only action buttons read the shared `--lr-icon-button-bg`, `--lr-icon-button-border`, `--lr-icon-button-color` and `--lr-icon-button-radius` tokens for their resting paint.

Both built-in actions read `--lr-random-content-action-hover-bg`, `--lr-random-content-action-hover-color`,
`--lr-random-content-action-active-bg` and `--lr-random-content-action-active-color`.
Set `autoplay-interval` to control the time between selections.

Shows a chosen subset of its slotted children and hides the rest — A/B copy testing, testimonial
rotation, varying marketing copy per render or interval — with no custom JS beyond slotting the
candidates. Selection is applied by setting `hidden` + `aria-hidden` directly on the light-DOM
children; nothing is moved or cloned.

**Properties:**

- `items: number = 1` — how many children are shown **simultaneously**; a count, not the pool.
  Normalized to a finite integer clamped to `[1, poolSize]`
- `mode: 'unique' | 'random' | 'sequence' = 'unique'` (reflected; an unsupported value normalizes to
  `'unique'`) — `'random'` re-rolls freely (repeats
  possible); `'unique'` retries up to 10 times to avoid re-picking the previous selection (only
  when the pool is larger than `items`); `'sequence'` walks the pool in order with a wrapping cursor
- `animation: 'none' | 'fade' | 'fade-up' | 'fade-down' | 'fade-left' | 'fade-right' = 'none'`
  (reflected; an unsupported or removed attribute reads as `'none'`) — entrance effect applied to a
  child the instant it becomes shown
- `autoplay: boolean = false` (reflected)
- `paused: boolean = false` (reflected) — suppresses autoplay. The built-in pause/resume action
  toggles this state; a programmatic assignment remains silent.
- `autoplayInterval: number = 3000` (attribute `autoplay-interval`) — clamped to a 1000 ms floor
- `withNext: boolean = false` (attribute `with-next`, reflected) — show a built-in refresh-glyph action
  (localized via `randomContentNext`, "Show another") that calls `randomize()` and re-arms the autoplay timer, so a
  manual pick is not replaced by a tick already in flight. It renders independently of `autoplay`
  and, unlike the pause button, does not suspend autoplay while focused, so a click always re-arms the timer.

**Methods:** `restart(): void` — re-arms the autoplay timer for a full `autoplayInterval`; a no-op
while autoplay is off, paused, focus-suspended, reduced-motion, or the pool has fewer than two
candidates. `randomize(): readonly Element[]` — re-selects using the current `mode`, applies
`hidden`/`aria-hidden`, emits `lr-content-change`, appends the exposed selection text to the shared
polite announcement sink (even when `autoplay` is enabled), and returns the elements now shown.
Does **not** reset or restart the autoplay timer; call `restart()` afterwards or use `with-next`.

**Events:** `lr-content-change` (`detail: { readonly items: readonly Element[] }` — a frozen
snapshot of the exact elements now shown, in display order). Fires on first render, on
`randomize()`, on a real slot-content change, and on
each autoplay tick; never when the eligible pool is empty, and not when the element is only moved
within the document (it keeps the selection it showed). `lr-pause-change`
(`detail: { paused: boolean }`) fires only when the built-in pause/resume button toggles `paused`, so a
host mirroring or persisting that state stays in sync; a programmatic `paused` write stays silent,
so a controlled binding can't echo itself. Same event name and payload shape as `<lr-poll-status>`'s
identical affordance, so one handler serves both.

**Slots:** default — the candidate pool. Direct **element** children, including SVG elements, are
eligible. When a wrapper
places a forwarding `<slot>` directly in the pool, its flattened projected elements become the
candidates; an arbitrary nested custom-element subtree remains one opaque direct candidate.

**CSS parts:** `base` — the ordinary wrapper around the default slot; a host `aria-label` gives it
a non-live `role="group"` and is included as announcement context. Selection changes after mount
are appended to Lyra's shared light-DOM polite announcement sink; nested `hidden`, `inert`,
`aria-hidden="true"`, `display:none`, and `content-visibility:hidden` branches are omitted. A
`visibility:hidden|collapse` wrapper suppresses its own text but not a descendant that restores
`visibility:visible`. Timer-driven autoplay ticks stay silent to avoid spam,
but a direct `randomize()` call still announces while `autoplay` is enabled. Initial connection and
reconnection are also silent, including a detached reactive selection change whose update settles
during reattachment; changes while the component or a composed ancestor is accessibility-hidden
stay silent too. A nested forwarding slot contributes flattened assigned content rather than its
fallback; later assignment and assigned-node text/style/visibility changes announce only when they
change the currently exposed selection, while initial distribution remains silent. `pause-button`
— the localized autoplay pause/resume action, rendered
only while `autoplay` is enabled, named by its action (`Pause rotation`/`Resume rotation`) with no pressed state.
Pressing Resume restarts autoplay even while focus rests on the button. `next-button` — the
opt-in localized action rendered while `with-next` is set, sharing the pause button's styling.

**Themeable custom properties:** Web Awesome aliases `--animation-duration` (default `300ms`),
`--animation-easing` (default `ease`), and `--animation-translate` (default
`--lr-size-0-5em` — travel distance for the four directional `fade-*` effects) feed the mapped
`--lr-animation-duration`, `--lr-animation-easing`, and `--lr-animation-translate` names. Existing
`--lr-random-content-animation-duration`, `--lr-random-content-animation-easing`, and
`--lr-random-content-animation-translate` names remain fallbacks. The base owns a wrapping flex
layout for simultaneous selections; `--lr-random-content-item-gap` (default `--lr-space-s`) sets
the row/column gap and `--lr-random-content-item-alignment` (default `flex-start`) sets cross-axis
alignment. Slotted candidates establish transformable inline-block boxes, so directional entrance
animations retain their travel for ordinary inline elements.

**Web Awesome migration note:** `migrate-wa` performs the tag rename and reports only the behavior
groups exercised by each use: host layout (`display: contents` versus Lyra's block host),
multi-item layout ownership, the bounded retry used by `mode="unique"`, direct forwarding-slot
candidates, and autoplay semantics (reduced-motion suppression, silent timer ticks, focus-only
pause, and Lyra's visible localized pause/resume control). An empty element is rewritten without a
behavior warning; direct SVG candidates and the documented animation vocabulary are parity cases.

**Known gotchas:**

- Autoplay is suppressed entirely under `prefers-reduced-motion: reduce`, and whenever the eligible
  pool has fewer than 2 children. The preference is re-observed live, not just read once.
- `fade-left`/`fade-right` are physical-direction transforms (upstream naming), deliberately **not**
  mirrored under `:dir(rtl)` — they are not previous/next navigational semantics.
- The entrance animation targets `::slotted(*)`, which the library-wide reduced-motion rule cannot
  reach (it only covers the shadow tree), so this component guards it with its own media query.
- The host is `display: block`. For an inline text-fragment swap inside a sentence, override
  `lr-random-content { display: inline; }` from outside; `display: contents` is deliberately not
  used (a11y-tree inconsistencies across engines).
- Slot/focus microtasks and autoplay never queue new selection work while detached; reconnecting
  starts again from current state rather than replaying stale work.
- Non-selected candidates are hidden by the component's own `::slotted([hidden])` rule, not by the
  UA's. `::slotted(*)` sets `display: inline-block` on every candidate, and an author-origin
  declaration always beats the user-agent `[hidden] { display: none }` — so the rule that restores
  the native meaning of `hidden` is load-bearing, and an author overriding `display` on
  `::slotted` content from outside must keep the hidden case at `display: none`.
  `hidden="until-found"` is exempted, exactly as the UA rule exempts it.
- **Before script runs, the first candidate is the one that shows.** Selection happens after the
  first client render and works by setting `hidden`/`aria-hidden` on light-DOM siblings, which Lit
  hydration never compares, so a server renderer can never produce it. Every candidate after the
  first is therefore hidden by CSS until a selection has been applied: a server-rendered page — or
  one whose script never runs — paints one candidate rather than the whole pool. Randomness itself
  cannot survive SSR (there is no shared seed), so order the pool if a specific candidate should be
  the pre-hydration one. With `items > 1` the pre-hydration paint is still a single candidate.

## `lr-tour`

A spotlight-and-step guided walkthrough for first-run onboarding: each step anchors a popover to a
target element elsewhere in the page via the shared Floating UI positioner, over a dimmed
full-viewport backdrop with a cutout/ring around the current target, with Next/Previous/Skip
controls and a step-progress indicator. Controlled component — `steps` is never mutated; only
`activeIndex` and `open` are self-managed. Blank headings and steps without body content
leave those rows out of the panel layout.

When the tour ends, focus returns to the element that held it when the tour started, including one the host re-shows only after the tour ends.

**Properties:**

- `open: boolean = false` (reflected) — no separate `show()`/`hide()`; after the initial silent
  render, writes run `start()`/`end('api')` with their events, so `open = false` can be vetoed through
  `lr-tour-end-request`. An `open` declared at mount while `steps` is still empty waits (reflected,
  nothing rendered, no event) for the next `steps` assignment, however late: non-empty steps start
  the tour, an empty array ends it with `lr-tour-end` reason `unavailable`, and unsetting `open`
  ends the wait like any `end('api')`
- `steps: readonly Readonly<LyraTourStep>[] = []` (attribute: false) — assignment takes a shallow
  frozen snapshot; empty renders nothing
- `activeIndex: number = 0` (attribute `active-index`, reflected) — clamped to
  `[0, steps.length - 1]` as a finite integer, including for a direct property/attribute write that
  bypasses `goToStep()`; fractions floor and non-finite values fall back to `0`
- `placement: Placement = 'bottom'` (reflected) — tour-level Floating UI default, overridable per
  step; resolved through `rtlAwarePlacement()`. An unsupported or blank value reads as `'bottom'`
- `distance: number = 12` — px offset between target and popover. Tour-level only (no per-step
  override); may be negative for overlap
- `spotlightPadding: number | string = 4` (attribute `spotlight-padding`) — extra space between the
  target's box and the cutout/ring: a number of px, or a CSS length in `px`, `rem`, `em`, `vw` or
  `vh`, resolved to px on every paint (`rem` against the root font size, `em` against the tour's
  own); any other value uses the 4px default. Overridable per step (in px)
- `lightDismiss: boolean = false` (attribute `light-dismiss`) — matches `lr-dialog`'s opt-in
  `lightDismiss`: a backdrop click does **nothing** by default so a stray click
  can't discard onboarding progress. Set it to make a backdrop click `end('skip')`
- `withoutProgress: boolean = false` (attribute `without-progress`) — omits the "Step X of Y" text +
  dots.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — also shows `interactiveTarget`
  steps in the browser top layer (default modal steps always are), so the backdrop, spotlight and
  popover paint above a sibling surface stacked higher than a `z-index`ed fixed or sticky header,
  toolbar or rail the host sits in. Unset, an interactive step is promoted only when an ancestor
  traps the host or its target is itself in the top layer, so overlays the live target opens stay
  above the tour; with it set, such an overlay needs its own `top-layer`. Applies live while open;
  without Popover API support the tour keeps its ordinary `z-index`.
- `aria-label` (a plain host attribute, not a public JS property) — names **every** step's popover,
  overriding each step's own `heading` as the `aria-labelledby` source

**Exported types:** `LyraTourStep { stepId: string; target: LyraTourTarget; heading: string; content?: string;
placement?: Placement; spotlightPadding?: number; interactiveTarget?: boolean; hidePrevious?: boolean }`;
`LyraTourTarget = string | HTMLElement | (() => HTMLElement | null)` — a string resolves via
`ownerDocument.querySelector` (top-level light DOM only). Every form resolves exactly once when the
step becomes active and is kept as one connected snapshot for that activation, then resolves again
on a later activation/reconnect. Invalid selectors, throwing resolvers, non-`HTMLElement` results,
and detached elements use the normal missing-target path instead of throwing. `heading` normally
becomes the panel's accessible name; a defensive blank/whitespace heading uses the localized
"Step X of Y" string instead, including when progress is visually hidden or the target is missing.
`content` renders as plain text (no HTML/markdown parsing).
Assigning `steps` clone-normalizes at most 256 own-data plain records into an immutable snapshot;
accessor/inherited/malformed rows and invalid optional fields are omitted while later valid siblings
remain usable. Step ids and headings are bounded to 256 and 4,096 characters, target selector
strings to 8,192, and body content to 65,536. Per-step spotlight padding is finite, non-negative,
and capped at 10,000px. Provider mutation after assignment cannot change rendering or event detail.
`LyraTourEndReason = 'completed' | 'skip' | 'escape' | 'api' | 'unmount' | 'unavailable' | (string & {})`.

**Methods:** `start(index = 0)` (clamps, opens, emits `lr-tour-start`), `next()` (on the last step
ends with `'completed'` instead), `back()` (no-op on the first step), `goToStep(index)` (clamped),
`skip()` (sugar for `end('skip')`), `end(reason: LyraTourEndReason = 'api')`.

**Events:** `lr-tour-step-activate` fires after a changed step index renders. It carries `{ previousIndex, index, step, via }`. The source is `next`, `back`, `goto` or `api` for a direct write;
`lr-tour-start` (`detail: { index }`, not cancelable); `lr-tour-step-change-request`
(`detail: { index, previousIndex, step, via: 'next'|'back'|'goto' }`, **cancelable** — fires before
`activeIndex` changes, so `preventDefault()` gates advancement on a real action; a deliberate
departure from `lr-carousel`'s non-cancelable `lr-slide-change`); `lr-tour-end-request`
(`detail: { reason }`, cancelable before ordinary completion); `lr-tour-end`
(`detail: { reason }`, non-cancelable after closing). Forced removal still notifies with reason
`unmount`, without a request because removal cannot be vetoed. If deferred placement fails, or
`steps` becomes empty while open, the tour closes with reason `unavailable`, also without a
request; the host can use `lr-tour-end` to clear its own open state. Migrate old raw-detail reads to
`detail.reason` and move end vetoes to `lr-tour-end-request`.
`lr-tour-target-missing` (`detail: { index, step }`, informational — the tour does **not** auto-end,
it renders that step viewport-centered with no spotlight). If a target mounts while its step is already open, reassign the steps to resolve it.

**Slots:** default — rich content replacing the active step's plain-text `content`. Not scoped per
step: a consumer needing different rich content per step swaps the slotted children itself (e.g. on
`lr-tour-step-change-request`).

**CSS parts:** `backdrop` (the full-viewport `<svg>` scrim with the cutout, `aria-hidden`),
`spotlight` (the decorative ring around the padded target rect, `pointer-events: none`),
`popover` (the step panel, `role="dialog"`, `aria-modal="true"` for default steps and `"false"` for
an `interactiveTarget` step, `data-unanchored` when the target didn't resolve), `heading` (the
`aria-labelledby` target), `body` (slot or `step.content`),
`progress` (wrapper), `progress-text` (the "Step X of Y" text — an `aria-describedby` target),
`progress-dot` (one decorative dot per step, `data-current` on the active one, `aria-hidden`),
`footer` (the control row), `previous-button`, `skip-button`, `next-button` (the Next control's
label switches to Done on the last step).

**Themeable custom properties:** `--lr-tour-backdrop-color` (default `--lr-color-overlay`),
`--lr-tour-spotlight-radius` (default `--lr-radius` — shared by the cutout and the ring),
`--lr-tour-spotlight-ring-color` (default `--lr-color-brand`), `--lr-tour-spotlight-ring-width`
(default `--lr-border-width-medium`), `--lr-tour-popover-max-width` (default `--lr-size-22rem`,
further capped by `--lr-popover-viewport-clamp` and the positioner's available space),
`--lr-tour-progress-dot-current-bg` (default `var(--lr-color-brand)`) — background of
`progress-dot` for the current step. Component-scoped indirection over the shared `--lr-color-brand`
token, so a consumer can retheme just the current-step dot without repainting every other component
that reuses the same shared brand token.
The step panel paints with the shared overlay-surface family, like `lr-dialog`:
`--lr-overlay-surface` (default `var(--lr-color-surface-container-highest)`), `--lr-overlay-border`,
`--lr-overlay-radius`, and `--lr-overlay-shadow-modal` (default `var(--lr-shadow-l)` here).

`--lr-popover-viewport-clamp` (default `92vw`, from `--lr-theme-popover-viewport-clamp`) is the
shared ceiling that keeps any floating surface inside a narrow viewport. `lr-tour`,
`lr-mention-popover`, and `lr-export-button` all `min()` their own max-inline-size against it, so
retuning `--lr-theme-popover-viewport-clamp` once at `:root` narrows or widens all three together
rather than per component.

`--lr-positioning-strategy` — the step popover reads this same cascading `absolute`/`fixed`
override documented on `<lr-popover>` when a step is (re)positioned, falling back to its own `fixed`
default when nothing is set. There is no per-instance `positioning-strategy` property on `<lr-tour>`;
set the custom property on `:root`, a theme, or one clipping ancestor to change every unset tour
beneath it.

When an ancestor of `<lr-tour>` contains fixed descendants (a `transform`, `filter`, `contain: paint`
and so on), the tour promotes itself to the browser top layer while open, so the scrim, spotlight
ring and click-through keyhole stay in viewport coordinates.

Default modal steps opened outside an existing native `dialog.showModal()` use an internal native modal surface, keeping their controls interactive without moving the tour host. `interactiveTarget` steps remain nonmodal and release that native surface when selected. Mount any tour with interactive-target steps inside the active native dialog, with its targets in that same modal subtree. A tour host outside that dialog becomes platform-inert during an interactive-target step: the target can be used, but the tour’s Next/Skip controls cannot. Top-layer painting does not remove this native nonmodal restriction.

**Known gotchas:**

- By default the spotlighted target is **non-interactive**: it stays visible and announceable (not
  `inert`, not `aria-hidden`) but every pointer event over the viewport is captured by the backdrop.
  A default step uses a modal overlay and traps focus in the panel. Set `step.interactiveTarget` to
  clip the backdrop around the target, switch the panel to nonmodal semantics, and install an
  explicit bounded Tab scope over the panel and the live composed target descendants, so nested,
  forwarded, dynamically disabled, and inert controls cannot leak focus to unrelated page content.
- A live transition between modal and interactive-target steps preserves the trigger captured when
  the tour opened. Intermediate overlay ownership changes never restore focus; a genuine end returns
  to that original trigger when it is still connected.
- Each step transition mounts a genuinely new popover node keyed on occurrence index plus
  `step.stepId`, so repeated business ids cannot collapse distinct occurrences. Every step-related
  event exposes the occurrence index, which is the authoritative collection identity; focus
  reliably re-enters the panel — don't cache a reference to `[part="popover"]` across steps.
- No `Home`/`End` shortcut and no click-to-jump progress dots (unlike `lr-stepper`): later steps may
  depend on an earlier step's side effect having run. `goToStep()` is available for a caller that
  knows better. ArrowRight/ArrowLeft do move between steps (swapped under RTL), except while focus
  is in an `input`/`textarea`/`contenteditable` inside slotted content.
- A direct `HTMLElement` target must be connected at activation and is treated as missing after a
  remount; prefer a selector string or resolver function for targets that can be replaced between
  activations.
- The active step's target is `scrollIntoView({ block: 'center' })`'d on activation, smoothly unless
  `prefers-reduced-motion: reduce`.
- Changing `placement`, `distance`, or tour-level `spotlightPadding` while open repositions/repaints
  the current step live without scrolling again or emitting a duplicate `lr-tour-target-missing`.

**Pointer-state tokens:** `--lr-tour-button-hover-bg` (default `var(--lr-color-brand-quiet)`) and `--lr-tour-button-active-bg` for previous and skip; `--lr-tour-next-button-hover-bg` and `--lr-tour-next-button-active-bg` for next/finish. The previous/skip press defaults to its hover fill mixed by the press step. The next/finish press defaults to `--lr-tour-next-button-hover-bg` mixed by the press step, or to the brand fill mixed by the press step while that hover token is unset.

## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-utility-diff-view-diff-line-diff-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui`.
  `computeLineDiff(oldLines: string[], newLines: string[]): LyraDiffOp[]`
  Import: `@aceshooting/lyra-ui`.
  `LyraDiffOp {
    type: 'equal' | 'add' | 'remove';
    text: string;
  }`

- **`components-utility-export-button-csv-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/utility/export-button/csv.js`.
  `buildCsv(rows: readonly Readonly<Record<string, unknown>>[], columns: readonly LyraCsvColumn[], options?: LyraBuildCsvOptions): string`
  Import: `@aceshooting/lyra-ui/components/utility/export-button/csv.js`.
  `downloadBlob(content: string | ArrayBuffer, filename: string, mime: string, ownerDocument?: Document): void`
  Import: `@aceshooting/lyra-ui/components/utility/export-button/csv.js`.
  `escapeCsvField(value: unknown): string`
  Import: `@aceshooting/lyra-ui/components/utility/export-button/csv.js`.
  `LyraBuildCsvOptions {
    readonly bom?: boolean;
    readonly delimiter?: string;
    readonly decimal?: LyraCsvDecimal;
    readonly lineEnding?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/export-button/csv.js`.
  `LyraCsvColumn {
    readonly key: string;
    readonly label: string;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/export-button/csv.js`.
  `LyraCsvDecimal = '.' | ','` — the decimal mark for finite numbers passed to `buildCsv()`.

- **`components-utility-export-button-export-button-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/utility/export-button/export-button.class.js`.
  `LyraExportDecimal = '.' | ',' | 'auto'` — the built-in CSV download's decimal mark.
  `'auto'` uses the effective locale.
  Import: `@aceshooting/lyra-ui/components/utility/export-button/export-button.class.js`.
  `LyraExportFormatDescriptor {
    readonly formatId: string;
    readonly label: string;
    readonly description?: string;
    readonly extension?: string;
  }`

- **`components-utility-icon-icon-library-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library.js`.
  `getIconLibrary(name: string): LyraIconLibrary | undefined`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library.js`.
  `LyraIconLibrary extends LyraIconLibraryOptions {
    readonly name: string;
    // Inherited from LyraIconLibraryOptions.
    resolver: LyraIconLibraryResolver;
    mutator?: LyraIconLibraryMutator;
    spriteSheet?: boolean;
    inlineSvg?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library.js`.
  `LyraIconLibraryOptions {
    resolver: LyraIconLibraryResolver;
    mutator?: LyraIconLibraryMutator;
    spriteSheet?: boolean;
    inlineSvg?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library.js`.
  `registerIconLibrary(name: string, options: LyraIconLibraryOptions): void`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library.js`.
  `unregisterIconLibrary(name: string): void`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library.js`.
  `getDefaultIconFamily(): string`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library.js`.
  `getDefaultIconVariant(): string`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library.js`.
  `setDefaultIconFamily(family: string, variant?: string): void`

- **`components-utility-icon-icon-library-bootstrap-contracts`** — The opt-in Bootstrap Icons preset.
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-bootstrap.js`.
  `LyraBootstrapIconLibraryOptions {
    name?: string;
    basePath?: string;
    version?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-bootstrap.js`.
  `registerBootstrapIconLibrary(options?: LyraBootstrapIconLibraryOptions): () => void`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-bootstrap.js`.
  `createBootstrapIconResolver(options?: LyraBootstrapIconLibraryOptions): LyraIconLibraryResolver`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-bootstrap.js`.
  `bootstrapIconMutator(svg: SVGElement): void`

- **`components-utility-icon-icon-library-font-awesome-contracts`** — The opt-in Font Awesome preset.
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-font-awesome.js`.
  `LyraFontAwesomeIconLibraryOptions {
    name?: string;
    kitCode?: string;
    basePath?: string;
    version?: string;
    defaultFamily?: LyraFontAwesomeFamily;
    defaultVariant?: LyraFontAwesomeVariant;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-font-awesome.js`.
  `registerFontAwesomeIconLibrary(options?: LyraFontAwesomeIconLibraryOptions): () => void`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-font-awesome.js`.
  `createFontAwesomeIconResolver(options?: LyraFontAwesomeIconLibraryOptions): LyraIconLibraryResolver`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-font-awesome.js`.
  `fontAwesomeIconFolder(family: string, variant?: string): string`
  Import: `@aceshooting/lyra-ui/components/utility/icon/icon-library-font-awesome.js`.
  `fontAwesomeIconMutator(svg: SVGElement): void`

- **`components-utility-known-date-known-date-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/utility/known-date/known-date.class.js`.
  `LyraKnownDateEventDetail {
    value: string;
    day: string;
    month: string;
    year: string;
    field: LyraKnownDateField;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/known-date/known-date.class.js`.
  `LyraKnownDateParts {
    day: string;
    month: string;
    year: string;
  }`

- **`components-utility-mention-popover-mention-popover-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/utility/mention-popover/mention-popover.class.js`.
  `LyraMentionFocusOptions {
    readonly ownsFocus?: () => boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/mention-popover/mention-popover.class.js`.
  `LyraMentionItem {
    readonly suggestionId: string;
    readonly label: string;
    readonly description?: string;
    readonly icon?: string;
    readonly disabled?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/mention-popover/mention-popover.class.js`.
  `LyraMentionSelectDetail {
    readonly suggestionId: string;
    readonly index: number;
    readonly label: string;
  }`

- **`components-utility-tour-tour-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/utility/tour/tour.class.js`.
  `LyraTourStep {
    readonly stepId: string;
    readonly target: LyraTourTarget;
    readonly heading: string;
    readonly content?: string;
    readonly placement?: Placement;
    readonly spotlightPadding?: number;
    readonly interactiveTarget?: boolean;
    readonly hidePrevious?: boolean;
  }`

- **`internal-clipboard-contracts`** — Shared utility contracts.
  Import: `@aceshooting/lyra-ui/components/utility/copy-button/copy-button.class.js`.
  `LyraClipboardWriteFailure {
    readonly ok: false;
    readonly text: string;
    readonly reason: LyraCopyErrorReason;
    readonly error: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/utility/copy-button/copy-button.class.js`.
  `LyraClipboardWriteSuccess {
    readonly ok: true;
    readonly text: string;
  }`

`lr-known-date` also emits typed `lr-input` and `lr-change` after its corresponding native events.
Both use the existing `LyraKnownDateEventDetail`, including `value`; native InputEvent metadata and
legacy native-event detail remain available for compatibility.

## `lr-style-panel`

Ready-made appearance controls bound to the document style runtime (`setLyraStyle()` /
`getLyraStyle()` from `@aceshooting/lyra-ui/theme.js`), so an application does not hand-build the
same settings panel. It composes `lr-segmented` (colour mode with sun/moon/monitor glyphs, surface,
density), `lr-select` (look), `lr-slider` (glass opacity), `lr-swatch-picker` in `gemstone` mode
(accent) and an `lr-button` reset, all with localized labels. Experimental.

The `layout` property accepts `LyraStylePanelLayout = 'panel' | 'launcher'`.
Set `layout="launcher"` for a topbar with separate controls in this order: language, mode, accent and design.
The mode button switches directly to the opposite resolved light or dark mode; while `mode` is
`unset` it follows live operating-system scheme changes. The design dialog
holds every other axis plus the reset button, and includes the full mode selector when `axes`
includes `mode`, so System remains available. When `accent` and `mode` are the only axes, as in
`axes="accent mode"`, the launcher renders just the mode button and the accent popover, with no
design dialog and no reset. The accent and design dialogs open in the top layer. The accent popover
fits every gemstone on one row within the available space; `--lr-style-panel-accent-max-inline-size`
caps it. The language picker
offers registered locales and applies the selection through `setLyraLocale()`; the panel then emits
`lr-locale-change` so the application can set the document `lang` and `dir`. Import the optional flag resolver to display national
flag artwork (`@aceshooting/lyra-ui/components/media/flag/flag-peer.js`). Supply a control in
`slot="language"` to keep its locale list, loading callback, change listeners and persistence.
For example, `<lr-locale-picker slot="language"></lr-locale-picker>` accepts the same properties
and emits the same events as a standalone picker; the panel emits no `lr-locale-change` for it. Set `without-language` to omit the slot and
fallback picker. On older versions, `<span slot="language"></span>` hides the fallback.
Place application controls inside the same wrapping group with `slot="end"`, for example
`<lr-button slot="end">Account</lr-button>`. They inherit the launchers’ `--lr-icon-button-size-scope`.
Place application actions for the design dialog, such as preset export and import or a reset for an
application's own setting, in `slot="design-actions"`, for example
`<lr-button slot="design-actions">Export</lr-button>`. They render in a wrapping row at the end of the
dialog, after the reset button; the row is hidden while the slot is empty. The design dialog builds
its axis controls when it first opens and keeps them afterwards, so a launcher that is never opened
renders only its buttons; open it before reading those controls from script.
The default
`layout="panel"` displays the appearance controls inline.

Each control writes its own axis through `setLyraStyle()`, which persists and applies it like any
other caller. Look, surface, density and named-accent choices go through `selectLyraLook()` and
`selectLyraStyle()` instead, so a page whose theme bootstrap loads optional stylesheets on demand
(`optionalSheets`) fetches `surfaces/glass.css`, `density.css` or `accents.css` before the choice
applies. A failed load keeps the previous choice, returns the control to it and emits `lr-style-error`
(`detail: { axis, value, error }`, `axis` one of `look`, `surface`, `density`, `accent`) instead of `lr-change`;
`panel.retry(axis?)` tries the failed picks again (a pick that now loads is applied and reported through
`lr-change`). The panel renders no error text of its own, so the host shows its own message and a Retry control.
A failed pick is forgotten, so `retry()` no longer replays it, when the user picks that axis again,
including re-picking the current choice with a click, Enter or Space (focus alone does not count), on a
reset, and on `panel.discardFailed(axis?)`. Each time the panel emits `lr-style-error-clear`
(`detail: { axes }`), so the host removes its message and Retry control for those axes, for example
`panel.addEventListener('lr-style-error-clear', (e) => e.detail.axes.forEach(hideRetry))`.
Re-picking the current choice emits it even when the panel remembers no failure for that axis, so a
host that applies styles itself (a preset import, say) and keeps its own retry drops that retry too.
`panel.focus()` focuses the first enabled control, waiting for the first render when needed, so
`<lr-style-panel autofocus>` in a keyboard-opened `lr-popover` takes focus. When
several picks overlap, the newest one wins. The reset button goes through `selectLyraStyleDefaults()`
the same way, so profile defaults that need a sheet load it first, and a failed load leaves the
displayed axes as they were. The panel re-reads the style on every window `lr-style-change`, so another panel, an
application call or an operating-system mode flip updates it too. The glass opacity slider runs
from 0 to 1 in steps of 0.01, the same scale as `surfaceOpacity`, and shows the value as a
percentage; it is disabled while the surface is `solid`. The reset button calls `resetLyraStyle()` with only the fields
of the axes the panel shows (both accent controls reset `accent` and `accentBackground`). A custom accent colour that is
not a named gemstone leaves no swatch selected; a `mode` of `unset` leaves no mode segment selected.

Opt in to `contrast`, `motion`, `shape`, `elevation`, `typography`, `chart-palette`, and
`custom-accent` through `axes`. Contrast and motion follow the system until explicitly selected.
Shape and elevation can follow the look. Automatic typography follows the document language.
The chart palette control includes a preview of the current categorical palette. The custom accent
control edits the same accent as the gemstone picker and offers a no-accent action. Its color
picker registers on the first client render that uses it. Import the color-picker registration
before rendering the panel on the server when that axis is present.

**Properties:**

- `axes: string = 'mode look surface surface-opacity density accent'` — space-separated controls
  to render, in order (`LyraStylePanelAxis` names one). Unknown tokens and duplicates are dropped; a
  list with none renders the same six default controls.
- `looks: readonly LyraLookEntry[] = LYRA_LOOKS` (property only) — the looks the look control
  offers. Built-in entries show their localized name through `labelKey`; an application entry
  without `labelKey` shows its `name`. A non-array value falls back to `LYRA_LOOKS`.
- `label?: string` — accessible name of the `role="group"` container; omitted, the localized
  "Appearance" (`stylePanelLabel`). An empty string is kept. A non-blank host `aria-label` takes
  precedence over it.
- `withoutReset: boolean = false` (attribute `without-reset`, reflected) — hides the reset button.
- `withoutLanguage: boolean = false` (attribute `without-language`, reflected) — omits the language control in launcher layout.
- `layout: LyraStylePanelLayout = 'panel'` (reflected) — `launcher` groups the controls in a
  compact topbar with accent, mode, design and language launchers (see above).
- `disabled: boolean = false` (reflected) — disables every control.

**Events:** `lr-change` (`detail: LyraStyleChangeDetail`, `{ style, changed }`) — the user changed the
style through this panel; the same detail as the window `lr-style-change` the change caused. A write
that changes nothing emits nothing. The child controls' own `lr-change`, `lr-input`, request and
popup events stay inside the panel. `lr-locale-change` (`detail: LyraLocaleChangeDetail`,
`{ value, previousValue, direction }`) — the user picked a language in the built-in launcher picker,
which already applied it through `setLyraLocale()`; set `document.documentElement.lang` and `dir`
from it. A control in `slot="language"` keeps its own events instead. `lr-style-error` (`detail:
LyraStylePanelErrorDetail`, `LyraStylePanelErrorDetail { readonly axis: LyraStylePanelFailureAxis; readonly value: string; readonly error: unknown }`, non-cancelable) — an optional look, surface, density or accent stylesheet
the user picked failed to load, so the control returned to the previous choice; `value` is the
picked value (empty for a reset). Call `retry()` to try the failed picks again.
`lr-style-error-clear` (`detail:
LyraStylePanelErrorClearDetail`, `LyraStylePanelErrorClearDetail { readonly axes: readonly LyraStylePanelFailureAxis[] }`, non-cancelable) — the panel forgot the failed picks of `axes`: a newer
pick on that axis started, a reset ran, or `discardFailed()` was called (each only for failures the
panel remembers), or the user re-picked its current choice, which always emits it so a host drops its
own retry for those axes. A re-picked current choice writes nothing, so no `lr-change` accompanies it.

**Methods:** `focus(options?)` focuses the first enabled control. `retry(axis?:
LyraStylePanelFailureAxis)` tries the failed picks again. `discardFailed(axis?:
LyraStylePanelFailureAxis)` forgets the failed picks (all, or one axis) without changing the style
and emits `lr-style-error-clear` for the axes it forgot; with none remembered it does nothing.

**Slots:** `language` replaces the default locale picker in launcher layout. `end` places application controls after the built-in launchers. `design-actions` places application actions at the end of the launcher's design dialog and is absent when the launcher has no design dialog. All three become inert when the panel is disabled and are absent in panel layout. Slotted controls retain their own event targets and labels.

**CSS parts:** `base` (the `role="group"` container), `mode`, `look`, `surface`, `surface-opacity`,
`density` (the child controls themselves), `accent` (the accent row), `accent-label`,
`accent-picker`, `reset`. Opt-in controls expose `contrast`, `motion`, `shape`, `elevation`,
`typography`, `chart-palette`, `chart-palette-preview`, `custom-accent`, and `clear-accent`.

**CSS custom properties:** `--lr-style-panel-gap` (default `var(--lr-space-m)`) — space between the
controls. `--lr-style-panel-columns` (default `1`) — the most columns the default `layout="panel"`
and the design dialog of `layout="launcher"` lay their controls out in; the accent row, the reset
button and the design actions span every column. Unset, both keep a single column. `--lr-style-panel-column-min-inline-size` (default `var(--lr-size-12rem)`) —
the narrowest a column may get: as the panel's own width shrinks it drops columns, down to one, so
`--lr-style-panel-columns: 2` gives two columns in a wide panel and one in a narrow one with no
container query of your own, for example
`lr-style-panel { --lr-style-panel-columns: 2; --lr-style-panel-column-min-inline-size: 14rem; }`.
In `layout="launcher"` the design dialog is capped at `--lr-style-panel-dialog-max-inline-size`
(default `var(--lr-size-20rem)`; an explicit `--lr-overlay-max-inline-size` on the launcher still
takes precedence), which is narrower than two default columns, so raise it with the column count, for example
`lr-style-panel { --lr-style-panel-columns: 2; --lr-style-panel-dialog-max-inline-size: 30rem; }`;
the available space still caps the dialog on narrow screens and it drops columns to fit.
`--lr-style-panel-accent-max-inline-size` (default `100vi`) — maximum inline size of the
launcher's accent popover. The accent caption reads `--lr-form-control-label-font-size`, `-font-weight` and `-color`
like the other captions. In `layout="launcher"` the accent, light/dark and design dialog buttons are `lr-icon-button`s: the
`--lr-icon-button-*` colour, border and radius tokens set on the host reach them, an inherited `--lr-icon-size` sizes
their built-in glyphs, which need no `lr-icon` registration (default `1em`), and their minimum size follows `--lr-icon-button-size-scope`, which the launcher
group sets to the touch-target minimum.

**Localization:** `stylePanelLabel`, `stylePanelMode`, `stylePanelModeLight`, `stylePanelModeDark`,
`stylePanelModeSystem`, `stylePanelLook`, `stylePanelSurface`, `stylePanelSurfaceSolid`,
`stylePanelSurfaceGlass`, `stylePanelSurfaceOpacity`, `stylePanelDensity`,
`stylePanelDensityCompact`, `stylePanelDensityComfortable`, `stylePanelDensityTouch`,
`stylePanelAccent`, `styleSelectedAccent` (the launcher's accent button name, `{name}` the selected
gemstone), `stylePanelReset`, the gemstone names `styleAccentEmerald` … `styleAccentHematite`
and the look names `styleLookShadcn` … `styleLookHighContrast`. The opt-in controls use
`stylePanelContrast`, `stylePanelContrastMore`, `stylePanelMotion`, `stylePanelMotionReduce`, `stylePanelShape`,
`stylePanelShapeRounded`, `stylePanelShapeSquare`, `stylePanelElevation`,
`stylePanelElevationFlat`, `stylePanelElevationRaised`, `stylePanelElevationTonal`,
`stylePanelTypography`, `stylePanelChartPalette`, `stylePanelCustomAccent`,
`stylePanelNoAccent`, `stylePanelAutomatic`, and `stylePanelLookDefault`. The typography
control names language and script presets using `Intl.DisplayNames` in the panel locale.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-style-panel.js';
</script>

<lr-style-panel></lr-style-panel>
<lr-style-panel axes="mode accent" without-reset></lr-style-panel>
<lr-style-panel axes="contrast motion shape elevation typography chart-palette custom-accent"></lr-style-panel>
```

## `lr-counter`

Countdown or count-up clock. Counts down to `date` (or for `duration` ms from connect) and up from
`date` with `direction="up"`, ticking through years, months, days, hours, minutes and seconds. Years
and months follow the local calendar; days and smaller are exact elapsed time. Unit labels and the
spoken phrase come from `Intl.NumberFormat` units in the effective locale, so the element has no
library strings to translate. While running, the counter updates at the next displayed-unit boundary.

**Properties:**

- `date?: Date | string | number` — use ISO 8601 strings; a number is epoch ms. Invalid (including any other type, or a date or `duration` beyond the `Date` range) shows zeros
- `duration?: number` — ms to count down from once connected; changing it restarts. Ignored when `date` is set or `direction="up"`
- `direction: 'down' | 'up' = 'down'` (reflected)
- `label: string = ''` — accessible name of the timer
- `largestUnit` / `smallestUnit: 'years' | 'months' | 'days' | 'hours' | 'minutes' | 'seconds' = 'days' | 'seconds'` (`largest-unit`, `smallest-unit`); larger time rolls into the largest unit, smaller is dropped; an invalid or inverted pair falls back to days through seconds
- `format: 'long' | 'short' | 'narrow' = 'long'` — label style
- `withoutLabels: boolean = false` (`without-labels`, reflected) — clock style: hides labels, keeps every unit and stays left to right under `dir="rtl"`
- `delimiter: string = ''` — text between units, e.g. `:`
- `paused: boolean = false` (reflected) — clearing it continues from the time shown
- `valueFormatter?: (value: number, unit) => string` — property only; the spoken phrase keeps the raw value

**Slots:** `years`, `months`, `days`, `hours`, `minutes`, `seconds` — replace one unit's label;
`finished` — shown instead of the units when a countdown is at zero (including a date already past);
a forwarded `<slot slot="finished">` counts only for the content assigned to it, never its fallback.

**CSS parts:** `base`, `unit`, `value`, `label`, `delimiter`, `finished`.
**CSS custom property:** `--lr-counter-gap` (default `0.5em`). **CSS state:** `:state(finished)`.

**Events:** `lr-finish` (`null` detail) — a running countdown reached zero; fires once and not for a
date that was already past when the counter started.

**Accessibility:** the base part is a `role="timer"` named by a host `aria-label`, else by a
non-blank `label`, with the current time as
visually hidden text and the visual units `aria-hidden`. `role="timer"` is not live, so nothing is
announced each second. The timer stops on disconnect and resumes on reconnect; it renders zeros during
SSR and on the hydrating first render, and starts on the client. Units wrap onto further lines when
the counter's allocation is too narrow for them.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-counter.js';
</script>

<lr-counter label="Sale ends" date="2031-01-01T00:00:00Z"></lr-counter>
<lr-counter label="Doors open" date="2031-01-01T00:00:00Z" without-labels delimiter=":"></lr-counter>
<lr-counter label="Launch" duration="60000"><strong slot="finished">We are live</strong></lr-counter>
```

## `lr-number-ticker`

Counts to `value` when at least half of it scrolls into view. It starts immediately with `eager`
or when `IntersectionObserver` is unavailable. Each frame uses `Intl.NumberFormat` in the
effective locale. The ticker renders `startValue` before the count and during SSR.

**Properties:**

- `value: number = 0`; `startValue: number = 0` (`start-value`) — first run and `restart()` begin here
- `duration: number = 2000` ms (`0` skips the animation); `delay: number = 0` ms (first run and after `restart()`);
  `easing: string = 'cubic-bezier(0.16, 1, 0.3, 1)'` — any CSS easing, an invalid one falls back to the default
- `eager: boolean = false`
- `type: 'decimal' | 'currency' | 'percent' = 'decimal'`; `currency: string = 'USD'`;
  `currencyDisplay: 'symbol' | 'narrowSymbol' | 'code' | 'name' = 'symbol'` (`currency-display`)
- `withoutGrouping: boolean = false` (`without-grouping`)
- `minimumIntegerDigits`, `minimumFractionDigits`, `maximumFractionDigits`, `minimumSignificantDigits`,
  `maximumSignificantDigits` (kebab-case attributes) — unset by default and clamped to Intl ranges;
  one fraction option alone applies to both bounds; plain decimals keep a steady number of places
- `valueFormatter?: (value: number) => string` — property only; replaces Intl formatting

**Methods:** `restart()` — count again from `startValue`.
**Events:** `lr-finish` (`null` detail) — the ticker settled, including the instant paths. A count
settles early: on the first frame whose formatted text equals the formatted final value it shows
that value, leaves `:state(counting)` and emits `lr-finish`, rather than repainting the same text until
`duration` ends (with the default ease-out curve that is when the number visibly stops; an
overshooting easing settles the first time its text reaches the final value). A `value` change,
mid-count or later, counts on from the number shown; reduced motion turning on mid-count settles at
once.
**CSS parts:** `base`, `value`. **CSS state:** `:state(counting)`.

**Accessibility and motion:** the counting text is `aria-hidden` and the final value is visually
hidden text from the first paint; once settled the number renders once. A `value` change after the
first count is announced politely through the shared light-DOM live region. Under
`prefers-reduced-motion: reduce` (or `data-lr-motion="reduce"`) or `duration="0"` it jumps to the final
value and still emits `lr-finish`.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-number-ticker.js';
</script>

<lr-number-ticker value="12840"></lr-number-ticker>
<lr-number-ticker type="currency" currency="EUR" value="98765.43" eager></lr-number-ticker>
```

## `lr-transfer-manager`

An accessible queue for transfers such as photo exports, archive downloads, and file uploads.
Keep the transport in your application and assign a new `.transfers` array whenever progress or
status changes. The disclosure keeps the transfer count and overall progress visible when the list
is collapsed.

**Properties:**

- `transfers: readonly LyraTransfer[] = []` (property only) — ordered transfer records. Each has
  a stable unique string `id`, a display `name`, `status`, `bytesDone`, and optional `bytesTotal`
  and plain-text `detail`.
  `LyraTransferStatus` is `'queued' | 'active' | 'paused' | 'done' | 'error' | 'cancelled'`.
- `placement: LyraTransferPlacement = 'header'` (reflected) — `'header'` places the component
  in normal layout, for example inside an application header. `'floating'` displays it as a
  fixed panel at the logical bottom-end of the viewport. A removed or unrecognized attribute
  reads as `'header'`.
- `collapsed: boolean = false` (reflected) — hides the queue and bulk actions. The named
  disclosure toggles this property and shows the queue count and the overall percentage when every byte total is known
  and at least one transfer is not failed or cancelled.

Give each transfer its real byte total when known. An unknown total shows indeterminate progress
and no estimated completion time. Active transfers calculate a smoothed rate and remaining time
from consecutive active progress snapshots. Keep the same ID across those updates. Frequent byte
updates stay visible without repeatedly interrupting the screen reader. Overall progress sums the
bytes across the queue, and the overall rate sums the active transfer rates. An unknown total in
the queue makes the overall progress indeterminate. The expanded list starts with 100 rows and
Show more reveals the next batch and moves keyboard focus into the revealed rows when the button
itself disappears. The summary and bulk actions include the whole queue, up to the first 10,000 transfers. Throughput and remaining
time expire after ten seconds without a new snapshot, so a stalled connection reads as unknown
rather than as its last speed; while transfers are active, assign a fresh snapshot (even with
unchanged counters) at least that often.

The region is named by the localized `transferManagerLabel` ("Transfers"); a non-blank host
`aria-label` takes precedence. A transfer entering `done` is announced politely and one entering
`error` assertively through the shared light-DOM announcer, including a transfer that first
appears already finished; the initial snapshot and counter updates are not announced.

**Types:**

- `LyraTransfer { readonly id: string; readonly name: string; readonly status: LyraTransferStatus;
  readonly bytesDone: number; readonly bytesTotal?: number; readonly detail?: string }`
- `LyraTransferActionDetail { readonly ids: readonly string[] }`
- `LyraTransferAction = 'pause' | 'resume' | 'cancel' | 'retry'`
- `LyraTransferPlacement = 'header' | 'floating'`

**Events:** `lr-transfer-pause`, `lr-transfer-resume`, `lr-transfer-cancel`,
`lr-transfer-retry`, and `lr-transfer-clear` bubble and cross shadow boundaries. Each carries
`LyraTransferActionDetail = { ids: readonly string[] }`. A row action sends one ID. A bulk action
sends eligible IDs in the supplied order. Pause applies to queued and active transfers, resume to
paused transfers, cancel to queued, active and paused transfers, and retry to failed and cancelled
transfers. The bulk Clear finished action appears when there are completed, failed, or cancelled
transfers and requests removing their IDs from the queue. Handle the request and publish the next
snapshot back to the component. A paused job may still be waiting for its first worker. On resume,
return it to `queued` until a worker starts it. A worker resuming an existing stream can report
`active` immediately. Keep the completed byte count on resume and reset it when retrying from scratch.

**CSS parts:** `base`, `header`, `disclosure`, `summary`, `overall-progress`, `panel`,
`bulk-actions`, `list`, `item`, `name`, `status`, `detail`, `metrics`, `bytes`, `rate`, `eta`,
`progress`, `item-actions`, `action`, and `empty`.

```html
<header>
  <lr-transfer-manager id="downloads"></lr-transfer-manager>
</header>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-transfer-manager.js';

  const manager = document.querySelector('#downloads');
  const controller = new EventTarget();
  const statusByAction = {
    'lr-transfer-pause': 'paused',
    'lr-transfer-resume': 'queued',
    'lr-transfer-cancel': 'cancelled',
    'lr-transfer-retry': 'queued',
  };
  manager.transfers = [
    { id: 'archive', name: 'Travel photos.zip', status: 'active', bytesDone: 12_000_000, bytesTotal: 48_000_000 },
    { id: 'cover', name: 'Cover photo.jpg', status: 'queued', bytesDone: 0 },
  ];
  for (const [action, status] of Object.entries(statusByAction)) {
    manager.addEventListener(action, ({ detail }) => {
      const ids = new Set(detail.ids);
      manager.transfers = manager.transfers.map(transfer => ids.has(transfer.id)
        ? { ...transfer, status, bytesDone: action === 'lr-transfer-retry' ? 0 : transfer.bytesDone }
        : transfer);
    });
  }
  manager.addEventListener('lr-transfer-clear', ({ detail }) => {
    const ids = new Set(detail.ids);
    manager.transfers = manager.transfers.filter(transfer => !ids.has(transfer.id));
  });
  controller.addEventListener('progress', ({ detail }) => {
    manager.transfers = manager.transfers.map(transfer => transfer.id === detail.id && ['queued', 'active'].includes(transfer.status)
      ? { ...transfer, status: 'active', bytesDone: detail.bytesDone, bytesTotal: detail.bytesTotal }
      : transfer);
  });
  // In an application, call the transport for each action and use its progress events.
  controller.dispatchEvent(new CustomEvent('progress', {
    detail: { id: 'archive', bytesDone: 16_000_000, bytesTotal: 48_000_000 },
  }));
</script>
```

Set `placement="floating" collapsed` on the same component for a compact floating queue.

## `lr-element-picker`

Experimental. Lets a user pick an element on the page, the way browser developer tools do: while
`active`, an outline and a label tooltip follow the deepest element under the pointer, found through
open shadow roots and slots. A click or tap picks it; Escape cancels. Use it for "report this
element" feedback, visual editors, guided-tour authoring and annotation tools.
Near a viewport inline edge, the tooltip aligns with the opposite side of the outlined target
to stay readable in both writing directions.

**Properties:**

- `active: boolean = false` (reflected) — picking is in progress. Picking and cancelling set it back
  to `false`; setting it from script dispatches nothing.
- `exclude: string = ''` — a selector list. Matching elements, with everything in their composed
  subtrees (light DOM, shadow roots, slotted content), are ignored by hit testing and keyboard
  navigation. The picker's own outline and tooltip are always excluded. An invalid selector excludes
  nothing.
- `highlightedElement: Element | null` (read-only) — the element currently highlighted.

**Interaction:** pointer presses during picking are swallowed, so the page's click, focus and text
selection handlers do not run. Touch works through pointer events; a press the browser cancels
(`pointercancel`, for example when a touch becomes a scroll) picks nothing and clears the highlight.
With an element highlighted, ArrowUp moves to its parent, ArrowDown to its first child and
ArrowLeft/ArrowRight to the previous/next sibling, all in the composed tree, skipping boxless and
excluded elements; ArrowLeft and ArrowRight swap under RTL. Without a highlight, the first arrow key
highlights the focused element. Enter picks. Escape cancels through the shared overlay stack, so a
picker started above an open dialog closes before the dialog does. Activation, keyboard moves,
picking and cancelling are announced politely through the document's shared live region
(`elementPickerActive`, `elementPickerPicked`, `elementPickerCancelled`).

**Label:** the element's tag, then its accessible name or rendered text (read through slots and open
shadow roots) in quotes, cut to 40 characters: `button "Save draft"`. A form control, editable
content, or anything rendered inside a form-associated custom element is described by its labelling
(`aria-label`, `aria-labelledby`, `<label>`, `title`) only, so values never appear in a label.

**Events:**

- `lr-element-hover` — the highlighted element changed. `detail` is
  `LyraElementPickDetail { readonly element: Element; readonly rect: DOMRectReadOnly; readonly label: string }`.
- `lr-element-pick` — an element was picked with a click, a tap or Enter; same detail. `active` is
  already `false`, so a listener may set it to `true` again to keep picking.
- `lr-element-pick-cancel` — picking was cancelled with Escape; `detail` is `null`.

**CSS parts:** `outline` — the box around the highlighted element; `tooltip` — the label beside it.
Neither receives pointer events. Both use fixed positioning in logical coordinates and are promoted
to the browser top layer where supported, so they draw above dialogs.

**CSS custom properties:** `--lr-element-picker-outline-color` (default: the brand colour) and
`--lr-element-picker-fill` (default: a 12% brand tint). Forced colors draw the outline in
`Highlight`; the outline stops animating under `prefers-reduced-motion: reduce`.

```html
<button id="report" type="button">Report an element</button>
<lr-element-picker exclude="#report"></lr-element-picker>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-element-picker.js';

  const picker = document.querySelector('lr-element-picker');
  document.querySelector('#report').addEventListener('click', () => { picker.active = true; });
  picker.addEventListener('lr-element-pick', (event) => {
    const { element, rect, label } = event.detail;
    console.log(label, rect.width, rect.height, element);
  });
</script>
```

### `deepElementFromPoint()` and `composedParentElement()`

The hit test behind the picker is public, from
`@aceshooting/lyra-ui/utilities/element-from-point.js`. `document.elementFromPoint()` stops at the
outermost shadow host; `deepElementFromPoint(x, y, options?)` walks each tree's stacked hit list
from the top down and enters every open shadow root, returning the element actually painted at
viewport point `(x, y)`: a component's internal part, or light-DOM content slotted into it. Closed
shadow roots report their host. It returns `null` outside the viewport or for non-finite coordinates.

- `deepElementFromPoint(x: number, y: number, options?: LyraDeepElementFromPointOptions): Element | null`
- `LyraDeepElementFromPointOptions { readonly exclude?: LyraDeepHitExclude | undefined; readonly root?: DocumentOrShadowRoot | undefined }`
  — `exclude` makes elements and their composed subtrees transparent, so whatever is painted below
  is reported (pass your overlays here); `root` starts inside one document or shadow root.
- `LyraDeepHitExclude = Iterable<Element | null | undefined> | ((element: Element) => boolean)`
- `composedParentElement(element: Element): Element | null` — one step up the composed tree: the
  assigned slot, else the parent element, else the shadow host; `null` above the document element.

```js
import { composedParentElement, deepElementFromPoint } from '@aceshooting/lyra-ui/utilities/element-from-point.js';

document.addEventListener('pointermove', (event) => {
  const hit = deepElementFromPoint(event.clientX, event.clientY, { exclude: [myOverlay] });
  const path = [];
  for (let node = hit; node; node = composedParentElement(node)) path.push(node.localName);
  myOverlay.textContent = path.join(' < ');
});
```
