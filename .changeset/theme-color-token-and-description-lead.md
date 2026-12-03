---
"@aceshooting/lyra-ui": minor
---

`themeColorMeta` accepts `{ token: '--my-page-bg' }` in `startLyraStyle()`, `setLyraStyle()`, `createLyraThemeBootstrap()` and `lyraThemeBootstrapPlugin()` to colour the browser chrome from a custom property other than `--lr-color-surface`, in light and dark, falling back to the surface while it is unset. `lr-description-list` items accept a decorative `icon` or `swatch` lead, with `icon-library`, `lead` and `swatch` parts and `--lr-description-list-lead-gap` / `--lr-description-list-swatch-size` tokens.
