---
'@aceshooting/lyra-ui': minor
---

Viewers open more formats, also through `lr-document-viewer`:

- `lr-dataset-viewer`: Apache Parquet (uncompressed, Snappy and gzip pages), without a peer dependency.
- `lr-email-viewer`: Outlook `.msg`, without a peer dependency.
- `lr-image-viewer`: `.tiff` and `.tif`, with buttons to change page.
- `lr-spreadsheet-viewer`: `.xlsm`, `.xlsb` and `.ods`.

`lr-archive-viewer` and `lr-pptx-viewer` accept `max-bytes`, from 1 to 250 MiB (default 25 MiB), and `lr-pptx-viewer` decodes embedded media as slides are shown.
