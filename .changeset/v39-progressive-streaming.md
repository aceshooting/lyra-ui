---
"@aceshooting/lyra-ui": major
---

Markdown renders while it streams. `streamingRender` (`streaming-render`) of `lr-markdown`,
`lr-markdown-core`, `lr-streaming-text`, `lr-streaming-text-core`, `lr-message-parts` and the agent
workspaces now defaults to `progressive`; set `streaming-render="plain"` to keep the source as plain
text until streaming ends.

Progressive rendering itself is better:

- the unfinished end of the text renders as Markdown instead of raw source, with lists, tables,
  emphasis, links and HTML that are not closed yet, and passes the same sanitizer;
- a block keeps its elements, selection and focus when it settles, when its code is highlighted and
  when later text arrives;
- an open code block already has its language label and copy button with `code-block-header`.

The `streaming-tail` part now appears only while the end of a stream can only show as text.

`lr-chat-viewport` follows growing content with one layout per frame instead of two.
