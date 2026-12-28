---
'@aceshooting/lyra-ui': patch
---

Queue edits, session controls, suggestion chips, selection actions and thread actions now respect changes made during input or click handling. Thread actions follow the supplied order. Escape cancels a held recording even when focus started in another field.

In an open voice picker, Tab to the preview button and press ArrowUp or ArrowDown to browse samples, including disabled voices, without changing the selection. Transcript feeds keep announcement history bounded when final captions become interim again.

Mind maps keep implicit hub state separate from real topics and clear outdated descriptions. Neighbor lists fall back to the node ID for blank provider labels and keep distinct relation groups together when their names sort equally.
