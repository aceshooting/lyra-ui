---
'@aceshooting/lyra-ui': minor
---

`lr-toggle` and `lr-toggle-group` are now stable. Their public API (attributes, properties, events, slots, CSS parts, custom properties and custom states) is covered by semantic versioning: breaking changes follow a deprecation period and land only in a major release. No markup or code changes are needed to adopt this release.

A group `value` assigned before its toggles carry their values is now also applied when those values arrive as properties (for example through a framework property binding such as Lit's `.value=${...}`), not only as `value` attributes. Arrow-key moves and `value` writes in large toggle groups now check each toggle's availability once per pass instead of re-reading the group and every shared wrapper for each toggle.
