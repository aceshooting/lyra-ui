---
'@aceshooting/lyra-ui': patch
---

- `lr-svg-viewer`: text that is turned inside its Visio shape is drawn turned and in its place.
- Text files saved as UTF-16 with a byte order mark load in `lr-svg-viewer`, `lr-csv-viewer`, `lr-dataset-viewer`, `lr-xml-viewer`, `lr-html-viewer` and the other viewers that fetch text, and as an `lr-icon`, `lr-include` or map image source.
- `lr-graph` and `lr-flow-canvas`: a `graphSource` whose `scene()` rejects without a reason shows the error and Retry.
- Typing a letter or digit outside the basic Unicode plane, such as Adlam, moves to the matching option in `lr-select`, menus and pickers, starts editing a cell of `lr-data-grid`, and fills a cell of `lr-otp-input`.
