---
'@aceshooting/lyra-ui': patch
---

A click on an external label no longer activates `<lr-button>` when a later listener, for example one on the document, cancels it. An unsupported `size` on a checkbox group leaves the size of each checkbox alone.

A searchable catalog picker in a scoped registry without `<lr-combobox>` names the missing element in `lr-load-error` and registers nothing on the page. The color picker follows the theme for `ButtonShadow` and for relative colors that contain a comment.
