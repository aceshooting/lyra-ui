---
'@aceshooting/lyra-gen': minor
---

Saved dashboards survive a change of the catalog.

- `DashboardStore` accepts `migrateCatalog`, trusted host code that rewrites a definition written for another catalog id or version when it is opened, published, forked, exported or imported. Its result is validated like any definition, and stored revisions stay as they were written until the next save.
- `history()` lists every stored revision. One that the current catalog or policy no longer accepts carries a `problem` (new type `DashboardHistoryEntry`) with its stored definition; before, a single old revision made the whole call fail. Do not render an entry that has a `problem`.
