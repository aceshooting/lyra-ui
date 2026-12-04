---
'@aceshooting/lyra-gen': minor
---

`validateView(..., { recovery: 'isolate' })` takes opt-in budgets.
`maxIsolated` rejects once more components are isolated than allowed (`isolation.limit`), and
`requireIntactSection` rejects when every top-level section holds an isolated component
(`isolation.no-intact-section`), each as an error so the repair loop runs. Without them isolation
behaves as before.
