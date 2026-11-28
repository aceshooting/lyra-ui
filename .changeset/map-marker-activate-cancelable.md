---
"@aceshooting/lyra-ui": minor
---
`lr-map-marker-activate` is now cancelable. The marker's popup toggles only after the event has been dispatched, synchronously, and `preventDefault()` vetoes it: the popup stays as it was and focus stays where it is. A listener that moves focus itself, such as to a rename field beside the map, keeps it; the popup still opens without taking focus, so hosts no longer need to wait animation frames. Enter and Space on a marker now toggle its popup exactly once (Space previously only emitted the event).
