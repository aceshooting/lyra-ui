---
'@aceshooting/lyra-ui': patch
---

`<lr-input>` forwards `minlength` and `maxlength` to its native input only as plain non-negative integers, and `<lr-lightbox-item>` and the lightbox video do the same for `width` and `height` with positive integers. A non-finite limit is no longer written to the native input, and a very large value no longer collapses to a one-character limit or a one-pixel size.
