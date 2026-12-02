---
'@aceshooting/lyra-gen': minor
---

Add a `panel` dashboard role: a titled card (`lr-widget`) with a maximize toggle that opens it over the page and restores it in place. Its header is a single row: a one-line title that truncates with an ellipsis (the full text stays available as a tooltip and as the accessible name) beside the maximize control. A maximized panel fills the viewport, and the charts, tables, heatmaps, treemaps, Sankey diagrams, funnels and gauges inside it grow to the panel's width and height; restoring returns them to their previous size. The maximize and collapse controls are host policy (`dashboardCatalog(base, { panel: { expandable, collapsible } })`, maximize on and collapse off by default); generated content supplies only the title (`label`) and the card's content. `liveDashboardCatalog` includes the role, and `dashboardPanelRole()` returns it for host-assembled catalogs.
