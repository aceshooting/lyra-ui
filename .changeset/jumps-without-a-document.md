---
'@aceshooting/lyra-ui': patch
---

In document viewers and `lr-av-player`, a `scrollToAnchor()` call made while no document is set now always waits for the first document that you set. Before, it could end when `src` was cleared and set again in one task, and in `lr-av-player` it always ended. In `lr-docx-viewer`, a call made while the former document is still on the page now reaches the document that replaces it.
