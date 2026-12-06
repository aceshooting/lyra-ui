---
'@aceshooting/lyra-ui': patch
---

Closed tooltips, popovers and dropdowns now defer reading their computed text direction until they open. This avoids forcing layout during their first render while preserving logical placement when the page direction changes.

The direction check adds up to six gzip bytes beyond the previous limits for the CDN autoloader and the conversation and layout bundles. Their size limits advance by 64 bytes each.
