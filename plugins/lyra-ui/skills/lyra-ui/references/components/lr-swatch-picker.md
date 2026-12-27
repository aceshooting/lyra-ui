<!-- GENERATED from llms/forms/lr-swatch-picker.md -->

# `lr-swatch-picker`

- **Import** `import '@aceshooting/lyra-ui/components/lr-swatch-picker.js';` (stable alias, registers tag)
- **Class** `LyraSwatchPicker`, unregistered from `@aceshooting/lyra-ui/components/forms/swatch-picker/swatch-picker.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 5 parts, 13 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `swatch`: `--lr-swatch-picker-swatch-filter`, `--lr-swatch-picker-swatch-hover-transform`, `--lr-swatch-picker-swatch-scroll-margin-inline`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-swatch-picker`

`:state(selected)` matches while the live value resolves to an option in the current palette.
The selected option retains its `swatch-selected` part; removing that option clears the state.

Keyboard navigation and item-update focus restoration reveal the complete focused swatch
inside scrolling containers, including single-row `nowrap` palettes. Public
`focus({ preventScroll: true })` continues to suppress scrolling.

A single-select picker over a small, fixed set of color swatches with the WAI-ARIA APG
`radiogroup` contract built in: `role="radiogroup"`/`role="radio"`, roving tabindex, automatic
activation (click or arrow-key move both select immediately, like a native radio group), cyclic
Arrow/Home/End navigation (Up/Down as well as Left/Right, so a wrapped grid moves with either
pair). First-party invention (no Web Awesome equivalent). Distinct from
`lr-color-picker`, which is a freeform picker over the whole colour space — this picks exactly one
of N designer-chosen named colors, the shape apps otherwise hand-roll as a row of round
accent-color buttons. Its `items` are the _only_ choices; a `lr-color-picker`'s `swatches` are a
shortcut list alongside a grid, a hue ramp and a text field that can still express any colour.
Arrow/Home/End navigation starts from the swatch that actually received the keyboard event, even
when a controlled `value` write changed the selected or remembered roving item first.

Own `disabled` changes take effect immediately for host `click()` and `focus()`, including calls in
the same task as the property assignment. Blocked activation leaves value and `lr-change` untouched;
blocked focus preserves outside focus and emits no native focus inside the picker.

Browser bundles load the automatic gemstone glyph and its selected-state stylesheet only when
the picker uses `mode="gemstone"` with an item carrying a `gemstone` key and no custom icon.
The first such update waits for the assets. On Node, the standard registration entry
`@aceshooting/lyra-ui/components/lr-swatch-picker.js` loads the glyph and selected styling for
the synchronous server render.

**Properties:**

- `items: readonly SwatchPickerItem[] = []` (attribute: false) — `SwatchPickerItem { readonly value:
string; readonly color: string; readonly label: string; readonly icon?: unknown; readonly
gemstone?: GemstoneKey | undefined; readonly disabled?: boolean | undefined }`; a valid CSS `color` is used as the
  swatch fill, while invalid values, declaration-breaking input, and `url()` are ignored (and are
  never interpolated into a gemstone SVG). `label` is each swatch's accessible name and `title`.
  `icon` is an optional custom shape rendered _instead of_ the plain filled circle. Its rendered
  subtree stays visible but is inert and hidden from assistive technology, so the swatch button
  remains the sole action. `gemstone` selects the canonical faceted glyph when
  `mode="gemstone"`. An explicit `icon` wins over `gemstone`. `disabled: true` marks one swatch
  unavailable: a real `disabled` button that arrow keys skip and that cannot be selected, dimmed
  like a disabled picker, while the rest of the row stays selectable. Assignments are bounded to the
  first 512 items and copied
  into a frozen owned snapshot; mutate a new array/item and reassign it to update the palette.
  Every assignment re-reads each item's fields, so an item object mutated in place and passed
  again inside a new array updates too. An assignment made from inside an item getter during
  another assignment wins. Fresh items with unchanged fields retain their radio nodes and keyboard focus without a blur.
  Custom icons match by identity. Duplicate values remain distinct occurrences; surviving original
  item identities take precedence when a palette mixes original and equivalent fresh items.
- `value: string | null = null` — the currently selected option's `value` (controlled); `null`
  leaves nothing selected while keeping the first swatch tabbable.
- `size: LyraSize = 'm'` (reflected; `'2xs' | 'xs' | 's' | 'm' | 'l' | 'xl'`, plus the Web Awesome /
  Shoelace spellings `'small' | 'medium' | 'large'` for `s`/`m`/`l` — scales the swatch hit-area and
  fill diameter proportionally, hit-area floored at 24px; not pixel-matched to `lr-input`'s
  row-height scale)
- `mode: 'swatch' | 'gemstone' = 'swatch'` (reflected) — `swatch` preserves the plain-circle
  default. `gemstone` renders the shared glyph for options carrying a `gemstone` key and enables
  the selected glow/shine defaults. That automatic glyph's checked-state halo/shine is the exact
  `gemstoneSelectedGlyphStyles` stylesheet the theme module also exports standalone (see
  `theme/gemstones.js` below), so a glyph rendered elsewhere on the page — e.g. a header trigger
  showing the current selection — can match this picker exactly by consuming the same export. An
  explicit `icon` on a `gemstone`-mode item is a consumer shape, not that shared glyph, and keeps
  this picker's own generic selected-icon glow instead (see `--lr-swatch-picker-gemstone-*` below).
- `accessibleLabel: string = ''` (attribute `aria-label`) — accessible name copied to the internal
  `role="radiogroup"`; attribute presence wins, including an explicitly empty name.
- `disabled: boolean = false` (reflected) — locks the whole picker. Every swatch renders as a real
  `disabled` `<button>`, so it leaves the tab sequence and cannot be activated; arrow/Home/End
  navigation and host `click()` become no-ops; and the swatches dim to `--lr-opacity-disabled` with
  a `not-allowed` cursor and no hover lift. This is the picker's own attribute only: the control is
  deliberately **not** form-associated (it submits nothing and carries no `name`, validity or reset
  semantics), so an ancestor `<fieldset disabled>` does not cascade into it — disable the picker
  itself alongside the fieldset when a form needs both.

**Events:** `lr-change-request` (`detail: { value, previousValue }`) — cancelable,
dispatched before a click or Arrow/Home/End key selects a swatch other than the current one, while
`value` still holds the current selection. `preventDefault()` keeps the selection and suppresses
`lr-change`; a listener may instead resolve the request by assigning `value` itself, which also
suppresses the built-in commit. A refused or redirected request emits no `lr-activate`, and an
arrow key it refused leaves focus on the swatch it started from. No `lr-activate` follows either
when the listener disables the picker or removes the proposed swatch from `items`.
`lr-change` (`detail: { value, previousValue }`) — fired only when the selected value actually
changes via click or keyboard (re-selecting the current swatch is a no-op).
`lr-activate` (`detail: { value }`) — fired on **every** activation of a swatch (a click, or an
Arrow/Home/End key that lands on one), whether or not the selection actually moved. Bubbling,
composed, not cancelable — it reports that the user picked a swatch and gates nothing. `value` is
the activated swatch's own value. Use it for the repeat pick `lr-change` deliberately stays silent
for, which is otherwise unobservable: the swatches live in this shadow root, so a retargeted `click`
names no swatch, and keyboard activation produces no click at all — Home on an already-first
selection, End on an already-last one, or an arrow key in a one-item row activates a swatch and
fires nothing else. When an activation _does_ move the selection, `lr-change` is emitted first and
`lr-activate` second, so either listener reads the settled `value`.

**Slots:** none.

**CSS parts:** `base` (the `role="radiogroup"` root), `swatch` (a single `role="radio"` color
swatch's interactive hit target, sized via `--lr-swatch-picker-hit-size` — its private default
follows `size` and is floored at 24px), `swatch-selected` (a token added to the selected swatch's
part list, so `::part(swatch-selected)` styles it from outside), `swatch-fill` (the filled circle
inside it, sized via
`--lr-swatch-picker-fill-size` — defaults to `--lr-size-1-5rem`, with a private default that also
follows `size` —
rendered when the option has no `icon`), `swatch-icon` (the option's `icon` shape, rendered in its
place when it has one, with its inherited `font-size` set to the same fill-size token so a `1em`
glyph fills the wrapper; the wrapper is inert and aria-hidden across the flattened subtree).
A selected custom icon keeps an outline in the selected color, including when its glow is zero.
Exactly one of `swatch-fill`/`swatch-icon` is mounted per swatch, so the two never coexist.

**Themeable custom properties:** `--lr-swatch-picker-selected-color` (ring color around the
selected swatch, defaults to `--lr-color-brand`, themeable independently of the focus ring),
`--lr-swatch-picker-selected-blur` (default `0` — a crisp ring; set a real length such as `0.4rem`
for a soft glow. It is the blur radius of `swatch-fill`'s `box-shadow` ring, and of the equivalent
`drop-shadow()` used for a `swatch-icon` rendering a consumer-supplied `icon`, since `box-shadow`
can't follow a slotted icon's real shape), `--lr-swatch-picker-shine-duration` (default `0s`, a
no-op; set a duration such as `1.6s` for a looping brighten-and-settle pulse on the selected
swatch. It drives a separate `filter: brightness()` keyframe rather than `box-shadow`, so it
composes with the blur token and works identically for a fill and a consumer-supplied icon;
disabled outright under `prefers-reduced-motion: reduce`, which also drops the hover/selection
scale transition), `--lr-swatch-picker-hit-size` (hit-area
size; its private default follows `size`), `--lr-swatch-picker-fill-size` (visible fill/icon
diameter; its private default follows `size`; set this hook on an ancestor/direct host to override
every tier, or `--lr-theme-swatch-picker-fill-size` on an ancestor for a shared default),
`--lr-swatch-picker-gemstone-selected-blur` (default `--lr-size-0-5rem` in gemstone mode, aliased
onto the shared `--lr-gemstone-selected-blur` so the two cannot drift apart — applies to a plain
color-fill swatch and to a consumer-supplied `icon` override in gemstone mode, NOT to the
automatic gemstone glyph itself), `--lr-swatch-picker-gemstone-shine-duration` (default `1.8s` in
gemstone mode, same aliasing and scope as `--lr-swatch-picker-gemstone-selected-blur`);
plus shared tokens — `--lr-color-border`/`-brand`, `--lr-space-xs`,
`--lr-border-width-thin`/`-thick`, `--lr-radius`, `--lr-transition-fast`, `--lr-focus-ring-*`,
and the per-tier `--lr-size-*` tokens. The automatic gemstone glyph's own checked-state halo/shine
is themed independently, through `--lr-gemstone-selected-color`/`-blur`/`-shine-duration` and
`--lr-gemstone-selected-animation` — see
`theme/gemstones.js`'s `gemstoneSelectedGlyphStyles` below, the exact stylesheet this picker
loads with the glyph and adopts into its shadow root, again after a move to another document.

**Optional peer deps:** none.

```html
<lr-swatch-picker aria-label="Accent color"></lr-swatch-picker>
<script type="module">
  const picker = document.querySelector("lr-swatch-picker");
  picker.items = [
    { value: "blue", color: "#0969da", label: "Blue" },
    { value: "green", color: "#1a7f37", label: "Green" },
    { value: "purple", color: "#8250df", label: "Purple" },
  ];
  picker.value = "green";
  picker.addEventListener("lr-change", (e) => console.log(e.detail.value));
</script>
```

For the shared gemstone accent mode, import the Lit-free palette data entry. The glyph renderer
remains available separately from `theme/gemstones.js` for Lit templates; palette-only consumers
do not need to load Lit. The consumer still owns localized labels, display order, and the initial
value:

```ts
import "@aceshooting/lyra-ui/components/lr-swatch-picker.js";
import { GEMSTONES } from "@aceshooting/lyra-ui/theme/gemstones-data.js";

const order = ["emerald", "ruby", "sapphire", "hematite"] as const;
picker.mode = "gemstone";
picker.items = order.map((key) => ({
  value: key,
  color: GEMSTONES[key].fill,
  label: localizedGemstoneName(this, key),
  gemstone: key,
}));
picker.value = "ruby";
```

To match this picker's checked-glyph halo/shine on a `gemstoneGlyph()` rendered anywhere else
(e.g. a header trigger button showing the current selection before it opens the picker in a
popover), import both Lit-based exports and reuse them directly instead of re-authoring the
treatment: `gemstoneGlyph()` for the markup and `gemstoneSelectedGlyphStyles` — a `CSSResult` — in
the consuming component's own `static styles`, then toggle the `data-lr-gemstone-selected` boolean
attribute on the element wrapping the rendered glyph to switch the halo/shine on:

```ts
import { gemstoneGlyph, gemstoneSelectedGlyphStyles } from "@aceshooting/lyra-ui/theme/gemstones.js";

class AccentTrigger extends LitElement {
  static styles = [gemstoneSelectedGlyphStyles];
  render() {
    return html`<button ?data-lr-gemstone-selected=${this.hasSelection}>
      ${gemstoneGlyph()}
    </button>`;
  }
}
```

**Known gotchas:**

- arrow-key navigation cycles (past the last swatch wraps to the first, and vice versa) rather than
  clamping, and self-selects on move — arrow-navigating to a swatch immediately updates `value` and
  fires `lr-change`, there's no separate commit step.
- live `items` changes preserve a focused swatch by item-object identity across reorders.
  Removing the focused option moves focus and the roving tab stop to the nearest surviving swatch
  (the next item at that position, or the previous item when the final option was removed) without
  changing the controlled `value` or emitting `lr-change`.
- under RTL (nearest `dir="rtl"` ancestor) `ArrowLeft`/`ArrowRight` swap which direction they move.
- each swatch's fill comes from its option's `color`, applied through a per-swatch custom property
  set inline on `[part='swatch']` and read by `[part='swatch-fill']`, so a consumer's
  `::part(swatch-fill)` `background-color` rule can still override it.
- style the selected swatch from outside with `::part(swatch-selected)` or the
  `--lr-swatch-picker-selected-color`/`-selected-blur`/`-shine-duration` tokens, not through
  `::part(swatch)[aria-checked='true']`: the CSS Shadow Parts spec only allows a fixed set of
  pseudo-classes after `::part()`, not arbitrary attribute selectors, so that combinator never
  matches.
- the semantic `radiogroup` lives inside shadow DOM. Set `accessibleLabel` or a host `aria-label`;
  the component deliberately forwards the resulting name to that internal role.
- the automatic gemstone glyph's checked-state halo/shine is themed through
  `--lr-gemstone-selected-color`/`-blur`/`-shine-duration`/`-animation`, not through
  `--lr-swatch-picker-selected-*`/`-gemstone-*` — those style a plain color-fill swatch or a
  consumer-supplied `icon` override instead, even while `mode="gemstone"`.

**Additional API surface:**

- `--lr-swatch-picker-gap` — Gap between swatches. Default: `var(--lr-space-xs)`.
- `--lr-swatch-picker-wrap` — `flex-wrap` on the swatch row. Default: `wrap`. Set `nowrap` to confine every swatch to a single
  row — the case this exists for is a picker inside a fixed-width popover, where a second row
  changes the panel's height and moves the popover under its trigger. A custom property rather
  than an attribute, so it inherits through wrappers like the gap and hit-size hooks beside it;
  tuning the gap and hit size small enough to avoid wrapping is a guess that breaks at the next
  swatch added.
- `--lr-swatch-picker-swatch-scroll-margin-inline` — Inline scroll margin on each
  `[part~='swatch']` button. Default: `0`.
- `--lr-swatch-picker-swatch-filter` — Resting CSS `filter` applied to `[part~='swatch']`.
  Default: `none`.
- `--lr-swatch-picker-swatch-hover-transform` — Hover `transform` applied to enabled
  `[part~='swatch']` buttons; collapses to `none` under `prefers-reduced-motion: reduce` and
  reduced-motion scopes. Default: `none`.

### gemstoneAccentPicker — the signature accent selector

`gemstoneAccentPicker` names the canonical composition of `lr-icon-button`, `lr-popover`, and
`lr-swatch-picker mode="gemstone"`. It is a **pattern name, not an exported component or tag**.
Use it for application accent selection: a glowing current-gem trigger, one compact
“Selected accent: Emerald” heading (with the selected name updated), and all nine canonical
gemstones, in `GEMSTONE_KEYS` order, in one row. Use that same localized selected-value label for
the trigger's accessible name and hover title, dialog, radiogroup, and single visible heading.
Interpolate the selected name through the application's locale catalog. Each localized item `label`
supplies its option's accessible name and title through `lr-swatch-picker`. Omit introductory copy
and a second selected-name row.

The consuming Lit component imports these granular entries and lists
`gemstoneSelectedGlyphStyles` in its `static styles` ahead of the CSS that follows.
`components/forms/icon-button/icon-button-register.js` can replace `components/lr-icon-button.js` when no icon
button in the application uses `icon` or `src`:

```ts
import '@aceshooting/lyra-ui/components/lr-icon-button.js';
import '@aceshooting/lyra-ui/components/lr-popover.js';
import '@aceshooting/lyra-ui/components/lr-swatch-picker.js';
import {
  GEMSTONE_KEYS,
  GEMSTONES,
  gemstoneGlyph,
  gemstoneSelectedGlyphStyles,
  type GemstoneKey,
} from '@aceshooting/lyra-ui/theme/gemstones.js';
```

`--accent-color` and `--text-color` are application-owned theme tokens.
`--lr-overlay-max-inline-size` lifts the popup's default 20rem cap so the 20rem palette plus the
popover's own padding fits. Both `--lr-gemstone-selected-*` values reach the trigger glyph and the
picker's checked glyph alike: a 0.42rem halo at 92% of the accent. Leave
`--lr-gemstone-selected-shine-duration` unset to keep the default 1.8s shine. For an independent
**Shine OFF** choice, set `--lr-gemstone-selected-animation: none` on the common popover scope or
another ancestor of both glyphs. This stops the animation while preserving the static halo,
selected accent, and checked semantics. Remove the property to restore the default shine;
do not use a zero duration or pause an infinite animation as an OFF setting. Persistence of
this choice stays with the application, separately from its motion preference. The
`--lr-icon-button-*` values keep the trigger free of a rectangular fill at rest, on hover, and
while pressed:

```css
.gemstone-accent-picker {
  --lr-overlay-max-inline-size: 22rem;
  --lr-gemstone-selected-color: color-mix(in srgb, var(--accent-color) 92%, transparent);
  --lr-gemstone-selected-blur: .42rem;
}
.gemstone-accent-picker lr-icon-button {
  --lr-icon-button-bg: transparent;
  --lr-icon-button-hover-bg: transparent;
  --lr-icon-button-active-bg: transparent;
  --lr-icon-button-border: none;
}
.gem { display: inline-flex; inline-size: 1.15rem; block-size: 1.15rem; }
.gem svg { inline-size: 100%; block-size: 100%; }
.palette {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: .15rem;
  inline-size: 20rem;
  padding: .3rem;
}
.heading {
  margin: .2rem .3rem .5rem;
  color: var(--text-color);
  font-size: .75rem;
  font-weight: 600;
}
.palette lr-swatch-picker {
  padding: 0 .3rem .3rem;
  --lr-swatch-picker-hit-size: 1.75rem;
  --lr-swatch-picker-wrap: nowrap;
  --lr-swatch-picker-gap: .25rem;
}
@media (max-width: 30rem) {
  .palette { inline-size: auto; }
  .palette lr-swatch-picker {
    --lr-swatch-picker-hit-size: 1.5rem;
    --lr-swatch-picker-gap: .125rem;
  }
}
```

At the default 16px root font size, `1.75rem`/`.25rem` give 28px targets with 4px gaps, and
`1.5rem`/`.125rem` give 24px targets with 2px gaps. Below 30rem the palette shrinks to its row, so
the popup fits a 320px viewport without scrolling. A `calc(100dvw - 2.5rem)` palette overflows the
popup by 2px there. Apply `data-lr-gemstone-selected` to the transparent glyph wrapper, not the
whole trigger, so the halo follows the gem's silhouette. The focus ring belongs to keyboard focus;
do not add a permanent circular selection border. Leave the popover's default content padding and
arrow intact.

Pass the host element to `localizedGemstoneName()` so the swatches and trigger follow its locale.
Resolve the selected-accent message with the same host and optional message overrides.

```ts
import { localizedGemstoneName, resolveLyraString } from '@aceshooting/lyra-ui/localization.js';

const items = GEMSTONE_KEYS.map((key) => ({
  value: key,
  color: GEMSTONES[key].fill,
  label: localizedGemstoneName(this, key),
  gemstone: key,
}));

const name = localizedGemstoneName(this, selected);
const label = resolveLyraString(this, 'styleSelectedAccent', undefined, undefined, { name });
html`
  <lr-popover class="gemstone-accent-picker" placement="bottom-end"
    popup-role="dialog" aria-label=${label}>
    <lr-icon-button slot="trigger" label=${label} title=${label}>
      <span class="gem" data-lr-gemstone-selected aria-hidden="true">${gemstoneGlyph(GEMSTONES[selected].fill)}</span>
    </lr-icon-button>
    <div class="palette">
      <p class="heading">${label}</p>
      <lr-swatch-picker mode="gemstone" aria-label=${label}
        .items=${items} .value=${selected}
        @lr-change=${(event: CustomEvent<{ value: string }>) => onAccentChange(event.detail.value)}>
      </lr-swatch-picker>
    </div>
  </lr-popover>
`;
```

The parts already supply the behavior, so do not re-implement it. The picker is a roving-tabindex
`radiogroup` with `aria-checked` and a `:focus-visible` ring per swatch, and its Arrow keys swap
under RTL. The popover keeps `bottom-end` on the logical end under RTL and returns focus to the
trigger on Escape. `gemstoneSelectedGlyphStyles` stops the shine under
`prefers-reduced-motion: reduce` and under application `motion: 'reduce'` with `preferences.css`
loaded, even when the public animation hook explicitly requests a loop. Verify 320px and desktop
layouts, enlarged text, and both color
modes. In a sidebar or settings panel, the caption and row may appear inline with the same glow
and spacing; use the compact tier when the container is narrow and allow wrapping if even that
tier cannot fit. Never shrink targets below 24px. Application theme application, default accent,
validation, and persistence remain caller-owned.

---
