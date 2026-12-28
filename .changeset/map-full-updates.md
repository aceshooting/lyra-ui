---
"@aceshooting/lyra-ui": patch
---

`lr-map` updates large data layers with less time and memory. When most features change, it sends the whole source and builds no change list. Above 10,000 features it compares a new collection only when that collection reuses at least half of the feature objects, so keep the objects of unchanged features to get incremental updates.
