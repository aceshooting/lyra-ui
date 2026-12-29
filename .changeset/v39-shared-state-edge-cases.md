---
"@aceshooting/lyra-ui": patch
---

- A dropped folder no longer takes a loose file of the same name with it when the browser reports more files than items. The browser has to return the file of an item for this; without it, a file of that name can still count as the folder.
- `FormErrorSummaryController` keeps its errors when a reset is canceled after another reset listener disconnected the controller. After a reset that is not canceled, `onChange` follows once the event is over.
