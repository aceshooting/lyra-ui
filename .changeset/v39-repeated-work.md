---
"@aceshooting/lyra-ui": major
---

- **Breaking:** `lr-code-block`, `lr-code-block-core` (`highlights`), `lr-code-editor` (`diagnostics`), `lr-highlight-layer` (`items`) and `lr-drilldown-panel` (`path`, `types`) ignore an array they have already taken in. If you change such an array in place and assign it again, nothing renders: assign a new array instead. Most other collection properties already work this way.
- **Breaking:** changing `max-rows`, `max-columns` or `max-bytes` on `lr-csv-viewer`, `lr-spreadsheet-viewer` and `lr-dataset-viewer`, `max-contacts` on `lr-contact-viewer` or `max-events` on `lr-calendar-viewer` applies the limit to the file already loaded, with no new request. If you changed a limit to download the file again, assign a different `src` instead. A file that was refused as too large is still requested again.
- Popups are placed once per opening, and showing a placed popup no longer renders its component again. This covers select, combobox, tree select, date and time inputs, search query input, popover and tooltip.
- Charts draw once when they mount, after all the plugins they need have loaded. This lets the Chart.js entrance animation finish on `lr-chart`, its typed variants and `lr-histogram`.
- Menus, menu bars and labels read far fewer styles to find accessible names and visibility. The names are unchanged.
- Select, combobox, dropdown and chip group render once when they mount. A combobox does not render when its value is set to an equal list.
- Text fields do not render when `autocorrect` is set to the value it has. Viewers do not render for a resize that changes nothing visible, and a video without a panorama does not render for panorama state.
- An unchanged validation state is not handed to the browser again. A custom error that is already set on `lr-checkbox-group` does not render it again.
- `lr-image-viewer` no longer dispatches `lr-load` after it was removed from the document. It dispatches it once it is back in the document.
