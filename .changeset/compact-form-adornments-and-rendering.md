---
"@aceshooting/lyra-ui": patch
---

Compact `lr-toggle` controls and button-styled radio controls preserve the width of a single slotted icon, SVG, or image. Long text adornments still truncate to leave room for the label.

The `lr-combobox` popup now follows the control’s size, including grouped options and changes made while the popup is open. Medium rows retain their existing spacing.

`lr-file-input` uses the standard text color for its accept and reject instructions so they remain legible on the tinted drag target.

`lr-source-card` initializes its slotted content without scheduling a second Lit render during hydration. `lr-source-list` counts forwarded items without an extra render. When `lr-map` follows a playback track, it applies camera movement after rendering so synchronous map events can update the view safely.

Shared option sizing adds 130 gzip bytes to the standalone combobox bundle and 16 to select. The forms bundle adds 152 gzip bytes, and the full registration bundle grows by 42. The exceeded JavaScript ceilings use measured sizes rounded up to the next 64 bytes.

The combined changes add 357 raw bytes to the packed core bundle and 122 to the packed MapLibre v6 bundle. Their JavaScript file counts are unchanged.
