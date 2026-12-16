Viewer loading contract: `lr-archive-viewer`, `lr-calendar-viewer`, `lr-contact-viewer`,
`lr-csv-viewer`, `lr-dataset-viewer`, `lr-document-viewer`, `lr-docx-viewer`, `lr-ebook-viewer`,
`lr-email-viewer`, `lr-html-viewer`, `lr-notebook-viewer`, `lr-openapi-viewer`, `lr-pdf-viewer`,
`lr-pptx-viewer`, `lr-spreadsheet-viewer`, `lr-svg-viewer`, and `lr-xml-viewer` use one shared
visible `[part="spinner"]` treatment. Under forced colors its moving segment keeps a distinct
system colour from the track. Its localized label is ordinary readable text (including without
CSS), its decorative ring stops under reduced motion, and `[part="base"]` (`[part="body"]` for
`lr-document-viewer`) exposes explicit `aria-busy="true"|"false"` while transition announcements
remain in the shared document-level sink.
That shared ring uses `--lr-duration-ambient` with `--lr-easing-linear`; reduced motion stops the
ring rather than merely shortening the animation.

Viewer naming: a non-empty host `aria-label` attribute names the host, which takes the viewer role
through `ElementInternals` while the shadow owner drops its own role and name. A name the host
cannot expose itself, such as a programmatically assigned `accessibleLabel` property, names the
shadow owner instead, which then keeps its role.

Viewer search events use `detail: { query, matchCount, matchCountExact, activeIndex }`.
`matchCountExact: false` means the retained `matchCount` is a known lower bound, never an exact
total. All model-backed viewer searches accept at most 4,096 query code units and scan/validate at
most 4,000,000 code units per pass. CSV, dataset, spreadsheet, and DOCX retain 1,000 matches; PDF,
PPTX, ebook, and XML retain 10,000. PDF additionally inspects at most 1,000 pages and 1,000,000
corpus code units, while ebook inspects at most 1,000 spine items. Any ceiling that prevents a
complete scan makes `matchCountExact` false.

Viewers built on the shared DOM-text target index at most 1,000,000 UTF-16 code units / 20,000 text
nodes per content generation, accept text-quote fields up to 4,096 code units, retain 10,000
matches, paint at most 200 live search ranges, and reuse the occurrence index across navigation and
host-highlight painting. Shared highlight admission retains at most 10,000 unique nonempty records
after inspecting at most 10,001 input records. Capped renderers select at most 1,000 candidates from
that immutable snapshot and paint at most 100 host highlights; an `activeHighlightId` anywhere in
the snapshot is placed first and preserved inside both rendering ceilings. DOCX, Markdown, PDF,
ebook, SVG, and XML use these candidate/paint semantics; the CSV, dataset and spreadsheet viewers
paint `cell-range` highlights from the same 1,000-candidate window.

All DOMPurify-backed passive-markup profiles strip `part` and `exportparts` from embedded content.
Untrusted documents therefore cannot impersonate a viewer's public CSS parts; ordinary passive
content and `data-*` metadata remain intact.

## `lr-document-preview`

Text and JSON URL sources use CSP `connect-src`, including `connect-src blob:` for an app-created
object URL. Image URL sources use `img-src`.

A format-dispatching viewer for one document/attachment, plus the visual state machine for an async
server-side conversion a host app runs in front of it. First-party invention (no Web Awesome
equivalent).

Fitting images remain centered; overflowing nonzoomable images begin inside the reachable body
scroll range, so their top and bottom are available.

An image that fails to load replaces the `<img>` with the localized `error` part for that `src` and
emits one `lr-render-error`; assigning a new `src` tries again. The text `<pre>` and the filename use
`dir="auto"`, so caller text keeps its own direction under an RTL host. While the body (or the text
`<pre>`) overflows, it becomes a named, keyboard-focusable region; it adds no tab stop otherwise.

Format dispatch is intentionally minimal: only `text/*`/`application/json` (a plain, scrollable
`<pre>` — no syntax highlighting; compose `<lr-code-block>` yourself via the `unsupported` slot for
that) and `image/*` (a contained `<img>`) render inline. Everything else — PDF, office documents,
video, audio, or any unrecognized MIME type — falls back to a generic "can't preview this" state: a
file glyph, a short message, and (when `src` is set) a native `<a download>` link. This is a
deliberate ceiling, not a gap: the component ships a dispatch _shell_, not a format registry. The
`unsupported` slot is the escape hatch for every format left out of the built-in three.

`status="converting"` is a second, independent axis from format dispatch. This component doesn't know
your backend's conversion API shape and owns none of the actual polling/fetch — a host converting a
non-natively-previewable format server-side (e.g. `.docx` → `.pdf`) polls its own backend and updates
`status`/`progress`/`src` here as that proceeds; this component only _visualizes_ that state (an
indeterminate spinner, or a determinate one once `progress` is supplied). The one piece of async work
this component _does_ own is fetching a `text/*`/`application/json` `src` itself — there's no other
way to get a `<pre>`'s text content from a URL — gated behind a generation-counter guard
(`lr-tool-result-view`'s `resolve()` uses the identical pattern) so a `src` reassigned mid-fetch
can't have a stale response clobber a newer one.

Every `src` is validated (via `internal/safe-url.ts`) against a scheme allowlist specific to the DOM/
API sink it's about to reach: `fetch(src)` (text preview) and an `<img src>` (image preview) both
allow relative URLs plus `http:`, `https:`, `blob:`, and `data:`; the download `<a href>` deliberately
excludes `data:` (following a `data:text/html` URL can create an active document, unlike using it as
inert media/fetch data). A `src` that fails its sink's check never reaches `fetch()`/`<img>`/the
anchor: the text preview renders `[part="error"]` with `"Document URL is not allowed."`, the image
preview silently falls back to the download fallback **directly** — not the generic
download-or-`unsupported`-slot one, so `<slot name="unsupported">` content is _not_ consulted on the
image path — and the generic fallback simply omits `[part="download-link"]` entirely.

Bind a local file with Lit’s `.data=${file}` or assign the element’s `data` property.
Local text uses the bytes directly. Local raster images use an object URL and need `img-src blob:`.
Local SVG uses the generic fallback with a binary download when the download action is available.
The preview revokes its object URL when the source changes or the element detaches and recreates it
as needed when it reconnects.

**Properties:**

- `data: Blob | ArrayBuffer | null = null` (property only) — a `Blob`, `File`, or `ArrayBuffer`
  supersedes `src`. Clear it with `null` to resume the current URL. The preview copies buffer bytes
  when it prepares the source during a reactive update. Pass a `Blob` to capture mutable bytes before
  that update. The 25 MiB byte ceiling applies to local data. Invalid or oversized local input
  renders the localized error and emits `lr-render-error`.
- `src: string = ''` — URL to fetch (for `text`/`application/json`) or display (`image`, or as the
  generic fallback's download `href`). Optional — gracefully absent while, e.g., a conversion is
  still in progress. Validated per-sink before use — see the URL-safety note above; an unsafe/
  malformed value is treated as if `src` were unusable for that sink, never passed to `fetch()`/
  `<img>`/the anchor.
- `mimeType: string | null = ''` (attribute `mime-type`) — drives format dispatch using the case-insensitive
  MIME essence before parameters. For example, `application/json; charset=utf-8` renders as text.
  A local Blob or File supplies its MIME type when this property is empty.
  Attribute removal retains `null` readback and is interpreted as an absent format by the renderer;
  an explicitly empty attribute remains empty, and later valid values restore dispatch.
- `filename: string = ''` — shown in the header and used as the download link's suggested filename.
  A local File supplies its name when this property is empty.
- `alt?: string` — image description. When omitted, the filename/localized image-preview fallback
  is used; an explicit empty string keeps a decorative preview's `alt=""` intact.
- `status: 'idle' | 'converting' | 'ready' | 'error' = 'idle'` (reflected) — host-owned lifecycle
  state. `"converting"` shows the spinner regardless of `mimeType`/`src`; `"error"` shows
  `errorText` regardless of either. `"idle"`/`"ready"` both resume normal format dispatch — a host
  with no conversion step never has to explicitly set `"ready"`.
- `progress?: number` (type `Number`) — 0-100. Only consulted while `status="converting"`. Unset (the
  default) renders an indeterminate spinner instead of a determinate progress bar.
- `errorText?: string` (attribute `error-text`; spelled `errorMessage`/`error-message` before
  9.0.0) — shown via `[part="error"]` while `status="error"`. Caller-supplied text, not localized;
  unset, the localized `documentPreviewGenericError` fallback shows instead, and an explicit empty
  string shows no message.
- `maxHeight: string = ''` (attribute `max-height`) — a CSS length (e.g. `"24rem"`); once set,
  `[part="body"]` scrolls internally past this height instead of growing the page — same contract as
  `lr-json-viewer`'s identically-named prop. Invalid CSS `max-height` values, declaration breaks,
  and `url()` are ignored, leaving the stylesheet token in control.
- `zoomable: boolean = false` (reflected) — wraps the rendered image (image format only) in an
  internal `<lr-pan-zoom>`. `false` (the default) preserves the exact pre-`zoomable` DOM — an
  inline thumbnail (e.g. in a chat stream) must not unexpectedly grow a focusable zoom-chrome
  viewport; an inspection surface opts in.
- `suppressDownload: boolean = false` (attribute: false) — omits the generic fallback's download
  action when a composing shell already owns that action. This is property-only composition state;
  it does not suppress inline preview rendering.
- `highlights: readonly LyraHighlight[] = []` (attribute: false) — display-only `region` highlights painted
  over the image-format preview; ignored for the `text`/`generic` formats. IDs are trimmed and
  required to be nonempty, with the first record retained when IDs repeat. A rectangle renders only
  when `x`/`y`/`width`/`height` are finite numbers and both dimensions are nonnegative. Image-region
  geometry is captured when `highlights` is assigned: an invalid or accessor-backed `region` anchor
  is ignored, and mutating an accepted anchor later does not move its painted region. Reassign
  `highlights` to update it; the original public anchor identity remains available for
  reference-based `scrollToAnchor()`. Regions use on-image controls while their minimum hit areas
  fit without overlapping. If the hit areas overlap, a separate action list provides the controls.
  At most 100 region highlights paint at once: the first ones in caller order, with the
  `activeHighlightId` match always among them.
- `activeHighlightId: string | null = null` (attribute `active-highlight-id`) — the `highlights`
  entry, if any, currently treated as active (`data-active` on its `region-highlight`).
- `anchorKinds: readonly LyraAnchor['kind'][] = ['region']` (this viewer's supported
  `LyraAnchor.kind` values for the
  shared anchor-target contract).

**Methods:** `scrollToAnchor(target)` — scrolls a `region` highlight (by id, or a `LyraAnchor`
matched back to its owning `LyraHighlight` by reference) into view; resolves `false` when nothing
matches, the anchor isn't `region`, or the format isn't currently `image`.

**Events:**

- `lr-download` — `detail: { src, filename }` — fired when the generic-download fallback's link is
  activated. The browser download itself needs no JS (a plain `<a download>` handles it); this is
  purely for a host that wants to observe/log the download.
- `lr-render-error` — `detail: { error }` — fired when this component rejects an unsafe text/JSON
  URL, when its own `text/*`/`application/json` `fetch(src)` fails (network error or non-2xx
  response), when an image preview fails to load, or when local `data` is unreadable or exceeds
  the 25 MiB local ceiling. Distinct from `status="error"`, which is entirely host-driven.
- `lr-highlight-activate` — `detail: { highlightId }` — a region highlight was clicked or activated via
  Enter/Space (image format only).

**Slots:** `unsupported` — escape hatch: when populated, its content renders _instead of_ the generic
download fallback for any `mime-type` this component doesn't natively support. Ignored while
`mime-type` resolves to `text`/`image` dispatch, or while `status` is `"converting"`/`"error"`.

**CSS parts:** `base`, `header` (hidden entirely when `filename` is unset), `filename`, `body`,
`spinner` (ordinary non-live shadow content while indeterminate, or `role="progressbar"` once
numeric progress is known — used both for `status="converting"` and this component's own in-flight
text fetch), `error` (ordinary visible shadow text used both for `status="error"` and a failed text
fetch; error transitions use the shared document-level assertive sink), `download-link` (only
rendered when `src` is set _and_ passes the link-safe scheme allowlist — see the URL-safety note
above; excludes `data:` even though the other two sinks allow it), `highlight-layer` (wrapper around
every rendered region highlight, image format only), `region-highlight` (one region highlight,
`data-tone`, `data-active`; image format only), `region-highlight-target` (transparent activation
geometry with a minimum hit area independent of the visual rectangle; `aria-current="true"` on the
`activeHighlightId` match, `"false"` otherwise), `highlight-actions`
(non-overlapping actions used when multiple minimum hit areas would overlap),
`region-highlight-action` (one action in that list, carrying the same `aria-current`),
`frame-viewport`/`frame-content`/`frame-controls`/`frame-zoom-in`/`frame-zoom-out`/`frame-reset` (forwarded from the internal `<lr-pan-zoom>`
while `zoomable`; image format only)

**Themeable custom properties:** `--lr-document-preview-max-height` (default `none`) — the
consumer-tunable scroll cap on `[part="body"]`, set from `max-height`; `none` means the preview grows
with its content until a caller opts in. `--lr-document-preview-font` (default
`var(--lr-font-mono)`, so a themed monospace stack reaches plain-text previews with no
per-component override) and `--lr-document-preview-spin-duration` (default
`var(--lr-duration-ambient) var(--lr-easing-linear)`, a duration plus optional easing; stopped under
reduced motion). `--lr-document-preview-progress`
(default `0`) — a unitless
0–100 number the determinate spinner's `conic-gradient` fill reads; written inline on the ring by
the component itself from the clamped `progress` property, so overriding it only makes sense to
repaint the fraction. `--lr-document-preview-active-border-color` (default
`var(--lr-color-warning, var(--lr-color-brand))`) — the border color of the `[part='region-highlight']`
matching `activeHighlightId` (image format only), deliberately distinct from the resting highlight
border so the active region can be recolored without touching the rest; it also draws a thick offset outline, so the active region stays distinct from a warning-toned one and under forced colors. Like the library's other
state hooks it is an inline `var()` fallback at the point of use rather than a `:host` declaration,
so it can be set on the element or on any ancestor — `::part(region-highlight)[data-active]` is
invalid CSS (Shadow Parts forbids an attribute selector after `::part()`), which previously left
re-pointing the shared `--lr-color-warning`/`--lr-color-brand` tokens as the only lever, repainting
every other element that read them. The tone-specific resting border and hover tint use
`--lr-document-preview-highlight-accent-color`, `--lr-document-preview-highlight-success-color`,
`--lr-document-preview-highlight-warning-color`, `--lr-document-preview-highlight-danger-color`,
and `--lr-document-preview-highlight-neutral-color` (defaulting respectively to the matching
brand/success/warning/danger color tokens, and to `--lr-color-neutral` for
neutral). `--lr-document-preview-download-link-hover-bg`
defaults to `color-mix(in oklab, var(--lr-color-brand), var(--lr-color-mix-partner)
var(--lr-color-mix-hover))`; `--lr-document-preview-download-link-active-bg` uses the same mix with
`var(--lr-color-mix-active)`, styling the native download action's hover and pressed backgrounds.
Plus shared tokens
`--lr-color-border` (action buttons and the progress ring), `--lr-color-border-subtle` (the frame
and header rule), `--lr-radius`, `--lr-color-surface`, `--lr-space-s/-m/-l/-xs`,
`--lr-color-text`, `--lr-color-text-quiet`, `--lr-color-danger`, `--lr-color-brand`,
`--lr-color-on-brand`, `--lr-focus-ring-width/-color/-offset`, `--lr-transition-interactive`.
Region highlight action buttons accept `--lr-document-preview-action-bg` (default `var(--lr-color-surface)`), `--lr-document-preview-action-hover-bg` (default `var(--lr-color-surface-raised)`) and `--lr-document-preview-action-active-bg`.

**Optional peer deps:** none directly — the `unsupported` slot is commonly used to compose
`<lr-code-block>` (which has its own optional `shiki` peer dependency; see that component's own
entry) or a third-party PDF/office-doc viewer, but neither is a dependency of this component itself.

```html
<lr-document-preview
  id="text-preview"
  filename="board-notes.txt"
  mime-type="text/plain"
  src="/files/board-notes.txt"
  max-height="24rem"
></lr-document-preview>

<!-- A host driving its own server-side conversion -->
<lr-document-preview filename="deck.pptx" status="converting" progress="42"></lr-document-preview>

<!-- Escape hatch for an unsupported format -->
<lr-document-preview filename="deck.pptx" mime-type="application/vnd.ms-powerpoint" src="/files/deck.pptx">
  <lr-code-block slot="unsupported" language="text">Open in PowerPoint to preview.</lr-code-block>
</lr-document-preview>
<script type="module">
  document
    .getElementById("text-preview")
    .addEventListener("lr-render-error", (e) => console.error(e.detail.error));
</script>
```

Accessibility: after the initial silent baseline, entering `"converting"` without numeric
`progress` appends the localized "Converting document…" transition to the pre-mounted shared
document-level polite sink; the visible spinner and its visually-hidden label remain ordinary,
non-live shadow content. Once finite `progress` is available, the spinner becomes a standard
`role="progressbar"`, self-describing via `aria-valuenow`, and does not duplicate that information
through the live sink. A later finite-to-indeterminate transition is announced. `status="error"`
keeps `[part="error"]` as ordinary visible text and appends later error transitions to the shared
document-level assertive sink.

**Known gotchas:**

- `status="converting"`/`status="error"` always win over format dispatch, regardless of
  `mimeType`/`src` — a `text`/`image` source is not shown until `status` returns to `"idle"`/`"ready"`.
- The component's own text/JSON `fetch(src)` is a _different_ async operation from the host-driven
  `status="converting"` conversion. A failed fetch fires `lr-render-error` and renders
  `[part="error"]` on its own; it never sets `status="error"` itself.
- changing `src` aborts the superseded text fetch as well as ignoring any stale completion; removing
  the component aborts its active request.
- `progress` is only ever consulted for the host-driven `"converting"` state — this component's own
  in-flight text fetch always renders the indeterminate spinner, with no numeric-progress path.
- the text/JSON fetch is capped at 25 MiB, enforced while streaming so it holds even when the server
  omits `Content-Length`; going over renders `[part="error"]` with the localized
  `documentPreviewResourceTooLarge` message. The cap is not overridable per component. The `image`
  preview is unaffected — it hands `src` to an `<img>` rather than reading it.
- The `unsupported` slot's initial presence is detected once, before the first render, by scanning
  light-DOM children directly (not the slot's `assignedElements()`); every later slot-content change
  is instead picked up via the slot's own `slotchange` listener. Both paths keep detection correct,
  just via two different mechanisms depending on timing.
- `download-link` (and thus `lr-download`) only renders/fires when `src` is set — a generic-fallback
  state with no `src` shows only the file glyph and message, with no download affordance at all.
- `download-link` also never renders for a `data:` or `mailto:` URL, even though `data:` is accepted
  for text/image sinks and `mailto:` is accepted for navigation anchors elsewhere in the library — a
  `src="data:..."` document renders/fetches fine but falls back to no download affordance in the
  generic state, and a `mailto:` names no retrievable bytes so it cannot be a download target at all.
- A `src` that fails its sink's URL-safety check raises `lr-render-error` for the text/JSON path,
  with the localized URL-rejection error; the event is also raised when an allowed `fetch()` fails
  at the network layer. An unsafe/malformed image or download `src` is instead treated as unusable
  without an event (a silent image fallback or omitted download link — and on the image path that
  fallback is the download fallback directly, so an `unsupported` slot the host supplied is
  bypassed).

---

## `lr-document-viewer`

URL loading follows the selected renderer’s CSP requirements. For a renderer that fetches `src`,
allow the source origin in `connect-src` and allow `connect-src blob:` for app-created object URLs.

A format-dispatching viewer for one document or attachment, presented in a modal dialog by default
or inline in the page. It uses a pluggable renderer registry and falls back to
`<lr-document-preview>` when a document has no matching renderer.

MIME matching uses the case-insensitive essence before parameters and ignores outer whitespace. An
extensionless `application/*+xml` file selects the XML renderer when it is registered, including a
value such as ` APPLICATION/ATOM+XML ; charset=utf-8 `. Exact registry keys retain precedence,
filename extensions remain a fallback, and the renderer receives the original MIME value.

A host `aria-label` names the nested dialog or inline region by attribute presence, including an
explicitly empty value. The modal displays its `name` as the dialog heading, or the localized viewer
label when `name` is blank. The inline region falls back
to the file name or localized viewer label. Inline mode preserves focus outside the viewer and
Escape leaves inline content in place. The body becomes a separately named tab stop when it overflows.

**Properties:**

- `open: boolean = false` (reflected) — opens or closes the viewer dialog in modal mode.
- `inline: boolean = false` (reflected) — keeps the document visible in a page region independently
  of `open`. Returning to modal presentation uses the current `open` value.
- `name: string = ''` — display name passed to the renderer and shown as the dialog heading (the
  localized viewer label when blank).
- `mimeType: string = ''` (attribute `mime-type`) — MIME type used for exact renderer dispatch.
- `src: string = ''` — source URL passed to the selected renderer or the fallback preview.
- `data: Blob | ArrayBuffer | null = null` (property only) — accepts a Blob, File, or ArrayBuffer.
  Local data supersedes `src`. Assignment immediately snapshots the bytes as a Blob and throws
  for invalid input or input above 25 MiB. Set `data = null` to resume the current URL. A File
  supplies its name when `name` is empty, including for extension-based dispatch and downloads.
  An empty `mimeType` uses the Blob's MIME type.
- `workerSrc: string = ''` (attribute `worker-src`) — PDF.js worker URL forwarded to the PDF
  renderer. Supply the worker URL emitted by your bundler. A nonempty shell value takes
  precedence over `payload.file.workerSrc`.
- `payload` (property only) — accepts `LyraDocumentRendererPayload | LyraDocumentRendererPayloadInput | undefined` and reads
  back as `LyraDocumentRendererPayload | undefined`.
  Assignment immediately clones, validates, bounds, and freezes the payload. While set,
  `payload.file` is authoritative for MIME dispatch, the dialog heading, renderer/fallback input,
  anchors/highlights, and download; the scalar `name`, `mimeType`, `src`, `anchor`, `highlights`,
  `data`, and `alt` properties resume their behavior when `payload` is reset to `undefined`.
- `registry?: DocumentRendererRegistry` (attribute: false) — optional per-instance registry
  override. Assign either a native map or the result of `createDocumentRendererRegistry()`; both
  use the same bounded snapshot behind a frozen readonly facade. Definition records are cloned and
  frozen while callback identities are retained. Later source-map or definition mutation is not
  observed. Reassigning the same source or retained snapshot leaves the snapshot unchanged. When unset, the
  instance owns an immutable snapshot of the built-ins registered when it was constructed. A later
  module import/registration cannot mutate an existing viewer. A throwing consumer matcher or
  renderer is contained as the localized error state rather than escaping the update.
- `alt?: string` — media alt text forwarded to the resolved renderer, for image-like renderers.
  Unset lets the renderer derive its fallback; an explicit `''` preserves decorative media.
- `activeHighlightId: string | null = null` (attribute `active-highlight-id`) — the highlight id
  marked active in the built-in `<lr-document-preview>` fallback. Call `scrollToAnchor(id)`
  to jump to the corresponding highlight in a registry renderer.
- `anchor: LyraAnchor | string | null = null` (attribute: false) — declarative scroll-to-anchor
  target forwarded to the resolved renderer; a string is a highlight id in `highlights`.
  Re-assigning the identical value does not re-scroll; call `scrollToAnchor()` to repeat a jump.
- `highlights: readonly LyraHighlight[] = []` (attribute: false) — highlights forwarded to the resolved
  renderer after the shared trimmed, nonempty, first-wins identity normalization. Re-assigning the
  same array or `payload` object is a no-op.

**Events:**

- `lr-close` — `detail: { reason: DocumentViewerCloseReason }`, the viewer shell dialog's dismissal reason.
  The event is emitted after the viewer sets `open` to `false`. A registered renderer may compose
  its own descendant dialog; closing that inner dialog keeps its own `lr-close` path — the shell
  guards on `event.target !== event.currentTarget` — and does not close the document viewer.
  (`<lr-dialog>`'s close event was spelled `lr-dialog-close` before 10.0.0.) The name itself is not
  dialog-scoped in this library: nesting this viewer inside a consumer's own `<lr-dialog>` means
  that dialog's `lr-close` listener also observes this event — see `<lr-dialog>`'s own `lr-close`
  section (in `overlays.md`) for the full list of emitters and the guard pattern. This `lr-close`
  is not cancelable, and it is the viewer's only dismissal report: the shell dialog's own
  `lr-show`, `lr-after-show`, `lr-initial-focus`, `lr-request-close`, `lr-hide`, and
  `lr-after-hide` stay inside the viewer. A registered renderer's descendant dialog keeps those
  events on their normal composed path.
- `lr-download` — `detail: { src, filename }`, emitted when the native safe download action is
  activated. The browser download itself is handled by the link.
- `lr-anchor-result` — `detail: { found }`. Emitted by this shell as `{ found: false }` once per
  applied `anchor` when a resolved renderer can't honor it (it declares no `capabilities.anchors`,
  or none matching the anchor's `kind`). When the file uses `<lr-document-preview>`—including after
  a lazy renderer fails to load—the shell delegates to that preview's `scrollToAnchor()` and emits
  its actual `found` result. A capable renderer instead emits its own `lr-anchor-result` from its
  embedded `DocumentAnchorTarget` mixin, which composes up through this element unchanged — the
  shell stays silent in that case, so the event fires exactly once either way. A string `anchor`
  (a highlight id) counts as supported by any renderer declaring at least one anchor kind.
- `lr-render-error` — `detail: { error }`. The fallback preview or an embedded renderer emits this
  when fetching, parsing, sanitizing, or rendering fails; the composed event reaches the document
  viewer unchanged. The shell also emits it when a renderer fails to load or throws.
- Composed through from the active renderer and typed on `LyraDocumentViewerEventMap`: `lr-load`
  (`{ pageCount }` PDF, `{ slideCount }` PPTX, `{ cellCount, language }` notebook; the email,
  calendar and archive renderers emit it with a `null` detail),
  `lr-text-select`, `lr-highlight-activate`, `lr-search-change`, `lr-page-change`/`lr-zoom-change`
  (PDF), `lr-page-viewer-state-change` (PDF/PPTX), `lr-slide-change` (PPTX), `lr-location-change`
  (EPUB), and `lr-viewer-diagnostic`.

**Methods:** `scrollToAnchor(target): Promise<boolean>` jumps to `target` (also to repeat a jump).
`search(query): Promise<number>`, `searchNext()`, `searchPrevious()` and `clearSearch()` drive the
visible renderer's search when it declares `capabilities.search`. Search returns `0` and search
navigation returns `false` while the modal is closed or the renderer is loading, or with the
fallback preview. The shell's `updateComplete` tracks its DOM update. For
asynchronous renderer readiness, use the renderer's own readiness contract, such as the PDF
renderer's composed `lr-load` event.

**CSS parts:** `body` — wrapper around the active renderer, loading/error state, or fallback preview;
it renders explicit `aria-busy="true"|"false"`. Visible loading/error text is ordinary non-live
shadow content; later loading and error transitions use the pre-mounted shared document-level
polite and assertive sinks, respectively; `spinner` and `error` — the shared loading treatment and
the generic error text inside `body`;
`download-link` — the native download action, rendered when the effective source passes Lyra's safe-link policy.
For local data, the shell owns the download URL and revokes it on source replacement, modal
close, or detach. A later open or reconnect can recreate it from the retained data.

**Themeable custom properties:** `--lr-document-viewer-max-height` (default `70vh`) — maximum block
size of `[part="body"]` before the dialog body scrolls internally.
`--lr-document-viewer-min-height` (default `var(--lr-size-12rem)`) — minimum block size of
`[part="body"]` before it grows to fit content.
`--lr-document-viewer-width` (default `auto`) — assertive inline size for the nested dialog panel,
forwarded straight to `<lr-dialog>`'s own `--lr-dialog-width`; set this on `<lr-document-viewer>`
itself rather than reaching through to `--lr-dialog-width` directly, which stays an internal detail
of the nested dialog. Left at `auto` the panel keeps shrink-wrapping to content, capped by the
dialog's own `--lr-dialog-max-width` tier.
`--lr-document-viewer-download-link-hover-bg` defaults to `color-mix(in oklab,
var(--lr-color-brand), var(--lr-color-mix-partner) var(--lr-color-mix-hover))`, and
`--lr-document-viewer-download-link-active-bg` uses `var(--lr-color-mix-active)` in that same mix
for the native download action's hover and pressed backgrounds.

**Renderer registry exports:**

- `LyraDocumentFile` — readonly file data `{ name, mimeType, src, data?, workerSrc?, anchor?, highlights?, alt? }`
  passed to renderer matching and wrapped by discriminated payloads. Adapter and legacy-render
  boundaries snapshot it; highlights use the shared trimmed, nonempty, first-wins identity projection.
  `data` is an immutable Blob when present. For local inputs, callbacks receive the Blob and a
  viewer-owned object URL in the string `src` field when the browser can create one. Use the Blob
  for byte-aware rendering and keep the object URL scoped to the viewer's active source. Custom
  code that fetches that URL needs `connect-src blob:`. Built-in Lyra byte loaders can read the
  viewer-owned URL from memory, and the PDF, DOCX and fallback preview receive the Blob directly.
- `LyraDocumentRendererPayloadInput` — assignment type for the same discriminated branches. Omit
  `file.src` when `file.data` supplies a Blob, File, or ArrayBuffer. The snapshot keeps `src` as a
  string for renderer compatibility and bounds and copies local bytes at assignment.
- `LyraDocumentRendererPayload` — readonly `kind: 'document' | 'av' | 'model'` discriminated input
  wrapping an immutable `file`. The AV branch adds readonly `cues` and `tracks`; snapshots retain at
  most 10,000 cues and 64 tracks, clone and freeze every retained record, and bound every retained
  string. The model branch adds an optional `format` (rejected unless it is a supported model
  format) and an optional `camera` (copied, finite-checked and frozen like `<lr-model-viewer>`'s).
- `LyraGenericDocumentRendererPayload` / `LyraAvDocumentRendererPayload` /
  `LyraModelDocumentRendererPayload` — the concrete `kind: 'document'`, `kind: 'av'` and
  `kind: 'model'` branches. `LyraDocumentRendererPayloadKind` names their kind union, and
  `LyraDocumentRendererPayloadFor<K>` extracts one branch for adapter authoring.
- `LyraDocumentRendererAdapterDefinition<K>` / `LyraDocumentRendererAdapter` — strongly typed
  authoring input and its factory-created, type-erased registry form. The callbacks adapt the legacy
  file to one payload kind, derive capabilities from that retained payload, and render it.
- `LyraDocumentRendererDefinition` — a validated direct
  `{ render, matches?, capabilities? }`, adapted `{ adapter, matches? }`, lazy
  `{ load, matches?, capabilities? }` or lazy-adapted `{ rendererKind: 'adapted', load, matches? }`
  definition; exactly one of `render`, `adapter`, and `load` is required. Static capabilities are
  rejected on adapted and lazy-adapted definitions so the payload adapter remains the single source
  of truth. Adapted definitions register eagerly; a lazy definition resolves a legacy direct
  renderer, while `LazyAdaptedDocumentRendererDefinition` declares `rendererKind: 'adapted'` and
  resolves an adapted definition (a loaded definition of the other kind is rejected). That keeps
  the static and payload-derived capability branches distinct.
- `LyraAdaptedDocumentRendererDefinition` / `LyraResolvedDocumentRendererDefinition` — the adapted
  registry branch and the union of both immediately renderable branches. `LyraAdaptedDocumentRenderer`
  is the frozen payload/capabilities/render invocation returned by `adaptDocumentRenderer()`.
- `DocumentRendererRegistry` — `ReadonlyMap<string, LyraDocumentRendererDefinition>`.
- `createDocumentRendererAdapter(definition)` — preserves discriminator-specific callback types
  while producing the validated adapter accepted by a registry definition.
- `adaptDocumentRenderer(definition, file, payload?)` — binds one resolved definition to an
  immutable payload and derives its frozen capabilities. It snapshots the file once and passes
  that canonical object to either the adapter or legacy renderer; caller object identity is not
  retained across this boundary.
- `snapshotLyraDocumentRendererPayload(payload)` — returns the same validated, bounded, frozen
  assignment snapshot used by `<lr-document-viewer>`.
- `createDocumentRendererRegistry(overrides?)` — returns a truly immutable built-in snapshot plus
  optional per-instance overrides. MIME keys are trimmed, lowercased, and reduced to their essence.
- `registerDocumentRenderer(key, definition)` — adds or replaces a built-in-builder entry for
  registry snapshots created later; it never mutates existing instances.
- `findDocumentRenderer(file, registry?)` — checks normalized MIME essence (case-insensitive and
  parameter-independent), then the first matching `matches()` entry in registration order.
- `loadDocumentRenderer(definition)` — resolves and identity-caches a lazy direct or lazy-adapted
  definition; rejected loads are retried on the next call.

Every built-in kind ships a lazy, register-only entry named `<kind>-viewer-register.js`
(`archive-viewer-register.js`, `ebook-viewer-register.js`, `pdf-viewer-register.js`,
`docx-viewer-register.js`, `pptx-viewer-register.js`, `spreadsheet-viewer-register.js`,
`csv-viewer-register.js`, `xml-viewer-register.js`, `notebook-viewer-register.js`,
`dataset-viewer-register.js`, `email-viewer-register.js`, `calendar-viewer-register.js`,
`contact-viewer-register.js`, `html-viewer-register.js`, `svg-viewer-register.js`,
`model-viewer-register.js`, and `geojson-view/geojson-viewer-register.js` for `.geojson` /
`application/geo+json`), which installs
that kind's registration — including its declared `capabilities`, available before anything loads —
without pulling its element class module into the importing graph until a matching file is
actually opened, and exports a `<KIND>_VIEWER_TAG` string constant naming the tag it eventually
registers. `@aceshooting/lyra-ui/components/viewers/document-viewer/document-viewer-kinds.js`
imports and re-exports all built-in kinds at once, for
a consumer who wants every built-in kind available lazily without importing each entry
individually. `<lr-document-viewer>` itself (`components/lr-document-viewer.js`) is always a separate import.
A lazy registration's declared capabilities apply unless its loaded definition declares its own.

```html
<lr-document-viewer
  open
  name="report.pdf"
  mime-type="application/pdf"
  src="/files/report.pdf"
></lr-document-viewer>
```

To show a local PDF inline, register the kind before the first viewer is created and configure
the app's PDF.js worker URL:

```ts
import '@aceshooting/lyra-ui/components/lr-document-viewer.js';
import '@aceshooting/lyra-ui/components/viewers/pdf-viewer/pdf-viewer-register.js';
import type { LyraDocumentRendererPayloadInput } from '@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&url'; // Vite
import { html } from 'lit';

function previewPdf(file: File) {
  const payload = {
    kind: 'document',
    file: { name: file.name, mimeType: 'application/pdf', data: file },
  } satisfies LyraDocumentRendererPayloadInput;

  return html`<lr-document-viewer inline .payload=${payload} .workerSrc=${workerUrl}></lr-document-viewer>`;
}
```

Construct and inject a renderer registry per application/viewer. The definition may load a heavy
optional viewer only when a matching document is opened:

```ts
import { createDocumentRendererRegistry } from "@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js";

const registry = createDocumentRendererRegistry([
  ["application/x-example", { render: (file) => `Preview: ${file.name}` }],
]);

html`<lr-document-viewer .registry=${registry}></lr-document-viewer>`;
```

Supply AV metadata without widening every legacy renderer callback. The built-in AV adapter always
declares `time-range` anchors and declares search only when the retained cue snapshot contains
non-whitespace transcript or speaker text:

```ts
import type { LyraDocumentRendererPayload } from "@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js";

const payload = {
  kind: "av",
  file: { name: "episode.mp4", mimeType: "video/mp4", src: "/episode.mp4" },
  cues: [{ cueId: "intro", start: 0, text: "Welcome", speaker: "Host" }],
  tracks: [
    {
      src: "/episode-en.vtt",
      kind: "captions",
      srclang: "en",
      label: "English",
    },
  ],
} satisfies LyraDocumentRendererPayload;

html`<lr-document-viewer open .payload=${payload}></lr-document-viewer>`;
```

When no renderer matches, the viewer renders `<lr-document-preview>`, which handles text and images
inline and provides a safe generic fallback for other formats.

If a consumer matcher/renderer throws while an anchor is pending, the viewer renders localized
ordinary error text, appends the transition to the shared document-level assertive sink, and emits
exactly one `lr-anchor-result` with `{ found: false }`.

## `lr-docx-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`. Embedded raster images also use `img-src data:`.

`data: Blob | ArrayBuffer | null = null` is a property-only source for a Blob, File, or
ArrayBuffer up to 16 MiB. A supplied value takes precedence over `src` and uses the same
validation and parsing as a URL source. Clear it with `null` to resume the current URL.
The viewer copies buffer bytes when the load starts after the reactive update. Pass a Blob
to capture the bytes before then. A replacement source supersedes the pending load.

Reads a `.docx` Word document from `src` or local `data`, converts it to semantic HTML with the optional
`mammoth` peer, sanitizes that HTML through the optional `dompurify` peer, and renders the result.
Mammoth preserves document structure such as headings, paragraphs, lists, tables, and validated
inline raster images; it is not intended to reproduce pixel-exact Word page layout. There is no
unsanitized rendering escape
hatch: if `dompurify` is unavailable, rendering is blocked even when Mammoth converted successfully.
Converted markup then passes through the passive-document profile: anchors, form controls, and
custom elements are unwrapped to ordinary text/children where safe, remote navigation/resource
attributes are removed, and an `<a>` itself never remains. Images render only inline base64 GIF,
JPEG, PNG, or WebP data; same-document SVG fragment references may remain.
DOCX admission now shares the editor's ZIP checks: input and each expanded entry are capped at
16 MiB, with at most 2,048 entries, 64 MiB total expansion, 250,000 XML nodes, and XML depth 128.
The tighter entry and expansion ceilings can reject documents that this viewer previously opened.
The shared `@aceshooting/lyra-ui/utils/docx-zip-admission.js` route exposes the ZIP metadata
boundary to integrations that process DOCX bytes. `inspectDocxZip` checks archive structure,
entry names, declared sizes, and the ZIP byte/count ceilings before expansion; by default it also
requires the package content-types, relationships, and main document parts. Pass `false` for
`requireParts` only when validating a partial ZIP independently of DOCX document admission.
It returns entry metadata rather than expanded content. `validDocxZipName` checks one entry path;
it does not validate an archive. Explicit admission rejections throw `DocxZipAdmissionError` with
code `invalid-document`, `resource-limit`, or `aborted`; a malformed UTF-8 entry name is an
`invalid-document` rejection. An archive whose end-record comment hides another end-record
signature is rejected as `invalid-document`, because ZIP readers that open the last such signature
would otherwise read an archive these checks never inspected. The DOCX, PPTX, XLSX and EPUB viewers
also refuse a ZIP that a sequential and a directory-based reader could read differently: the first
entry must start at byte zero, entries and the central directory must follow each other without gaps,
and local headers and data descriptors must agree with the central directory. `lr-archive-viewer`
still lists an archive with a gap before its directory, such as a signed Android or Java archive.
`DOCX_ZIP_LIMITS` publishes the shared input, entry, expansion, XML, node, and depth ceilings.

Every rendered heading's slug (the same GitHub-slugger-style algorithm `<lr-markdown>` uses) is
stamped as its `id` and cached into `getHeadingTree()`'s document-ordered outline. Duplicate
headings receive monotonic `-1`, `-2`, … suffixes; used suffixes are never re-probed for the same
base, so one bounded heading pass performs linear aggregate dedupe work. Adopts
`DocumentAnchorTarget`: `fragment` anchors resolve against that outline, `text-quote` anchors via
the shared quote-scoping helpers; `highlights` re-resolve by quote after every render. Native
keyboard actions are exposed only for highlights whose quote resolves in the currently loaded
document; unresolved highlights and idle/loading/error states never expose an enabled no-op.

**Properties:** `src: string = ''`, `name: string = ''`, and `maxHeight: string = ''` (attribute
`max-height`). A nonempty host `aria-label` makes the host the sole named semantic owner: the host takes the
viewer's role through `ElementInternals` and the shadow owner drops its role and name. With an
explicitly empty host label, the shadow document keeps `role="document"` and an empty accessible
name; when the attribute is absent, `name` and the localized label are fallbacks. `maxHeight` caps the
scrollable document body; invalid CSS `max-height` values, declaration breaks, and `url()` are
ignored. `fill: boolean = false` (reflected) fills a parent with a definite block size, such as a
dialog body or a sized flex column: the host takes `block-size: 100%`, the other rows keep their
own height, and `[part="body"]` takes the rest and becomes the single scroller, replacing the
`max-height` cap while set; give an auto-height parent a height, as with `lr-pdf-viewer`'s `fill`. The inherited anchor-target properties are `highlights: readonly LyraHighlight[] = []` (property
only; reassign after mutation), `activeHighlightId: string | null = null` (attribute
`active-highlight-id`), `anchor: LyraAnchor | string | null = null` (property only), and
`anchorKinds: readonly LyraAnchorKind[] = ['fragment', 'text-quote']` (this viewer's supported
`LyraAnchor.kind` values).

**Methods:** `getHeadingTree()` returns the document-ordered outline as `DocxHeadingItem[]` (`{ id,
label, level }`), cached on every successful load and empty from the moment its source is replaced,
after a failure, once the source is cleared, and after a disconnect. Replacing or clearing the source retires a pending
`scrollToAnchor()` retry, which resolves `false`. `search(query)` resolves the match count via a
case-insensitive substring search over the rendered content's text (empty/whitespace query, or a
non-string one, behaves like `clearSearch()`); `searchNext()`/`searchPrevious()` advance/step back through matches
(wrapping, resolving `false` when there are none); `clearSearch()` clears the query, matches, and
painted marks. It indexes at most 1,000,000 code units/20,000 text nodes per content generation,
accepts at most 4,096 query code units, scans at most 4,000,000 code units, retains 1,000 matches,
and paints a 200-range search window.

**Events:** `lr-render-error` with `detail.error` only when fetching, conversion, or sanitization
fails terminally. Non-fatal Mammoth conversion messages emit `lr-viewer-diagnostic` instead;
`detail.diagnostic` is readonly `{ code: 'docx-conversion-message', severity: 'warning', fatal:
false, source: 'mammoth', cause }`. `lr-search-change` (`detail: { query, matchCount,
matchCountExact, activeIndex }`) — from search/navigation/clear, canonical source reset, and
effective-locale re-evaluation.
`lr-highlight-activate` (`detail: { highlightId }`) — a painted `text-quote` highlight was clicked or its
resolved keyboard action was activated.
`lr-text-select` (`detail: { text, anchor, rects }`) — fired on selection end inside the rendered
content. `lr-anchor-result` (`detail: { found }`) — fired after an `anchor` assignment or a
`scrollToAnchor()` call.

Mammoth's conversion result is usable only when it has own-data `value: string` and an own-data
`messages` array; an unusable primary result is terminal. From a usable result, the first 100
message positions are considered, malformed entries are omitted, and valid opaque causes are
retained in their diagnostics. Sanitized document content remains visible while those non-fatal
diagnostics are emitted.

**CSS parts:** `base`, `body`, `content`, `spinner`, `error`, `highlight` (a painted `text-quote`
highlight), `highlight-actions` (keyboard-accessible actions for resolved highlights),
`highlight-action` (one native highlight activation button), `search-match` (a painted in-document
search match), and `search-match-active` (the currently active search match, also carries
`search-match`; under forced colors both keep system mark/highlight colors with an outline), plus `anchor-live-region` (an aria-hidden, non-live shadow mirror of the latest
anchor-jump message; the spoken copy is appended to the shared document-level polite sink only
while the viewer and its composed ancestors are exposed to the accessibility tree).

**Themeable custom properties:** `--lr-docx-viewer-max-height` (default `none`) — maximum block size
of `[part="body"]`; also settable via the `max-height` property, which writes this token inline.
`--lr-docx-viewer-table-header-bg` (default `var(--lr-color-brand-quiet)`) retints a
rendered document table's header row (`th`), independent of the highlight backgrounds below.
Highlight backgrounds are independently themeable with
`--lr-docx-viewer-highlight-accent-bg`,
`--lr-docx-viewer-highlight-success-bg`,
`--lr-docx-viewer-highlight-warning-bg`,
`--lr-docx-viewer-highlight-danger-bg`, and
`--lr-docx-viewer-highlight-neutral-bg`, defaulting to the matching quiet color tokens --
except neutral, which defaults to `var(--lr-color-surface-raised)`: `[part='content']` paints no
background of its own and therefore shows `[part='base']`'s `--lr-color-surface`, so a neutral
highlight falling back to that same token would render as unhighlighted.
`--lr-docx-viewer-highlight-active-bg` and
`--lr-docx-viewer-highlight-active-outline` style the active host highlight.
`--lr-docx-viewer-search-match-bg`,
`--lr-docx-viewer-search-match-active-bg`, and
`--lr-docx-viewer-search-match-active-color` style resting and active search matches.
Highlight action buttons accept `--lr-docx-viewer-action-bg` (default `var(--lr-color-surface)`), `--lr-docx-viewer-action-hover-bg` (default `var(--lr-color-surface-raised)`) and `--lr-docx-viewer-action-active-bg`.

**Optional peer dependencies:** install `mammoth` and `dompurify` with `pnpm add mammoth dompurify`.
The component registers an eager `application/vnd.openxmlformats-officedocument.wordprocessingml.document`
renderer with `<lr-document-viewer>` (a plain `render`, no `load()` hook — importing this module
defines `<lr-docx-viewer>` immediately; only `mammoth`/`dompurify` themselves are loaded on demand)
and matches `.docx` filenames when the MIME type is generic.

A granular consumer (not importing the `all.js` compatibility bundle) who wants `<lr-docx-viewer>`'s
own class module deferred too can instead import
`@aceshooting/lyra-ui/components/viewers/docx-viewer/docx-viewer-register.js`, which installs the
same registration lazily and exports `DOCX_VIEWER_TAG` (`'lr-docx-viewer'`) as a stable reference to
the tag it eventually registers.

DOCX resources are capped at 16 MiB, and a remote body stops streaming at that ceiling. Exceeding
the limit surfaces the localized
`documentPreviewResourceTooLarge` message.

```html
<lr-docx-viewer
  src="/files/report.docx"
  name="report.docx"
  max-height="32rem"
></lr-docx-viewer>
```

## `lr-email-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Action backgrounds accept `--lr-email-viewer-action-bg`, `--lr-email-viewer-action-hover-bg` and `--lr-email-viewer-action-active-bg`.

Fetches and parses `.eml` messages with the optional `postal-mime` peer. HTML message bodies are
sanitized through the existing optional `dompurify` peer before rendering; plain-text messages
remain available without DOMPurify. Header values, attachment filenames and plain-text bodies use
`dir="auto"`, so caller text keeps its own direction under an RTL host. Attachments are listed as filename and size only (the parsed
`mimeType` never reaches the DOM) and their content is never rendered by this component. Each
attachment row is a real `<button>` that emits `lr-attachment-open` with an immutable Blob snapshot
of the decoded bytes; opening, downloading, or object-URL'ing them is the host's job (e.g.
`URL.createObjectURL(content)` → `<lr-document-viewer>` → revoke on
`lr-close`).
The attachment action’s accessible name includes the visible filename and formatted size.
An attachment with no filename uses the localized `emailViewerUnnamedAttachment` fallback
(`"Unnamed attachment"` in English) for its visible name, open-button accessible name, and
`lr-attachment-open` detail. The fallback resolves while rendering, so changing the locale or
per-instance `strings` after the message loads updates it without reparsing the message.

When `foldQuotes` is enabled, `search(query)` reveals matching supported plain-text and HTML quoted
replies before navigating. Reveal uses the shared text index's Unicode normalization, whitespace
collapse, soft-hyphen removal, locale matching, and query/work bounds, so padded or normalized
queries reveal the same quote as ordinary matching text. Each outermost quote is scanned once, and a
match opens every quote enclosing it, so nested replies are not re-scanned. Folding remains opt-in.
Changing `src` retires a pending `anchor` retry aimed at the previous message.

Parser output is admitted through a bounded direct-data projection: malformed optional fields,
recipients, and attachment entries are omitted without discarding later valid siblings. Accepted
string, `Uint8Array` (identified by its internal type, not `Symbol.toStringTag`, so a `DataView`
or another typed array is omitted), and `ArrayBuffer` attachment bytes are copied before use, and every
`lr-attachment-open` creates a fresh Blob, so later source mutation cannot change event bytes.

Sanitized HTML uses the passive-document profile: anchors, form controls, and custom elements are
unwrapped to ordinary text/children where safe, remote navigation/resource attributes are removed,
and an `<a>` itself never remains. Images render only inline base64 GIF, JPEG, PNG, or WebP data;
same-document SVG fragment references may remain.

Remote resources are capped at 25 MiB; exceeding it surfaces the localized
`documentPreviewResourceTooLarge` message instead of the message.

**Properties:** `src: string = ''`, `name: string = ''`, and `maxHeight: string = ''` (attribute
`max-height`); invalid CSS
`max-height` values, declaration breaks, and `url()` are ignored. `foldQuotes: boolean = false`
(attribute `fold-quotes`) — collapses trailing quoted-reply text/HTML behind a
localized quoted-text disclosure whose visible name (`emailViewerQuotedText`, `Quoted text`) stays
constant while `aria-expanded` reports the state. `false` (the default) preserves the full body rendering. A nonempty
host `aria-label` makes the host the sole named semantic owner (the host takes the `region` role
through `ElementInternals`); an explicitly empty host label
keeps the shadow `region` with an empty name, and an absent host label falls back to `name` or the
localized label. `highlights`, `activeHighlightId`, `anchor`, and
`anchorKinds` (`['text-quote', 'fragment']`) provide the shared text-viewer contract. A fragment is
an exact DOM `id` lookup: Lyra generates no ids for message headers or a plain-text body, while an
HTML message can resolve only an id retained from its sanitized body. Without such an id the jump
reports `found: false`; text-quote anchors use the rendered message body.

**Methods:** `search(query)`, `searchNext()`, `searchPrevious()`, `clearSearch()`, and
`scrollToAnchor()` operate on the rendered message body and emit the shared search/anchor events.

**Events:**

- `lr-load` bubbles across shadow roots after a successfully parsed document renders. Its detail is `null`.
- `lr-render-error` with `detail.error` when fetching or parsing fails.
- `lr-attachment-open` — recursively frozen `detail: { attachment: { filename, mimeType,
  content?: Blob } }`; call `content.arrayBuffer()` to read the immutable copied bytes. This
  replaces the mutable `Uint8Array` event field.
- `lr-search-change` — `detail: { query: string; matchCount: number; matchCountExact: boolean; activeIndex: number }` — fired
  whenever message-body search state changes.
- `lr-anchor-result` — `detail: { found: boolean }` — fired after an `anchor` assignment or
  `scrollToAnchor()` call is applied.
- `lr-text-select` — `detail: TextSelectDetail` (`{ text: string; anchor: LyraAnchor | null; rects:
DOMRect[] }`) — fired after a selection ends inside the rendered message.

`lr-highlight-activate` is not part of this viewer's event contract: painted text highlights are
passive and cannot be activated.

The three shared text-viewer events bubble and compose and are non-cancelable.

**CSS parts:** `base`, `headers`, `from-label`, `from`, `to-label`, `to` (ends with a localized `+N`
when recipients exceed the 10,000-position ceiling), `subject-label`, `subject`,
`date-label`, `date`, `body`, `body-html`, `body-text`, `attachments`, `attachments-label`,
`attachment-list`, `attachment-item`, `attachment-button` (an attachment's open button, inside its
`attachment-item`), `attachment-name` (an attachment's filename, inside `attachment-button`),
`attachment-size` (an attachment's formatted file size, inside `attachment-button`),
`attachments-limit` (a localized note when more than the first 200 retained attachments exist; only
those 200 render as rows), `quoted` (a
folded quoted-text block, hidden until expanded, only while `foldQuotes`), `quote-toggle` (the
quoted-text disclosure button, only while `foldQuotes`), `spinner`, `error`, and
`anchor-live-region` (an aria-hidden, non-live shadow mirror of the latest anchor-jump message; the
spoken copy is appended to the shared document-level polite sink only while the viewer and its
composed ancestors are exposed to the accessibility tree).

**Themeable custom properties:** `--lr-email-viewer-max-height` (default `none`) — maximum block size
of `[part="body"]`; also settable via the `max-height` property, which writes this token inline.
`--lr-email-viewer-action-bg`, `--lr-email-viewer-action-hover-bg` and
`--lr-email-viewer-action-active-bg` are the resting, hover and pressed backgrounds of the viewer's
actions (attachment buttons and quote toggles).

**Granular registration:** `lr-email-viewer.js` registers the element and its document-viewer
renderer. To let `<lr-document-viewer>` open `.eml` files without loading this element eagerly,
import `@aceshooting/lyra-ui/components/viewers/email-viewer/email-viewer-register.js` once; it
installs the registration lazily and exports `EMAIL_VIEWER_TAG` (`'lr-email-viewer'`) as a stable
reference to the tag it eventually registers.

**Optional peer dependencies:** install `postal-mime` and `dompurify` with
`pnpm add postal-mime dompurify`. The component registers `message/rfc822` and falls back to
matching `.eml` filenames in `<lr-document-viewer>`. Fail-closed behavior is explicit: an absent
`postal-mime` renders `[part="error"]` with the localized
`emailViewerMissingParser` message (nothing is parseable without it), and an HTML-only message
(no `text/plain` alternative) with `dompurify` absent renders the localized
`documentViewerMissingSanitizer` message rather than silently showing an empty body.

## `lr-calendar-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

`maxEvents` (attribute `max-events`) limits the number of events admitted per document (default 250, maximum 2,500). Changing it reloads the current source.

Fetches and parses `.ics` calendars with the optional `ical.js` peer and renders each VEVENT as
plain text, including its title, start/end time, location, and description. RFC 5545 `DATE` values
remain all-day dates rather than fabricated midnight times, and an all-day `DTEND` is displayed as
the exclusive boundary it represents (14–17 renders as 14–16). No HTML is injected.

Valid early all-day dates, including years `0001`, `0099`, and `0100`, retain their UTC calendar
year when parsed through `ical.js`; the exclusive `DTEND` display rule remains unchanged. The peer
may normalize malformed raw date fields before Lyra receives them.

**Plain events:** a host that already holds calendar data assigns `events` (property only, default
`null`) instead of `src`: an array of `{ id?: string; title: string; start: string; end?: string;
allDay?: boolean; location?: string; description?: string }` records
(`LyraCalendarViewerEventRecord`). Records render in array order through the same text-only model,
parts and bounds as parsed `.ics` events (`max-events`, 2 MiB of rendered text) and need no `ical.js`
peer. `start`/`end` are ISO 8601: a `YYYY-MM-DD` value is an all-day date, a date-time without an
offset is local time, and `allDay: true` uses only the leading date with an exclusive `end` (the
day after the last day, as in iCalendar). An invalid, reversed or kind-mismatched date is ignored
for that field only; a non-string or blank `title` shows the localized no-title text; non-object
entries are skipped. A non-array value or too many records renders the localized failure or
resource-limit message and fires `lr-render-error`. Whenever `events` is non-null (including `[]`,
the empty-calendar note) it takes precedence over `src`, which is neither fetched nor parsed, and
any in-flight load is superseded; `null` restores `src`. The array is read once per assignment, so
reassign a new array to change the view.

```ts
calendar.events = [
  { id: 'kickoff', title: 'Kickoff', start: '2026-07-14T14:00:00Z', end: '2026-07-14T15:00:00Z' },
  { title: 'Offsite', start: '2026-07-20', end: '2026-07-22', allDay: true }, // 20 and 21
];
```

**Properties:** `src: string = ''` (ignored while `events` is set), `events:
LyraCalendarViewerEventRecord[] | null = null`, `name: string = ''`, and `maxHeight: string = ''`
(attribute `max-height`); invalid CSS
`max-height` values, declaration breaks, and `url()` are ignored. A host `aria-label` takes
precedence over `name` by attribute presence, including an explicitly empty value. `highlights`,
`activeHighlightId`, `anchor`, and
`anchorKinds` (`['text-quote', 'fragment']`) provide the shared text-viewer contract. Fragment
resolution is an exact DOM `id` lookup, but generated event markup defines no fragment ids, so a
fragment jump reports `found: false`. Use a text-quote anchor for event content.

**Methods:** `search(query)`, `searchNext()`, `searchPrevious()`, `clearSearch()`, and
`scrollToAnchor()` operate on rendered event text and emit `lr-search-change`/`lr-anchor-result`.

**Events:**

- `lr-load` bubbles across shadow roots after a successfully parsed document renders. Its detail is `null`.
- `lr-render-error` with `detail.error` when fetching or parsing fails.
- `lr-search-change` — `detail: { query: string; matchCount: number; matchCountExact: boolean; activeIndex: number }` — fired
  whenever rendered-calendar search state changes.
- `lr-anchor-result` — `detail: { found: boolean }` — fired after an `anchor` assignment or
  `scrollToAnchor()` call is applied.
- `lr-text-select` — `detail: TextSelectDetail` (`{ text: string; anchor: LyraAnchor | null; rects:
DOMRect[] }`) — fired after a selection ends inside the rendered calendar.

`lr-highlight-activate` is not part of this viewer's event contract: painted text highlights are
passive and cannot be activated.

The three shared text-viewer events bubble and compose and are non-cancelable.

**CSS parts:** `base`, `body`, `event-list`, `event`, `event-summary`, `event-time`, `event-location`,
`event-description`, `spinner`, `error`, and `anchor-live-region` (an aria-hidden, non-live shadow
mirror of the latest anchor-jump message; the spoken copy is appended to the shared document-level
polite sink only while the viewer and its composed ancestors are exposed to the accessibility tree).

**Themeable custom properties:** `--lr-calendar-viewer-max-height` (default `none`) — maximum block
size of `[part="body"]`; also settable via the `max-height` property, which writes this token inline.

**Optional peer dependency:** install `ical.js` with `pnpm add ical.js`. The component registers
`text/calendar` and falls back to matching `.ics` filenames in `<lr-document-viewer>`.

Remote resources are capped at 25 MiB; exceeding it surfaces the localized
`documentPreviewResourceTooLarge` message instead of the calendar. The accepted model is further
bounded by `max-events` and 2 MiB of rendered event text. Search, selection and text-quote anchors cover every accepted event.

## `lr-archive-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Lists entry names and human-readable declared uncompressed sizes inside a `.zip` archive. It is
listing-only: entry content is never inflated, rendered, or previewed, and the component has no
runtime archive-parser dependency. One owned central-directory parser validates local-header
bounds, supported compression methods, entry names, and the 10,000-entry ceiling (nothing is
inflated, so a large declared size is listed; a stored, uncompressed entry whose declared size
differs from its stored bytes is rejected as malformed), then returns the immutable metadata used directly by
the listing. The list composes `<lr-virtual-list>` for large archives.

**Properties:** `src: string = ''`, `name: string = ''`, and `maxHeight: string = ''` (attribute
`max-height`) — a host-level `aria-label` takes precedence over `name` by attribute presence,
including an explicitly empty value, when naming the `role="region"` listing. `maxHeight` caps the
scrollable archive body; invalid CSS `max-height` values, declaration breaks, and `url()` are
ignored. The viewer also exposes the shared text-viewer
contract: `highlights`, `activeHighlightId`, `anchor`, and `anchorKinds` (`['text-quote', 'fragment']`).

**Methods:** `search(query)`, `searchNext()`, `searchPrevious()`, and `clearSearch()` provide
case-insensitive text search over every loaded entry path; next/previous wrap and scroll the active
virtualized row into view. Queries are capped at 4,096 code units and each pass at 4,000,000 path
code units; `matchCountExact: false` reports a ceiling-truncated lower bound. `scrollToAnchor()` resolves text-quote and fragment anchors and emits
`lr-anchor-result`. A fragment id is the exact ZIP entry path. A text quote resolves within one
complete entry path; both forms first mount the absolute virtualized row and only then perform the
shared DOM-level anchor resolution. Quotes, highlights and selections address entry paths only:
the icon and the visually hidden kind and size text are outside the quotable text. Locating a
quote's entry charges each entry path plus the quote's own fields to one 4,000,000 code-unit
pass, so a very long quote over a very large listing can report `found: false`. Replacing or
clearing `src` retires a pending `scrollToAnchor()` retry, which resolves `false`. Rendered rows intentionally do not expose entry paths as DOM
ids; the fragment mapping is resolved against archive metadata. A jump whose archive is replaced
by a concurrent `src` reassignment mid-flight, or whose row cannot be located after the wait,
reports `found: false` rather than a phantom success. A ZIP central directory may legally repeat
an entry path across multiple entries; since a fragment id names only the path, it always
resolves to that path's first central-directory occurrence (the same first-match precedent as
`document.getElementById()`/`:target` for a duplicated DOM id) — a later duplicate is not
independently addressable through the fragment/anchor API. `search()`/`searchNext()`/
`searchPrevious()` are unaffected: they track each occurrence by its true row position, so
navigating search matches (and the resulting active-row highlight) correctly reaches every
duplicate-named entry, not just the first.

**Events:** `lr-load` carries a `null` detail and bubbles across shadow roots after the parsed document renders;
`lr-render-error` with `detail.error` when fetching or parsing fails;
`lr-search-change` (`detail: { query, matchCount, matchCountExact, activeIndex }`) from search,
navigation, clear, canonical source reset, and effective-locale re-evaluation; `lr-text-select`
(`detail: { text, anchor, rects }`) for a selection contained within one
entry path; and `lr-anchor-result` (`detail: { found }`) after anchor resolution.
`lr-highlight-activate` is not part of this viewer's event contract: archive entry-path highlights
are passive and cannot be activated.

**CSS parts:** `base`, `body`, `entry`, `entry-icon`, `entry-kind` (visually hidden "File"/"Folder" text), `entry-name`, `entry-name-dir`, `entry-size`,
`highlight` (the `<mark>` fallback for a painted entry-path quote), `spinner`, `error`, and
`anchor-live-region` (an aria-hidden, non-live shadow mirror of the latest anchor-jump message; the
spoken copy is appended to the shared document-level polite sink only while the viewer and its
composed ancestors are exposed to the accessibility tree). A directory row's name element carries
both `entry-name` and
`entry-name-dir` (a part list), so `::part(entry-name-dir)` selects only directory names while
`::part(entry-name)` still selects every name. Entry rows are rendered into the embedded
`<lr-virtual-list>`'s own shadow root and forwarded with `exportparts`, so
`lr-archive-viewer::part(entry)` (and every other row part above) reaches them from a consuming
stylesheet.

**Themeable custom properties:** `--lr-archive-viewer-max-height` (default `none`) caps the
scrollable `[part="body"]` and is also settable through `maxHeight`/`max-height`. Left unset,
the body itself is uncapped but the virtualized listing inside it still stops at
`--lr-virtual-list-height` (default `24rem`) and scrolls within that height.
`--lr-archive-viewer-highlight-accent-bg`,
`--lr-archive-viewer-highlight-success-bg`,
`--lr-archive-viewer-highlight-warning-bg`,
`--lr-archive-viewer-highlight-danger-bg`, and
`--lr-archive-viewer-highlight-neutral-bg` control tone backgrounds. The neutral default is
`var(--lr-color-surface-raised)`, deliberately not `--lr-color-surface`: entry rows paint no
background of their own and therefore show the viewer's `--lr-color-surface`, so a neutral highlight
falling back to that same token would render as unhighlighted.
`--lr-archive-viewer-highlight-active-bg` and
`--lr-archive-viewer-highlight-active-outline` control the active quote.

**Exports:** `ArchiveEntry` — `{ name: string; dir: boolean; size: number }`.

The lazy registry registers `application/zip` and `application/x-zip-compressed`, with a `.zip`
filename fallback, and imports the viewer only when a matching archive is opened. Both registrations declare
`capabilities: { anchors: ['text-quote', 'fragment'], search: true, textSelect: true }` — sibling to
`load`, not inside it, so feature detection can read the capabilities without paying for the lazy
import. Opening a `.zip` through `<lr-document-viewer>` forwards `anchor`/`highlights` to the mounted
viewer, so a deep link into an entry name survives the registry hop. `.tar`, `.rar`, and other
archive formats fall through to `<lr-document-preview>`'s generic download fallback.

A granular consumer (not importing the `all.js` compatibility bundle) must import
`@aceshooting/lyra-ui/components/viewers/archive-viewer/archive-viewer-register.js` once to install
this registration; without it `<lr-document-viewer>` never recognizes `.zip` files and falls
through to the generic download fallback described above. That entry also exports
`ARCHIVE_VIEWER_TAG` (`'lr-archive-viewer'`) as a stable reference to the tag it eventually
registers.

Remote resources are capped at 25 MiB; exceeding it surfaces the localized
`documentPreviewResourceTooLarge` message instead of the entry listing.

## `lr-ebook-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`. Chapter iframes inherit the page's CSP.

Renders EPUB ebooks through the optional `epubjs` peer. `src` is fetched as an `ArrayBuffer`, and
epub.js renders the reading area into its stable `mount` element, using an internal iframe for
chapter content. A usable book exposes `ready`, `renderTo()`, and `destroy()`, and its rendition
exposes `display()`, `prev()`, `next()`, `on()`, and `annotations.highlight()`/`remove()`; an absent
required capability is terminal. Navigation and spine data are optional.

Genuine native `Selection`/`Range` objects from the current chapter iframe are accepted through
platform accessors, including across document realms. Arbitrary peer-owned accessors remain
uninvoked, and callbacks from replaced or disconnected books cannot emit stale selections.

**Properties:** `src: string = ''` and `name: string = ''`. A non-empty host `aria-label` names the
host, which takes the `region` role through `ElementInternals`, and the inner reading region then
drops its own `role="region"` and name (the shared viewer rule); an explicitly empty `aria-label=""` still wins over `name` on that region. (There is
no matching JS property: the `accessibleLabel`
property was removed in 9.0.0, where it had never been readable or writable to any effect — set the
attribute.) `maxHeight: string = ''`
(attribute `max-height`) caps the `mount` area epub.js renders into; invalid CSS `max-height`
values, declaration breaks, and `url()` are ignored. `location: string = ''`
(not reflected — CFIs are long) is
a CFI or spine href identifying the current reading position: set before the book finishes
loading it's recorded and applied once ready, set after it applies immediately, and epub.js's own
`relocated` event keeps it in sync with user navigation without re-triggering its own `display()`
call. A controlled `location` assignment made synchronously inside `lr-location-change` wins over
the peer-reported CFI and is displayed. `anchorKinds: readonly LyraAnchorKind[] = ['cfi',
'text-quote']` (this
viewer's supported `LyraAnchor.kind` values for the shared anchor-target contract). A `text-quote`
anchor's trimmed quote is found section by section, its `prefix`/`suffix` picking among repeats.

**Methods:** `getToc()` resolves the EPUB's own navigation document (`book.navigation.toc`,
populated once `book.ready` resolves) flattened into document-ordered `EbookTocItem[]` (`{ id,
label, href, level }`, `level` starting at 1 for a top-level entry, `id` falling back to `href`
when a navigation entry has none), `[]` before a book has loaded (including while a newly assigned
`src` loads) or when navigation is absent. A `location` assigned together with a new `src` is shown in
the new book, never on the previous one. TOC
projection examines at most 10,000 positions, nodes, and depth 100; malformed entries are skipped
without preventing later valid entries. `search(query)` resolves the
match count across every spine section, in document order, via epub.js's own `item.load()`/
`item.find()`/`item.unload()` (empty/whitespace query behaves like `clearSearch()`; a newer
`search()` call or a `src` change aborts an in-flight scan; peer output is capped at 10,000
matches after at most 1,000 spine items and 4,000,000 result code units; queries are capped at 4,096
code units); `searchNext()`/`searchPrevious()`
advance/step back through matches (wrapping, resolving `false` when there are none); `clearSearch()`
clears the query, matches, and painted search annotation. `matchCountExact: false` also reports
malformed or holey spine/find data and failed section load/unload work, not only a search ceiling.

**Events:** `lr-render-error` with `detail.error` when fetching, opening, or rendering fails;
`lr-location-change` (`detail: { cfi, href }`) fired from epub.js's own `relocated` event (after a
previous/next chapter button it is also announced politely with the matching table-of-contents
label, or a generic location message);
`lr-search-change` (`detail: { query, matchCount, matchCountExact, activeIndex }`) from search,
navigation, clear, canonical source reset, and effective-locale re-evaluation; `lr-anchor-result`
(`detail: { found }`) after an anchor is
applied; `lr-highlight-activate` (`detail: { highlightId }`) when a painted CFI highlight is clicked; and
`lr-text-select` (`detail: { text, anchor, rects }`) after selection inside a chapter iframe.
Selection text is capped at 4,096 code units and selection rectangles at 1,000.

**CSS parts:** `base` (explicit `aria-busy="true"|"false"`; visible loading text is ordinary
non-live shadow content and later loading transitions use the shared document-level polite sink),
`toolbar`, `previous-button`, `next-button`, `previous-icon`, `next-icon`,
`mount`, `spinner` (the shared loading treatment), and `error` (ordinary visible text; later error transitions use the shared document-level
assertive sink), plus `anchor-live-region` (an aria-hidden, non-live shadow mirror of the latest
anchor-jump message; the spoken copy is appended to the shared document-level polite sink only
while the viewer and its composed ancestors are exposed to the accessibility tree). Search state is
exposed through `lr-search-change`; search results are not announced.

**Themeable custom properties:** `--lr-ebook-viewer-max-height` (default `none`) — maximum block
size of `[part="mount"]` before it scrolls internally; also settable via the `max-height` property,
which writes this token inline. Painted highlights read `--lr-ebook-viewer-highlight-accent-bg`,
`--lr-ebook-viewer-highlight-success-bg`, `--lr-ebook-viewer-highlight-warning-bg`,
`--lr-ebook-viewer-highlight-danger-bg` and `--lr-ebook-viewer-highlight-neutral-bg` (each falling back to the matching
shared quiet token, and neutral to `--lr-color-surface-raised`), `--lr-ebook-viewer-highlight-active-outline` (the active highlight's stroke)
and `--lr-ebook-viewer-search-match-bg`. A host with a definite height gives the reading area the
remaining height; an auto-height host keeps the `10rem` minimum. The chapter iframes epub.js creates
carry a `title` taken from `name` (or the localized region name). Changing `src` clears `location`
unless the same update assigns a new one; a reconnect keeps it.

`--lr-viewer-pager-button-hover-bg` (default `var(--lr-color-brand-quiet)`) sets the chapter
buttons' hover fill and the base for their pressed fill.

The toolbar buttons use the component-specific localized labels `ebookViewerPreviousChapter` and
`ebookViewerNextChapter` (English: “Previous chapter” / “Next chapter”), so they remain
unambiguous beside other previous/next controls and are overridable through `.strings`.

**Reparenting:** a synchronous same-task reparent (`append()` of the connected element) reloads the book,
because it destroys the chapter iframes epub.js renders into; use `moveBefore()` to keep the book and its position.

**Optional peer dependency:** install `epubjs` with `pnpm add epubjs`. The document-viewer registry
matches `application/epub+zip` and `.epub` filenames, declaring `{ anchors: ['cfi', 'text-quote'],
search: true, textSelect: true }` capabilities and forwarding `anchor`/`highlights` to the mounted
viewer. The peer loader requires the callable EPUB factory; malformed module shapes fail closed.
A granular consumer (not importing the `all.js` compatibility bundle) must also import
`@aceshooting/lyra-ui/components/viewers/ebook-viewer/ebook-viewer-register.js` once to install
this registration; without it `<lr-document-viewer>` never recognizes `.epub` files. That entry also
exports `EBOOK_VIEWER_TAG` (`'lr-ebook-viewer'`) as a stable reference to the tag it eventually
registers.

Remote resources are capped at 25 MiB; exceeding it surfaces the localized
`documentPreviewResourceTooLarge` message instead of the ebook.

Adopts the shared anchor-target contract (`highlights`, `activeHighlightId`, `scrollToAnchor()`,
events `lr-highlight-activate`/`lr-text-select`/`lr-anchor-result`): a `cfi` anchor displays
directly via `rendition.display()`; a `text-quote` anchor resolves by scanning the spine with
epub.js's own `item.find()`, since chapter content lives inside epub.js-owned iframes rather than
this component's own shadow DOM — `lr-text-select` mirrors epub.js's own `selected` event for the
same reason. `highlights` (kind `cfi`) paint via `rendition.annotations.highlight()` and are
re-applied whenever the rendition is recreated (a `src` change, or a reconnect remount), since
epub.js doesn't persist annotations across a fresh `renderTo()`.

Rejected or synchronous failures from display, previous/next navigation, search annotation, or
anchor application enter the localized error state and emit `lr-render-error`. Anchor failures
emit one `{ found: false }`, and superseded async anchor/search work cannot mutate the current book.
A book epub.js cannot open (a missing container or package document, which it reports through its
`openFailed` event without settling `ready`) likewise enters the error state instead of staying busy.
Replacing or clearing `src` cancels a pending `scrollToAnchor()` retry, which then resolves `false`
without `lr-anchor-result`; an anchor applied after a same-task `src` change never navigates the
outgoing book. A `location` assigned while the first chapter is still displaying is shown once that
display finishes.

Every serialized chapter starts with the viewer's chapter Content-Security-Policy `<meta>` (no
network access; only archived `blob:`/`data:` resources and inline styles), added after epub.js's
archive-resource substitution. A misplaced or nested `<head>`, an SVG or namespace-prefixed root, or
a manifest path that rewrites chapter markup therefore cannot displace or disable the policy.

## `lr-pptx-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Best-effort client-side PPTX viewer backed by the optional `@aiden0z/pptx-renderer` peer. A
localized fidelity notice is always visible because animations, equations, embedded objects,
and several advanced effects are not rendered.

`data: Blob | ArrayBuffer | null = null` is a property-only source for a Blob, File, or
ArrayBuffer up to 25 MiB. A supplied value takes precedence over `src` and uses the same
validation and parsing as a URL source. Clear it with `null` to resume the current URL.
The viewer copies buffer bytes when the load starts after the reactive update. Pass a Blob
to capture the bytes before then. A replacement source supersedes the pending load.
`<lr-document-viewer>` forwards its local `data` to this viewer.

`fit: LyraPptxViewerFit = 'width'` (`'width' | 'none'`) picks the scaling baseline: `'width'` fits
slides to the container width, `'none'` uses the presentation's intrinsic slide size, and any other
value behaves as `'width'`. `zoom: number = 1` multiplies that baseline and is clamped to
`0.25`–`4`; a blank or invalid value restores `1`. Neither property is reflected. Changes re-render
the mounted presentation; a zoom above `1` scrolls inside `[part="container"]`. The viewer has no
built-in zoom controls, so the application renders its own and sets `zoom`/`fit`. A renderer
without view support keeps its current scale, and a rejected view change is reported as a
recoverable `pptx-slide-render-error` diagnostic and retried by the next view change. View changes
reach the renderer one at a time and always clamped, including a `zoom` written from an `lr-load`
listener before the viewer's next update.

`showNotes: boolean = false` (attribute `show-notes`, reflected) shows the current slide's speaker
notes as plain text in `[part="notes"]` below the slides and follows slide changes. The region is
named by its visible localized label and scrolls past `--lr-pptx-viewer-notes-max-height`. A slide
without notes shows the localized `notes-empty` state; notes that cannot be read show the localized
`notes-unavailable` state, never the error state. `getSlideNotes(index?)` reads the same text
without showing it. Notes are read only when first shown or requested, as plain text from the
slide's notes body, so no markup or formatting from the presentation is rendered. Until then the
viewer keeps a reference to the opened archive bytes, released once the notes are read or the
presentation is replaced.

Presenter mode is the platform Fullscreen API on the host. Call `requestFullscreen()` from a user
gesture in your own control and gate that control on `canRequestFullscreen()`. While fullscreen, the
host lays out like `fill`, ArrowRight and ArrowLeft change slides (swapped under right-to-left
direction, as the pager mirrors), PageDown and PageUp step, Home and End jump to the first and last
slide, and Escape exits. Keys from text-editing or widget content inside slides are left alone, as
are Alt, Ctrl and Meta chords. Focus moves into the viewer when presenting starts and returns to
the previously focused element when it ends, or stays on the viewer when that element is gone. Style the presenting state with
`lr-pptx-viewer:fullscreen`. Slide navigation scrolls smoothly, or instantly under reduced motion.

```html
<button type="button" id="present">Present</button>
<lr-pptx-viewer id="deck" src="/files/deck.pptx" show-notes></lr-pptx-viewer>
<script type="module">
  const deck = document.querySelector('#deck');
  const present = document.querySelector('#present');
  present.hidden = !deck.canRequestFullscreen();
  present.addEventListener('click', () => deck.requestFullscreen().catch(() => {}));
  deck.addEventListener('lr-fullscreen-change', (event) => {
    present.textContent = event.detail.fullscreen ? 'Presenting' : 'Present';
  });
</script>
```

**Properties:** `src: string = ''`, `data: Blob | ArrayBuffer | null = null` (property only),
`zoom: number = 1`, `fit: LyraPptxViewerFit = 'width'`, `showNotes: boolean = false` (attribute
`show-notes`, reflected), `name: string = ''`, `label?: string`,
`page: number = 1` (reflected, one-based current slide), and `maxHeight: string = ''` (attribute `max-height`). Assigning
`page` while ready navigates to that slide. Omitting `label` reads back `undefined` and falls back to
`name`, then a localized default; an explicit empty string clears it. `name` is also the visible
header text, while `label` only names the region (other viewers spell the same accessible-name
override `label`; media spell their text alternative `alt`). A host
`aria-label` takes precedence over
`label` and `name`. `maxHeight` caps the scrollable `[part="container"]`; invalid CSS `max-height`
values, declaration breaks, and `url()` are ignored. `fill: boolean = false` (reflected) fills a parent with a definite block size, such as a
dialog body or a sized flex column: the host takes `block-size: 100%`, the other rows keep their
own height, and the slide `[part="container"]` takes the rest and becomes the single scroller, replacing the
`max-height` cap while set; give an auto-height parent a height, as with `lr-pdf-viewer`'s `fill`. `highlights`, `activeHighlightId`, `anchor`,
and `anchorKinds`
(`['text-quote', 'fragment', 'page']`) provide the shared text-viewer contract when the renderer
exposes DOM text. A `text-quote` anchor resolves anywhere in the deck (its `prefix`/`suffix` picking
among repeats), and a `{ kind: 'page', page }` anchor goes to that one-based slide. Lyra defines no fragment ids for slides. A fragment can
resolve only an exact DOM `id` exposed by the optional renderer in its currently mounted output;
renderer-owned ids are not a stable Lyra navigation contract. Use `page`/`goToSlide()` or a
text-quote anchor instead.

**Methods:** `goToSlide(index)` returns a promise and navigates the mounted presentation using the
renderer's zero-based index; it is a no-op until a newly assigned `src` has mounted, as is
`renderPageThumbnailToContainer()` (resolving `false`). A current renderer rejection, `AbortError` included, is contained, enters the localized error
state, emits `lr-render-error`, and does not escape as an unhandled promise rejection.
`renderPageThumbnailToContainer(page, container, options?)` renders a
one-based, width-bounded DOM/SVG slide preview and resolves to a caller-owned disposable handle (or
`false` when unavailable/invalid); it generation-checks asynchronous preview resources after they
settle. Only the latest call for a container commits or restores it: an earlier call that settles
later resolves `false` and disposes its own preview without touching the newer one.
`search(query)` searches the renderer's complete presentation model, not its windowed DOM, retains
at most 10,000 validated results, navigates the matching slide, and paints a renderer-owned node
overlay. Queries are capped at 4,096 code units and one result-validation pass at 4,000,000 code
units; a truncated pass reports `matchCountExact: false`. `searchNext()`, `searchPrevious()`, and `clearSearch()` navigate/dispose those model
results. `scrollToAnchor()` remains available for renderer output that exposes DOM text.
Search, stepping and anchors answer only for the current source: after a same-task `src`/`data`
change they resolve `0`/`false` without querying or navigating the outgoing deck, and on a detached
viewer `search()`/`searchNext()`/`searchPrevious()` resolve `0`/`false` without events.
When a focused slide button disables itself, the other one takes focus; when neither can (a
one-slide replacement deck, or a load), the viewer region takes it until focus leaves.
`getSlideNotes(index = current)` resolves the zero-based slide's speaker notes as plain text: `''`
when the slide has none, and `null` for an invalid index, before a presentation has mounted, or
when its notes cannot be read. Treat the text as untrusted content.
`canRequestFullscreen()` reports whether the Fullscreen API can present the connected viewer: the
page's own element-fullscreen support, not merely the presence of this method.
`requestFullscreen(options?)` rejects with a `NotSupportedError` `DOMException` when it cannot and
otherwise makes the platform request, which needs a user gesture. `exitFullscreen()` leaves
fullscreen when this viewer is the fullscreen element and otherwise resolves without change.

**Events:**

- `lr-load` — `detail: { slideCount }` — fired after a presentation opens.
- `lr-slide-change` carries `{ index, count }` when the active slide changes; the new "Slide X of Y"
  position is also announced politely through the shared live region (never for the initial load).
- `lr-page-change` carries `{ page, pageCount }` when `page` changes while a presentation is shown.
- `lr-page-viewer-state-change` — `detail.snapshot` is the same atomic readonly value exposed by
  `pageViewerSnapshot`: `{ identity, status, page, pageCount }`. `identity` changes at the start of
  every load so a rail can discard same-count replacement thumbnails without inferring identity
  from `src`.
- `lr-render-error` with `detail.error` when fetching/opening fails, public slide navigation rejects,
  or a post-load peer event is explicitly classified fatal.
- `lr-viewer-diagnostic` — `detail.diagnostic` is a readonly structured slide/node/search
  diagnostic with stable `code`, `severity`, `fatal`, `source`, `cause`, and correlated `page` or
  `nodeId` when valid. Recoverable events keep the mounted deck usable and do not also emit
  `lr-render-error`; fatal events enter the localized error state, destroy the adapter, and emit the
  terminal event once.
- `lr-search-change` — `detail: { query: string; matchCount: number; matchCountExact: boolean; activeIndex: number }` — fired
  whenever rendered-presentation search state changes, including canonical source reset and
  effective-locale re-evaluation.
- `lr-anchor-result` — `detail: { found: boolean }` — fired after an `anchor` assignment or
  `scrollToAnchor()` call is applied.
- `lr-text-select` — `detail: TextSelectDetail` (`{ text: string; anchor: LyraAnchor | null; rects:
DOMRect[] }`) — fired after a selection ends inside the rendered presentation.
- `lr-fullscreen-change` — `detail: { fullscreen: boolean }` — fired after the viewer becomes or
  stops being the fullscreen element, including the browser's own exit, another element taking
  fullscreen over it, and removal from the document. The removal notification reaches only
  listeners on the element itself, since it is already detached. The same name and detail as
  `lr-widget`'s notification. Bubbling, composed, and non-cancelable.

`lr-highlight-activate` is not part of this viewer's event contract: painted renderer-text
highlights are passive and cannot be activated.

The three shared text-viewer events bubble and compose and are non-cancelable.

A whitespace-only `label` or `name` is ignored for the region name; an explicit
`label=""` still clears it. The scrollable `container` becomes a named, keyboard-focusable region
while its content overflows.

**CSS parts:** `base` (the named region with explicit `aria-busy="true"|"false"`), `header`, `name`,
`notice`, `spinner`, `error`, `nav`, `previous-button`, `previous-icon`, `slide-count`,
`next-button`, `next-icon`, `container`, `notes` (with `show-notes`, the labelled notes region,
`aria-busy="true"` while notes are read), `notes-label`, `notes-text` (the current slide's notes,
line breaks kept), `notes-empty`, `notes-unavailable`, and `anchor-live-region` (an aria-hidden, non-live shadow mirror of the
latest anchor-jump message; the spoken copy is appended to the shared document-level polite sink
only while the viewer and its composed ancestors are exposed to the accessibility tree). While
loading, `spinner` shows the shared visible loading treatment; later loading and error transitions
use the shared document-level polite and assertive sinks, respectively, without adding live
semantics inside the viewer shadow. The previous/next chevrons
mirror under effective RTL direction, including inherited `dir` changes.

**Themeable custom properties:** `--lr-pptx-viewer-max-height` (default `none`) — maximum block
size of `[part="container"]` before it scrolls internally; also settable via the `max-height`
property, which writes this token inline. `--lr-pptx-viewer-notes-max-height` (default
`var(--lr-size-10rem)`) — maximum block size of `[part="notes"]` before it scrolls internally.
`--lr-viewer-pager-button-hover-bg`
(default `var(--lr-color-brand-quiet)`) sets the pager buttons' hover fill and the base for their
pressed fill.

**Optional peer dependency:** install `@aiden0z/pptx-renderer` with
`pnpm add @aiden0z/pptx-renderer`. The registry matches the official PPTX MIME type and `.pptx`
filenames, declaring `{ anchors: ['text-quote', 'fragment', 'page'], search: true, textSelect: true }`
capabilities and forwarding `anchor`/`highlights` to the mounted viewer. That forwarding preserves
the request across the registry hop; it does not create stable fragment ids in renderer output.

Importing `components/lr-pptx-viewer.js` (this component's own registration entry) loads `<lr-pptx-viewer>`'s
class module immediately. A granular consumer (not importing the `all.js` compatibility bundle) who
wants that deferred too can instead import
`@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-viewer-register.js`, which installs the
same registration lazily and exports `PPTX_VIEWER_TAG` (`'lr-pptx-viewer'`) as a stable reference to
the tag it eventually registers.

Before the renderer opens an archive, remote resources are capped at 25 MiB, the archive at 4,000
ZIP entries, measured ZIP expansion at 256 MiB, and the parsed XML parts at 1,000,000 nodes.
Exceeding any of them replaces the presentation with the localized
`documentPreviewResourceTooLarge` message. The optional peer must expose complete recommended
ZIP limits within Lyra's safety ceilings; missing, malformed, or more-permissive limits make it
unavailable and the viewer fails closed. Speaker notes read only the presentation part, slide
relationships and the referenced notes parts of that same archive, each part capped at 1 MiB and
8 MiB in total; a part beyond a cap, or malformed, leaves that slide's notes unavailable.

Initial rendering, slide navigation, and thumbnails block presentation-linked external images,
background and shape/text picture fills, audio, video, and posters. Embedded package media remains
available; linked media is omitted or replaced by a placeholder. Click-driven hyperlinks are unchanged.

The peer instance is immediately wrapped in a validated `PptxViewerAdapter`; the component observes
only readonly slide metadata, complete-model search/navigation/highlight/thumbnail capabilities and
normalized correlated events. Raw renderer DOM windowing and event payloads do not become component
state.
`PptxViewerAdapter`, `PptxViewerAdapterEvent`, `PptxTextSearchResult`, `PptxFitMode`
(`'contain' | 'none'`), and `PptxSearchHighlightHandle`/`PptxThumbnailHandle` are exported from the
granular PPTX loader module. The adapter's optional `setFitMode()`/`setZoom()` resolve `false` when
the renderer lacks view support. `goToSlide(index, scrollOptions?)` forwards `scrollOptions` to the
renderer's list scrolling; the component passes `{ behavior, block: 'center' }` with an instant
`behavior` under reduced motion. The optional `slidePaths()` returns each slide's archive part path
in index order (read from the renderer instance's `presentationData.slides[].slidePath`), or `null`
when the renderer exposes no such model; speaker notes align by those paths and otherwise by
presentation order.
The shared diagnostic
types are `LyraViewerDiagnostic`, `LyraViewerDiagnosticCode`, `LyraViewerDiagnosticSeverity`, and
`LyraViewerDiagnosticEventDetail`.

## `lr-svg-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Action backgrounds accept `--lr-svg-viewer-action-bg`, `--lr-svg-viewer-action-hover-bg` and `--lr-svg-viewer-action-active-bg`.

Fetches an SVG document, sanitizes it with the optional `dompurify` peer, and renders it inline.
The shared `passive-svg` profile (the same post-sanitization engine used for embedded viewer markup)
removes author `<style>`/`style`, SVG animation elements, and external
resource or paint-server references before insertion, preventing fetched SVG content from escaping
the viewer's paint box or starting secondary requests. Local `url(#id)` paint servers and embedded
raster data remain available. A document whose local `<use>` references (nested ones included, and
those inside patterns, markers, clips, masks or gradients that a rendered `url(#id)` or `href`
reaches) would clone more than 100,000 elements is refused with the localized
`documentPreviewResourceTooLarge` message instead of freezing the page. The same element, depth and
`<use>` ceilings apply to SVG embedded in HTML, email, DOCX and included documents.

Fitting SVG content stays centered. In a capped nonzoomable viewer, overflowing content begins
inside the body's reachable scroll range, keeping both its top and bottom available.

Adopts `DocumentAnchorTarget` (the same shared mixin `lr-pdf-viewer`/`lr-csv-viewer` use): a `region`
anchor addresses one `highlights` entry, matched by reference or by structural equality of its `rect`
(and optional `page`). Assigning `anchor` or calling `scrollToAnchor()` scrolls the matching
`[part="region-highlight"]` into view and fires `lr-anchor-result`. No other anchor kind resolves
here — a sanitized SVG document has neither pages nor extractable text to quote, which is also why
its registry entry declares `capabilities: { anchors: ['region'], search: false, textSelect: false }`.

**Properties:** `src: string = ''`, `name: string = ''`, and `maxHeight: string = ''` (attribute
`max-height`). `maxHeight` caps the scrollable body; invalid CSS `max-height` values, declaration
breaks, and `url()` are ignored. `fill: boolean = false` (reflected) fills a parent with a definite block size, such as a
dialog body or a sized flex column: the host takes `block-size: 100%`, the other rows keep their
own height, and `[part="body"]` takes the rest and becomes the single scroller, replacing the
`max-height` cap while set; give an auto-height parent a height, as with `lr-pdf-viewer`'s `fill`.
`zoomable: boolean = false` (reflected) — wraps the rendered content in an
internal `<lr-pan-zoom>`. `false` (the default) preserves the exact pre-`zoomable` DOM — an
inline thumbnail (e.g. in a chat stream) must not unexpectedly grow a focusable zoom-chrome viewport;
an inspection surface opts in. `anchor: LyraAnchor | string | null = null` (attribute: false) —
declaratively jump to an anchor (a `LyraAnchor` object, or a `highlights` entry's `id`). Assigning a
new one calls `scrollToAnchor()` and fires `lr-anchor-result`; re-assigning the identical object or
id (as a re-rendering parent template does) does nothing, so call `scrollToAnchor()` to jump to the
same anchor again. `highlights: readonly LyraHighlight[] = []` (attribute: false) —
display-only `region` highlights painted over the rendered SVG; unchanged behavior, now inherited
from `DocumentAnchorTarget` rather than declared locally. A region rectangle renders/resolves only
when `x`/`y`/`width`/`height` are finite numbers and both dimensions are nonnegative.
`activeHighlightId: string | null = null`
(attribute `active-highlight-id`) — the `highlights` entry, if any, currently treated as active
(`data-active` on its `region-highlight`). `anchorKinds: readonly LyraAnchorKind[] = ['region']`
(this viewer's supported `LyraAnchor.kind` values for the shared anchor-target contract).

**Methods:** `scrollToAnchor(target): Promise<boolean>` — scrolls the `highlights` entry matching
`target` (a `region`-kind `LyraAnchor`, matched by reference or by structural equality of
`rect`/`page`; or a `highlights[].id` string) into view, honoring `prefers-reduced-motion`. Resolves
`true` when a match was found and scrolled, `false` otherwise, and always fires `lr-anchor-result`
carrying the same boolean. Called before the SVG has finished loading it retries for up to 5s (real
timers) rather than failing immediately.

**Events:** `lr-load` carries a `null` detail and bubbles across shadow roots after the parsed document renders;
`lr-render-error` with `detail.error` when fetching or sanitizing fails.
`lr-highlight-activate` (`detail: { highlightId }`) — a region highlight was clicked or activated via
Enter/Space. `lr-anchor-result` (`detail: { found: boolean }`) — fired after an `anchor` assignment
or a `scrollToAnchor()` call is applied, whether or not a match was found. `lr-text-select` is not
part of this viewer's event contract because sanitized SVG has no extractable text-selection
contract (`textSelect: false` in its registry capabilities).

**CSS parts:** `base`, `body`, `svg`, `spinner` (ordinary loading content; later transitions use the
shared document-level polite sink), `error` (ordinary visible text; later transitions use the shared
document-level assertive sink), `anchor-live-region` (an aria-hidden, non-live shadow mirror of the
latest anchor-jump message; the spoken copy is appended to the shared document-level polite sink
only while the viewer and its composed ancestors are exposed to the accessibility tree),
`highlight-layer` (wrapper around every
rendered region highlight), `region-highlight` (one region highlight, `data-tone`, `data-active`),
`region-highlight-target` (transparent activation geometry with an independent minimum hit area;
`aria-current="true"` on the `activeHighlightId` match, `"false"` otherwise),
`highlight-actions` (non-overlapping actions used instead of on-image targets when the minimum hit
areas of two or more highlights would overlap), `region-highlight-action` (one action in that list,
carrying the same `aria-current`),
`frame-viewport`/`frame-content`/`frame-controls`/`frame-zoom-in`/`frame-zoom-out`/`frame-reset`
(forwarded from the internal `<lr-pan-zoom>` while `zoomable`).
Passive loaded SVG content owns `role="img"`. Idle, loading, and error states instead use a named
`region`, keeping their descendant state text in the accessibility tree; zoom controls or
interactive region highlights likewise use a region. The spinner always includes visible
localized loading text alongside its decorative ring, and the ring stops under reduced motion.

**Themeable custom properties:** `--lr-svg-viewer-max-height` (default `none`) — maximum block size
of `[part="body"]`; also settable via the `max-height` property, which writes this token inline.
`--lr-svg-viewer-active-border-color` (default `var(--lr-color-warning, var(--lr-color-brand))`) — the
border and outer-ring color of the `[part='region-highlight']` matching `activeHighlightId`; the
ring keeps the active region distinct from a warning-tone highlight, and the token recolors the
active region without touching the rest. It is an
inline `var()` fallback at the point of use rather than a `:host` declaration, so it can be set on
the element _or on any ancestor_: `::part(region-highlight)[data-active]` is invalid CSS — Shadow
Parts forbids an attribute selector after `::part()` — so re-pointing a shared `--lr-color-*` token,
and repainting everything else reading it, was previously the only way. Unset, it falls back to
exactly the tokens the rule used before. The tone-specific resting border and hover tint use
`--lr-svg-viewer-highlight-accent-color`, `--lr-svg-viewer-highlight-success-color`,
`--lr-svg-viewer-highlight-warning-color`, `--lr-svg-viewer-highlight-danger-color`, and
`--lr-svg-viewer-highlight-neutral-color` (defaulting respectively to the matching
brand/success/warning/danger/neutral color tokens). When overlapping hit areas switch to the
`region-highlight-action` list, those actions use the native control surface and inherited font,
wrap long labels, and outline the action matching `activeHighlightId` (which carries
`aria-current="true"`) in `--lr-svg-viewer-active-border-color`.

**Optional peer dependency:** `dompurify`.

Remote resources are capped at 25 MiB; exceeding it surfaces the localized
`documentPreviewResourceTooLarge` message instead of the graphic. Presentation attributes keep
only a single local-fragment `url(#id)`; external URLs, CSS comments and image functions such as
`image-set()` are removed. A rendered chain of references nested more than 256 deep is refused as too
large.

## `lr-html-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Fetches an HTML document, sanitizes it with the optional `dompurify` peer, and renders the safe markup
inside a bounded, scrollable body.
Its passive-document profile is network-silent and non-interactive: links, form controls, and custom
elements are unwrapped to their ordinary text/children where safe; remote navigation and resource
attributes are removed. Images load only inline base64 GIF, JPEG, PNG, or WebP data, while
same-document SVG fragment references may remain; an `<a>` itself never remains in the rendered
preview. Fetched `<slot>` and `<marquee>` elements are unwrapped to their text, image-map `<area>`
elements are removed, and `slot` and `inert` attributes are dropped, so a document can neither
project the viewer's own children nor hide its text from assistive technology.

**Properties:** `src: string = ''`, `name: string = ''`, and `maxHeight: string = ''` (attribute
`max-height`); invalid CSS
`max-height` values, declaration breaks, and `url()` are ignored. `fill: boolean = false` (reflected) fills a parent with a definite block size, such as a
dialog body or a sized flex column: the host takes `block-size: 100%`, the other rows keep their
own height, and `[part="body"]` takes the rest and becomes the single scroller, replacing the
`max-height` cap while set; give an auto-height parent a height, as with `lr-pdf-viewer`'s `fill`. A nonempty host `aria-label`
makes the host the sole named semantic owner (the host takes the `document` role through
`ElementInternals`); an explicitly empty host label keeps the shadow
`document` role with an empty name, and an absent host label falls back to `name` or the localized
label. `highlights`, `activeHighlightId`, `anchor`, and
`anchorKinds` (`['text-quote', 'fragment']`) provide the shared text-viewer contract.

The viewer body becomes a keyboard scroll region named by the localized `scrollerLabel`
("Scrollable content") while its content exceeds its allocation, so it never repeats the viewer's
own name. It leaves the tab order when the content fits.

**Methods:** `search(query)`, `searchNext()`, `searchPrevious()`, `clearSearch()`, and
`scrollToAnchor()` operate on sanitized HTML text and emit the shared search/anchor events.

**Events:**

- `lr-load` bubbles across shadow roots after a successfully parsed document renders. Its detail is `null`.
- `lr-render-error` with `detail.error` when fetching or sanitizing fails.
- `lr-search-change` — `detail: { query: string; matchCount: number; matchCountExact: boolean; activeIndex: number }` — fired
  whenever rendered-document search state changes.
- `lr-anchor-result` — `detail: { found: boolean }` — fired after an `anchor` assignment or
  `scrollToAnchor()` call is applied.
- `lr-text-select` — `detail: TextSelectDetail` (`{ text: string; anchor: LyraAnchor | null; rects:
DOMRect[] }`) — fired after a selection ends inside the rendered document.

`lr-highlight-activate` is not part of this viewer's event contract: painted sanitized-text
highlights are passive and cannot be activated.

The three shared text-viewer events bubble and compose and are non-cancelable.

**CSS parts:** `base`, `body`, `html`, `spinner`, `error`, and `anchor-live-region` (an aria-hidden,
non-live shadow mirror of the latest anchor-jump message; the spoken copy is appended to the shared
document-level polite sink only while the viewer and its composed ancestors are exposed to the
accessibility tree).

**Themeable custom properties:** `--lr-html-viewer-max-height` (default `none`) — maximum block size
of `[part="body"]`; also settable via the `max-height` property, which writes this token inline.

**Optional peer dependency:** `dompurify`. The registry matches `text/html` and `.htm`/`.html`
filenames, declaring `{ anchors: ['text-quote', 'fragment'], search: true, textSelect: true }`
capabilities and forwarding `anchor`/`highlights` onto the created element, so a deep link opened
through `<lr-document-viewer>` survives the registry hop.

Remote resources are capped at 25 MiB; exceeding it surfaces the localized
`documentPreviewResourceTooLarge` message instead of the document.

## `lr-dataset-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Set `--lr-dataset-viewer-bg`, `--lr-dataset-viewer-border` and `--lr-dataset-viewer-radius` on the frame. `--lr-dataset-viewer-header-row-bg` sets the column heading background.

Fetches tab-, pipe-, or delimiter-separated text, or reads a host-owned `dataSource`, and renders a
virtualized, accessible table (a `role="table"` container with a sticky `role="row"` header, composed with `<lr-virtual-list
item-role="row">` for the body) using the optional `papaparse` peer. The document registry matches
`.tsv`, `.psv`, and `.dat` filenames.

With the default `scroll-mode="self"`, the capped `body` becomes a named keyboard scroll region
(named by the localized `datasetViewerLabel`, "Dataset", so it never repeats the region's `name`)
while its rows exceed the cap, and adds no tab stop
otherwise.

Adopts `DocumentAnchorTarget`: a `cell-range` anchor addresses the raw file grid, 1-based, with the
header row always occupying row 1 (this component always parses with a header row, so the first row
is never part of the virtualized body); `scrollToAnchor()` scrolls the addressed row into view via
the virtualized list's `active-item-id`. `highlights` paint as a `part="cell-highlight"` cell wrapping a
focusable `part="cell-highlight-action"` native button, keeping the ARIA table tree intact. A jump
whose document is replaced by a concurrent `src`, `table`, or `dataSource` reassignment mid-flight reports `found: false`
rather than a phantom success, and a header-row target scrolls with the same
`prefers-reduced-motion`-gated smooth behavior every other row uses.

**Properties:** `src: string = ''`, `name: string = ''`, `maxHeight: string = ''` (attribute
`max-height`), and `scrollMode: DatasetViewerScrollMode = 'self'` (attribute `scroll-mode`,
reflected). Invalid CSS `max-height` values, declaration breaks, and `url()` are ignored.
`scrollMode='self'` preserves contained horizontal scrolling and applies `maxHeight`.
`scrollMode='page'` removes intervening scroll containers and the height cap, so a populated table's
sticky header follows the page scrollport while rows continue below it, windowed against the
page's own (window) scroll. The border and rounded
header corners remain; a wide dataset can overflow its host in page mode.
Unsupported attribute and untyped property values normalize to `'self'`.
`[part='table']` is named by `name` plus the localized row count, or by the localized row count
alone; it never copies the host's `aria-label`. A non-empty host `aria-label` makes the host itself
the viewer's region; otherwise `name` (or an explicitly empty host label) names a persistent
`role="region"` landmark on `[part='base']` in _every_ fetch state — idle, loading, empty, error, loaded — so a landmark-navigating screen-reader user reaches the
viewer before it has any rows, not only after a successful non-empty load. With neither set,
`[part='base']` stays a plain wrapper rather than an unnamed region. The outer region carries the
plain display name while the inner `[part='table']` keeps the richer row-count caption; the two are
complementary, matching `lr-csv-viewer`/`lr-archive-viewer`'s base-vs-content split.
`anchorKinds: readonly LyraAnchorKind[] = ['cell-range']` (this viewer's supported `LyraAnchor.kind`
values for the shared anchor-target contract).

Input properties and legacy limits:

- `maxRows: number = 10000` (attribute `max-rows`) — data rows, excluding the separate header;
  effective range 1–100,000.
- `maxColumns: number = 1000` (attribute `max-columns`) — fields; effective range 1–10,000.
- `maxBytes: number = 26214400` (attribute `max-bytes`) — source bytes, default 25 MiB;
  effective range 1–262,144,000 bytes (250 MiB).
- `table: DatasetTable | undefined` (property only, default `undefined`) — an already parsed
  `{ fields: string[]; rows: Record<string, string>[] }` table, with the header in `fields` rather
  than in `rows`. Field names must be unique strings. Runtime scalar cell values are normalized to
  strings, with `null` and `undefined` becoming empty text.

- `dataSource: DatasetViewerSource | undefined` (property only, default `undefined`) — a host-owned
  logical source, described below; `DatasetViewerSource = LyraTabularSource`.

Limits truncate finite fractions and clamp to their effective ranges; non-finite inputs use the
stated defaults. Set limits before assigning `table`. In-memory input bypasses fetching and
PapaParse, takes precedence over `src` even when empty, and setting it to `undefined` restores
the configured URL source. Admission reads own data properties, rejecting accessors in those
fields without invoking them, and accepts only string, number, boolean, `null` or `undefined`
cells. The table, rows and records are frozen snapshots. Reassigning the accepted caller object or
getter snapshot is a no-op while effective limits are unchanged; replace the outer table after
caller mutation. Limit changes revalidate the current snapshot. Byte admission counts the UTF-8
text of cells and field names; the independent 1,000,000-cell budget includes the header.
Malformed or over-limit input displays a localized error and emits `lr-render-error`.

**Host-owned source input:** A defined `dataSource` takes precedence over `table` and `src`,
bypassing file fetching and parsing. Invalid defined sources show a localized error and emit
`lr-render-error`; they do not fall back to legacy input. Setting `dataSource = undefined` cancels
source work and restores the current `table` or URL input, loading it again because the source
replaced the loaded document. Source pages never overwrite the
legacy `table` getter. The source remains host-owned by identity rather than being cloned. After
changing its data or revision, reassign it (the same identity is accepted) or call the viewer's
unnamed `requestUpdate()`. Source replacement, refresh and locale changes invalidate stale reads,
search results and navigation. Unrelated presentation updates reuse source data.

The source supplies `revision`, full logical body `rowCount`, `columnCount` and `columnAt(index)`
returning `{ key, label }`, plus either synchronous scalar `cellAt(row, column)` or asynchronous
`readCells(request)`. Requests carry revision, locale, an `AbortSignal`, and an absolute zero-based
rectangle; return exactly its requested rows and columns. Accepted cells are strings, finite
numbers, booleans, `null` or `undefined`, with nullish values displaying empty text.
Logical body rows are not truncated by `maxRows` or materialized as a complete array. Each active
source's `columnCount` must fit `maxColumns` (default 1,000, effective hard maximum 10,000); an
oversized column count is an error. Reads remain bounded to at most 500 rows, 100 columns and
10,000 cells per rectangle, with two retained rectangles. Each scalar's display text and each
column key/label is limited to 65,536 UTF-16 units. Retained cell and column metadata text shares a
2,000,000-unit ceiling.
Malformed or oversized replies fail visibly instead of silently clipping source values.

Only source mode uses fixed row boxes and matching virtual-list row geometry, both resolved live
from `--lr-size-3rem` (3rem, or 48px at a 16px root font). Oversized cell display stays within that
row box without changing the source scalar. Legacy file and in-memory rows keep their automatic
heights. Column windows retain absolute `aria-colindex` values; anchors still use one-based display
coordinates and can reveal unloaded rows and offscreen columns.
Source column labels always occupy display row 1; hit `row: -1` addresses those labels and body
row `0` appears at display row 2. The same mapping applies in both `scrollMode` values.

In source mode, `search(query)` delegates to the source's global search capability rather than
scanning loaded rectangles or an admitted prefix. The viewer requests at most 1,000 hits and keeps
`matchCount` equal to retained, cursor-addressable hits. A larger known provider total does not
replace that count; `matchCountExact` is true only for exhaustive, fully retained results. Without
that capability, a nonempty query returns 0 with `matchCountExact: false` and `part="search-status"`
shows the localized `sourceSearchUnavailable` message. This adds no local search toolbar or event
fields. `searchNext()`/`searchPrevious()` report whether the target was actually revealed;
`clearSearch()` cancels pending search and dependent navigation.
`LyraTabularHit` coordinates use zero-based body `row` (or -1 for labels) and zero-based `column`.

`DatasetViewerSource` is available from the component entry and package root. The component entry also
re-exports `LyraSourceCell`, `LyraTabularColumn`, `LyraTabularHit`, `LyraTabularReadRequest`,
`LyraSourceSearchRequest` and `LyraSourceSearchResult`. Shared contracts can be imported with
`import type` from `@aceshooting/lyra-ui/data-sources.js`.

Both body rows and columns are windowed. Header and body share the visible column window, with
`aria-colindex` retaining each cell's full-grid position. Search and anchors reveal offscreen
columns before navigating; admitted row/column counts and raw-grid anchor coordinates remain
complete. This also applies to the page scroll mode.

**Methods:** With `dataSource` undefined, `search(query)` resolves the match count via a
case-insensitive substring search over header fields followed by every body cell's raw string
value, ordered row then column (empty/whitespace query behaves like
`clearSearch()`); `searchNext()`/`searchPrevious()` advance/step back through matches (wrapping,
resolving `false` when there are none); `clearSearch()` clears the query, matches, and cursor. A
newer jump from search navigation, `scrollToAnchor()` or `clearSearch()` supersedes one still
resolving. When a limit change or a disconnect drops the loaded table, its matches drop with it and
the query runs again after the next load.

**Events:** `lr-load` carries a `null` detail and bubbles across shadow roots after the parsed document renders;
`lr-render-error` with `detail.error` when fetching, parsing, in-memory admission, or
data-source validation/read/search fails.
`lr-viewer-diagnostic` reports up to 100 recoverable PapaParse errors in one
`detail.diagnostic` (`code: 'delimited-parse-diagnostic'`, `source: 'papaparse'`,
`severity: 'warning'`, `fatal: false`, `cause: errors`) while the partial table remains rendered.
Exceeding that diagnostic budget is a resource-limit error. Valid single-column files do not
generate an undetectable-delimiter diagnostic. Delimiter detection examines at most the first
10 rows within the first MiB of text, so a single oversized row cannot force a full scan per
candidate delimiter.
`lr-highlight-activate` (`detail: { highlightId }`) — a `highlights` cell was clicked or activated via
Enter/Space. `lr-anchor-result` (`detail: { found }`) — fired after an `anchor` assignment or a
`scrollToAnchor()` call. `lr-search-change` (`detail: { query, matchCount, matchCountExact, activeIndex }`) — from
search/navigation/clear, canonical source reset, and effective-locale re-evaluation. `lr-text-select` is not part of this
grid viewer's event contract; its registry capabilities advertise `textSelect: false`.

**CSS parts:** `base` (a persistent `role="region"` named by the host `aria-label` or `name`, in
every fetch state), `body`, `table`, `header-row`, `header-cell`, `data-row`, `cell`,
`cell-highlight` (a `role="cell"` covered by a `highlights` entry; wraps the action button),
`cell-highlight-action` (the native button filling a highlighted cell — focusable, emits
`lr-highlight-activate` on click or Enter/Space; its complete accessible name uses the localized
`cellHighlightWithLabel` message with independent `{value}` and `{label}` placeholders), `spinner`,
`error`, `search-status` (global source-search unavailable notice), and `anchor-live-region` (an aria-hidden, non-live shadow mirror of the latest anchor-jump
message; the spoken copy is appended to the shared document-level polite sink only while the viewer
and its composed ancestors are exposed to the accessibility tree). `data-row`, `cell`,
`cell-highlight` and `cell-highlight-action` render inside the internal `<lr-virtual-list>` and are
forwarded via `exportparts`, so `lr-dataset-viewer::part(cell)` reaches them from a consumer
stylesheet.

**Exports:** `DatasetTable` is `{ fields: string[]; rows: Record<string, string>[] }`;
`DatasetViewerScrollMode` is `'self' | 'page'`.

**Themeable custom properties:** `--lr-dataset-viewer-max-height` (default `var(--lr-size-20rem)`) — maximum block
size of `[part="body"]`; also settable via the `max-height` property, which writes this token inline.
Page scroll mode deliberately ignores this cap.
`--lr-dataset-viewer-sticky-header-offset` (default `0`) — distance the sticky header row pins below the
top edge of the page scrollport under `scroll-mode="page"`, such as the height of an app shell's own sticky
top bar; ignored in `self` mode, where the header pins at the top of the viewer's own scrolling body.
`--lr-dataset-viewer-highlight-color` (default `var(--lr-color-brand)`) — the outline color of a
`cell-highlight` cell. The cell matching `activeHighlightId` receives a private warning-color
default because a `[data-active]` selector can't be chained onto the `::part(cell-highlight)` the
cell reaches this component's stylesheet through. An inherited or direct public value remains
authoritative across that boundary.
`--lr-dataset-viewer-header-row-bg` (default `var(--lr-color-brand-quiet)`) — background of the
sticky header row, independent of the highlight outline above.

**Optional peer dependency:** `papaparse`.

Remote resources use `maxBytes`. By default, a quote-aware scan stops before PapaParse at 10,000
data rows and 1,000 fields in any row; `maxRows` and `maxColumns` configure those limits. The
1,000,000 aggregate-cell ceiling (including the header) and 100-parser-diagnostic budget remain
independent. Streaming record callbacks enforce the same ceilings again. Exceeding a ceiling
surfaces the localized `documentPreviewResourceTooLarge` message instead of a partial table.
The fetched-text path yields between dialect detection, structural admission and materialization;
each parse pass remains synchronous.

**Pointer-state tokens:** `--lr-dataset-viewer-cell-action-hover-bg` (default `var(--lr-color-brand-quiet)`), `--lr-dataset-viewer-cell-action-active-bg`.

## `lr-contact-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

`maxContacts` (attribute `max-contacts`) limits the number of contacts admitted per document (default 250, maximum 2,500). Changing it reloads the current source.

Fetches a vCard document and renders one accessible card per contact. The document registry matches
`.vcf` filenames and the `FN`, `ORG`, `TEL`, `EMAIL`, and `ADR` fields are displayed. `N` is parsed
but never rendered — the card's heading uses `FN` (falling back to a localized "unnamed contact"
label when `FN` is absent).

Remote resources are capped at 25 MiB; exceeding it surfaces the localized
`documentPreviewResourceTooLarge` message instead of the contacts. The viewer applies `max-contacts` and a 2 MiB ceiling on rendered contact text. Search and text-quote anchors cover every accepted contact.

**Properties:** `src: string = ''`, `name: string = ''`,
`headingLevel: LyraHeadingLevel = '3'` (attribute `heading-level`, reflected) — `1`–`6` expose every
rendered contact name at that semantic level, invalid untyped values retain level 3, and `none`
keeps the names visual-only — and `maxHeight: string = ''` (attribute `max-height`); invalid CSS
`max-height` values, declaration breaks, and `url()` are ignored. A host `aria-label` takes
precedence over `name` by attribute presence, including an explicitly empty value. `highlights`,
`activeHighlightId`, `anchor`, and
`anchorKinds` (`['text-quote', 'fragment']`) provide the shared text-viewer contract. Fragment
resolution is an exact DOM `id` lookup, but generated contact cards define no fragment ids, so a
fragment jump reports `found: false`. Use a text-quote anchor for contact content.

The viewer body becomes a keyboard scroll region named by the localized `scrollerLabel`
("Scrollable content") while its content exceeds its allocation, so it never repeats the viewer's
own name. It leaves the tab order when the content fits.

**Methods:** `search(query)`, `searchNext()`, `searchPrevious()`, `clearSearch()`, and
`scrollToAnchor()` operate on rendered contact text and emit the shared search/anchor events.

**Events:**

- `lr-load` bubbles across shadow roots after a successfully parsed document renders. Its detail is `null`.
- `lr-render-error` with `detail.error` when fetching or parsing fails.
- `lr-search-change` — `detail: { query: string; matchCount: number; matchCountExact: boolean; activeIndex: number }` — fired
  whenever rendered-contact search state changes.
- `lr-anchor-result` — `detail: { found: boolean }` — fired after an `anchor` assignment or
  `scrollToAnchor()` call is applied.
- `lr-text-select` — `detail: TextSelectDetail` (`{ text: string; anchor: LyraAnchor | null; rects:
DOMRect[] }`) — fired after a selection ends inside the rendered contacts.

`lr-highlight-activate` is not part of this viewer's event contract: painted contact-text
highlights are passive and cannot be activated.

The three shared text-viewer events bubble and compose and are non-cancelable.

**CSS parts:** `base`, `body`, `contact`, `contact-name`, `contact-org`, `contact-tel`,
`contact-email`, `contact-adr`, `spinner`, `error`, and `anchor-live-region` (an aria-hidden,
non-live shadow mirror of the latest anchor-jump message; the spoken copy is appended to the shared
document-level polite sink only while the viewer and its composed ancestors are exposed to the
accessibility tree).

**Themeable custom properties:** `--lr-contact-viewer-max-height` (default `none`) — maximum block
size of `[part="body"]`; also settable via the `max-height` property, which writes this token inline.

**Exports:** `parseVCards(text, maxContactsOrOptions?)` and the `ParseVCardsOptions`, `VCardName`,
`VCardTypedValue`, `VCardAddress`, and `VCardContact` types. The parser accepts vCard 2.1/3.0/4.0,
line folding, 2.1 bare types, quoted parameters and quoted-printable charset values. Its numeric
limit is floored and clamped to `0…250`; malformed framing/profiles/parameters fail closed, while an
actually empty document returns no contacts.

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

**Properties:** `src: string = ''` and `name: string = ''`. `page: number = 1` is the one-based
current page and
`zoom: number = 1` is clamped to `0.25`–`4`. `maxHeight: string = ''` (attribute `max-height`) is a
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
- `lr-annotation-create` — cancelable request to add `detail.annotation`; `detail: { annotation,
  source, image? }`. See Annotations and AcroForm fields below.
- `lr-annotation-update` — cancelable request to replace `detail.previous` with `detail.annotation`.
- `lr-annotation-delete` — cancelable request to remove `detail.annotation`.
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
of one page (per-page LRU-cached, 64 pages), rejecting on no loaded document or an out-of-range page.
Until a newly assigned `src` has loaded, the previous document answers none of `getPageText()`,
`goToPage()`, `getOutline()`, `renderPageThumbnail()`, `search()` or anchors: from the moment a
`src`/`data`/`workerSrc` is assigned (even in the same task), and also when it is assigned while
that work awaits, they resolve `[]`/`false`/`0` instead of answering for the retired document.
`pageViewerSnapshot` is a synchronously readable readonly lifecycle/page/count snapshot for page
rails and other late subscribers. `renderPageThumbnail(page, canvas, options?)` renders `page` into a caller-owned `canvas` at
`options.width` CSS px (default 96), devicePixelRatio-aware, resolving `false` when not ready or out
of range. `goToPage(page)` scrolls the virtualized list to `page`, resolving `true` once mounted (or
`false` for an out-of-range value, without changing `page`). `getOutline()` resolves the document's
table of contents as `PdfOutlineItem[]` (`{ title, page?, children? }`), `[]` when there is none;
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
combinator after `::part()` never matches; all four controls are borderless text buttons),
`page-indicator`, `zoom-indicator`, `pages`, `page`, `page-canvas`
(the canvas one page's content is painted onto), `text-layer`, `text-span` (one generated text run
inside a page's text layer — PDF.js creates these imperatively, and they carry the part so a rule can
reach them without a descendant combinator), `search-match` (a `<mark>` painted into a mounted page's
text layer around one search match), `search-match-active` (the currently active match, also carries
`search-match`), `page-error` (names the failed page with `pdfViewerPageFailed`, announced politely
once per page and document), `page-error-visible`, `spinner`, `error`, and `anchor-live-region` (an
aria-hidden, non-live shadow mirror of the latest anchor-jump message; the spoken copy is appended
to the shared document-level polite sink only while the viewer and its composed ancestors are
exposed to the accessibility tree). The annotation and form parts are `annotation-toolbar`,
`annotation-tool`, `annotation-tool-pressed`, `comment-editor`, `annotation-error`,
`annotation-layer`, `annotation-highlight`, `annotation-ink`, `annotation-rect`, `annotation-note`,
`annotation-signature`, `annotation-active`, `annotation-targets`, `annotation`,
`annotation-surface`, `annotation-draft`, `annotation-marker`, `form-layer`, `form-field` (with
`form-field-text`, `form-field-checkbox`, `form-field-radio`, `form-field-choice` or
`form-field-signature`) and `form-limit`; see Annotations and AcroForm fields below. Search painting is best-effort: a page outside the virtualized
render window is skipped and repainted once its text layer mounts, and a match spanning a text-layer
span boundary that `Range.surroundContents()` can't wrap stays unpainted (still reachable via
`searchNext()`). While loading, `spinner` shows the shared visible loading treatment; later
loading and error transitions use the shared document-level polite and assertive sinks,
respectively, without adding live semantics inside the viewer shadow.

**Known capability boundaries** — deliberate, not defects, and stated here so they need not be
rediscovered: text search and `LyraAnchor` text-quote resolution match **exact** text only, after
whitespace and soft-hyphen normalization, with no fuzzy or approximate mode. Non-Latin
cMap-encoded fonts get no special handling beyond whatever the `pdfjs-dist` peer resolves on its
own — no `cMapUrl`/`cMapPacked` is configured. A scanned or image-only PDF has no text layer at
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
`var(--lr-color-warning-quiet)`) and `--lr-pdf-viewer-search-match-active-bg` (default
`var(--lr-color-warning)`) retint the painted `search-match`/`search-match-active` marks without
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
`documentPreviewResourceTooLarge` message.

Anchor navigation is generation-guarded: a newer anchor, document replacement, or disconnect
prevents stale page/text/region work from scrolling or reporting success.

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
Assignment stores a validated, deeply frozen copy and fires nothing; it keeps the first 1,000 valid
entries with unique ids and announces a localized notice for dropped ones. Reassigning the same
array, or the getter's value, is a no-op.

Every user change dispatches a cancelable request: `lr-annotation-create`, `lr-annotation-update`
(a comment edit) or `lr-annotation-delete`, with `detail: { annotation, previous?, source, image? }`.
`source` is `user`, `undo` or `redo`; `image` is a new signature's PNG data URL. Unless a listener
calls `preventDefault()` or assigns `annotations` while handling it, the viewer commits a new frozen
array (the host's array is never mutated) and fires
`lr-annotation-change` with `{ annotations, action, annotation, source }`. To own the data, prevent
the request and save against the application's selected document record. When the save finishes,
update that record and refresh the viewer if it still displays it:

```ts
viewer.addEventListener('lr-annotation-create', async (event) => {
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
placing it creates a `signature` annotation through `lr-annotation-create`. The result is an image of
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

## `lr-spreadsheet-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Replacing a workbook or switching data sources opens the first sheet. Writing `src` while `workbook` or `dataSource` supersedes it neither reloads nor changes the open sheet. A cell range without a sheet name uses the active sheet. A sheet with a blank name is labelled by its position on its tab and by the localized viewer name on its table.

Set `--lr-spreadsheet-viewer-bg`, `--lr-spreadsheet-viewer-border` and `--lr-spreadsheet-viewer-radius` on the frame. `--lr-spreadsheet-viewer-header-row-bg` sets the column heading background.

Setting `scrollMode` to `page` (attribute `scroll-mode="page"`) lets the page scroll both axes, keeps the header sticky and ignores `max-height`. The default `self` uses the viewer’s own scrollport.

Fetches `.xlsx` and `.xls` workbooks with the optional `xlsx` (SheetJS) peer, falling back to a
built-in `.xlsx` reader on the optional `fflate` and `saxes` peers when SheetJS cannot load, or reads
a host-owned `dataSource`. Multiple worksheets render through a `<lr-tab-group>` switcher, and body rows use `<lr-virtual-list>`.

Adopts `DocumentAnchorTarget`: a `cell-range` anchor addresses one sheet's raw grid, 1-based, with
its header row included, resolving the target sheet from the anchor's own `sheet` field (falling
back to a `Sheet!`-prefixed `range`, then the active sheet); `scrollToAnchor()` switches
`<lr-tab-group>`'s active tab first when needed, then scrolls the addressed row/column into view.
`highlights` paint as a focusable `part="cell-highlight"`. A jump whose workbook is replaced by a
concurrent `src`, `workbook`, or `dataSource` reassignment mid-flight reports `found: false` rather than a phantom success —
matching `lr-csv-viewer`/`lr-dataset-viewer` (it wrongly reported `found: true` before 9.0.0).

**Properties:** `src: string = ''` and `name: string = ''`. `maxHeight: string = ''` (attribute
`max-height`) is a CSS length that caps the scrollable body — setting it writes
`--lr-spreadsheet-viewer-max-height` inline on `[part="base"]`; invalid CSS `max-height` values are
ignored. `fill: boolean = false` (reflected) fills a parent with a definite block size, such as a
dialog body or a sized flex column: the host takes `block-size: 100%`, the other rows keep their
own height, and `[part="body"]` takes the rest and becomes the single scroller, replacing the
`max-height` cap while set (ignored under `scroll-mode="page"`); both single-sheet and tabbed workbooks grow their virtualized row list into that allocation without mounting every row. Give an auto-height parent a height, as with `lr-pdf-viewer`'s `fill`. `anchorKinds: readonly LyraAnchorKind[] = ['cell-range']` (this viewer's supported
`LyraAnchor.kind` values for the shared anchor-target contract). The shared anchor-target inputs
`anchor: LyraAnchor | null`, `highlights: LyraHighlight[]` and `activeHighlightId: string | null`
are inherited from `DocumentAnchorTarget`.

Input properties and legacy limits:

- `maxRows: number = 10000` (attribute `max-rows`) — rows per sheet, including its header;
  effective range 1–100,000. For fetched ZIP workbooks, this also bounds the total row elements
  encountered across inspected archive parts before SheetJS parsing; a part encoded as UTF-16 is
  refused because it cannot be measured that way.
- `maxColumns: number = 1000` (attribute `max-columns`) — columns per sheet;
  effective range 1–10,000.
- `maxBytes: number = 26214400` (attribute `max-bytes`) — source bytes, default 25 MiB;
  effective range 1–262,144,000 bytes (250 MiB).
- `workbook: SpreadsheetViewerWorkbook | undefined` (property only, default `undefined`) —
  `{ sheets: { name: string; rows: unknown[][] }[] }`. Each grid includes its header row and
  accepts string, number, boolean, `null` or `undefined` cells.

- `dataSource: SpreadsheetViewerSource | undefined` (property only, default `undefined`) — a host-owned
  logical source, described below; `SpreadsheetViewerSource = LyraWorkbookSource`.

Limits truncate finite fractions and clamp to their effective ranges; non-finite inputs use the
stated defaults. Set limits before assigning `workbook`. In-memory input bypasses fetching and
SheetJS, takes precedence over `src` even when empty, and setting it to `undefined` restores the
configured URL source. Admission reads own data properties and rejects accessors in those fields
without invoking them. The workbook, sheet records and row arrays are frozen snapshots.
Reassigning the accepted caller object or getter snapshot is a no-op while effective limits are
unchanged; replace the outer workbook after caller mutation. Limit changes revalidate the current
snapshot. Byte admission counts UTF-8 cell text and sheet names, with nullish cells contributing
empty text. Workbooks remain bounded to 256 sheets and 1,000,000 aggregate cells, counting headers.
Malformed or over-limit input displays a localized error and emits `lr-render-error`.

**Host-owned source input:** A defined `dataSource` takes precedence over `workbook` and `src`,
bypassing file fetching and parsing. Invalid defined sources show a localized error and emit
`lr-render-error`; they do not fall back to legacy input. Setting `dataSource = undefined` cancels
source work and restores the current `workbook` or URL input. Source pages never overwrite the
legacy `workbook` getter. The source remains host-owned by identity rather than being cloned. After
changing its data or revision, reassign it (the same identity is accepted) or call the viewer's
unnamed `requestUpdate()`. Source replacement, refresh and locale changes invalidate stale reads,
search results and navigation. Unrelated presentation updates reuse source data.

The source supplies a `revision` and at most 256 sheet descriptors with unique nonempty `key`
and `name` values and a `data: LyraTabularSource` for each sheet. Sheet keys and names are each
limited to 65,536 UTF-16 units. Each descriptor's fields are read once per binding; a `sheets`
value that is not an array is invalid input (`documentPreviewFailedToLoad`), not a resource limit.
A whitespace-only sheet name shows its one-based position on its tab, and its table takes the
viewer's label, as in the in-memory workbook. Each sheet exposes full logical
body `rowCount`, `columnCount`, separate `columnAt(index)` labels, and either scalar `cellAt` or
asynchronous rectangular `readCells`. Only the active sheet's cells are read for viewport
rendering. Read requests carry revision, locale and an `AbortSignal`; replies must match the
requested rectangle. Cells are strings, finite numbers, booleans, `null` or `undefined`, with
nullish values displaying empty text.
Logical body rows are not truncated by `maxRows` or materialized as a complete array. Each active
source's `columnCount` must fit `maxColumns` (default 1,000, effective hard maximum 10,000); an
oversized column count is an error. Reads remain bounded to at most 500 rows, 100 columns and
10,000 cells per rectangle, with two retained rectangles. Each scalar's display text and each
column key/label is limited to 65,536 UTF-16 units. Retained cell and column metadata text shares a
2,000,000-unit ceiling.
Malformed or oversized replies fail visibly instead of silently clipping source values.

Only source mode uses fixed row boxes and matching virtual-list row geometry, both resolved live
from `--lr-size-3rem` (3rem, or 48px at a 16px root font). Oversized cell display stays within that
row box without changing the source scalar. Legacy file and in-memory rows keep their automatic
heights. Column windows retain absolute `aria-colindex` values; anchors still use one-based display
coordinates and can reveal unloaded rows and offscreen columns.
Source column labels always occupy display row 1; hit `row: -1` addresses those labels and body
row `0` appears at display row 2. Source search hits use stable `sheetKey` values; existing anchors
continue to use sheet names in `sheet` or a `Sheet!` range prefix. There is no headerless source
option.

In source mode, `search(query)` delegates to the source's global search capability rather than
scanning loaded rectangles or an admitted prefix. The viewer requests at most 1,000 hits and keeps
`matchCount` equal to retained, cursor-addressable hits. A larger known provider total does not
replace that count; `matchCountExact` is true only for exhaustive, fully retained results. Without
that capability, a nonempty query returns 0 with `matchCountExact: false` and `part="search-status"`
shows the localized `sourceSearchUnavailable` message. This adds no local search toolbar or event
fields. `searchNext()`/`searchPrevious()` report whether the target was actually revealed;
`clearSearch()` cancels pending search and dependent navigation.
Global search comes from `LyraWorkbookSource.search`, not a fanout over sheet search callbacks;
its `LyraWorkbookHit` records include `sheetKey`, zero-based body `row` (or -1 for labels), and
zero-based `column`.

`SpreadsheetViewerSource` is available from the component entry and package root. The component entry also
re-exports `LyraSourceCell`, `LyraTabularColumn`, `LyraTabularHit`, `LyraTabularReadRequest`,
`LyraSourceSearchRequest` and `LyraSourceSearchResult` plus `LyraWorkbookHit`. Shared contracts can be imported with
`import type` from `@aceshooting/lyra-ui/data-sources.js`.

Body rows and columns are windowed, with the header using the same column window and
`aria-colindex` preserving full-sheet positions. Search and anchors switch sheets and reveal
offscreen columns before navigating. Public counts and raw-grid coordinates still describe the
complete admitted sheet.

**Exports:** `SpreadsheetViewerWorkbook` is the exact workbook type above, available from the
component entry and as a type export from the package root. Its declared arrays are mutable types;
the viewer's admitted runtime snapshot is frozen.

**Methods:** With `dataSource` undefined, `search(query)` resolves the match count across every
sheet's stringified cell values,
ordered sheet then row then column, switching tabs as navigation crosses sheets (empty/whitespace
query behaves like `clearSearch()`); `searchNext()`/`searchPrevious()` advance/step back through
matches (wrapping, resolving `false` when there are none); `clearSearch()` clears the query,
matches, and active match index (this grid paints no search marks). A newer jump from search
navigation, `scrollToAnchor()`, or a sheet tab supersedes one still resolving, which then resolves
`false`. `scrollToAnchor(target): Promise<boolean>` jumps to a `cell-range` anchor or a
`highlights` entry by id.

**Events:** `lr-load` carries a `null` detail and bubbles across shadow roots after the parsed document renders;
`lr-render-error` with `detail.error` when fetching, parsing, in-memory admission, or
data-source validation/read/search fails.
`lr-highlight-activate` (`detail: { highlightId }`) — a `highlights` cell was clicked or activated via
Enter/Space. `lr-anchor-result` (`detail: { found }`) — fired after an `anchor` assignment or a
`scrollToAnchor()` call. `lr-search-change` (`detail: { query, matchCount, matchCountExact, activeIndex }`) — from
search/navigation/clear, canonical source reset, and effective-locale re-evaluation. `lr-text-select` is not part of this
grid viewer's event contract; its registry capabilities advertise `textSelect: false`.

**CSS parts:** `base`, `body` (the scrollable wrapper around the fetched-state content, capped by
`max-height`), `tabs`, `sheet`, `header-row`, `data-row`, `cell`, `cell-highlight` (a
structural cell covered by a `highlights` entry), `cell-highlight-action` (the native button
filling a highlighted cell; focusable and emits `lr-highlight-activate`; its complete accessible
name uses the localized `cellHighlightWithLabel` message with independent `{value}` and `{label}`
placeholders), `rows`, `spinner`, `error`, `search-status` (global source-search unavailable notice), and `anchor-live-region` (an aria-hidden, non-live shadow
mirror of the latest anchor-jump message; the spoken copy is appended to the shared document-level
polite sink only while the viewer and its composed ancestors are exposed to the accessibility tree).
`data-row`, `cell`, `cell-highlight`, and `cell-highlight-action` are rendered inside the internal
`<lr-virtual-list>` and forwarded via
`exportparts`, so `lr-spreadsheet-viewer::part(cell)` reaches them from a consumer stylesheet.
For file and workbook input the spinner always includes visible localized loading text alongside
its decorative ring; the text remains understandable without CSS or animation and the ring stops
under reduced motion. A `dataSource` loading notice is the same localized text without a ring.

**Themeable custom properties:** `--lr-spreadsheet-viewer-highlight-color` (default
`var(--lr-color-brand)`) — the outline color of a `cell-highlight` cell. The cell matching
`activeHighlightId` receives a private warning-color default because a `[data-active]` selector
can't be chained onto the `::part(cell-highlight)` the cell reaches this component's stylesheet
through. An inherited or direct public value remains authoritative across that boundary.
`--lr-spreadsheet-viewer-highlight-outline-offset` (default
`calc(-1 * var(--lr-border-width-medium))`) — the outline offset of a highlighted cell.
`--lr-spreadsheet-viewer-max-height` (default `none`) — maximum block size of `[part="body"]`
before it scrolls internally; also settable via the `maxHeight` property, which writes this token
inline on `[part="base"]`.
`--lr-spreadsheet-viewer-sticky-header-offset` (default `0`) — distance the sticky header row pins below the
top edge of the page scrollport under `scroll-mode="page"`, such as the height of an app shell's own sticky
top bar; ignored in `self` mode, where the header pins at the top of the viewer's own scrolling body.

**Optional peer dependency:** install `xlsx` with `pnpm add https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`. The official CDN matches the
`.xlsx` and `.xls` MIME types and filename extensions.

**Built-in `.xlsx` reader:** where a registry cannot install the SheetJS tarball, install the
npm-published `fflate` and `saxes` peers instead (`pnpm add fflate saxes`). The viewer uses that
reader only when the `xlsx` peer fails to load, so installing SheetJS keeps its rendering unchanged;
the reader and both peers load lazily on the first such workbook. It reads shared, inline and
formula-result strings, numbers, booleans, error codes and dates selected by built-in or custom
number formats (1900 and 1904 date systems) across every worksheet in workbook order; chart sheets
render empty. Other number formats (percent, currency, padded codes) render as plain numbers, a
merged range shows its value in its first cell, and formulas show their cached results. Each sheet
starts at its declared `<dimension>` origin when that precedes every value. It applies the same
`maxBytes`, archive admission, `maxRows`, `maxColumns`, 256-sheet and 1,000,000-cell limits, refuses
a part that inflates more than 250 times its compressed size past 1 MiB, more than 100 MiB inflated
in total, a document type declaration or more than 1,000,000 shared strings. A legacy binary `.xls`
without SheetJS shows `spreadsheetViewerUnavailable`; a malformed package shows
`documentPreviewFailedToLoad`, and an exceeded limit `documentPreviewResourceTooLarge`. With
neither SheetJS nor both of these peers the viewer shows `spreadsheetViewerUnavailable`. In
development it prints one console warning only when neither reader can read a workbook; a missing
SheetJS peer alone stays silent. The autoloader accepts either peer set:
`optionalPeers: ['xlsx']` or `optionalPeers: ['fflate', 'saxes']`.

Importing `components/lr-spreadsheet-viewer.js` (this component's own registration entry) loads
`<lr-spreadsheet-viewer>`'s class module immediately. A granular consumer (not importing the
`all.js` compatibility bundle) who wants that deferred too can instead import
`@aceshooting/lyra-ui/components/viewers/spreadsheet-viewer/spreadsheet-viewer-register.js`, which
installs the same registration lazily and exports `SPREADSHEET_VIEWER_TAG`
(`'lr-spreadsheet-viewer'`) as a stable reference to the tag it eventually registers.

Fetched cells render through their workbook number formats: date and time cells localize with the
effective locale, other formatted numbers (percent, currency, zero-padded codes) show the
workbook's formatted text, and General numbers use locale digits without grouping at up to 15
significant digits (magnitudes below 1e-18 use scientific notation). A non-finite number (`NaN`,
`Infinity`) renders as a blank cell and matches no search. The built-in reader treats an empty
shared-string value as a blank cell and reads shared-string indices and number-format ids as
decimal digits only.

Remote resources use `maxBytes`. By default, each sheet's used range is bounded to 10,000 rows
and 1,000 columns; `maxRows` and `maxColumns` configure those limits. Every workbook remains
bounded to 256 sheets and 1,000,000 aggregate cells in those ranges, checked before grid expansion.
In-memory row limits apply per sheet. Fetched ZIP workbooks additionally enforce `maxRows` across
row elements encountered by the archive-wide XML admission scan. Archive-entry, expanded-byte,
aggregate-cell and XML-node budgets also remain in force. Exceeding a ceiling surfaces
the localized `documentPreviewResourceTooLarge` message instead of the workbook. ZIP input must
be an Office Open XML workbook: OpenDocument and Numbers packages are refused, and binary
(`.bin`) parts count against the cell ceiling by size. The fetched-workbook path yields after
archive admission before SheetJS parsing, and between sheet projections; each parse/projection
pass remains synchronous.

**Pointer-state tokens:** `--lr-spreadsheet-viewer-cell-action-hover-bg` (default `var(--lr-color-brand-quiet)`), `--lr-spreadsheet-viewer-cell-action-active-bg`.

## `lr-csv-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Set `--lr-csv-viewer-bg`, `--lr-csv-viewer-border` and `--lr-csv-viewer-radius` on the frame. `--lr-csv-viewer-header-row-bg` sets the column heading background.

Setting `scrollMode` to `page` (attribute `scroll-mode="page"`) lets the page scroll both axes, keeps the header sticky and ignores `max-height`. The default `self` uses the viewer’s own scrollport.

Fetches CSV text with the optional `papaparse` peer, or reads a host-owned `dataSource`, and
virtualizes body rows.

Adopts `DocumentAnchorTarget`: a `cell-range` anchor addresses the raw file grid, 1-based, with the
header row included unless `without-header-row` is set; `scrollToAnchor()` scrolls the addressed
row/column into view via the virtualized list's `active-item-id`. `highlights` paint as a focusable
`part="cell-highlight"`. A jump whose document is replaced by a concurrent `src`, `rows`, or
`dataSource` reassignment mid-flight reports `found: false` rather than a phantom success.

**Properties:** `src: string = ''` and `name: string = ''`. `withoutHeaderRow: boolean = false`
(attribute `without-header-row`) renders the first parsed row as an ordinary data row instead of the
persistent header above the virtualized row scrollport.
Host `aria-label` names both the viewer region and loaded table by attribute presence, including an
explicitly empty value; `name` and the localized label are fallbacks.
`maxHeight: string = ''` (attribute `max-height`) is a CSS length that caps the body allocation —
setting it writes `--lr-csv-viewer-max-height` inline on `[part="base"]`; invalid CSS `max-height`
values, declaration breaks, and `url()` are ignored. `fill: boolean = false` (reflected) fills a parent with a definite block size, such as a
dialog body or a sized flex column: the host takes `block-size: 100%`, the other rows keep their
own height, and `[part="body"]` takes the rest and becomes the single scroller, replacing the
`max-height` cap while set (ignored under `scroll-mode="page"`); give an auto-height parent a height, as with `lr-pdf-viewer`'s `fill`. `anchorKinds: readonly LyraAnchorKind[] =
['cell-range']` (this viewer's supported `LyraAnchor.kind` values for the shared anchor-target
contract).

Input properties and legacy limits:

- `maxRows: number = 10000` (attribute `max-rows`) — raw rows, including the first row whether it
  is displayed as a header or a body row; effective range 1–100,000.
- `maxColumns: number = 1000` (attribute `max-columns`) — columns in any row;
  effective range 1–10,000.
- `maxBytes: number = 26214400` (attribute `max-bytes`) — source bytes, default 25 MiB;
  effective range 1–262,144,000 bytes (250 MiB).
- `rows: unknown[][] | undefined` (property only, default `undefined`) — an already parsed grid,
  including its first row. `withoutHeaderRow` still controls whether that row is a header.

- `dataSource: CsvViewerSource | undefined` (property only, default `undefined`) — a host-owned
  logical source, described below; `CsvViewerSource = LyraTabularSource`.

Limits truncate finite fractions and clamp to their effective ranges; non-finite inputs use the
stated defaults. Set limits before assigning `rows`. In-memory input bypasses fetching and
PapaParse, takes precedence over `src` even when empty, and setting it to `undefined` restores
the configured URL source. Admission reads own data properties and rejects accessors in those
fields without invoking them; cells may be strings, numbers, booleans, `null` or `undefined`.
The outer grid and rows are frozen snapshots. Reassigning the accepted caller array or getter
snapshot is a no-op while effective limits are unchanged; replace the outer array after caller
mutation. Limit changes revalidate the current snapshot. Byte admission counts UTF-8 cell text,
with nullish cells contributing empty text; the independent 1,000,000-cell ceiling includes the
first row. Malformed or over-limit input displays a localized error and emits `lr-render-error`.

**Host-owned source input:** A defined `dataSource` takes precedence over `rows` and `src`,
bypassing file fetching and parsing. Invalid defined sources show a localized error and emit
`lr-render-error`; they do not fall back to legacy input. Setting `dataSource = undefined` cancels
source work and restores the current `rows` or URL input, loading it again because the source
replaced the loaded document. Source pages never overwrite the
legacy `rows` getter. The source remains host-owned by identity rather than being cloned. After
changing its data or revision, reassign it (the same identity is accepted) or call the viewer's
unnamed `requestUpdate()`. Source replacement, refresh and locale changes invalidate stale reads,
search results and navigation. Unrelated presentation updates reuse source data.

The source supplies `revision`, full logical body `rowCount`, `columnCount` and `columnAt(index)`
returning `{ key, label }`, plus either synchronous scalar `cellAt(row, column)` or asynchronous
`readCells(request)`. Requests carry revision, locale, an `AbortSignal`, and an absolute zero-based
rectangle; return exactly its requested rows and columns. Accepted cells are strings, finite
numbers, booleans, `null` or `undefined`, with nullish values displaying empty text.
Logical body rows are not truncated by `maxRows` or materialized as a complete array. Each active
source's `columnCount` must fit `maxColumns` (default 1,000, effective hard maximum 10,000); an
oversized column count is an error. Reads remain bounded to at most 500 rows, 100 columns and
10,000 cells per rectangle, with two retained rectangles. Each scalar's display text and each
column key/label is limited to 65,536 UTF-16 units. Retained cell and column metadata text shares a
2,000,000-unit ceiling.
Malformed or oversized replies fail visibly instead of silently clipping source values.

Only source mode uses fixed row boxes and matching virtual-list row geometry, both resolved live
from `--lr-size-3rem` (3rem, or 48px at a 16px root font). Oversized cell display stays within that
row box without changing the source scalar. Legacy file and in-memory rows keep their automatic
heights. Column windows retain absolute `aria-colindex` values; anchors still use one-based display
coordinates and can reveal unloaded rows and offscreen columns.
Source column labels are separate metadata: hit `row: -1` is the header and body row `0` appears
at display row 2 by default, or row 1 with `withoutHeaderRow`. Hidden header hits are omitted from
search results and make the retained count nonexact. Changing `withoutHeaderRow` in source mode
clears search results and pending navigation because displayed coordinates change; cached cells
remain available.

In source mode, `search(query)` delegates to the source's global search capability rather than
scanning loaded rectangles or an admitted prefix. The viewer requests at most 1,000 hits and keeps
`matchCount` equal to retained, cursor-addressable hits. A larger known provider total does not
replace that count; `matchCountExact` is true only for exhaustive, fully retained results. Without
that capability, a nonempty query returns 0 with `matchCountExact: false` and `part="search-status"`
shows the localized `sourceSearchUnavailable` message. This adds no local search toolbar or event
fields. `searchNext()`/`searchPrevious()` report whether the target was actually revealed;
`clearSearch()` cancels pending search and dependent navigation.
`LyraTabularHit` coordinates use zero-based body `row` (or -1 for labels) and zero-based `column`.

`CsvViewerSource` is available from the component entry and package root. The component entry also
re-exports `LyraSourceCell`, `LyraTabularColumn`, `LyraTabularHit`, `LyraTabularReadRequest`,
`LyraSourceSearchRequest` and `LyraSourceSearchResult`. Shared contracts can be imported with
`import type` from `@aceshooting/lyra-ui/data-sources.js`.

Body rows and columns are windowed. Header and body share the visible column window, with
`aria-colindex` preserving full-grid positions. Search and anchors reveal offscreen columns
before navigating; admitted row/column counts and raw-grid anchor coordinates remain complete.

**Methods:** With `dataSource` undefined, `search(query)` resolves the match count via a
case-insensitive substring match over
the same stringified cell values `cell()` renders, ordered row then column (empty/whitespace query
behaves like `clearSearch()`); `searchNext()`/`searchPrevious()` advance/step back through matches
(wrapping, resolving `false` when there are none); `clearSearch()` clears the query, matches, and
painted marks.

**Events:** `lr-load` carries a `null` detail and bubbles across shadow roots after the parsed document renders;
`lr-render-error` with `detail.error` when fetching, parsing, in-memory admission, or
data-source validation/read/search fails.
`lr-viewer-diagnostic` reports up to 100 recoverable PapaParse errors in one
`detail.diagnostic` (`code: 'delimited-parse-diagnostic'`, `source: 'papaparse'`,
`severity: 'warning'`, `fatal: false`, `cause: errors`) while the partial grid remains rendered.
Exceeding that diagnostic budget is a resource-limit error. Valid single-column files do not
generate an undetectable-delimiter diagnostic. Delimiter detection examines at most the first
10 rows within the first MiB of text, so a single oversized row cannot force a full scan per
candidate delimiter.
`lr-highlight-activate` (`detail: { highlightId }`) — a `highlights` cell was clicked or activated via
Enter/Space. `lr-anchor-result` (`detail: { found }`) — fired after an `anchor` assignment or a
`scrollToAnchor()` call. `lr-search-change` (`detail: { query, matchCount, matchCountExact, activeIndex }`) — from
search/navigation/clear, canonical source reset, and effective-locale re-evaluation. `lr-text-select` is not part of this
grid viewer's event contract; its registry capabilities advertise `textSelect: false`.

**CSS parts:** `base`, `body` (the capped content allocation), `sheet` (the named `role="table"`),
`header-row` (persistent above the nested virtual-list row scrollport), `data-row`, `cell`, `cell-highlight` (a structural
cell covered by a `highlights` entry), `cell-highlight-action` (the native button filling a
highlighted cell; emits `lr-highlight-activate`; its complete accessible name uses the localized
`cellHighlightWithLabel` message with independent `{value}` and `{label}` placeholders; this action,
not the structural `cell-highlight`, owns keyboard focus and its focus ring), `rows`,
`spinner`, `error`, `search-status` (global source-search unavailable notice), and `anchor-live-region` (an aria-hidden, non-live shadow mirror of the latest
anchor-jump message; the spoken copy is appended to the shared document-level polite sink only while
the viewer and its composed ancestors are exposed to the accessibility tree). `data-row`,
`cell`, `cell-highlight`, and `cell-highlight-action` are rendered inside the internal
`<lr-virtual-list>` and forwarded via `exportparts`, so
`lr-csv-viewer::part(cell)` reaches them from a consumer stylesheet.

**Themeable custom properties:** `--lr-csv-viewer-max-height` (default `none`) — maximum block size
allocated to `[part="body"]`; the nested virtual-list scrolls data rows in the remainder below the
header. While the token is unset the body is uncapped, but the row list still caps at
`var(--lr-size-20rem)`; `fill` lifts both caps. It is also settable via the `maxHeight` property, which writes this token inline on
`[part="base"]`. `--lr-csv-viewer-sticky-header-offset` (default `0`) — distance the sticky header row pins below the
top edge of the page scrollport under `scroll-mode="page"`, such as the height of an app shell's own sticky
top bar; ignored in `self` mode, where the header pins at the top of the viewer's own scrolling body.
`--lr-csv-viewer-highlight-color` (default
`var(--lr-color-brand)`) — the outline color of a `cell-highlight` cell. The cell matching
`activeHighlightId` receives a private warning-color default because a `[data-active]` selector
can't be chained onto the `::part(cell-highlight)` the cell reaches this component's stylesheet
through. An inherited or direct public value remains authoritative across that boundary.

**Optional peer dependency:** install `papaparse` with `pnpm add papaparse`. The registry matches
`text/csv` and `.csv` filenames.

Importing `components/lr-csv-viewer.js` (this component's own registration entry) loads `<lr-csv-viewer>`'s class
module immediately. A granular consumer (not importing the `all.js` compatibility bundle) who wants
that deferred too can instead import
`@aceshooting/lyra-ui/components/viewers/csv-viewer/csv-viewer-register.js`, which installs the
same registration lazily and exports `CSV_VIEWER_TAG` (`'lr-csv-viewer'`) as a stable reference to
the tag it eventually registers.

Remote resources use `maxBytes`. By default, a quote-aware scan stops before PapaParse at 10,000
raw rows and 1,000 columns in any row; `maxRows` and `maxColumns` configure those limits. The
first row consumes the row budget whether displayed as the header or as a body row. The
1,000,000 aggregate-cell ceiling and 100-parser-diagnostic budget remain independent. Streaming
row callbacks enforce the same ceilings again. Exceeding a ceiling surfaces the localized
`documentPreviewResourceTooLarge` message instead of a partial grid. The fetched-text path yields
between dialect detection, structural admission and materialization; each parse pass remains
synchronous.

---

**Pointer-state tokens:** `--lr-csv-viewer-cell-action-hover-bg` (default `var(--lr-color-brand-quiet)`), `--lr-csv-viewer-cell-action-active-bg`.

## `lr-include`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Loads an HTML fragment from `src` and transcludes it as sanitized **light-DOM** content, so the
fragment participates in the surrounding page's CSS cascade like a native server-side include —
unlike `<lr-html-viewer>`, which renders a foreign document inside an isolated preview card. The
markup always passes through the shared DOMPurify-backed sanitizer before any of it is inserted into
the light DOM;
there is deliberately no `allow-scripts`-style escape hatch (the Web Awesome/Shoelace equivalents'
raw injection option is omitted, not shipped as a no-op).
The post-sanitization transclusion profile is network-silent and non-interactive: anchors are
retained, but only resolvable same-document `#fragment` links on HTML `<a>` elements survive (SVG
links, MathML `href` and image-map `<area>` elements do not) and those ids are rebased per include
instance. Fetched `<slot>` and `<marquee>` elements are unwrapped to their text, and `slot` and
`inert` attributes are removed, so included content always stays in the default slot and in the
accessibility tree. Other navigation and resource attributes such as `href`, `src`, `srcset`,
`action`, `ping`, and `poster` are removed, so images never load. Form controls and custom elements
cannot remain interactive; their wrappers are unwrapped when their ordinary children are safe,
while elements such as inputs that have no passive content are removed.

The same passive restrictions apply through nested template contents before a remote document is
retained in the cache or a selected fragment becomes live. Template text and fragment selection
remain supported at nested depths, including ordinary elements inside templates; permitted local
anchors still resolve against per-instance rebased IDs.

A bare primitive: no label/hint/error chrome, no implicit role, no computed accessible name, and no
`aria-live` wrapper (the fragment can carry its own landmarks; wrapping the host would re-announce
all of it on every load). The host always carries explicit `aria-busy="true"|"false"`: true while
the source is loading and being sanitized. Build error UI from `lr-include-error`.

**Properties:**

- `src: string = ''` (reflected) — source of the fragment. `#id` clones the matching same-page
  template content or element children without fetching or moving the source nodes.
  `/partial.html#id` fetches `/partial.html` without its hash, sanitizes the complete response, then
  clones the target's children; a URL without a hash transcludes the complete sanitized document.
  Remote URLs pass the shared `safeFetchUrl()` allowlist (`http:`, `https:`, `blob:`, `data:`).
  Empty/falsy is a no-op: no fetch, no events, existing content untouched.
- `mode: 'cors' | 'no-cors' | 'same-origin' = 'same-origin'` (reflected) — forwarded to
  `fetch(url, { mode })`. Defaults to `same-origin` (not the upstream components' `cors`) so
  cross-origin fetching is opt-in; an invalid value is normalized back to `same-origin` rather than
  letting `fetch()` throw. `no-cors` is accepted for enum completeness but always yields an opaque
  response (`status` `0`, unreadable body) — a Fetch API limitation, not a bug here.
- `withoutFragment: boolean = false` (attribute `without-fragment`) — includes the whole sanitized
  remote document and ignores the hash in `src`; no effect on a same-page `#id` source. Sanitization
  is unchanged.
- `withoutCache: boolean = false` (attribute `without-cache`, not reflected) — by default an
  include shares matching in-flight work and retains successful sanitized remote documents in a
  bounded cache; `without-cache` opts this instance out of both deduplication and retention.
  Fragment ids are deliberately not part of the key: `/partial.html#one` and `/partial.html#two`
  share only the fragmentless fetch/sanitize work, then select and clone independently. Request
  mode, byte cap, and sanitizer profile are part of the key.

**Methods:** `reload(): Promise<void>` invalidates the retained remote document for this URL and
mode, then loads it again. A same-page source is simply re-cloned from its current DOM.

The shared text-viewer contract is also available for the sanitized light-DOM fragment:
`highlights`, `activeHighlightId`, `anchor`, and `anchorKinds` (`['text-quote', 'fragment']`).
`search(query)`, `searchNext()`, `searchPrevious()`, `clearSearch()`, and `scrollToAnchor()`
operate on the included text. A successful replacement explicitly recomputes any active search
against the new fragment rather than leaving results from the previous content.

**Events:**

- `lr-load` — `detail: { src }` — the fragment was sanitized and written into the light DOM.
- `lr-include-error` — `detail: { status, reason, error? }`. `reason` is a `LyraIncludeErrorReason`:
  `'blocked-url'` (`src` failed the allowlist; `fetch()` never ran), `'network'` (`fetch()` rejected),
  `'http'` (response not `ok`; `status` carries the code), `'missing-sanitizer'` (the optional
  `dompurify` peer failed to load), `'resource-too-large'` (the body exceeded the 2 MiB Include
  cap), or `'missing-fragment'` (the requested id was absent after sanitization). Non-HTTP reasons
  use status `0`; `'http'` normally carries the response code, but an opaque `mode="no-cors"`
  response is also classified as `'http'` with status `0`.
- `lr-error` — the same failure under a second name, carrying the **identical detail object** and
  always fired alongside `lr-include-error`, never instead of it. The two upstreams disagree on the
  spelling — Web Awesome's is `wa-include-error`, Shoelace's is `sl-error` — so both are supported
  and **neither is deprecated**; listen to whichever one your migration produced. `lr-error` is
  also the name every other Lyra component uses for a load failure, so a generic page-level
  listener catches this one too. Listening to both names on the same element runs your handler
  twice for one failure.
- `lr-search-change` — `detail: { query: string; matchCount: number; matchCountExact: boolean; activeIndex: number }` — fired
  whenever included-content search state changes.
- `lr-anchor-result` — `detail: { found: boolean }` — fired after an `anchor` assignment or
  `scrollToAnchor()` call is applied.
- `lr-text-select` — `detail: TextSelectDetail` (`{ text: string; anchor: LyraAnchor | null; rects:
DOMRect[] }`) — fired after a selection ends inside the included content.

`lr-highlight-activate` is not part of this component's event contract: included-text highlights
are passive and cannot be activated.

The three shared text-viewer events bubble and compose and are non-cancelable.

**Slots:** default — fallback content shown until (or unless) a fetch succeeds. It is overwritten by
the sanitized fragment on success, and left untouched on failure (as is any previously successful
include).

**CSS parts:** `base` (the `display: contents` wrapper around the default slot), and
`anchor-live-region` (an aria-hidden, non-live shadow mirror of the latest anchor-jump message; the
spoken copy is appended to the shared document-level polite sink only while the viewer and its
composed ancestors are exposed to the accessibility tree).

An absent `dompurify` fails closed: it fires `lr-include-error` with
`reason: 'missing-sanitizer'` and leaves the existing content in place — unsanitized markup is
never transcluded.

Every inserted subtree is a clone. Its ids are rebased per Include instance, including references
from labels, ARIA idrefs, fragment links, and `url(#id)` attributes, so repeating one source does
not add duplicate document ids; the rebased ids come from the shared generated-id sequence, so they
stay unique across Include instances from separately bundled copies too. `reload()` right after a
`src` assignment loads the new source once and resolves after it is inserted. `name` attributes are dropped, so an included `<img name>` cannot
shadow a `window` or `document` property. Concurrent consumers lease shared work: disconnecting one aborts
the request only when no other subscriber still needs it. Rejected work is evicted and can be
retried; a stale response never paints over a newer `src`.

```html
<lr-include id="navigation" src="/partials/navigation.html#primary">
  Loading navigation…
</lr-include>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-include.js";

  const include = document.querySelector("#navigation");
  include.addEventListener("lr-include-error", (event) => {
    console.error(event.detail.reason, event.detail.status);
  });
  await include.reload();
</script>
```

## `lr-highlight-layer`

A presentational overlay that paints highlight rectangles (percent-of-box coordinates) over
positioned content and owns their activation, active/flash styling, and keyboard access. `items`
order is the caller's own reading order; the layer does not re-sort geometrically. Fills its nearest
positioned ancestor.

Each `rects` entry uses the overlay box's physical top-left corner as its origin, including in
right-to-left layouts. `x` and `width` are percentages of the box's width. `y` and `height` are
percentages of its height. For example, `{ x: 25, y: 10, width: 50, height: 5 }` spans the middle
half of the box horizontally and runs from 10% to 15% down. A PDF viewer `region` anchor uses the
same units relative to the rendered page.

**Properties:** `items: HighlightLayerItem[] = []` (attribute: false), with IDs trimmed and required
to be nonempty and the first item retained when IDs repeat; at most the first 10,000 items and, per
item, the first 1,000 `rects` positions are read, all within the shared 50,000-value deep snapshot
budget of one assignment; `activeHighlightId: string | null = null`
(attribute `active-highlight-id`), and `withoutInteraction: boolean = false` (attribute
`without-interaction`, reflected) — turns off click/keyboard activation. A rectangle is eligible
only when `x`/`y`/`width`/`height` are finite numbers and both dimensions are nonnegative; an item
with a missing/non-array `rects` collection and each invalid rectangle are omitted from paint, focus,
and activation. With `without-interaction`, the base is `aria-hidden` pure paint with no group role,
accessible name, or controls. If every rectangle is invalid, no shadow subtree is rendered.

**Methods:** `flash(id)` briefly re-triggers the flash styling for an already-rendered rect (e.g. a
re-click of the same source citation). Reassigning the original array or the snapshot returned
by `items` keeps the current cue. Assigning a fresh array or disconnecting clears it.

**Events:** `lr-highlight-activate` — a rect was activated (click, or Enter/Space while focused).
`detail: { highlightId }`.

**CSS parts:** `base` (the absolutely-positioned overlay, inset 0), `rect` (one visual highlight
rectangle; carries `data-tone`/`data-active`/`data-flash` state attributes), and `rect-target`
(transparent activation geometry with a minimum pointer/focus area independent of the visual
rectangle). When more than one logical highlight would create overlapping minimum hit areas, the
individual targets are replaced by `highlight-actions` (a non-overlapping action list, at most half
the box tall and scrolling) containing one `highlight-action` button per rendered highlight. The
switch is layer-wide: while no two highlights' hit areas overlap, every highlight keeps its in-place
target, and once any pair overlaps, every highlight in the layer moves to the action list. The
overlap check is bounded: a layout too dense to decide within its comparison budget uses the action
list. The
action matching `activeHighlightId` carries `aria-current="true"` and a thick outline. Keyboard focus and the roving
tab stop follow a highlight's `id` when `items` is re-sorted or prepended.

Enter/Space activation ignores Alt/Ctrl/Meta-modified, IME-composing and auto-repeating keys, and
arrow navigation ignores modified or composing keys, so browser shortcuts keep working. `items` are
snapshotted with each rectangle sanitized once; only `id`, `rects`, a string `label` and a known
`tone` are kept, so other fields and invalid tones do not reach `items` or the rendered state. A
whitespace-only item `label` is treated as absent.
The active highlight has a thicker outline by default. It grows mostly outward to keep the
content inside small rectangles legible. Under reduced motion (the media query or an ancestor's
`data-lr-motion="reduce"`), `flash(id)` keeps the tone's fill and briefly emphasizes the outline;
the rect then carries `data-flash="reduced"`. In forced colors, an unfilled system-color outline marks the
rectangle, with a dashed outline for the flash cue.

**Themeable custom properties:**
`--lr-highlight-layer-accent-bg`, `--lr-highlight-layer-accent-outline`,
`--lr-highlight-layer-success-bg`, `--lr-highlight-layer-success-outline`,
`--lr-highlight-layer-warning-bg`, `--lr-highlight-layer-warning-outline`,
`--lr-highlight-layer-danger-bg`, `--lr-highlight-layer-danger-outline`,
`--lr-highlight-layer-neutral-bg`, and `--lr-highlight-layer-neutral-outline` control each
tone independently. Each tone defaults to a translucent fill and an opaque outline using the
corresponding Lyra color. `--lr-highlight-layer-flash-bg` defaults to a translucent brand tint.
`--lr-highlight-layer-outline-width` sets the outline of inactive highlights (defaults to
`--lr-border-width-thin` at rest and `--lr-border-width-medium` on hover or press).
`--lr-highlight-layer-active-outline-width` sets the active outline and emphasized flash outline
(defaults to `--lr-border-width-thick`). Set either width to `0px` to hide that outline.
Highlight action buttons accept `--lr-highlight-layer-action-bg` (default `var(--lr-color-surface)`), `--lr-highlight-layer-action-hover-bg` (default `var(--lr-color-surface-raised)`) and `--lr-highlight-layer-action-active-bg`.

## `lr-page-rail`

A virtualized vertical thumbnail rail for page-addressed documents, with per-page highlight heat
markers. Two modes: **wired** (`viewer`/`for` supply a live page source, e.g. `<lr-pdf-viewer>` or
`<lr-pptx-viewer>` —
thumbnails render lazily as rows materialize, and the rail tracks page/count from the viewer's own
events) and **mediated** (`page-count`/`page` are host-bound directly, rows render a placeholder
glyph — still a fully functional pager). In wired mode the viewer's `page` is the single source of
truth.

**Properties:** `viewer: PageThumbnailSource | null = null` (attribute: false) — the wired viewer.
`for: string = ''` — an id selector alternative to setting `viewer` directly. `pageCount: number = 0`
(attribute `page-count`) and `page: number = 1` (reflected) — mediated-mode page state.
`highlights: readonly LyraHighlight[] = []` (attribute: false) — drives the per-page heat markers;
IDs are trimmed and required to be nonempty, with the first record retained when IDs repeat.
`thumbWidth: number | string = 96` (attribute `thumb-width`) — thumbnail width, clamped to the
rail: a number of CSS pixels or a CSS length (`px`, `rem`, `em`, `vw`, `vh`, or `%` of the rail's
width) resolved to pixels when a thumbnail renders; a numeric attribute value parses to a number and
an unresolvable value falls back to `96`. `label: string = ''`. A wired
`PageThumbnailSource` provides its one-based `page`, optionally exposes the atomic
`pageViewerSnapshot`/`lr-page-viewer-state-change` protocol, and supplies at least one lazy preview
method: the original `renderPageThumbnail(page, canvas, options?)` for bitmap/canvas sources, or
`renderPageThumbnailToContainer(page, container, options?)` for renderer-owned DOM/SVG previews.
The latter resolves to a `PageThumbnailRenderHandle`; the rail disposes it whenever its row,
viewer, allocation width, status, or document identity changes.

**Events:** `lr-page-select` — a page row was activated (click, or Enter/Space on a focused row), or
a page number was typed in mediated mode. `detail: { page }`. In wired mode the rail also sets
`viewer.page` itself.

Page buttons use a roving `tabindex` (`0` on the current or focused stop, `-1` on all other rows) so Tab enters and leaves the rail in one stop while ArrowUp/ArrowDown, Home, End, and PageUp/PageDown (one viewport of rows, clamped) move across pages; keys are ignored while the rail or any ancestor, across shadow roots, is `inert`. A highlight's page is read from its anchor's own positive-integer `page` field. If `pageCount` shrinks past the currently focused row, focus moves to the absolute last remaining
page instead of using the rendered window's local index or being lost with the virtualized row.
Rapid consecutive shrinks supersede an in-flight repair, so focus lands on the latest count. The
numeric type-ahead buffer is cleared on detach. Typed digits may be ASCII or the digits of the
effective locale the page numbers are shown in. Alt/Ctrl/Meta-modified digits are left to browser or
application shortcuts and never enter the buffer. A typed prefix that cannot be a page (for example
`12` in a five-page document) restarts the buffer at the latest digit instead of ignoring further
digits. A whitespace-only `label` falls back to the localized default name. While the page count
is 0 (nothing loaded yet) the rail exposes no navigation landmark or name; both appear with the
first page.

**CSS parts:** `base` (the rail), `pages` (the embedded `<lr-virtual-list>`), `page` (one page
button), `page-current` (the button for the current `page`), `thumbnail` (the thumbnail canvas/DOM
preview wrapper), `thumbnail-target` (the canvas or renderer-owned DOM preview target), `page-number`
(the visible page number), `heat` (the heat-marker cluster), `heat-dot` (one
heat marker), `heat-dot-accent`, `heat-dot-success`, `heat-dot-warning`, `heat-dot-danger` and
`heat-dot-neutral` (the tone-specific name on each marker), and `heat-dot-overflow` (the `+n`
marker).

Page rows are rendered into the embedded `<lr-virtual-list>`'s own shadow root and forwarded with
`exportparts`, so `lr-page-rail::part(page)` and the rest reach them from a consuming stylesheet.
State variants each carry a second name in the element's part list rather than a state attribute,
because `::part()` cannot be followed by an attribute selector: the current row is
`part="page page-current"` and a danger marker is `part="heat-dot heat-dot-danger"`, and `::part()`
matches with `part~=` semantics, so both names select the same element.

Loading thumbnail skeletons are aria-hidden and non-announcing. Each page button already carries
the localized page name, so thumbnail work does not create one live region per virtualized row.

**Themeable custom properties:** `--lr-page-rail-height` (default `var(--lr-size-24rem)`) — block
size of the virtualized rail. `--lr-page-rail-current-bg` (default `var(--lr-color-brand-quiet)`) —
background of the `page-current` button, kept while the row is hovered so the current page stays
identifiable under the pointer. Each heat-dot tone has its own matching cssprop, all defaulting to
the same shared tone token the marker used before: `--lr-page-rail-heat-accent-color` (default
`var(--lr-color-brand)`, the base `heat-dot` rule shared by the default "accent" tone),
`--lr-page-rail-heat-success-color` (default `var(--lr-color-success)`),
`--lr-page-rail-heat-warning-color` (default `var(--lr-color-warning)`),
`--lr-page-rail-heat-danger-color` (default `var(--lr-color-danger)`), and
`--lr-page-rail-heat-neutral-color` (default `var(--lr-color-text-quiet)`).

## `lr-notebook-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`. Inlined notebook images also use `img-src data:`.

Read-only Jupyter notebook (nbformat 4.x) renderer, composing existing components per cell.
Execution is a hard non-goal. Markdown cells render through `lr-markdown`, code cells through
`lr-code-block` (using the notebook's kernel language for syntax highlighting), and raw cells as
plain preformatted text. A code cell's `execute_result`/`display_data` outputs prefer, in order,
`image/png`, `image/jpeg`, `image/svg+xml` (sanitized), `text/html` (sanitized), `application/json`
(via `lr-json-viewer`), then `text/plain`. Stream/error outputs render as preformatted text (tinted
`danger` for stderr/tracebacks) with embedded ANSI SGR color/style escapes interpreted through the
same shared `internal/ansi.ts` parser `lr-terminal` uses — a traceback keeps its coloring instead of
showing raw `ESC[` sequences. Sanitizing raw HTML/SVG output markup lazy-loads the
optional peer `dompurify`; without it, the output renders a localized missing-sanitizer notice instead of raw markup, while an HTML or SVG output exceeding the passive-markup limits renders the localized resource-too-large notice.
Sanitized `text/html` output uses the passive-document profile: anchors, form controls, and custom
elements are unwrapped to ordinary text/children where safe, remote navigation/resource attributes
are removed, and only inline base64 raster image sources render. Sanitized `image/svg+xml` output
is likewise network-silent and non-interactive: animation is removed and only same-document
fragment references or inline base64 raster image references survive. Markdown cells render with
remote images disabled (`without-images`), so a notebook never fetches an image or stylesheet
from a markdown cell.
Cells are virtualized through `lr-virtual-list`. `node-path` anchors resolve `path[0]` as a cell
index; `fragment` anchors resolve a cell's own `id`. For cells with IDs, successful public anchor
navigation scrolls the matching virtual row into the notebook allocation and applies active-cell
paint using that same ID. Repeating a target scrolls back to it after manual scrolling.
`maxHeight` also bounds the child virtual viewport. No execution, no kernels, no editing, no
ipywidgets.

**Properties:** `src: string = ''` — URL to fetch and parse as a notebook; ignored while `notebook`
is present. `notebook?: Readonly<NotebookDoc> | string` (property only) — an already-parsed
notebook document, or its raw JSON text; presence wins over `src` (including an empty string) and
is parsed synchronously. Parsed document assignments are synchronously clone-owned and recursively
frozen; mutate a copy and reassign it to update the viewer, because later source-object mutation is
not observed.
Assigning `undefined` clears inline authority and immediately reloads the already configured `src`,
or exposes the idle state when no URL exists. `source: LyraNotebookViewerSource` is a readonly
discriminated snapshot (`{ kind: 'inline', value }`, `{ kind: 'url', url }`, or `null`).
`name: string = ''` —
accessible label; a `fragment` anchor matches a cell's own `id`. `outputCollapseLines: number =
40` (attribute `output-collapse-lines`) — a plain-text output longer than this many lines renders
collapsed behind a toggle; `0` disables collapsing. `maxHeight: string = ''` (attribute
`max-height`) — CSS length that caps the notebook and its virtualized cell list (`24rem` by
default when unset; `'none'` removes the cap); invalid CSS
`max-height` values, declaration breaks, and `url()` are ignored. `anchorKinds: readonly
LyraAnchorKind[] = ['node-path', 'fragment']` (this viewer's supported `LyraAnchor.kind` values for
the shared anchor-target contract). The inherited carrier fields `highlights: readonly LyraHighlight[] = []`
(property only) and `activeHighlightId: string | null = null` (attribute `active-highlight-id`)
paint every highlight entry that resolves to a cell index (capped at 100 painted highlights;
unresolved and same-cell entries do not count toward the cap), each
tinted by its tone and, when its `id` matches `activeHighlightId`, outlined. Use
`anchor: LyraAnchor | string | null = null` or `scrollToAnchor()` for notebook-cell navigation.

**Methods:** `search(query)` resolves the match count over cell sources and text outputs — a
matching cell counts as one match (an empty/whitespace or non-string query behaves like
`clearSearch()`); queries are capped at 4,096 code units and one pass at 4,000,000 source/output
code units, plus at most 4,000,000 raw output code units inspected while HTML/SVG tags and
comments, ANSI escapes and JSON structure are stripped, with `matchCountExact: false` reporting a
truncated lower bound;
`searchNext()`/`searchPrevious()` advance/step back through matches, scrolling to and marking the
target cell with the persistent active-cell paint, and each resolves `true` once the active match
moved or `false` when there are none, the target cell could not be shown, or a newer search, a
cleared search or a replaced notebook superseded the move — the same `Promise<boolean>` every other searchable viewer
resolves, so one find-in-page host can drive them all; `clearSearch()` clears the query and
matches. A superseded `search()` emits no `lr-search-change`.

**Events:** `lr-load` — `detail: { cellCount, language }`, fired once a notebook has been parsed
and validated (`language` from `metadata.language_info.name`/`kernelspec.language`, else `''`);
the composed code blocks' own `lr-load` never reaches the host. The viewer's `strings` overrides
are forwarded to its composed markdown, code-block and JSON children.
`lr-search-change` — `detail: { query, matchCount, matchCountExact, activeIndex }`, including
canonical source reset and effective-locale re-evaluation. When an HTML or SVG output cannot be sanitized,
`lr-viewer-diagnostic` reports `notebook-sanitizer-unavailable` with `fatal: false`; an HTML or SVG
output over the passive-markup limits reports `notebook-output-too-large` with `fatal: false`. Each
code fires at most once per load, and other notebook output stays readable. `lr-render-error`
(`detail: { error }`) is terminal only: fetch, parse and validation failures. `lr-anchor-result` —
non-cancelable; `detail: { found: boolean }`, fired after an `anchor` assignment or a
`scrollToAnchor()` call is applied.

Neither `lr-highlight-activate` nor `lr-text-select` is part of `lr-notebook-viewer`'s event
contract: highlights are painted but not click-to-activate, and no selection binding is installed.
Use `anchor` plus `lr-anchor-result` for notebook cell navigation outcomes.

**CSS parts:** `base` (the root scroll container), `cell` (`data-cell-type="code|markdown|raw"`,
`data-active`), `cell-active` (added alongside `cell` on the cell currently targeted by an anchor
or the active search match),
`cell-highlighted` (added alongside `cell` on a cell matched by a `highlights` entry, always paired
with a tone-specific `cell-highlighted-<tone>` part below), `cell-highlighted-accent` (the default
tone), `cell-highlighted-success`, `cell-highlighted-warning`, `cell-highlighted-danger`,
`cell-highlighted-neutral`, `cell-highlight-active` (added alongside `cell-highlighted`/
`cell-highlighted-<tone>` when the matched highlight's `id` equals `activeHighlightId`),
`cell-gutter` (the `In [n]`/`Out [n]` label column), `cell-source`, `raw-source` (the horizontally
scrollable preformatted surface for a raw cell, a tab stop only while it overflows), `outputs`, `output`
(`data-output-type`, `data-stream`), `output-error` (added alongside `output` on a stderr stream or
an error output), `output-stream-label` (visually hidden "Error output" prefix on a stderr stream),
`output-loading` (visually hidden loading text while sanitized output resolves),
`output-image` (raster image output, shrinks to the cell width),
`error-output-label` (the label introducing an error output's traceback),
`output-toggle` (a long text output's disclosure, named by the constant `notebookViewerFullOutput`
string while `aria-expanded` reports the state), `error`, `spinner`, and `anchor-live-region` (an aria-hidden, non-live shadow mirror
of the latest anchor-jump message; the spoken copy is appended to the shared document-level polite
sink only while the viewer and its composed ancestors are exposed to the accessibility tree). The
highlight/active state variants are separate part _names_ rather than attribute selectors, because
Shadow Parts forbids an attribute selector after `::part()`.
The document-level spinner always includes visible localized loading text alongside its decorative
ring; the text remains understandable without CSS or animation and the ring stops under reduced
motion.

Every cell-level part above is rendered into the embedded `<lr-virtual-list>`'s own shadow root and
forwarded back out through `exportparts`, so `lr-notebook-viewer::part(cell)` and friends work from
a consumer stylesheet. The three state variants are separate part _names_ rather than attribute
selectors, because Shadow Parts forbids an attribute selector after `::part()` —
`::part(cell)[data-active]` is invalid CSS, so use `::part(cell-active)`. The `data-*` attributes
remain on the elements for scripting.

**Themeable custom properties:** `--lr-notebook-viewer-max-height` (default `none`). Unset, the
cell list still scrolls internally past `--lr-virtual-list-height` (`24rem` by default); an
explicit `none` removes that cap.

`--lr-notebook-viewer-active-bg` (default `var(--lr-color-brand-quiet)`) is the background of the
cell currently targeted by an anchor or the active search match — the `cell-active` part. It is an
inline `var()` fallback at the point of use rather than a `:host` declaration, so it can be set on
the element or on any ancestor.

`--lr-notebook-viewer-highlight-accent-bg` (default `var(--lr-color-brand-quiet)`),
`--lr-notebook-viewer-highlight-success-bg` (default `var(--lr-color-success-quiet)`),
`--lr-notebook-viewer-highlight-warning-bg` (default `var(--lr-color-warning-quiet)`),
`--lr-notebook-viewer-highlight-danger-bg` (default `var(--lr-color-danger-quiet)`), and
`--lr-notebook-viewer-highlight-neutral-bg` (default `var(--lr-color-surface-raised)`) are
each tone's highlighted-cell background. `--lr-notebook-viewer-highlight-active-outline` (default
`var(--lr-focus-ring-color)`) outlines the highlighted cell whose highlight `id` equals
`activeHighlightId`.
**Optional peer deps:** `marked`+`dompurify` (markdown cells, falls back to plain text per cell),
`shiki` (code cells, falls back to unhighlighted), `dompurify` (HTML/SVG outputs, falls back to
`text/plain`).

```html
<lr-notebook-viewer max-height="30rem"></lr-notebook-viewer>
<script type="module">
  const viewer = document.querySelector("lr-notebook-viewer");
  viewer.notebook = result;
  viewer.addEventListener("lr-load", (e) => console.log(e.detail.cellCount, "cells"));
</script>
```

A notebook major version outside 4.0–4.5, an invalid shape, or more than 2,000 cells renders a
localized error and fires `lr-render-error` instead of the notebook.

PNG/JPEG outputs use their `text/plain` representation as alt text, falling back to a localized
code-cell name. Sanitized SVG output is wrapped in a named `role="img"` with the same fallback.

## `lr-xml-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Action backgrounds accept `--lr-xml-viewer-action-bg`, `--lr-xml-viewer-action-hover-bg` and `--lr-xml-viewer-action-active-bg`.

Collapsible, copyable, `DOMParser`-based tree view for XML documents, mirroring `lr-json-viewer`'s
UX (`expand-depth`, `copyable`, structural-path-keyed expand state that survives a same-shape
`xml` reassignment) adapted for XML's own node kinds: elements with attributes, text, comments, CDATA
sections, and processing instructions, preserved in their original mixed-child source order.
Namespace-literal: qualified names render exactly as authored, with no namespace-URI-aware
matching. Every document type declaration is rejected before `DOMParser`, preventing external
entity access and browser-specific internal-entity expansion. Not `lr-json-viewer` (JS values); not `lr-html-viewer`
(sanitized _rendered_ HTML). No XPath/XSLT evaluation, no editing, no schema validation.

The registration entry also matches any extensionless MIME essence ending in `+xml` (for example
`application/atom+xml` or `image/svg+xml`), ignoring parameters, case and outer whitespace. Exact registered MIME keys retain precedence over this
fallback matcher.

Importing `components/lr-xml-viewer.js` (this component's own registration entry) loads `<lr-xml-viewer>`'s class
module immediately. A granular consumer (not importing the `all.js` compatibility bundle) who wants
that deferred too can instead import
`@aceshooting/lyra-ui/components/viewers/xml-viewer/xml-viewer-register.js`, which installs the
same registration lazily and exports `XML_VIEWER_TAG` (`'lr-xml-viewer'`) as a stable reference to
the tag it eventually registers.

**Complete provider hierarchy:** `treeSource: XmlViewerTreeSource | undefined`
(attribute: false) takes display precedence over `xml`/`src`. Invalid defined providers fail visibly;
setting `undefined` restores the current inline XML or normal URL loading. The readonly `source`
property remains the legacy text-source snapshot described below; it is not the provider input.
Assigning `xml` still performs synchronous bounded parsing while provider display is active.
Provider records themselves never enter `DOMParser` or `XMLSerializer`, and provider mode skips
`src` fetching. Legacy `maxNodes`, `maxRows` and `expandDepth` do not cap the provider's logical
domain or control its expansion. `maxHeight` constrains the source scroller, whose unset ceiling
is `var(--lr-size-20rem)`.

```ts
import type { XmlViewerTreeSource } from
  "@aceshooting/lyra-ui/components/viewers/xml-viewer/xml-viewer.class.js";
import type { LyraHierarchySource, LyraHierarchyQuery, LyraInspectionNode } from
  "@aceshooting/lyra-ui/data-sources.js";
```

`XmlViewerTreeSource` is `LyraHierarchySource<LyraInspectionNode, LyraHierarchyQuery>`.
Its immutable `revision` is a nonempty string or finite number. `project(request)` receives
revision, locale, abort signal, previous opaque `state` (initially `null`),
`{ search: searchQuery, hiddenKinds: [] }` and reset/toggle/reveal actions. It returns
`{ state, total, rows, focusIndex? }`, where `total` includes collapsed nodes and `rows.count`
is the complete visible preorder; both are safe nonnegative integers with `rows.count <= total`.
The nonempty state token is at most 65,536 UTF-16 units. Rows support indexed
`itemAt`/`keyAt`/`indexOfKey`, or asynchronous `read` with required `indexOfKey`; no key lookup scans
the logical hierarchy. Each row supplies unique `key`, `parentKey`, one-based `level`/`position`,
exact sibling `setSize`, `childCount`, `expanded`, `selected`, and optional
`disabled`/`selectionState`.

The closed own-data inspection value has string `name`, string `path` equal to the row key,
optional string `value`, and `kind` from `'object' | 'array' | 'scalar' | 'element' | 'attribute' |
'text' | 'comment' | 'processing-instruction'`. Keys are nonblank and keys/display fields are each
at most 65,536 UTF-16 units. Current/staged normalized rows, the retained focused row and projection
state share 2,000,000 payload units; oversized rows/pages fail without clipping. At most 301 rows
mount; four 100-row pages plus at most one focused row are cached. Range reads request at most
100 rows with two physical reads pending; projection calls serialize with only the latest intent
queued. The provider owns global key uniqueness, immutable snapshots and expansion. Logical ARIA
depth/sibling counts remain exact while visual indentation clamps at 32 levels.

`revealSourceKey(key: string): Promise<boolean>` opens provider ancestors and focuses the exact
returned key, resolving `false` for absent, invalid, failed, obsolete or unset-source requests.
Compact arbitrary keys avoid depth-sized ancestor paths. For shared `node-path` anchors, providers
must instead expose canonical `JSON.stringify(path)` keys: at most 256 total segments, consisting
of safe nonnegative numeric segments and an optional terminal nonempty `'@attribute'`, with total key length
at most 65,536 units. Attribute anchors resolve their exact attribute key. Source highlights paint
only exact admitted matching keys and preserve bounded highlight/action admission; no global
highlight scan or fallback to a parent is performed.

Source `search(query)` delegates to optional global `search({ revision, locale, signal, query,
limit })`, returning `{ hits: [{ key }], total, exhaustive }`. It counts nodes across the complete
hierarchy, retains at most 10,000 hits/2,000,000 key units, and accepts queries up to 4,096 units.
A whitespace-only query behaves like `clearSearch()`, and a longer query matches nothing and
reports `matchCountExact: false`; neither re-projects the provider or replaces the tree with an
error. `revealSourceKey()` and `node-path` anchors also resolve while the source runtime is still
loading for the first time. Copy and highlight-action buttons inside source rows keep only
Enter/Space to themselves, so Escape and navigation keys still reach the row, the tree and any
enclosing dialog.
`total` is a known global total or `null`; `exhaustive` means every global hit was returned.
XML search reveals its first returned hit; next/previous reveal retained keys without repeating
global search. `lr-search-change` retains `{ query, matchCount, matchCountExact, activeIndex }`;
unavailable, partial, invalid and over-budget results never claim exactness. `search-status`
discloses unavailable/partial results.

Copy controls require `copyable` and callable provider `copy`. Requests include revision, locale,
signal, `maxBytes`, and `key`/`scope`: document uses `null`/`'document'`, containers `'subtree'`,
leaves `'node'`. Complete text must fit normalized `maxBytes` in UTF-8; loaded rows are never
serialized as a substitute. Provider/byte rejection gives localized feedback without clipboard
error events; current platform writes retain `lr-copy`, `lr-copy-error` and clipboard-only
`lr-error` outcomes. Source failures also use the guarded `lr-render-error` contract.

Reassign even the same source, or call a keyless `requestUpdate()`, after revision/state changes.
Locale, reconnect and adoption refresh provider authority; replacement, query changes and lifecycle
cancellation revoke older search, reveal, highlight and copy effects. Named presentation updates
reuse admitted data. Ignored aborts retain physical request permits until settlement. Source-only
parts are `source-list`, `source-row`, `source-toggle`, `source-label`, `source-status`,
`source-error` and `search-status`; `tag`, `attribute`, `attribute-name`, `attribute-value`, `text`,
`comment`, `pi`, `copy-button` and `highlight-action` remain aliases on source content where applicable.
The following parsed-document/search limits describe the legacy `xml`/`src` route.

**Properties:** `src: string = ''` — URL to fetch and parse; ignored once `xml` is set. `xml?:
string` (property only) — raw XML text to parse and render; wins over `src`, and setting it parses
synchronously. Assigning `undefined` relinquishes inline authority and immediately resumes an
already configured `src`, or exposes idle when none exists. `source: LyraXmlViewerSource` is the
readonly discriminated legacy text authority (`{ kind: 'inline', value }`, `{ kind: 'url', url }`, or
`null`). `name: string = ''` — accessible label. `expandDepth?: number` (attribute
`expand-depth`) — elements at or beyond this nesting depth (root = 0) start collapsed, so only the
levels above it start expanded; unset, nothing auto-collapses. `copyable:
boolean = false` (reflected) — shows copy-to-clipboard affordances, one for the whole document plus
one per element. `maxHeight: string = ''` (attribute `max-height`). `anchorKinds: readonly
LyraAnchorKind[] = ['node-path']` (this viewer's supported `LyraAnchor.kind` values for the shared anchor-target
contract) — each numeric path segment is the 0-based index within the parent's _element_ children,
and an optional trailing string segment `'@attrName'` addresses one existing, nonempty-named
attribute. Invalid CSS `max-height` values, declaration breaks, and `url()` are ignored. The shared
anchor-target inputs `anchor: LyraAnchor | null`, `highlights: LyraHighlight[]` and
`activeHighlightId: string | null` are inherited from `DocumentAnchorTarget`; replacing `xml`, `src`
or `treeSource` drops the previously resolved anchor target. Engine parse-error documents are
recognized by their engine namespace, so an author's own `<parsererror>` element renders as content.
Nesting deeper than 32 levels keeps the 32-level indent so deep rows stay in narrow containers.

**Methods:** `scrollToAnchor(target): Promise<boolean>` resolves a `node-path` anchor or a
`highlights` entry by id, expands its ancestors and scrolls the resolved row into view (in legacy
and provider modes alike); it resolves `false` when the document is replaced or the viewer
disconnects before the row renders.

Configurable limits:

- `maxNodes: number = 50000` (attribute `max-nodes`) — parsed document nodes;
  effective range 1–500,000.
- `maxRows: number = 5000` (attribute `max-rows`) — displayed tree rows;
  effective range 1–50,000.
- `maxBytes: number = 26214400` (attribute `max-bytes`) — UTF-8 XML input bytes, default 25 MiB;
  effective range 1–262,144,000 bytes (250 MiB).

Limits truncate finite fractions and clamp to their effective ranges; non-finite inputs use the
stated defaults. Inline and fetched XML pass byte/node/depth preflight before `DOMParser`, then
parsed-document node/depth validation. The depth ceiling remains 256. Changing `maxNodes` or
`maxBytes` revalidates the effective source; changing `maxRows` changes the rendered window.
An inline `xml` assignment parses synchronously. Fetched XML yields between preflight and parsing,
with source-generation checks after the yield; the parse itself remains synchronous.

**Legacy search methods:** `search(query)` resolves the match count via a case-insensitive substring search over
every element's tag name, attribute names/values, and own text (empty/whitespace query behaves like
`clearSearch()`), accepting at most 4,096 query code units and scanning at most 4,000,000 code
units while retaining 10,000 matches; `searchNext()`/`searchPrevious()` advance/step back through matches (wrapping);
`clearSearch()` clears the query and matches. Imperative `search()`, `searchNext()` and
`searchPrevious()` reopen the selected match and its ancestors, including manually collapsed
nodes, before scrolling. Other explicit collapse choices remain in effect, and later manual
collapse still takes precedence over default expansion. All three resolve only after the newly
active match's row has been scrolled into view (`block: 'center'`, `behavior: 'auto'` under
`prefers-reduced-motion`) — before 9.0.0 they moved `data-active-match` without ever scrolling, so
on a document taller than the viewport the reader never saw the match they had stepped to. Replacing
the XML source clears document-relative matches and emits the canonical empty `lr-search-change`;
a `search()` started right after a synchronous `xml` assignment keeps its results, and writing
`src` while `xml` has authority leaves search untouched. Changing the effective locale re-evaluates
and emits the retained query.

**Highlights:** host-supplied `highlights` are first-class here, not carried and ignored. Every entry
whose anchor is a `node-path` this document resolves tints its element row — `[part='node']` gains
`data-highlight` carrying the entry's `tone` (`accent` when omitted) — and adds a focusable
`[part='highlight-action']` button that emits `lr-highlight-activate`. The button's accessible name
is the entry's own `label` when supplied, otherwise a localized "Highlight n of m". `activeHighlightId`
adds `data-active-highlight` to the matching row. Entries are deduplicated by `id`; an entry whose
anchor kind or path this document cannot resolve is dropped whole rather than painted at some
coarser granularity; missing and non-array `path` values are included in that invalid case. An entry
inside a collapsed subtree paints once that subtree is expanded.
Painting retains at most 100 resolved entries from a 1,000-entry candidate window; an active entry
anywhere in the bounded 10,000-record host snapshot is placed first inside both ceilings.

**Events:** `lr-load` carries a `null` detail and bubbles across shadow roots after the parsed document renders;
`lr-copy` — emitted only after the owning realm's clipboard write fulfills, with
`detail: { ok: true, text }`. Clipboard absence, synchronous throws, and rejected writes instead
show the localized `copyFailed` label and emit generic `lr-error` plus `lr-copy-error` with
`detail: { ok: false, text, reason, error }`; `reason` is `'unsupported'`, `'denied'`, or `'failed'`.
Both outcomes are also announced through the shared document-level polite sink in every mode.
Fetched markup the bounded preflight rejects reports the same localized `xmlViewerParseError` as
inline input.
`lr-search-change` — `detail: { query, matchCount, matchCountExact, activeIndex }`.
`lr-render-error` — `detail: { error }`, fetching or parsing failed, including a
parse error or exceeding the node cap. `lr-anchor-result` — non-cancelable; `detail: { found:
boolean }`, fired after an `anchor` assignment or a `scrollToAnchor()` call is applied.
`lr-highlight-activate` — non-cancelable; `detail: { highlightId }`, fired when a highlight's
`[part='highlight-action']` button is activated by click or Enter/Space. `lr-text-select` is not
part of this structural tree viewer's event contract because it installs no selection binding.

**CSS parts:** `base`, `limit` (notice when the expanded tree exceeds the rendered-row limit),
`toolbar` (the whole-document copy button row, only when `copyable`),
`copy-button` (the whole-document one, or a per-node one), `tree`, `node` (`data-active` while it's
the resolved anchor target, `data-match`, `data-active-match`, `data-highlight` carrying a resolved
highlight's tone, `data-active-highlight`), `tag` (`data-match`), `attribute` (`data-active` while a
`node-path` anchor's trailing `'@attrName'` segment addresses that specific attribute — so a citation
pointing at one attribute value of a multi-attribute element stays identifiable in the rendered
tree, rather than resolving indistinguishably from the bare element path),
`attribute-name`, `attribute-value` (`data-match`), `attribute-more` (a localized `+N` count when an
element has more than the 256 attributes rendered on its row), `text` (`data-match`), `comment`, `cdata`, `pi`,
`toggle` (an element's expand/collapse button on nodes with renderable children, named by the
constant `xmlViewerToggleNode` string `Toggle {name}` while `aria-expanded` reports the state; its collapsed
chevron mirrors under effective RTL direction), `highlight-action` (the focusable button a resolved
`highlights` entry adds to its element row), `toggle-placeholder` (the empty toggle-column spacer on
leaf rows), `error`, `spinner`, and `anchor-live-region` (an aria-hidden, non-live shadow mirror of
the latest anchor-jump message; the spoken copy is appended to the shared document-level polite sink
only while the viewer and its composed ancestors are exposed to the accessibility tree).
The spinner always includes visible localized loading text alongside its decorative ring; the text
remains understandable without CSS or animation and the ring stops under reduced motion.

With `treeSource` set, additional CSS parts are `source-list` (bounded provider virtual viewport), `source-row` (flat
logical tree item and focus owner), `source-label` (row content), `source-toggle` (expand/collapse
or retry button), `source-status` (loading, full-source count or empty text), and `source-error`
(localized projection or row failure).
`search-status` discloses unavailable or partial global provider search.

**Themeable custom properties:** `--lr-xml-viewer-max-height` (default `none`) — maximum block size
of the scrollable body; also settable via the `max-height` property. In source mode an unset
property leaves a consumer value of this token in control, with a `var(--lr-size-20rem)` fallback.
`--lr-xml-viewer-active-match-color` (default `var(--lr-color-warning)`) — the solid outline on the
`[part='node']` holding the _current_ search match, leaving every other match on its dashed
`--lr-xml-viewer-match-color` outline. It is an inline `var()` fallback at the point of use rather
than a `:host` declaration, so it can be set on the element _or on any ancestor_:
`::part(node)[data-active-match]` is invalid CSS — Shadow Parts forbids an attribute selector after
`::part()` — so distinguishing the active match previously meant re-pointing the shared
`--lr-color-warning` token, which recolored every other match (and every other warning surface)
along with it. Unset, it falls back to that token, so rendering is unchanged.

`--lr-xml-viewer-match-color` (default `var(--lr-color-warning)`) — outline color of a non-active
`[part='node']` search match, and (via `color-mix`) the tint source for a matching `[part='text']`'s
background — kept distinct from `--lr-xml-viewer-active-match-color` so the non-active matches can
be recolored without touching the active one. `--lr-xml-viewer-match-bg` (default
`var(--lr-color-warning-quiet)`) — background of a matching `[part='tag']`/`[part='attribute-value']`.
Both are inline `var()` fallbacks at the point of use, so either can be set on the element or any
ancestor; unset, they fall back to the same shared tokens the rules used before.

`--lr-xml-viewer-highlight-accent-bg` (default `var(--lr-color-brand-quiet)`),
`--lr-xml-viewer-highlight-success-bg` (default `var(--lr-color-success-quiet)`),
`--lr-xml-viewer-highlight-warning-bg` (default `var(--lr-color-warning-quiet)`),
`--lr-xml-viewer-highlight-danger-bg` (default `var(--lr-color-danger-quiet)`) and
`--lr-xml-viewer-highlight-neutral-bg` (default `var(--lr-color-surface-raised)`) are the row
backgrounds of a resolved `highlights` entry per tone. The neutral default is deliberately
`--lr-color-surface-raised` and not `--lr-color-surface`: the viewer paints its own surface with the
latter, so a neutral highlight tinted with it would render as unhighlighted. `--lr-xml-viewer-highlight-active-outline` (default `var(--lr-color-brand)`) outlines the entry named
by `activeHighlightId`, and `--lr-xml-viewer-active-attribute-color` (default `var(--lr-color-brand)`)
outlines the `[part='attribute']` an attribute-addressing `node-path` anchor resolved to.
`--lr-xml-viewer-tag-color` (default `var(--lr-color-brand)`) retints every rendered `[part='tag']`
element name, independent of that outline.

`[part='toggle']`'s glyph box stays compact (`1.25rem`) while its _interactive_ box takes the shared
minimum target size as a floor via `--lr-icon-button-size`. That token is a floor, not a fixed size,
so lowering it never squashes the chevron below its own box — the visible glyph keeps its size while
the hit target follows the token, and it can never fall under the accessible minimum from this
component's own rules. A collapsed chevron mirrors when effective direction is RTL (including an
inherited `dir` change); an expanded chevron points down in either direction.

```ts
const viewer = document.querySelector("lr-xml-viewer");
viewer.xml = payload;
viewer.expandDepth = 2;
viewer.copyable = true;
await viewer.search(query);
```

By default, the node cap is 50,000 and expanded rendering stops after 5,000 rows; configure these
with `maxNodes` and `maxRows`. Node/byte/depth rejection displays a localized error and emits
`lr-render-error` instead of rendering the tree. A collapsed element's child count includes element,
text, comment, CDATA, and processing-instruction children rather than only element descendants.
Reaching the rendered-row budget shows the existing localized `limit` notice; collapse state and
the parsed document remain intact. Search still visits the complete admitted document within its
separate search budgets, while a `node-path` outside the rendered window reports `found: false`
until it can be rendered.

**Syntax tokens:** `--lr-xml-viewer-attribute-name-color` (default `var(--lr-color-chart-1)`), `--lr-xml-viewer-attribute-value-color` (default `var(--lr-color-success)`).

## `lr-document-compare`

Comparison surface for two document versions, using `lr-diff-view` for textual diffs and
`lr-document-preview` for side-by-side rendered content. The default entry registers
`lr-document-preview` the first time `view="side-by-side"` renders it;
`updateComplete` waits for that registration and the child's first render.

A nonempty host `aria-label` makes the host the sole named semantic owner: the host takes the
viewer's role through `ElementInternals` and the shadow owner drops its role and name. With an explicitly empty
host label, the shadow comparison group keeps `role="group"` and an empty name; when the attribute
is absent, it uses the localized comparison label. Dynamic host-label changes update that ownership.

**Properties:**

- `oldVersion?: DocumentCompareVersion`, `newVersion?: DocumentCompareVersion` (attribute: false) —
  the before/after inputs. `DocumentCompareVersion` extends `DocumentRef`
  (`id`, `name`, `mimeType?`, `uri?`, `version?`) with `text?: string` for diff mode and
  `highlights?: LyraHighlight[]` for its own preview pane. Each assignment becomes a frozen
  snapshot: own string `id` and `name` are required or that pane is unset; valid string optional
  fields are retained and other values are omitted. Its highlights use the shared snapshot too, so
  mutation requires reassigning a new object; re-assigning the same object is a no-op.
- `view: 'diff' | 'side-by-side' = 'diff'` (reflected) — one inline text diff or two rendered
  preview panes. Invalid property or attribute values normalize to `diff` and repair the reflected
  attribute.
- `diffLayout: 'unified' | 'split' = 'unified'` (attribute `diff-layout`, reflected) — forwarded
  to `lr-diff-view` in diff mode. Invalid property or attribute values normalize to `unified` and
  repair the reflected attribute.
- `copyable: boolean = false` — forwards the diff copy action.
- `language: string = ''`, `languages?: Record<string, ShikiLanguageInput>` (the latter
  attribute: false) — optional syntax highlighting forwarded to the diff. A runtime non-string
  `language` is treated as `''` without coercion.
- `languageLoaders?: LyraDiffView['languageLoaders']` (attribute: false) and
  `contextLines?: number` (attribute `context-lines`) — forwarded to the diff view: lazy grammar
  loaders, and how many unchanged lines stay visible around each change (unset shows every line).
- `activeHighlightId: string | null = null` (attribute `active-highlight-id`) — the highlight id
  marked active in both side-by-side preview panes.
- `withoutSyncScroll: boolean = false` (attribute `without-sync-scroll`) — by default either
  side-by-side pane's scroll fraction is proportionally mirrored to the other; `without-sync-scroll`
  turns that off.
- `anchor: LyraAnchor | string | null = null` (attribute: false) — jumps the diff view, or both
  side-by-side preview panes, to the target. Re-assigning the identical object or id does not jump
  again; call `scrollToAnchor()` for a repeat jump.
- `maxHeight: string = ''` (attribute `max-height`) — a CSS length (e.g. `"30rem"`) that overrides
  `--lr-document-compare-pane-max-height` declaratively, giving each `view="side-by-side"` pane its
  maximum block size before it scrolls internally. The value is sanitized as a CSS length, so an
  invalid one is ignored and the token default applies; the unset default `''` also defers to the
  token, so setting nothing preserves existing behaviour. In `view="diff"` it caps the diff view's
  own block size instead.

The composed diff uses the default 5,000-line limit per input. Use standalone `lr-diff-view`
when setting a different `max-lines`. Side-by-side image previews use the version name as image
alternative text. Standalone `lr-document-preview` also exposes custom `alt` and image zoom.

**Exported types:** `DocumentCompareVersion`; `LyraDocumentCompareView = 'diff' |
'side-by-side'`; `DocumentComparePaneSide = 'old' | 'new'`.

**Synchronized anchors:** activating a region highlight whose normalized id exists in the opposite
preview's trimmed, nonempty, first-wins highlight projection scrolls that pane to its corresponding
highlight, while the original `lr-highlight-activate`
continues bubbling unchanged. The shared `anchor` property drives both panes. In diff mode, split
columns already share one scroll container.

**Methods:** `scrollToAnchor(target)` jumps the diff view (a `line-range` anchor indexes its rendered
lines) or both side-by-side panes, resolving whether any found the target. `search(query)`,
`searchNext()`, `searchPrevious()` and `clearSearch()` forward to the diff view; side by side,
`search()` resolves `0`.

**Events:** `lr-copy` fires only after clipboard fulfillment (`detail: { ok: true, text }`). A
clipboard failure bubbles `lr-error` plus `lr-copy-error`
(`detail: { ok: false, text, reason, error }`) unchanged from `lr-diff-view`. Also emits
`lr-download` (`detail: { src, filename }`), `lr-highlight-activate` (`detail: { highlightId }`), and
`lr-render-error` (`detail: { error }`). In diff mode, `lr-search-change` and `lr-anchor-result`
(`detail: { found }`) bubble from the internal `lr-diff-view`; the diff view reports no text
selections, so the compare view does not emit `lr-text-select`. Side by side,
an `anchor` assignment or `scrollToAnchor()` emits one `lr-anchor-result` for the pair of panes
(`found` when either pane found the target). Pane events bubble unchanged from the pane's
`lr-document-preview`; to tell the side, look for the `[part="pane-old"]` or `[part="pane-new"]`
element in `event.composedPath()`. When both versions share one name, the two panes are
named by the localized old/new version names so the regions stay distinguishable.

**Slots:** none.

**CSS parts:** `base`, `diff`, `diff-base`, `panes`, `pane-old`, `pane-new`, `pane-header`, `pane-empty`.
In diff mode, `diff` styles the child host. Use `diff-base` to style the element that owns
the scrollbar, for example `lr-document-compare::part(diff-base) { max-block-size: 30rem; }`.

**Themeable custom properties:** `--lr-document-compare-pane-max-height` (default
`var(--lr-size-24rem)`) — maximum block size of a `side-by-side` pane before it scrolls internally.

## `lr-geojson-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Document-registry bridge that fetches, validates, and renders a GeoJSON file through `<lr-map>`'s
`dataLayers`. The canonical class is `LyraGeoJsonViewer`, with `LyraGeoJsonViewerEventMap`.
The old `lr-geojson-view` tag and `LyraGeojsonViewEventMap` type were removed in 23.0.0, and the
`LyraGeojsonView` subclass in 32.0.0; import `LyraGeoJsonViewer` instead.
The document registry renders `lr-geojson-viewer` for `application/geo+json` and `.geojson` filenames.

Responses are limited to 4 MiB (4,194,304 bytes) before `JSON.parse`. The parsed JSON must be a
`Feature`/`FeatureCollection`/bare geometry (one of `Point`,
`LineString`, `Polygon`, `MultiPoint`, `MultiLineString`, `MultiPolygon`, `GeometryCollection`);
anything else renders the localized `geojsonViewInvalid` error. On success, it walks every
value and object key first, rejecting more than 50,000 graph units, nesting beyond 64 levels, more
than 2 Mi UTF-16 units of aggregate keys/string values, or more than 4,194,304 UTF-16 units of
formatted metadata. A size preflight rejects oversized pretty metadata before full serialization
or peer handoff. It then walks every coordinate under a separate
10,000-position ceiling to compute a bounding box, seeds `center`/`zoom` from it as a placeholder, and
frames the data with `<lr-map>.fitBounds()` (size-aware, padded, antimeridian-safe, no animation) once
the map exists, then hands the parsed value to
`<lr-map>` as a single `dataLayers` entry (`sourceId: 'lr-geojson'`). The nested map explicitly uses
`engine="maplibre"`, preserving this viewer's native `maplibre-gl` peer contract independently of
`lr-map`'s modular default. There is no viewer engine-selection property. Every `lr-map-*` event
the nested map raises stays inside the viewer, so none reaches a host listener as the viewer's own;
the viewer reports its own outcome through `lr-load`, `lr-render-error` and
`lr-viewer-diagnostic`. When the optional
`maplibre-gl` peer isn't installed, it falls back to a status line plus a `<lr-json-viewer
expand-depth="2">` of the raw value instead of the map. The JSON-viewer fallback is registered
lazily only when the map peer is unavailable. Loaded documents survive disconnect/reconnect while
`src` is unchanged, and a map rebuilt after a genuine reconnect is framed to the data again (a
same-task move keeps the reader's camera); changing `src` reloads the document. Replacing `src` or
`data` retires a pending `anchor` retry aimed at the previous document.

**Large spatial datasets:** `src` remains a bounded GeoJSON document preview; it accepts neither a
tile manifest nor a catalog provider. For a million-record spatial source, keep records, indexing,
global counts and identity lookup in a host-owned service and compose a separate
[`lr-map`](components/lr-map.md) with a tiled vector style through `mapStyle`. Query style-owned rendered
features through that map's public `map` getter, then fetch a bounded selected-feature overlay or a
deliberately sized GeoJSON preview document. Keep the full source total and preview scope visible
in the host interface. The preview's feature count describes only the admitted file, and its
metadata search does not traverse the full spatial service. This composition preserves all file,
geometry and text guards above.

The root owns the named `region` landmark while loading, in fallback/error/idle states, and while a
lazy map initializes. As soon as the map constructs its canvas (before its style loads and before
`lr-map-load`), landmark ownership transfers to that canvas so there is exactly one named region; a
same-task DOM move keeps the existing canvas as the owner. Serialized metadata is locally inline-scrollable, preventing long
unbroken values from widening a 320px allocation.

**Plain data:** `data: unknown = null` (property only) accepts an already-parsed GeoJSON
`FeatureCollection`, `Feature` or bare geometry. It is admitted exactly like a fetched document:
the same shape validation and the same graph-unit, nesting, text, serialized-size and 10,000-position
ceilings, with the localized `geojsonViewInvalid` or `documentPreviewResourceTooLarge` message and
`lr-render-error` on failure. The value must be JSON-compatible plain data: `undefined`, functions,
non-finite numbers, cycles, an object reused at two places in the graph, and built-ins whose
contents live in internal slots (`Date`, `Map`, `Set`, typed arrays, `RegExp` and similar) are
rejected as invalid. The `data` getter returns a
deeply frozen snapshot.
The viewer synchronously snapshots each own data property once at assignment (rejecting own getters without invoking them), never calls `toJSON()`, and never mutates the host object; reassign a new object to change
the view. Whenever `data` is non-null it takes precedence over `src`, which
is not fetched (an in-flight load is superseded); `null` restores `src` and synchronously
supersedes a pending host-data admission. Supplied data survives
disconnect/reconnect.

**Properties:** `src: string = ''` — URL to fetch and parse; ignored while `data` is set.
`data: unknown = null` — already-parsed GeoJSON, described above. `name: string = ''` — accessible label,
used as `<lr-map>`'s `label` and the root's `aria-label` (falling back to the localized
`geojsonViewLabel` when unset; a whitespace-only `name` counts as unset). A nonempty host
`aria-label` takes precedence over `name`: it names the map, and while the map does not own the
landmark the host itself takes the `region` role through `ElementInternals` instead of a second
named shadow region.
`maxHeight: string = ''` (attribute `max-height`) is a CSS length that caps `[part="base"]` —
covering the loaded map, the serialized metadata, and the missing-peer fallback alike — by writing
`--lr-geojson-viewer-max-height` inline on it; invalid CSS `max-height` values, declaration breaks,
and `url()` are ignored. The shared
text-viewer contract adds `highlights`, `activeHighlightId`, `anchor`, and
`anchorKinds` (`['text-quote', 'fragment']`), plus `search()`, `searchNext()`, `searchPrevious()`,
`clearSearch()`, and `scrollToAnchor()` for the ordinary-DOM serialized feature metadata and status
text, independent of whether the optional map peer is available. Fragment resolution is an exact
DOM `id` lookup, but the generated metadata, status, and map output define no fragment ids, so a
fragment jump reports `found: false`. Use a text-quote anchor for serialized metadata.

**Events:**

- `lr-load` bubbles across shadow roots after a successfully parsed document renders. Its detail is `null`.
- `lr-viewer-diagnostic` reports `geojson-map-unavailable` with `fatal: false` when the JSON preview replaces the map.
- `lr-render-error` — `detail: { error }` — fetch, parse, or shape-validation failure. A missing
  optional MapLibre peer is recoverable: it keeps the serialized metadata fallback visible and fires
  only `lr-viewer-diagnostic`.
- `lr-search-change` — `detail: { query: string; matchCount: number; matchCountExact: boolean; activeIndex: number }` — fired
  whenever serialized-metadata search state changes.
- `lr-anchor-result` — `detail: { found: boolean }` — fired after an `anchor` assignment or
  `scrollToAnchor()` call is applied.
- `lr-text-select` — `detail: TextSelectDetail` (`{ text: string; anchor: LyraAnchor | null; rects:
DOMRect[] }`) — fired after a selection ends inside the serialized metadata.

`lr-highlight-activate` is not part of this registry bridge's event contract: serialized-metadata
highlights are passive and cannot be activated.

The three shared text-viewer events bubble and compose and are non-cancelable.

**CSS parts:** `base` (the root container with explicit `aria-busy="true"|"false"`), `status` (the
ordinary feature-count line, shown only in the `<lr-map>` path; a successful transition uses the
shared document-level polite sink), `metadata` (selectable/searchable serialized GeoJSON `<pre>`,
rendered in both map and fallback paths), `missing-library` (the missing-`maplibre-gl` callout shown
alongside the `lr-json-viewer` fallback; its transition uses the shared document-level assertive
sink), `error` (ordinary visible error text; later transitions use the same assertive sink),
`spinner` (a decorative skeleton plus an ordinary visually-hidden localized label; later loading
transitions use the shared document-level polite sink), and `anchor-live-region` (an aria-hidden,
non-live shadow mirror of the latest anchor-jump message; the spoken copy is appended to the shared
document-level polite sink only while the viewer and its composed ancestors are exposed to the
accessibility tree). No active live semantics are rendered in the viewer's shadow tree.

Those states carry the same visual tones the rest of this family uses rather than plain inherited
body text: `error` is `--lr-color-danger` (matching `lr-docx-viewer`/`lr-email-viewer`/
`lr-html-viewer`), `missing-library` is `--lr-color-warning` -- a missing optional peer is a degraded
but working state, since the `lr-json-viewer` fallback below it still renders the data, not a failure
-- and `status` is the quiet `--lr-color-text-quiet` metadata tone.

**Themeable custom properties:** `--lr-geojson-viewer-max-height` (default `none`) — maximum block
size of `[part="base"]`, matching every other viewer in this family. It is also settable via the
`maxHeight` property, which writes this token inline on `[part="base"]`.

The canonical tag is registered by importing `components/lr-geojson-viewer.js`. The former
`lr-geojson-view` tag-shaped, per-directory and class routes were removed in 23.0.0. Applications using them to register the viewer must use the canonical tag-shaped route.
Remote resources are capped at 4 MiB (4,194,304 bytes) before JSON parsing; exceeding that bound
surfaces the localized `documentPreviewResourceTooLarge` message instead of the map. Lyra supports
native MapLibre v5 and v6; consumers must import its CSS and configure that peer before connecting
the viewer. Installing only `@aceshooting/lyra-map` does not satisfy this viewer's native peer contract.
MapLibre v5's standard build includes its worker, while v6 is ESM-only, requires WebGL2, and needs
its module-worker URL configured for the bundler before this viewer constructs the nested map. See
`llms/components/lr-map.md` for the Vite v6 example and the other bundler variants.

## `lr-model-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Action backgrounds accept `--lr-model-viewer-action-bg`, `--lr-model-viewer-action-hover-bg` and `--lr-model-viewer-action-active-bg`.

The interactive viewport has a separate accessible name, supplied by `modelViewerViewport` (“Interactive model” in English).

Listen for `lr-render-error` for source and format failures. The viewer also emits `lr-engine-fallback` when a source, format, engine or WebGL failure leaves the alternative visible.

A bounded, static 3D model and point-cloud preview for glTF, GLB, STL, OBJ, PLY, XYZ and PCD files.
It renders with the model engine of the optional `@aceshooting/lyra-3d` companion (`pnpm add
@aceshooting/lyra-3d`), loaded through a lazy `import('@aceshooting/lyra-3d/model')`, and only for a
nonempty, supported, URL-policy-approved source: an empty `src`, an unsupported format, a blocked
URL or a browser without WebGL2 downloads neither the model nor the companion. The element has no
built-in renderer, so a visible text alternative and, whenever `src` passes the safe-download
policy, a guarded download link stay on screen in every state (idle, loading, ready, empty, failed
and context lost). The model viewer reaches the companion through the lazy model entry.
Other opted-in 3D surfaces load their own companion entries for graph, point-cloud and panorama
rendering.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-model-viewer.js';
</script>

<lr-model-viewer
  src="/models/valve.glb"
  name="valve.glb"
  alt="A ball valve with a red handle"
></lr-model-viewer>
```

**Formats.** With `format="auto"` the format comes from, in order, the `mimeType` essence
(`model/gltf+json`, `model/gltf-binary`, `model/stl`, `application/sla`, `model/obj`,
`application/x-ply`, `application/ply`, `application/x-pcd`, `application/pcd`), then a recognized
extension of `name`, then a recognized extension of `src` (query and fragment ignored). Only those
own keys count: `application/octet-stream` and prototype-like values such as `constructor` never
select a parser. XYZ has no registered MIME type and is chosen by extension or by `format="xyz"`.

**Properties:** `src: string = ''` — URL of the model; `name: string = ''` — file name used for
format detection, the download name and the region name when the host has no `aria-label`;
`mimeType: string = ''` (attribute `mime-type`); `format: 'auto' | 'gltf' | 'glb' | 'stl' | 'obj' |
'ply' | 'xyz' | 'pcd' = 'auto'` — an explicit format wins over detection, removing the attribute
returns to `auto`, and any other value fails closed with the localized unsupported-format message
before a fetch or the companion import; `alt: string = ''` — the text alternative, rendered in every
state (a built-in sentence is used when empty); `target: string = '_blank'` and `rel: string = ''`
— download link behavior; `camera?: LyraModelCamera` (attribute: false).

Writing `src`, `mimeType` or `format`, or a `name` that changes the detected format, invalidates the
current load synchronously: the in-flight request is aborted and the engine is disposed before Lit
updates, so a stale response can never publish. A display-only rename keeps the loaded model. A nonempty host `aria-label` makes the host the named `region` (through `ElementInternals`) and
the shadow region drops its role and name; an explicitly empty host label keeps the shadow region
with an empty name; otherwise `name`, then the localized `3D model` label, names the shadow region.

`LyraModelCamera` is `{ yaw, pitch, distance, target: { x, y, z } }`, the orbit camera the engine and
`lr-graph` share. Assignment copies own data fields only (accessors never run), requires finite
numbers (a `TypeError` leaves the previous camera untouched) and clamps them to the engine's orbit
ranges, so a stored camera is always safe to hand back. Assigning a camera is silent; `undefined`
or `null` removes it and the current model returns to its automatic fit. Reading `camera` returns the
current value, including the automatic fit and every user movement. An assigned camera carries over
to a replaced source; the automatic fit and user movement belong to the model they were made for, so
a new source (or a reload) fits again, and until then `camera` reads the assigned camera or
`undefined`.

**Methods:** `fit(): void` — refits the current model without emitting an event; it does nothing
until a model is ready. `retry(): void` — abandons the current attempt and reloads the same source,
including the companion import after a failed load. The failed-state button calls it.

**Events:**

- `lr-load` — `detail: { format: LyraModelFormat }`. The current model finished parsing, once per
  load. A valid model with no visible geometry also emits it and shows the localized empty message
  instead of an error. Progress is visible localized text plus a light-DOM announcement, not an event.
- `lr-render-error` — `detail: { error: unknown }`. The source or the engine failed: blocked URL,
  oversize source, failed request, rejected or unsupported file, missing companion or WebGL2, or a
  failed engine call. The raw diagnostic is only in `detail`; the viewer renders localized text.
- `lr-camera-change` — `detail: { camera: LyraModelCamera }`. The user moved the camera with a
  pointer, a key or a toolbar button (the fit button included). Assigning `camera`, `fit()` and the
  automatic fit are silent.
- `lr-engine-fallback` — `detail: { from: 'webgl', to: 'list', reason }`. The text alternative remains visible after a source or rendering failure; `reason` is `'unavailable'` (companion missing or incompatible),
  `'unsupported'` (unsupported file format or WebGL2 unavailable), `'context-lost'` or `'error'`. A lost
  context keeps its engine so a restored context resumes rendering.

All four events bubble, are composed and are not cancelable. Hover and picking are intentionally
not exposed: the engine cannot name geometry items, so the element has no selection API. The pointer drags to orbit; Shift-drag or a secondary-button drag
pans; the wheel keeps scrolling the page.

**Slots:** default — extra descriptive content, displayed after the text alternative.

**CSS parts:** `base` (the named `region`), `viewport` (the camera surface, a named `group` that is
focusable while a model is ready and described by `instructions`), `toolbar`, `control` (each camera
or retry button), `instructions`, `alternative`, `status` (visible loading, progress or completion
text), `error` (visible failure or context-lost text), `footer`, and `download`. The engine canvas
is decorative (`aria-hidden`, not focusable). Visible state text is ordinary shadow content;
transitions are spoken through the shared document-level polite and assertive sinks.

`fill: boolean = false` (reflected) fills a parent with a definite block size, such as a dialog body
or a sized flex column: the host takes `block-size: 100%`, the other rows keep their own height, and
the camera `[part="viewport"]` takes the rest, replacing `--lr-model-viewer-height` while set; give
an auto-height parent a height, as with `lr-pdf-viewer`'s `fill`.

**Themeable custom properties:** `--lr-model-viewer-height` (default `var(--lr-size-20rem)`) — block
size of `[part="viewport"]`, ignored while `fill` is set. Surfaces, text, accent and focus colors are resolved live from the
design tokens, including ancestor and shadow-host changes, `prefers-color-scheme`,
`prefers-reduced-motion` and `forced-colors`.

**Keyboard model.** While a model is ready the camera surface is a tab stop. `ArrowLeft` and
`ArrowRight` orbit horizontally by 0.1 rad (mirrored under `dir="rtl"`), `ArrowUp` and `ArrowDown`
orbit vertically, `+` or `=` zooms in (distance × 0.8), `-` zooms out (× 1.25) and `Home` refits. Keys
with Alt, Ctrl or Meta, composing keys, events from nested targets and everything inside an `inert`
ancestor are ignored. Seven native toolbar buttons (rotate left, right, up and down, zoom in, zoom
out and fit) expose the same actions and stay disabled until a model is ready. The engine receives
the live reduced-motion preference, and the only transitions the viewer adds are the shared
interactive color transitions, which reduced motion collapses.

**Security model.**

- `src` passes the shared `safeFetchUrl` policy, resolved in the element's owner realm, before any
  request; `javascript:` and other disallowed schemes render the localized "not allowed" message.
- The body is read through the shared bounded reader with a fixed 64 MiB ceiling. A larger declared
  `content-length` is rejected before reading, streamed bytes are counted, and a `src` string longer
  than 64 Mi code units (an oversized inline `data:` URL) is rejected before URL parsing.
- No model file can load an external resource or run code: the engine rejects glTF buffers and
  images, OBJ material libraries and any other reference that is not embedded before a parser runs,
  and no parser plugin or extension loader is enabled. The model file itself is the only data request.
- Every asynchronous step is guarded by a generation token, the abort signal, the connection and the
  owning document. Disconnecting or adopting the element aborts the request and disposes the engine;
  reconnecting loads again.
- Failure text is always a localized message, never the thrown message, and the download link stays
  available: it uses `safeDownloadHref`, merges the author's `rel` through `resolveGuardedRel`
  (`opener` is always removed) and adds `noopener noreferrer` whenever `target` is nonempty.

**Accepted subsets and fixed ceilings.** The engine admits a conservative subset and enforces
fixed resource ceilings before parsing: 64 MiB encoded, 256 MiB decoded (including a conservative
estimate for geometry staging), 1,000,000 vertices, 6,000,000 indices, 256 embedded resources, 4,096
pixels per texture axis, 16,777,216 pixels per texture and 67,108,864 pixels across all textures,
and 4,096 entries per repeated structure (glTF arrays, drawables, OBJ object, group and smoothing
statements, STL solids, PNG chunks and JPEG segments). glTF and GLB must be static core documents with embedded buffers and
PNG or JPEG images (no animations, skins, cameras or extensions). OBJ and glTF material or texture
files outside the file are rejected rather than fetched. PCD supports packed `rgb` color only (no
`rgba` or compressed data). PLY supports its known attributes with triangles and quads. Point clouds
with alpha or textures keep the standard materials. These are resource-admission limits, not package
size ceilings or claims of complete format support; a file outside them shows the localized
"could not be displayed" message and keeps the download link.

**Localization.** Visible text uses `modelViewerLabel`, `modelViewerAlternative`,
`modelViewerInstructions`, `modelViewerReady`, `modelViewerEmpty`, `modelViewerProgress`
(`{loaded}` and `{total}` byte counts formatted for the active locale), `modelViewerInvalid`,
`modelViewerUnsupportedFormat`, the viewport name `modelViewerViewport`, the toolbar labels
`modelViewerRotateLeft`, `modelViewerRotateRight`,
`modelViewerRotateUp`, `modelViewerRotateDown` and `modelViewerFit`, plus the shared `zoomIn`,
`zoomOut`, `retry`, `download`, `loadingDocument`, `documentPreviewEmpty`,
`documentPreviewResourceTooLarge`, `documentPreviewUrlNotAllowed` and `engine3d*` messages, all
overridable through `.strings` or `registerLyraLocale()`.

**Document viewer.** `model-viewer-register.js` registers the canonical MIME types and the seven
extensions (of `name` or `src`) with `lr-document-viewer`, never `application/octet-stream`. Its lazy
payload adapter declares `{ anchors: [], search: false, textSelect: false }` once loaded, so model
attachments open in place; any other file keeps the existing attachment fallback.
`LyraModelDocumentRendererPayload` (`kind: 'model'`) carries the file, an optional `format` and an
optional `camera`; `file.alt` becomes the text alternative.

```ts
import type { LyraDocumentRendererPayload } from '@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js';

const payload = {
  kind: 'model',
  file: { name: 'valve.glb', mimeType: 'model/gltf-binary', src: '/models/valve.glb', alt: 'A ball valve' },
} satisfies LyraDocumentRendererPayload;

html`<lr-document-viewer open .payload=${payload}></lr-document-viewer>`;
```

## Content Security Policy

Merge these directives into the application's policy; list only the viewers you use.

- For viewers that load `src` with `fetch()`, list the source origin in `connect-src`. Allow
  `connect-src blob:` when passing an app-created `blob:` URL to those viewers, or
  `connect-src data:` for a fetched `data:` URL. Direct local bytes in the document preview,
  document viewer, PDF viewer, and DOCX viewer use the in-memory path.
- `lr-document-preview` loads image sources through `img-src`. Displaying a local raster image
  needs `img-src blob:` even when the input is supplied as `data`.
- `lr-notebook-viewer` renders `image/png` and `image/jpeg` outputs as `data:` images, and
  `lr-docx-viewer` shows the images mammoth inlines as `data:` URIs: both need `img-src data:`.
- `lr-pdf-viewer` runs PDF.js in a worker, so the `worker-src` URL's origin (or `blob:` for a
  bundler-emitted `blob:` worker) needs `worker-src` (falls back to `child-src`, then `script-src`).
  PDF.js also probes eval support with `new Function`, which this component leaves at the PDF.js
  default: without `'unsafe-eval'` the probe reports a violation and PDF.js falls back to its
  non-eval path, so the document still renders.
- `lr-ebook-viewer` renders each chapter in an epub.js iframe that inherits the page policy and
  adds its own (`default-src 'none'`, so a book can reach no network). The page must therefore
  allow what the book's archived resources become: `img-src blob: data:`, `media-src blob: data:`,
  `font-src blob: data:` and `style-src 'unsafe-inline' blob:`.

## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-viewers-archive-viewer-archive-viewer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/archive-viewer/archive-viewer.class.js`.
  `ArchiveEntry {
    name: string;
    dir: boolean;
    size: number;
  }`

- **`components-viewers-calendar-viewer-calendar-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-calendar-viewer.js`.
  `clearIcalCache(): void`
  Import: `@aceshooting/lyra-ui/components/lr-calendar-viewer.js`.
  `IcalApi {
    parse(source: string): unknown;
    Component: new (data: unknown) => IcalComponentApi;
    Event: new (component: unknown) => IcalEventApi;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-calendar-viewer.js`.
  `IcalComponentApi {
    getAllSubcomponents(name: string): unknown[];
  }`
  Import: `@aceshooting/lyra-ui/components/lr-calendar-viewer.js`.
  `IcalEventApi {
    uid?: string;
    summary?: string;
    startDate?: IcalTimeApi;
    endDate?: IcalTimeApi;
    location?: string;
    description?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-calendar-viewer.js`.
  `IcalTimeApi {
    toJSDate(): Date;
    isDate?: boolean;
    year?: number;
    month?: number;
    day?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-calendar-viewer.js`.
  `loadIcalDeps(importIcal?: () => Promise<unknown>): Promise<IcalApi | null>`
  Import: `@aceshooting/lyra-ui/components/lr-calendar-viewer.js`.
  `loadIcal(): Promise<IcalApi | null>`

- **`components-viewers-calendar-viewer-calendar-viewer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/calendar-viewer/calendar-viewer.class.js`.
  `ParsedCalendarEvent {
    uid: string;
    summary: string;
    start: Date | null;
    end: Date | null;
    startKind: ParsedCalendarTimeKind | null;
    endKind: ParsedCalendarTimeKind | null;
    location: string;
    description: string;
  }`
  `LyraCalendarViewerEventRecord {
    id?: string;
    title: string;
    start: string;
    end?: string;
    allDay?: boolean;
    location?: string;
    description?: string;
  }`

- **`components-viewers-contact-viewer-vcard-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-contact-viewer.js`.
  `parseVCards(text: string, options?: number | ParseVCardsOptions): VCardContact[]`
  Import: `@aceshooting/lyra-ui/components/lr-contact-viewer.js`.
  `ParseVCardsOptions {
    maxContacts?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-contact-viewer.js`.
  `VCardAddress {
    poBox: string;
    extendedAddress: string;
    streetAddress: string;
    locality: string;
    region: string;
    postalCode: string;
    country: string;
    types: string[];
  }`
  Import: `@aceshooting/lyra-ui/components/lr-contact-viewer.js`.
  `VCardContact {
    fn: string;
    n?: VCardName;
    org: string[];
    tel: VCardTypedValue[];
    email: VCardTypedValue[];
    adr: VCardAddress[];
  }`
  Import: `@aceshooting/lyra-ui/components/lr-contact-viewer.js`.
  `VCardName {
    familyNames: string;
    givenNames: string;
    additionalNames: string;
    honorificPrefixes: string;
    honorificSuffixes: string;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-contact-viewer.js`.
  `VCardTypedValue {
    value: string;
    types: string[];
  }`

- **`components-viewers-dataset-viewer-dataset-viewer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/dataset-viewer/dataset-viewer.class.js`.
  `DatasetTable {
    fields: string[];
    rows: Record<string, string>[];
  }`

- **`components-viewers-document-compare-document-compare-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/document-compare/document-compare.class.js`.
  `DocumentCompareVersion extends DocumentRef {
    readonly text?: string;
    readonly highlights?: readonly LyraHighlight[];
    // Inherited from DocumentRef.
    id: string;
    name: string;
    mimeType?: string;
    uri?: string;
    version?: string;
  }`

- **`components-viewers-document-viewer-anchors-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-document-viewer.js`.
  `AnchorResultDetail {
    found: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-document-viewer.js`.
  `AnchorTargetCapabilities {
    anchors?: LyraAnchorKind[];
    search?: boolean;
    textSelect?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-document-viewer.js`.
  `HighlightActivateDetail {
    highlightId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-document-viewer.js`.
  `LyraHighlight {
    readonly id: string;
    readonly anchor: LyraAnchor;
    readonly label?: string;
    readonly note?: string;
    readonly tone?: LyraHighlightTone;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-document-viewer.js`.
  `TextSelectDetail {
    readonly text: string;
    readonly anchor: LyraAnchor | null;
    readonly rects: readonly TextSelectRect[];
  }`
  Import: `@aceshooting/lyra-ui/components/lr-document-viewer.js`.
  `TextSelectRect {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly left: number;
  }`

- **`components-viewers-document-viewer-registry-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `adaptDocumentRenderer(candidate: LyraResolvedDocumentRendererDefinition, file: LyraDocumentFile, supplied?: LyraDocumentRendererPayload): LyraAdaptedDocumentRenderer`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `clearDocumentRenderers(): void`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `createDocumentRendererAdapter<K extends LyraDocumentRendererPayloadKind>(definition: LyraDocumentRendererAdapterDefinition<K>): LyraDocumentRendererAdapter`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `createDocumentRendererRegistry(overrides?: Iterable<readonly [string, LyraDocumentRendererDefinition]>): DocumentRendererRegistry`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `DirectDocumentRendererDefinition extends DocumentRendererDefinitionBase {
    readonly render: (file: LyraDocumentFile) => unknown;
    readonly capabilities?: AnchorTargetCapabilities;
    readonly adapter?: never;
    readonly load?: never;
    readonly rendererKind?: never;
    // Inherited from DocumentRendererDefinitionBase.
    readonly matches?: (file: LyraDocumentFile) => boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `findDocumentRenderer(file: LyraDocumentFile, registry?: DocumentRendererRegistry): LyraDocumentRendererDefinition | undefined`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `getDefaultDocumentRendererRegistry(): DocumentRendererRegistry`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LazyAdaptedDocumentRendererDefinition extends DocumentRendererDefinitionBase {
    readonly render?: never;
    readonly adapter?: never;
    readonly capabilities?: never;
    readonly rendererKind: 'adapted';
    readonly load: () => Promise<LyraAdaptedDocumentRendererDefinition | {
      default: LyraAdaptedDocumentRendererDefinition;
    }>;
    // Inherited from DocumentRendererDefinitionBase.
    readonly matches?: (file: LyraDocumentFile) => boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LazyDocumentRendererDefinition extends DocumentRendererDefinitionBase {
    readonly render?: never;
    readonly adapter?: never;
    readonly rendererKind?: never;
    readonly capabilities?: AnchorTargetCapabilities;
    readonly load: () => Promise<DirectDocumentRendererDefinition | {
      default: DirectDocumentRendererDefinition;
    }>;
    // Inherited from DocumentRendererDefinitionBase.
    readonly matches?: (file: LyraDocumentFile) => boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `loadDocumentRenderer(candidate: DirectDocumentRendererDefinition | LazyDocumentRendererDefinition): Promise<DirectDocumentRendererDefinition>;
  loadDocumentRenderer(candidate: LyraAdaptedDocumentRendererDefinition | LazyAdaptedDocumentRendererDefinition): Promise<LyraAdaptedDocumentRendererDefinition>;
  loadDocumentRenderer(candidate: LyraDocumentRendererDefinition): Promise<LyraResolvedDocumentRendererDefinition>;`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LyraAdaptedDocumentRendererDefinition extends DocumentRendererDefinitionBase {
    readonly adapter: LyraDocumentRendererAdapter;
    readonly render?: never;
    readonly capabilities?: never;
    readonly load?: never;
    readonly rendererKind?: never;
    // Inherited from DocumentRendererDefinitionBase.
    readonly matches?: (file: LyraDocumentFile) => boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LyraAdaptedDocumentRenderer {
    readonly payload: LyraDocumentRendererPayload;
    readonly capabilities?: AnchorTargetCapabilities;
    readonly render: () => unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LyraAvDocumentRendererPayload {
    readonly kind: 'av';
    readonly file: LyraDocumentFile;
    readonly cues: readonly LyraAvCue[];
    readonly tracks: readonly LyraAvTrack[];
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LyraDocumentFile {
    readonly name: string;
    readonly mimeType: string;
    readonly src: string;
    readonly data?: Blob;
    readonly workerSrc?: string;
    readonly anchor?: LyraAnchor | string;
    readonly highlights?: readonly LyraHighlight[];
    readonly alt?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LyraDocumentRendererAdapterDefinition<K extends LyraDocumentRendererPayloadKind> {
    readonly kind: K;
    readonly adapt: (file: LyraDocumentFile, supplied?: LyraDocumentRendererPayload) => LyraDocumentRendererPayloadFor<K>;
    readonly capabilities: (payload: LyraDocumentRendererPayloadFor<K>) => AnchorTargetCapabilities | undefined;
    readonly render: (payload: LyraDocumentRendererPayloadFor<K>) => unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LyraDocumentRendererAdapter {
    readonly kind: LyraDocumentRendererPayloadKind;
    readonly [DOCUMENT_RENDERER_ADAPTER]: true;
    adapt(file: LyraDocumentFile, supplied?: LyraDocumentRendererPayload): LyraDocumentRendererPayload;
    capabilities(payload: LyraDocumentRendererPayload): AnchorTargetCapabilities | undefined;
    render(payload: LyraDocumentRendererPayload): unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LyraGenericDocumentRendererPayload {
    readonly kind: 'document';
    readonly file: LyraDocumentFile;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `LyraModelDocumentRendererPayload {
    readonly kind: 'model';
    readonly file: LyraDocumentFile;
    readonly format?: LyraModelFormat;
    readonly camera?: LyraModelCamera;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `registerDocumentRenderer(key: string, definition: DirectDocumentRendererDefinition | LazyDocumentRendererDefinition): void;
  registerDocumentRenderer(key: string, definition: LyraAdaptedDocumentRendererDefinition | LazyAdaptedDocumentRendererDefinition): void;
  registerDocumentRenderer(key: string, definition: LyraDocumentRendererDefinition): void;`
  Import: `@aceshooting/lyra-ui/components/viewers/document-viewer/registry.js`.
  `snapshotLyraDocumentRendererPayload(value: LyraDocumentRendererPayload): LyraDocumentRendererPayload;
  snapshotLyraDocumentRendererPayload(value: LyraDocumentRendererPayloadInput): LyraDocumentRendererPayload;`
  The input accepts the same payload kinds as `LyraDocumentRendererPayload`. Each kind also accepts
  a `file` with optional `src` and required `data: Blob | ArrayBuffer`. The snapshot gives renderer
  callbacks a string `src` and stores supplied local bytes as a `Blob`.

- **`utils-docx-zip-admission-contracts`** — Shared DOCX ZIP admission metadata and validation.
  Import: `@aceshooting/lyra-ui/utils/docx-zip-admission.js`.
  `DocxZipEntry { name: string; size: number; packed: number; crc: number; method: number; flags: number; offset: number; start: number; end: number }`
  `inspectDocxZip(bytes: Uint8Array, signal?: AbortSignal, requireParts?: boolean): DocxZipEntry[]`
  `validDocxZipName(name: string): boolean`

- **`components-viewers-docx-viewer-docx-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-docx-viewer.js`.
  `clearDocxDepsCache(): void`
  Import: `@aceshooting/lyra-ui/components/lr-docx-viewer.js`.
  `DocxDeps {
    mammoth: MammothApi | undefined;
    DOMPurify: HtmlSanitizer | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-docx-viewer.js`.
  `getDocxDepsIfLoaded(): DocxDeps | undefined`
  Import: `@aceshooting/lyra-ui/components/lr-docx-viewer.js`.
  `loadDocxDeps(): Promise<DocxDeps>`
  Import: `@aceshooting/lyra-ui/components/lr-docx-viewer.js`.
  `loadMammothAndSanitizer(importMammoth?: () => Promise<unknown>, importDompurify?: () => Promise<unknown>): Promise<DocxDeps>`
  Import: `@aceshooting/lyra-ui/components/lr-docx-viewer.js`.
  `MammothApi {
    convertToHtml(input: {
      arrayBuffer: ArrayBuffer;
    }): Promise<{
      value: string;
      messages: unknown[];
    }>;
  }`

- **`components-viewers-docx-viewer-docx-viewer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/docx-viewer/docx-viewer.class.js`.
  `DocxHeadingItem {
    id: string;
    label: string;
    level: number;
  }`

- **`components-viewers-ebook-viewer-ebook-viewer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/ebook-viewer/ebook-viewer.class.js`.
  `EbookTocItem {
    id: string;
    label: string;
    href: string;
    level: number;
  }`

- **`components-viewers-email-viewer-email-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-email-viewer.js`.
  `clearEmailDepsCache(): void`
  Import: `@aceshooting/lyra-ui/components/lr-email-viewer.js`.
  `EmailDeps {
    PostalMime: PostalMimeApi | undefined;
    DOMPurify: HtmlSanitizer | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-email-viewer.js`.
  `getEmailDepsIfLoaded(): EmailDeps | undefined`
  Import: `@aceshooting/lyra-ui/components/lr-email-viewer.js`.
  `loadEmailAndSanitizer(importPostalMime?: () => Promise<unknown>, importDompurify?: () => Promise<unknown>): Promise<EmailDeps>`
  Import: `@aceshooting/lyra-ui/components/lr-email-viewer.js`.
  `loadEmailDeps(): Promise<EmailDeps>`
  Import: `@aceshooting/lyra-ui/components/lr-email-viewer.js`.
  `PostalAddressApi {
    name?: string;
    address?: string;
    group?: PostalAddressApi[];
  }`
  Import: `@aceshooting/lyra-ui/components/lr-email-viewer.js`.
  `PostalAttachmentApi {
    filename?: string | null;
    mimeType?: string;
    content: ArrayBuffer | Uint8Array | string;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-email-viewer.js`.
  `PostalMessageApi {
    html?: string;
    text?: string;
    from?: PostalAddressApi;
    to?: PostalAddressApi[];
    subject?: string;
    date?: string;
    attachments?: PostalAttachmentApi[];
  }`
  Import: `@aceshooting/lyra-ui/components/lr-email-viewer.js`.
  `PostalMimeApi {
    parse(input: ArrayBuffer): Promise<PostalMessageApi>;
  }`

- **`components-viewers-email-viewer-email-viewer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/email-viewer/email-viewer.class.js`.
  `LyraEmailAttachmentOpenDetail {
    readonly attachment: Readonly<{
      filename: string;
      mimeType: string;
      content?: Blob;
    }>;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/email-viewer/email-viewer.class.js`.
  `ParsedEmailAttachment {
    filename: string;
    mimeType: string;
    size: number;
    content?: Uint8Array;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/email-viewer/email-viewer.class.js`.
  `ParsedEmail {
    from: string;
    to: string;
    subject: string;
    date: string;
    bodyHtml: string | null;
    bodyText: string | null;
    attachments: ParsedEmailAttachment[];
  }`

- **`components-viewers-highlight-layer-highlight-layer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/highlight-layer/highlight-layer.class.js`.
  `HighlightLayerItem {
    readonly id: string;
    readonly rects: readonly Readonly<{
      x: number;
      y: number;
      width: number;
      height: number;
    }>[];
    readonly label?: string;
    readonly tone?: LyraHighlightTone;
  }`

- **`components-viewers-include-include-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/include/include.class.js`.
  `LyraIncludeErrorDetail {
    status: number;
    reason: LyraIncludeErrorReason;
    error?: unknown;
  }`

- **`components-viewers-model-viewer-contracts`** — Supporting data types for `<lr-model-viewer>`.
  Import: `@aceshooting/lyra-ui/components/viewers/model-viewer/model-viewer.class.js`.
  `LyraModelCamera {
    readonly yaw: number;
    readonly pitch: number;
    readonly distance: number;
    readonly target: { readonly x: number; readonly y: number; readonly z: number };
  }`
  `LyraModelFormat` is `'gltf' | 'glb' | 'stl' | 'obj' | 'ply' | 'xyz' | 'pcd'`, and
  `LyraModelFormatPreference` is `'auto' | LyraModelFormat`. `LyraModelViewerEventMap` types the four
  events above.
  `Engine3dFallbackDetail` (documented with the shared optional-renderer contracts in `retrieval.md`)
  types the `lr-engine-fallback` detail.

- **`components-viewers-page-rail-page-rail-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/page-rail/page-rail.class.js`.
  `LyraPageViewerSnapshot {
    readonly identity: number;
    readonly status: LyraPageViewerStatus;
    readonly page: number;
    readonly pageCount: number;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/page-rail/page-rail.class.js`.
  `LyraPageViewerStateChangeDetail {
    readonly snapshot: LyraPageViewerSnapshot;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/page-rail/page-rail.class.js`.
  `PageThumbnailRenderHandle {
    dispose(): void;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/page-rail/page-rail.class.js`.
  `PageThumbnailSource extends EventTarget {
    page: number;
    readonly pageViewerSnapshot?: LyraPageViewerSnapshot;
    renderPageThumbnail?(page: number, canvas: HTMLCanvasElement, options?: {
      width?: number;
    }): Promise<boolean>;
    renderPageThumbnailToContainer?(page: number, container: HTMLElement, options?: {
      width?: number;
    }): Promise<PageThumbnailRenderHandle | false>;
  }`

- **`components-viewers-pdf-viewer-pdf-annotation-model-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-pdf-viewer.js` (re-exported from the annotation model).
  `LyraPdfAnnotation {
    readonly id: string;
    readonly kind: LyraPdfAnnotationKind;
    readonly page: number;
    readonly text?: string | undefined;
    readonly rects?: readonly LyraPdfRect[] | undefined;
    readonly rect?: LyraPdfRect | undefined;
    readonly point?: LyraPdfPoint | undefined;
    readonly strokes?: readonly (readonly LyraPdfPoint[])[] | undefined;
    readonly field?: string | undefined;
  }` where `LyraPdfAnnotationKind = 'highlight' | 'ink' | 'rect' | 'note' | 'signature'`,
  `LyraPdfPoint = readonly [number, number]` and `LyraPdfRect = readonly [number, number, number, number]`.

- **`components-viewers-pdf-viewer-pdf-viewer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/pdf-viewer/pdf-viewer.class.js`.
  `PdfOutlineItem {
    title: string;
    page?: number;
    children?: PdfOutlineItem[];
  }`
  `LyraPdfAnnotationRequestDetail {
    readonly annotation: LyraPdfAnnotation;
    readonly previous?: LyraPdfAnnotation | undefined;
    readonly source: LyraPdfAnnotationRequestSource;
    readonly image?: string | undefined;
  }` where `LyraPdfAnnotationRequestSource = 'user' | 'undo' | 'redo'`.
  `LyraPdfAnnotationChangeDetail {
    readonly annotations: readonly LyraPdfAnnotation[];
    readonly action: 'create' | 'update' | 'delete';
    readonly annotation: LyraPdfAnnotation;
    readonly source: LyraPdfAnnotationRequestSource;
  }`
  `LyraPdfFormFieldChangeDetail {
    readonly name: string;
    readonly value: LyraPdfFormValue;
    readonly values: LyraPdfFormValues;
  }` where `LyraPdfFormValue = string | boolean | readonly string[]` and
  `LyraPdfFormValues = Readonly<Record<string, LyraPdfFormValue>>`.

- **`components-viewers-pptx-viewer-pptx-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `adaptPptxViewer(value: unknown): PptxViewerAdapter | null`
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `getPptxRenderer(): Promise<PptxRendererModule | null>`
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `loadPptxRenderer(importer?: () => Promise<unknown>): Promise<PptxRendererModule | null>`
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `PptxRendererModule {
    PptxViewer: {
      open(input: ArrayBuffer, container: HTMLElement, options?: Record<string, unknown>): Promise<PptxViewerApi>;
    };
    RECOMMENDED_ZIP_LIMITS: Readonly<PptxZipLimits>;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `PptxSearchHighlightHandle {
    dispose(): void;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `PptxTextSearchResult {
    readonly slideIndex: number;
    readonly nodeId: string;
    readonly matchStart: number;
    readonly matchEnd: number;
    readonly text: string;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `PptxThumbnailHandle {
    readonly ready: Promise<void>;
    dispose(): void;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `PptxViewerAdapter {
    readonly slideCount: number;
    readonly currentSlideIndex: number;
    goToSlide(index: number, scrollOptions?: ScrollIntoViewOptions): Promise<void>;
    slidePaths?(): readonly string[] | null;
    searchText(query: string, options?: {
      matchCase?: boolean;
    }): PptxTextSearchResult[];
    highlightSearchResult(result: PptxTextSearchResult, options?: {
      scrollIntoView?: boolean | ScrollIntoViewOptions;
    }): Promise<PptxSearchHighlightHandle | null>;
    renderThumbnailToContainer(index: number, container: HTMLElement, options?: {
      width?: number;
    }): PptxThumbnailHandle | null;
    clearSearchHighlights(): void;
    subscribe(listener: (event: PptxViewerAdapterEvent) => void): () => void;
    setFitMode?(mode: PptxFitMode): Promise<boolean>;
    setZoom?(percent: number): Promise<boolean>;
    destroy(): void;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `PptxViewerApi extends EventTarget {
    slideCount: number;
    currentSlideIndex: number;
    goToSlide(index: number, scrollOptions?: ScrollIntoViewOptions): Promise<void> | void;
    readonly presentationData?: {
      readonly slides?: unknown;
    } | null;
    searchText(query: string, options?: {
      matchCase?: boolean;
    }): PptxTextSearchResult[];
    highlightSearchResult(result: PptxTextSearchResult, options?: {
      scrollIntoView?: boolean | ScrollIntoViewOptions;
    }): Promise<PptxSearchHighlightHandle | null>;
    renderThumbnailToContainer(index: number, container: HTMLElement, options?: {
      width?: number;
    }): PptxThumbnailHandle | null;
    clearSearchHighlights(): void;
    destroy(): void;
    setZoom?(percent: number): Promise<void> | void;
    setFitMode?(mode: PptxFitMode): Promise<void> | void;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-loader.js`.
  `PptxZipLimits {
    maxEntries: number;
    maxEntryUncompressedBytes: number;
    maxTotalUncompressedBytes: number;
    maxMediaBytes: number;
    maxConcurrency: number;
  }`

- **`components-viewers-spreadsheet-viewer-spreadsheet-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-spreadsheet-viewer.js`.
  `clearSheetJsCache(): void`
  Import: `@aceshooting/lyra-ui/components/lr-spreadsheet-viewer.js`.
  `loadSheetJsCached(): Promise<SheetJsApi | null>`
  Import: `@aceshooting/lyra-ui/components/lr-spreadsheet-viewer.js`.
  `loadSheetJs(importXlsx?: () => Promise<unknown>): Promise<SheetJsApi | null>`
  Import: `@aceshooting/lyra-ui/components/lr-spreadsheet-viewer.js`.
  `SheetJsApi {
    read(input: ArrayBuffer, options?: Record<string, unknown>): SheetJsWorkbook;
    utils: {
      sheet_to_json(sheet: unknown, options?: Record<string, unknown>): unknown;
    };
  }`
  Import: `@aceshooting/lyra-ui/components/lr-spreadsheet-viewer.js`.
  `SheetJsWorkbook {
    SheetNames: string[];
    Sheets: Record<string, unknown>;
  }`

- **`components-viewers-spreadsheet-viewer-spreadsheet-viewer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/spreadsheet-viewer/spreadsheet-viewer.class.js`.
  `SpreadsheetViewerWorkbook {
    sheets: {
      name: string;
      rows: unknown[][];
    }[];
  }`

- **`components-viewers-viewer-diagnostics-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/viewers/docx-viewer/docx-viewer.class.js`.
  `LyraViewerDiagnosticEventDetail {
    readonly diagnostic: LyraViewerDiagnostic;
  }`
  Import: `@aceshooting/lyra-ui/components/viewers/docx-viewer/docx-viewer.class.js`.
  `LyraViewerDiagnostic {
    readonly code: LyraViewerDiagnosticCode;
    readonly severity: LyraViewerDiagnosticSeverity;
    readonly fatal: boolean;
    readonly source: 'dompurify' | 'maplibre-gl' | 'mammoth' | 'papaparse' | 'pdfjs-dist' | 'pptx-renderer';
    readonly cause: unknown;
    readonly page?: number;
    readonly nodeId?: string;
  }`

## `lr-docx-editor`

Companion element from `@aceshooting/lyra-docs`: an in-browser `.docx` editor driven by a session from `createDocxSession()`. The package root registers nothing; import `@aceshooting/lyra-docs/docx/editor` and `@aceshooting/lyra-docs/docx/editor.css`. Its attributes, events, parts and custom properties are in `packages/lyra-docs/custom-elements.json` and the generated per-tag page; the foundation guide (`llms/shared.md`) covers command search, the review panels and toolbar placement.

## `lr-openapi-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

The `hashPrefix` property (`hash-prefix` attribute) namespaces operation fragments.

**Properties:** `spec: unknown` (property only; takes precedence over `src`, and a `src` change is
ignored while it is set), `src: string = ''`, `hashPrefix: string = ''` (attribute `hash-prefix`),
`operationFetcher?: OpenapiOperationFetcher` (property only) and `clients?: readonly string[]`
(property only; copied and frozen on assignment, keeping at most 8 own string entries of up to 64
characters, so later mutation has no effect; a non-array value, or an array with an accessor entry,
is ignored). Experimental.

**CSS parts:** `base` wraps the reference, `error` shows the localized load error, `spinner` exposes the loading indicator, and `operation` contains the selected endpoint.

A host `aria-label` names the viewer, which is then exposed as a region; without one, `[part="base"]` exposes a region named by the document title or the localized viewer fallback. Composed events from the
embedded schema and code-block views, and `input` events from its search, parameter and body
fields, stay inside the viewer. Local JSON pointers may address array items by index. While a
request is pending, keyboard focus on **Try it** moves to **Cancel**, and back to **Try it** when the
request settles or is cancelled. A response whose `status` is not an integer from 0 to 999 is shown
as a failure. Every execution outcome and every failed source is announced, even when it repeats.
A same-task DOM move keeps the loaded reference, search, expanded operation and pending request;
`hash-prefix` adds a `hashchange` listener only while it is set.

The optional request handler uses `OpenapiOperationFetcher = (request: OpenapiOperationRequest) => Response | Promise<Response>`.
Its request is `OpenapiOperationRequest { readonly method: string; readonly path: string; readonly operationId: string;
readonly parameters: readonly Readonly<{ name: string; location: string; value: string }>[];
readonly body: string; readonly signal: AbortSignal }`.

Import `@aceshooting/lyra-ui/components/lr-openapi-viewer.js` to browse an OpenAPI 3 JSON reference inside a shadow root. Supply an object through `.spec` or a document URL through `src`. A defined `spec` takes precedence. URL loading uses the viewer URL policy, the browser's default same-origin credentials, and a 4 MiB limit. Search by method, path, operation ID, summary, or first tag, then expand an operation to inspect parameters, request and response schemas, JSON examples, and authored `x-codeSamples`. Set `.clients` to an array of sample language names to filter those samples. Set `hash-prefix="reference"` to share an expanded operation using a URL fragment such as `#reference/GET%20%2Fbooks`. Local JSON pointers resolve at path item, parameter, request, response, example and schema entry points; a pointer to an array stays a literal reference. External references remain text. Browsing is passive. To enable **Try it**, provide a property-only `operationFetcher(request)` that returns a `Response` or a promise of one. Submission passes the method, path template, operation ID, named parameter values (including their location), raw request body and abort signal. The host chooses destinations, substitutes parameters, applies authorization and sends the request. Each parameter accepts 2,048 characters and the body accepts 16,384. The viewer displays the HTTP status and up to 64 KiB of response text; oversized responses display an error. Cancellation, switching operations, replacing the source or handler, and disconnecting invalidate the pending result.

```js
viewer.operationFetcher = ({ method, path, signal }) => {
  if (method === 'GET' && path === '/books') return fetch('/books', { signal });
  return new Response(null, { status: 403 });
};
```

With `.clients = ['http', 'javascript', 'curl']`, missing authored samples are filled by generated method/path templates targeting `example.invalid`. Other languages require an authored sample. With no client list, the viewer shows authored samples, or an HTTP template when none are supplied.

The viewer admits up to 1,000 operations. Each operation displays up to 64 inherited and 64 operation parameters, 32 responses, 12 media types per body, four named examples per media type, and eight code samples. Oversized or cyclic examples have no preview.
