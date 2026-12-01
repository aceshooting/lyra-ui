---
'@aceshooting/lyra-gen': minor
---

Add a `panel` dashboard role: a titled card (`lr-widget`) with a maximize toggle that opens it fullscreen and restores it in place. The maximize and collapse controls are host policy (`dashboardCatalog(base, { panel: { expandable, collapsible } })`, maximize on and collapse off by default); generated content supplies only the title, an optional subtitle and the card's content. `liveDashboardCatalog` includes the role, and `dashboardPanelRole()` returns it for host-assembled catalogs.
