---
"@aceshooting/lyra-ui": patch
---

Data grid range copy uses ASCII digits and signs with the locale’s decimal mark for numeric cells. Pasting a copied range back preserves the numeric values. Moving the selection during a cut still clears the original cells. Refreshing or replacing the grid’s data, changing its column model or reconnecting the grid while a cut is pending preserves the current cells.
