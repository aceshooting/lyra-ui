---
'@aceshooting/lyra-ui': minor
---

`lr-agent-question`, `lr-background-runs`, `lr-budget-meter`, `lr-change-review`, `lr-connector-manager`, `lr-permission-grant`, `lr-permission-rules` and `lr-tool-call-block` are now stable. Their public API (attributes, properties, events, slots, CSS parts and custom properties) is covered by semantic versioning: breaking changes follow a deprecation period and land only in a major release. No markup or code changes are needed to adopt this release.

Fixes and refinements in these components:

- `lr-permission-rules` keeps keyboard focus inside the panel when an update removes, disables or makes readonly the focused decision select: focus moves to the same rule's select, then a neighbouring rule's, then the visible legend, then the group itself (or the rule list while disabled). Reaching the 100-row display limit after mount is now announced politely, and the limit notice is exposed as a note, like the sibling panels. A `lr-permission-rule-change-request` listener that removes the element now also suppresses `lr-permission-rule-change`.
- `lr-change-review` no longer shows a file as an empty disclosure when all of its hunks fall past the 200-hunk display limit; nothing more renders once that limit is spent, and the limit notice remains. When an update removes the focused file header, focus moves to a neighbouring file header or the review group instead of leaving the component.
- `lr-connector-manager` shows the `id` of a connector with a blank `name` (isolated left-to-right) and uses it in that row's action name and status announcements, so such rows stay distinguishable.
- `lr-tool-call-block` returns focus to the header when a focused, overflowing result section stops overflowing and is no longer a keyboard stop.
- `lr-budget-meter` reports the actual percentage used past the limit (`125% used`) instead of capping the text at 100%; an overflowing ratio reads as an infinite percentage. The fill still clamps at the limit, and values just over the limit keep fractional precision.
- `lr-background-runs`, `lr-change-review`, `lr-connector-manager` and `lr-permission-rules` announce their display-limit notice once when it first applies, not again when only its localized text changes.
- `lr-background-runs` sizes its legend from `--lr-decision-legend-font-size`, like the other fieldset panels of the family.
- `lr-agent-question` now declares the `lr-validity-change` event it passes through from its composed parameter form, so it appears in the event types and editor data.
