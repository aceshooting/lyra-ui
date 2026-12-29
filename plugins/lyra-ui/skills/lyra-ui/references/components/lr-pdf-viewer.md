<!-- GENERATED from llms/viewers/lr-pdf-viewer.md -->

# `lr-pdf-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-pdf-viewer.js';` (stable alias, registers tag)
- **Class** `LyraPdfViewer`, unregistered from `@aceshooting/lyra-ui/components/viewers/pdf-viewer/pdf-viewer.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `pdfjs-dist` — see `llms/peers.md`
- **Themeable via** 43 parts, 13 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `text-span`: `--lr-pdf-viewer-text-selection-bg`; `toolbar`: `--lr-pdf-viewer-toolbar-bg`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-pdf-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

`data: Blob | ArrayBuffer | null = null` is a property-only source for a Blob, File, or
ArrayBuffer up to 25 MiB. A supplied value takes precedence over `src` and uses the same
validation and parsing as a URL source. Clear it with `null` to resume the current URL.
The viewer copies buffer bytes when the load starts after the reactive update. Pass a Blob
to capture the bytes before then. A replacement source supersedes the pending load.

Set `fit="width"` to scale the current PDF page to the scroll viewport, or `fit="page"` to fit both dimensions including page padding. Both track allocation changes within the supported zoom range and emit `lr-zoom-change` when the applied zoom changes. Manual zoom exits fit mode. The default `fit="none"` uses the numeric zoom. Set `toolbar="compact"` for one row of centered SVG icon buttons with localized accessible names. The default `toolbar="standard"` shows text buttons.

Reads a PDF from `src` or local `data` and renders its pages with the optional `pdfjs-dist` peer. Pages are virtualized through
`lr-virtual-list`, and PDF.js's selectable text layer is positioned over each rendered canvas.
The virtual list's raw `lr-visible-range-change` and `lr-virtual-scroll` events are internal and do
not escape the viewer; visible-range changes surface through the documented `lr-page-change` state.

Adopts `DocumentAnchorTarget`: `page`, `text-quote`, and `region` anchors resolve, and `highlights`
paint through one `<lr-highlight-layer>` per page, stacked between the canvas and the text layer
(canvas → highlights → text layer) so starting a text selection over a cited passage keeps working.
Pointer activation is hit-tested at the page-wrapper level (the text layer on top intercepts most
direct pointer events); keyboard activation reaches the highlight layer's own roving-tabindex rects
directly, since z-stacking doesn't affect tab order. Each page's highlight layer is named
`Page N highlights` (localized `pdfViewerPageHighlights`), so the per-page groups are distinguishable.
Page changes made by navigation (not scrolling) are announced through the shared polite sink as
`Page N of M`. A page render that fails with an `AbortError` while still current surfaces the
page error and `lr-render-error`; a thumbnail render cancelled by pdf.js resolves `false`. Residual: a click that _ends a text-selection
drag_ over a highlighted passage never activates it — the selection-in-progress check exists exactly
to tell that apart from a genuine activation click.

**Properties:** `src: string = ''`, `links: LyraViewerLinks = 'event'` (`'event'` renders
external HTTP(S) PDF Link annotations as interactive overlays that emit cancelable
`lr-link-activate` without navigating, `'off'` leaves links passive, and `'native'` opens uncanceled
links in a new tab with `noopener,noreferrer`), and `name: string = ''`. `page: number = 1` (reflected) is the one-based
current page and
`zoom: number = 1` (reflected) is clamped to `0.25`–`4`. `maxHeight: string = ''` (attribute `max-height`) is a
CSS length that, once set, overrides `--lr-pdf-viewer-height` — the block size of the virtualized
page list — declaratively, writing it inline on `[part="base"]`; invalid CSS `max-height` values,
declaration breaks, and `url()` are ignored. `fill: boolean = false` (reflected) fills a parent with
a definite block size, such as a dialog body or a sized flex column: the host takes
`block-size: 100%`, the toolbar keeps its row, and the page list takes the rest and becomes the
single scroller, replacing the fixed `--lr-pdf-viewer-height` / `max-height` size while set.
Against an auto-height parent `100%` resolves to `auto`, so give the parent a height.
`fit: LyraPdfViewerFit = 'none'` (reflected; `'none' | 'width' | 'page'`) and
`toolbar: LyraPdfViewerToolbar = 'standard'` (reflected; `'standard' | 'compact'`) are described
above. `workerSrc: string = ''` (attribute `worker-src`) is the
URL of the PDF.js web worker chunk — see **Configuring the PDF.js worker** below.
`cMapUrl: string = ''` (attribute `c-map-url`) and `standardFontDataUrl: string = ''` (attribute
`standard-font-data-url`) supply safe-origin URLs (validated via `safeFetchUrlFor`) for PDF.js
packed character maps (`cMapPacked: true`) and standard font data when rendering CJK or
non-embedded-font PDFs; unsafe or empty values are ignored.
`anchorKinds: readonly LyraAnchorKind[] = ['page',
'text-quote', 'region']` (this viewer's supported `LyraAnchor.kind` values for the shared
anchor-target contract). The other inherited anchor-target properties are `highlights:
LyraHighlight[] = []` (property only; reassign after mutation), `activeHighlightId: string | null =
null` (attribute `active-highlight-id`), and `anchor: LyraAnchor | string | null = null` (property
only). Page and page-addressed region anchors require an in-range integer page
and are rejected rather than clamped; region rectangles also require finite coordinates and
nonnegative dimensions. PDF region coordinates are percentages of the rendered page measured from
its physical top-left corner. `x` and `width` use the page width, while `y` and `height` use its
height. For example, `x: 25` starts one quarter of the way across the page from the left.

**Events:**

- `lr-link-activate` — cancelable, `detail: { href: string }` — an external HTTP(S) PDF Link
  annotation was activated while `links` is `'event'` or `'native'`. Cancel to veto opening in
  `'native'` mode.
- `lr-viewer-diagnostic` — `detail.diagnostic` reports `code: 'pdf-worker-unconfigured'`,
  `source: 'pdfjs-dist'`, `severity: 'error'`, and `fatal: true` when PDF.js reports a missing
  worker URL. The original error is available as `cause`.
- `lr-render-error` — `detail: { error }` — fetching, parsing, or rendering (page canvas or text
  layer) failed. Both synchronous and rejected text-layer failures are contained and reported
  without an unhandled promise rejection.
- `lr-load` — `detail: { pageCount }` — the document reached `ready`. `page` is reset to `1` first.
- `lr-page-change` — `detail: { page, pageCount }` — fired for scroll-driven page crossings as well
  as `page` assignments and `nextPage()`/`previousPage()`/`goToPage()`.
- `lr-zoom-change` — `detail: { zoom }` — fired for `zoom` assignments as well as
  `zoomIn()`/`zoomOut()`. Never fired for the initial `1`, only for a transition away from it.
  While the document is ready the applied percentage is also announced politely.
- `lr-search-change` — `detail: { query, matchCount, matchCountExact, activeIndex }` — from `search()`/`searchNext()`/
  `searchPrevious()`/`clearSearch()` and effective-locale re-evaluation. A `src` change invalidates document-relative matches and emits
  the canonical reset `{ query: '', matchCount: 0, matchCountExact: true, activeIndex: -1 }`.
- `lr-highlight-activate` — `detail: { highlightId }` — a painted highlight was clicked or activated via
  Enter/Space. On a pointer hit-test, the last entry of `highlights` covering the point wins.
- `lr-text-select` — `detail: { text, anchor, rects }` — a selection ended inside a page's text
  layer. `anchor` is the computed anchor (`null` when none resolves, including a selection that
  spans pages), carrying the resolved `page` when it is a `text-quote`.
- `lr-anchor-result` — `detail: { found }` — fired after an `anchor` assignment or a
  `scrollToAnchor()` call.
- `lr-page-viewer-state-change` — `detail.snapshot` is the same immutable atomic state exposed by
  `pageViewerSnapshot` (`identity`, `status`, `page`, `pageCount`). `identity` changes for every load,
  including same-count replacements.
- `lr-annotation-create-request` — cancelable request to add `detail.annotation`; `detail: { annotation,
  source, image? }`. See Annotations and AcroForm fields below.
- `lr-annotation-update-request` — cancelable request to replace `detail.previous` with `detail.annotation`.
- `lr-annotation-delete-request` — cancelable request to remove `detail.annotation`.
- `lr-annotation-change` — `detail: { annotations, action, annotation, source }` — a request was
  committed.
- `lr-annotation-activate` — `detail: { annotationId }` — an annotation was activated, or the active
  one cleared (`null`).
- `lr-form-field-input` — `detail: { name, value, values }` — a form field is being edited.
- `lr-form-field-change` — `detail: { name, value, values }` — a form field value was committed.

**`lr-page-change`/`lr-zoom-change` are state broadcasts, not user-intent signals.** This differs
deliberately from the same-named `<lr-pagination>` event and from `<lr-pan-zoom>`'s `lr-zoom-change`,
and the distinction is worth internalizing before wiring a handler. Pagination and pan-zoom are
*controlled*: pagination never mutates its own `page`, so its event is a request the host applies,
and pan-zoom's `zoom` is bound by a parent, so echoing a programmatic write back would feed a loop.
This viewer instead *owns* `page` and `zoom` — scrolling the page list changes `page` with no
consumer action at all — so there is no useful "the user did this" subset to isolate, and every
accepted transition is announced identically: scrolling, `nextPage()`/`previousPage()`/`goToPage()`,
`zoomIn()`/`zoomOut()`, anchor resolution, the reset to page 1 when a new `src` finishes loading,
and a plain `viewer.page = 3` / `viewer.zoom = 2` assignment. A handler that mirrors the event back
into the property it came from is therefore idempotent rather than looping, but it is also
redundant — read the property, or `pageViewerSnapshot`, instead.

A write that clamps or rounds back onto the value already in effect is not a transition and stays
silent: on a 3-page document already showing page 1, `viewer.page = -7` and `viewer.page = 1.4` both
settle on page 1 and emit nothing, and `viewer.zoom = 999` at 4× emits nothing.

For page-addressed integrations prefer the atomic `pageViewerSnapshot` /
`lr-page-viewer-state-change` channel over this pair: it carries page, count, load status and
document `identity` together, and a late subscriber can read the current value synchronously instead
of having missed the announcement. `<lr-page-rail>` binds that channel for any viewer exposing
`pageViewerSnapshot` — including this one — and falls back to `lr-load`/`lr-page-change` only for
older structural sources that do not.

**Methods:** `nextPage()`, `previousPage()`, `zoomIn()`, and `zoomOut()` update the corresponding
controlled state within its supported range. `getPageText(page)` resolves the raw reading-order text
of one page (per-page LRU-cached, 64 pages). It rejects without a loaded document, for an out-of-range
page and, with an `AbortError`, when another document replaces the one it reads.
Until a newly assigned `src` has loaded, the previous document answers none of `getPageText()`,
`goToPage()`, `getOutline()`, `renderPageThumbnail()`, `search()` or anchors: from the moment a
`src`/`data`/`workerSrc` is assigned (even in the same task), and also when it is assigned while
that work awaits, `getPageText()` rejects and the others resolve `[]`/`false`/`0` instead of answering for the retired document.
`pageViewerSnapshot` is a synchronously readable readonly lifecycle/page/count snapshot for page
rails and other late subscribers. `renderPageThumbnail(page, canvas, options?)` renders `page` into a caller-owned `canvas` at
`options.width` CSS px (default 96), devicePixelRatio-aware, resolving `false` when not ready or out
of range. `goToPage(page)` scrolls the virtualized list to `page`, resolving `true` once mounted (or
`false` for an out-of-range value, without changing `page`). `getOutline()` resolves the document's
table of contents as `PdfOutlineItem[]` (`{ title, page?, children? }`), `[]` when there is none or it
cannot be read;
peer output is capped at 10,000 unique items and 100 levels, with cycles ignored.
`search(query)` resolves the match count across all pages (empty/whitespace query behaves like
`clearSearch()`), accepting at most 4,096 query code units and scanning at most 1,000 pages,
1,000,000 corpus code units, and 4,000,000 search code units while retaining 10,000 matches;
`searchNext()` and `searchPrevious()` advance/step back through matches (wrapping,
resolving `false` when there are none); `clearSearch()` clears the query, matches, and painted marks.
A disconnected viewer answers these queries as one without a document.

**CSS parts:** `base` (the named region with explicit `aria-busy="true"|"false"`), `toolbar`,
`previous-button`, `next-button`, `zoom-out-button`,
`zoom-in-button` (the four toolbar controls, each with its own part name because a descendant
combinator after `::part()` never matches; all four controls are borderless buttons),
`page-indicator`, `zoom-indicator`, `limit` (localized notice shown while only the first highlights of
the mounted pages are drawn, or while annotations were left out), `pages`, `page`, `page-canvas`
(the canvas one page's content is painted onto), `text-layer`, `text-span` (one generated text run
inside a page's text layer — PDF.js creates these imperatively, and they carry the part so a rule can
reach them without a descendant combinator), `search-match` (a `<mark>` painted into a mounted page's
text layer around one search match), `search-match-active` (the currently active match, also carries
`search-match`), `page-error` (names the failed page with `pdfViewerPageFailed`, announced politely
once per page and document), `page-error-visible`, `spinner`, `error` (also the notice, above the content, that a
part of the viewer could not be loaded), and `anchor-live-region` (an
aria-hidden, non-live shadow mirror of the latest anchor-jump message; the spoken copy is appended
to the shared document-level polite sink only while the viewer and its composed ancestors are
exposed to the accessibility tree). The annotation and form parts are `annotation-toolbar`,
`annotation-tool`, `annotation-tool-pressed`, `comment-editor`, `annotation-error`,
`annotation-layer`, `annotation-highlight`, `annotation-ink`, `annotation-rect`, `annotation-note`,
`annotation-signature`, `annotation-active`, `annotation-targets`, `annotation`,
`annotation-surface`, `annotation-draft`, `annotation-marker`, `form-layer`, `form-field` (with
`form-field-text`, `form-field-checkbox`, `form-field-radio`, `form-field-choice` or
`form-field-signature`) and `form-limit`, plus `link-layer` and `pdf-link` for external PDF Link
annotations; see Annotations and AcroForm fields below. Search painting is best-effort: a page outside the virtualized
render window is skipped and repainted once its text layer mounts, and matches beyond the painting
limits stay unpainted (still reachable via `searchNext()`). A match across text-layer spans gets one
mark per span. While loading, `spinner` shows the shared visible loading treatment; later
loading and error transitions use the shared document-level polite and assertive sinks,
respectively, without adding live semantics inside the viewer shadow.

**Known capability boundaries** — deliberate, not defects, and stated here so they need not be
rediscovered: text search and `LyraAnchor` text-quote resolution match **exact** text only, after
whitespace and soft-hyphen normalization, with no fuzzy or approximate mode. Non-Latin
cMap-encoded fonts and non-embedded standard fonts require the consuming app to host and pass
`c-map-url` (`cMapUrl`, forwarded with `cMapPacked: true`) and `standard-font-data-url`
(`standardFontDataUrl`). A scanned or image-only PDF has no text layer at
all, so it has nothing to select, search or anchor into; it still renders and paginates normally.

`page`, `page-canvas`, `page-error`, `page-error-visible`, `text-layer`, `text-span`,
`search-match` and `search-match-active` are rendered inside the virtualizing `lr-virtual-list`'s own shadow root and forwarded out through
`exportparts`, so `lr-pdf-viewer::part(page)` (and each of the others) works from a consumer
stylesheet exactly like the parts in this viewer's own shadow root. The selection tint over a page's
text is styled on `text-span` rather than on `text-layer`, because a highlight pseudo-element is
matched against the element the selected text originates in:
`lr-pdf-viewer::part(text-span)::selection { background: … }`.

**Themeable custom properties:** `--lr-pdf-viewer-height` (default `var(--lr-size-24rem)`) — block
size of the virtualized page list (`[part="pages"]`); also settable via the `maxHeight` property,
which writes this token inline on `[part="base"]`; unlike the siblings' `max-height` it is a fixed
height, not a cap. `--lr-pdf-viewer-toolbar-bg` (default
`var(--lr-color-brand-quiet)`) — background of the `toolbar` part, independent of the shared
`--lr-color-brand-quiet` token. `--lr-pdf-viewer-toolbar-button-hover-bg`
(default `var(--lr-color-surface)`) — hover fill of the toolbar buttons; it defaults to the surface
fill rather than the toolbar's own `--lr-color-brand-quiet` tint precisely so the hover state is
visible against the toolbar behind it. `--lr-viewer-pager-button-hover-bg` overrides this fill
and the base for the pressed fill on previous and next. `--lr-pdf-viewer-text-selection-bg` (default
`var(--lr-color-brand-quiet)`) — background of a native text selection over a `text-span`,
independent of the shared `--lr-color-brand-quiet` token. `--lr-pdf-viewer-search-match-bg` (default
`color-mix(in srgb, var(--lr-color-warning) 30%, transparent)`) and `--lr-pdf-viewer-search-match-active-bg` (default
`color-mix(in srgb, var(--lr-color-warning) 45%, transparent)`) lie over the page text, so use translucent colors; they retint the painted `search-match`/`search-match-active` marks without
overriding the shared warning tokens directly. Everything else below the page list is retuned
through the exported parts above rather than through dedicated custom properties.

**Optional peer dependency:** install `pdfjs-dist` with `pnpm add pdfjs-dist`. The component registers
a lazy `application/pdf` renderer with `<lr-document-viewer>` so the PDF library is loaded only when
a PDF is opened. An absent `pdfjs-dist` fails closed and renders
`[part="error"]` with the localized `pdfViewerMissingLibrary` message — there is no partial PDF
rendering without it.

Importing `components/lr-pdf-viewer.js` (this component's own registration entry) loads `<lr-pdf-viewer>`'s class
module immediately, before any PDF is ever opened — `pdfjs-dist` itself is the only thing that
entry actually defers. A granular consumer (not importing the `all.js` compatibility bundle) who
wants the class module deferred too can instead import
`@aceshooting/lyra-ui/components/viewers/pdf-viewer/pdf-viewer-register.js`, which installs the same
`application/pdf` registration without pulling in `<lr-pdf-viewer>`'s class module until a matching
file is actually opened, and exports `PDF_VIEWER_TAG` (`'lr-pdf-viewer'`) as a stable reference to
the tag it eventually registers.

**Configuring the PDF.js worker.** Supply the worker chunk from the same
`pdfjs-dist` version that renders the document. For example, with Vite:

```ts
import '@aceshooting/lyra-ui/components/lr-pdf-viewer.js';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&url';

const viewer = document.createElement('lr-pdf-viewer');
viewer.workerSrc = workerUrl;
```

The `worker-src` attribute accepts the same URL. Applications can also assign
`GlobalWorkerOptions.workerSrc` from `pdfjs-dist` before any viewer loads. Lyra keeps an existing
PDF.js singleton value, then tries a valid viewer URL, then tries the runtime's resolution of
`pdfjs-dist/build/pdf.worker.min.mjs`. The first successful configuration is shared by viewers
using that PDF.js module instance. A new `workerSrc` triggers another load and can configure a
singleton that is still unset. Document-relative URLs resolve against the document base. The
accepted URLs are `http:`, `https:`, `blob:`, `file:`, and URLs on the app's own custom-scheme
origin. Allow the worker URL under CSP `worker-src` independently of the document source.

When PDF.js reports a missing worker, the viewer shows a localized error. Both
`lr-viewer-diagnostic` and `lr-render-error` reach listeners on the enclosing document viewer. Import `LyraViewerDiagnosticEventDetail`
and the diagnostic types from `@aceshooting/lyra-ui/components/lr-pdf-viewer.js`.

PDF resources are capped at 25 MiB. Exceeding the limit surfaces the localized
`documentPreviewResourceTooLarge` message. An image of more than 160,000,000 pixels, above an A0 scan at
300 dpi, is left out of its page.

Anchor navigation is generation-guarded: a newer anchor, document replacement, or disconnect
prevents stale page/text/region work from scrolling or reporting success. A page change by the reader
or the application does the same. A search that is still running then keeps the newer page on screen
and still reports its matches; `searchNext()` and `searchPrevious()` move again.

### Annotations and AcroForm fields

`annotate: boolean = false` (reflected) adds an annotation toolbar (`[part="annotation-toolbar"]`,
`role="toolbar"`) with the tools `select`, `highlight`, `ink`, `rect`, `note` and `signature`, plus
highlight selection, comment, delete, undo and redo. `annotationTool: LyraPdfAnnotationTool = 'select'`
(attribute `annotation-tool`, reflected) picks the tool; an unknown value acts as `select`.
`annotations: readonly LyraPdfAnnotation[] = []` is property-only plain data, and existing entries
paint and stay keyboard-activatable without `annotate`:

```ts
import type { LyraPdfAnnotation } from '@aceshooting/lyra-ui/components/lr-pdf-viewer.js';

const saved: LyraPdfAnnotation[] = [
  { id: 'a1', kind: 'highlight', page: 1, rects: [[72, 700, 300, 714]], text: 'Revenue grew' },
  { id: 'a2', kind: 'rect', page: 2, rect: [100, 100, 250, 180] },
  { id: 'a3', kind: 'note', page: 2, point: [320, 540], text: 'Check this figure' },
  { id: 'a4', kind: 'ink', page: 3, strokes: [[[50, 50], [80, 90], [120, 60]]] },
];
viewer.annotations = saved;
```

Coordinates are PDF user space (points, origin bottom-left, before the page's own `/Rotate`) on a
1-based `page`, so annotations keep their place across zoom, `fit` and reloads. `rect` is
`[x1, y1, x2, y2]`, normalized to min/max. `signature` entries carry `rect` plus `strokes` normalized
to 0–1 inside it (origin top-left, as `lr-signature-pad` reports them) and an optional `field`.
Assignment stores a validated, deeply frozen copy and fires nothing; among the first 1,000 entries it keeps the valid
ones with unique ids and announces a localized notice for dropped ones. Reassigning the same
array, or the getter's value, is a no-op.

Every user change dispatches a cancelable request: `lr-annotation-create-request`, `lr-annotation-update-request`
(a comment edit) or `lr-annotation-delete-request`, with `detail: { annotation, previous?, source, image? }`.
`source` is `user`, `undo` or `redo`; `image` is a new signature's PNG data URL. Unless a listener
calls `preventDefault()` or assigns `annotations` while handling it, the viewer commits a new frozen
array (the host's array is never mutated) and fires
`lr-annotation-change` with `{ annotations, action, annotation, source }`. To own the data, prevent
the request and save against the application's selected document record. When the save finishes,
update that record and refresh the viewer if it still displays it:

```ts
viewer.addEventListener('lr-annotation-create-request', async (event) => {
  event.preventDefault();
  const record = selectedDocument;
  const saved = await api.save(record.id, event.detail.annotation);
  record.annotations = [...record.annotations, saved];
  if (viewer.isConnected && selectedDocument === record) viewer.annotations = record.annotations;
});
```

`undo()` and `redo()` (both return whether a change was committed) and `deleteAnnotation(id)` go
through the same requests. History keeps 100 changes and is cleared by assigning `annotations` or
loading another document. `activeAnnotationId: string | null = null` (attribute
`active-annotation-id`) follows `lr-annotation-activate` (`{ annotationId }`, `null` when cleared).

Keyboard: each page's annotations are one tab stop (`[part="annotation"]` buttons named like
`Highlight 1, page 1`, with the comment as description) that stays on the annotation focused last;
assigning `activeAnnotationId` moves it. Arrows move between them (Left/Right swap
under RTL), Enter/Space activates, Delete/Backspace requests deletion (focus moves to the next
annotation unless it has already moved elsewhere) and Escape clears the active one. With a drawing tool, each page gets a focusable
`[part="annotation-surface"]`: arrows move a marker in physical directions (a PDF page never
mirrors), Shift moves farther, Enter starts and finishes a drawing or rectangle and places a note or
signature, and Escape cancels. Ctrl/Cmd+Z undoes and Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y redoes, except
in text fields. `pointercancel` or a lost capture abandons a stroke; a mouse stroke released outside
the window without capture ends on the next move. A keyboard drawing is abandoned when its surface
loses focus, and any drawing is abandoned when its page leaves the mounted window. Drawing tools cover the page;
`select` and `highlight` leave text selection and form fields reachable. With `highlight`, each
finished text selection becomes one highlight per page it covers.

`forms: boolean = false` (reflected) reads AcroForm widgets through pdf.js `getAnnotations()` and
renders text (single-line, multiline, password), checkbox, radio, choice (combo, list,
multi-select) and signature fields as native controls in `[part="form-layer"]`, and stops pdf.js
painting the widget appearances underneath. Field names, values and options are untrusted and render
only as text; radio group names are generated. The accessible name is the field's alternate name,
else its name, else `Form field N`. At most 500 fields per page are shown, with a visible notice.
`formValues: LyraPdfFormValues` (property-only) holds every assigned or edited value keyed by field
name: a string for text and single choices (a radio group's selected on-value), a boolean for
checkboxes, a string list for multi-selects. Fields absent from it show the PDF's own value.
Assignment stores a frozen null-prototype copy and fires nothing. Edits fire `lr-form-field-input`
(while typing) and `lr-form-field-change` (on commit), both with `{ name, value, values }`.

A signature field (or the `signature` tool) opens an `lr-dialog` containing `lr-signature-pad`;
placing it creates a `signature` annotation through `lr-annotation-create-request`. The result is an image of
a drawn mark, not a cryptographic signature. Focus returns to the control that opened the dialog.
Once the dialog is dismissed, its buttons place nothing while the exit plays.

The host can store the annotation array as JSON with the document and assign it to a fresh viewer
on reopen. To embed overlays and signature strokes in PDF bytes, use a PDF writer such as `pdf-lib`.

For text fields, open the same document with pdf.js and match each text widget’s `fieldName` to
the key in `viewer.formValues`. Pass the widget’s pdf.js `id` to `annotationStorage.setValue()`.
A field may have widgets on several pages. Once all edits are applied, `saveDocument()` returns the
updated PDF bytes.

```ts
const values = viewer.formValues;
for (let index = 1; index <= pdf.numPages; index++) {
  const page = await pdf.getPage(index);
  for (const widget of await page.getAnnotations()) {
    const value = values[widget.fieldName];
    if (widget.fieldType === 'Tx' && typeof value === 'string') {
      pdf.annotationStorage.setValue(widget.id, { value });
    }
  }
}
const bytes = await pdf.saveDocument();
```

The viewer includes the data model that snapshots assigned `annotations` and `formValues`
synchronously. It loads the drawing and form runtime when you enable `annotate` or `forms`, or
supply a nonempty annotations list. If the runtime cannot load, the viewer shows a localized
`[part="annotation-error"]` notice once the document is ready. Opening the signature dialog loads
`lr-dialog` and `lr-signature-pad`; `updateComplete` waits for them. Each signature request gets a
fresh pad, a request dismissed before its dialog shows settles at once (undo/redo stays available),
and `strings` overrides reach the dialog, the pad and each page's highlight layer. Closing the
signature dialog or the comment editor returns focus only when focus would otherwise be lost.
Events those internal children and the native field controls raise (`input`, `change`, `lr-show`,
`lr-after-hide`, `lr-change` and the like) do not leave the viewer; listen for the viewer's own
`lr-form-field-*` and `lr-annotation-*` events. Anchoring a selection or a text-quote leaves painted
search marks and the live selection intact. Page canvases scrolled out of the mounted window, and all
of them when a document is torn down, release their bitmap memory at once. When a focused toolbar button disables
itself, its paired control (previous/next, zoom out/in) takes focus; when neither can (a one-page
document, or a load that replaces the toolbar), the viewer region takes it as a programmatic stop
that is dropped once focus leaves.

Tokens:
`--lr-pdf-viewer-annotation-highlight-color`, `--lr-pdf-viewer-annotation-ink-color`,
`--lr-pdf-viewer-annotation-note-color`, `--lr-pdf-viewer-annotation-signature-color`,
`--lr-pdf-viewer-annotation-active-color` and `--lr-pdf-viewer-form-field-bg`.
