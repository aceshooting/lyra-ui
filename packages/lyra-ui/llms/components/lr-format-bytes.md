<!-- GENERATED from llms/utility/lr-format-bytes.md -->

# `lr-format-bytes`

- **Import** `import '@aceshooting/lyra-ui/components/lr-format-bytes.js';` (stable alias, registers tag)
- **Class** `LyraFormatBytes`, unregistered from `@aceshooting/lyra-ui/components/utility/format/format-bytes.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** shared surface only
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-format-bytes`

Byte/bit output via `Intl.NumberFormat`'s `style: 'unit'`, so the unit name is localized too.
Text-only host — no CSS parts, events, or own tokens; locale resolution and
`Intl`-instance caching are as described under `lr-format-number` above.

**Properties:**

- `value: number = 0`
- `unit: 'byte' | 'bit' = 'byte'`
- `per?: 'second' | 'minute' | 'hour'` — displays a localized rate. Supply a value already measured per the selected interval.
- `display: 'long' | 'short' | 'narrow' = 'short'` — forwarded as `unitDisplay`
- `unitStep: number = 1000` (attribute `unit-step`) — mapped decimal scaling. `1024` is the opt-in binary extension
- `unitNames: 'si' | 'iec' = 'si'` (attribute `unit-names`) — `iec` switches to binary IEC symbols with a fixed step of 1024
- `decimals: number = 1` — maximum fraction digits on the scaled amount

**Slots:** default — fallback content, rendered only when `value` is not finite.

The selected ladder is `byte`/`kilobyte`… or `bit`/`kilobit`… through peta. Each unit starts at its
corresponding power of `unitStep` in absolute magnitude. The base unit includes zero, and the peta
unit covers all larger values. A non-finite `unitStep` or a step of `1` or less falls back to `1000`.
`decimals` clamps to `[0, 10]`. Setting `unit-step="1024"` prints SI-named units such as `kB` and
`MB` through `Intl`.

Set `unit-names="iec"` or pass `{ unitNames: 'iec' }` as the third argument to `formatBytes` or `formatFileSize` for binary
prefixes and a fixed step of 1024. For example, 1,572,864 bytes reads `1.5 MiB` in English
and `1,5 Mio` in French. IEC symbols compose with `per` for rates. The `formatIecUnit` message
accepts `{prefix}` and `{symbol}` for custom labels. The default `si` keeps existing unit names.

With `display="short"` the base rung uses the locale's narrow unit symbol whenever that symbol is
how the short kilo rung ends, so sizes read `20 B`, `1.5 kB` (French `20 o`, `1,5 ko`) instead of
Intl's short `20 byte`, and rates read `20 B/s` beside `1.5 kB/s`. A locale whose kilo rung is itself a word keeps Intl's short base wording;
`long` and `narrow` displays are Intl's own. `formatBytes()` and `formatFileSize()` share this.
