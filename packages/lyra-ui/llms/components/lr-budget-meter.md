<!-- GENERATED from llms/agent-tools/lr-budget-meter.md -->

# `lr-budget-meter`

- **Import** `import '@aceshooting/lyra-ui/components/lr-budget-meter.js';` (stable alias, registers tag)
- **Class** `LyraBudgetMeter`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/budget-meter/budget-meter.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `22.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 11 parts, 8 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-budget-meter`

`lr-budget-meter` presents host-supplied `used`, `limit`, and optional `unit` values. The visible
value and percentage text preserve the actual quantities (`125% used` over budget; an overflowing
ratio reads as an infinite percentage) while the fill clamps at the limit. `limit="0"` is a valid
zero-budget limit (`0` of `0` renders 100% full; `used > 0` renders exceeded); only negative,
missing, or nonfinite limits show the unavailable state. Set optional `warning-at` (`warningAt`,
ratio strictly between `0` and `1`, e.g. `0.8`) to surface a warning state (`[part="warning"]`,
`data-warning` on the host/fill, and polite status announcements on transition) when usage reaches
the threshold without exceeding the limit. `--lr-budget-meter-value-color` (default `var(--lr-color-text-quiet)`) colours the used-of-limit readout. The component does not
price usage or enforce a budget. Assign `used`, `limit`, `warningAt`, `unit`, and `label` as properties when
values are not plain attribute strings. A host `aria-label` names the group and its meter. Hiding the heading with `label=""` preserves
the localized meter name. Percentages near zero or full capacity retain fractional precision.

**At the limit:** by default usage at exactly the limit is not a state of its own (only the warning
state can apply). Set `reached-at-limit` (`reachedAtLimit: boolean = false`) to show a reached state
there instead: `[part="reached"]` with the localized `budgetMeterReached` text, `data-reached` on the
host and fill, and a polite announcement when usage arrives at it from any other state. It replaces
the warning state, and `exceeded` starts above the limit as before. While it is set, a difference
that is only decimal rounding (`0.1 + 0.2` against `0.3`) counts as being at the limit; whole numbers
are always compared exactly. `0` of a zero limit is reached. `--lr-budget-meter-reached-color`
(default `var(--lr-color-warning)`) colors the reached fill and status label.

**Bar only:** `without-percent` (`withoutPercent: boolean = false`) leaves out the visible percentage
`without-value` (`withoutValue: boolean = false`) the used-of-limit line, and `without-status`
(`withoutStatus: boolean = false`) the warning, reached and over-budget texts. The `role="meter"`
element keeps all three: the used-of-limit text as `aria-valuetext`, and the hidden percentage and
state text as its accessible description. The fill keeps its state color, state changes are still
announced, and an unusable limit still shows its text. For a table cell, combine all three with
`label=""` and `frame="plain"`.

The default `frame="card"` draws an outer border. Use `frame="plain"` inside an existing
card: it has no border and no padding, so it lines up with the content around it. Small sizes reduce padding from the default `size="m"`. The custom properties
`--lr-budget-meter-border-color`, `--lr-budget-meter-radius` and `--lr-budget-meter-track-bg`
style the card and track. `--lr-budget-meter-fill` colors usage up to the limit,
`--lr-budget-meter-warning-color` (default `var(--lr-color-warning)`) colors the warning fill and
status label, and `--lr-budget-meter-exceeded-fill` colors usage above the limit.

**Heading and unit:** `headingLevel: LyraHeadingLevel = '2'` (attribute `heading-level`); an empty `label` renders no heading. The unit is passed bare to `budgetMeterValue`, so a translated message owns the spacing around `{unit}`.

**Quantity formatting:** property-only `valueFormatter?: BudgetMeterValueFormatter` uses
`BudgetMeterValueFormatter = (value: number, context: BudgetMeterFormatContext) => string`.
`BudgetMeterFormatContext { readonly locale: string; }` contains only the effective locale and is
frozen when passed to the callback. Both types are exported from
`@aceshooting/lyra-ui/components/agent-tools/budget-meter/budget-meter.class.js`.
The callback receives `used` and `limit`
independently, each normalized to a finite nonnegative number; usage is not clamped to the limit
before formatting. It must be synchronous and side-effect-free. Return nonblank plain text of at
most 65,536 UTF-16 code units per quantity. Text is escaped normally, never interpreted as markup.

The same accepted pair feeds visible value text and `aria-valuetext`. The localized
`budgetMeterValue` sentence and optional `unit` still wrap those strings; omit `unit` when each
formatted quantity already includes one. Numeric ARIA values, percentage, fill clamping and
exceeded/unavailable state retain their numeric semantics. An unset formatter, throw, nonstring,
blank or oversized result restores numeric formatting for **both** quantities. A callback that
changes the meter or requests an update invalidates its pair and is not automatically retried in
that render chain; a later external update can retry the same callback. Formatting adds no event
or slot.

```ts
import '@aceshooting/lyra-ui/components/lr-budget-meter.js';
import { formatBytes } from '@aceshooting/lyra-ui/utilities/format.js';

const meter = document.querySelector('lr-budget-meter')!;
meter.used = 10 * 1024 ** 3;
meter.limit = 50 * 1024 ** 3;
// formatBytes supplies the unit for each quantity.
meter.unit = undefined;
meter.valueFormatter = (value, { locale }) => formatBytes(value, locale) ?? '';
```

**CSS parts:**

| Part | Purpose |
| --- | --- |
| `base` | Component wrapper and semantic group. |
| `label` | Visible meter label. |
| `meter` | Budget meter (`role="meter"`), present for any finite nonnegative limit (including `0`). |
| `track` | Meter track. |
| `fill` | Fill clamped at the limit. |
| `percent` | Localized percentage of the limit used, unclamped above 100%. Absent with `without-percent`. |
| `value` | Actual localized used and limit quantities. Absent with `without-value`. |
| `unavailable` | State for a missing, negative, or nonfinite limit. |
| `warning` | Localized warning state when usage reaches `warning-at` without exceeding `limit`. Absent with `without-status`. |
| `reached` | Localized state at the limit, with `reached-at-limit`. Absent with `without-status`. |
| `exceeded` | Localized over-budget state. Absent with `without-status`. |

```html
<lr-budget-meter used="72000" limit="100000" unit="tokens"></lr-budget-meter>
```
