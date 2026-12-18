---
"@aceshooting/lyra-ui": minor
---

`lr-openapi-viewer` accepts larger generated references from both `spec` and `src`. The new `max-bytes` attribute controls the URL download limit, which defaults to 25 MiB. A localized message and `lr-error` event distinguish size limits from other load failures.
