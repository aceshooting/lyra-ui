---
"@aceshooting/lyra-ui": patch
---

A page no longer freezes when a component works inside a `<form>` that has a control named `parentNode`, `parentElement` or `assignedSlot`.

Such a control hides the form's own property. Opening a modal overlay, an anchored popup or a context menu, selecting text, scrolling a row into view, and radio groups, toggle groups, options, trees, tabs and details with such a form in their content could loop for ever.

Controls named `children`, `inert`, `matches`, `hasAttribute`, `getAttribute`, `localName`, `shadowRoot`, `childNodes`, `querySelector` or `previousElementSibling` no longer cause errors either, in announcements, computed labels, keyboard handling and focus movement too: a modal overlay makes every other control of the form inert, and the form's controls stay reachable by keyboard. Before, no Lyra component worked directly inside a form with a control named `shadowRoot`.

- `lr-flow-canvas` and `lr-knowledge-graph-explorer` show a message, with the part name `load-error`, when the code of an inner element cannot be loaded.
- In Node, most component entries also register the children they load on demand in a browser. For example, `lr-table` can render its pagination on the server without an extra import of `ssr/all.js`.
- The autoloader applies `optionalPeers` to the elements inside a component too: `lr-dashboard-grid` no longer loads `lr-markdown` when its peers are not allowed.
- A component first created in a document without a window, and then moved into a page, uses constructed stylesheets there. Its `<style>` elements stayed before, and a strict `style-src` policy blocked them.
- `updateComplete` waits for an inner element that starts to load after the component settled, and a failed load no longer causes an unhandled rejection.
- When one component's announcement callback throws, the other announcements of the same moment still report their result.
- On a page in regional English such as `lang="en-US"`, and inside shadow trees, a component no longer sets up a language observer before a translation is registered.
- Popups whose positioning code cannot load close instead of staying open and invisible, and open on the next use: `lr-model-select`, `lr-voice-picker`, `lr-citation-badge`, `lr-entity-chip`, `lr-tool-call-chip`, `lr-usage-badge`, `lr-app-rail-item` and `lr-popup`. `lr-popup` keeps `active`, which its owner controls.
- Fields load external description support on demand. They apply `aria-describedby` while it loads and recheck references on focus if loading fails.
- `lr-tree`, `lr-file-tree`, `lr-mind-map`, `lr-json-viewer` and `lr-xml-viewer`: when the code for `treeSource` cannot load, they show and announce it with a retry button instead of staying in the loading state.
- `lr-json-viewer`, `lr-xml-viewer` and `lr-diff-view` render all rows when their virtual list cannot load. Before, the content stayed empty.
- Components announce missing parts independently in each registry, including when details open. A notice disappears when its part loads or is no longer needed. Retry buttons follow the disabled state of their controls. You can retry loading the keypad in `lr-input`.
- Server rendering: `lr-lite-chart` with `preparedData` and `lr-histogram-core` draw their marks on the server.

In a scoped registry, a data tree, an unknown or created option, default dashboard cells and toasts now use the elements of the scope. Before, `<lr-tree>` failed there with a `data` array. A scoped hierarchy source and a scoped searchable picker no longer register `<lr-virtual-list>` or `<lr-combobox>` for the page.

The autoloader, `allDefined()` and `diagnoseLyraHydration()` ignore SVG and MathML elements with the name of a component. `discover()` and `start()` of the autoloader give an empty list for the document of a removed frame; in Chromium they never finished. The events of the autoloader are instances of `LyraEvent` and of their event classes, such as `LyraAutoloadLoadedEvent`.

The build prepares forced-colors selectors in advance. Production bundles can also omit the development warnings for deprecated names.

- `serialize()` works for a form that has a control named `ownerDocument`.
- Scrollable areas inside components become keyboard-reachable also when their `overflow` changes through an inherited token, a media or container query or a `::part()` rule.
- When the code that follows external labels could not be loaded, only a change that can matter for a label asks for it again, not every change of the page.
- Server rendering: `components/lr-agent-workspace-core.js` renders its messages, composer and panels on the server, like `components/lr-agent-workspace.js`.
- `lr-color-picker`, `lr-combobox`, `lr-locale-picker`, `lr-gantt` and `lr-heatmap` no longer carry English texts that they never show.
- A removed frame can be collected while external label support is loading or has failed.
- An element moved out of a removed iframe shows English messages that were registered in between.

`createScopedRegistry()` accepts `LyraTreeItem` in TypeScript, and any subclass that overrides `emit()` with its own event names. Before, `lr-tree-item` was refused with a type error. In a scope from `loadScopedRegistry()`, `createElement()` returns the type of the component, for example `LyraTree` for `lr-tree`, when your program includes that type; otherwise `LyraElement`, as before. If one variable holds elements of several tags, declare it as `LyraElement`.

In a scoped registry that lacks an element they load on demand, `lr-json-viewer`, `lr-xml-viewer`, `lr-diff-view`, `lr-message-parts`, `lr-attachment-trigger`, `lr-geojson-viewer`, `lr-pdf-viewer` and hierarchy sources no longer register it for the whole page, and no longer fail when the page defines it. They show their content without that part, or their load error; add the class to the registry to get it. A toast region created with `document.createElement()` works inside a root that has a scoped registry of its own.

- The menu of `lr-attachment-trigger` opens in another document, such as a same-origin frame.
- `lr-knowledge-base` loads row menus on demand and opens the last menu requested without waiting for status badges.
- `lr-prompt-input` with its own `controls` no longer requests the code of the built-in ones.
- `lr-code-editor` asks again for highlighting code that could not be loaded when the text changes, at most every two seconds. Before, only a new focus did.
- `lr-agent-question`: Accept works again for a question without fields when the form of an earlier question could not load. `updateComplete` of such a question no longer waits for the earlier form.
- A component in a scoped registry that lacks one of its inner elements says that the part could not be loaded, also when the page itself has or loads that element. Nothing is imported for the page.
- `lr-json-viewer`, `lr-calendar-viewer`, `lr-contact-viewer` and `lr-tab-group` no longer throw when they move to another document, such as a same-origin frame, before their first render.
- `lr-knowledge-graph-explorer`, `lr-tool-timeline`, `lr-eval-run` and `lr-phone-input` with `flags` take their parts from the scoped registry they are in and no longer register them for the whole page.
- Code that runs inside a frame no longer takes the registry of that frame for a working one after the frame was removed.
- A server-rendered field that the visitor changes while the page still loads code keeps the last change, also when that code cannot be loaded. A radio choice made before then also gives way to a newer choice of the application.
- A stylesheet that carries the Lyra tokens only inside `@media print`, another condition that does not hold, or a rule that does not style the page root, no longer keeps the tokens away from the screen. Before, such a page had no `--lr-*` tokens at all.
- A token stylesheet with a media query, such as `(min-width: 900px)`, applies as soon as the query matches, and the tokens that Lyra adds itself return when it stops to match. Before, they overrode the sheet until `adoptLyraTokens(document)` was called. This also holds when the media rule contains cascade layers or several rules, stands in another group, or comes from an `@import`.
- The same holds inside the shadow root of an application component: a token stylesheet with a media query there is checked again when the query changes, not only when the next component connects.
- When a token stylesheet loses its rules, or one from another origin is removed, Lyra adds its own tokens again as soon as the next component connects.
- In a scoped registry without `lr-tree-item`, `lr-tree` with `data` no longer throws, and shows its rows as soon as the registry defines the item. In a registry made with `new CustomElementRegistry()`, a component no longer creates the version of the page for an element that the registry lacks; development builds name that element once on the console.
- `lr-tree`: rows in the markup get their positions and a tab stop when `lr-tree-item` is defined after the tree. Before, the keyboard could not reach the tree until its next update.
- In a scoped registry, an undefined element that the application makes with `document.createElement()` and puts into an `lr-table` cell is not reported as a missing part of the table. A part that was made with the page's registry is loaded for the page when the scope has its class.
- An element that the page made and a component of a scoped registry shows in its first render keeps the definitions of the page, also in Firefox and Safari.
- In a scoped registry without the elements they load on demand, `lr-streaming-text` shows plain text, `lr-phone-input` works without flags, and `lr-tool-timeline`, `lr-eval-run` and `lr-knowledge-graph-explorer` show their load error. All use the elements as soon as the registry defines them.
- In a scoped registry, a component that is removed right after its first render and added again later still names a missing element on the console.
- The manifest and the editor data give `min` and `max` of `lr-native-time-input` as strings, like the published types and the guide.
