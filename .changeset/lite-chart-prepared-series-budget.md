---
"@aceshooting/lyra-ui": patch
---

`lr-lite-chart` accepts prepared data whose series fit `maxRecords` even when their uneven sample
counts would exceed 1,000 rows-by-series table cells, instead of rejecting the whole chart. Its
accessible list already names each admitted observation. `lr-chart` keeps the table-cell ceiling.
