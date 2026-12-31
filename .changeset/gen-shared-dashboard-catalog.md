---
'@aceshooting/lyra-gen': patch
---

`dashboardCatalog()` without arguments builds its catalog once and returns the same frozen object afterwards, so a page that calls it for every update does much less work. A call with another base or with options still returns a catalog of its own. `<lr-gen-view>` reads the text direction only while it is `editable`.
