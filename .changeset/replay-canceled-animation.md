---
'@aceshooting/lyra-ui': patch
---

Fix `lr-animation` so calling `start()` after `lr-cancel` plays the animation again. A listener can still cancel the new start.

Keep a single visibility observer for the first slotted element. Adding another child no longer restarts a one-shot animation.
