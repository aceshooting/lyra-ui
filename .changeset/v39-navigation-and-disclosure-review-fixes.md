---
'@aceshooting/lyra-ui': patch
---

Navigation, carousel, dashboard and disclosure components handle late changes and listeners correctly in more cases:

- `lr-carousel`: with `loop` and more than one slide per page, a page that runs past the last slide shows the real first slides there. Before, it showed copies that could not be used, or an empty space for slides that are never copied. Scrolling away from that page, in either direction, meets no empty space.
- `lr-carousel`: `lr-slide-change` fires after the new slide is operable, so a listener can focus it.
- `lr-app-rail-group`: items that are added to or taken out of an element inside the group follow the icon-only state.
- `lr-app-rail-item`: a listener that disables the item in `lr-toggle-request` stops the toggle.
- `lr-app-rail`: when `force-mode` is set before the first render, the last `lr-mode-change` names the mode that is shown.
- `lr-card`: activating an actionable card inside another card no longer activates the outer card too.
- `lr-command-palette`: a command or listener can close the palette and open it again. The new opening stays open.
- `lr-dashboard-grid`: a cell with `locked` never moves, also through `resolveLyraDashboardPlacement()` and when it is locked during the same key press.
- `lr-dashboard-grid`: when a listener replaces the cells during a move or resize, no `lr-layout-change` with the earlier cells follows. It still follows when a listener only applies the requested change or new labels.
- `lr-accordion`: a single mode never ends with two open items when a listener opens one while another closes.
- `lr-details` (`show()`, `hide()`) and `lr-accordion-item` (`expand()`, `collapse()`), and their after events, no longer wait for an animation that is paused, stands still or follows a scroll position.
