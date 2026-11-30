---
'@aceshooting/lyra-ui': patch
---

`lr-map` now honors `controls.attribution.initialExpanded` when credits first become compact, including after source credits load or the map narrows. Applying the preference is silent and subsequent native toggles still report the user's choice.

`lr-tab-group.focusTab()` now returns `false` when the browser cannot focus the tab or its overflow trigger. A failed focus request preserves selection and the roving tab stop, so callers can focus a fallback control.

Tracking the first compact layout and verifying native tab focus add 32–144 gzip bytes to seven bundles. Their size budgets advance to the next 64-byte boundary. The installed core bundle grows by 169 raw bytes across the same 11 files, and the map bundle grows by 220 raw bytes across the same 31 files. The updated runtime, declarations and guides bring the unpacked UI package estimate to 26,518,874 bytes.

The generated editor metadata for these fixes brings the IDE archive measured by CI to 2,016,630 bytes. Its compressed-size budget advances by 64 bytes to 2,016,640.

Across two Chromium comparisons with 33.8.0, the 1,000-point chart took 3.6–4.2 ms longer at the median to reach two animation frames after settling. Its total median stayed within 0.1 ms. The second run also measured higher p95 times for chart updates (21.9 to 28.0 ms), total chart time (63.5 to 76.6 ms), and 10,000-row table updates (4.1 to 5.4 ms). All 15 workloads produced the same outputs and work counts. The chart and table JavaScript matched the published bytes, so the cause of the timing differences remains unconfirmed.
