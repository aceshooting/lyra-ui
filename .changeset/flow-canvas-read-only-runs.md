---
'@aceshooting/lyra-ui': minor
---

Added: `lr-flow-canvas` options for reading a run.

- `initial-min-zoom` sets the lowest zoom of the first framing. A longer graph starts at its first layer instead of being shrunk.
- `pan-while-readonly` keeps dragging, the wheel and the arrow keys for moving over a `readonly` graph; zoom and editing stay locked.
- `without-edge-selection` leaves edges out of the arrow-key order and of pointer selection.
- The list presentation has a `[part="list-layer"]` for the nodes of one layer. They stand side by side where each has at least `--lr-flow-canvas-list-item-size` (20rem).

Fixed:

- The state from `decorations` is part of the accessible name of a node, on the canvas and in the list. Override the wording with the new message `flowNodeWithStatus`.
- A predecessor is named by its visible `data.label` before its `accessibleLabel`, so a long accessible name does not repeat in later nodes.
- The viewport of a `readonly` canvas leaves the tab order when a node can take focus and `pan-while-readonly` is off.
