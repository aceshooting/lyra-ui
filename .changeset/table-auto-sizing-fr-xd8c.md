---
'@aceshooting/lyra-ui': minor
---

`lr-table` honours `columns[].minWidth` in auto layout (through the header cell) and, for `editType: 'select'` columns, reserves room for the widest `editOptions` label with a hidden inert sizer so editing does not clip or shift the layout; `columns[].reserveEditWidth: false` opts out (fr_xd8cDQHRFsZLMeeOMtXpDg).
