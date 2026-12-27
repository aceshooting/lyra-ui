---
"@aceshooting/lyra-ide": major
---

- **Breaking:** in `custom-elements.json`, the `rationale` and `graduationCriteria` of an element's `maturity` are stored once per profile. Read them from `maturityProfiles[element.maturity.profile]` at the top of the manifest. Every tag, attribute, event, slot, part and custom property is unchanged.
