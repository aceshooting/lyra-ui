---
'@aceshooting/lyra-gen': patch
---

- `createJsonViewStream()`: with `progressive`, a `null` or other non-node entry in a node's `children` no longer makes `push()` throw. The preview leaves it out and `finish()` reports it.
