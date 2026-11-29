---
"@aceshooting/lyra-ui": patch
---
`lr-navigation-menu` with `mobile-breakpoint="auto"` no longer collapses while its items still fit on one row. The natural row size is now measured in the same layout pixels as the menu's content box, so an ancestor CSS `zoom` (common in desktop app shells) no longer collapses the menu early, or late below 1, nor makes it flap at the threshold. A collapsed menu also re-measures when its items' natural size shrinks without a resize (a stylesheet, token or icon settling after the first measurement) instead of staying collapsed until the next resize.
