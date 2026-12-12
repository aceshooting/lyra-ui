---
'@aceshooting/lyra-ui': patch
---

The `@aceshooting/lyra-ui/testing` interaction drivers now wait for a component that was only just rendered. `submitConfirmDecision()` awaits the confirm bar or approval dialog and its action button before clicking, so driving a conditionally rendered `lr-confirm-bar` after awaiting only the parent's update dispatches its `lr-approve-request`/`lr-deny-request` instead of resolving without one, and it rejects if the click cannot reach the action. `toggleSwitch()`, `activateStep()`, `openPopover()` and `closePopover()` likewise wait for the switch, stepper or popover trigger to render first.
