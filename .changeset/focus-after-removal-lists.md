---
"@aceshooting/lyra-ui": patch
"@aceshooting/lyra-gen": patch
---

`lr-tree`, `lr-task-list`, `lr-stepper`, `lr-neighbor-list`, `lr-knowledge-base-admin`, `lr-color-picker`, `lr-markdown-editor`, `lr-rich-text-editor` and the lyra-gen inspector keep keyboard focus when the focused row, step, button or panel goes away, also when several go at once. Focus moves to the next one left, else to the one before, else to the component. A closed tree branch hands it to its row. Focus you moved elsewhere stays there. In `lr-task-list`, the first row took over before; the tab stop a list starts with is unchanged.
