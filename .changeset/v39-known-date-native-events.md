---
'@aceshooting/lyra-ui': major
---

**Breaking:** the native `input` and `change` events of `lr-known-date` no longer carry a `detail` of their own, like those of every other field. Before: `field.addEventListener('change', (event) => save(event.detail.value))`. After: `field.addEventListener('lr-change', (event) => save(event.detail.value))`, or read `field.value` in the native listener.
