---
'@aceshooting/lyra-ui': patch
---

Staged keypads respect password visibility and keep passwords out of announcements. Revealing a secret in a key-value editor affects only that row. Rebinding up to 10,000 complete entries preserves form data, and the editor reports incomplete snapshots before submission.

Keypads count formatted input limits against the stored value. Duration and time fields revalidate unit and reset changes immediately, and time pickers offer seconds when the step grid requires them. Localized numbers keep invalid drafts through a language change.

Keypads and locale pickers handle presses inside closed shadow roots. Locale pickers refresh their language list on reconnect. Emoji pickers offer a retry after a failed language reload, respect newer focus moves, and keep keyboard navigation available after filtering or scrolling.
