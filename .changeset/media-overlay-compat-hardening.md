---
"@aceshooting/lyra-ui": patch
---

Harden the remaining media and layout components and keep the published API compatible:

- `lr-tab`, `lr-virtual-list`, `lr-widget`, `lr-animated-image` and `lr-animation` fix focus return and restoration (virtual lists keep focus across long jumps without a re-entrant update), accessible names, forced-colors states, scroll restoration and reduced-motion playback.
- `lr-image-editor`, `lr-image-viewer`, `lr-lightbox`, `lr-lightbox-item` and `lr-map-anchor` handle malformed input, unusual source states, pointer capture, focus repair, forced colors and right-to-left slide motion.
- `lr-map`, `lr-media-card`, `lr-pan-zoom`, `lr-qr-code` and `lr-sequence-playback` fix focus-ring, forced-colors, keyboard and overflow issues, spurious zoom events and stale loading announcements.
- `lr-video`, `lr-video-playlist`, `lr-zoomable-frame`, `lr-alert` and `lr-badge` keep their state, focus and semantics correct after load failures, user choices and vetoed transitions.
- The published TypeScript surface of button, code editor, duration input, signature pad, word cloud, code block, accordion item, image comparer and gauge stays compatible; checkbox groups name options from an external label again and radios keep their reflected default value.
