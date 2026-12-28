<!-- GENERATED from llms/utility/lr-export-button.md -->

# `lr-export-button`

- **Import** `import '@aceshooting/lyra-ui/components/lr-export-button.js';` (stable alias, registers tag)
- **Class** `LyraExportButton`, unregistered from `@aceshooting/lyra-ui/components/utility/export-button/export-button.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 6 parts, 25 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `trigger`: `--lr-export-button-radius`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-export-button`

The `exportFailed` message names a failed download in the live region. Theme a format option with
`--lr-export-button-menu-item-hover-bg`, `--lr-export-button-menu-item-hover-color`,
`--lr-export-button-menu-item-active-bg` and `--lr-export-button-menu-item-active-color`. The trigger and options use `--lr-transition-interactive`.

CSV/JSON download button with extensible event-driven formats — either single-format (click exports
immediately) or multi-format (click opens a small menu).

The format menu follows the [shared surface treatment](../shared/styles-and-tokens.md).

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
  JSON fall back to the union of the rows' own keys (`key`/`label` both set to the key name) — so an unconfigured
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
  first-wins before menu state, focus reconciliation, or export events. Holes in a sparse list do not
  count, and choices after the first 10,000 are left out. Custom format ids are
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
  with a download glyph or a supplied `icon` slot. Its name comes from `aria-labelledby`, `aria-label`, `label`,
  or the localized default
- `accessibleLabel: string | null = null` (attribute `aria-label`) — overrides the trigger's
  accessible name and feeds the localized format-menu name without changing the visible label.
  Presence is authoritative, so an explicit empty string is preserved; `null` restores naming from
  a nonempty visible label or the localized fallback. `aria-labelledby` on the element names the
  trigger from other elements of the page and wins over both. Include the visible label in either name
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
inside the listener still reaches it, and `getRows` is consulted at the same point. The menu closes after
the event in both cases, and focus returns to the trigger unless a listener moved it elsewhere. Removing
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
  It rebinds after document adoption; Escape or a chosen format returns focus to its own trigger,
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
  infinities are non-numeric values and are escaped as text. A `Date` is written as ISO 8601 text, an
  invalid one as an empty cell.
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
  and choosing a format also returns focus to the trigger unless a request listener moved it.
- the positioned menu is constrained to the inline/block space reported by the positioner, wraps
  long localized format labels/descriptions, scrolls when necessary, and disables its transition
  under reduced motion.

---
