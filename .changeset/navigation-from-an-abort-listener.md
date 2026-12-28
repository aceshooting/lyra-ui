---
"@aceshooting/lyra-gen": patch
---

- `DashboardApplication`: a `navigate()` call from an `abort` listener of the previous dashboard keeps its own signal, which is aborted when that dashboard is left or the application is disposed.
