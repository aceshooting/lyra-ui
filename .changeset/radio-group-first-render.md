---
'@aceshooting/lyra-ui': patch
---

Pages with many `lr-radio-group` elements appear faster, and a changed value takes less work. A group no longer reads the rendered styles of all its options each time one of them connects, and it follows the size of its options only while button options can join.
