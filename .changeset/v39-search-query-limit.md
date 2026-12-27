---
"@aceshooting/lyra-ui": patch
---

- `lr-search-query-input`: text past `max-tokens` leaves the field on Enter, on search and when the field is left, so it shows what the form submits. A filter past the limit no longer takes the place of an earlier term.
- `lr-search-query-input`: `tokens` and the form entry follow new `max-tokens` or `facets` at once. Enter in the same task no longer drops terms.
