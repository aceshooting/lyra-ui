---
'@aceshooting/lyra-ui': patch
---

`lr-map` now honors `controls.attribution.initialExpanded` when credits first become compact, including after source credits load or the map narrows. Applying the preference is silent and subsequent native toggles still report the user's choice.

`lr-tab-group.focusTab()` now returns `false` when the browser cannot focus the tab or its overflow trigger. A failed focus request preserves selection and the roving tab stop, so callers can focus a fallback control.

Tracking the first compact layout and verifying native tab focus add 32–144 gzip bytes to seven bundles. Their size budgets advance to the next 64-byte boundary. The installed core bundle grows by 169 raw bytes across the same 11 files, and the map bundle grows by 220 raw bytes across the same 31 files. The updated runtime, declarations and guides bring the unpacked UI package estimate to 26,518,874 bytes.

The generated editor metadata for these fixes brings the IDE archive measured by CI to 2,016,630 bytes. Its compressed-size budget advances by 64 bytes to 2,016,640.
