---
"@aceshooting/lyra-ui": patch
---

A page no longer freezes when a component works inside a `<form>` that has a control named `parentNode`, `parentElement` or `assignedSlot`.

Such a control hides the form's own property. Opening a modal overlay, an anchored popup or a context menu, selecting text, scrolling a row into view, and radio groups, toggle groups, options, trees, tabs and details with such a form in their content could loop for ever.

Controls named `children`, `inert`, `matches`, `hasAttribute`, `getAttribute`, `localName`, `shadowRoot`, `childNodes` or `querySelector` no longer cause errors either, in announcements, computed labels, keyboard handling and focus movement too: a modal overlay makes every other control of the form inert, and the form's controls stay reachable by keyboard.

- `lr-flow-canvas` and `lr-knowledge-graph-explorer` show a message, with the part name `load-error`, when the code of an inner element cannot be loaded.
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
- A field whose external description loads late, or not at all, has that description from its first focus on, and follows each change of `aria-describedby` at once, also while the code loads or the field is detached. A changed `ariaDescribedByElements` list is applied after a failed load.
- While that code is missing, a field also reads its external description again at each focus, so an id that moved to another element gives the text of that element.
- `lr-prompt-input`: a description that was added and removed again while the field was detached no longer stays on its text area after the field is attached.
- When the code that follows external labels could not be loaded, only a change that can matter for a label asks for it again, not every change of the page.
- Server rendering: `components/lr-agent-workspace-core.js` renders its messages, composer and panels on the server, like `components/lr-agent-workspace.js`.
- `lr-color-picker`, `lr-combobox`, `lr-locale-picker`, `lr-gantt` and `lr-heatmap` no longer carry English texts that they never show.
- The elements of a removed iframe no longer stay in memory when the page has loaded no translations.
- The elements of a removed iframe no longer stay in memory while a part of the base class or of the form controls has not loaded yet, or cannot be loaded.
- An element moved out of a removed iframe shows English messages that were registered in between.
- When one element fails on the first `setLyraLocale()` or `registerLyraLocale()`, the others still change their language. The call throws an `AggregateError`, as later calls do.

`createScopedRegistry()` accepts `LyraTreeItem` in TypeScript, and any subclass that overrides `emit()` with its own event names. Before, `lr-tree-item` was refused with a type error. In a scope from `loadScopedRegistry()`, `createElement()` returns the type of the component, for example `LyraTree` for `lr-tree`, when your program includes that type; otherwise `LyraElement`, as before. If one variable holds elements of several tags, declare it as `LyraElement`.

In a scoped registry that lacks an element they load on demand, `lr-json-viewer`, `lr-xml-viewer`, `lr-diff-view`, `lr-message-parts`, `lr-attachment-trigger`, `lr-spreadsheet-viewer`, `lr-geojson-viewer`, `lr-pdf-viewer` and hierarchy sources no longer register it for the whole page, and no longer fail when the page defines it. They show their content without that part, or their load error; add the class to the registry to get it. A toast region created with `document.createElement()` works inside a root that has a scoped registry of its own.

- `lr-spreadsheet-viewer` shows a workbook with several sheets when the page registered only `lr-tab` before, instead of loading for ever. For the same reason, the menu of `lr-attachment-trigger` opens in another document, such as a same-origin frame.
- `lr-input`, `lr-date-input`, `lr-date-picker` and `lr-rubric-form`: the retry button of a part that could not load is disabled together with the control.
- A message about a part that could not load goes when the part is not needed any more: `lr-rubric-form` without a category, `lr-map` without playback controls, `lr-agent-eval-dashboard` without its chart, `lr-eval-dataset` without search and tags, `lr-docx-viewer` and `lr-pdf-viewer` without a document, `lr-document-library` with another table, `lr-agent-run` with tasks of its own. `lr-agent-question` enables Accept again for a question without fields.
- `lr-knowledge-base`: a row menu that was clicked before its code arrived no longer opens over a menu that was clicked later, and no longer waits for the status badge.
- `lr-knowledge-graph-explorer` shows and announces that the details cannot open when their code cannot load. The next activation tries again. The message goes with the activation it belongs to. The new part is `load-error`.
- The message about an element that could not load shows only while that element is really missing. It goes when the page registers the element itself, when a slot replaces it (`lr-prompt-input` with its own `controls`) and when its view is left (`lr-data-view`). `lr-document-library` without tags now shows it for missing row checkboxes.
- A message about an element that could not load is announced also when a hidden one is missing too, and again for another element of the same component. The code is requested once per update, and no empty announcement region stays behind.
- `lr-prompt-input` with its own `controls` no longer requests the code of the built-in ones.
- `lr-markdown` no longer reports a selection of text that was replaced while its quote code failed to load.
- `lr-code-editor` asks again for highlighting code that could not be loaded when the text changes, at most every two seconds. Before, only a new focus did.
- `lr-agent-question`: Accept works again for a question without fields when the form of an earlier question could not load. `updateComplete` of such a question no longer waits for the earlier form.
- A component in a scoped registry that lacks one of its inner elements says that the part could not be loaded, also when the page itself has or loads that element. Nothing is imported for the page.
- `lr-json-viewer`, `lr-calendar-viewer`, `lr-contact-viewer` and `lr-tab-group` no longer throw when they move to another document, such as a same-origin frame, before their first render.
- `lr-input` with `keypad`: a mouse click on the retry button asks for the keypad once instead of twice, and a keypad that is switched on after the formatting code could not load asks for it and announces a failure.
- A message about an element that could not load is announced also when details open just before it.
- A part that could not load is requested once instead of twice when it fails, for example in `lr-document-viewer` and `lr-agent-run`.
- `lr-knowledge-graph-explorer`, `lr-tool-timeline`, `lr-eval-run` and `lr-phone-input` with `flags` take their parts from the scoped registry they are in and no longer register them for the whole page.
- Code that runs inside a frame no longer takes the registry of that frame for a working one after the frame was removed.
- A server-rendered field that the visitor changes while the page still loads code keeps the last change, also when that code cannot be loaded. For a select, checkbox or radio, an earlier choice could come back. A radio choice made before then also gives way to a newer choice of the application.
- A stylesheet that carries the Lyra tokens only inside `@media print`, another condition that does not hold, or a rule that does not style the page root, no longer keeps the tokens away from the screen. Before, such a page had no `--lr-*` tokens at all.
- A token stylesheet with a media query, such as `(min-width: 900px)`, applies as soon as the query matches, and the tokens that Lyra adds itself return when it stops to match. Before, they overrode the sheet until `adoptLyraTokens(document)` was called. This also holds when the media rule contains cascade layers or several rules, stands in another group, or comes from an `@import`.
- The same holds inside the shadow root of an application component: a token stylesheet with a media query there is checked again when the query changes, not only when the next component connects.
- When a token stylesheet loses its rules, or one from another origin is removed, Lyra adds its own tokens again as soon as the next component connects.
- `adoptLyraTokens(shadowRoot)` recognises a token stylesheet that the shadow root already has, and does not add a second one.
- In a scoped registry without `lr-tree-item`, `lr-tree` with `data` no longer throws, and shows its rows as soon as the registry defines the item. In a registry made with `new CustomElementRegistry()`, a component no longer creates the version of the page for an element that the registry lacks; development builds name that element once on the console.
- `lr-tree`: rows in the markup get their positions and a tab stop when `lr-tree-item` is defined after the tree. Before, the keyboard could not reach the tree until its next update.
- An element that a scoped registry lacks no longer keeps the page or another scope from announcing that the same element could not load.
- In a scoped registry, an undefined element that the application makes with `document.createElement()` and puts into an `lr-table` cell is not reported as a missing part of the table. A part that was made with the page's registry is loaded for the page when the scope has its class.
- An element that the page made and a component of a scoped registry shows in its first render keeps the definitions of the page, also in Firefox and Safari.
- In a scoped registry without the elements they load on demand, `lr-streaming-text` shows plain text, `lr-phone-input` works without flags, and `lr-tool-timeline`, `lr-eval-run` and `lr-knowledge-graph-explorer` show their load error; before, they rendered nothing. All use the elements as soon as the registry defines them.
- In a scoped registry, a component that is removed right after its first render and added again later still names a missing element on the console.
- On a server, `selectedItems` of `lr-tree` and `hasChildren` of `lr-tree-item` give an empty list and `false` for a new element again, instead of throwing. `lr-timeline` renders with the plain Lit renderer again.
- The manifest and the editor data give `min` and `max` of `lr-native-time-input` as strings, like the published types and the guide.
