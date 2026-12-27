<!-- GENERATED from llms/utility/lr-format-duration.md -->

# `lr-format-duration`

- **Import** `import '@aceshooting/lyra-ui/components/lr-format-duration.js';` (stable alias, registers tag)
- **Class** `LyraFormatDuration`, unregistered from `@aceshooting/lyra-ui/components/utility/format/format-duration.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `experimental` since `35.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** shared surface only
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-format-duration`

Displays elapsed seconds as localized days, hours, minutes and seconds. Use `value` for the
duration in seconds (default `0`) and `display` for the width of unit names (`short` by default,
also `long` or `narrow`). Fractional seconds truncate toward zero. Zero renders explicitly.
Non-finite values render the default slot. The element follows the effective locale and renders
bidirectionally isolated text.

- `largestUnit: LyraDurationUnit = 'day'` (attribute `largest-unit`) rolls larger units into the
  selected unit. For instance, 25 elapsed hours can display as 25 hours.
- `smallestUnit: LyraDurationUnit = 'second'` (attribute `smallest-unit`) truncates smaller units
  toward zero. If all elapsed time is below that precision, it displays zero of that unit.
- `maxUnits: number = 4` (attribute `max-units`) limits the count of displayed nonzero units,
  from largest to smallest. Finite limits truncate and clamp to 1–4. A blank attribute restores the
  default.

`LyraDurationUnit` is `'day' | 'hour' | 'minute' | 'second'`. Invalid units use their defaults.
If the smallest unit is larger than the largest unit, the largest unit governs both ends.

```html
<lr-format-duration value="1047600" display="long" lang="fr"></lr-format-duration>
<lr-format-duration value="1098120" display="narrow" smallest-unit="minute" max-units="2">
</lr-format-duration>
```
