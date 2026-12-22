---
'@aceshooting/lyra-live': patch
---

A conversation store that does not answer no longer holds up a reply or a history request. A call that takes too long now counts as failed:

- `store` and `transcripts` of `createLiveChatHandler()` have 10 seconds. The handler cannot cancel a call, so give your database calls a shorter limit. When the empty first save of a new conversation fails, the turn goes on under another conversation id, so that save cannot replace the finished conversation when it arrives late.
- An append to the `history` of `browserTransport()` has 30 seconds. The turn then ends with the status `history-failed`, and the next turn is stored again. `httpConversationStore().append()` aborts its request at that point and rejects.
