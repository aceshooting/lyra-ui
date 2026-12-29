---
"@aceshooting/lyra-ui": patch
---

When the focused `lr-menu` item is removed, disabled or hidden, focus goes to the next item that can take it, else to the one before. It went back to the first item before; the item a menu starts with is unchanged. Items that arrive late no longer take the focus from a filter field in the menu header.
