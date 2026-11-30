---
'@aceshooting/lyra-ui': minor
---

Highlight a marker by setting `lr-map.selectedMarkerId` to its ID. The selected marker exposes its current-location state to assistive technology. Call `focusMarker(id)` to move keyboard focus to a marker and check its return value for success. Selection, focus, and camera movement can be controlled independently. Updating a marker’s color retains its element and focus.
