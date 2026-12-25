---
'@aceshooting/lyra-ui': minor
---

- Text entered into a server-rendered form control before its script arrives is no longer erased. Hydration keeps the text, caret and focus, and the component reports it like ordinary typing: value, `FormData`, validity, dirty state and the `input` event. This covers native text fields, checkboxes, ranges, selects and file pickers inside components. A different value the application assigned before the first update still wins.
- `lr-textarea`, `lr-chat-composer`, `lr-markdown-editor` and `lr-code-editor` show their value in the server-rendered text field when the page uses `lyraSsrElementRenderers`. The field was empty until hydration.
- `lr-segmented` and every other component whose data is a property show data assigned after the definition loads but before the first update. A first browser render that does not fit the server markup now renders on the client instead of leaving the element on its server markup.
- `lr-radio` and `lr-radio-button` render on the server, with the selection, size and disabled state of their `lr-radio-group`.
- `lr-progress-bar` renders and hydrates like `lr-progress-ring`. Its empty label row no longer takes 4px until hydration.
- `reservations.css` reserves the size of `lr-radio`, `lr-radio-button` and `lr-progress-bar`.
