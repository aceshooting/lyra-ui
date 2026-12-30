<!-- GENERATED from llms/agent-tools/lr-context-inspector.md -->

# `lr-context-inspector`

- **Import** `import '@aceshooting/lyra-ui/components/lr-context-inspector.js';` (stable alias, registers tag)
- **Class** `LyraContextInspector`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/context-inspector/context-inspector.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `4.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 17 parts, 0 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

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
finishes), `lr-copy-error` (`detail: { ok: false;
text: string; reason: string; error: unknown }`, the embedded clipboard write failed),
`lr-toolbar-actions-change` (no detail, surfaced unchanged when the embedded copy button's logical
toolbar action changes availability or backing trigger),
`lr-export-error` (`detail: { format: ExportFormat; error: unknown }`, the embedded export could not
complete), and the cancelable `lr-show` / `lr-hide` lifecycle events from the embedded export-format
menu. These composed child events surface unchanged; the inspector does not emit duplicate copies.

When the code of a part it uses cannot be loaded, the component shows and announces a notice
and retries on the next update.

**CSS parts:** `load-error` (notice when a dependency fails to load),
`base`, `toolbar`,
`segments`, `segment`, `segment-header`, `segment-label`, `segment-text`, `segment-tokens`,
`meter` (the embedded `lr-context-meter`), `citation`, `redaction` (one redaction placeholder
marker), `truncation-boundary`, `copy-button`, `export-button`, `empty`, `limit` (localized notice
shown when `segments` exceeds the 500-row render ceiling, or `segments` or `exportFormats` the collection input
limit; Copy and Export then hold only the retained segments).
