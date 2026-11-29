---
"@aceshooting/lyra-ui": minor
---

`lr-table` gains `groupHeaders` (attribute `group-headers`, default `true`). Set it to `false` to render `groupBy` groups with no header row before each group: rows keep their group order, client sorting still applies within each group, each `groupFooter` subtotal row still renders after its group's last row, and the column footers still render after the last group. This covers ledgers that need a subtotal after each group, such as weekly subtotals in a day-by-day payroll ledger followed by a monthly total.
