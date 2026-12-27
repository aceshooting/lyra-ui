---
"@aceshooting/lyra-ui": patch
---

A page no longer freezes when a component works inside a `<form>` that has a control named `parentNode`, `parentElement` or `assignedSlot`.

Such a control hides the form's own property. Opening a modal overlay, an anchored popup or a context menu, selecting text, scrolling a row into view, and radio groups, toggle groups, options, trees, tabs and details with such a form in their content could loop for ever.

Controls named `children`, `inert`, `matches`, `hasAttribute`, `getAttribute`, `localName`, `shadowRoot`, `childNodes` or `querySelector` no longer cause errors either, in announcements, computed labels, keyboard handling and focus movement too: a modal overlay makes every other control of the form inert, and the form's controls stay reachable by keyboard.

- Server rendering: importing one component entry in Node also registers the elements it loads later in a browser. Before, for example `lr-agent-run` or `lr-table` alone rendered their inner elements empty, unless `ssr/all.js` was imported.
- The autoloader applies `optionalPeers` to the elements inside a component too: `lr-dashboard-grid` no longer loads `lr-markdown` when its peers are not allowed.
- A component first created in a document without a window, and then moved into a page, uses constructed stylesheets there. Its `<style>` elements stayed before, and a strict `style-src` policy blocked them.
- `updateComplete` waits for an inner element that starts to load after the component settled, and a failed load no longer causes an unhandled rejection.
- When one component's announcement callback throws, the other announcements of the same moment still report their result.
- On a page in regional English such as `lang="en-US"`, and inside shadow trees, a component no longer sets up a language observer before a translation is registered.
- Popups whose positioning code cannot load close instead of staying open and invisible, and open on the next use: `lr-model-select`, `lr-voice-picker`, `lr-citation-badge`, `lr-entity-chip`, `lr-tool-call-chip`, `lr-usage-badge`, `lr-app-rail-item` and `lr-popup`. `lr-popup` keeps `active`, which its owner controls.
- A field with `aria-describedby` no longer waits for a new download on every keystroke when the code for its description cannot load.
- `lr-tree`, `lr-file-tree`, `lr-mind-map`, `lr-json-viewer` and `lr-xml-viewer`: when the code for `treeSource` cannot load, they show and announce it with a retry button instead of staying in the loading state.
- `lr-json-viewer`, `lr-xml-viewer` and `lr-diff-view` render all rows when their virtual list cannot load. Before, the content stayed empty.
- A component whose inner element cannot be loaded announces it once. Before, that part stayed empty without a word.
- Server rendering: `lr-lite-chart` with `preparedData` and `lr-histogram-core` draw their marks on the server.

In a scoped registry, a data tree, an unknown or created option, default dashboard cells and toasts now use the elements of the scope. Before, `<lr-tree>` failed there with a `data` array. A scoped hierarchy source and a scoped searchable picker no longer register `<lr-virtual-list>` or `<lr-combobox>` for the page.

The autoloader, `allDefined()` and `diagnoseLyraHydration()` ignore SVG and MathML elements with the name of a component. `discover()` and `start()` of the autoloader give an empty list for the document of a removed frame; in Chromium they never finished. The events of the autoloader are instances of `LyraEvent` and of their event classes, such as `LyraAutoloadLoadedEvent`.

Published components no longer carry the selector code of their forced-colors rules or the development warnings of deprecated names. The first load of `lr-button`, `lr-input`, `lr-select` and `lr-combobox` is 0.5 to 0.7 KB smaller (gzip).

- `serialize()` works for a form that has a control named `ownerDocument`.
- Scrollable areas inside components become keyboard-reachable also when their `overflow` changes through an inherited token, a media or container query or a `::part()` rule.
- When the code that follows external labels could not be loaded, only a change that can matter for a label asks for it again, not every change of the page.
- Server rendering: `components/lr-agent-workspace-core.js` renders its messages, composer and panels on the server, like `components/lr-agent-workspace.js`.
- `lr-color-picker`, `lr-combobox`, `lr-locale-picker`, `lr-gantt` and `lr-heatmap` no longer carry English texts that they never show.

`createScopedRegistry()` accepts `LyraTreeItem` in TypeScript, and any subclass that overrides `emit()` with its own event names. Before, `lr-tree-item` was refused with a type error.
