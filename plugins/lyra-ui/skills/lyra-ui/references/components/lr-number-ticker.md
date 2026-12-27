<!-- GENERATED from llms/utility/lr-number-ticker.md -->

# `lr-number-ticker`

- **Import** `import '@aceshooting/lyra-ui/components/lr-number-ticker.js';` (stable alias, registers tag)
- **Class** `LyraNumberTicker`, unregistered from `@aceshooting/lyra-ui/components/utility/number-ticker/number-ticker.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `experimental` since `32.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 2 parts, 0 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-number-ticker`

Counts to `value` when at least half of it scrolls into view. It starts immediately with `eager`
or when `IntersectionObserver` is unavailable. Each frame uses `Intl.NumberFormat` in the
effective locale. The ticker renders `startValue` before the count and during SSR.

**Properties:**

- `value: number = 0`; `startValue: number = 0` (`start-value`) — first run and `restart()` begin here
- `duration: number = 2000` ms (`0` skips the animation); `delay: number = 0` ms (first run and after `restart()`);
  `easing: string = 'cubic-bezier(0.16, 1, 0.3, 1)'` — any CSS easing, an invalid one falls back to the default
- `eager: boolean = false`
- `type: 'decimal' | 'currency' | 'percent' = 'decimal'`; `currency: string = 'USD'`;
  `currencyDisplay: 'symbol' | 'narrowSymbol' | 'code' | 'name' = 'symbol'` (`currency-display`)
- `withoutGrouping: boolean = false` (`without-grouping`)
- `minimumIntegerDigits`, `minimumFractionDigits`, `maximumFractionDigits`, `minimumSignificantDigits`,
  `maximumSignificantDigits` (kebab-case attributes) — unset by default and clamped to Intl ranges;
  one fraction option alone applies to both bounds; plain decimals keep a steady number of places
- `valueFormatter?: (value: number) => string` — property only; replaces Intl formatting

**Methods:** `restart()` — count again from `startValue`.
**Events:** `lr-finish` (`null` detail) — the ticker settled, including the instant paths. A count
settles early: on the first frame whose formatted text equals the formatted final value it shows
that value, leaves `:state(counting)` and emits `lr-finish`, rather than repainting the same text until
`duration` ends (with the default ease-out curve that is when the number visibly stops; an
overshooting easing settles the first time its text reaches the final value). A `value` change,
mid-count or later, counts on from the number shown; reduced motion turning on mid-count settles at
once.
**CSS parts:** `base`, `value`. **CSS state:** `:state(counting)`.

**Accessibility and motion:** the counting text is `aria-hidden` and the final value is visually
hidden text from the first paint; once settled the number renders once. Only the first count, to the
value the ticker starts with, is silent. Every later `value` change is announced politely through the
shared light-DOM live region. When `value` equals `start-value` at the start there is nothing to
count, so the next change is already announced. `restart()` without a new value is silent. Under
`prefers-reduced-motion: reduce` (or `data-lr-motion="reduce"`) or `duration="0"` it jumps to the final
value and still emits `lr-finish`.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-number-ticker.js';
</script>

<lr-number-ticker value="12840"></lr-number-ticker>
<lr-number-ticker type="currency" currency="EUR" value="98765.43" eager></lr-number-ticker>
```
