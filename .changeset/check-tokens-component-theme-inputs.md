---
'@aceshooting/lyra-ui': patch
---

`lyra-ui check-tokens` accepts every `--lr-theme-*` hook a shipped component reads, including `--lr-theme-icon-stroke-width`, `--lr-theme-progress-ring-track-width` and `--lr-theme-swatch-picker-fill-size`. The design-token public property list now derives these hooks from the source, and `llms/tokens.md` lists them under *Component theme inputs*.
