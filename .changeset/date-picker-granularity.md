---
'@aceshooting/lyra-ui': minor
---

Add `granularity` to `lr-date-picker` for period filters. `week` selects the whole week of the effective first day of the week, previews the hovered row, and lets a week number pick its row; the value is the week's first and last day (`YYYY-MM-DD/YYYY-MM-DD`). `month` opens on the months view and commits `YYYY-MM`; `year` opens on the years view and commits `YYYY`, both without drilling down to days. Every pick goes through the cancelable `lr-change-request`. The default `day` granularity is unchanged.

Add `caption-layout` to `lr-date-picker`: `dropdown` replaces the days-view title with month and year selects, and `dropdown-months` or `dropdown-years` shows just one of them. The selects move the visible month without changing the value, list years from `min` to `max` (up to 100 years either side when unbounded), disable months and years with no selectable day, and use the locale's month names and numerals. The default `label` title now shows a caret and is described to assistive technology as choosing the month and year (new `datePickerTitleDescription` string, translated in every bundled locale).

The date-input field also accepts week, month and year granularity. Typed values and calendar picks use the same period representation. Choosing a calendar caption now emits `lr-view-change` with the displayed date, and an explicitly bounded year dropdown covers the entire requested range.
