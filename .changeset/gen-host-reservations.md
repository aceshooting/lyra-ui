---
'@aceshooting/lyra-gen': minor
---

A role's `hostProperties` may name a property the role also generates: the host keeps it, and it leaves the generated schema. A catalog that spreads a packaged role and reserves a property therefore keeps working when a later version of that role starts to generate it. Required, bound and URL properties still cannot be reserved.
