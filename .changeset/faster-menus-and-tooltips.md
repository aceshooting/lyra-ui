---
'@aceshooting/lyra-ui': patch
---

Opening and closing menus and tooltips costs less. `lr-menu-item` and `lr-dropdown-item` with a plain text label no longer read their name again each time the menu opens or closes, and `lr-tooltip` reads unchanged content twice per opening instead of four times.
