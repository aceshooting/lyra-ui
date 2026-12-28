<!-- GENERATED from llms/overlays/lr-progress-bar.md -->

# `lr-progress-bar`

- **Import** `import '@aceshooting/lyra-ui/components/lr-progress-bar.js';` (stable alias, registers tag)
- **Class** `LyraProgressBar`, unregistered from `@aceshooting/lyra-ui/components/overlays/progress/progress-bar.class.js`
- **Family** `components/overlays/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 5 parts, 12 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `indicator`: `--lr-progress-track-radius`; `track`: `--lr-progress-track-radius`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-progress-bar`

A determinate or indeterminate progress bar with an independently visible label and optional
formatted percentage.

**Server rendering:** `render-and-hydrate`, static-safe, like `lr-progress-ring`. Slotted label text
becomes the accessible name after hydration; set `label` when the served page must name the bar.

**Properties:** `value` (reflected), `max`, `indeterminate` (reflected), `variant` (reflected), `withValue` (`with-value`),
`label` (mapped accessible-name property), the read-only `indicator` element and `indicatorOffset` (the unfilled
percentage of the track; a fixed `65` while indeterminate, not the painted position), shared with the ring, and `size: LyraSize = 'm'` (reflected) —
`'2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' | 'small' | 'medium' |
'large'`. Track/indicator thickness tier, on the shared six-step ladder: `0.25rem` (`2xs`),
`0.375rem` (`xs`), `0.625rem` (`s`/`small`), `1rem` (`m`/`medium`), `1.25rem` (`l`/`large`), `1.5rem` (`xl`) — each value feeds
`--lr-progress-track-height`'s private default. An explicit `--lr-progress-track-height` (or the
upstream `--track-height`/`--height` aliases) still wins over every tier.

The rendered progressbar exposes `aria-valuemin`, `aria-valuemax`, and `aria-valuenow` when
determinate. Slotted label content is always visible and names the progressbar unless an explicit
label overrides it; `with-value` controls only whether the locale-formatted percentage is appended
while determinate. The label row collapses when it has neither visible label text nor a percentage.
Live label mutations and reassignment stay synchronized through nested forwarding slots. Hidden,
inert, CSS-hidden and `aria-hidden` branches do not name the role; a visible descendant can restore
text suppressed only by an ancestor's `visibility:hidden|collapse`. Host `aria-label` precedence is
presence-based, so an explicitly empty value remains empty rather than invoking a fallback. Under
reduced motion an `indeterminate` bar (and ring) stops moving and renders full length, dimmed, so
it never reads as a partial value.

**Slots:** default — label content; `label` — compatibility alias for the default slot.
**CSS parts:** `base` and `progress-bar` are aliases on the same progressbar; `track`, `indicator`,
`label`.
**Themeable custom properties:** `--lr-progress-track-height` (default
`var(--lr-progress-height, var(--_lr-progress-track-height))`; `--lr-progress-height` is the legacy
fallback, and the private `--_lr-progress-track-height` is the `size` property's own tier value,
`1rem` at the `m` default, unchanged),
`--lr-progress-track-color` (default `var(--lr-color-brand-quiet)`),
`--lr-progress-track-radius` (default `var(--lr-radius-pill)`; `indicator`'s `border-radius:
inherit` picks up the same value, so retuning the track retunes both without a
`::part(track)`/`::part(indicator)` rule),
`--lr-progress-indicator-color` (default `var(--lr-progress-indicator-variant-color)`), and
`--lr-progress-label-color` (default `var(--lr-color-text)`). Upstream aliases are `--height` and
`--track-height`, plus `--track-color`, `--indicator-color`, and `--label-color`.

`--lr-progress-indicator-variant-color` is the palette slot the active `variant` feeds: it resolves
to that variant's loud fill from the shared semantic grid (`var(--lr-color-fill-loud)`), falling back
to `var(--lr-color-brand)` on an element that has not updated yet. `neutral` resolves to the quiet
text grey (`var(--lr-color-text-quiet)`) instead, because the neutral loud tier follows the brand in
the default look; `lr-progress-ring` does the same. It sits _inside_
`--lr-progress-indicator-color` and the upstream `--indicator-color` alias in the fallback chain, so
setting either of those still wins outright. Set the variant-color slot instead when you want to retheme one semantic
tone while leaving the rest of the grid alone.

**Additional API surface:**

- `--lr-progress-duration` — Indeterminate sweep timing. Default: `var(--lr-transition-ambient)`.
