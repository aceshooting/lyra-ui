---
'@aceshooting/lyra-ui': patch
---

Properties that code sets before a component is defined are kept in more cases. They win over an empty `name` or `custom-error` attribute and over an attribute value that the component normalizes. Value views such as `valueAsDate`, `valueAsNumber`, `selectedRows` and `selectedOptions` are applied too, and no longer stop working afterwards. `lr-input` loads its keypad and mask when they were set early. `lr-radio-group` keeps its `value` over a `checked` radio that is parsed later. After hydration, `lr-audio-visualizer`, `lr-graph` and `lr-typing-indicator` update the role and name that the server generated and leave authored ones alone.
