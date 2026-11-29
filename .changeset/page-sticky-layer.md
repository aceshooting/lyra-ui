---
"@aceshooting/lyra-ui": patch
---

`lr-page`'s stuck banner, header and subheader now stack on a new `--lr-layer-sticky` layer (theme input `--lr-theme-z-index-sticky`, default `100`), between `--lr-layer-content` and `--lr-layer-dropdown`. Positioned page content at the content layer, such as a linked `lr-stat`, no longer paints over the bars or takes their clicks when it scrolls under them. `lr-table`'s pinned header and footer rows now stack above sticky columns and positioned cell content scrolling underneath, and `lr-chat-viewport`'s jump pill stacks above positioned message content; both stay in the content tier, below the page's sticky bars.
