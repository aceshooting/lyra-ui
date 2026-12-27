<!-- GENERATED from llms/overlays/lr-progress-ring.md -->

# `lr-progress-ring`

- **Import** `import '@aceshooting/lyra-ui/components/lr-progress-ring.js';` (stable alias, registers tag)
- **Class** `LyraProgressRing`, unregistered from `@aceshooting/lyra-ui/components/overlays/progress/progress-ring.class.js`
- **Family** `components/overlays/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 5 parts, 14 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-progress-ring`

A circular progress indicator with the same value contract as `lr-progress-bar`.

**Properties:** `value: number = 0` (reflected), `max: number = 100`, `indeterminate: boolean = false`
(reflected), `variant: LyraProgressVariant = 'brand'` (reflected — matches sibling
`lr-progress-bar`'s semantic-palette vocabulary: `neutral`/`brand`/`success`/`warning`/`danger`;
an unsupported value falls back to `brand` on both),
`withValue: boolean = false` (attribute `with-value`),
`label: string = ''` (the mapped accessible-name property), and `size: LyraSize = 'm'` (reflected) —
`'2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' | 'small' | 'medium' |
'large'`. Outer diameter tier, on the shared six-step ladder: `1.25rem` (`2xs`), `1.75rem` (`xs`),
`2.25rem` (`s`/`small`), `2.5rem` (`m`/`medium`),
`3rem` (`l`/`large`), `3.5rem` (`xl`) — each value feeds `--lr-progress-ring-size`'s private
default. An explicit `--lr-progress-ring-size` (or the upstream `--size` alias) still wins over
every tier. The center label scales with the resolved diameter and ellipsizes within the opening.
Track and indicator widths have independent tokens. Host
`aria-label` takes precedence; otherwise the name falls back to `label`, visible default- or
`label`-slot text when supplied, then the localized "Progress".
Non-finite/out-of-range `value`/`max` are normalized (`max <= 0` falls
back to `100`, `value` clamps to `[0, max]`) rather than producing NaN geometry.
**Slots:** default — replaces the built-in center label, which otherwise renders the rounded
percentage **only when `with-value` is set** (and nothing at all while `indeterminate`); `label` —
named alias for center content, matching `lr-progress-bar`. Visible text in either slot replaces the
percentage.
The percentage is opt-in via `with-value` (default `false`), matching `lr-progress-bar`.
`aria-valuetext` carries it regardless, so the accessible value is unaffected.
Its accessible text uses the same visibility filtering, forwarding-slot mutation/reassignment
tracking, and explicit-empty host-label precedence as `lr-progress-bar`.
**Live members:** `indicator: SVGCircleElement | null` returns the rendered indicator circle (or
`null` before rendering). `indicatorOffset: number` returns the normalized stroke offset used for
that circle, including the indeterminate value. The indicator node remains stable across ordinary
value updates and reconnection while the offset updates live.
**CSS parts:** `base` and `progress-ring` are aliases on the same progressbar; `track`, `indicator`,
`label`.
**Themeable custom properties:** `--lr-progress-ring-size` (default
`var(--size, var(--_lr-progress-ring-size))`; `--size` is the upstream alias, and the private
`--_lr-progress-ring-size` is the `size` property's own tier value, `2.5rem` at the `m` default,
unchanged — the ring's inline and block size), `--lr-progress-ring-track-width` (default
`var(--lr-theme-progress-ring-track-width, var(--lr-size-4px))` — a dedicated, opt-in theme hook, set
on `:root` or any ancestor to retune this ring specifically; it stays unset, and `4px` applies, whether
or not `theme.css` is imported),
`--lr-progress-ring-track-color` (default `var(--lr-color-brand-quiet)`),
`--lr-progress-ring-indicator-width` (defaulting to the track width),
`--lr-progress-ring-indicator-color` (default
`var(--lr-progress-ring-indicator-variant-color)`, so the active `variant` supplies the color),
`--lr-progress-ring-indicator-variant-color` (same override precedence as
`lr-progress-bar`'s `--lr-progress-indicator-variant-color` — the palette slot `variant` resolves
into),
`--lr-progress-ring-indicator-transition-duration` (default `var(--lr-transition-base)`), and
`--lr-progress-duration` (default
`var(--lr-transition-ambient)` — the indeterminate spin period, the same token and the same default
as `lr-progress-bar`'s sweep, so it flattens under `prefers-reduced-motion: reduce` with the rest of
the ambient motion).
Upstream aliases are `--size`, `--track-width`, `--track-color`, `--indicator-width`,
`--indicator-color`, and `--indicator-transition-duration`.
