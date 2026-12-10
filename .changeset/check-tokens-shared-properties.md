---
'@aceshooting/lyra-ui': patch
---

`lyra-ui check-tokens` no longer reports documented custom properties that no single token or element owns as unknown, such as the gemstone selection halo `--lr-gemstone-selected-color`, `--lr-gemstone-selected-blur` and `--lr-gemstone-selected-shine-duration`, and the Glass surface input `--lr-theme-surface-opacity`. `design-tokens.json` now lists these names under the `com.aceshooting.lyra.publicProperties` extension: every custom property Lyra's stylesheets declare and every `@cssprop` a shared module documents.
