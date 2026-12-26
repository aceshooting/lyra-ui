---
"@aceshooting/lyra-gen": patch
---

- `<lr-gen-view>`: `whenSettled()` resolves when an equal document replaces one that is already ready. It stayed pending before. No event fires twice.
- `<lr-gen-view>`: a new surface shows its own values while its data query runs or after it fails, no longer the result of the previous surface. A repeated query of the same surface still keeps its last result.
