---
"@aceshooting/lyra-ui": patch
---

Harden `lr-date-picker` and `lr-date-input`:

- `disabledDaysOfWeek` no longer throws on objects without a usable `toString()`, accepts a single integer `0`–`6` from script (including `0` for Sunday), and reads only a bounded number of tokens. `disabledDates` ignores dates outside years 0000–9999 and caps the string form at 10,000 entries, like the array form.
- A week clamped at 0000-01-01 now ends on its own last day instead of spilling into the next week, and a first-day-of-week change re-anchors such a short boundary week inside itself.
- `valueAsRange` writes drop an endpoint outside years 0000–9999 instead of writing half a range, and a range object whose fields throw clears the value; a week-granularity `valueAsLocalDate` outside that span clears; `goToDate()` reads a `Date` through its native slot.
- Availability scans are bounded: a picker where every weekday is disabled answers instantly, the search for the nearest selectable month, year or decade stops after a century of days, a single-mode pick keeps cached period availability, and the `caption-layout` year select lists at most 100 years on each side of the shown year even between wide `min`/`max` bounds.
- PageUp moves to the nearest enabled day before the same day last month instead of walking forward into the current month. A caption select whose pick leaves the view unchanged (a disabled picker, or a month clamped back onto the shown one) shows the shown month or year again.
- Readonly and disabled pickers no longer preview a pending range or week, and week numbers are pick targets only on rows with an enabled day of an editable picker.
- Under `forced-colors: active`, hover, press, selected, today and range outlines no longer replace the keyboard focus ring.
- `lr-date-input` keeps one interaction flag for `aria-invalid`, `data-invalid` and `:state(user-valid)`/`:state(user-invalid)`, driven by leaving the field, `assumeInteractionOn` events, a clear and a reported failure; `assumeInteractionOn: []` now stops typing from counting anywhere. A disabled or readonly field never reports `aria-invalid="true"`, and hostile `assumeInteractionOn` arrays are read through their own data entries only.
- `lr-date-input` `presets` cross the same frozen collection boundary as the picker's, and the popup reserves a start column only when at least one preset can render.
- Changing `lr-date-input`'s `granularity` keeps the selected period instead of clearing it; `minRange`/`maxRange` no longer invalidate week ranges; unparseable month or year text reads as bad input rather than a blank draft.
- An outside press closes the `lr-date-input` calendar through the overlay stack, so a press inside a higher dialog, popover or another field's popup leaves it open.
- The `lr-date-input` popup's default `--show-duration`/`--hide-duration` are now `var(--lr-duration-fast)`; the previous default was not a valid duration and disabled the motion. A closing popup ignores presses while its exit plays.
- A pasted ISO date equal to the current value is reformatted for display in every format; a readonly field leaves Alt+ArrowDown to the platform and ignores nested calendar commits.
- Documentation: the date input's row heights are 32/36/40/56px for s/m/l/xl, and the date picker has 43 CSS parts.
