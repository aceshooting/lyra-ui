---
"@aceshooting/lyra-ui": patch
"@aceshooting/lyra-gen": patch
---

- Toolbars keep keyboard navigation working when a slotted form contains fields named `getAttribute` or `hasAttribute`.
- The attachment trigger keeps keyboard focus when switching between one action and a menu.
- A linked card inside another card handles its own clicks. Disabling the inner card also keeps those clicks off the outer card.
- Looping carousels stop copying at a slide that cannot be copied, so the next slide never appears out of order.
- An accordion stops closing other items when a collapse listener switches it to multiple mode.
- Arrow keys, resizing and positioning follow the rendered text direction in app rails, split panes, carousels, navigation menus and dashboard grids.
- A copy button renders even when its initial value is undefined. It can still copy text from a supplied provider.
- PDF search waits for the matching text to render on a distant page and respects newer navigation.
- Table viewers recalculate the visible columns after a reconnect or source error. Spreadsheet sheets starting beyond the read window report the existing size limits.
- Migration review now catches popover anchor assignments in inline handlers and shorthand bindings.
- Generated forms keep working when fields share names with browser methods. Changing a generated table's sort column restores the default direction when no direction was specified.
