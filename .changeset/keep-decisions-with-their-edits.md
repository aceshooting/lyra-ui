---
'@aceshooting/lyra-ui': patch
---

- `lr-otp-input` leaves a code unsubmitted when an input listener changes the required length, restores the form or moves the control before completion.
- `lr-confirm-bar` keeps a replacement proposal undecided if returning focus after a deferred approval or denial changes the proposal.
