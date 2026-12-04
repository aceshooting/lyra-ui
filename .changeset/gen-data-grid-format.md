---
'@aceshooting/lyra-gen': minor
---

The `data-grid` dashboard role's columns accept the same bounded `format` object as the `table`
role (`kind` `number` with `style` `decimal`, `currency`, `percent` or `unit`, `currency`,
`currencyKey`, `currencyDisplay`, `unit`, `unitDisplay`, `notation` and fraction digits, or a UTC
`date`/`datetime`), and optional integer `width` and `minWidth` in CSS pixels (48 to 960). A formatted column
becomes a host-owned `lr-data-grid` `formatter` in the view's locale, sharing the table's formatter;
the grid still sorts, searches and exports the raw value (numbers numerically, dates
chronologically), and a styled number column aligns at the end unless the column sets `align`.
Static Lit export keeps unformatted grids and rejects formatted ones, as it does for tables.

Prompt changes for catalogs with the dashboard roles (they invalidate cached prompts): the
`data-grid` role's column schema gains `format`, `width` and `minWidth`, its `useWhen` adds "Keep
numbers raw and give a column a format (as in table) to display currency, percent or unit values in
the reader's locale; such columns sort by the number. width and minWidth are column widths in CSS
pixels (48 to 960).", and it gains a second example (`orders`, a currency and a percent column).
