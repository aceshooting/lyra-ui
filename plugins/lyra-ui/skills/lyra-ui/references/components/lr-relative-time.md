<!-- GENERATED from llms/utility/lr-relative-time.md -->

# `lr-relative-time`

- **Import** `import '@aceshooting/lyra-ui/components/lr-relative-time.js';` (stable alias, registers tag)
- **Class** `LyraRelativeTime`, unregistered from `@aceshooting/lyra-ui/components/utility/format/relative-time.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** shared surface only
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-relative-time`

`Intl.RelativeTimeFormat` output ("3 hours ago", "in 2 days"), relative to `Date.now()` at render.
Text-only host — no CSS parts, events, or own tokens; locale resolution and `Intl`-instance caching
are as described under `lr-format-number` above.

**Properties:**

- `date: string | number | Date = new Date()` — removing the attribute restores the construction-time
  instant. Numeric HTML attributes are epoch milliseconds, matching numeric property assignment.
  Nonnumeric strings retain ordinary date parsing. An explicitly empty attribute renders no text.
- `unit: 'second'|'minute'|'hour'|'day'|'week'|'month'|'quarter'|'year'|'auto' = 'auto'` — `'auto'`
  picks the largest unit whose own length fits inside the elapsed time, then rounds; naming a unit
  forces it (so a 90-minute delta with `unit="day"` rounds to "today"/0 days)
- `numeric: 'always' | 'auto' = 'auto'` — `Intl`'s own option: `'auto'` allows "yesterday"/"tomorrow"
  in place of "1 day ago"/"in 1 day"; `'always'` keeps the numeric phrasing
- `format: 'long' | 'short' | 'narrow' = 'long'` — forwarded as relative-time `style`
- `sync: boolean = false` — schedules one timeout at the next rounded-value or auto-unit boundary,
  rather than fixed polling; it is cleared on disconnect and recalculated when inputs change

Valid output is semantic `<time datetime="…">`. **Slots:** none — an unparseable `date` renders the
empty string, with no fallback-content hook (unlike the four `lr-format-*` components above).
Date input accepts primitive strings/numbers or a genuine `Date`; arbitrary objects are rejected
without calling their conversion hooks. Server-rendered text switches to the browser's clock right
after hydration.
