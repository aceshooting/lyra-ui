---
"@aceshooting/lyra-ui": patch
---

In `lr-search-query-input`, moving focus from the field to a control in the `start` or `end` slot keeps the suggestions open without committing the edit or sending `blur`. Moving to a label or hint link leaves the field.
