<!-- GENERATED from llms/layout/lr-control-group.md -->

# `lr-control-group`

- **Import** `import '@aceshooting/lyra-ui/components/lr-control-group.js';` (stable alias, registers tag)
- **Class** `LyraControlGroup`, unregistered from `@aceshooting/lyra-ui/components/layout/control-group/control-group.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 1 part, 2 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-control-group`

The host `aria-label`, the `accessibleLabel` property, and the `label` fallback name the inner role in that order.

Semantic grouping for mixed controls and actions. It keeps slotted children in a wrapping
inline-flex row and centers children with different intrinsic heights. Use it for dashboard
toolbars that combine segmented controls, selects, buttons, and other interactive elements.

**Properties:**

- `label: string = ''` — accessible-name fallback for the internal `role="group"`; a host
  `aria-label`, when present, wins including an explicitly empty value.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — the group's accessible name,
  taking precedence over `label`; an explicitly empty value leaves the group unnamed only while
  no non-empty host `aria-label` attribute is set (a non-empty host attribute always wins).
- `responsive: boolean = false` (reflected) — makes the host a CSS size-query container
  (`container-type: inline-size`) so a future `@container` rule can react to this group's own
  allocated width. Left unset, the host is `container-type: normal` and hugs its children. Size
  containment computes the host's content-based width as if it were empty, so a responsive group
  that sits as an ordinary (`flex-basis: auto`) child of a shrink-to-fit flex row takes a `12rem`
  intrinsic width instead of its children's width. `[part="base"]` itself now fills the host's inline size unconditionally (not gated by
  `responsive`): a percentage inline-size against an indefinite/shrink-to-fit containing block
  resolves as `auto`, so this is a no-op unless the host is given a definite inline size, directly
  or via an ancestor.

**Events:** none.

**Slots:** default — controls, buttons, or other action content.

**CSS parts:** `base` — the internal `role="group"` wrapper. A host `aria-describedby` describes
that wrapper.

**Themeable custom properties:** `--lr-control-group-gap` (default `var(--lr-space-xs)`) — gap
between grouped controls; `--lr-control-group-justify` (default `normal`) — `justify-content` in a
group wider than its controls; shared spacing and layout tokens apply as well.

```html
<lr-control-group label="Chart controls">
  <lr-segmented></lr-segmented>
  <lr-select></lr-select>
  <lr-button>Export</lr-button>
</lr-control-group>
```

**Known gotchas:**

- This is a layout and semantics primitive; it does not coordinate child values or emit a group
  change event.
- Children wrap according to the group's own allocated inline size, not the viewport width.
- `[part="base"]` fills the host's inline size unconditionally, but the host itself never gets a
  size from `responsive`/`container-type` alone — give the host a definite inline size directly
  (a percentage width, a grid track, a block-level parent) for the fill to have any visible effect.
- Setting `responsive` while this group also sits as a shrink-to-fit flex child sizes it to the
  `12rem` intrinsic-width fallback rather than to its children — only opt in when the group's own
  size comes from somewhere else.

---
