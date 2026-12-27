<!-- GENERATED from llms/media/lr-map-anchor.md -->

# `lr-map-anchor`

- **Import** `import '@aceshooting/lyra-ui/components/lr-map-anchor.js';` (stable alias, registers tag)
- **Class** `LyraMapAnchor`, unregistered from `@aceshooting/lyra-ui/components/media/map/map-anchor.class.js`
- **Family** `components/media/` [siblings](../index.md)
- **Status** `stable` since `30.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 5 parts, 30 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `body`: `--lr-map-anchor-close-reservation`, `--lr-map-anchor-overflow`; `close-button`: `--lr-map-anchor-close-reservation`, `--lr-map-popup-close-button-active-bg`, `--lr-map-popup-close-button-active-color`, `--lr-map-popup-close-button-hover-bg`, `--lr-map-popup-close-button-hover-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-map-anchor`

The standalone and slotted anchor surfaces share `--lr-map-anchor-bg`, `--lr-map-anchor-radius`,
`--lr-map-anchor-padding` (uniform), `--lr-map-anchor-shadow` and `--lr-map-anchor-body-overflow`.
Use `--lr-map-anchor-close-position`, `--lr-map-anchor-close-inset-block-start`,
`--lr-map-anchor-close-inset-inline-end` and `--lr-map-anchor-close-margin` to move the close action
over a slotted card. `--lr-map-anchor-color`, `--lr-map-anchor-z-index`, `--lr-map-anchor-overflow`,
`--lr-map-anchor-close-inline-size`, `--lr-map-anchor-close-block-size`,
`--lr-map-anchor-close-color`, `--lr-map-anchor-close-radius`, and `--lr-map-anchor-close-z-index`
set the panel text color, stacking order, overflow and the close button's size, color, radius and stacking.

The popup is sized by the shared positioner through `--lr-positioner-available-block-size` and `--lr-positioner-available-inline-size`. It is the recommended container for a rich card with a fixed header and scrolling details: the close button owns its own column at the block-start, inline-end corner, so a slotted header never runs under it, and `body` scrolls. `--lr-map-anchor-close-reservation` (default `0px`) adds inline-end padding to `body` for a close button moved over the content through `::part(close-button)`. Its built-in close button is themed with `--lr-map-popup-close-button-hover-bg`, `--lr-map-popup-close-button-hover-color`, `--lr-map-popup-close-button-active-bg` and `--lr-map-popup-close-button-active-color`.

An independent panel of rich, interactive content anchored to a coordinate of its
`lr-map`. Whoever owns it opens, moves and closes it without touching the map's other anchors or
its `anchor` slot, so several feature-detail panels, owned by separate modules, can be open at once.
The content stays your own light-DOM nodes, never cloned, serialized or moved, so their listeners,
component state and application CSS survive camera moves, off-screen hiding, `mapStyle`
replacement and map reconnects. `lr-map.js` does not register it; import it as well:

```js
import '@aceshooting/lyra-ui/components/lr-map.js';
import '@aceshooting/lyra-ui/components/lr-map-anchor.js';
```

**Attachment:** make it a direct child of `lr-map`, where it assigns itself `slot="anchors"` unless a
`slot` is authored, or author `slot="anchors"` yourself. Author it in server-rendered and hydrated
markup, so the server and client markup match. An element assigned to the map's `anchors` slot may
also wrap anchors (a framework component host); it renders inside the map, so it should hold only
anchors. An anchor outside a map, in another slot or inside another anchor's content stays hidden,
with a development warning while it is open, and `focusContent()` returns `false`.

**Properties:**

- `open: boolean = false` (attribute `open`, reflected) — the owner's open request. The close
  button, Escape and `close()` write `false`; assigning it never emits events.
- `lngLat?: readonly [number, number] | null` (property only) — where the panel points,
  `[longitude, latitude]`. Compared by identity like the map's `anchorLngLat`, so assign a new array
  to move it. A missing or invalid coordinate hides the panel without closing it.
- `closable: boolean = false` (attribute `closable`, reflected) — adds the localized close button
  and nonmodal Escape ownership. `close()` works either way. The button is named `Close {label}`
  (`mapCloseWithLabel`) with the anchor's name, so several open anchors stay distinguishable, and
  plain `Close` without one.
- `fill: boolean = false` (attribute `fill`, reflected) — turns `body` into a non-scrolling flex
  column (`overflow: var(--lr-map-anchor-body-overflow, clip)`) and lets the slotted card fill the
  panel and own its own scroll region, matching `<lr-map anchor-fill>`.
- `arrow: boolean = false` (attribute `arrow`, reflected) — shows a pointer toward the projected
  coordinate as the panel flips and shifts. It draws the panel's 1px border along both outer sides.
- `arrowPadding: number = 8` (attribute `arrow-padding`) — the minimum CSS-pixel distance between the
  arrow and the panel's corners. A blank attribute keeps 8; a negative or non-finite value is clamped
  to 0 or falls back to 8.
- `label?: string` (attribute `label`) — names the panel, which then becomes a `role="group"`. A host
  `aria-label` wins. Without a name the content owns its semantics; for dialog semantics, put
  `role="dialog"` and its labelling on your content root.
- `boundary?: LyraMapAnchorBoundary` (property only) — extra clipping elements, as for the map's
  `anchorBoundary`, which applies while this is `undefined`; `[]` opts out of the map's.
- `safeArea?: LyraMapAnchorSafeArea` (property only) — logical CSS-pixel insets inside the map
  allocation, as for the map's `anchorSafeArea`, which applies while this is `undefined`; `{}` opts
  out of the map's. Logical edges follow the map's direction, never the anchor's or the content's.

**Methods:**

- `close(): boolean` — requests a close with reason `'api'` whether or not the panel is shown (for
  example an off-screen panel whose layer was switched off). Returns `true` only when it closed:
  `false` when it was not open, when a listener vetoed the request, or when the request listener
  changed `open`, `lngLat` or the anchor's map. The map's `closeAnchor()`, by contrast, acts only on a
  placed slot anchor.
- `focusContent(): boolean` — synchronously focuses the first eligible content control, else the
  close button, else `body` while its content overflows. Returns `false` while the panel is hidden or
  not yet placed, when it is inert, or when nothing in it can take focus. It never queues focus.

**Events:**

- `lr-map-anchor-dismiss-request` fires before dismissal. Calling `preventDefault()` keeps the anchor open.
- `lr-map-anchor-dismiss` fires after an accepted dismissal sets `open = false`. A listener can reopen or remove the anchor. Hiding or assigning `open = false` leaves dismissal and lifecycle listeners silent.
- To release per-anchor resources, listen for `lr-map-anchor-disconnect` on the anchor or on its former map. The non-cancelable event carries frozen `{ anchor, reason }`. The reason is `disconnect` when the anchor leaves its owner and `map-removed` when the map itself leaves the document with the anchor. A same-task DOM move or adoption into another connected document keeps the attachment live. A later reconnection permits a fresh cleanup notification. The event also covers closed anchors and preserves `open`.

The dismissal events bubble across shadow boundaries with frozen `LyraMapAnchorCloseDetail`. The reason is `api`, `close-button` or `escape`. Two names cover the same dismissal, one per anchor kind, both with the same `LyraMapAnchorCloseDetail`:

| Anchor | Veto before | Notification after | Fired by |
|---|---|---|---|
| Child `<lr-map-anchor>` | `lr-map-anchor-dismiss-request` | `lr-map-anchor-dismiss` | the anchor |
| Map's `anchor` slot | `lr-map-anchor-close-request` | `lr-map-anchor-close` | the map |

**Slots:** the default slot holds the anchored content, any light DOM. `close-icon` replaces the
close glyph.

**CSS parts:** `base` (the positioned panel surface; a `z-index` set here replaces the automatic
ordering), `body` (the scrolling content wrapper; it takes a keyboard tab stop only while its
content overflows, so read-only details scroll without a pointer), `arrow` (the decorative pointer),
`close-button` (the localized icon close button), `close-icon` (the wrapper of the close glyph).

**CSS custom states:** `placed`, while the panel is placed and shown.

**Themeable custom properties:** `--lr-map-anchor-inline-size` (default `max-content`),
`--lr-map-anchor-min-inline-size` (default `0px`), `--lr-map-anchor-max-inline-size` and
`--lr-map-anchor-max-block-size` size the panel while remaining clamped to the positioner's
available inline and block space (`--lr-positioner-available-inline-size` and
`--lr-positioner-available-block-size`). `--lr-map-anchor-backdrop-filter` (default `none`) applies
a backdrop filter to the panel surface. `--lr-map-anchor-arrow-size` sets the pointer's height and
half-width (default `var(--lr-size-0-375rem)`), and the pointer uses `--lr-map-anchor-bg`. The
panel stands off by the resolved arrow height, so the tip stays the same distance from its
coordinate at any arrow size or root font size.
The close button follows the map's four
`--lr-map-popup-close-button-*` properties (`hover-bg`, `hover-color`, `active-bg`, `active-color`),
which inherit from `lr-map` or any ancestor.

**Placement and visibility:** while `open`, with a valid `lngLat` and content, the panel sits 12px
above the point, flips below it near the top edge and shifts on both axes to stay inside the map
allocation minus the safe area and boundaries, with 8px padding, following the point through every
camera move and resize without moving the camera. Its maximum size follows the available space and
`body` scrolls. It hides, without closing and without events, while the point is off the map, the
content is empty, the anchor is `hidden`, the map is not ready, inert or disabled, or the remaining
area is 16px or less on either axis; it returns, without taking focus, once that changes. It stays
placed through a `mapStyle` replacement and re-places when the new style is restored. At most 16
open anchors of one map are placed, in document order; later ones wait, hidden and with a
development warning, until an earlier one closes.

**Stacking, focus and Escape:** anchors do not avoid each other. Overlapping panels are painted in
the order they were last opened, focused or pressed, with the anchor containing focus in front;
the ordering never moves the elements, so Tab keeps document order (the map, its `anchor` slot,
these anchors, then the legend). The panels share the map's stacking context above the legend and
controls, so a `z-index` on `lr-map-anchor::part(base)` still interleaves one panel with your page
panels. Opening never moves focus, except to an `[autofocus]` element of the content on the first
placement after `open` becomes true. When a shown anchor that holds focus hides, closes or is
removed, focus returns to where it entered from, else to the map, unless it has already moved
elsewhere. On Escape a closable anchor closes after any overlay open inside it: the anchor
containing focus first, else the frontmost closable one.

```js
const map = document.querySelector('lr-map');
map.anchorSafeArea = { blockStart: 72 }; // keeps every anchor clear of a search bar

/** One module's panel: its own element, listeners and lifetime. */
function openDetails(details, lngLat, label) {
  const anchor = document.createElement('lr-map-anchor');
  anchor.lngLat = lngLat;
  anchor.closable = true;
  anchor.label = label;
  anchor.append(details); // your own live element
  anchor.addEventListener('lr-map-anchor-dismiss', () => anchor.remove(), { once: true });
  map.append(anchor);
  anchor.open = true;
  return anchor;
}
```

Declaratively, for example with Lit:

```js
html`<lr-map .mapStyle=${style}>
  <lr-map-anchor slot="anchors" open closable arrow label="Place details" .lngLat=${place.lngLat}
    @lr-map-anchor-dismiss=${() => { this.place = null; }}>
    <place-card .place=${place}></place-card>
  </lr-map-anchor>
</lr-map>`;
```

**A fixed header over scrolling details:** turn the body into a column that does not scroll itself,
and let a region of your content scroll instead.

```css
lr-map-anchor::part(body) { display: flex; flex-direction: column; overflow: hidden; }
.detail-card { display: flex; flex-direction: column; min-block-size: 0; }
.detail-card > .rows { min-block-size: 0; overflow: auto; }
```

**Frameworks:** React 19, Svelte 5, Vue 3 and Lit set the properties and listen to
`lr-map-anchor-dismiss` directly. In Vue, bind the property-only members with `.prop` when the element may upgrade after
the first render, as for every property-only Lyra member. Angular needs `CUSTOM_ELEMENTS_SCHEMA`;
when a component host wraps the anchor, that host carries `slot="anchors"`, or the anchor sits in an
`ng-container`.

**Known gotchas:**

- `exportImage()` never includes anchors, like every other DOM overlay.
- Two anchors at the same coordinate with the same content size cover each other exactly; Tab or a
  press brings the covered one to the front.

---
