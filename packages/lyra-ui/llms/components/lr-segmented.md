<!-- GENERATED from llms/layout/lr-segmented.md -->

# `lr-segmented`

- **Import** `import '@aceshooting/lyra-ui/components/lr-segmented.js';` (stable alias, registers tag)
- **Class** `LyraSegmented`, unregistered from `@aceshooting/lyra-ui/components/layout/segmented/segmented.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 7 parts, 42 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-segmented-track-bg`, `--lr-segmented-track-border-color`, `--lr-segmented-track-height`, `--lr-segmented-track-min-height`; `segment-icon`: `--lr-segmented-icon-bg`, `--lr-segmented-icon-color`, `--lr-segmented-icon-gap`, `--lr-segmented-icon-radius`, `--lr-segmented-icon-size`; `segment-label`: `--lr-segmented-icon-gap`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-segmented`

With `label-display="visible"`, set `labelPlacement` to `start` (attribute `label-placement="start"`) to place the caption at the logical start of the track. The default `top` stacks it above. The start layout uses `--lr-form-control-label-inline-size` (30%) and stacks below `--lr-form-control-label-collapse-inline-size` (20rem). Set `--lr-segmented-color` to change resting unselected text independently of the caption, hint and selected segment. It defaults to `var(--lr-color-text-quiet)`.

Call `focus(options)` to focus the enabled roving segment, `blur()` to release focus, or `click()` to activate it.

Read `omittedItems` after assigning `items` for the number of input positions beyond the 256-position limit.

Caption typography accepts `--lr-form-control-label-font-size`,
`--lr-form-control-label-font-weight`, and `--lr-form-control-label-color`.

A single-select button row with the WAI-ARIA APG `radiogroup` contract built in:
`role="radiogroup"`/`role="radio"`, roving tabindex, automatic activation (click or arrow-key move
both select immediately, like a native radio group), cyclic Arrow/Home/End navigation among
non-disabled items (ArrowDown/ArrowUp step like ArrowRight/ArrowLeft). Left and Right follow the
track's rendered direction, including CSS direction overrides. First-party invention (no `wa-*`/`sl-*` counterpart) — "choose exactly one of N
labeled options, rendered as a button row" is ubiquitous settings/filter-panel UI.
Re-picking the selected value never clears it; for an optional choice the user may clear, or for
zero-or-more pressed buttons, use `lr-toggle-group`.

A compact language switcher keeps short visible labels while each option is named, and pronounced,
in its own language:

```js
switcher.items = [
  { value: 'en', label: 'EN', ariaLabel: 'English', lang: 'en', title: 'English' },
  { value: 'fr', label: 'FR', ariaLabel: 'Français', lang: 'fr', title: 'Français' },
];
```
Navigation starts from the segment that actually received the keyboard event, even when a
controlled `value` write changed the selected or remembered roving item first.

**Properties:**

- `items: readonly LyraSegmentedItem[] = []` (attribute: false) — `LyraSegmentedItem { value:
string; label: string; icon?: unknown; disabled?: boolean | undefined; ariaLabel?: string |
undefined; lang?: string | undefined; title?: string | undefined }`; `icon` renders as an inert,
  `aria-hidden` decorative leading
  visual inside `segment-icon`. It does not replace the required text label or provide an independent
  action or accessible name. The optional `ariaLabel` becomes the segment's accessible name (the
  visible `label` names it when unset), `lang` is set on the segment so its name is pronounced in
  that language, and `title` adds a native tooltip, typically for icon-only items; blank or
  non-string values are ignored and the item still renders. Input is read through a realm-neutral bounded schema snapshot (at most
  256 positions); malformed/hostile entries are skipped, later duplicate values use
  first-valid-value-wins, and the frozen returned array/records never alias caller-owned objects.
- `iconPlacement: LyraSegmentedIconPlacement = 'start'` (attribute `icon-placement`, reflected once
  set) — `'start' | 'end'`, the logical side of the label each item's `icon` renders on; unsupported
  values normalize to `'start'`.
- `iconOnly: boolean = false` (attribute `icon-only`, reflected) — visually hides each segment's
  text label while keeping it as the accessible name, and centers each segment's icon without
  trailing icon margin.
- `fullWidth: boolean = false` (attribute `full-width`, reflected) — stretches the control across
  its container and grows the segments to share the spare width, in every `layout`; a `'scroll'` row
  whose segments no longer fit still scrolls.
- `value: string = ''` — the currently selected item's `value`. Removing the attribute, or
  assigning `null`/`undefined`, clears it to `''`. An `lr-change-request` listener that accepts
  the proposal by assigning the proposed `value` itself completes the selection: focus moves to
  that segment and `lr-activate` fires (no `lr-change`, since the listener made the change). If it
  also calls `preventDefault()`, focus still moves but `lr-activate` does not fire.
- `label: string = ''` — field caption and accessible-name fallback. Property-only naming keeps
  its existing `aria-label` value on the internal `role="radiogroup"`.
- `labelDisplay: LyraLabelDisplay = 'hidden'` (reflected, attribute `label-display`) — shared
  `'visible' | 'hidden'` vocabulary. Only `label-display="visible"` opts into a caption above the
  track, with the same label typography as `lr-select` and `lr-input`. Unset, the caption stays
  visually hidden and the track-only footprint is preserved; unsupported values normalize to
  `'hidden'`. Hidden labels remain available for accessible naming; supporting hints are
  unaffected.
- `labelPlacement: LyraLabelPlacement = 'top'` (reflected, attribute `label-placement`) — with a
  visible caption, `'start'` places it at the logical start of the track and `'top'` stacks it
  above; see the start-layout tokens at the top of this section. Unsupported values, and removing
  the attribute, normalize to `'top'`, and an unsupported attribute is rewritten.
- `omittedItems: number` (readonly) — input positions beyond the 256-position `items` limit on the
  latest assignment.
- `hint: string = ''` — supporting text below the track; the actual radiogroup references its
  same-shadow hint id while content is present.
- `disabled: boolean = false` (reflected) — disables the whole control: the `radiogroup` and every
  segment report `aria-disabled="true"` and neither pointer nor keyboard selects. An item's own
  `disabled` is unaffected. Disabling the control, or every item, while a segment has focus
  releases that focus instead of leaving it on a segment no key can act on.
- `size: '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' | 'small' | 'medium' | 'large' = 'm'` (reflected) —
  visual size on the library's **shared** ladder, the same `--lr-form-control-*` scale
  `lr-input`/`lr-select`/`lr-combobox`/`lr-button` resolve, so a row of mixed controls set to one
  `size` lines up at a matching height. Both spellings of every tier are accepted (`s`/`small`,
  `m`/`medium`, `l`/`large`), so migrating from either upstream is a tag rename with no attribute
  rewrite. Unsupported values, and
  removing the attribute, normalize to `'m'`, and an unsupported attribute is rewritten.
- `layout: 'scroll' | 'wrap' | 'grid' = 'scroll'` (reflected; type `LyraSegmentedLayout`; an unsupported value normalizes to `scroll`) — `scroll`
  keeps one horizontally scrolling row with edge fades, each label on a single line. `wrap` breaks segments onto as many rows as
  the width needs; `grid` places them in `--lr-segmented-columns` (default `3`) equal columns. Both
  multi-row layouts never scroll, drop the edge fade, let long labels wrap and let the track grow
  past `--lr-segmented-track-height`. Arrow keys follow reading order in every layout:
  ArrowRight/ArrowLeft step along a row and continue onto the next or previous row, mirrored under
  RTL.
- `labelBreak: 'anywhere' | 'word' = 'anywhere'` (attribute `label-break`, reflected; type
  `LyraSegmentedLabelBreak`; an unsupported value normalizes to `anywhere`) — how a label breaks in
  `layout="wrap"` and `layout="grid"`. `anywhere` may split inside a word when a segment is narrow.
  `word` wraps only between words: each segment is at least as wide as its longest word and grid
  tracks grow to that width, so a grid overflows its host when the longest words of its columns need
  more room than the host has: use `wrap` or fewer columns there. `scroll` never wraps, so it ignores this.

```html
<lr-segmented layout="grid" style="--lr-segmented-columns: 4" label="Category"></lr-segmented>
<lr-segmented layout="wrap" label-break="word" label="Billing period"></lr-segmented>
```

**Events:**

- `lr-change-request` (`detail: { value, previousValue }`) — a click or Arrow/Home/End
  key is about to select a segment whose value differs from `value`, which still holds
  `previousValue` while it dispatches. Cancelable: `preventDefault()` keeps the current selection,
  and neither `lr-change` nor `lr-activate` fires. A listener may instead resolve it by assigning
  `value` itself, which also suppresses the built-in commit; assigning the proposed value moves focus
  to that segment. Re-picking the current value never asks.
- `lr-change` (`detail: { value }`) — fired when the selected value changes via click or keyboard.
- `lr-activate` (`detail: { value }`) — fired on **every** activation of a non-disabled
  segment (a click, or an Arrow/Home/End key that lands on one), whether or not the selection
  actually moved. Bubbling, composed, not cancelable — it reports that the user picked a segment
  and gates nothing. Use it for the repeat pick `lr-change` deliberately stays silent for: "run
  that report again", reopening a panel, re-fetching the same range. A `click` listener only
  half-covers that case, because keyboard activation produces no click — pressing Home on an
  already-first selection, End on an already-last one, or an arrow key in a one-item row activates
  a segment and fires no click at all. When an activation _does_ move the selection, `lr-change` is
  emitted first and `lr-activate` second, so either listener reads the settled `value`. A
  disabled segment fires neither event.

**Methods:**

- `focus(options?: FocusOptions): void` — focuses the enabled segment that owns the roving tab stop.
- `blur(): void` — removes focus from the focused segment.
- `click(): void` — activates the enabled segment that owns the roving tab stop.
- `scrollToValue(value: string): void` — scroll the segment with the given `value` into view within
  the (possibly overflowing) track, without changing the selection. Scrolls only the track, never
  the page or another scroll ancestor. Honors `prefers-reduced-motion` (falls back to
  `behavior: 'instant'`, which a consumer `scroll-behavior: smooth` cannot animate). This runs automatically when `value`
  is changed programmatically (keyboard navigation already reveals the focused segment on its own),
  so you only need to call it for the "reveal without selecting" case.

**Slots:** `label` and `hint` slots replace their corresponding property
fallbacks. Assigned content, including an empty assigned element, follows native slot fallback
semantics; removing it restores the property. A label slot names the group via a same-shadow
`aria-labelledby` relationship in both display modes. A present host `aria-label` takes precedence,
including an explicitly empty value, without hiding the visible caption. A hint supplies the
same-shadow `aria-describedby` relationship; dynamic slot assignment/removal updates these
relationships. These are noninteractive group captions, with no external-idref forwarding,
label-click action, form association or validation API.

**CSS parts:** `form-control` (caption, track and hint wrapper), `form-control-label` (caption),
`hint` (supporting text), `base` (the `role="radiogroup"` root and horizontal scroll owner),
`segment` (a single `role="radio"` button), `segment-icon` (an optional inert, `aria-hidden`
decorative icon, before the label or after it with `icon-placement="end"`), `segment-label` (the
segment's label text).

**Themeable custom properties:** `--lr-scroll-fade-size` (default `2rem`) — width of the mask fade
at each horizontal scroll edge of the track, painted only while the track actually overflows (a row
that fits is never dimmed). Forced-colors mode removes the decorative mask while preserving the
native horizontal scroll owner. `--lr-segmented-track-min-height` (default
`var(--lr-form-control-height)`), `--lr-segmented-segment-padding` (default
`var(--lr-form-control-padding-block) var(--lr-form-control-padding-inline)`), and
`--lr-segmented-font-size` (default `var(--lr-form-control-font-size)`) are the three knobs the
`size` tier moves — each points at the shared ladder rather than carrying a per-tier value of its
own, so retuning one tier for this component alone is a one-line override instead of a fork. Their
private defaults follow the tier; a public value inherited from an ancestor or set directly on the
element remains authoritative in every tier.

`--lr-segmented-track-height` pins the `base` track's exact height at every `size` tier (it sets
both `block-size` and `min-block-size`), for a row that has to sit flush beside a hard-sized toolbar
control. It is **genuinely undeclared by default** — not `auto` — and that is load-bearing: an
exact-height hatch only works as an undeclared sentinel, because `auto` is itself a valid value that
would always win and would silently turn every tier's `--lr-segmented-track-min-height` floor into
dead code. While it is unset, each tier keeps its own floor and the track grows with its content.
The track floor at the two smallest tiers is 20px at `2xs` and 24px at `xs`. Each segment has a
24×24 CSS pixel minimum box at every size, including with compact padding and a single-character
label. The track can grow beyond its nominal floor to fit these targets.

`--lr-segmented-selected-bg` (default `var(--lr-color-text)`), `--lr-segmented-selected-color`
(default `var(--lr-color-surface)`), `--lr-segmented-selected-font-weight` (default
`var(--lr-font-weight-semibold)`) and `--lr-segmented-selected-shadow` (default
`var(--lr-shadow-xs)` — the shallowest step in the elevation scale, since the checked segment is a
thumb lifted a hair off its own track) style the checked segment's pill. The default pill is the
inverse of the surface (text-coloured fill, surface-coloured label), so the checked state stays at
least 3:1 against a card or dialog in every look and mode; when you override
`--lr-segmented-selected-bg`, also set `--lr-segmented-selected-color` to a label that contrasts with
your fill;
`--lr-segmented-hover-color` (default `var(--lr-color-text)`) styles a hovered segment that is
neither checked nor disabled, independently of the four above — so recoloring the checked pill never
bleeds onto hover. `--lr-segmented-hover-bg` (default `transparent`) and `--lr-segmented-hover-shadow`
(default `none`) style that same hovered segment's background and box shadow; both are undeclared by
default, so they fall back to the segment's own resting values and leave the hover paint unchanged until set. These seven state hooks are inline `var()` fallbacks at the
point of use rather than `:host` declarations, so each can be set on the element _or on any
ancestor_. They exist because
`::part(segment)[aria-checked='true']` is invalid CSS — Shadow Parts forbids an attribute selector
after `::part()`.

`--lr-segmented-active-bg` (default `color-mix(in oklab, var(--lr-segmented-hover-bg, transparent),
var(--lr-color-mix-partner) var(--lr-color-mix-active))`) and
`--lr-segmented-active-color` (default
`var(--lr-segmented-hover-color, var(--lr-color-text))`) style a pressed segment that is neither
checked nor disabled. They use the same inline-fallback inheritance, leaving checked and merely
hovered siblings independent.

Otherwise shared tokens — `--lr-color-border`/`-surface`/`-text`/
`-text-quiet`, `--lr-radius`, `--lr-font-weight-semibold`, `--lr-shadow-xs`,
`--lr-opacity-disabled`, `--lr-focus-ring-*`, and the `--lr-form-control-*` knobs the `size` tier
resolves.

**Optional peer deps:** none.

```html
<lr-segmented></lr-segmented>
<script type="module">
  const seg = document.querySelector("lr-segmented");
  seg.items = [
    { value: "day", label: "Day", icon: "☀" },
    { value: "week", label: "Week", icon: "▦" },
    { value: "month", label: "Month" },
  ];
  seg.value = "week";
  seg.addEventListener("lr-change", (e) => console.log(e.detail.value));
  seg.addEventListener("lr-activate", (e) => console.log("activated", e.detail.value));
</script>
```


```html
<lr-segmented label="Time range" label-display="visible" hint="Choose one range."></lr-segmented>
```

**Known gotchas:**

- arrow-key navigation cycles (past the last non-disabled item wraps to the first, and vice versa)
  rather than clamping at the first/last item, unlike `lr-stepper`'s clamped Left/Right.
- this component self-selects on navigation: clicking or arrow-navigating to an item immediately
  updates `value` and fires `lr-change` — there's no separate "commit" step the way, e.g.,
  `lr-select`'s popup has. `lr-change` is change-only, so re-picking the segment that is already
  selected fires nothing on it; listen for `lr-activate` if a repeat pick is meaningful to
  your application.
- the semantic `radiogroup` lives inside shadow DOM. Set `label`, assign the `label` slot, or set
  a host `aria-label`; a present host attribute wins, including an explicit empty value. Visible
  caption display is opt-in and does not replace this naming precedence.

**Additional API surface:**

- `--lr-segmented-segment-min-size` — Fallback minimum inline and block size of each segment's hit
  area when the per-axis properties below are unset; raise it for a touch target, a smaller value
  never goes below the 24px floor. Default: `var(--lr-size-24px)`.
- `--lr-segmented-segment-min-block-size` — Minimum block size of each segment's hit area, falling
  back to `--lr-segmented-segment-min-size` and floored at 24px (and at `2.75rem` / 44px by default
  under `@media (hover: none), (pointer: coarse)`, while still honoring explicit overrides). Default:
  `var(--lr-segmented-segment-min-size, var(--lr-size-24px))`.
- `--lr-segmented-segment-min-inline-size` — Minimum inline size of each segment's hit area, falling
  back to `--lr-segmented-segment-min-size` and floored at 24px. Default:
  `var(--lr-segmented-segment-min-size, var(--lr-size-24px))`.
- `--lr-segmented-segment-border` — Border shorthand of each segment button. Default: `none`.
- `--lr-segmented-color` — Resting text color of unselected segments. Default: `var(--lr-color-text-quiet)`.
- `--lr-segmented-columns` — Column count of `layout="grid"`; the columns share the track width
  equally. Default: `3`.
- `--lr-segmented-track-gap` — Gap between segments. Default: `var(--lr-size-0-125rem)`.
- `--lr-segmented-track-radius` — Track corner radius. Default: `var(--lr-radius)`.
- `--lr-segmented-segment-radius` — Each segment's own corner radius, independent of the track's.
  Default: `calc(var(--lr-form-control-radius) * 0.7)`.
- `--lr-segmented-track-padding` — Track inset padding. Default: `var(--lr-size-0-125rem)`.
- `--lr-segmented-track-bg` — Background of the `base` track. Undeclared by default (transparent),
  matching its own current absence of a background.
- `--lr-segmented-icon-size` — Box size (inline and block) of `[part='segment-icon']` for
  icon-chip treatments. Default: `auto` (natural width up to `var(--lr-size-2-5rem)`, block size
  `var(--lr-size-1em)`).
- `--lr-segmented-icon-bg` — Background of `[part='segment-icon']`. Default: `transparent`.
- `--lr-segmented-icon-color` — Foreground color of `[part='segment-icon']`. Default: `inherit`.
- `--lr-segmented-icon-radius` — Corner radius of `[part='segment-icon']`. Default: `0`.
- `--lr-segmented-icon-gap` — Spacing between `[part='segment-icon']` and `[part='segment-label']`
  (dropped under `icon-only`). Default: `var(--lr-space-xs)`.
- `--lr-segmented-track-border-color` — Border color of the `base` track. Default: `var(--lr-color-border)`.

Further custom properties:

- `--lr-form-control-label-gap` (default `var(--lr-space-xs)`): Space between the label above the field and the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

---
