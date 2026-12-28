---
"@aceshooting/lyra-ui": patch
---

- `lr-chat-viewport`: a transcript whose only row is a form with fields named `scrollToIndex` and `scrollContainer` is shown as an ordinary row. It was taken for a virtual list, and the viewport did not render.
- `lr-section-nav`: a link to a form focuses it and scrolls to it, also when a field of the form is named like a DOM member, such as `focus`.
- `lr-code-block` and `lr-code-block-core`: a block that is moved while the grammar of its language is replaced or removed follows the change. `lr-code-block-core` could stay on its loading skeleton. A `<template>` that is removed while `code` is set is no longer kept in memory.
