---
"@aceshooting/lyra-ui": patch
---

- When a component cannot copy input entries, it warns the developer once per property and reports how many entries it left out. This can happen when entries contain unsupported class instances or typed arrays. Users see a limit notice only when the component actually reached a limit.
