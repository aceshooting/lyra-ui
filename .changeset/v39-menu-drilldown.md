---
"@aceshooting/lyra-ui": minor
---

`lr-menu` has `submenu-layout="drilldown"` for narrow panels and touch: a submenu opens in place of the rows, in the same panel, below a row that leads back (new text `menuBack`, translated in every catalog). Escape and the arrow key against the reading direction go one level up. The outermost menu decides for all its submenus, also inside `lr-dropdown` and `lr-context-menu`. Without it, submenus open beside their row as before.
