<!-- GENERATED from llms/forms/lr-toggle-group.md -->

# `lr-toggle-group`

- **Import** `import '@aceshooting/lyra-ui/components/lr-toggle-group.js';` (stable alias, registers tag)
- **Class** `LyraToggleGroup`, unregistered from `@aceshooting/lyra-ui/components/forms/toggle-group/toggle-group.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `21.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 1 part, 2 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-toggle-group`

A set of `lr-toggle` children behind **one tab stop**, with `multiple` or zero-or-one `single`
selection. Owned toggles are the light-DOM `<lr-toggle>` descendants whose nearest group is this one
and whose top-level wrapper sits in the default slot, so wrappers such as an `lr-tooltip` are allowed
while a nested group keeps its own toggles. It is not form-associated and submits nothing.

**Which selection control?**

| Need | Use |
|---|---|
| Zero or more toggles in button chrome (text formatting, filters) | `lr-toggle-group` |
| An optional single choice that can be cleared (highlight colour) | `lr-toggle-group selection-mode="single"` |
| **Exactly one**, never empty (text alignment, view mode) | `lr-radio-group` + `lr-radio-button` |
| A value submitted with a form | `lr-checkbox-group` or `lr-radio-group` |

**Single mode is zero-or-one.** Pressing a toggle releases the others, and pressing the pressed
toggle again clears the choice. Each toggle keeps its `aria-pressed` button semantics, which convey
neither exclusivity nor position ("2 of 3") to assistive technology, and un-pressing a sibling is not
announced. So a choice that must never be empty is a radio choice and belongs on `lr-radio-group` with
`lr-radio-button`; when exclusivity matters in a zero-or-one group, say so in the group's name
(`label="Highlight colour (optional, pick one)"`). To refuse clearing **temporarily** — while a
dependent request is in flight, say — call `preventDefault()` on `lr-change-request`
when `detail.value.length === 0`.

**Properties:**

- `selectionMode: LyraToggleGroupSelectionMode` (attribute `selection-mode`, reflected, default
  `'multiple'`) — `'multiple'` or `'single'`. Unsupported values fall back to `multiple`. Switching to
  `single` silently keeps only the first pressed toggle; switching back changes nothing.
- `value: readonly string[]` (property only) — the distinct `value`s of the pressed owned toggles in
  DOM order, as a frozen snapshot. Assigning presses the toggles it names and releases the rest,
  silently; in `single` mode only the first owned toggle matching the first listed value that names
  any toggle is pressed. An assignment none of whose values names an owned toggle yet (made before
  any toggle exists, or while the toggles still lack their `value`s) is held and applied once a
  toggle carrying one of those values arrives, whether that value is set as an attribute or as a
  property; a later assignment or press drops it. Moving the group in the DOM keeps it held.
- `disabled: boolean` (reflected, default `false`) — disables every owned toggle without changing any
  toggle's own `disabled`, leaving zero tab stops; re-enabling restores each toggle's own state.
- `orientation: LyraOrientation` (reflected, default `'horizontal'`) — arrow-key axis and layout.
  Vertical groups never join their toggles.
- `size?: LyraSize` (reflected, opt-in) — when set, overrides every owned toggle's tier without
  rewriting its `size`; unset (the default) leaves each toggle's own tier in charge.
- `appearance?: LyraToggleAppearance` (reflected, opt-in) — when set, overrides every owned toggle's
  appearance without rewriting it; unset leaves each toggle's own appearance in charge.
- `label: string = ''` — accessible-name fallback when the host has no `aria-label` (the host
  `aria-label` wins by presence, including an empty value; a whitespace-only `label` is ignored).

**Events:**

- `lr-change-request` — cancelable; an owned toggle is about to flip.
- `lr-change` is the sole value notification after a committed user change, with single-mode exclusivity applied.

The request's `detail: { value, previousValue, option }` (`LyraToggleGroupToggleRequestDetail`) is
the group value that **would** result, the value as it stands, and the toggle the user acted on (kept
by identity). `preventDefault()` keeps every toggle unchanged and no `lr-change` follows; assigning the
group's `value` from a listener resolves the request the same way, and a listener that disables,
detaches or adopts the group, or moves the option out of it or makes it unavailable, drops the change. `lr-change` carries
`{ value, previousValue, option }`. Both details are detached, frozen snapshots. **Both events come from the
group only**: one user activation raises one request, so an ancestor never hears two for one
interaction, and a listener on an individual grouped toggle receives neither. Programmatic `value`, `pressed` and `selection-mode`
changes are silent.

**Types:**

- `LyraToggleGroupToggleRequestDetail { readonly value: readonly string[]; readonly previousValue:
  readonly string[]; readonly option: LyraToggle }` — the request detail.
- `LyraToggleGroupSelectionMode = 'single' | 'multiple'` — the `selectionMode` set.
- `LyraToggleGroupEventMap` — the typed event map for `addEventListener`.

**Keyboard and focus.** One owned toggle's internal button carries `tabindex="0"`: the last focused
(or clicked) toggle, else the first pressed, else the first available; the rest carry `-1`, and no
host ever gets a `tabindex`. ArrowRight/ArrowLeft (mirrored under RTL) or ArrowDown/ArrowUp when
vertical move to the next/previous available toggle with wrap-around, Home/End to the first/last.
Arrows only move focus — Enter and Space toggle the focused toggle. Disabled, `hidden`, `inert`
(or inside an inert wrapper), `aria-hidden`, `aria-disabled` and CSS-hidden toggles are skipped, never
become the tab stop, and ignore activation, a pointer click included. When
the tab-stop toggle is removed or hidden the stop clamps to the next available toggle, else the
previous one, and focus lost with a removed or hidden toggle moves to the new stop unless the user had
already moved it elsewhere; a replacement toggle that has not rendered yet receives focus once it has.

**Methods:** `focus(options?)` focuses the current tab stop; `blur()` releases whichever owned toggle
holds focus; `click()` toggles the current tab stop through its full activation path, so the request
and `lr-change` fire and a veto still applies. `focus()` and `click()` are no-ops while disabled or
when no toggle is available; `blur()` always releases focus.

**Naming.** A host `aria-label` or `label` names the internal `role="group"` element; a host
`aria-labelledby` and `aria-describedby` are forwarded onto it as element references.

**Joined runs.** Horizontally adjacent toggles join into one bordered run (inner corners squared,
borders collapsed), measured from their rendered geometry after layout. A real
`--lr-toggle-group-gap`, a wrapped line, a hidden toggle or a vertical group keeps every toggle's
corners.

**Inside `lr-message-actions`** the group stays one nested composite with its own tab stop: it does
not implement `getToolbarActions()`, and its toggles contribute no actions while grouped.

**Slots:** default — `lr-toggle` children, directly or inside wrappers. Give every toggle a distinct,
non-empty `value`: the group warns once in development when it finds an empty or duplicate one, and
lists each distinct value once.

**CSS parts:** `base` (the `role="group"` flex container).

**Themeable custom properties:** `--lr-toggle-group-gap` (built-in default `0` when horizontal, so
toggles join, and `var(--lr-space-2xs)` when vertical) and `--lr-toggle-group-wrap-gap` (default
`var(--lr-space-2xs)`, between wrapped lines). Narrow allocations wrap intrinsically.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-toggle-group.js';
  import '@aceshooting/lyra-ui/components/lr-toggle.js';
</script>

<lr-toggle-group label="Text formatting" appearance="outlined">
  <lr-toggle value="bold">Bold</lr-toggle>
  <lr-toggle value="italic" pressed>Italic</lr-toggle>
  <lr-toggle value="underline">Underline</lr-toggle>
</lr-toggle-group>

<lr-toggle-group selection-mode="single" label="Highlight colour (optional, pick one)">
  <lr-toggle value="yellow" pressed>Yellow</lr-toggle>
  <lr-toggle value="green">Green</lr-toggle>
</lr-toggle-group>
```
