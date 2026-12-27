<!-- GENERATED from llms/overlays/lr-badge.md -->

# `lr-badge`

- **Import** `import '@aceshooting/lyra-ui/components/lr-badge.js';` (stable alias, registers tag)
- **Class** `LyraBadge`, unregistered from `@aceshooting/lyra-ui/components/overlays/badge/badge.class.js`
- **Family** `components/overlays/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 6 parts, 30 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `dot`: `--lr-badge-dot-color`, `--lr-badge-dot-size`; `end`: `--lr-badge-gap`; `start`: `--lr-badge-gap`
- **Documented with** `lr-tag` (same section below)
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-badge` and `lr-tag`

Compact status labels. `LyraTag` extends `LyraBadge`, so the two share one visual contract; `lr-tag`
adds tag semantics and an optional remove affordance. Both are static text by default, matching the
mirrored upstreams and avoiding repeated announcements when a category badge is re-rendered.
Authors can opt a genuinely changing badge into live semantics with `role="status"`; that and every
other author-supplied role remain authoritative across updates, hydration, and reconnect.

**Properties** (all are declared by `lr-badge` and inherited by `lr-tag`; `lr-tag` adds the
`variant="text"` spelling plus `withRemove` / `removable`, `value` and `disabled`):

- `variant: 'neutral' | 'brand' | 'primary' | 'success' | 'warning' | 'danger' = 'neutral'`
  (reflected) — the semantic palette. `primary` renders through the same brand palette while
  remaining `primary` on property reads, selectors, serialization and reflection. `lr-tag`
  additionally accepts and preserves `text`, rendering the neutral plain treatment.
- `size: '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' | 'small' | 'medium' | 'large' = 'm'` (reflected) — the shared
  `2xs`–`xl` visual-density ladder (without `lr-chip`'s extra `3xs`), for typography/padding/minimum block size; `m` preserves the original badge
  dimensions. Both short and long upstream spellings round-trip verbatim while resolving to the
  same private effective size for rendering.
- `appearance: 'accent' | 'filled' | 'outlined' | 'filled-outlined' | 'plain' = 'filled-outlined'`
  (reflected) — The second visual axis: `variant` picks the palette, `appearance`
  decides how much of it lands on the fill, the border and the text. `filled-outlined` (the default)
  is quiet tint + loud border + loud text; `filled` drops the
  border, `outlined` drops the fill, `accent` fills solidly with on-loud text, and `plain` drops both
  fill and border while keeping the label color. The border-less appearances use a `transparent`
  border rather than `none`, so switching appearance never changes the badge's layout box.
  For non-neutral variants, loud-fill text needs 4.5:1 contrast with the quiet tint for
  `filled`/`filled-outlined`, and with the surrounding surface for `outlined`/`plain`; custom
  palettes must satisfy the [semantic colour contrast contract](../shared/styles-and-tokens.md#semantic-colour-contrast-contract).
- `pill: boolean = false` (reflected) — Fully-rounded ends instead of the default
  rounded rectangle. Since it defaults to `false`, `pill="false"` is not
  a way to switch it off — remove the attribute, or assign `.pill = false`.
- `attention: 'none' | 'pulse' | 'bounce' = 'none'` (reflected) — An opt-in,
  infinitely-looping attention animation for a badge that has to be noticed: `pulse` draws an
  expanding ring, `bounce` hops the surface vertically (block-direction, so it needs no RTL
  mirroring). Both stop outright — not merely shorten — under `prefers-reduced-motion: reduce`.
  The default does not materialize an attribute; an explicit `attention="none"` is authoritative
  and suppresses the `pulse` shorthand.
- `wrap: boolean = false` (reflected) — lets a long label wrap onto several lines (`white-space:
  normal`, `overflow-wrap: anywhere`) instead of truncating with an ellipsis, like `lr-button`'s and
  `lr-chip`'s `wrap`.
- `dot: boolean = false` (reflected) — renders a decorative leading status dot (`[part="dot"]`,
  `aria-hidden`) coloured with `--lr-color-text-quiet` for `variant="neutral"`, the variant's loud
  ink for non-neutral variants, and the on-solid colour for `appearance="accent"`, sized by
  `--lr-badge-dot-size` (default `var(--lr-size-0-5rem)`) and recoloured by `--lr-badge-dot-color`.
  `attention="pulse"` pulses the dot instead of the surface, and forced colors paint it `CanvasText`.
  A dot-only badge (no text) hides `[part="content"]`, omits border, padding and minimum block size
  under `appearance="plain"` (unless overridden via tokens), and must be named: with `aria-label` or
  `aria-labelledby` the host gets `role="img"` unless the author set a role; without a name a
  development warning reports that colour would be the only cue.

  ```html
  <lr-badge dot variant="success">Healthy</lr-badge>
  <lr-badge dot variant="danger" appearance="plain" aria-label="Down"></lr-badge>
  ```
- `pulse: boolean = false` (reflected) — upstream-compatible shorthand for the pulse attention
  treatment while the `attention` attribute is omitted. Any explicit attention value wins. Lyra's
  intentional `variant="neutral"` and `appearance="filled-outlined"` defaults remain unchanged
  because the two pinned upstreams disagree on both defaults.
- `value?: string` — **`lr-tag` only.** Opaque bookkeeping value echoed in `lr-remove`'s detail;
  never rendered.
- `withRemove: boolean = false` (attribute `with-remove`, reflected) — **`lr-tag` only.** Renders the remove affordance. `lr-badge` never renders one, even if the attribute is
  present on the markup.
- `removable: boolean = false` (attribute `removable`) — **`lr-tag` only.** Shoelace-compatible
  alias for `withRemove`; reading either property reports the shared state. Either authored
  attribute keeps removal enabled until both are absent. Assigning `false` through either property
  clears both attributes, while assigning `true` reflects that property's own spelling.
- `disabled: boolean = false` (reflected) — **`lr-tag` only.** Disables the remove button and suppresses
  `lr-remove`; a tag without `withRemove` has no action to gate.

**Events:** `lr-remove` — noncancelable, bubbles and composes, `detail: { value }` echoing the tag's
`value` property (`undefined` when never set), exactly like `lr-chip`'s, so one handler serves both.
Emitted by `lr-tag` only (a badge emits nothing at all) when the remove button is activated by click
or by Enter/Space while focused; it is a real native `<button>`, so both come for free. Only
rendered, and therefore only fired, while `withRemove` / `removable` is set, and the event's
`target` is the tag itself. `lr-tag` and `lr-chip` share the removable-pill contract: `lr-remove`
with `{ value }`, the `removable` and `with-remove` attributes (aliases on both),
`--lr-<tag>-remove-hover-bg`, the same × glyph size and `disabled` (which disables the remove button
and suppresses `lr-remove`); `lr-chip` also accepts `with-remove` as an alias of `removable`.

Like `<lr-chip>`, a removable `lr-tag` is controlled: activation only announces the request. The
tag remains connected even if a listener calls `preventDefault()` (the event is not cancelable),
and the consumer removes it by updating the collection that rendered it.

If that controlled listener synchronously removes the focused tag, or a direct property write
removes or disables the focused remove button, focus moves to the nearest available composed
action. Focus explicitly moved by the listener is preserved.

For a removable tag, `focus(options?)`, `blur()`, and `click()` delegate to its native remove
button. A plain tag's `click()` retains native `HTMLElement.click()` behavior and dispatches one
host `click`; its `focus()` has no delegated target. Setting `withRemove` / `removable` false
revokes remove-button focus and activation synchronously before the outgoing button is rerendered,
so same-task `click()` uses the plain host behavior instead of firing `lr-remove`. `blur()` remains
available during that same-task window so it can release the stale focused button; after render
there is no owner to blur.

**Slots:** default (the label), `start` (decorative content before the label, typically an icon)
and `end` (content after it, such as a count). The `start` subtree stays visible but is inert and
`aria-hidden`, like the leading icon of `<lr-chip>`, `<lr-alert>` and `<lr-callout>`, so meaningful
text belongs in the default slot. `end` stays in the accessibility tree; mark purely decorative
`end` content `aria-hidden`. Each wrapper collapses entirely (`display: none`, so no stray gap)
while its slot is empty, and is seeded from the light-DOM children before the first render so
declarative content never flashes hidden for a frame.

**CSS parts:** `base` and `badge` are aliases on the same badge/tag surface; `start` and `end` (the slot wrappers, hidden entirely
while empty), `dot` (the decorative status dot, rendered only while `dot` is set), `content` (the wrapper around the default slot — this is the part that truncates with
an ellipsis, deliberately not `base`, so truncating the label never clips the tag's remove
button, whose full hit target takes part in layout), and `remove-button` (`lr-tag` only, rendered only while
`withRemove` / `removable`). The button also carries Shoelace's `remove-button__base` alias and the
upstream `remove-button__button` name, so any of the three part names styles the same native button.

**Themeable custom properties.** Three layers, so a consumer can retune one without restating the
others. Public hooks are consumed through private use-site defaults instead of being redeclared on
the host, so values set directly or inherited from a theme ancestor both win. The same contract
reaches `lr-tag` unchanged.

_Overrides_ — undeclared by default, so they still inherit from a consumer's own ancestor rule, and
win over whatever `variant`/`appearance` resolved: `--lr-badge-background` (falls back to
`--lr-badge-fill`), `--lr-badge-border` (falls back to `--lr-badge-stroke`), `--lr-badge-color`
(falls back to `--lr-badge-text`).

_Palette — what `variant` chooses_: `--lr-badge-tint` (private default
`var(--lr-color-surface)`, the quiet fill; each non-neutral variant changes that private default to
`var(--lr-color-fill-quiet)`, which the shared variants sheet has already re-pointed at that
variant's row of the semantic grid), `--lr-badge-solid` (private default
`var(--lr-color-fill-loud)`, the loud fill used by `appearance="accent"`), `--lr-badge-edge`
(private default `var(--lr-color-border-subtle)`, the border color), `--lr-badge-ink` (private default
`var(--lr-color-text)`, the text color) and
`--lr-badge-on-solid` (default `var(--lr-color-on-loud)`, the text color that stays legible on
`--lr-badge-solid`). An inherited or direct public palette value remains authoritative. Neutral is
the only variant whose border and text colors differ, which is why `-edge` and `-ink` are separate
slots rather than one loud color.

_Surface — what `appearance` routes onto the box_: `--lr-badge-fill` (default
`var(--lr-badge-tint)`), `--lr-badge-stroke` (default `var(--lr-badge-edge)`) and `--lr-badge-text`
(default `var(--lr-badge-ink)`). Set one of these to retune a single appearance without touching the
palette.

_Density and shape:_ `--lr-badge-font-size` (default `var(--lr-font-size-sm)`),
`--lr-badge-font-family` (default `inherit`; shared by `lr-tag`, e.g. `var(--lr-font-mono)` for version tags) sets the label font family, `--lr-badge-font-weight` (default `var(--lr-font-weight-medium)`), `--lr-badge-line-height` (default `var(--lr-line-height-compact)`), and `--lr-badge-text-transform` (default `none`, e.g. `uppercase`) set the label's weight, line height, and case; `--lr-badge-border-width` (default `var(--lr-border-width-thin)`, or `0` on a dot-only `appearance="plain"` badge) sets the surface border width; `--lr-badge-padding-block` (default `0`) adds space above and below wrapped labels on badges and tags. `--lr-badge-padding-inline` (default `var(--lr-space-s)`) and `--lr-badge-min-height` (default
`var(--lr-size-1-25rem)`) — the trio each private effective-size rule rewrites to that step's font size,
inline padding and minimum block size. `--lr-badge-gap` (default `var(--lr-space-2xs)`) is the space between
the `start` slot, the label and the `end` slot — it collapses on its own when a wrapper is empty,
because the empty wrapper is `display: none` rather than zero-width. `--lr-badge-radius` (default
`var(--lr-radius)`; `pill` raises it to `var(--lr-radius-pill)`) is `[part='base']`'s corner radius,
retunable without a `::part(base)` rule and, unlike the density trio, does not vary by `size` — the
same `--lr-button-radius` pattern.

_Attention_: `--lr-badge-attention-duration` (default
`var(--lr-duration-ambient)` — one cycle of the animation), `--lr-badge-attention-easing` (default
`var(--lr-easing-emphasized)` — kept a separate token from the duration so the `animation` shorthand
expands to exactly one timing function), `--lr-badge-pulse-color` (default
`color-mix(in srgb, currentColor 40%, transparent)` — the expanding ring's color; upstream alias
`--pulse-color`),
`--lr-badge-pulse-spread` (default `var(--lr-size-0-25rem)` — how far the ring expands) and
`--lr-badge-bounce-distance` (default `var(--lr-size-0-1875rem)` — the hop's peak travel).

_`lr-tag`'s own two_: `--lr-tag-remove-radius` (default `var(--lr-badge-radius)`, so
retuning the tag's corner retunes the remove button's with it) and
`--lr-tag-remove-hover-bg` (default `color-mix(in srgb, currentColor 16%, transparent)` —
the remove button's `:hover` fill).

**Known gotchas:**

- The remove button's hit target meets the shared `--lr-icon-button-size` minimum in both axes while
  the visible glyph stays compact. Its full allocation participates in layout with no negative
  margins, so adjacent compact tags retain disjoint targets.
- Its accessible name is computed from the default slot's own text ("Remove {label}", localized;
  bare "Remove" for a label-less tag) and re-derived live when that text changes. Text inside the
  decorative `start`/`end` slots never leaks into it. Visible accessible text, forwarding-slot
  reassignment and external assigned-node mutations stay synchronized; hidden/inert/CSS-hidden/
  `aria-hidden` branches are excluded. A host `aria-label`, including an explicit empty value,
  names a single aggregate `role="group"`; it is not copied to the nested action. The remove button
  retains its purpose-specific visible-label/localized-fallback name.
- `appearance` and `variant` are orthogonal: `appearance="plain"` on `variant="danger"` still reads
  as danger, because the palette is chosen before the surface routing.

```html
<lr-badge variant="success" appearance="accent" pill size="s">
  <svg slot="start" aria-hidden="true" width="12" height="12">
    <!-- icon -->
  </svg>
  Live
</lr-badge>

<lr-tag variant="brand" appearance="outlined" with-remove>Design</lr-tag>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-badge.js";
  import "@aceshooting/lyra-ui/components/lr-tag.js";

  document.querySelector("lr-tag").addEventListener("lr-remove", (e) => {
    e.target.remove(); // in an app, update the backing collection instead
  });
</script>
```
