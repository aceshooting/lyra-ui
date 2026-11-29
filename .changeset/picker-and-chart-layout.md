---
"@aceshooting/lyra-ui": patch
---

Compact date pickers keep two-digit days on one line. Time pickers size their popup to the columns, and reopening reveals the selected hour, minute, second and day period without moving the surrounding page. Built-in histograms honor `legend-position`, including logical placement in right-to-left layouts.

When a histogram uses `categoryColors`, hiding a category through its legend now follows the category across filtering and reordering. A category that disappears and returns retains the user's choice. Assigning `hiddenDatasets` explicitly still selects series by index.
