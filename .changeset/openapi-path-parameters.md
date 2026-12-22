---
'@aceshooting/lyra-ui': patch
---

`lr-openapi-viewer`: generated request samples keep path parameters as `{id}` instead of `%7Bid%7D`. The curl sample then carries `--globoff`, so curl does not expand the braces.
