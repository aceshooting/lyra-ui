---
"@aceshooting/lyra-ui": patch
---

`lr-select`: when an existing option's `value` changes to or from an empty string that is selected, the submitted form data and the `required` check follow at once. They kept the old state.

`lr-select`: closing a list with `virtualize`, or opening it without a selection, no longer checks every option, so large lists open and close with less work.
