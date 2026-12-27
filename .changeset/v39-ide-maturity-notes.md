---
"@aceshooting/lyra-ide": major
---

- **Breaking:** in `custom-elements.json`, the `rationale` and `graduationCriteria` of an element's `maturity` are stored once per profile at the top of the manifest instead of repeated on each element. Before: `element.maturity.rationale` and `element.maturity.graduationCriteria`. After: `element.maturity.rationale ?? manifest.maturityProfiles[element.maturity.profile]?.rationale` (and likewise for `graduationCriteria`). Every tag, attribute, event, slot, part and custom property is unchanged.
