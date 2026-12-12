---
'@aceshooting/lyra-ui': minor
---

`lr-drop-zone`, `lr-map-anchor` and `lr-app-rail-group` are now stable. Their public API (attributes, properties, events, slots, CSS parts and custom properties) is covered by semantic versioning: breaking changes follow a deprecation period and land only in a major release. No markup or code changes are needed to adopt this release.

Fixes and refinements in these components:

- `lr-app-rail-group` lets a host `aria-label` name its group, in place of the heading, and name the collapse control of a group that has no visible heading. Changing or removing the attribute updates the name; without it the heading names the group as before.
