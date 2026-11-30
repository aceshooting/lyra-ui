---
"@aceshooting/lyra-ui": minor
---

Add an `uncertain` state to `lr-gauge`. It hatches the filled stroke in all three shapes, keeps threshold colors, and includes a localized uncertainty message in the accessible reading.

The standalone gauge entry grows from 29,798 to 30,170 gzip bytes after adding hatching and the accessible reading. Its ceiling rounds up to 30,208 bytes. The localized labels for both data-component features bring the localization entry to 28,708 gzip bytes.

The three new messages for both data components bring the translations archive to 2,084,747 packed bytes and 9,172,965 unpacked bytes.
