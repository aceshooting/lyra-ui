<!-- GENERATED from llms/utility/lr-format-date.md -->

# `lr-format-date`

- **Import** `import '@aceshooting/lyra-ui/components/lr-format-date.js';` (stable alias, registers tag)
- **Class** `LyraFormatDate`, unregistered from `@aceshooting/lyra-ui/components/utility/format/format-date.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** shared surface only
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-format-date`

`Intl.DateTimeFormat` output. Text-only host — no CSS parts, events, or own tokens; locale
resolution and `Intl`-instance caching are as described in
`llms/components/lr-format-number.md`.

**Properties:**

- `date: string | number | Date = new Date()` — removing the attribute restores the construction-time
  instant. Numeric HTML attributes are epoch milliseconds, matching numeric property assignment.
  Nonnumeric strings retain ordinary date parsing. An explicitly empty attribute renders the fallback.
- optional granular fields: `weekday`, `era`, `year`, `month`, `day`, `hour`, `minute`, `second`,
  and `timeZoneName` (attribute `time-zone-name`), each restricted to its corresponding published
  `Intl.DateTimeFormat` literal set
- `dateStyle?: 'full'|'long'|'medium'|'short'` (attribute `date-style`), `timeStyle?: …`
  (attribute `time-style`) — the preset-style set
- `timeZone?: string` (attribute `time-zone`) — an IANA zone name, forwarded through **both** option
  sets
- `hourFormat: 'auto' | '12' | '24' = 'auto'` (`hour-format`) — maps to `hour12` when explicit

Setting either `dateStyle` or `timeStyle` switches the component to the preset-style set and the
granular fields are then ignored entirely (`Intl` throws when the two are mixed); leave both unset
to use the granular set. An unparseable `date` renders the default slot. An invalid
`timeZone` throws a `RangeError` inside `Intl`, which is caught and retried once without the zone —
so the output falls back to the browser's local zone instead of failing to render. Valid output is
wrapped in semantic `<time datetime="…">`. Date input accepts primitive strings/numbers or a
genuine `Date`; arbitrary objects are rejected without calling their `valueOf()`, `toString()`, or
other conversion hooks.

Server-rendered text switches to the browser's clock and time zone right after hydration.

**Slots:** default — fallback content for an invalid/unparseable `date`.
