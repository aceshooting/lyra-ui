---
"@aceshooting/lyra-gen": minor
---

A scripted conversation step may build `null`: an empty step that shows its choices with no view (for example a start that only offers choices). The snapshot is `ready` without a `document`, and a patch on the following step fails closed because there is no view to extend.
