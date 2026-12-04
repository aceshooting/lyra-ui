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
