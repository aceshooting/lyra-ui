# Upgrading from v38 to v39

## Upgrade order

Use this guide for Lyra UI 38.4.0 → v39. Pin the tested version and confirm that it is published before
you update production.

1. **Start from a clean working tree** with passing tests and current screenshots.
2. **Upgrade the Lyra packages together.** `lyra-ide`, `lyra-translations` and `lyra-cdn` have the version
   of `lyra-ui`. Releases of `lyra-gen`, `lyra-live` and `lyra-docs` made for v38 do not accept v39 as their
   peer, so take the new ones. See [Companion packages](#companion-packages).
3. **Run the [migration tool](#run-the-migration-tool)** and work through its reports.
4. **[Add missing imports](#import-inner-elements-yourself).** No build step reports them.
5. **Read the remaining sections** for the components you use. The tool does not find most of those changes.
6. **Typecheck, test and look at your screens**, also with reduced motion and on a touch screen.

## Run the migration tool

Put your own source directories in place of `src`:

```bash
npx --package @aceshooting/lyra-ui@39 lyra-ui-migrate --origin=lyra-v38 --diff src   # show the edits
npx --package @aceshooting/lyra-ui@39 lyra-ui-migrate --origin=lyra-v38 src          # write them
npx --package @aceshooting/lyra-ui@39 lyra-ui-migrate --origin=lyra-v38 --check src  # list what is left
```

The [migration reference](../migration.md#migrating-from-lyra-38-to-lyra-39---originlyra-v38) lists every
name. `--check` keeps failing until each reported place has a `lyra-migrate-reviewed` comment, which every report
spells out. Three things need your attention:

- **Renamed attributes and properties** such as `show-handle` keep working until 41.0.0. Removed events do
  not: an old listener is never called, so its `preventDefault()` silently stops protecting anything.
- **The tool keeps old defaults.** Where the attribute is missing it adds `streaming-render="plain"` (on Markdown
  and streaming text only if `streaming` is set), `links="off"`, `protocol="legacy"` or `appearance="filled-outlined"`. Remove what you do not need: the new
  defaults render Markdown while it streams, make safe document links usable through `lr-link-activate`,
  speak the public MCP Apps protocol and match the look of `lr-input`. If any scanned file reaches such an
  element through a variable, the tool adds nothing for that tag and reports `MAPPING_REVIEW_BLOCKED` at each
  place. Add the attribute there yourself if you want the earlier behavior.
- **It reports a few changes only where your code can notice them.** Reused rows of `lr-table` are reported
  where a file that uses it reads its `shadowRoot`, unmounted rows of a large `lr-tree` or `lr-file-tree` where
  you query `lr-tree-item` or print. A test helper that finds rows in another way is yours to check.
- **It does not add `without-images="false"`** to `lr-agent-workspace`, whose built-in messages no longer load
  images. Add it only if you trust the messages.

### Move your guards

The tool reports these listeners, but only you know what they protect. A cancelable event now ends in
`-request`, and the plain name reports what has happened.

```ts
// Before
dialog.addEventListener('lr-request-close', (event) => {
  if (event.detail.source === 'overlay' && hasChanges()) event.preventDefault();
});
// After
dialog.addEventListener('lr-close-request', (event) => {
  if (event.detail.reason === 'backdrop' && hasChanges()) event.preventDefault();
});
```

On `lr-dialog` and `lr-drawer`, `'keyboard'` is now `'escape'` and `'overlay'` is `'backdrop'`. `close()`,
`hide()` and `open = false` ask too, with the reason `'api'`. A guard that must let your own code close the
surface returns early for `'api'`. `preventDefault()` on `lr-hide` no longer keeps anything open.

| You veto | Before | After |
| --- | --- | --- |
| Closing a sheet, dialog, drawer or tool dialog | `lr-request-close` | `lr-close-request` |
| Closing a lightbox, alert or toast item | `lr-hide` | `lr-close-request` |
| Ending a tour | `lr-tour-end-request` | `lr-close-request` |
| A checkbox, switch, radio, toggle or chip | `lr-<name>-toggle-request`, `lr-radio-select-request` | `lr-change-request` |
| A tool approval | `lr-tool-approval-decide-request` | `lr-approval-decision-request` |
| Clearing `lr-action-bar` | `lr-clear` | `lr-clear-request` |
| Resolving a comment thread | `lr-thread-resolve` | `lr-thread-resolve-request` |
| A PDF annotation | `lr-annotation-create`, `-update`, `-delete` | the same names with `-request` |
| Zooming `lr-lite-chart` | `lr-zoom` | `lr-zoom-request` |
| Editing in `lr-gantt` or `lr-scheduler` | `lr-task-*`, `lr-event-*` | the same names with `-request` |

These related changes are easy to miss:

- A checkbox or toggle inside its group no longer asks by itself; the group sends one `lr-change-request`.
- On `lr-input`, writing `value` in an `lr-change-request` listener now cancels the change, even if you write
  the same value. To accept the change, do not write `value`.
- `lr-action-bar` fires `lr-show` before it opens and `lr-tour` now fires it too, and both can be canceled. Read
  `open` in `lr-after-show`, and check `event.target` in an `lr-show` listener for the whole page.
- An `lr-chip-group` that manages the selection stops the `lr-change` of its chips. Listen for the event of the group.
- Most copy buttons report a failure only as `lr-copy-error`, no longer also as `lr-error`.
- `lr-color-picker` and `lr-tree-select` close in spite of a canceled `lr-hide` when they are disabled or readonly, or when
  the popup cannot be placed.
- `lr-command-palette` closes when you remove it from the page, with the reason `'unmount'`. Set `open` again after you
  put it back.

### Convert stored page numbers

Every page now counts from 1. Convert numbers that you saved, and send `page - 1` to a back end that counts
from 0. `offset` in a grid request has not changed.

```ts
// lr-data-grid: a state saved by v38. Convert it once and mark it, since it has no version field.
grid.setState({ ...saved, page: saved.page + 1 });

// Providers of lr-graph, lr-thread-list, lr-knowledge-base and similar elements. Before:
query: ({ page, pageSize }) => load(page * pageSize, pageSize);
// After: `page` is gone and reading it throws
query: ({ pageNumber, pageSize }) => load((pageNumber - 1) * pageSize, pageSize);
```

## Import inner elements yourself

Many elements now load the elements inside them only when they need them. If your own markup uses such an
inner element without importing it, it stays empty and **no error appears**. List the missing imports:

```bash
npx lyra-ui check-usage --check-imports src
```

An import anywhere in the scanned files counts for all of them. If your application has several pages or loads parts
on demand, run the command for the files of each one.

For example, a page that got `<lr-badge>` through `lr-entity-card`:

```ts
// Before
import '@aceshooting/lyra-ui/components/lr-entity-card.js';
// After
import '@aceshooting/lyra-ui/components/lr-entity-card.js';
import '@aceshooting/lyra-ui/components/lr-badge.js';
```

You need no change if you use `all.js` or the autoloader, or if your markup uses only the outer element. In
the table, a name such as `badge` stands for `<lr-badge>`, imported from `components/lr-badge.js`.

| Entry you import | Import these too if your markup uses them |
| --- | --- |
| `lr-dialog`, `lr-drawer` | `icon-button` |
| `lr-bar-chart`, `lr-bubble-chart`, `lr-doughnut-chart`, `lr-histogram`, `lr-line-chart`, `lr-pie-chart`, `lr-polar-area-chart`, `lr-radar-chart`, `lr-scatter-chart` | `chart` |
| `lr-table` | `empty`, `spinner` |
| `lr-agent-run` | `empty`, `generation-metrics`, `task-list`, `usage-badge` |
| `lr-condition-builder` | `icon` |
| `lr-context-inspector` | `citation-badge`, `context-meter`, `copy-button`, `empty`, `export-button`, `icon-button`, `tooltip` |
| `lr-document-library` | `checkbox`, `chip`, `chip-group`, `empty`, `file-icon`, `spinner` |
| `lr-document-preview` | `pan-zoom` |
| `lr-drilldown-panel` | `breadcrumb`, `breadcrumb-item`, `button`, `empty`, `tab`, `tab-group`, `tab-panel` |
| `lr-entity-card` | `badge`, `button`, `chip`, `empty`, `result-field` |
| `lr-entity-dossier` | those of `lr-entity-card`, and `entity-card`, `neighbor-list`, `tab`, `tab-group`, `tab-panel` |
| `lr-eval-dataset` | `chip`, `chip-group`, `empty`, `spinner` |
| `lr-eval-result` | `empty`, `spinner` |
| `lr-flag`, `lr-graph`, `lr-locale-picker` | `skeleton` |
| `lr-flow-canvas` | `empty` |
| `lr-grounding-summary` | `badge`, `citation-badge`, `claim-evidence`, `empty` |
| `lr-knowledge-base` | `badge`, `button`, `dropdown`, `empty`, `menu`, `menu-item`, `spinner`, `stat` |
| `lr-knowledge-base-admin` | those of `lr-knowledge-base`, and `knowledge-base`, `table` |
| `lr-knowledge-graph-explorer` | `button`, `chip`, `popover`, `skeleton` |
| `lr-message-actions` | `copy-button`, `message-feedback`, `tooltip` |
| `lr-openapi-viewer` | `badge`, `code-block-core`, `empty`, `icon-button`, `json-schema-viewer`, `skeleton` |
| `lr-pdf-viewer` | `highlight-layer`, `virtual-list` |
| `lr-prompt-input` | `attachment-chip` |
| `lr-retrieval-results` | `checkbox`, `spinner` |
| `lr-retrieval-search` | `chip`, `chip-group`, `empty`, `segmented`, `spinner` |
| `lr-spreadsheet-viewer` | `tab`, `tab-group`, `tab-panel`, `virtual-list` |
| `lr-streaming-text` | `markdown` |
| `lr-streaming-text-core` | `markdown-core` |
| `lr-style-panel` | `button`, `option`, `segmented`, `select`, `slider`, `swatch-picker` |
| `lr-tool-param-form` | `number-input`, `option`, `select` |
| `lr-widget-renderer` | `badge`, `button`, `card`, `media-card`, `result-card`, `result-field`, `stat` |

A server render in Node registers these elements at once, so its output stays complete.

### Entries that load more or less

- `all.js` now also registers the charts, `lr-map`, `lr-graph`, `lr-knowledge-graph-explorer` and
  `lr-geojson-viewer`, about 163 KB (gzip) more. Delete their separate imports, or import single
  components to stay small. If you define one of these tags yourself, stop importing `all.js`.
- The loader modules of optional packages are closed, among them `markdown-loader`, `code-loader`,
  `graph-loader`, `map-loader` and `pptx-loader`, and so are functions such as `loadSheetJs()`. Import the
  package itself, or use the two helpers that remain, `preloadCharts()` and `preloadMarkdown()` (from the root entry):

  ```ts
  const xlsx = await import('xlsx'); // before: await loadSheetJs()
  import { preloadCharts } from '@aceshooting/lyra-ui/components/charts/chart/chart-preload.js';
  ```

## Code that looks inside elements

### Dialogs

`lr-dialog`, `lr-lightbox` and the three tool dialogs render their parts when they first open.
`lr-dialog` renders them at once with `with-label` or `with-footer`.

```ts
// Before: worked on a dialog that was never opened
const panel = dialog.shadowRoot.querySelector('[part~="panel"]');
// After
dialog.open = true;
await dialog.updateComplete;
const panel = dialog.shadowRoot.querySelector('[part~="panel"]');
```

- The close button of `lr-dialog` and `lr-drawer` is one native `<button>` with all the earlier part names.
  Rules for `close-button` and `close-button__button` now meet on the same element: keep one.
- While a modal surface is open, `overflow: hidden` is usually on `<body>` instead of `<html>`. Code that
  detects the lock should read both.

### Tables, trees and transcripts

- **`lr-table` reuses rows** that hold only native content, so a `<tr>` can show another record later. Ask
  `rowElement()` for a row instead of keeping one that you found, or set `without-row-reuse`.
- **`lr-tree` and `lr-file-tree` with more than 500 nodes** and **`lr-transcript-feed` with more than 200
  entries** keep only the rows near the visible area in the DOM. `querySelectorAll()` and printing see
  only those. Use event details, `selectedItems` or your own data; on the trees, `without-windowing` mounts
  every row.
- **`selectedRowKeys` and `expandedRowKeys` of `lr-table`** read as frozen arrays:

  ```ts
  table.selectedRowKeys.has(id);      // before
  table.selectedRowKeys.includes(id); // after
  ```

- **A shrinking selection is silent.** A new `selectionMode` or `maxSelected` on `lr-table` no longer fires
  `lr-selection-change`, and `multiple = false` on `lr-file-input` keeps the first file without an event. Read
  the property after you change it.
- **`lr-log-viewer` rows** are `<div>` elements. `aria-expanded` is on `[part="expand-button"]`.

### Arrays that you change in place

`highlights` of `lr-code-block`, `diagnostics` of `lr-code-editor`, and `path` and `types` of
`lr-drilldown-panel` ignore an array they already have:

```ts
editor.diagnostics.push(next); editor.diagnostics = editor.diagnostics; // before
editor.diagnostics = [...editor.diagnostics, next];                     // after
```

## Appearance

- **`lr-button`** is at least 24px wide, and 44px on touch screens. For the earlier width:

  ```css
  lr-button { --lr-button-min-inline-size: 0; }
  ```

- **`lr-combobox`**: a selected tag is as high as its remove button, 36px, or 44px on touch screens. Leave room
  for a taller field.
- **`lr-command-palette`, `lr-tour` and the popup of `lr-tree-select`** are translucent on pages without a Lyra
  theme stylesheet. Set `data-lr-surface="solid"` on the element or an ancestor to keep them opaque.
- **`lr-tour`**: padding, gap and scrolling of the step panel moved to a new part.

  ```css
  lr-tour::part(popover) { padding: 2rem; }         /* before */
  lr-tour::part(popover-content) { padding: 2rem; } /* after */
  ```

- **`lr-gauge`** with the neutral variant, and neutral highlights in **`lr-svg-viewer`** and
  **`lr-document-preview`**, are grey instead of the brand color. For the earlier look:

  ```css
  :root {
    --lr-gauge-neutral-fill: var(--lr-color-neutral);
    --lr-svg-viewer-highlight-neutral-color: var(--lr-color-neutral);
    --lr-document-preview-highlight-neutral-color: var(--lr-color-neutral);
  }
  ```

- **`lr-app-rail-item`**: while a current item is pressed, `--lr-app-rail-item-active-color` wins over
  `--lr-app-rail-item-current-color`.
- **`lr-data-grid`**: rows with a formatter are exactly as high as `--row-height`, one pixel less than before.
- **Selectors for old attribute names.** A property set from code reflects only the new name. Replace
  `lr-input[clearable]` with `lr-input[with-clear]`, and `lr-sheet[modal]` with `lr-sheet:not([non-modal])`.
- **More attributes in the DOM.** On charts, pickers and some viewers, options such as `loading`, `searchable` and
  `with-data-table` set from code now write their attribute. Update DOM snapshots, and check that a selector such as
  `lr-treemap[loading]` may match there too.
- **Reduced motion.** Shadow parts have no transition at all, so a `::part()` transition of your own does
  nothing and `transitionend` never fires. Do not wait for it:

  ```ts
  // Before
  panel.addEventListener('transitionend', finish);
  // After
  drawer.addEventListener('lr-after-hide', finish);
  ```

## Documents, links and images

- **`lr-openapi-viewer`**: links in descriptions fire the cancelable `lr-link-activate` instead of opening. Set
  `links="native"` to open them as before. Images in descriptions are not shown, and no option changes that.
- **`lr-document-viewer`**: in the output of your own renderer, only HTTP(S), `mailto:`, plain `#fragment` and
  same-origin `blob:` links with `download` work. HTTP(S) links fire `lr-link-activate`, also with `download`.
- **`lr-widget-renderer`**: images inside `markdown` nodes show their alternative text. Use an `image` node, or
  replace the `markdown` entry in a [registry of your own](../components/lr-widget-renderer.md).
- **`lr-spreadsheet-viewer`** shows its load error for `.xls` files that hold SYLK, DIF, RTF or dBASE data.
- **Changing a limit** such as `max-rows` on the CSV, spreadsheet, dataset, contact and calendar viewers no longer
  downloads the file again. To reload it, assign a different `src`.
- **`lr-map`**: `glyphs` and `font-faces` must be relative or HTTP(S) addresses. With `data:`, `blob:` or a custom
  scheme the labels stay blank, and a `dataLayers` entry with a `label` can keep the whole map from loading.

## Forms, text and data

- **`lr-tree-select multiple`**: `value` is an array of the whole selection instead of its first value.

  ```ts
  tree.value;    // before: 'a'
  tree.value[0]; // after: 'a', from ['a', 'b']
  ```

- **`lr-tool-param-form`**: a form reset restores the `value` of the first render, and only the schema's
  `required` list makes a field required.
- **`lr-number-input`, `lr-native-time-input` and `lr-recurrence-input`** ignore `type` and do not reflect it.
  Select them by tag name in CSS. `lr-recurrence-input` lost its keypad, mask and format members, and
  `instanceof LyraInput` is false for it and for `lr-number-input`.
- **`lr-known-date`** shows `hint` and `error-text` together with slotted content. Set one of the two. Its native `input`
  and `change` events no longer carry a `detail`: listen for `lr-input` and `lr-change`, or read `value`.
- **The slot `error-text`** of `lr-tree-select`, `lr-transfer-list`, `lr-key-value-input` and
  `lr-search-query-input` shows only while the slot `error` is empty. Put all error content into `error`.
- **`lr-transfer-list`** fires `input` before `lr-input`, and `change` before `lr-change`.
- **Message keys.** `lr-phone-input` reads `phoneInputInvalid` and `lr-date-time-input` reads
  `dateTimeInputInvalid`; an override of `valueInvalid` no longer reaches them.

  ```ts
  registerLyraLocale('fr', { valueInvalid: text });      // before
  registerLyraLocale('fr', { phoneInputInvalid: text }); // after
  ```

  The English texts are now "Enter a valid phone number." and "Enter a valid date and time."

- **Norwegian.** `no` and `nb` are one language tag. If you registered messages for both, merge them under `nb`;
  `createLocaleLoader()` throws when it gets both.
- **Regular expressions in `lr-log-viewer`** may hold one open-ended quantifier. Another pattern is searched as
  plain text, so check saved searches: `user=\w+ status=\d+` becomes `user=\w{1,40} status=\d+`.
- **`exportData('svg')`** of `lr-lite-chart` and `lr-data-view` returns a standalone document. The export code loads
  after the first render, so wait for it:

  ```ts
  await chart.updateComplete;
  chart.exportData('svg', { standalone: false }); // the markup that v38 returned
  ```

- **`selectLyraLook()`** always returns a promise of the style in effect, and rejects when the look cannot load:

  ```ts
  const change = await selectLyraLook('material'); if (change) save(change.style.look); // before
  try { save((await selectLyraLook('material')).look); } catch { showLoadError(); }     // after
  ```

- **TypeScript.** A sub-schema of `JsonSchemaNode` can be a boolean, and `min` and `max` of `lr-native-time-input`
  accept only strings. The unset `label` of `lr-file-input` is `''`, not `undefined`.
- **`lr-style-panel`** in an iframe or popup styles only that document and saves nothing.

## Companion packages

- **`@aceshooting/lyra-gen`**: `<lr-gen-view>` needs a `catalog`, and `lr-gen-error` reports failures only. Follow its
  [upgrade notes](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-gen/docs/compatibility.md#from-2x-to-3x).
- **`@aceshooting/lyra-3d`**: install `three` (`>=0.188.0 <1`) yourself unless you use only `graph-gl2`,
  `graph-layout` or `xr`. In `graph-gl2` the wheel zooms only with a `wheelZoom` callback, `setPins()` replaces
  the `pinned` field, the fields for edge labels and particles are gone (they never drew anything), and only the
  engine functions and `GraphGl2*` types are exported. A panorama camera must be a plain object. If your bundler
  stops at the missing `three` although you do not use it, mark it as external.

  ```ts
  createGraphGl2Engine();                               // before: the wheel zoomed
  createGraphGl2Engine({ wheelZoom: () => true });      // after
  ```

- **`@aceshooting/lyra-live`**: a handler that stores conversations needs to know who is asking, or it throws at
  startup. `<lr-live-chat>` uses `without-history`, `without-usage` and `with-metrics` in place of
  `hide-history`, `hide-usage` and `show-metrics`, and the old names do nothing.

  ```ts
  createLiveChatHandler({ store });                      // before
  createLiveChatHandler({ store, identify });            // after: each caller has a history
  createLiveChatHandler({ store, sharedHistory: true }); // after: all callers share one
  ```

  A tool with `requiresApproval` answers 403 on `POST /tools` until you pass `approveTool`, and
  `POST /history` is open to everyone only with `historyAppend: 'public'`. A connector `baseUrl` holds only
  the origin and path, and must be the final address, because redirects are refused. `lr-live-save` carries the
  complete dashboard; `element.liveView.exportDisplayedView()` returns what the reader sees.
- **The Rust server of `lyra-live`** refuses to start with `LYRA_LIVE_HISTORY` or `LYRA_LIVE_STATEFUL` until you accept
  one shared history. In your own host, return `true` from `identifies_callers()` or call `shared_history(true)`.

  ```bash
  LYRA_LIVE_HISTORY=memory                                # before
  LYRA_LIVE_HISTORY=memory LYRA_LIVE_SHARED_HISTORY=1     # after: all callers share one history
  ```

  With a password set, `POST /history` needs a signed-in session or `LYRA_LIVE_PUBLIC_HISTORY_APPEND=1`.
  `POST /logout` needs a JSON content type or the header `x-lyra-live: 1`. `LYRA_LIVE_ALLOWED_ORIGINS` also covers
  sign-in and wins over `LYRA_LIVE_LOGIN_ORIGIN`. In Rust code, `AnthropicConnector::base_url()` returns a `Result`,
  and your own `TranscriptStore` needs `exists()`.
- **`@aceshooting/lyra-ide`**: in `custom-elements.json`, read `rationale` and `graduationCriteria` from
  `maturityProfiles[element.maturity.profile]`.
- **`@aceshooting/lyra-docs`**: `<lr-docx-editor>` uses `readonly`; `read-only` still works, but a selector must name
  the new attribute. Links other than HTTP(S), `mailto:` and places in the document are inactive.
- **The guides in the package**: `llms/shared.md` is now an index with a link from each section to the guide in
  `llms/shared/` that holds the text. Old links and anchors still work. A tool that reads the text from this file
  must read `llms/shared/*.md`.
