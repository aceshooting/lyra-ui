---
'@aceshooting/lyra-gen': minor
---

Validation reports `chord` and `sankey` data that the charts cannot draw, with a repair hint, so a model can correct it instead of the reader seeing the chart's error state: a chord matrix that is not square and symmetric or repeats an entity id, and sankey links that form a loop.

A stored view with such data now fails strict validation (`props.invalid` at the matrix, entity or link); `recovery: 'isolate'` replaces only that chart.

Prompt change for catalogs with the `sankey` role (it invalidates cached prompts): its description says that flows never run in a loop.
