---
"@aceshooting/lyra-ui": patch
---

Fix server rendering of native boolean properties. The server render serialized a property binding such as `selected`, `checked`, `open` or `readOnly` on a native element as `selected="false"`, a present attribute that turns the state on. The served page could show the wrong option, a checked box or an open disclosure before hydration, and kept attributes that a client render never writes. The server now emits the attribute only when the state is on, and hydration removes it where a client render would not have it. Affected components: a closed `lr-details` (served expanded), the free-text input of `lr-model-select` and `lr-voice-picker` (served read-only), the `lr-data-grid` selection checkboxes and page-size select, and the option selects of `lr-sequence-playback`, `lr-map` playback, `lr-recurrence-input` presets, `lr-permission-rules`, `lr-prompt-studio`, `lr-date-picker` dropdown captions and `lr-pagination`.
