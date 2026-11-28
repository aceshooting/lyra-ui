---
"@aceshooting/lyra-ui": minor
---
`lr-csv-viewer`, `lr-spreadsheet-viewer` and `lr-dataset-viewer` add `--lr-csv-viewer-sticky-header-offset`, `--lr-spreadsheet-viewer-sticky-header-offset` and `--lr-dataset-viewer-sticky-header-offset` (default `0`): under `scroll-mode="page"` the sticky header row pins that far below the top of the page, so an app shell's own sticky top bar no longer covers it. The default `self` mode ignores the token.
