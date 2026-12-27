<!-- GENERATED from llms/utility/lr-counter.md -->

# `lr-counter`

- **Import** `import '@aceshooting/lyra-ui/components/lr-counter.js';` (stable alias, registers tag)
- **Class** `LyraCounter`, unregistered from `@aceshooting/lyra-ui/components/utility/counter/counter.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `experimental` since `32.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 6 parts, 1 custom property — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-counter`

Countdown or count-up clock. Counts down to `date` (or for `duration` ms from connect) and up from
`date` with `direction="up"`, ticking through years, months, days, hours, minutes and seconds. Years
and months follow the local calendar; days and smaller are exact elapsed time. Unit labels and the
spoken phrase come from `Intl.NumberFormat` units in the effective locale, so the element has no
library strings to translate. While running, the counter updates at the next displayed-unit boundary.

**Properties:**

- `date?: Date | string | number` — use ISO 8601 strings; a number is epoch ms. Invalid (including any other type, or a date or `duration` beyond the `Date` range) shows zeros
- `duration?: number` — ms to count down from once connected; changing it restarts. Ignored when `date` is set or `direction="up"`
- `direction: 'down' | 'up' = 'down'` (reflected)
- `label: string = ''` — accessible name of the timer
- `largestUnit` / `smallestUnit: 'years' | 'months' | 'days' | 'hours' | 'minutes' | 'seconds' = 'days' | 'seconds'` (`largest-unit`, `smallest-unit`); larger time rolls into the largest unit, smaller is dropped; an invalid or inverted pair falls back to days through seconds
- `format: 'long' | 'short' | 'narrow' = 'long'` — label style
- `withoutLabels: boolean = false` (`without-labels`, reflected) — clock style: hides labels, keeps every unit and stays left to right under `dir="rtl"`
- `delimiter: string = ''` — text between units, e.g. `:`
- `paused: boolean = false` (reflected) — clearing it continues from the time shown
- `valueFormatter?: (value: number, unit) => string` — property only; the spoken phrase keeps the raw value

**Slots:** `years`, `months`, `days`, `hours`, `minutes`, `seconds` — replace one unit's label;
`finished` — shown instead of the units when a countdown is at zero (including a date already past);
a forwarded `<slot slot="finished">` counts only for the content assigned to it, never its fallback.

**CSS parts:** `base`, `unit`, `value`, `label`, `delimiter`, `finished`.
**CSS custom property:** `--lr-counter-gap` (default `0.5em`). **CSS state:** `:state(finished)`.

**Events:** `lr-finish` (`null` detail) — a running countdown reached zero; fires once and not for a
date that was already past when the counter started.

**Accessibility:** the base part is a `role="timer"` named by a host `aria-label`, else by a
non-blank `label`, with the current time as
visually hidden text and the visual units `aria-hidden`. `role="timer"` is not live, so nothing is
announced each second. The timer stops on disconnect and resumes on reconnect; it renders zeros during
SSR and on the hydrating first render, and starts on the client. Units wrap onto further lines when
the counter's allocation is too narrow for them.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-counter.js';
</script>

<lr-counter label="Sale ends" date="2031-01-01T00:00:00Z"></lr-counter>
<lr-counter label="Doors open" date="2031-01-01T00:00:00Z" without-labels delimiter=":"></lr-counter>
<lr-counter label="Launch" duration="60000"><strong slot="finished">We are live</strong></lr-counter>
```
