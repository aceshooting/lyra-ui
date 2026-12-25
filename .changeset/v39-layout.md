---
"@aceshooting/lyra-ui": minor
---

Fewer forced layouts, and a 3D graph that stays visible in small hosts.

- `lr-chat-viewport`: turning follow on or off forces fewer layouts.
- `lr-graph` in 3D always gives its drawing at least half of the height, also in a small host such as 320 by 240 px; the toolbar and the text around the drawing scroll when they do not fit.
- Scroll regions, scroll-edge fades, glass layers and open overlays measure together once per frame, so many components on a page no longer force one layout each. Their `tabindex`, `role` and edge attributes now appear just before the next paint instead of during the update.
- Dialogs, drawers, sheets and the full-screen widget read geometry before they write while opening and closing.
