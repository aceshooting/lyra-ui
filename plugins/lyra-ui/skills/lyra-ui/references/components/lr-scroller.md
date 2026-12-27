<!-- GENERATED from llms/layout/lr-scroller.md -->

# `lr-scroller`

- **Import** `import '@aceshooting/lyra-ui/components/lr-scroller.js';` (stable alias, registers tag)
- **Class** `LyraScroller`, unregistered from `@aceshooting/lyra-ui/components/layout/scroller/scroller.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 10 parts, 14 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `viewport`: `--lr-scroller-hover-outline-color`, `--lr-scroller-hover-outline-offset`, `--lr-scroller-hover-outline-style`, `--lr-scroller-hover-outline-width`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-scroller`

Responsive overflow surface with optional previous/next controls. The default slot remains the
consumer's content, and the viewport is a native scroll container that works in narrow panels as
well as full-width layouts.

**Properties:**

- `orientation: 'horizontal' | 'vertical' = 'horizontal'` (reflected) — an unsupported attribute
  value or property write behaves as `'horizontal'` and the attribute is repaired to match
- `controls: boolean = false` (reflected) — show previous/next controls; a horizontal scroller
  with controls hides its native scrollbar (touch, wheel, trackpad and keyboard scrolling remain),
  a vertical one keeps it
- `withoutScrollbar: boolean = false` (attribute `without-scrollbar`, reflected) — hides the
  native scrollbar while preserving scrolling
- `withoutShadow: boolean = false` (attribute `without-shadow`, reflected) — suppresses both
  logical edge cues without changing native scrolling or the optional controls
- `scrollStep: number = 0` (attribute `scroll-step`) — custom step; zero uses 80% of the viewport
- `label: string = ''` — accessible region name; a host `aria-label` is used when set
- `accessibleLabel: string | null = null` (attribute `aria-label`) — accessible name of the
  viewport region; wins over `label` and the localized default, and an explicit empty value leaves
  the region unnamed. A present non-empty host `aria-label` attribute still wins over an empty
  property value

**Events:** `lr-scroll` has detail `{ scrollStart, scrollEnd, scrollLeft, scrollTop }`.
Scroll-driven emissions are coalesced through one `requestAnimationFrame` tick, so a fling that
fires dozens of native `scroll` events produces at most one `lr-scroll` per frame. This is the
scroller's own event shape, not `lr-virtual-list`'s `lr-virtual-scroll` event
(`{ scrollTop, viewportHeight }`).

**Slots:** default scrollable content.

**CSS parts:** `base`, `viewport`, `content`, `start-shadow`, `end-shadow`, `previous`, `next`,
`control` (shared by `previous` and `next`), and `previous-glyph`/`next-glyph` (the SVG chevron
inside each, pointed by the part: toward the inline start/end, mirrored under RTL, and up/down in a
vertical scroller). A host `aria-describedby` is projected onto the focusable `viewport` region. Each shadow is hidden at its corresponding measured edge and uses
logical positioning, so both cues and gradients mirror under RTL and rotate to the block axis in a
vertical scroller. Before the first client measurement, both cues are hidden and both optional
controls are disabled, so server-rendered markup never advertises a false scroll direction. A control
that has focus when it reaches its edge and disables, or is removed by turning `controls` off, hands
focus to the viewport rather than dropping it to `<body>`. `:state(focus-visible)` is set on the host while the viewport has keyboard focus. The controls scroll with the viewport's
own `scroll-behavior` (smooth by default, or an author `::part(viewport)` override), and instantly
under reduced motion, including an inherited `data-lr-motion="reduce"`. Under forced colors a
hovered or pressed control paints `Highlight`/`HighlightText` and a disabled one `GrayText`.

Set `accessibleLabel` or the host `aria-label` to name the viewport. The viewport and its
buttons keep unmodified navigation keys within the scroller. The scroller leaves key events from
slotted controls available to the application. Set `--lr-scroller-gap` for the space between
content items and `--lr-scroller-controls-gap` for the space between the viewport and its controls;
without `controls`, the viewport takes the whole track and no gap is reserved.

**Themeable custom properties:** `--lr-scroller-control-size` (default `var(--lr-size-2rem)`) — the
previous/next control's box size; the interactive target never shrinks below `--lr-icon-button-size`
regardless. `--lr-scroller-control-hover-bg` (default `var(--lr-color-brand-quiet)`) and
`--lr-scroller-control-active-bg` (default a deeper mix of the hover fill) independently theme
the previous/next hover and pressed fills. `--lr-scroller-min-block-size` (default `var(--lr-size-10rem)`) — the vertical
orientation's minimum block size, ignored while horizontal. `--shadow-color` (default
`var(--lr-color-surface)`) and `--shadow-size` (default `var(--lr-size-2rem)`) theme each edge cue's
base color and logical extent; `--lr-scroller-shadow-color` and `--lr-scroller-shadow-size` are
Lyra-prefixed aliases for the same two (mirroring `lr-split-panel`'s alias pattern for its own
upstream-named props), and win when both spellings are set. The viewport's mouse-hover preview has
its own four-longhand outline shape, matching `lr-virtual-list`'s: `--lr-scroller-hover-outline-width`
(default `var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))`),
`--lr-scroller-hover-outline-style` (default `solid`), `--lr-scroller-hover-outline-color` (default
`var(--lr-theme-scroll-region-hover-outline-color, var(--lr-color-border))`, set to `transparent` to
opt out entirely), and `--lr-scroller-hover-outline-offset` (default `var(--lr-focus-ring-offset)`).
The two `--lr-theme-scroll-region-hover-outline-*` inputs retheme every scroll region's hover
preview at once. The `viewport` part also honors the
opt-in theme-level `--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color`
hooks (defaults `auto`/`auto`/`auto`) — set
any of them on `:root` or any ancestor for one declaration to retheme every internal scroll container in the library,
including `lr-table`, `lr-virtual-list`, `lr-code-block`, and `lr-code-editor`.

```html
<lr-scroller controls label="Project cards">
  <lr-card>Solar</lr-card>
  <lr-card>Wind</lr-card>
  <lr-card>Battery</lr-card>
</lr-scroller>
```

---
