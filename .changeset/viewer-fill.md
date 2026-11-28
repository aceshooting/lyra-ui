---
"@aceshooting/lyra-ui": minor
---
`lr-docx-viewer`, `lr-pptx-viewer`, `lr-svg-viewer`, `lr-html-viewer`, `lr-csv-viewer`, `lr-spreadsheet-viewer` and `lr-model-viewer` gain `fill`, the same contract as `lr-pdf-viewer`'s: the viewer takes a definite parent's block size and its own scroll container takes the rest, replacing the `max-height` cap (the camera height for `lr-model-viewer`). Unset, each viewer keeps its content height.
