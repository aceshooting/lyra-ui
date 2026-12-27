---
"@aceshooting/lyra-live": patch
---

The Node server skips unusable providers when choosing a default and uses the provider id for an empty label. Both servers list each effort once, in the configured order. The starter history store keeps browser and hosted turns in separate conversations. A conversation that already holds both stays readable but takes no further turn. When you go on with a conversation from the other mode, `<lr-live-chat>` starts a new one with the earlier turns as context unless the server keeps the conversations itself, so your turns are saved.
