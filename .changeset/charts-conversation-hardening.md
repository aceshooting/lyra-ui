---
"@aceshooting/lyra-ui": patch
---

Harden the chart and conversation families and the remaining agent-tools dialogs:

- `lr-tool-select-dialog`, `lr-tool-timeline` and `lr-trace-tree` keep slotted content after server rendering, keep a single keyboard tab stop, and avoid quadratic work on large inputs.
- `lr-chart`, `lr-box-plot`, `lr-scatter-chart`, `lr-histogram`, `lr-lite-chart` and `lr-chart-3d` release snapshot plugins and listeners, keep picking correct on appended rows, avoid blank plots after a loading mount, keep RTL labels apart, guard invalid slider bounds, and no longer schedule redundant updates.
- Chat composer, message, viewport, checkpoint, code block, markdown, message actions and feedback, model select, prompt queue and related conversation parts fix validation, SSR, prefix, focus, highlight-race, observer-leak and anchor-scroll defects, and gain forced-colors, focus-ring, hit-target and narrow-layout fixes.
