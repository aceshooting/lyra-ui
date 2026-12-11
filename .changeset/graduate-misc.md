---
'@aceshooting/lyra-ui': minor
---

`lr-chart-3d`, `lr-streaming-text-core`, `lr-funnel`, `lr-research-progress` and `lr-model-viewer` are now stable. Their public API (attributes, properties, events, slots, CSS parts and custom properties) is covered by semantic versioning: breaking changes follow a deprecation period and land only in a major release. No markup or code changes are needed to adopt this release.

Fixes in these components:

- `lr-chart-3d` keeps its graphical viewport out of layout once the WebGL renderer has fallen back to the data table, even when a `::part(engine)` rule sets a `display` value; previously such a rule left an empty viewport-sized gap above the table.
- `lr-streaming-text-core` and `lr-streaming-text` now shrink inside flex and grid layouts and wrap a long unbroken token (a URL, a hash) anywhere, so a plain-text reply no longer overflows a narrow chat column such as a 320px allocation.
