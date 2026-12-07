---
'@aceshooting/lyra-ui': minor
---

Document viewers accept local file bytes. `lr-document-viewer` can display its MIME renderer inline and forward a PDF.js worker URL. PDF viewers emit a diagnostic when PDF.js reports a missing worker source.

The reviewed gzip limits account for local byte validation and delivery, inline document rendering, and PDF worker configuration and diagnostics. The layout bundle includes the preview through the drilldown panel’s existing lazy import. The media bundle and package root already use the document renderer registry. Each exceeded JavaScript limit uses its measured size rounded up to a 64-byte boundary. The UI archive measures 7,153,584 compressed bytes and 28,008,852 unpacked bytes across 3,431 files, including the local byte transport and its API references.
