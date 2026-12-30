---
'@aceshooting/lyra-live': patch
---

When a turn listener throws, the agent loop closes the provider stream and cancels pending tools and approvals. Parallel calls no longer publish results after the final error. Stopping a turn also prevents queued tools from starting.
