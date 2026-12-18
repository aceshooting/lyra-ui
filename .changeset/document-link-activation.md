---
"@aceshooting/lyra-ui": major
---

**Breaking change.** Links in `lr-pptx-viewer` and `lr-notebook-viewer` now emit `lr-link-activate` by default without opening a destination. Inspect `event.detail.href` and ask the reader before opening it. Set `links="off"` to disable links or `links="native"` for trusted documents to open HTTP(S) links in a new tab unless the event is canceled. Neither viewer navigates the application page.
