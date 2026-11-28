---
"@aceshooting/lyra-ui": patch
---
`lr-widget` and `lr-table` restore a persisted `storage-key` preference right after hydrating server-rendered markup instead of before it, so the restored state no longer leaves stale server markup.
