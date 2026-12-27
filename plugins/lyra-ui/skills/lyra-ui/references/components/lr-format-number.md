<!-- GENERATED from llms/utility/lr-format-number.md -->

# `lr-format-number`

- **Import** `import '@aceshooting/lyra-ui/components/lr-format-number.js';` (stable alias, registers tag)
- **Class** `LyraFormatNumber`, unregistered from `@aceshooting/lyra-ui/components/utility/format/format-number.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** shared surface only
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-format-number`

`Intl.NumberFormat` output.

Set `scale="si"` and supply the base symbol in `unit` to display an engineering quantity.
For example, `<lr-format-number locale="fr" scale="si" unit="Wh" value="1500000"></lr-format-number>`
displays `1,5 MWh`. The default `scale="none"` keeps the standard formatter. SI mode uses decimal
notation, honors grouping and digit options, and promotes an amount that rounds to 1000.
`minPrefix` (attribute `min-prefix`) and `maxPrefix` (attribute `max-prefix`) bound the ladder of `""`, `k`, `M`, `G`, and `T`. Set both to the same
prefix to share a scale across chart labels. `unitSeparator` (attribute `unit-separator`) defaults to a narrow no-break space
and accepts an empty string. A missing unit or invalid prefix interval displays the fallback slot.

Removing `currency` restores the `'USD'` default.
An explicitly blank currency also keeps its existing USD formatting fallback, and a later valid
currency takes effect normally.

Shared by the formatters (`lr-format-number`, `lr-format-date`, `lr-format-duration`, `lr-format-bytes`,
`lr-relative-time`): each is text-only — a `display: inline` host that inherits the surrounding color and font, with **no CSS parts, no events, and
no themeable custom properties of its own** — rendering one formatted string into its shadow root.
Locale comes from the shared `effectiveLocale` (this element's own `locale`, else the nearest
inherited `lang`; see `llms/shared/localization-and-rtl.md`) and is passed to `Intl` as `undefined` when it resolves
empty; that resolves to the active `setLyraLocale()` locale, else English. Every `Intl` instance is pulled from the shared
memoized `internal/intl-cache.ts` (one instance per locale + options pair, LRU-capped), so these are
cheap to use per row in a large table or feed.

Malformed runtime options fall back to a safe option set without discarding an otherwise-valid
effective locale. A locale the engine rejects falls back to the active locale, then English.

**Properties:**

- `value: number | bigint | string = 0`. Decimal strings preserve exact digits within the native `Intl.NumberFormat` decimal-string exponent range. Integer strings and integral scaled amounts retain the bigint range. Blank or removed value attributes restore zero.
- `minorUnits: number = 0` (`minor-units`, reflected). A positive integer scales an integer input by a decimal power before localization. For example, `value="12345" minor-units="2"` formats 123.45. A fractional input with a positive scale or an invalid scale displays the fallback slot.
- `type: 'currency' | 'decimal' | 'percent' = 'decimal'`
- `scale: 'none' | 'si' = 'none'`, `unit: string = ''`, `minPrefix: LyraSiPrefix = ''` (`min-prefix`),
  `maxPrefix: LyraSiPrefix = 'T'` (`max-prefix`) and `unitSeparator: string = '\u202f'`
  (`unit-separator`) — the SI options described above; a non-string separator uses the default separator
- `currency: string = 'USD'` and `currencyDisplay: 'symbol' | 'narrowSymbol' | 'code' | 'name' =
'symbol'` (`currency-display`); used only by currency formatting
- `withoutGrouping: boolean = false` (`without-grouping`) and `noGrouping: boolean = false`
  (`no-grouping`) — Web Awesome/Shoelace aliases; either disables grouping separators. With both
  false, the `Intl.NumberFormat` option is omitted so each locale and notation keeps its own default
  grouping policy
- `notation: 'standard' | 'compact' | 'scientific' | 'engineering' = 'standard'`
- `minimumIntegerDigits?: number` (attribute `minimum-integer-digits`)
- `minimumFractionDigits?: number` (attribute `minimum-fraction-digits`)
- `maximumFractionDigits?: number` (attribute `maximum-fraction-digits`)
- `minimumSignificantDigits?: number` / `maximumSignificantDigits?: number` (matching kebab-case
  attributes)

**Slots:** default — fallback content, rendered when the value cannot be formatted: invalid `minorUnits` or a fractional value with positive `minorUnits`, a missing SI `unit` or invalid prefix interval, or a `value` that is not finite (`NaN`/`Infinity`,
e.g. a malformed attribute) or the formatted string is empty.

All digit properties are finite-integer guarded before `Intl` construction: integer/significant
digits clamp to `[1, 21]`, fractions to `[0, 100]`, and crossed minimum/maximum pairs are ordered.
Leaving a digit property `undefined` preserves `Intl`'s defaults. Removing its attribute restores
that `undefined` value. Closed-set values assigned through untyped JavaScript fall back to their
documented defaults.
