<!-- GENERATED from llms/viewers/lr-pptx-viewer.md -->

# `lr-pptx-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-pptx-viewer.js';` (stable alias, registers tag)
- **Class** `LyraPptxViewer`, unregistered from `@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-viewer.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `showNotes` / `show-notes` since `unreleased`; use property `with-notes`; removal not before `41.0.0` — Optional parts that are off by default use the with- prefix.
- **Optional peers** `@aiden0z/pptx-renderer`, `dompurify` — see `llms/peers.md`
- **Themeable via** 19 parts, 3 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `notes`: `--lr-pptx-viewer-notes-max-height`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-pptx-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Best-effort client-side PPTX viewer backed by the optional `@aiden0z/pptx-renderer` peer. A
localized fidelity notice is always visible because animations, equations, embedded objects,
and several advanced effects are not rendered.

PowerPoint 97 to 2003 binary files (`.ppt`, `.pps`, `.pot`, `application/vnd.ms-powerpoint`) open in
the same viewer through a built-in reader that loads only for that format and needs no peer. It shows
one slide at a time: text boxes with basic formatting and pictures, at their position.
PNG, JPEG, BMP, EMF and WMF pictures are shown, including the EMF or WMF preview of charts, equations and
embedded objects; TIFF and PICT pictures are not. Everything on the slide master is missing too: its artwork and text,
headers, footers, dates and slide numbers. Backgrounds, fills, lines, table borders, text colors,
shape rotation, animation and hyperlinks are not shown, and speaker notes report the `notes-unavailable` state. Paging, `fit`, `zoom`, search,
thumbnails and presenter mode work as for `.pptx`. A search match outlines its text box. Encrypted files, files saved only for PowerPoint 95 or
earlier, and malformed files show the error state. A file is capped at 2,000 slides, 2,000 shapes per slide (50,000 in total), 2,000,000
characters and 40 MiB of stored picture data; an EMF or WMF drawing past it is left out. When neither the type, the name nor the URL announces a binary file, the viewer requests
the `.pptx` peer first and recognizes the format from its bytes afterwards.

EMF and WMF pictures in both formats are drawn by a built-in reader that loads only for a presentation
that holds one, with the limits that `<lr-svg-viewer>` documents for metafiles. In a
`.pptx` file the drawing replaces the picture before the peer opens the presentation; one that cannot be
drawn keeps the placeholder of the peer. The pictures of a presentation share 67,108,864 bitmap
pixels, 64 MiB of output and five seconds; those past a limit are left out.

SVG pictures of a `.pptx` file pass through the optional `dompurify` peer with the same rules as in
`<lr-svg-viewer>`: scripts, links, style sheets and `style` attributes are left out, so colors must
come from attributes such as `fill`. Without the peer, or when a picture cannot be read, the placeholder
for a missing picture is shown. Names in charts are always shown as text.
An embedded font that declares larger tables or outlines than it holds is not loaded; its text uses a
replacement font. The same applies to a compressed font that unpacks to more than 2 MiB, and to the fonts
after the first 64, after 16 MiB of font files, or after 16 MiB of unpacked compressed fonts in one
presentation.

`data: Blob | ArrayBuffer | null = null` is a property-only source for a Blob, File, or
ArrayBuffer up to `maxBytes` (default 25 MiB, configurable up to 250 MiB via `max-bytes`). A
supplied value takes precedence over `src` and uses the same validation and parsing as a URL source. Clear it with `null` to resume the current URL.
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

`withNotes: boolean = false` (attribute `with-notes`, reflected; deprecated alias `showNotes` /
`show-notes`, not reflected) shows the current slide's speaker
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
<lr-pptx-viewer id="deck" src="/files/deck.pptx" with-notes></lr-pptx-viewer>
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

**Document links.** `links: LyraViewerLinks = 'event'` replaces automatic navigation.
The policy covers text links and linked shapes, including transparent overlays. Thumbnails are
always passive. Internal jumps between slides stay in the viewer and are disabled by `off`.

- `event` emits a bubbling, composed, cancelable `lr-link-activate` without opening anything.
  Show the reader `event.detail.href` as text for confirmation. Treat captions and tooltips as
  untrusted. Resolve approval in the host and open the destination only after approval.
- `off` disables link activation and removes links from the keyboard tab order.
- `native` requests a new tab or window with `noopener,noreferrer` after the same event, unless
  a listener calls `preventDefault()` synchronously. Reserve this setting for trusted documents.

Only HTTP(S) destinations without embedded credentials qualify. The event carries the absolute
URL in `detail: { href: string }`. The renderer can discard relative references before exposing them to the viewer.
No mode navigates the containing page. Links respond to click, middle click and Enter.

**Properties:** `src: string = ''`, `data: Blob | ArrayBuffer | null = null` (property only),
`maxBytes: number = 26214400` (attribute `max-bytes`, default 25 MiB, effective range 1–250 MiB),
`zoom: number = 1`, `fit: LyraPptxViewerFit = 'width'`, `withNotes: boolean = false` (attribute
`with-notes`, reflected; deprecated alias `showNotes` / `show-notes`, not reflected), `name: string = ''`, `label?: string`,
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
results. `scrollToAnchor()` remains available for renderer output that exposes DOM text. The newest
request decides the slide: a slide opened by the reader, `goToSlide()` or `page` ends an older jump,
which resolves `false`, and stays on screen when an older search finishes.
Search, stepping and anchors answer only for the current source: after a same-task `src`/`data`
change they resolve `0`/`false` without querying or navigating the outgoing deck, and on a detached
viewer `search()`/`searchNext()`/`searchPrevious()` resolve `0`/`false` without events. Wait for `lr-load`:
the first slide can show while the viewer is still opening, when a search also resolves `0`.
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

- `lr-link-activate` carries `{ href: string }` before external navigation. Cancel to veto native mode.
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
readonly TextSelectRect[] }`) — fired after a selection ends inside the rendered presentation.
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
`notice`, `spinner`, `error` (also the notice, above the content, that a
part of the viewer could not be loaded), `nav`, `previous-button`, `previous-icon`, `slide-count`,
`next-button`, `next-icon`, `container`, `notes` (with `with-notes`, the labelled notes region,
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
`pnpm add @aiden0z/pptx-renderer` for `.pptx` files (PowerPoint 97–2003 binary `.ppt`/`.pps`/`.pot`
presentations use the built-in reader). The registry matches both the official PPTX MIME type
(`application/vnd.openxmlformats-officedocument.presentationml.presentation`) with `.pptx` filenames
and `application/vnd.ms-powerpoint` with `.ppt`, `.pps`, and `.pot` filenames, declaring
`{ anchors: ['text-quote', 'fragment', 'page'], search: true, textSelect: true }` capabilities and
forwarding `anchor`/`highlights` to the mounted viewer. That forwarding preserves the request across
the registry hop; it does not create stable fragment ids in renderer output.

Importing `components/lr-pptx-viewer.js` (this component's own registration entry) loads `<lr-pptx-viewer>`'s
class module immediately. A granular consumer (not importing the `all.js` compatibility bundle) who
wants that deferred too can instead import
`@aceshooting/lyra-ui/components/viewers/pptx-viewer/pptx-viewer-register.js`, which installs the
same registration lazily and exports `PPTX_VIEWER_TAG` (`'lr-pptx-viewer'`) as a stable reference to
the tag it eventually registers.

Before the renderer opens an archive, remote and local resources are capped at `maxBytes` (default
25 MiB, configurable up to 250 MiB), the archive at 4,000 ZIP entries, measured ZIP expansion at
256 MiB, and the parsed XML parts at 1,000,000 nodes. The renderer opens with `lazyMedia: true` so
embedded media under `ppt/media/` decodes on demand as slides render rather than upfront on open.
Exceeding any of them replaces the presentation with the localized
`documentPreviewResourceTooLarge` message. The optional peer must expose complete recommended
ZIP limits within Lyra's safety ceilings; missing, malformed, or more-permissive limits make it
unavailable and the viewer fails closed. Speaker notes read only the presentation part, slide
relationships and the referenced notes parts of that same archive, each part capped at 1 MiB and
8 MiB in total; a part beyond a cap, or malformed, leaves that slide's notes unavailable.

Initial rendering, slide navigation, and thumbnails block presentation-linked external images,
background and shape/text picture fills, audio, video, and posters. Embedded package media remains
available; linked media is omitted or replaced by a placeholder.

The peer instance is immediately wrapped in a validated internal adapter; the component observes
only readonly slide metadata, complete-model search/navigation/highlight/thumbnail capabilities and
normalized correlated events. Raw renderer DOM windowing and event payloads do not become component
state.
The adapter and the peer loader are not exported: install `@aiden0z/pptx-renderer` and let the viewer
load it. Speaker notes align with slides by the archive part path the renderer reports, and otherwise
by presentation order. Slide scrolling uses an instant `behavior` under reduced motion.
The shared diagnostic
types are `LyraViewerDiagnostic`, `LyraViewerDiagnosticCode`, `LyraViewerDiagnosticSeverity`, and
`LyraViewerDiagnosticEventDetail`.
