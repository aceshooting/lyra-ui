<!-- GENERATED from llms/viewers/lr-svg-viewer.md -->

# `lr-svg-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-svg-viewer.js';` (stable alias, registers tag)
- **Class** `LyraSvgViewer`, unregistered from `@aceshooting/lyra-ui/components/viewers/svg-viewer/svg-viewer.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `dompurify` — see `llms/peers.md`
- **Themeable via** 18 parts, 10 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `region-highlight`: `--lr-svg-viewer-active-border-color`
- [Shared guides](../index.md#library-wide-topics)

---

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

SVG text is read as UTF-8, or as UTF-16 when a byte order mark announces it.

The viewer also draws Windows metafiles (`.emf`, `.wmf`) and Visio drawings (`.vsdx`, `.vsdm`) as
inline SVG. Each reader is built in, loads only when a file of its format opens, and needs no peer
when the type, `name` or URL announces the format. Otherwise the format is recognized from the bytes
after `dompurify` loads. Drawings lie on white, as these formats assume. The viewer
registration entry matches these files in `lr-document-viewer`.

- Metafiles show lines, curves, polygons, ellipses, arcs, paths and text with their pens, brushes and
  fonts. Text is decoded in the character set of its font, and the Symbol font's letters appear as
  Unicode symbols. A pattern brush shows as its average color. Bitmaps of 1, 4, 8, 16, 24 and
  32 bits a pixel, plain or run-length encoded, and embedded PNG and JPEG files appear as raster
  images; a transparency mask is joined with the picture drawn over it. Gradients, clipping, bitmaps
  in a device format and other raster operations that combine with what lies below are not shown. EMF+
  records are only read when a file has no plain drawing records, and then only their bitmaps are
  shown. A metafile with nothing but unsupported records shows the
  load error instead of a blank image. Other symbol fonts, such as Wingdings, show their plain
  letters. A file is capped at 500,000 records, 10,000 bitmaps, 16,777,216 pixels in one bitmap and
  67,108,864 in all, 64 MiB of pictures and five seconds.
- Visio drawings show shapes, groups, master shapes, background pages, line and fill colors, curves, and text
  wrapped by an estimate. Pages are stacked in one image. Theme colors, embedded pictures, gradients,
  shadows, arrowheads, rounded corners and layers are not shown: a shape filled or outlined by the
  theme appears white with a black outline. Text takes the format of its first characters. Polylines
  and splines saved in the older row types are drawn as straight lines. A file is capped at 2,000 entries,
  100 MiB expanded, 200 pages and 20,000 shapes. The older binary `.vsd` format is not supported.
- Every drawing is capped at 50,000 shapes, 1,000,000 points and 1,000,000 characters of text.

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
display-only `region` highlights painted over the rendered SVG.
A region rectangle renders/resolves only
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

**CSS parts:** `base`, `body`, `svg`, `limit` (localized notice shown while only the first highlights are drawn), `spinner` (ordinary loading content; later transitions use the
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
and repainting everything else reading it, was previously the only way.
The tone-specific resting border and hover tint use
`--lr-svg-viewer-highlight-accent-color`, `--lr-svg-viewer-highlight-success-color`,
`--lr-svg-viewer-highlight-warning-color`, `--lr-svg-viewer-highlight-danger-color`, and
`--lr-svg-viewer-highlight-neutral-color` (defaulting respectively to the matching
brand/success/warning/danger color tokens, and to `--lr-color-neutral-border-normal` for neutral). When overlapping hit areas switch to the
`region-highlight-action` list, those actions use the native control surface and inherited font,
wrap long labels, and outline the action matching `activeHighlightId` (which carries
`aria-current="true"`) in `--lr-svg-viewer-active-border-color`.

**Optional peer dependency:** `dompurify`.

Remote resources are capped at 25 MiB; exceeding it surfaces the localized
`documentPreviewResourceTooLarge` message instead of the graphic. Presentation attributes keep
only a single local-fragment `url(#id)`; external URLs, CSS comments and image functions such as
`image-set()` are removed. A rendered chain of references nested more than 256 deep is refused as too
large.
