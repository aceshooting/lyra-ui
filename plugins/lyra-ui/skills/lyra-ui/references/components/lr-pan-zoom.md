<!-- GENERATED from llms/media/lr-pan-zoom.md -->

# `lr-pan-zoom`

- **Import** `import '@aceshooting/lyra-ui/components/lr-pan-zoom.js';` (stable alias, registers tag)
- **Class** `LyraPanZoom`, unregistered from `@aceshooting/lyra-ui/components/media/pan-zoom/pan-zoom.class.js`
- **Family** `components/media/` [siblings](../index.md)
- **Status** `stable` since `8.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 8 parts, 14 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-pan-zoom`

Scrollable inspection surface for slotted DOM or one image, with bounded zoom and native-scroll
panning. A primary-button mouse drag also pans an overflowing `src` image, tracking the pointer
even when an ancestor CSS transform scales the frame. This is the
compatibility destination for Lyra's former `lr-zoomable-frame` behavior:
existing consumers that inspect DOM/images should rename the tag to `lr-pan-zoom` (and the class
import to `LyraPanZoom`); `lr-zoomable-frame` now means the mapped iframe component above.

Toolbar controls accept `--lr-icon-button-border`, `--lr-icon-button-radius`,
`--lr-icon-button-bg`, and `--lr-icon-button-color`, including the border, fill, and color
variants `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-hover-border`,
`--lr-icon-button-active-border`, `--lr-icon-button-hover-color` and `--lr-icon-button-active-color`.

**Properties:**

- `zoom: number = 1` (reflected), `minZoom: number = 0.5`, `maxZoom: number = 4`, and
  `zoomStep: number = 0.25` — bounded, finite zoom configuration. Out-of-range and non-finite `zoom`
  writes clamp into `[minZoom, maxZoom]` on update, so both the property and reflected attribute
  read back the active bounded scale. Lyra anchored overlays opened in
  zoomed content (dropdowns, tooltips, popovers, selects) align with their trigger at any zoom, with
  either strategy, and render at UI scale rather than at the content's zoom
- `src: string = ''` and `alt: string = ''` — optional safe image source. A rejected URL is treated
  as absent and the default slot renders; no empty or unsafe `<img>` replaces that fallback.
- `fit: LyraImageFit = 'actual'` (reflected) — base sizing policy for an image supplied through
  `src`, using the same `contain`/`width`/`actual` vocabulary as `<lr-image-viewer>`. `actual`
  uses the natural image size. `contain` fits both viewport dimensions and `width` fits the
  viewport width at 100% zoom. The fitted modes update when the allocation changes, including
  when an image loads after the frame first renders. An unsupported value falls back to `actual`,
  and a stale reflected attribute is repaired.
- `clickToZoom: boolean = false` (reflected as `click-to-zoom`) — a click on the source image
  switches between the fitted mode and natural size at the pointer. Each view uses multiplier 1
  within the configured bounds. An initially actual-size image toggles to `contain`. Enter on the
  focused viewport toggles at its center. Dragging an overflowing image continues to pan.
- `withoutControls: boolean = false` (reflected as `without-controls`) — omits the built-in zoom
  controls so the viewport uses the full available block size. Keyboard zoom, scrolling, and zoom
  methods remain available. If a control was focused when removed, focus returns to the viewport.
- `frame: LyraFrame = 'card'` (reflected) — `frame="plain"` removes the viewport background,
  border, and rounding. The keyboard focus outline is drawn inside the viewport. An unsupported
  value falls back to `card`, and a stale reflected attribute is repaired.
- `accessibleLabel: string | null` (attribute `aria-label`) — names the focusable viewport; a host
  `aria-label` attribute does the same; an empty or blank value is ignored. Without either (or with
  an empty property) the viewport gets the localized inspection-surface name.

**Methods:** `zoomIn()`, `zoomOut()`, and `resetZoom()` update zoom and emit `lr-zoom-change` after the final scale renders
(`detail: { zoom }`). `resetZoom()` preserves pan; `resetView()` also scrolls the viewport to the
origin. Reset reaches 100% exactly whenever it is within `minZoom`/`maxZoom`; it is not quantized to
the nearest `zoomStep`. The viewport accepts `+`/`=`, `-`/`_`, and `0`, without consuming keys from
a slotted editor; with Ctrl, Cmd or Alt they stay the browser's page-zoom shortcuts. The three zoom buttons are independently tabbable inside a labelled `group`; the
container does not claim toolbar arrow-key navigation.

Use `centerView()` to center both scroll axes at the current zoom.
`zoomTo(zoom, { x, y })` keeps the content under that point in place across the rendered scale
change, within native scroll limits. Its point has the shape
`LyraPanZoomPoint { readonly x: number; readonly y: number }`. Coordinates are physical CSS pixels from the viewport’s
inner top-left corner in LTR and RTL. Omit the point to anchor the center; an unreadable point
(a throwing getter or revoked proxy) also anchors the center. Changing `fit` on its
own preserves the center of the viewed image. Set `fit` and call `zoomTo` in the same update
to choose another anchor, including when the multiplier stays the same. For example:

```js
frame.fit = 'actual';
frame.zoomTo(1, { x: 80, y: 60 });
await frame.updateComplete;
```

**Slots:** default — inspected content, ignored while `src` renders an image.

`focus(options?)`, `blur()`, and `click()` forward to the scrollable `viewport`, which is the
component's own keyboard target — a bare host `.focus()` would otherwise be a silent no-op.

**Events:** `lr-zoom-change` carries `detail: { zoom }`; a zoom action on a detached host, or on one
detached before its update, does not fire it. `lr-render-error` carries
`detail: { error: Error }` when an image fails to load. The frame displays and announces a
localized failure message. The viewport relays `focus` and `blur` once as bubbling, composed
native `FocusEvent`s from the owner realm, preserving `relatedTarget`.

**CSS parts:** `base`, `viewport`, `content`, `controls`, `zoom-out`, `zoom-in`, `reset`, and `error` (the localized message shown in place of an image that
failed to load). The
`reset` button's visible text is the live zoom percentage, locale-formatted and recomputed from
`zoom` on every render (not a fixed "100%"). Its accessible name includes both the localized reset
action and that visible percentage, so the visible label is contained in the computed name.

**Themeable custom properties:** `--lr-pan-zoom-min-block-size` (default `var(--lr-size-10rem)`)
sets the viewport minimum when the host grows with its content. A definite host block size
bounds the viewport and leaves room for the controls. `--lr-pan-zoom-content-inline-size` (default
`max-content`) sizes slotted content; set `100%` for content that wraps to the viewport. `--lr-pan-zoom-zoom` is read-only. Scaling
uses layout-participating CSS `zoom`, not a paint-only transform, so the viewport's native scroll
range reaches the entire painted footprint at both logical edges in LTR and RTL.

```js
import "@aceshooting/lyra-ui/components/lr-pan-zoom.js";
```

```html
<lr-pan-zoom
  src="map-preview.png"
  alt="Map preview"
  aria-label="Map preview"
></lr-pan-zoom>
```

`--lr-pan-zoom-control-hover-bg` sets the zoom and reset button hover fill and supplies the base for their pressed fill.

---
