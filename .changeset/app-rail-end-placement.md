---
"@aceshooting/lyra-ui": minor
---

`lr-app-rail` adds `placement="end"` for a rail docked after the content, such as an inspector or assistant column: its mobile overlay anchors at and slides in from the inline-end edge, and its edge border, resize handle, auto-hide peek and collapse chevron face the content, mirrored under RTL. A new `toggle-icon` slot replaces the closed mobile toggle's menu glyph, and `--lr-app-rail-mobile-max-inline-size` (default `85vw`) lifts the mobile panel's width cap, so the overlay can fill the screen.
