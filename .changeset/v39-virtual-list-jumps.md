---
"@aceshooting/lyra-ui": patch
---

`lr-virtual-list`: a scroll by the page during or after `scrollToIndex()` or an `activeItemId` jump now always ends the jump, also towards its target and with `scroll-behavior: smooth`. Before, the list could go on to its row. The only exception is a scroll in the task in which an instant jump replaces a smooth one. The content height stays the same during a smooth jump. A jump of a hidden list also works when the list is shown again in the same task.
