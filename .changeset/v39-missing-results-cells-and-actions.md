---
"@aceshooting/lyra-ui": patch
---

`lr-retrieval-results`, `lr-dashboard-grid` and `lr-message-actions` show and announce a message in the new part `load-error` when the code of an inner element cannot be loaded. Before, results, selection checkboxes, cells or actions were missing without a word. The message goes once the code has loaded.
