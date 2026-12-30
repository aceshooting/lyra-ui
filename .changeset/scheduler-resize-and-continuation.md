---
"@aceshooting/lyra-ui": patch
---

Dropping an event immediately after a data change follows its new time and cancels the edit if it switched between timed and all-day. Scheduler resizes preserve the original start during a repeated hour. Change requests report the previous one-slot end for events without a valid end. Moving an overnight event from its second day keeps that segment in view in a narrow week. The scheduler also reuses day groups and keyboard order between layout changes.

Gantt now caps deeply nested tasks in one pass over their parent chains, including lists that place children before their parents.
