---
"@aceshooting/lyra-ui": patch
---

Shared parts of form summaries, overlays and form controls handle some rare orders of events.

- `FormErrorSummaryController` keeps its errors when a reset is canceled after another reset listener disconnected the controller. After a reset that is not canceled, `onChange` follows once the event is over.
- Open overlays follow a `--lr-overlay-stack-base` that a theme changes between two overlays opened in the same task.
- A form control no longer keeps removed help elements in memory when its `aria-describedby` is withdrawn while the description support loads.
