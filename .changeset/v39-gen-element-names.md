---
"@aceshooting/lyra-gen": minor
---

Catalog roles can drive an element property under another name.

- lyra-gen: a catalog role can map a schema property to the element's own name with `elementProperties`; built-in roles including `bar-list`, `chat-composer`, `data-grid`, `gauge`, `sparkline`, `waterfall-chart`, `diagram-viewer`, `key-value-input` and `transfer-list` use it, so saved views keep their existing property names such as `selected`, `readOnly`, `maxLength`, `searchTerm`, `showThresholds` and `appearance`.
