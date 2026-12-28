---
"@aceshooting/lyra-ui": patch
---

The eight corner rotations of `lr-animation` now differ from each other.

`rotateInDownLeft`, `rotateInDownRight`, `rotateInUpLeft` and `rotateInUpRight`, and the same four `rotateOut` names, all played the plain 45 degree rotation. Each now swings around the bottom left or bottom right corner that it names, and the left and right ones turn opposite ways.
