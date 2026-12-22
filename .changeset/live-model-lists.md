---
'@aceshooting/lyra-live': patch
---

A provider that does not answer no longer holds up the page: the server waits at most 10 seconds for a model list, counts the provider as unavailable until then, and asks it again 10 seconds later.
