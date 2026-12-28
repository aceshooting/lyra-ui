---
"@aceshooting/lyra-gen": patch
---

- `encodeLines()` also fails with `lines.encode.limit` when the catalog id and version make the first line too long for any reader.
- Mock data can fill maps that need more than 62 names of one character, and finds list keys that fit all properties showing them, for example integers from 0 to 500 and from 100 to 103. It also uses an `enum` beside `anyOf`, and the empty name where a map allows no other.
- `buildDashboardAgentPrompt()` no longer says that a click on a follow-up button only fills the message box. That is up to the host.
