---
"@aceshooting/lyra-ui": patch
"@aceshooting/lyra-3d": patch
---

A click acts on what the canvas shows. New data reaches the canvas a frame later, or once it scrolls into view, and until then a click used to select an item that was not visible yet.

- `lr-graph` in canvas and 3D views, and the graph, points, model and panorama engines of `lyra-3d`: a click, double click or new node drag counts for the item that is shown at that place, if the new data still has it there. Clicks also arrive when the data changes on every frame, or between press and release. A graph out of view lets go of data that was replaced. Nothing can be clicked in the `lyra-3d` engines before their first picture.
- `lr-heatmap`: pointer hover, clicks and drag selection are ignored while the picture shows the cells from before a change, for example of the data, `max-cells` or `matrixSource`. A `fit-to-width` calendar finds the right date in the frame after its width changes.
