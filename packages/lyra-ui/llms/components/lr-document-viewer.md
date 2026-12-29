<!-- GENERATED from llms/viewers/lr-document-viewer.md -->

# `lr-document-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-document-viewer.js';` (stable alias, registers tag)
- **Class** `LyraDocumentViewer`, unregistered from `@aceshooting/lyra-ui/components/viewers/document-viewer/document-viewer.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `suppressDownload` / `suppress-download` since `unreleased`; use property `without-download`; removal not before `41.0.0` — Hiding an optional action uses the shared without- prefix.
- **Optional peers** none
- **Themeable via** 4 parts, 5 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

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
- `fit?: LyraPdfViewerFit` (reflected; `'none' | 'width' | 'page'`) — page fitting mode forwarded
  to fit-capable renderers such as `<lr-pdf-viewer>`. When set, takes precedence over
  `payload.file.fit`; when unset, `payload.file.fit` or the renderer's own default applies.
  Unsupported values normalize to unset.
- `toolbar?: LyraPdfViewerToolbar` (reflected; `'standard' | 'compact'`) — toolbar layout forwarded
  to `<lr-pdf-viewer>`. When set, takes precedence over `payload.file.toolbar`; when unset,
  `payload.file.toolbar` or the renderer's own default applies. Unsupported values normalize to
  unset.
- `fill: boolean = false` (reflected) — fills a definite-height container when `inline` is set and
  forwards fill layout to fill-capable renderers such as `<lr-pdf-viewer>`. When `true`, takes
  precedence over `payload.file.fill`; when `false`, `payload.file.fill` applies if set.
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
- `withoutDownload: boolean = false` (attribute `without-download`, reflected; deprecated alias
  `suppressDownload` / `suppress-download`, not reflected) — leaves out the viewer's download
  action, for example where readers may view a document but not export it. It hides a control and
  protects nothing, since the browser has already received the file. Actions of the open renderer,
  such as downloading an archive entry, are unaffected.
- `links?: LyraViewerLinks` (`'event' | 'off' | 'native'`) — external link policy forwarded and
  kept synchronized onto link-capable registered renderers (`lr-pdf-viewer`, `lr-pptx-viewer`,
  `lr-notebook-viewer`, `lr-ebook-viewer`, `lr-docx-viewer`, `lr-html-viewer`, `lr-email-viewer`)
  and applied to raw anchors rendered inside `[part="body"]`. When unset, each built-in viewer keeps
  its own default and raw anchors default to `'event'`. In a custom renderer's output, `mailto:`
  links, and same-origin `blob:` links that carry `download`, stay with the browser unless `links` is
  `'off'`. An HTTP(S) link with `download` is reported by `lr-link-activate` like any other, because
  browsers ignore `download` across origins. Every other address is blocked. The other built-in
  viewers and the fallback preview show addresses as text. A click with or without a modifier key, a
  middle click and Enter are all reported, also on `area`, SVG and MathML links. The viewer's own download
  link is not. A custom renderer that opens windows or adds a frame handles those links itself.
  Instance-level `.strings` overrides are likewise forwarded and kept synchronized onto the active registered renderer as well as the shell
  dialog and fallback preview.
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
  The name itself is not
  dialog-scoped in this library: nesting this viewer inside a consumer's own `<lr-dialog>` means
  that dialog's `lr-close` listener also observes this event — see `<lr-dialog>`'s own `lr-close`
  section (in `overlays.md`) for the full list of emitters and the guard pattern. This `lr-close`
  is not cancelable, and it is the viewer's only dismissal report: the shell dialog's own
  `lr-show`, `lr-after-show`, `lr-initial-focus`, `lr-close-request`, `lr-hide`, and
  `lr-after-hide` stay inside the viewer. A registered renderer's descendant dialog keeps those
  events on their normal composed path.
- `lr-download` — `detail: { src, filename }`, emitted when the native safe download action is
  activated. The browser download itself is handled by the link.
- `lr-link-activate` — cancelable, `detail: { href: string }`. Composed through from link-capable
  registered renderers (PDF, PPTX, notebook, EPUB, DOCX, HTML, email) or emitted when a raw
  external HTTP(S) anchor inside `[part="body"]` is activated. Cancel to veto opening in `'native'`
  mode.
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
  (`{ pageCount }` PDF, `{ slideCount }` PPTX, `{ cellCount, language }` notebook, `{ format }` model,
  `{ duration, kind }` audio/video, or `null` for renderers such as email, calendar and archive),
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
the generic error text inside `body`, where `error` is also the notice that a part of the viewer
could not be loaded;
`download-link` — the native download action, rendered when the effective source passes Lyra's safe-link policy
and `without-download` is unset.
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
`--lr-document-viewer-download-link-active-bg` mixes with `var(--lr-color-mix-active)` from the
hover token, or from `var(--lr-color-brand)` when that is unset,
for the native download action's hover and pressed backgrounds.

**Renderer registry exports:**

- `LyraDocumentFile` — readonly file data `{ name, mimeType, src, data?, workerSrc?, fit?, toolbar?, fill?, anchor?, highlights?, alt? }`
  passed to renderer matching and wrapped by discriminated payloads. Adapter and legacy-render
  boundaries snapshot it; `fit` (`'none' | 'width' | 'page'`), `toolbar` (`'standard' | 'compact'`),
  and `fill` (`boolean`) are validated at snapshot boundaries and forwarded to `<lr-pdf-viewer>`;
  highlights use the shared trimmed, nonempty, first-wins identity projection.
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
    file: {
      name: file.name,
      mimeType: 'application/pdf',
      data: file,
      fit: 'width',
      toolbar: 'compact',
      fill: true,
    },
  } satisfies LyraDocumentRendererPayloadInput;

  return html`<lr-document-viewer inline fill .payload=${payload} .workerSrc=${workerUrl}></lr-document-viewer>`;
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
