---
"@aceshooting/lyra-ui": minor
---

`lr-highlight-layer` has a read-only property `itemsTruncated`. It is true when the last `items` assignment lost highlights or rectangles to a limit: 10,000 items, 1,000 rectangles in one item, or 50,000 values in total. The limits count positions before validation. An unreadable item also sets the flag.
