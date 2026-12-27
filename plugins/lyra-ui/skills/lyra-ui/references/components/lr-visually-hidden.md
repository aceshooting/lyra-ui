<!-- GENERATED from llms/utility/lr-visually-hidden.md -->

# `lr-visually-hidden`

- **Import** `import '@aceshooting/lyra-ui/components/lr-visually-hidden.js';` (stable alias, registers tag)
- **Class** `LyraVisuallyHidden`, unregistered from `@aceshooting/lyra-ui/components/utility/visually-hidden/visually-hidden.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `stable` since `8.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** shared surface only
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-visually-hidden`

Hides its slotted content from sight while leaving it in the accessibility tree, so a screen reader
still announces it. Uses the clip-rect technique (`position: absolute` in a 1px box with
`clip-path: inset(50%)`), never `display: none` or `visibility: hidden` — either of those would
remove the content from the accessibility tree along with the viewport, which is the whole failure
mode this element exists to avoid.

The hiding applies only while nothing inside holds focus, so anything focusable inside becomes
visible, back in normal flow, the moment a keyboard user reaches it. That is what makes it usable
for a skip link.

**Properties:** none. **Events:** none. **Slots:** default (the content to hide).
**CSS parts:** none — the host itself is the box. **Themeable custom properties:** none.

```html
<lr-visually-hidden
  ><a href="#main">Skip to main content</a></lr-visually-hidden
>
```

Every hiding declaration (including a zero margin and padding) is `!important`, deliberately: the
element's contract is that the content is hidden, and a consumer stylesheet that accidentally set
`position: static` or a flow margin on it would silently expose or offset it. Style the revealed
state with `lr-visually-hidden:focus-within { ... }`; padding, border and margin set there apply.

---
