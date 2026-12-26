---
"@aceshooting/lyra-ui": minor
---

Added two experimental peer-free components and fixes across navigation contrast and CLI checks.

Added:

- `<lr-barcode-scanner>` (`@status experimental`): peer-free live camera and image-file barcode scanner with native `BarcodeDetector` support, a pluggable async `decoder` callback, built-in image upload and drag-and-drop fallback, and torch and camera-switch controls.
- `<lr-org-chart>` (`@status experimental`): peer-free organization and reporting chart supporting hierarchical, flat `parentId`, and multi-root forest data, vertical and RTL-mirrored horizontal layouts, branch-shoulder assistant nodes, dotted-line reporting links, search filtering, bounded zoom/pan/fit controls, and an optional click-to-pan minimap.

Fixed:

- `lr-app-rail-item`: light and dark hover and active states now use `--lr-color-brand-on-quiet` for current items so foreground contrast meets WCAG AA in both color schemes.
- `lyra-ui-migrate`: accurately parses nested Lit template string interpolations when rewriting or reporting migrated markup.
- `lyra-ui check-usage --check-peers`: classifies extra-feature optional peers (such as `dompurify` on plain `lr-combobox` or `maplibre-gl` on `lr-map`) as non-failing advisories instead of missing required peers.
- `lyra-ui check-tokens`: accepts documented runtime-published custom properties (`--lr-app-rail-inline-footprint` and `--lr-overlay-stack-index`) while continuing to report unknown token names.
