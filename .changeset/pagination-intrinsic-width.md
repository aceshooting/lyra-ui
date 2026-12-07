---
'@aceshooting/lyra-ui': patch
---

Pagination now sizes to its summary and controls in shrink-to-fit layouts. Controls wrap when the available width runs out.

In the Chromium quick benchmark, median time to filter 10,000 rows rose from 30.9 ms on 35.3.1 to 47.1 ms. A comparison that alternated only the pagination styles measured medians of 47.3 ms with the old styles and 48.1 ms with the new styles across 60 samples each. Both versions performed one layout and one style recalculation per instrumented sample. Table sorting and the 1,000-option select also had slower individual updates in the quick benchmark, while their median update times remained stable.

On the refreshed candidate, median total time to filter 10,000 rows was 46.8 ms versus 46.9 ms on 35.3.1. The slowest of seven table-filter updates took 26.4 ms versus 21.3 ms, and the slowest document-library no-op settle took 2.7 ms versus 0.7 ms. The median for each phase changed by less than 0.5 ms.
