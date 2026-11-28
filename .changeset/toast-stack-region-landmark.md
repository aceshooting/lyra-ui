---
"@aceshooting/lyra-ui": patch
---
`lr-toast` exposes its stack as a labelled `region` landmark (localized "Notifications", overridable with a host `aria-label`) while it holds toasts, so visible toasts no longer sit outside every landmark; it is not a live region and an empty stack exposes no landmark.
