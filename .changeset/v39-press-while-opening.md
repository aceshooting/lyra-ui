---
'@aceshooting/lyra-ui': patch
---

- A button in a dialog, drawer, sheet, popover, lightbox or navigation menu that is pressed while the surface slides in now gets its click. The slide waits while the pointer is down, for two seconds at most. It stops exactly where the press found it, stays for a second quick press, and goes on at once when the pointer leaves the surface, goes into an embedded page or drags a link, and when the window loses the focus or is hidden.
