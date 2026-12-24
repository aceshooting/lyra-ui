---
'@aceshooting/lyra-ui': minor
---

- `lr-flow-canvas` can share scrolling with the page: with `cooperative-gestures` the wheel zooms only while Ctrl or Cmd is held, and a vertical swipe scrolls the page. The wheel over an `lr-flow-minimap` follows the same rule.
- `focusNode(id, { reveal: true })` moves focus to a node of a `readonly` canvas, keeping the zoom and panning only when the node is out of view.
- `describe-predecessors` adds the nodes that lead to a node to its accessible name, such as "Node Merge, after Extract and Check".
- `presentation="auto"` shows a small graph as a layered list when the canvas is narrower than `--lr-flow-canvas-list-breakpoint`, and `presentation="list"` always does, with the same cards, selection and node events.
- A finger on a `readonly` canvas now scrolls the page.
