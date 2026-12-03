---
'@aceshooting/lyra-ui': patch
---

Recheck user proposals and selection feedback after synchronous event listeners change control state. Dialog, drawer and date input share transition completion with reentrant callers. Tour and color picker coalesce repeated transition requests, and locale picker preserves its active choice when options move.
