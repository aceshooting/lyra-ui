### `lr-app-rail-group`

A collapsible group with no heading names its toggle with the constant `appRailGroupToggle`
string (`Navigation group`) in both states; `aria-expanded` carries the state. A host `aria-label`
names the group's `role="group"` container in place of the heading, and names the toggle of a
group without a visible heading; removing it restores the heading as the name.

Titles, and optionally collapses, a section of `<lr-app-rail-item>`s. Grouping is by composition —
the group holds whatever it is given; there is no items array and no renderer callback, so it can
never disagree with what is rendered inside it.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-app-rail.js';
  import '@aceshooting/lyra-ui/components/lr-app-rail-group.js';
</script>

<lr-app-rail>
  <lr-app-rail-group heading="Workspaces" collapsible>
    <button slot="header-actions" aria-label="Add workspace">+</button>
    <lr-app-rail-item href="/atlas" current>Atlas</lr-app-rail-item>
    <lr-app-rail-item href="/beacon">Beacon</lr-app-rail-item>
  </lr-app-rail-group>
</lr-app-rail>
```

**Properties:**

- `heading: string = ''` — the section title. The `heading` slot replaces it when populated.
- `headingLevel: LyraHeadingLevel = '3'` (attribute `heading-level`) — `'1'`–`'6'` set the heading
  landmark's level; `'none'` keeps the title visible without heading semantics. Invalid values
  fall back to `'3'`. JavaScript callers use strings, matching the other heading controls. Without
  `collapsible`, a heading element (`h1`–`h6` or `role="heading"`) slotted into `heading` keeps its
  own level: the `heading` part then drops its role and `aria-level`, re-checked whenever the slot's
  content changes. With `collapsible` the slotted content is the collapse button's text, which a
  button presents as plain text, so the `heading` part keeps its role and `heading-level` sets the
  level; slot phrasing content (a `span`, an icon) there rather than a heading element.
- `collapsible: boolean = false` (reflected) — opts in the built-in collapse control. The heading's
  own text becomes the button carrying `aria-expanded` and `aria-controls`, which is the accordion
  pattern. An unnamed group uses the localized `appRailGroupToggle` name in both states.
- `collapsed: boolean = false` (reflected) — whether the content is hidden. `collapsed` governs
  visibility whether or not `collapsible` is set, so a consumer can drive collapse entirely from its
  own chrome.
- `highlight: 'toggle' | 'header' = 'toggle'` (reflected) — with `collapsible`, which element paints
  the hover, focus and press fills. `header` paints `[part="header"]` while it is hovered or holds
  focus, so one fill covers the collapse control and `header-actions`; the actions stay outside
  the collapse button. An unrecognized value, or removing the attribute, normalizes to `toggle`.
- `headerActionsReveal: 'always' | 'hover' = 'always'` (attribute `header-actions-reveal`,
  reflected) — `hover` fades `[part="header-actions"]` in only while the header is hovered or holds
  focus. It keeps its space and its place in the focus order, so tabbing to an action reveals it;
  devices without a hovering pointer always show it. An unrecognized value, or removing the
  attribute, normalizes to `always`.

**Methods:**

- `focus(options?: FocusOptions)` and `blur()` move focus to and from the collapse button.
- `click()` activates the rendered collapse button and sends the cancelable toggle request.
- With a plain heading, all three methods use native host behavior.

**Events:** `lr-toggle-request` — cancelable, emitted before `collapsed` changes from the built-in
control (`detail: { expanded }` is the proposed state). Call `preventDefault()` to keep the current state,
or assign `collapsed` from the listener to resolve it yourself; a write during the dispatch
suppresses the default commit even when it assigns the value the property already held. Not
emitted for a direct `collapsed` write. `lr-toggle` — non-cancelable, emitted after `collapsed` is
written, never for a vetoed or listener-resolved request (`detail: { expanded }`).

**Slots:** default — the group's items, and any nested `<lr-app-rail-group>`s; `heading` — rich
heading content; `header-actions` — controls beside the heading, rendered as a sibling of the
collapse control so activating one never toggles the group (and, in the rail's mobile overlay, never
closes it). Collapsing a group that holds focus moves focus to the collapse control.

**CSS parts:** `base`, `header`, `heading`, `heading-text`, `toggle`, `toggle-icon`,
`header-actions`, `content`. A host `aria-describedby` is projected onto the `base` group.

**Themeable custom properties:** `--lr-app-rail-group-gap` (default `var(--lr-space-xs)`),
`--lr-app-rail-group-padding-block` (default `var(--lr-space-xs)`),
`--lr-app-rail-group-heading-color` (default `var(--lr-color-text-quiet)`),
`--lr-app-rail-group-heading-font-size` (default `var(--lr-font-size-sm)`),
`--lr-app-rail-group-heading-font-weight` (default `var(--lr-font-weight-semibold)`),
`--lr-app-rail-group-heading-gap` (defaults to the item gap, `--lr-app-rail-group-gap`), and
`--lr-app-rail-group-hover-bg` (default `var(--lr-color-brand-quiet)`),
`--lr-app-rail-group-hover-color` (default `var(--lr-color-brand)`),
`--lr-app-rail-group-active-bg` (no default), `--lr-app-rail-group-active-color` (default
`var(--lr-color-brand)`). With `highlight="header"`, `--lr-app-rail-group-header-hover-bg` (defaults
to `--lr-app-rail-group-hover-bg`) and `--lr-app-rail-group-header-active-bg` (defaults to
`--lr-app-rail-group-active-bg`) paint `[part="header"]`.

The owning rail marks a slotted group `icon-only` exactly as it marks a slotted item, and the group
forwards that to the items and nested groups it *directly* owns — including ones appended later —
so grouping survives the rail's icon-only presentation. A nested group re-forwards in turn, so
exactly one element ever writes `icon-only` onto any given node and a nested group clips its own
heading too. In that mode the heading text is clipped out of layout — whether or not the group is
collapsible — but stays in the accessibility tree. While `collapsible` too, `[part="toggle"]`
resolves to a square hit target matching the icon-button footprint used elsewhere in this library,
instead of stretching across the header row (mirroring `<lr-app-rail-item>`'s own `[part="base"]`).

**Optional peer deps:** none.

---
