---
'@aceshooting/lyra-ui': patch
---

- `lr-chat-viewport` keeps the reader's message in place again when all messages sit in a wrapper element, such as one centred column or one section per day, and when a "Show earlier" button or a date line comes before the first message.
- `lr-chat-viewport` no longer adds its own correction to that of an application that scrolls the message back itself after adding history.
