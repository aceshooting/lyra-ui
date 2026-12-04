---
'@aceshooting/lyra-gen': minor
---

Fix fr_jFiJIzM3OcoLpA3jlS-N9g: `validateView()` warns `visible.self-owned` (at the node's `visible`
path, naming the control) when a `visible` state condition reads a state path owned by a binding on
that node or inside its subtree, a dead end once the condition turns false. It is a warning only;
accepted views stay accepted.
