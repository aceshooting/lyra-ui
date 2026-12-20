---
'@aceshooting/lyra-live': patch
---

Trim trailing slashes from caller-supplied base URLs, paths and origins with a linear scan instead of a backtracking regular expression, so a long run of slashes can no longer slow down a connector, transport, history store or server handler.
