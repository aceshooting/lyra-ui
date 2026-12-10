---
"@aceshooting/lyra-ui": patch
---

`lr-app-rail` `force-mode="full"` and `force-mode="icon-only"` now pin only the desktop presentation, as documented: while `mobile-breakpoint` matches, the rail reports `mode="mobile"` and shows its mobile overlay, and leaving that breakpoint restores the pinned mode. Set `mobile-breakpoint="0px"` for a rail that never switches to mobile.
