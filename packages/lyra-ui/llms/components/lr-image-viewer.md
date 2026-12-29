<!-- GENERATED from llms/media/lr-image-viewer.md -->

# `lr-image-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-image-viewer.js';` (stable alias, registers tag)
- **Class** `LyraImageViewer`, unregistered from `@aceshooting/lyra-ui/components/media/image-viewer/image-viewer.class.js`
- **Family** `components/media/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `@aceshooting/lyra-3d` only for extra features — see `llms/peers.md`
- **Themeable via** 28 parts, 30 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `annotate-toggle`: `--lr-image-viewer-annotate-active-bg`, `--lr-image-viewer-annotate-active-border-color`; `annotation-box`: `--lr-image-viewer-annotation-box-border`, `--lr-image-viewer-annotation-box-bg`; `highlight`: `--lr-image-viewer-highlight-active-color`, `--lr-image-viewer-highlight-active-border-width`, `--lr-image-viewer-highlight-active-outline-width`, `--lr-image-viewer-highlight-active-outline-offset`, `--lr-image-viewer-annotation-box-border`, `--lr-image-viewer-highlight-fill`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-image-viewer`

A full pan/zoom raster-image viewer with labeled region highlights, opt-in region annotation, and
built-in lazy decoding for single- and multi-page `.tiff`/`.tif` images (supporting baseline
uncompressed, PackBits, LZW, and Deflate compression, grayscale/bilevel/RGB/RGBA/palette/CMYK,
strips and tiles, and little-/big-endian IFDs under 25 MiB / 200-page / 32-megapixel ceilings),
the landing surface for `region`-anchored citations. Standard web formats (PNG, JPEG, WebP, GIF,
AVIF, BMP) never load the TIFF decoder. Distinct from `<lr-svg-viewer>` (rendered SVG
documents) and `<lr-image-comparer>` (before/after slotted surfaces). Adopts `DocumentAnchorTarget`
with `anchorKinds: ['region']` only — no text selection is bound.

**Optional panorama:** `projection: LyraMediaProjection = 'flat'` accepts `'flat'` or
`'equirectangular'`. Set `projection="equirectangular"` and `engine="webgl"` together to request
spherical rendering from optional `@aceshooting/lyra-3d/panorama`. The default
`engine: Engine3dPreference = 'builtin'` retains flat media. Invalid values normalize to defaults.
Missing companion, unavailable WebGL2, errors or context loss retain native flat media with
localized feedback. `lr-engine-fallback` carries `{ from, to, reason }`, where reason is
`'unavailable'`, `'unsupported'`, `'context-lost'` or `'error'`.

`panoramaCamera: LyraPanoramaCamera` (property only) defaults to
`{ yaw: 0, pitch: 0, fieldOfView: 75 }`. Yaw/pitch are radians; vertical fieldOfView is degrees,
clamped to 20–100. Authored writes are silent. Arrow keys look around (horizontal keys honor
RTL), +/- zoom, and Home resets. `lr-panorama-camera-change` carries `{ camera }` after gestures
or keyboard changes.

`hotspots: readonly LyraPanoramaHotspot[] = []` (property only) accepts
`{ id, yaw, pitch, label? }`, with radians and pitch within ±π/2. Invalid rows are omitted;
first valid unique ID wins. Reassign after changes. A visible keyboard alternative pages 200
hotspots with arrows, Home/End and Previous/Next navigation. `lr-panorama-hotspot-select` carries
`{ hotspot, id, index }`.

Once the spherical renderer is ready, it displays angular hotspots and hides the flat image's
region highlights, fit, rotation and annotation controls. Set `projection="flat"` to show these
controls again. Calling `scrollToAnchor()` with a region or its highlight ID also returns to
the flat image. Assigning the declarative `anchor` property preserves the selected projection.

Disabled fit, rotate and annotate controls retain their resting paint on hover and press. Enabled
controls keep their token-driven feedback.

The annotation wrapper displays the shared token-driven focus ring in keyboard modality. The ring
sits inside the wrapper so an image filling the scroll viewport cannot clip it. Annotation commands
apply when that wrapper itself owns keyboard input. Enter on a highlight button activates that
highlight without starting or committing an annotation, whether or not a draft exists; wrapper arrow
commands retain physical image-coordinate semantics in both directions.

A region highlight paints exactly the percentage rectangle it names, at every fit, zoom and
rotation: its box never takes the shared `--lr-icon-button-size` minimum, so a small region cannot
grow past its data or overlap a neighbour. The accessible pointer target is a separate transparent
`::after` of the `[part="highlight"]` button, centred on the box and grown to
`--lr-icon-button-size` on any axis where the box is smaller. Overlap rule: a region's own painted
box always wins over another region's enlarged area, and where only enlarged areas overlap the
later highlight in document order wins. Keyboard navigation between highlights is unaffected.

Toolbar controls accept `--lr-icon-button-border`, `--lr-icon-button-radius`,
`--lr-icon-button-bg`, and `--lr-icon-button-color`, including the border, fill, and color
variants `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-hover-border`,
`--lr-icon-button-active-border`, `--lr-icon-button-hover-color` and `--lr-icon-button-active-color`.

**Properties:** `src: string = ''`, `name: string = ''`, `alt?: string`,
`fit: LyraImageFit = 'contain' | 'width' | 'actual'` (reflected; invalid writes normalize to
`contain`), `zoom: number = 1` (reflected; out-of-range and non-finite writes, and a later
`minZoom`/`maxZoom` change, clamp it into the active bounds on update so the property and attribute
read back the scale shown), `minZoom: number = 0.5` (attribute
`min-zoom`), `maxZoom: number = 4` (attribute `max-zoom`), `zoomStep: number = 0.25` (attribute
`zoom-step`) — `minZoom`/`maxZoom`/`zoomStep` are pure pass-throughs to the embedded
`<lr-pan-zoom>` as its own `.minZoom`/`.maxZoom`/`.zoomStep`, which does the actual
clamping/normalizing; same names/defaults as `<lr-lightbox>`'s identical trio, both wrapping the
same pan/zoom surface — `rotation: LyraImageRotation = 0 | 90 | 180 | 270` (reflected; finite
writes round to the nearest right angle and wrap), and `annotatable: boolean = false` (reflected).
`LyraImageRegionRect` is the public `{ x, y, width, height }` percentage-coordinate shape. The
inherited anchor-target surface is
`highlights: readonly LyraHighlight[] = []` (property only; assign a new collection to update),
`activeHighlightId: string | null = null` (attribute `active-highlight-id`),
`anchor: LyraAnchor | string | null = null` (property only), and readonly
`anchorKinds: readonly LyraAnchorKind[] = ['region']`.

**Methods:** `rotate()` advances `rotation` by 90°. `zoomIn()`, `zoomOut()`, and `resetZoom()` adjust
the embedded pan-zoom surface's zoom, stepping from the current `zoom`/`minZoom`/`maxZoom`/`zoomStep`
even when they were assigned in the same task; `resetZoom()` keeps the pan position. `scrollToAnchor(target: LyraAnchor | string):
Promise<boolean>` resolves a canonical finite, positive, in-bounds `region` anchor (or unique
highlight id) after the image loads, scrolls its rendered target into the pan/zoom viewport, and
reports true only when the target visibly intersects that viewport. Malformed/out-of-range regions
report false. In a multi-page TIFF, a region with a `page` (counted from 1) first opens that page, and a
page that does not exist reports false; a highlight with a `page` shows only on that page, one without on every
page. Any other image ignores `page`. Replacing `src` retires a navigation still retrying against the previous image (it
resolves false without `lr-anchor-result`); a request made after the new `src` was assigned, or a
declarative `anchor` assigned in the same update, targets the new image. Embedded zoom controls
receive this element's `.strings` overrides. An unfinished annotation draft is discarded when the
panorama renderer takes over the image.

**Events:** `lr-load` (`detail: { naturalWidth, naturalHeight }`), `lr-zoom-change` (`detail: {
zoom }`), `lr-rotation-change` (`detail: { rotation }`) and `lr-fit-change` (`detail: { fit }`),
which also fire for programmatic changes, `lr-annotatable-change` (`detail: { annotatable }`, the
annotate toggle only), `lr-highlight-activate` (`detail: { highlightId }`), `lr-annotation-create` (`detail: { anchor }`, kind
`'region'`, with `page` in a multi-page TIFF), `lr-anchor-result` (`detail: { found }`), and `lr-render-error` (`detail: { error
}`).
With the optional panorama, `lr-panorama-camera-change` (`detail: { camera }`, after a user gesture or
keyboard change), `lr-panorama-hotspot-select` (`detail: { hotspot, id, index }`) and
`lr-engine-fallback` (`detail: { from, to, reason }`) are emitted; none is cancelable.

`lr-text-select` is not part of this raster viewer's event contract because it binds no selectable
text.

**CSS parts:** `base`, `toolbar`, `fit-control`, `rotate-button`, `annotate-toggle`,
`previous-page`, `page-count`, `next-page` (the multi-page TIFF navigation controls, rendered only
when a decoded TIFF has more than one page; chevrons mirror under RTL), `frame` (the
embedded `lr-pan-zoom`), forwarded aliases `frame-viewport`, `frame-content`, `frame-controls`,
`rotation-frame` (the axis-swapped 90°/270° layout footprint), `image-wrapper`, `image`,
`highlight-layer`, `limit` (localized notice shown while only the first highlights are drawn), `highlight` (carries `data-tone`/`data-active`), `highlight-label`,
`annotation-box`, `error`, and `anchor-live-region` (an aria-hidden, non-live shadow mirror of the
latest anchor-jump message; the spoken copy is appended to the shared document-level polite sink
only while the viewer and its composed ancestors are exposed to the accessibility tree).
Panorama parts (with `projection="equirectangular"`): `panorama` (the keyboard-operable spherical
viewport), `panorama-engine` (the optional renderer container), `panorama-notice` (localized
renderer loading or fallback feedback), `panorama-hotspots` (the paginated hotspot alternative)
with one `panorama-hotspot` button per hotspot, and `panorama-page` (a hotspot page action).

`error` is ordinary localized visible text, not a shadow live region. A fresh post-mount image
failure or transition to an unsafe source appends the localized message to the document's
pre-mounted `[data-lr-live-region="assertive"]` sink. An already-unsafe initial `src` remains
visible but does not interrupt on mount; identical later failures append distinct children.

Fit, rotate and annotate controls remain disabled until the current source reaches its own loaded
terminal. Requested annotation mode resumes after a successful replacement load, but is not
exposed as pressed/operable during idle, loading, or error state.

While effectively annotatable, `image-wrapper` is a named `role="group"` with the localized
annotation hint. Only `region` highlights whose rectangle is finite, positive and wholly within
the 0–100 image coordinate space are rendered. Malformed, empty, and blank IDs are omitted; later
duplicates use first-wins uniqueness. At most
`IMAGE_VIEWER_HIGHLIGHT_LIMIT` (200) region buttons are projected at once; one roving `tabindex=0`
is maintained, Arrow keys/Home/End move within the projection, and an active item beyond the
leading window replaces its final entry so identity stays reachable. `data-truncated` and
`data-total` on `highlight-layer` expose the bounded state. The viewer announces the displayed
and total counts through `imageViewerHighlightsLimited` when the limit is exceeded. Highlight tones retain distinct border
styles as well as colors, including forced-colors mode.

At 90°/270°, `rotation-frame` swaps the untransformed wrapper's layout axes and centers the painted
transform inside that footprint, keeping every fit mode reachable in the scroll geometry in LTR
and RTL.

**RTL behavior:** the raster and annotation geometry use physical image coordinates. In annotation
mode, ArrowLeft/ArrowRight decrease/increase a draft's `x` coordinate and their Shift variants
decrease/increase its width in both text directions; the surrounding toolbar remains logical.

**Themeable custom properties:** `--lr-image-viewer-annotate-active-bg` (default
`var(--lr-color-brand-quiet)`) and `--lr-image-viewer-annotate-active-border-color` (default
`var(--lr-color-brand)`) — the background and border of `[part='annotate-toggle']` while annotation
mode is on. The toggle carries its own glyph in `--lr-color-text`, so keep a 4.5:1 ratio against it
when overriding the background. `--lr-image-viewer-highlight-active-color` (default
`var(--lr-color-brand)`) — the outline of the `[part='highlight']` matching `activeHighlightId`,
independent of the per-tone border colors, so the active box stays distinguishable whatever tone it
carries. `--lr-image-viewer-highlight-active-border-width` (default
`var(--lr-border-width-thick)`) controls the active highlight border width;
`--lr-image-viewer-highlight-active-outline-width` (default `var(--lr-focus-ring-width)`) and
`--lr-image-viewer-highlight-active-outline-offset` (default `var(--lr-focus-ring-offset)`) control
its outline geometry. Like the existing active color hook, each is an inline `var()` fallback and
can be set on the viewer or any ancestor. Highlight tone styling is exposed through
`--lr-image-viewer-highlight-border-color`,
`--lr-image-viewer-highlight-bg`, and the tone-specific
`--lr-image-viewer-highlight-success-border-color`, `--lr-image-viewer-highlight-success-bg`,
`--lr-image-viewer-highlight-warning-border-color`, `--lr-image-viewer-highlight-warning-bg`,
`--lr-image-viewer-highlight-danger-border-color`, `--lr-image-viewer-highlight-danger-bg`,
`--lr-image-viewer-highlight-neutral-border-color`, and `--lr-image-viewer-highlight-neutral-bg`
properties. `--lr-image-viewer-highlight-fill` is the resting fill a `[part='highlight']` actually
renders, resolved per tone from the `-bg` knobs above; its hover and pressed states are color mixes
taken from that value, so setting it directly retints all three states of one highlight at once —
retint a whole tone through the matching `-bg` knob instead. `--lr-image-viewer-annotation-box-border`
(default `var(--lr-color-brand)`) and `--lr-image-viewer-annotation-box-bg` (default
`color-mix(in srgb, var(--lr-color-brand) 15%, transparent)`) retint `[part='annotation-box']`, the
in-progress draft rectangle drawn while actively annotating, independent of the saved highlights'
own tone colors. These properties are declared as inline
`var()` fallbacks at the point of use rather than on `:host`, so each can be set on the element _or
on any ancestor_.

`--lr-image-viewer-control-hover-bg` sets the toolbar hover fill and supplies the base for its pressed fill.
