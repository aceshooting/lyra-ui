---
'@aceshooting/lyra-ui': patch
---

- Flame graphs preserve supplied frame IDs and respect focus or profile changes made by selection listeners. Zooming clears stale tooltips, and keyboard navigation stays usable for extremely small frames.
- Flow canvases support forms in cards and overlays, keep connections within the current graph and offer a retry when list or editing code fails to load. List mode stays read-only while loading. Dragging a minimap back to the starting point restores the viewport.
- Funnels report truncated input even when no retained stage can be displayed. Gantt previews leave undated tasks unscheduled, and milestone summaries show a consistent end date. Gauges honor a role assigned immediately after insertion.
