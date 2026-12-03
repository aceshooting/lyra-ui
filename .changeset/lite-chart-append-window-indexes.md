---
"@aceshooting/lyra-ui": patch
---

`lr-lite-chart` `appendData()` keeps index-based properties on their categories when the rolling
window drops old ones: numeric `selectedIndices`, `missingCategories` and `categoryBands`
endpoints and category annotations shift with the data, and entries left outside the window are
removed.
