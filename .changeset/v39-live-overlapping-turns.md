---
'@aceshooting/lyra-live': minor
---

Overlapping turns lose nothing, and several provider and open-data answers are read correctly. The Node and the Rust server behave alike.

- **Breaking:** a server with `transcripts` runs one turn of a conversation at a time. Before, two turns sent at once both answered and the later one erased the other from the stored conversation. Now the second one, and a `DELETE` of the conversation, waits up to 2 seconds and then answers 429 `rate-limited` with `retry-after: 2`. Send it again when the running turn has ended. `<lr-live-chat>` shows its "wait a moment" message.
- **Breaking:** the weather tools answer `No place found` when no place fits the country or region asked for. Before, "London, Canada" could give the weather of London in the United Kingdom.
- The weather tools report an unknown condition as `null`. A null weather code was reported as clear.
- An Anthropic reply that ends inside a tool call, or that announces a tool and sends none, ends with `provider-stream` instead of an empty answer.
- Anthropic usage keeps the one-hour cache and server tool counts when a later update repeats only some of them.
- The open-data tools try again once when a transfer breaks off, and no longer call that a timeout.
- Rust server: reading a conversation from `MemoryStore` no longer moves it to the top of the history list, and a number in a tool's `enum` matches however it is written (`1` and `1.0`).
