---
"@aceshooting/lyra-ui": minor
---

Added three experimental peer-free components, opt-in Media Session API support across media players, and fixes across navigation contrast and CLI checks.

Added:

- `<lr-audio-player>` (`@status experimental`): peer-free accessible audio player with custom controls, configurable skip-backward/skip-forward intervals, playback-rate and volume controls, compact docked-bar mode, safe download and close actions, and built-in playlist support with synchronous track advancement and repeat modes.
- `<lr-barcode-scanner>` (`@status experimental`): peer-free live camera and image-file barcode scanner with native `BarcodeDetector` support, a pluggable async `decoder` callback, built-in image upload and drag-and-drop fallback, and torch and camera-switch controls.
- `<lr-org-chart>` (`@status experimental`): peer-free organization and reporting chart supporting hierarchical, flat `parentId`, and multi-root forest data, vertical and RTL-mirrored horizontal layouts, branch-shoulder assistant nodes, dotted-line reporting links, search filtering, bounded zoom/pan/fit controls, and an optional click-to-pan minimap.
- Opt-in Media Session API integration (`mediaSession`) across `<lr-av-player>`, `<lr-video>`, `<lr-video-playlist>`, and `<lr-audio-player>`: disabled by default (`null`) with zero `navigator.mediaSession` writes until opted in via `true` or a `LyraMediaSessionConfig`, publishing sanitized metadata, finite position state, hardware/lock-screen action handlers, and coordinated ownership handoff.
- `<lr-audio-waveform>`: added external host-owned `media` (`HTMLMediaElement | null`) binding that never pauses or modifies host media on swap or disconnect, controlled/presentational mode via writable `duration` and `currentTime` (`current-time`) with a cancelable `lr-seek-request` event, and `without-controls` to hide built-in playback chrome.

Fixed:

- `lr-app-rail-item`: light and dark hover and active states now use `--lr-color-brand-on-quiet` for current items so foreground contrast meets WCAG AA in both color schemes.
- `lyra-ui-migrate`: accurately parses nested Lit template string interpolations when rewriting or reporting migrated markup.
- `lyra-ui check-usage --check-peers`: classifies extra-feature optional peers (such as `dompurify` on plain `lr-combobox` or `maplibre-gl` on `lr-map`) as non-failing advisories instead of missing required peers.
- `lyra-ui check-tokens`: accepts documented runtime-published custom properties (`--lr-app-rail-inline-footprint` and `--lr-overlay-stack-index`) while continuing to report unknown token names.
