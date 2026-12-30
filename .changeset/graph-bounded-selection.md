---
'@aceshooting/lyra-ui': patch
---

At 10,000 selected nodes or edges, `lr-graph` skips additions to the full list that used to send a null `lr-selection-change` detail. You can still remove or replace selections. Graphs and legends also do less work when updating type colors and visibility.
