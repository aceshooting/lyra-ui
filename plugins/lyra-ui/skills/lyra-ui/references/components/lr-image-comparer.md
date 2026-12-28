<!-- GENERATED from llms/media/lr-image-comparer.md -->

# `lr-image-comparer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-image-comparer.js';` (stable alias, registers tag)
- **Class** `LyraImageComparer`, unregistered from `@aceshooting/lyra-ui/components/media/image-comparer/image-comparer.class.js`
- **Family** `components/media/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 7 parts, 10 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-image-comparer`

Before/after comparison surface with two named slots and a keyboard-accessible native range handle.

**Properties:**

- `position: number = 50` (attribute `position`, reflected) — divider position from 0 to 100
- `orientation: 'horizontal'|'vertical' = 'horizontal'` (attribute `orientation`, reflected)
- `accessibleLabel: string | null` (attribute `aria-label`) — accessible name for the comparison
  and its range handle. Blank or non-string labels use the localized default.
- `beforeLabel: string = ''` (attribute `before-label`) / `afterLabel: string = ''` (attribute
  `after-label`) — fallback text for empty named slots

**Events:** exactly one owner-realm, bubbling/composed native `input` (`Event`) after every live
range update, and exactly one owner-realm native `change` (`Event`) after a gesture commits.
Each is followed by `lr-input` or `lr-change` respectively, with `detail: { value: number }`
containing the current percentage position.
`focus`/`blur` are relayed exactly once as owner-realm native `FocusEvent`s preserving
`relatedTarget`; a dirty keyboard edit commits its `change` before `blur`.

Arrow handling is explicit so browser engines cannot disagree: in horizontal orientation,
Left/Right follows the mirrored inline axis (and Up/Down increases/decreases); in vertical
orientation, Up/Left decreases toward the physical top and Down/Right increases toward the
physical bottom, independent of document direction. Home/End select 0/100 and PageUp/PageDown
move by 10 in the same physical direction as Up/Down (in vertical orientation PageUp moves toward
the top). Only a primary left-button pointer may begin a drag; releasing it anywhere in the window
ends the drag, even where the range could not capture the pointer.

**Methods:** `focus(options?)`, `blur()`, and `click()` forward to the internal range handle. A `focus()` or
`click()` before the first render is applied once it renders.

**Slots:** `before`, `after`, and `handle` (decorative content inside the visible drag handle). The
flattened `handle` subtree is always inert and hidden from assistive technology, so even an
accidentally interactive slotted descendant cannot become a second focus target; the native range
remains the sole interaction surface.

**CSS parts:** `base` and `comparison` are aliases on the same comparison viewport; `before`,
`after`, `divider`, `handle` (the full interaction wrapper), and `input` (the transparent native
range input).

The divider takes `--lr-image-comparer-divider-color` at rest, `--lr-image-comparer-divider-hover-color` (default `var(--lr-color-brand)`) while the drag surface is hovered and `--lr-image-comparer-divider-active-color` mid-drag. Style the handle with
`--lr-image-comparer-handle-bg`, `--lr-image-comparer-handle-color`, and
`--lr-image-comparer-handle-border-color`. The divider uses system colors in forced-colors mode.

**CSS custom properties:** `--lr-image-comparer-divider-width` (default
`var(--divider-width, var(--lr-size-1px))`) controls the dividing line's thickness, and
`--lr-image-comparer-handle-size` (default `var(--handle-size, var(--lr-icon-button-size))`) sizes
the visible handle in both axes. Those namespaced names are the ones to override: the bare
Shoelace-compat `--divider-width`/`--handle-size` are retained as their fallback source, but an
unprefixed custom property inherits, so setting one high up the tree silently retunes every other
element below that reads a property of the same generic name. The `dragging` CSS custom state is present only while a pointer gesture is active and is
cleared on pointer cancellation, blur, or disconnect.

```html
<lr-image-comparer aria-label="Before and after">
  <img slot="before" alt="Before" src="before.png" />
  <img slot="after" alt="After" src="after.png" />
  <span slot="handle" aria-hidden="true">↔</span>
</lr-image-comparer>
```

---

An out-of-range, blank or non-numeric `position` attribute is repaired to the clamped value it
reads as (for example `150` becomes `100`), not left disagreeing with the property.
