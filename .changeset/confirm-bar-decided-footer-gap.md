---
"@aceshooting/lyra-ui": patch
---
`lr-confirm-bar` drops its empty footer row once decided at every size, not only the dense ones, so the default bar no longer keeps an extra gap between the heading and the status. Slotted footer content stays.
