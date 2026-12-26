---
"@aceshooting/lyra-ui": patch
---

- Server-rendered fields keep their label, hint, error and required-field references after hydration. `lr-color-picker`, `lr-select`, `lr-time-input`, `lr-phone-input`, `lr-otp-input`, `lr-radio-group`, `lr-checkbox-group`, `lr-token-input`, `lr-emoji-picker`, `lr-transfer-list`, `lr-tree-select`, `lr-search-query-input`, `lr-key-value-input`, `lr-rubric-form`, `lr-known-date`, `lr-graph-query-builder`, `lr-stat` and `lr-message-feedback` could point `aria-labelledby` or `aria-describedby` at an id no element had, when the page and the server had generated a different number of ids. The ids of these fields are now constant within each shadow root.
