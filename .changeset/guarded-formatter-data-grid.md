---
"@aceshooting/lyra-ui": patch
---
`lr-data-grid` renders the raw value as text when a column `formatter` or `aggregatedFormatter` throws, and CSV/copy uses the raw value, instead of failing the grid render.
