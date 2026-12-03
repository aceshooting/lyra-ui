---
"@aceshooting/lyra-ui": patch
---

`lr-lite-chart` no longer thins its generated data table and data list to the plot's pixel width:
they are bounded by `maxRecords` alone, so narrow screens keep every row and a resize no longer
changes the accessible row set. Legend `formatter` totals sum the whole series instead of the
plotted sample.
