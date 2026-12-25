---
"@aceshooting/lyra-ui": patch
---

Fixed: disabling an `lr-menubar-item` while its menu is open now also resets `aria-expanded` to `false`. The menu closed, but the title kept telling assistive technology that it was open.
