---
"@aceshooting/lyra-ui": minor
---

`lr-table` gains `pageSizeOptions`, which opts its built-in pager into a page-size selector (re-exported as the `pagination-page-size` part). A choice is proposed through the existing cancelable `lr-before-page-change` and committed through `lr-page-change`, carrying the new `pageSize` and the page that keeps the current first row in view; client mode applies both, server mode leaves them controlled. While options are set, the pager stays visible whenever a smaller listed size would page the rows, so choosing a size that fits everything on one page can be undone. Unset (the default), nothing changes.
