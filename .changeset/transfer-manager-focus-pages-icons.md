---
'@aceshooting/lyra-ui': minor
---

- `lr-transfer-manager` never moves keyboard focus onto cancel, remove or a custom action when the focused action or its row disappears. It goes to pause, resume or retry, or else to the row itself.
- `lr-transfer-manager` keeps byte amounts, rates and remaining times readable in a page of the other direction.
- `lr-transfer-manager` has the slot `icon-<id>` for a decorative icon before a transfer's name.
- `lr-transfer-manager`: `with-pagination` shows one page of rows at a time, with `page`, `page-size` and `lr-page-change`. `page-size` also sets how many rows "Show more" adds.
- `lr-transfer-manager`: `announce: true` on a transfer announces its other status changes too, and `announce: false` silences it.
- `lr-transfer-manager`: `actions-icon-only` shows the built-in actions of the rows as icons.
