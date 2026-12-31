---
"@aceshooting/lyra-live": patch
---

`FileStore` in the Rust server and `jsonFileConversationStore` in the starter server template now refuse unrecognized or corrupt JSON files instead of treating them as empty unowned conversations, leaving foreign or legacy files in the directory byte-identical across reads, writes, deletes, listings and eviction.
