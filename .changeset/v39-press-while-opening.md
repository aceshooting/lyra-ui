---
'@aceshooting/lyra-ui': patch
---

- A button in a dialog, drawer, sheet, popover, lightbox or navigation menu that is pressed while the surface slides in now gets its click. The slide waits while the pointer is down, for two seconds at most. It stops exactly where the press found it, stays for a second quick press, and goes on at once when the pointer leaves the surface, goes into an embedded page or drags a link, and when the window loses the focus or is hidden.
- `lr-toast-item` and `lr-action-bar` hold their slide for a press in the same way. Before, a click near the edge of a button could be lost while they slid in.
- A press on plain text while a dialog, sheet or drawer closes leaves the focus where the press put it. Before, the focus still jumped to the control that had opened the surface. The same goes for a press in the page around the frame that the surface is in.
- When a dialog, drawer or sheet closes inside a frame, focus stays on the page around the frame if it had already moved there before the close.
