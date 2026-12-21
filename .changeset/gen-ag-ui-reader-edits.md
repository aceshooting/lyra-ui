---
'@aceshooting/lyra-gen': patch
---

The AG-UI view reducer no longer discards a reader's edits on unrelated deltas. `bindingState` stays the same object until a snapshot or a delta writes it, and holds only the values the agent supplied, so a view delta can still change the default of a field the reader has not edited.
