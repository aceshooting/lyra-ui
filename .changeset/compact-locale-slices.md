---
'@aceshooting/lyra-translations': patch
'@aceshooting/lyra-cdn': patch
---

Locale slices take less space by grouping message keys with common prefixes. Each npm slice still loads independently. The CDN shares identical key lists across locales and inlines small helpers to reduce requests.
