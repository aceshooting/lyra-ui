<!-- GENERATED from llms/layout/lr-carousel-item.md -->

# `lr-carousel-item`

- **Import** `import '@aceshooting/lyra-ui/components/lr-carousel-item.js';` (stable alias, registers tag)
- **Class** `LyraCarouselItem`, unregistered from `@aceshooting/lyra-ui/components/layout/carousel/carousel-item.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 1 part, 1 custom property — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-carousel-item`

Optional semantic wrapper for one slide in `<lr-carousel>`. Mirrors `wa-carousel-item` /
`sl-carousel-item`. The carousel also accepts arbitrary slotted elements, so this element is useful
when a migration needs the explicit item tag — and it is the one slide shape whose contract lets the
carousel generate group semantics and a localized "Slide N of M" name for it (see `<lr-carousel>`
above). An explicit `role`, `aria-roledescription` or `aria-label` you set yourself always wins,
including a value added, changed, or removed after connection. The carousel temporarily controls
`inert` and `aria-hidden` while an item is off page, then restores your retained values when it is
visible, removed, or disconnected.

**Slots:** default slide content.

**CSS parts:** `base`.

**Themeable custom properties:** `--aspect-ratio` — the slide wrapper's aspect ratio. It inherits
when set on the item, an owning horizontal carousel, or any ancestor; the slides of a vertical
carousel ignore it and follow the block allocation. Unset, the wrapper sizes to its content.

```html
<lr-carousel>
  <lr-carousel-item>Dashboard overview</lr-carousel-item>
  <lr-carousel-item>Dashboard details</lr-carousel-item>
</lr-carousel>
```

---
