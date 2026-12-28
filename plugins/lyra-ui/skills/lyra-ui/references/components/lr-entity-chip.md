<!-- GENERATED from llms/retrieval/lr-entity-chip.md -->

# `lr-entity-chip`

- **Import** `import '@aceshooting/lyra-ui/components/lr-entity-chip.js';` (stable alias, registers tag)
- **Class** `LyraEntityChip`, unregistered from `@aceshooting/lyra-ui/components/retrieval/entity-chip/entity-chip.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 3 parts, 8 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-entity-chip`

A held Space key is consumed on every auto-repeat but opens only once. Non-text `text`, `type` and `typeLabel` values are ignored.

An inline `@entity` mention for agent prose: flow content, keyboard-focusable, with a hover or
keyboard-focus preview popover (the focused control matches `:focus-visible` and no pointer press preceded it). The knowledge-graph sibling of `lr-citation-badge`, reusing its interaction
contract wholesale. Carries ids through events only — no entity data resolution, no navigation.

Removing `text` or `type` restores `''` and treats it as absent when deriving the button name. Explicit empty strings stay empty, and later valid values restore the
corresponding label/type text.

**Properties:**

- `entityId: string = ''` (attribute `entity-id`)
- `text: string = ''` — the chip's visible text
- `type: string = ''` (reflected) — lets a host theme per type from CSS, e.g.
  `lr-entity-chip[type='person'] { --lr-entity-chip-color: ... }`
- `typeLabel?: string` (attribute `type-label`) — optional type qualifier for the accessible name only; put a type
  that everyone should see into `text`

The internal button always derives its own localized accessible name from `text` and optional
`typeLabel`/`type`. Blank or whitespace-only `text` uses the localized “Untitled entity” fallback
before the type template is composed, so it never produces a leading punctuation fragment such as
`, person`. An authored host `aria-label` intentionally names only the custom-element boundary;
it is not copied onto the shadow button because host naming does not cross that boundary.

**Methods:**

- `focus(options?: FocusOptions)` and `blur()` move focus to and from the chip button.
- `click()` activates the rendered chip button and emits `lr-entity-select`.
- A blank entity ID disables focus and activation.

**Events:** `lr-entity-select` (`detail: { entityId }`, click, or Enter while focused),
`lr-entity-open` (`detail: { entityId }`, dblclick, or Space while focused).

**Slots:** default — rich preview content (typically a compact `lr-entity-card`), shown in a
floating popover on hover or keyboard focus (the focused control matches `:focus-visible` and no pointer press preceded it). No content means no popover and no hover affordance at all.

**CSS parts:** `base` (the clickable `<button>`), `label`, `popover`.

**Themeable custom properties:** `--lr-entity-chip-color` (default `var(--lr-color-brand)`,
text/accent color), `--lr-entity-chip-bg` (default `var(--lr-color-brand-quiet)`),
`--lr-entity-chip-border` (default `transparent`, the chip's `--lr-border-width-thin` outline).

The anchored detail popover is a floating surface and paints from the **shared overlay-surface family**:
`--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default
`var(--lr-color-border-subtle)`) and `--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`). None is
declared on `:host`, so one declaration on `:root` — or on any ancestor, to scope it — retints this
surface together with every other floating surface in the library. `--lr-overlay-radius` (default `var(--lr-radius-container)`) is the matching corner radius.

`--lr-positioning-strategy` — the preview popover reads this same cascading
`absolute`/`fixed` override documented on `<lr-popover>` when it is (re)positioned, falling back to
its own `fixed` default when nothing is set. There is no per-instance `positioning-strategy`
property on `<lr-entity-chip>`; set the custom property on `:root`, a theme, or one clipping
ancestor to change every unset entity chip beneath it.

**Optional peer deps:** none.

```html
<p>
  …first described by
  <lr-entity-chip entity-id="e1" text="Ada Lovelace" type="person">
    <lr-entity-card without-focus></lr-entity-card> </lr-entity-chip
  >.
</p>
<script type="module">
  document.querySelector("lr-entity-chip lr-entity-card").entity = {
    id: "e1",
    label: "Ada Lovelace",
    type: "person",
  };
</script>
```

**Known gotchas:**

- Reuses `lr-citation-badge`'s exact "real preview content" detection (an assigned element with no
  other `slot`, or non-whitespace text) to decide whether a popover exists at all.
- Preview content is supplementary and inert. Disable interactive actions on a slotted
  `lr-entity-card` as shown above, and handle the chip's own `lr-entity-select`/`lr-entity-open`
  events for navigation.
- A blank `entityId` disables the chip and cannot produce an activation/open event.
- An open popover participates in shared Escape ordering even while only hovered, deferring to a
  genuinely topmost overlay opened on top of it.

---
