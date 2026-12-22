---
'@aceshooting/lyra-ui': patch
---

`lr-gauge`: in the radial and ring shapes, a `label` of several words that is too long for one line ("Budget used", "On-time delivery") takes two lines instead of being cut, and the value moves up to make room. Each line is its own element with the `label` part. A label that still does not fit is shortened as before, with the full text in the tooltip.
