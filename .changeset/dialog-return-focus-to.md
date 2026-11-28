---
"@aceshooting/lyra-ui": minor
---
`lr-dialog` and `lr-drawer` gain `show({ returnFocusTo })` and a `returnFocusTo` property, so a dialog opened from a menu item or another element that will not be focusable at close returns focus to a chosen element instead of the page body.
