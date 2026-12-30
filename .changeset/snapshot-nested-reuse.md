---
'@aceshooting/lyra-ui': patch
---

Appending a message to a long conversation is faster when you reuse the records returned by the component. Lyra can now keep unchanged nested records, though the first copy of a large nested collection can take a little longer. Records with dates or shared children now reach the same limits as newly copied data.
