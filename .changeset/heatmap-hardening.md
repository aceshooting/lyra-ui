---
'@aceshooting/lyra-ui': patch
---

Harden `lr-heatmap` against hostile input and fix several rendering, focus and accessibility defects.

- Malformed or hostile `data`, `annotations`, `legendStops`, `colorSteps`, `domain`, `midpoint` and calendar label callbacks no longer throw or leak into the rendered output; a malformed `domain` or a non-finite `midpoint` no longer opts into signed data.
- CSV export work is bounded by the populated entries, so a sparse array or an oversized `length` cannot stall it.
- Calendar spacing repaints when `cellGapX`/`cellGapY` are first set explicitly (even to their default), the fitted calendar respects explicit gaps, an empty calendar labels Mon/Wed/Fri, the automatic row-label gutter never shrinks below its minimum, and invalid row-label widths no longer reflect.
- Removing `value-label` restores the localized label, and the matrix-source summary honours `valueLabel` and `valueFormatter`.
- A host `aria-describedby` is projected alongside the internal descriptions on every role owner, including the matrix-source exact window.
- Scope-dependent colors (`currentColor`, `inherit`, `var()`, `light-dark()`) in `colorSteps` and the color tokens resolve in the heatmap's own theme scope.
- Accessible-cell focus is restored to the right cell after filtering large grids and across back-to-back updates; focus on a removed or disabled axis button moves to the nearest remaining control.
- Axis label buttons layer correctly against the frozen label bands, keep their selected border under forced colors while hovered, and presses on a frozen band or a scrollbar no longer reach the hidden cell beneath.
- Matrix source: hostile `selectedCells` are normalized, multiple selection is painted and exposed as multiselectable, failures persist across resizes, reveal and reconnect show the busy state, overlapping exact reads are not repeated, Home/End skip non-interactive edge cells, Meta+Home/End match Ctrl, and hover-only updates no longer repaint or re-run cell callbacks.
