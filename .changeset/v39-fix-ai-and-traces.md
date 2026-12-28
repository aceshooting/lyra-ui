---
"@aceshooting/lyra-ui": patch
---

- `reduceAgentStream()` refuses a message, part or tool whose status is not a string with `invalid_stream_event`. Before, an object threw an error and a list with one valid name was accepted.
- `reduceAgentStream()` completes an interrupted message that has no `status`. Before, the stream went into the error state.
- `<lr-trace-tree>`: a long tree fills a tall viewport at once, and again when the viewport grows. Before, rows stayed blank until the next scroll.
- The autoloader no longer downloads a composed component that the application has registered already.
- `createTimeIndex()`: `nearestIndex` is right for intervals so long that the fraction rounds to one half.
- `<lr-spreadsheet-viewer>`: the names of highlighted cells follow when the message catalog of the current locale is replaced.
