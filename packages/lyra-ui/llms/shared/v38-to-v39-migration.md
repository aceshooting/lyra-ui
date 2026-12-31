# Upgrading from v38 to v39

## Upgrade order

Use this guide for Lyra UI 38.4.0 → v39. Pin the tested version and confirm that it is published before
you update production.

1. **Start from a clean working tree** with passing tests and current screenshots.
2. **Upgrade the Lyra packages together.** `lyra-ide`, `lyra-translations` and `lyra-cdn` have the version
   of `lyra-ui`. Releases of `lyra-gen`, `lyra-live` and `lyra-docs` made for v38 do not accept v39 as their
   peer, so take the new ones. If you use `lyra-3d`, take 3.x in the same step: v39 does not accept 2.x. See
   [Companion packages](#companion-packages).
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

The [migration reference](../migration.md#migrating-from-lyra-38-to-lyra-39---originlyra-v38) lists renamed
properties and removed types and modules, including ones this guide leaves out. Fix each warning or add the
`lyra-migrate-reviewed` comment shown in the report after reviewing that use. A `note` alone does not fail `--check`.

- **Renamed attributes and properties with aliases** such as `show-handle` keep working until 41.0.0. Removed events
  no longer call your listener, so its `preventDefault()` silently stops protecting anything. The tool keeps your
  variable when it expands a shorthand binding, for example `bind:selectedKey={selected}` on `lr-bar-list` in Svelte
  and `:selected-key="selectedId"` on `lr-waterfall-chart` in Vue.
- **The tool keeps old defaults.** It adds `streaming-render="plain"` on streaming `lr-markdown`, `lr-markdown-core`,
  `lr-streaming-text`, `lr-streaming-text-core`, `lr-message-parts` and `lr-agent-workspace`; `links="off"` on
  `lr-docx-viewer`, `lr-email-viewer` and `lr-html-viewer`; `protocol="legacy"` on `lr-mcp-app`; and
  `appearance="filled-outlined"` on `lr-native-time-input` where the corresponding attribute is missing. A script that
  sets `streaming` on an unknown element can cause the tool to add `streaming-render="plain"` across scanned files.
  Where a DOM alias or spread makes an edit unsafe, the tool reports `MAPPING_REVIEW_BLOCKED`. Add the old defaults
  there yourself if needed. Remove attributes to opt into the new defaults, which render Markdown while it streams,
  make safe document links usable through `lr-link-activate`, speak the public MCP Apps protocol and match the look of `lr-input`.
  `lr-message-parts` and `lr-agent-workspace` get `streaming-render="plain"` even without `streaming`. With the new default,
  `::part(streaming-tail)` appears only while the unfinished text cannot be shown as Markdown yet. To tell whether a
  stream is active, read `streaming`.
- **Check code that inspects rendered rows.** It flags reused `lr-table` rows
  where a file using the table reads its `shadowRoot`. It flags unmounted rows of a large `lr-tree` or `lr-file-tree`
  where you query `lr-tree-item` or print. Each such change to a component you use also gets one `note` line.
  Check observers, print styles and test helpers that find rows in other ways.
- **It only reports `<wa-dialog>`, `<wa-drawer>` and `<wa-lightbox>`** when you come from Web Awesome. Rename them by
  hand together with their `wa-hide` guards, which belong on `lr-close-request`. A listener that read
  `event.detail.source` finds only `reason` in `lr-hide`. Items such as `<wa-lightbox-item>` keep their name until you
  rename the parent. Then run the tool again.
- **It now also only reports `<wa-tag-input>`, `<wa-video-playlist>`, `<wa-mutation-observer>` and
  `<sl-mutation-observer>`.** Their arrays are frozen, or their event can report an empty selection. Each report
  says what to check before you rename the tag.
- **It does not add `without-images="false"`** to `lr-agent-workspace`, whose built-in messages no longer load
  images. Add it only if you trust the messages.

### Move your guards

The tool renames a listener only if just the name of the event changed, no other component sends that event, and the
code proves which element it is. It reports the others with file and line. The veto events in the table below now end in
`-request`. Other events, including `lr-show`, can still be canceled. For Gantt and scheduler edits and log exports,
only the request fires. There is no separate notification after the change.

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

If your `lr-request-close` guard blocked all user dismissals, check the reason when you move it. Otherwise it
also stops your own `close()` and buttons with `data-dialog="close"` or `data-drawer="close"` (reason `'close-action'`).

```ts
// Before
dialog.addEventListener('lr-request-close', (event) => {
  if (saving) event.preventDefault();
});
// After
dialog.addEventListener('lr-close-request', (event) => {
  const byUser = ['escape', 'backdrop', 'close-button', 'drag'].includes(event.detail.reason);
  if (byUser && saving) event.preventDefault();
});
```

In a test that dispatches this event itself, include a reason in `detail` and make the event cancelable:
`new CustomEvent('lr-close-request', { detail: { reason: 'escape' }, cancelable: true })`.

On `lr-dialog`, `lr-drawer` and `lr-sheet`, `'keyboard'` is now `'escape'` and `'overlay'` is `'backdrop'`. `close()`,
`hide()` and `open = false` ask too, with the reason `'api'`, or the text that you pass to `close()`. The check above lets
these pass, unless you call `close()` with one of its four names.

On a dialog, drawer or sheet, a v38 `lr-hide` guard also covered programmatic closes. Move that veto to
`lr-close-request` without adding the `byUser` check. If both `lr-request-close` and `lr-hide` kept a dialog
open while saving, one `if (saving) event.preventDefault()` in the new listener covers both.

On the three tool dialogs, move the listener to `lr-close-request` and read `detail.reason` in place of
`detail.source`. Their dismissal reason values are the same as in v38. `LyraSheetCloseSource` now accepts any text,
so give a table of sheet reasons a fallback.

`preventDefault()` on `lr-hide` no longer keeps a dialog, drawer, lightbox, sheet, alert or toast item
(`lr-toast-item`) open. The detail of
`lr-hide` is `{ reason }` there and on `lr-action-bar`; it was `{ source }` on the dialog, drawer and lightbox, and
null on the others.

| You veto | Before | After |
| --- | --- | --- |
| Closing a sheet, dialog, drawer or tool dialog | `lr-request-close` | `lr-close-request` |
| Closing a sheet, dialog, drawer, `lr-lightbox`, `lr-alert` or `lr-toast-item` | `lr-hide` | `lr-close-request` |
| Ending a tour | `lr-tour-end-request` | `lr-close-request` |
| `lr-checkbox`, `lr-checkbox-group`, `lr-switch`, `lr-toggle`, `lr-toggle-group` or `lr-chip` | `lr-<name>-toggle-request` | `lr-change-request` |
| `lr-radio` or `lr-radio-button` | `lr-radio-select-request` | `lr-change-request` |
| An approval in `lr-tool-timeline` or `lr-agent-workspace` | `lr-tool-approval-decide-request` | `lr-approval-decision-request` |
| An approval in `lr-eval-run` | `lr-example-tool-approval-decide-request` | `lr-approval-decision-request` |
| Clearing `lr-action-bar` | `lr-clear` | `lr-clear-request` |
| Resolving a comment thread | `lr-thread-resolve` | `lr-thread-resolve-request` |
| A PDF annotation | `lr-annotation-create`, `-update`, `-delete` | the same names with `-request` |
| Zooming `lr-lite-chart` | `lr-zoom` | `lr-zoom-request` |
| Moving the divider of `lr-split-panel` | `lr-resize-request` and `lr-reposition-request` | `lr-resize-request` only |
| Editing in `lr-gantt` | `lr-task-move`, `-resize`, `-progress` | the same names with `-request` |
| Editing in `lr-scheduler` | `lr-event-create`, `-move`, `-resize` | the same names with `-request` |
| The download of `lr-log-viewer` | `lr-log-export` | `lr-export-request` |

These related changes are easy to miss:

- `lr-task-select` and `lr-task-toggle` on `lr-gantt` and `lr-event-select` on `lr-scheduler` keep their names.
- `lr-event-move-request` preserves an event shorter than one slot. Use the supplied `start` and `end`
  when saving a move. If your application requires a full slot, validate the duration before accepting it.
- `lr-tool-approval-dialog` still sends `lr-approve-request` and `lr-deny-request`.
- A checkbox or toggle inside its group no longer asks by itself; the group sends one `lr-change-request`.
- On `lr-input`, `lr-number-input`, `lr-native-time-input` and `lr-recurrence-input`, writing `value` in an
  `lr-change-request` listener now cancels the change, even if you write the same value. To accept the change, do not write `value`.
- On `lr-checkbox`, `lr-switch`, `lr-toggle`, `lr-radio` and `lr-radio-button`, giving the option another `value` in an
  `lr-change-request` listener drops the choice. Wait for `lr-change` before you change it.
- On `lr-popover`, `lr-dropdown`, `lr-tooltip` and `lr-context-menu`, disabling the element in an `lr-show` listener stops
  it from opening. Disabling it in an `lr-hide` listener closes it even if you cancel the event.
- `lr-export-button` sends `lr-export-request` while its menu is still open, and the menu closes also when you cancel.
  Await `updateComplete` before you read `open`.
- In `lr-confirm-bar` and `lr-tool-approval-dialog`, Approve is disabled until the arguments are visible. Let your tests
  wait for them. Arguments that cannot be shown as text can never be approved.
- `lr-permission-grant`, `lr-agent-question` and `lr-change-review` render new buttons when the request, question or
  change is replaced. Focus on such a button moves to Deny, Decline or the file header
  once the new one can be answered. Query the buttons again after such an update.
- `lr-action-bar` fires `lr-show` before it opens and `lr-tour` now fires it too, and both can be canceled. Read
  `open` in `lr-after-show`, and check `event.target` in an `lr-show` listener for the whole page.
- An `lr-chip-group` that manages the selection stops the `lr-change` of its chips. Listen for the event of the group.
- Copy buttons inside other elements report a failure only as `lr-copy-error`, no longer also as `lr-error`.
  `lr-copy-button`, `lr-code-block` and `lr-code-block-core` still fire both. When the editing code of `lr-data-grid`
  cannot load, the grid fires `lr-editing-error` instead of `lr-error`.
  The type `LyraMessagePartsEventMap` lost its `lr-error` key too. Use `LyraMessagePartsEventMap['lr-copy-error']`,
  whose detail describes the failure instead of being null.
- `lr-prompt-input` no longer takes the events of fields that you slot into it for its own. They reach your listeners
  with the field as `event.target`, so check the target in an `lr-input`, `lr-change` or `lr-submit` listener.
- `lr-color-picker` and `lr-tree-select` close in spite of a canceled `lr-hide` when they are disabled or readonly, or when
  the popup cannot be placed.
- `lr-comment-thread` no longer resolves or reopens a thread when an `lr-thread-resolve-request` listener disables it, makes
  it readonly or, for Resolve, clears `allowResolve`. To show that you are saving, do that in `lr-thread-resolve`.
- `lr-hide` of `lr-command-palette` fires after the close: `open` is false and `query` is empty by then. Read `query`
  in `lr-close-request`.
- `lr-command-palette` closes when you remove it from the page, with the reason `'unmount'` (also added to
  `LyraCommandPaletteCloseReason`, so update exhaustive switches or lookup tables). Set `open` again after you
  put it back.
  A palette that you only move within the page in one step stays open.
- Removing an open `lr-tree-select` from the page now sends `lr-hide`, which cannot be canceled.

### Replace listeners that no longer fire

These events are gone, and a listener for the old name gets no call and no error:

| Element | Before | After |
| --- | --- | --- |
| Charts | `lr-point-activate` | `lr-datum-activate` |
| `lr-chip` | `lr-chip-change` | `lr-change` |
| `lr-dock-panel` | `lr-resize-input` | `lr-resize` |
| `lr-log-viewer` | `lr-log-copy` | `lr-copy` on success or `lr-copy-error` on failure |
| `lr-tool-call-chip` | `lr-tool-activate` | `lr-tool-call-chip-select` |
| `lr-tool-result-dialog` | `lr-after-maximize-change` | `lr-maximize-change` |
| `lr-tool-timeline` | `lr-tool-approval-open`, `-close` | `lr-approval-open`, `-close` |

An `lr-split-panel` inside the dock also fires `lr-resize`. Its detail has no `extent`. Check the target when
listening on a dock. In a shared `LyraResizeEvent` handler, narrow the detail with `'extent' in event.detail`.
Previously the dock skipped `lr-resize-input` if an `lr-resize` listener changed the extent, collapsed the dock,
disabled resizing or ended a drag. If saving depends on those listeners, run them first and check the resulting
state before saving.

```ts
import type { LyraDockPanelEventMap } from '@aceshooting/lyra-ui/components/lr-dock-panel.js';

const dock = document.querySelector('lr-dock-panel')!;
dock.addEventListener('lr-resize', (event: LyraDockPanelEventMap['lr-resize']) => {
  if (event.target === dock) save(event.detail.extent);
});
```
The type `LyraBoxPlotPointDetail` went with `lr-point-activate`: use
`LyraBoxPlotEventMap['lr-datum-activate']['detail']`, which is readonly and adds `kind: 'box'`.
`LyraLogCopyDetail` now describes a success only. Type the event of an `lr-copy-error` listener of `lr-log-viewer` as
`CustomEvent<LyraLogCopyErrorDetail>`, and a shared handler with both details.

These events have stopped in some cases:

- **`lr-filter-bar`** no longer relays bubbling `focus` and `blur` events from its controls. Listen for `focusin` and
  `focusout`, or capture native `focus` and `blur`.
- **`lr-prompt-studio`** no longer relays a `blur` and `focus` pair when moving between fields inside the studio.
  The relays still cover entering a field from outside and leaving a field for a place outside. If you saved
  field edits on `blur`, listen for `lr-change` and save the accepted `detail.messages` and `detail.variables`.
- **`lr-agent-workspace`, `lr-condition-builder`, `lr-graph-query-builder`, `lr-rubric-form` and `lr-style-panel`** no
  longer let out the `focus` and `blur` events of the elements inside them, and **`lr-retrieval-results`** those of its
  row checkboxes. Use `focusin` and `focusout` there too.
- **`lr-model-settings-panel`** keeps `lr-filter`, `lr-clear` and `lr-invalid` of its model picker inside, and
  **`lr-retrieval-results`** the `lr-invalid` of its row checkboxes. Use an `lr-model-select` of your own to observe them.
- **`lr-pagination`** fires `focus` and `blur` only when the focus enters or leaves the whole pager, no longer when it moves
  between its controls. To follow each move, listen for `focusin` on `pager.shadowRoot`.
- **`lr-eval-run`** keeps the open and close events of the approvals in its tool trace inside. In 38 a capture listener
  outside could still receive them.
- **`lr-country-picker`, `lr-currency-picker`, `lr-time-zone-picker`, `lr-unit-picker` and `lr-period-picker`** keep the
  `lr-change-request` of their inner control inside, and **`lr-checkbox-group` and `lr-toggle-group`** keep the `lr-change`
  of their options inside. A capture listener outside now receives only the outer element's event.
- **`lr-model-settings-panel`** corrects a `temperature` from your code without `lr-change`. Await `updateComplete` and read
  the property before you store it.
- **`lr-attachment-trigger` and `lr-file-input`** keep the `input` event of their hidden file picker inside. Listen for
  `lr-files`. `lr-file-input` still sends one `input` of its own for accepted files, so remove code that skips the first
  of two.
- **`lr-file-input`** keeps at most 10,000 files. The others are in `detail.rejected` with the reason `'maxFiles'`.
- **`lr-split-panel`**: when your `lr-resize` or `lr-reposition` listener moves the divider elsewhere, the panel neither
  stores that position nor sends `lr-resize-change` or `lr-reset`. Store it yourself.
- **`lr-otp-input`**: when your `input` or `lr-input` listener writes another code, the field sends no `lr-complete` and does
  not submit the form. Do both yourself.
- **`lr-heatmap`** with `matrixSource`: `toggleRowSelection()` and `toggleColumnSelection()` do nothing. Set
  `selectedCells` yourself.

These events carry other data:

| Event | Before | After |
| --- | --- | --- |
| `lr-cancel` of `lr-editable` | `detail.previousValue` | `detail.draft`, of the type `LyraEditableCancelDetail` |
| `lr-range-change` of `lr-scheduler` | `start` and `end` are ISO days, `end` is the last day | `start` and `end` are `Date` values and `end` is exclusive; `startDay` and `endDay` are ISO days with `endDay` also exclusive |
| `lr-change` of `lr-signature-pad` | null | `{ value }` |
| `lr-poll-due` of `lr-poll-status` | null for an automatic poll | `{ manual: false }` |
| `lr-load-error` of the country, currency, emoji, time zone and unit pickers | null | `{ error }` |

### Convert stored page numbers

Every page now counts from 1. Convert the numbers that you saved from `lr-data-grid` and from the source pages below, and
send the number minus 1 to a back end that counts from 0. On `lr-data-grid`, `page` now defaults to `1`, and `lr-activate`,
`lr-before-page-change`, `lr-page-change`, `lr-request` and `lr-data-error` report 1-based page numbers. `lr-table` and
`lr-pagination` already counted from 1: leave their numbers. In a grid request, `page` keeps its name and `offset` has not changed.

```ts
// lr-data-grid: getState() writes formatVersion since 39, so a state without it was saved by v38.
const old = saved.formatVersion === undefined && saved.page !== undefined;
grid.setState(old ? { ...saved, page: saved.page + 1 } : saved);
```

In a provider's `query` callback, replace `page * pageSize` with `(pageNumber - 1) * pageSize`. Reading the old
`page` request field throws. This example uses your existing `Row`, `Query` and `load(offset, limit)`.

```ts
import type { LyraPageSource } from '@aceshooting/lyra-ui/data-sources.js';

const query: LyraPageSource<Row, Query>['query'] = ({ pageNumber, pageSize }) =>
  load((pageNumber - 1) * pageSize, pageSize);
```

This applies to `lr-document-library`, `lr-eval-dataset`, `lr-eval-result`, `lr-flow-canvas`, `lr-graph`,
`lr-ingestion-queue`, `lr-knowledge-base`, `lr-knowledge-graph-explorer`, `lr-neighbor-list`, `lr-retrieval-results`,
`lr-test-results` and `lr-thread-list` (and to `dataSource` and `ingestionSource` on `lr-knowledge-base-admin`). On
those twelve elements, `sourcePage` (`source-page`) is `sourcePageNumber` (`source-page-number`), and the old name does
nothing. The source page events of `lr-thread-list` carry `{ pageNumber }` instead of `{ page }`.

Expansion keys of grouped rows in `expandedRowKeys` changed when the grouped value or column id contains `:` or `\`, or
when the value is a symbol. Drop such saved keys, or let the reader open those groups again; other keys still match.

## Import inner elements yourself

Many elements now load the elements inside them only when they need them. If your own markup uses such an
inner element without importing it, it stays empty and **no error appears**. List the missing imports:

```bash
npx --package @aceshooting/lyra-ui@39 lyra-ui check-usage --check-imports src
```

The same command reports removed events, properties and slots that templates still use, with their new names where
available. Use the migration tool for listeners added by scripts.

Always name the package as shown here: the bare npm name `lyra-ui` belongs to somebody else. In a workspace, run the
command in the package that depends on Lyra UI.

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

Loading inner elements later makes the first download smaller, but one that is always visible then arrives after extra
network requests. If you know that a page shows it, import it together with the outer element. For example,
`lr-entity-card` loads `lr-result-field`, `lr-badge`, `lr-chip`, `lr-button` and `lr-empty` only when needed, and
`lr-knowledge-base` loads `lr-badge`, `lr-stat`, `lr-dropdown` and `lr-button` only when needed.

With the autoloader, `optionalPeers` now also decides about inner elements. If you got `lr-markdown` through
`lr-dashboard-grid`, install `dompurify` and `marked` and name both in `optionalPeers`. `all.js` covers only the elements of
`lyra-ui`, not those of companions such as `lr-live-chat`.

| Entry you import | Import these too if your markup uses them |
| --- | --- |
| `lr-dialog`, `lr-drawer` | `icon-button` |
| `lr-bar-chart`, `lr-bubble-chart`, `lr-doughnut-chart`, `lr-histogram`, `lr-line-chart`, `lr-pie-chart`, `lr-polar-area-chart`, `lr-radar-chart`, `lr-scatter-chart` | `chart` |
| `lr-table` | `empty`, `spinner` |
| `lr-agent-run` | `empty`, `generation-metrics`, `task-list`, `usage-badge` |
| `lr-condition-builder` | `icon` |
| `lr-context-inspector` | `citation-badge`, `empty` |
| `lr-document-library` | `empty`, `spinner` |
| `lr-document-preview` | `pan-zoom` |
| `lr-drilldown-panel` | `breadcrumb`, `breadcrumb-item`, `button`, `empty`, `tab`, `tab-group`, `tab-panel` |
| `lr-entity-card` | `badge`, `button`, `chip`, `empty`, `result-field` |
| `lr-entity-dossier` | `badge`, `button`, `chip`, `result-field` |
| `lr-eval-dataset` | `chip`, `chip-group`, `empty`, `spinner` |
| `lr-eval-result` | `empty`, `spinner` |
| `lr-flag`, `lr-graph`, `lr-locale-picker` | `skeleton` |
| `lr-flow-canvas` | `empty` |
| `lr-grounding-summary` | `badge`, `citation-badge`, `claim-evidence`, `empty` |
| `lr-knowledge-base` | `badge`, `button`, `dropdown`, `empty`, `menu`, `menu-item`, `spinner`, `stat` |
| `lr-knowledge-base-admin` | `empty`, `spinner` |
| `lr-knowledge-graph-explorer` | `button`, `chip`, `popover`, `skeleton` |
| `lr-message-actions` | `copy-button`, `message-feedback`, `tooltip` |
| `lr-openapi-viewer` | `badge`, `code-block-core`, `empty`, `icon-button`, `json-schema-viewer`, `skeleton` |
| `lr-pdf-viewer` | `highlight-layer`, `virtual-list` |
| `lr-prompt-input` | `attachment-chip` |
| `lr-retrieval-results` | `checkbox`, `spinner` |
| `lr-retrieval-search` | `chip`, `chip-group`, `empty`, `spinner` |
| `lr-spreadsheet-viewer` | `tab`, `tab-group`, `tab-panel`, `virtual-list` |
| `lr-streaming-text` | `markdown` |
| `lr-streaming-text-core` | `markdown-core` |
| `lr-style-panel` | `button`, `option`, `segmented`, `select`, `slider`, `swatch-picker` |
| `lr-tool-param-form` | `number-input`, `option`, `select` |
| `lr-widget-renderer` | `badge`, `button`, `card`, `media-card`, `result-card`, `result-field`, `stat` |

In Node, most of these entries register the inner elements at once, so a server render stays complete. `lr-dialog`,
`lr-drawer`, the chart entries, `lr-condition-builder`, `lr-flag` and `lr-locale-picker` do not. Import the listed element
on the server too if your own markup uses it.

### Entries that load more or less

- `all.js` now also registers the charts, `lr-map`, `lr-graph`, `lr-knowledge-graph-explorer` and
  `lr-geojson-viewer`. It therefore loads more at first. Delete
  the separate imports of these elements, or import single components to stay small. If you define one of these tags yourself, stop importing `all.js`.
- If your bundler stops at a missing optional package, install or mark these eleven additional peers as external for `all.js`:
  `chart.js`, `chartjs-plugin-annotation`, `chartjs-plugin-datalabels`, `chartjs-plugin-zoom`,
  `@sgratzl/chartjs-chart-boxplot`, `d3-drag`, `d3-force`, `d3-selection`, `d3-zoom`, `maplibre-gl` and
  `@aceshooting/lyra-map`. Vite, esbuild and webpack build without them, although webpack may warn.
- `LYRA_SSR_SUPPORT_MATRIX.registrations.all` reads `'complete-inventory'` instead of `'root-included'`.
- **`createScopedRegistry()`**: when a Lyra component template needs an inner element that the registry lacks, the
  component renders without it and logs `console.error` once per missing name per scope. Add the class to the registry.
  Your own templates using `creationScope` still throw for missing elements.
  `toast()` of an `lr-alert` in such a registry needs `lr-toast` there, and `createDiagramFenceRenderer()` needs
  `lr-diagram-viewer`. Without them no toast appears and the diagram stays a code block.
- **`loadScopedRegistry()`**: `scope.createElement('lr-tree')` has the type of that component. Declare a variable that you reuse
  for several tags as `LyraElement`.
- The seven loader modules of optional packages are closed (`chart-core-loader`, `chart-feature-loader`,
  `markdown-loader`, `code-loader`, `graph-loader`, `map-loader` and `pptx-loader`), and so are functions such as
  `loadSheetJs()`. Import the
  package itself, or use the two helpers that remain, `preloadCharts()` and `preloadMarkdown()`. Both are available from the
  root entry. You can also import the chart helper directly, and the Markdown one from `components/lr-markdown.js` or,
  in an app that uses only the core element, from `components/lr-markdown-core.js`.

  ```ts
  import { preloadCharts } from '@aceshooting/lyra-ui/components/charts/chart/chart-preload.js';
  const xlsx = await import('xlsx'); // before: await loadSheetJs()
  ```

## Code that looks inside elements

### Dialogs

`lr-dialog`, `lr-drawer`, `lr-lightbox` and the three tool dialogs render their parts when they first open.
`lr-dialog` and `lr-drawer` render them at once with `with-label` or `with-footer`.

```ts
// Before: worked on a dialog that was never opened
const panel = dialog.shadowRoot?.querySelector('[part~="panel"]');
// After
dialog.open = true;
await dialog.updateComplete;
const panel = dialog.shadowRoot?.querySelector('[part~="panel"]');
```

- The menu of `lr-attachment-trigger` is rendered at its first opening too, so `::part(menu)` matches nothing and
  `querySelector('[part="menu"]')` returns null before.
- With `layout="launcher"`, `lr-style-panel` now also builds its accent and light/dark popups when they first open, as it
  already did with the design dialog. Open the popup before you look up its `lr-swatch-picker` or parts.
- The selects of `lr-style-panel` render only the chosen option until somebody uses them. A test or script opens a select
  before it reads the other options.
- The close button of `lr-dialog` and `lr-drawer` is one native `<button>` with all the earlier part names.
  Rules for `close-button` and `close-button__button` now meet on the same element: keep one.
- While a modal surface is open, `overflow: hidden` is usually on `<body>` instead of `<html>`. Code that
  detects the lock should read both.

- An inline `lr-responsive-panel` that closes with focus inside now returns focus to its opener, as the overlay does. To
  send it elsewhere, move focus before you close the panel. `LyraResponsivePanelShape` now also includes `'popover'`;
  update exhaustive switches or maps keyed by that type.
- **`lr-dropdown trigger="manual"`** no longer opens with ArrowDown or ArrowUp, just as it ignores clicks. To keep that:

  ```ts
  trigger.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    void dropdown.show();
  });
  ```

- **`lr-tab-group`** moves focus from the tab strip directly to the first tabbable control in the shown panel.
  The panel itself is a tab stop when it has no tabbable control. In a keyboard test of a panel with controls,
  expect the first control after one Tab from the tab strip.

- **Scrollable regions** get their `tabindex`, `role` and scroll edges up to one frame after `updateComplete`. Let tests wait
  for the attribute itself.

- **Generated chart descriptions** say "number of values 5" instead of "5 values". Update tests that compare the text.
- **`resolveLyraString(host, key)`** needs a real element as its host. A plain object with a `getAttribute` method no longer
  works, in tests either.

### Tables, trees and transcripts

- **`lr-claim-evidence`** shows the first 20 citations of an unselected claim and up to 500 of the selected claim. On an
  unselected claim with more than 20 citations, the user can show up to 500 with `::part(evidence-toggle)`; code that counts
  citations must read your own data.
- **`lr-table` reuses rows** that hold only native content, so a `<tr>` can show another record later. Ask
  `rowElement()` for a row instead of keeping one that you found, or set `without-row-reuse`.
- **`lr-tree` and `lr-file-tree` with more than 500 nodes** and **`lr-transcript-feed` with more than 200
  entries** keep only the rows near the visible area in the DOM. `querySelectorAll()` and printing see
  only those. Use event details, `selectedItems` or your own data; on the trees, `without-windowing` mounts
  every row.
  The 500 nodes count for data and file listings, not for tree items that you write yourself. In such a large tree:
  - rows are siblings, so a style or attribute on a branch does not reach the rows below it;
  - opening and closing is not animated;
  - a row outside the visible area sends its events from the tree: listen on the tree and read `event.detail.item`;
  - in an `lr-lazy-load` listener, check `item.loading` instead of `item.isConnected` before you apply the answer.
- **`lr-chat-viewport`** with a slotted `lr-virtual-list` opens at the first unread row when `unread-start-index` is set. Leave
  it unset to open at the end. While `follow` is off, rows with keys stay in place when older rows are loaded in front
  of them. Remove code that corrects `scrollTop` after such a load.
- **The rows of `lr-tree-select`** exist only while the popup is open.
- **`lr-notification-list` with more than 200 items** renders the first 200 and a "Show more" button that adds 200 at a time.
- **`selectedRowKeys` and `expandedRowKeys` of `lr-table`** read as frozen arrays:

  ```ts
  table.selectedRowKeys.has(id);      // before
  table.selectedRowKeys.includes(id); // after
  ```

- **A shrinking selection is silent.** A new `selectionMode` or `maxSelected` on `lr-table` no longer fires
  `lr-selection-change`. On `lr-file-input`, turning off both `multiple` and `directory` keeps only the first file
  without firing an event. Await `updateComplete` before reading `files`. If either option stays on, all files remain.
- **`lr-log-viewer` rows** are `<div>` elements. `aria-expanded` is on `[part="expand-button"]`.
- **`lr-rating`** no longer has `aria-required`, which a slider cannot carry. With `required`, its `aria-description` says so.

### Arrays that you change in place

`highlights` of `lr-code-block` and `lr-code-block-core`, `diagnostics` of `lr-code-editor`, `items` of
`lr-highlight-layer`, and `path` and `types` of `lr-drilldown-panel` ignore an array they already have:

```ts
diagnostics.push(next); editor.diagnostics = diagnostics;                      // before
diagnostics = [...diagnostics, next]; editor.diagnostics = diagnostics;        // after
```

## Appearance

- **Icons that were text characters** are now drawn, so they look the same with every font: the column menu of
  `lr-data-grid`, the arrows of `lr-calendar` and `lr-scheduler`, the drag handle of `lr-tree-item`, the arrow of
  `lr-transfer-manager`, the cancel button of `lr-subagent-panel`, the marks of `lr-test-results`, the arrows of
  `lr-neighbor-list`, the delete key of the number pad, the zoom buttons of `lr-zoomable-frame`, the plus and minus of
  `lr-openapi-viewer` and of rows from a `treeSource`, and the edit bar and developer tools of `lyra-gen`. `color` and `font-size`
  on their parts work as before; `font-family` and `font-weight` no longer change them. Their accessible names are the
  same, so a test that looked for a character should look for the name:

  ```ts
  // Before
  keys.find(key => key.textContent?.trim() === '⌫');
  // After
  keys.find(key => key.getAttribute('aria-label') === 'Backspace');
  ```

- **`lr-button`** with text is at least 24px wide, and 44px on touch screens. Circles, icon buttons and `appearance="link"` keep their size.
  For the earlier width:

  ```css
  lr-button { --lr-button-min-inline-size: 0; }
  ```

- **`lr-animation`**: an exit with "Up" or "Down" in its name, such as `fadeOutUp` or `slideOutDown`, now leaves in that
  direction. Before, it left the opposite way. To keep the earlier movement, swap the word: `fadeOutUp` becomes
  `fadeOutDown`. The names with a corner, such as `rotateOutUpLeft`, now turn around a bottom corner. For the turn that they
  made before, use `rotateIn` or `rotateOut`.
- **`lr-heatmap`**: with `row-label-width="auto"` or `col-label-height="auto"` and only blank labels, the space for the
  labels is gone. It was at least 60px wide or 20px high. Set a number to keep it.
- **`lr-segmented`** is a little wider: each segment keeps room for its bold label, so the control no longer changes its
  width with the selection. For narrower segments, set `--lr-segmented-selected-font-weight` to the weight of your other
  labels, such as `400`; the selected label is then not bold.
- **`lr-combobox`**: a selected tag is as high as its remove button, 36px, or 44px on touch screens. Leave room
  for a taller field.
- **`lr-chip`**: a toggleable or removable chip with an `--lr-chip-height` below `--lr-icon-button-size` keeps room for its
  full click area, so rows with `--lr-chip-height: 1.5rem` are 12px further apart, or 20px on touch screens. To keep dense rows for mouse
  users, lower both. The click area is then only as high as the chip:

  ```css
  @media (pointer: fine) {
    lr-chip { --lr-chip-height: 1.5rem; --lr-icon-button-size: 1.5rem; }
  }
  ```
- **`lr-command-palette`, `lr-tour` and the popup of `lr-tree-select`** are translucent on pages without a Lyra
  theme stylesheet. To keep them opaque, set `data-lr-surface="solid"` on the element itself, or call
  `setLyraStyle({ surface: 'solid' })` for the whole page. To use the attribute on an ancestor, load `theme.css`,
  `theme-core.css` or `surfaces/glass.css`.
- **`lr-step` and `lr-stepper`**: `--lr-stepper-marker-size`, `--lr-stepper-connector-*`, `--lr-stepper-step-gap` and
  `--lr-step-pulse-color` now override unprefixed names such as `--marker-size`.
  A child `<lr-step aria-hidden="true">` keeps its number but loses its button, including `::part(button)` and
  `:state(clickable)`. Remove `aria-hidden` for interactive steps. Use `hidden` to omit a step from the sequence.
- **`lr-time-strip`** draws `--lr-time-strip-segment-separator` only between two segments that touch. For a line after every
  segment:

  ```css
  lr-time-strip::part(segment) { border-inline-end: var(--lr-time-strip-segment-separator, none); }
  ```

- **`lr-budget-meter frame="plain"`** has no padding any more. To restore it:

  ```css
  lr-budget-meter[frame='plain']::part(base) { padding: var(--lr-space-s); }
  ```

- **`lr-tour`**: padding, gap and scrolling of the step panel moved to a new part.

  ```css
  lr-tour::part(popover) { padding: 2rem; }         /* before */
  lr-tour::part(popover-content) { padding: 2rem; } /* after */
  ```

- **`lr-stream-status` and `lr-message-parts`**: `::part(resume)` is only the button. For a margin or the place of the
  button in the row, use `::part(resume-host)`.
- **`lr-gauge`** with the neutral variant, and neutral highlights in **`lr-svg-viewer`** and
  **`lr-document-preview`**, are grey instead of the brand color. For the earlier look:

  ```css
  :root {
    --lr-gauge-neutral-fill: var(--lr-color-neutral);
    --lr-svg-viewer-highlight-neutral-color: var(--lr-color-neutral);
    --lr-document-preview-highlight-neutral-color: var(--lr-color-neutral);
  }
  ```

- **`lr-diff-view`** with `layout="split"` and a long diff in a limited height: every cell of a row now has the part
  `side`, so a border or padding for `::part(side)` appears in each row there. Before, such a diff had no `side`.
- **`lr-pdf-viewer`**: search marks are translucent and mixed from `--lr-color-warning`, no longer filled with
  `--lr-color-warning-quiet`. For other colors, set `--lr-pdf-viewer-search-match-bg` and
  `--lr-pdf-viewer-search-match-active-bg` to translucent ones, because the marks lie over the text.
- **`lr-app-rail-item`**: `--lr-app-rail-item-active-color` now defaults to `var(--lr-color-brand-on-quiet)` instead of
  `var(--lr-color-brand)`, and while a current item is pressed it wins over `--lr-app-rail-item-current-color`.
- **`surfaces/glass.css`**: no longer declares `--lr-focus-ring-width` or `--lr-focus-ring-offset` on
  `.lr-surface-chrome`; read or override `--lr-focus-ring` or the theme tokens instead.
- **`lr-data-grid`**: rows with a formatter are as high as `--row-height`, one pixel less than before. Content or a
  density that needs more space still makes a row higher.
- **`lr-rubric-form`**: the fields have the space of `--lr-space-l` between them again, so a long form is higher. Remove a
  margin that you added to replace it.
- **`lr-ingestion-queue`**: `--lr-ingestion-queue-max-height` no longer limits a virtualized list (more items than
  `virtualize-at`). Set the height of that one with
  `lr-ingestion-queue::part(list) { --lr-virtual-list-height: 20rem; }`.
- **`lr-graph-query-builder`**: `gap`, `display` and other layout rules for `::part(base)` no longer reach the fields. The
  space between two fields has no part of its own any more. A filter for relationship or
  node types is absent while there are neither options nor selected types.

  ```css
  lr-graph-query-builder::part(base) { gap: 2rem; }         /* before */
  lr-graph-query-builder::part(form-control) { gap: 2rem; } /* after: between label, fields and hint */
  ```

- **Selectors for old attribute names.** A property set from code reflects only the new name. Replace
  `lr-input[clearable]` with `lr-input[with-clear]`, and `lr-sheet[modal]` with `lr-sheet:not([non-modal])`. An old
  attribute in your markup stays there when the property changes, so do not test for it with `hasAttribute()`. Use one
  name per option: after `input.clearable = true; input.withClear = false` the button is now off, because the last write wins.
- **Default variants.** An unset `variant` reads and reflects `brand` on `lr-alert`, not `primary`, and `neutral` on
  `lr-menu-item` and `lr-dropdown-item`, not `default`. Change selectors, comparisons and `MenuItemVariant` values:

  ```css
  lr-menu-item[variant='default'] { font-weight: 600; } /* before */
  lr-menu-item[variant='neutral'] { font-weight: 600; } /* after */
  ```

- **`density` of `lr-image-editor`** is deprecated until 41.0.0: write `size="s"` for `compact` and `size="m"` for
  `default`, and use the type `LyraSize` in place of `LyraImageEditorDensity`.
- **`autoCorrect`**, a string, is deprecated until 41.0.0 on `lr-table`, `lr-data-grid`, `lr-eval-dataset`,
  `lr-prompt-studio`, `lr-tool-approval-dialog` and `lr-tool-select-dialog`. The new property `autocorrect` is a boolean:
  it reads `true` where `autoCorrect` reads `''`, and `false` where it reads `'off'`, the default of
  `lr-tool-approval-dialog`. The attribute stays the same:

  ```ts
  table.autoCorrect = 'off'; // before
  table.autocorrect = false; // after; null leaves it to the browser
  ```

- **`lr-sparkline`** with `fill-style="gradient"`: a `fill` on `::part(fill)` no longer changes the color, because the
  part is now a group around the area. Set the color token instead. A solid area still takes `fill`.

  ```css
  lr-sparkline::part(fill) { fill: teal; }                        /* before */
  lr-sparkline::part(fill) { --lr-sparkline-fill-color: teal; }   /* after */
  ```

- **Selected gemstones** in `lr-swatch-picker` shine once instead of all the time. To keep the loop, set
  `--lr-gemstone-selected-animation: lr-gemstone-selected-shine 1.8s infinite`.
- **More attributes in the DOM.** On charts, pickers and some viewers, options such as `loading`, `searchable` and
  `with-data-table` set from code now write their attribute. Update DOM snapshots, and check that a selector such as
  `lr-treemap[loading]` may match there too. `grid.hasNext = false` on `lr-data-grid` writes `has-next="false"`, which
  `[has-next]` matches: write `[has-next='false']` for the last page.
- **Reduced motion.** With the reduced-motion setting of the operating system, or with `data-lr-motion="reduce"` on
  the element itself, shadow parts have no transition at all. A `::part()` transition of your own then does
  nothing and `transitionend` never fires. Do not wait for it:

  ```ts
  // Before
  panel.addEventListener('transitionend', finish);
  // After
  drawer.addEventListener('lr-after-hide', finish);
  ```

  With `data-lr-motion="reduce"` on `<html>` or another ancestor, the transitions of the library end at once, but one
  of your own keeps its duration. Write it with a token to make it follow: `transition: transform var(--lr-transition-base)`.

## Documents, links and images

- **`lr-image-editor`** accepts up to 100,000 annotations. Longer lists now throw a `RangeError` and leave
  the current shapes in place. Check the list length before restoring a document. Keep the original
  document if it is too large to restore, since trimming the list could discard redactions.
- **`lr-document-viewer`** now types the model and audio/video payloads it already forwards through
  `lr-load`. In exhaustive TypeScript listeners, check for `null`, then for `'format' in detail`
  (models), `'kind' in detail` (audio/video), `'pageCount' in detail` (PDF), `'slideCount' in detail` (presentations) and
  `'cellCount' in detail` (notebooks).
- **`lr-openapi-viewer`**: links in descriptions fire the cancelable `lr-link-activate` instead of opening. Set
  `links="native"` to open them as before. Images in descriptions are not shown, and no option changes that.
  The parameters that your `operationFetcher` gets can also carry `schema`, `style` and `explode`. If you send them on whole, pick
  `name`, `location` and `value` to keep the earlier request.
- **`lr-document-viewer`**: in the output of your own renderer, only HTTP(S), `mailto:`, plain `#fragment` and
  same-origin `blob:` links with `download` work. HTTP(S) links fire `lr-link-activate`, also with `download`.
  With `links="off"`, `mailto:` links and `blob:` downloads do nothing either.
- **`lr-widget-renderer`**: images inside `markdown` nodes show their alternative text. Use an `image` node, or
  replace the `markdown` entry in a [registry of your own](../components/lr-widget-renderer.md).
- **`without-images`** blocks more. In `lr-markdown` and `lr-markdown-core` it also removes the sources of audio and video,
  and in `lr-message-parts` an image widget shows only its file name. The background image of a table goes too. Show media that you trust in an element of your own.
- **Formulas in Markdown.** After a number, or after a letter that has an upper and a lower case, `$` no longer starts a
  formula. Put a space before it: `Let$x$` becomes `Let $x$`.
- **`getOutline()` of `lr-pdf-viewer`** gives an empty list for an outline that cannot be read, where it rejected before.
  Show your fallback for an empty list too.
- **`lr-spreadsheet-viewer`** shows its load error for `.xls` files that hold SYLK, DIF, RTF or dBASE data.
- **Cell references in `lr-spreadsheet-viewer`** now use workbook coordinates when a file is loaded from `src`.
  Convert relative v38 references in `anchor`, `highlights` and `scrollToAnchor()` calls for sheets whose used range
  starts away from A1. For a table starting at C5, a v38 range of `A1:B2` becomes `C5:D6`. With `workbook` and
  `dataSource` input, A1 is still the first supplied cell.
- **`scrollToAnchor()` of `lr-csv-viewer`, `lr-dataset-viewer` and `lr-spreadsheet-viewer`** returns `false` for
  a pending jump if you replace its document. Assign the new file or data before calling `scrollToAnchor()` for it.
  A jump requested on an empty viewer can still wait for its first document.
- **`lr-email-viewer`**: `detail.blob.type` in `lr-attachment-open` is `application/octet-stream` for everything except raster
  images, audio and video. To choose a viewer or a file type, read `detail.attachment.mimeType`.
- **`lr-ebook-viewer`** shows the SVG pictures of a book from `data:` addresses. If your page has a Content Security
  Policy, allow `data:` in `img-src`. In the drawings of a book, movement, size and opacity still
  animate, but some other animations are left out. Write references to parts of a drawing plainly, as `url(#id)`.
- **`lr-pptx-viewer`** needs the optional package `dompurify` to show SVG pictures. Install it, or a placeholder
  appears in their place.
- **`lr-docx-viewer`** measures the converted document too, so a file that repeats large pictures or notes can now be too
  large to preview. It ignores a Mammoth style map stored in the file.
- **`lr-pdf-viewer`** leaves out images above 160,000,000 pixels and scales down those above 67,108,864. Offer
  the original file if your readers need such scans in full.
- **Changing a limit** such as `max-rows` on the CSV, spreadsheet, dataset, contact and calendar viewers no longer
  downloads a file again that was read to its end. To reload it, assign a different `src`.
- **`lr-animated-image`** loads again on every assignment of `src`, also of the same address. Assign it only when you want that.
- **`lr-map`**: `glyphs` and `font-faces` must be relative or HTTP(S) addresses. With `data:`, `blob:` or a custom
  scheme the labels stay blank, and a `dataLayers` entry with a `label` can keep the whole map from loading.

## Forms, text and data

- **A removed attribute gives the default.** After `removeAttribute()`, a property of the type `string` is its
  default again, no longer `null`. An optional property (`string | undefined`, such as `label` of
  `lr-app-rail`) reads `undefined`: replace `el.label === null` with `el.label === undefined`. To test
  for absence, write `!el.hasAttribute('label')` instead of
  `el.label === null`: `el.label === ''` is also true with `label=""`. Properties that
  also accept `null` keep reading `null`, such as `label` of `lr-avatar`; `label` of `lr-kanban` and `lr-pivot-table` reads `undefined`. So do `min`,
  `max` and `step` of `lr-input`, while a removed `step` of `lr-number-input` reads 1.
  Sizes follow the same rule: `width` and `height` of `lr-graph` and `lr-knowledge-graph-explorer`, `height` and `max-height`
  of `lr-mcp-app`, `gap` and `row-height` of `lr-dashboard-grid`, `thumb-width` of `lr-page-rail` and `rail-breakpoint` and
  `float-breakpoint` of `lr-multi-split`. A removed `gap` reads 8.
- **AG-UI message snapshots**: `AgUiStreamAdapter` gives `developer` messages the role `system`, no longer `assistant`. Tool
  messages are no longer in the list: read them from the `tool-call` part of the assistant message, in
  `part.invocation.result` or `.error`. If you filter by role or removed these messages yourself, update that code.
- **`click()` before the first render** of a connected, enabled component is applied once it has rendered; before, many components
  ignored it. Remove a second `click()` that you added to repeat the lost one, because both now count.
  A `click()` on a disabled `lr-tab` no longer sends a click event.
- **`lr-heatmap`**: `cellGapX`, `cellGapY` and `cellRadius` are `undefined` until you set them, instead of 1, 1 and 0, and
  removing the attribute unsets them. The painted sizes are the same. For arithmetic, write `heatmap.cellGapX ?? 1`.
- **`lr-command-palette`**: set `hotkey=""` to switch the shortcut off. Removing the attribute restores `mod+k`.
- **`lr-tree-select multiple`**: `value`, `defaultValue` and the `detail.value` of `lr-input` and `lr-change` are arrays of
  the whole selection instead of its first value.

  ```ts
  tree.value;           // before: 'a', or '' without a selection
  tree.value[0] ?? '';  // after, from ['a', 'b'] or []
  ```

  Assigning `defaultValue` now also replaces a `defaultValues` list that you set. Assign only `defaultValues` to keep it.

- **`lr-tool-param-form`**: a pattern with a named backreference (`\k<name>`) makes its field invalid, as `\1` did already: check such a rule yourself.
  A submission has at most 50,000 entries, defaults of the schema included; a larger one shows an error and is not sent.
  If a field named `a.b` stands beside a field `b` inside `a`, `errors['a.b']` belongs to the first and
  `errors['["a","b"]']` to the second.
- **`lr-number-input`, `lr-native-time-input` and `lr-recurrence-input`** ignore `type` and do not reflect it.
  Select them by tag name in CSS. For password reveal, use `<lr-input type="password" password-toggle>`.
  The `show-password-icon` and `hide-password-icon` slots and the `password-toggle` and `password-toggle-button` parts
  now belong to that input alone. `lr-number-input` keeps `keypad` and `noSpinButtons`, but lost `keypadCommit`, `mask`, `formatValue`
  and `parseValue`. `lr-recurrence-input` lost its keypad, mask and format members, `no-spin-buttons` (`without-spin-buttons` stays) and
  `--lr-keypad-key-min-size`: drop that property from its typed theme map, keep it for `lr-input` and `lr-number-input`.
  `instanceof LyraInput` is false for it and for `lr-number-input`, and `LyraNumberInput.validators` has the type
  `LyraFormValidator<LyraNumberInput>[]`. Delete rules for the parts `password-toggle` and `password-toggle-button` of all
  three, and for `keypad`, `keypad-key` and `keypad-output` of `lr-recurrence-input`.
- **`lr-known-date`** shows `hint` and `error-text` together with slotted content. Set one of the two. Its native `input`
  and `change` events no longer carry a `detail`: listen for `lr-input` and `lr-change`, or read `value`.
- **The slot `error-text`** of `lr-tree-select`, `lr-transfer-list`, `lr-key-value-input` and
  `lr-search-query-input` shows only while the slot `error` is empty. Put all error content into `error`.
- **`lr-transfer-list`** fires `input` before `lr-input`, and `change` before `lr-change`.
- **`lr-input` and `lr-recurrence-input`**: the clear button sends `lr-change-request` before `input` and `lr-input`, no longer after them.
- **`defaultValue` in the `filters` of `lr-filter-bar`** must fit the filter: a string array for `checkbox-menu` and for a
  `combobox` with `multiple`, a string for `text`, `select`, `date`, `date-range` and other `combobox` filters. `chip` and
  `custom` also take booleans and string arrays. Another shape is a type error and is ignored:

  ```ts
  { type: 'text', filterId: 'q', label: 'Query', defaultValue: ['x'] } // before
  { type: 'text', filterId: 'q', label: 'Query', defaultValue: 'x' }   // after
  ```

  `LyraFilterBarComboboxDefinition` is now a union. To add fields, use an intersection such as
  `type Tagged = LyraFilterBarComboboxDefinition & { tag: string }` in place of extending or merging
  the old interface. If `multiple` is a boolean variable, omit the default or branch on the flag and
  supply the matching pair of `multiple` and `defaultValue`.

- **`computeMasonryLayout()`** reads own data fields of a plain object. For a class instance or getters,
  pass a new object that names all eight: `containerWidth`, `columns`, `minColumnWidth`, `columnGap`, `rowGap`, `packing`,
  `itemHeights` and `rtl`. A spread leaves the getters of a class out.
  It stops at the 10,000th missing entry of `itemHeights`, so write `0` for empty places.
- **`lr-random-content`**: `randomize()` and `lr-content-change` list the items in the order they are shown. Before, a
  sequence that wrapped listed the last item first, and a random selection had a random order.
- **`lr-data-grid`** refuses a paste of more than 1,000,000 characters or 100,000 cells as a whole, with a message. Before,
  it pasted a part.
- **Setting `debounce` to 0 or removing the attribute** cancels a pending `lr-input-settled` on `lr-input`,
  `lr-number-input`, `lr-native-time-input`, `lr-recurrence-input` and `lr-textarea`.
- **English default texts** changed in several places: count texts put the number after a label (for example
  "Pending approvals: 1" instead of "1 pending approvals"), `colorPickerHueValue` reads `"{hue}°"` instead of
  `"{hue} degrees"`, `resizeValuePixels` reads `"{value} px"` instead of `"{value} pixels"`, and
  `policySummaryNeedsReviewCount` reads `"{count} to review"` instead of `"{count} needs review"`. Update tests that
  compare exact text.
- **Message keys.** `lr-phone-input` reads `phoneInputInvalid` and `lr-date-time-input` reads
  `dateTimeInputInvalid`; an override of `valueInvalid` no longer reaches them.

  ```ts
  registerLyraLocale('fr', { valueInvalid: text });      // before
  registerLyraLocale('fr', { phoneInputInvalid: text }); // after
  ```

  The English texts are now "Enter a valid phone number." and "Enter a valid date and time."

  In `lr-json-schema-viewer`, the note about keywords that are not shown reads `schemaViewerOmittedKeywords`, with
  `{names}`, no longer `schemaViewerIssueInfo`. That key stays for other notes.

- **Norwegian.** `no` and `nb` are one language tag. If you registered messages for both, merge them under `nb`;
  `createLocaleLoader()` throws when it gets both.
- **`lr-pivot-table`** no longer reads plain values that a record inherits, for example from `Object.create(defaults)`.
  Copy them into the record, or set an `accessor` on the field. Getters of a class are still read.
  A very large table can leave out its last measures and says so. Split the measures across several tables to see all.
- **Regular expressions in `lr-log-viewer`** may hold one open-ended quantifier. Another pattern is searched as
  plain text, so check saved searches: `user=\w+ status=\d+` becomes `user=\w{1,40} status=\d+`.
  Some bounded patterns and slow searches are searched as plain text too: look for the invalid-pattern notice.
- **`exportData('svg')`** on `lr-lite-chart` and the bar and pie views of `lr-data-view` now returns a standalone
  document. Standalone SVG and the chart's PNG export return `''` until the plot and its export code are ready.
  Supply the data and make the chart visible on the page before waiting for its update.

  ```ts
  await chart.updateComplete;
  chart.exportData('svg');                        // a standalone document
  chart.exportData('svg', { standalone: false }); // the markup that v38 returned
  chart.exportData('png');
  ```

  For `lr-data-view`, wait for the inner chart separately.

  ```ts
  import type { LyraLiteChart } from '@aceshooting/lyra-ui/components/lr-lite-chart.js';

  await dataView.updateComplete;
  const plot = dataView.shadowRoot?.querySelector<LyraLiteChart>('lr-lite-chart[part="chart"]');
  if (plot) {
    await plot.updateComplete;
    dataView.exportData('svg');
  }
  ```

- **To skip the entrance animation** that v38 sometimes cut short, set `without-animation` on `lr-chart`, its typed
  variants such as `lr-bar-chart`, or `lr-histogram` with the Chart.js renderer.
- **`preparedData` of `lr-chart`** and the typed charts: while the code for new data loads, the CSV has no rows of the old data
  and `exportData('png')` returns `''`. Export the old chart before you assign, and handle a rejected `snapshotPng()`.
- **Arrow keys on a canvas `lr-lite-chart`.** With several series, ArrowUp and ArrowDown now move between the series
  instead of the categories. Use ArrowLeft and ArrowRight for the categories, also in your tests and help texts.
- **`--lr-chart-3d-control-hover-bg`** now also paints the selected row of `lr-chart-3d` under the pointer. If you set
  it, choose a color on which `--lr-chart-3d-selected-color` stays readable.

- **`selectLyraLook()`** always returns a promise of the style in effect, and rejects when the look cannot load:

  ```ts
  const change = await selectLyraLook('material'); if (change) save(change.style.look); // before
  try { save((await selectLyraLook('material')).look); } catch { showLoadError(); }     // after
  ```

  When a newer choice replaces yours while it loads, the promise does not reject. It returns the style in effect, whose
  `look` can differ from the one that you asked for.

- **Types of `lr-filter-bar`.** `filters` reads as a readonly array of definitions, no longer as your tuple, because
  invalid and repeated definitions are left out. Find one by its id and handle its absence. The value of a `combobox` whose
  `multiple` is a `boolean` variable is `string | readonly string[]`.
  A helper whose `type` is a variable, such as `'combobox' | 'select'`, no longer matches one definition. Give each type its
  own object: `{ ...(type === 'combobox' ? { type } : { type }), filterId, label, options }`.

  ```ts
  bar.filters[0].label;                                   // before
  bar.filters.find((f) => f.filterId === 'q')?.label;     // after
  if (typeof value.tags === 'string') { /* one value */ } // narrow a dynamic combobox
  ```

- **TypeScript.** A sub-schema of `JsonSchemaNode` can be a boolean, and `min` and `max` of `lr-native-time-input`
  accept only strings. `label` and `hint` of `lr-file-input` accept only strings. An unset `label` now reads `''` instead
  of `undefined`. Removing either attribute restores `''`. `appearance` of `lr-callout` reads `undefined` while it
  is unset, now also in its type: add a default or a check where you read it.
- **`LANGUAGE_TO_COUNTRY[tag]`** can be `undefined`, as it is for a language without an entry: use
  `languageToCountry(tag)` or test the value.
  From the package root and `components/media/flag/language-map.js`, `localeNativeName` is now `languageNativeName`. `locale-names.js` keeps its
  own `localeNativeName`.
- **`lr-kanban`** has at most 10,000 cells (columns times lanes). With more, it shows the leading lanes that fit, says so
  in the `limit` part, and moves no card: split such a board, or pass only the lanes that the user looks at.
- **`lr-knowledge-graph-explorer`** disables pinning once 10,000 nodes are pinned, and **`lr-graph-query-builder`** disables
  its type picker once a query holds 500 types. To add more, unpin a node or remove a type first.
- **`page` and `offset` of `lr-pagination`.** `page` wins when you assign both in one step, now also when it keeps its
  value or is `1` before the first render. To page by `offset`, assign only `offset`.
- **`lr-files` of `lr-drop-zone`.** `target` is `EventTarget | null`, because a file control inside the zone can be the
  source: read `event.currentTarget` in the listener, or keep a reference to the zone.
- **Events that you construct in TypeScript** need `query` in their detail beside the old name:

  ```ts
  new LyraFilterEvent({ value: text });              // before
  new LyraFilterEvent({ query: text, value: text }); // after
  ```

  The same holds for `lr-search-change` of `lr-data-grid` and `lr-filter-change` of `lr-table`,
  `lr-document-library` and `lr-log-viewer`, also for a test fixture of the type `LyraLogFilterChangeDetail`. It holds too
  for `lr-query-change` of `lr-document-library`, `lr-query-change` and `lr-filter-change` of `lr-thread-list`, `lr-search` of
  `lr-search-query-input` and a `DataGridRequest`. These need a second field with the same value: `selectedKey` beside `selected`
  (`lr-selection-change` of `lr-bar-list`), `name` beside `tabId` (`lr-tab-show` of `lr-entity-dossier`) and `value` beside
  `activeTab` (`lr-tab-change` of `lr-knowledge-base-admin`). Listeners need no change.
- **Subclasses.** Many properties that were accessors in the type declarations are now fields, so a subclass that
  overrides one with `get` and `set` fails with TS2610 or TS2611. Move the code of the setter to `updated()`:

  ```ts
  override set variant(value) { super.variant = value; this.track(value); }                        // before
  override updated(changed: PropertyValues) {                                                      // after
    super.updated(changed);
    if (changed.has('variant')) this.track(this.variant);
  }
  ```

  On `LyraElement`, the protected helpers `beginAbortableLoad()`, `endAbortableLoad()`, `resumeInterruptedLoad()` and
  `effectiveIntlLocale` are deprecated and stay at least until 41.0.0; see the [migration reference](../migration.md#migrating-from-lyra-38-to-lyra-39---originlyra-v38)
  for their replacements.

- **`createLyraEvent('lr-table', …)`** and other code that builds these events must pass the new detail fields:
  `lr-column-resize` needs `columnId` (the same value as `columnKey`) and `finished` (`true` for the final width,
  `false` during a drag), `lr-column-resize-request` needs `columnId`, and `lr-cell-edit` needs `rowKey` and `columnId`.
  On `lr-data-grid`, `lr-sort-request` and `lr-sort-change` need `phase` (`'request'` or `'commit'`), `sortKey` and `sortDir` beside
  `sort`, taken from its first entry or `''` and `'asc'`, and `lr-row-expand-request`, `lr-row-expand` and `lr-row-collapse`
  (`DataGridRowDetail`) need `rowKey` beside `key`. Each change of a cell edit needs `columnKey`, equal to `columnId`.
- **`lr-style-panel`** in an iframe or popup styles only that document and saves nothing.
- **`FormErrorSummaryController`** calls `onChange` for a reset only when no listener can cancel it any more: just after
  `form.reset()` returns, no longer inside the call. If you need the result in the same step, read `controller.errors`.

## Companion packages

- **`@aceshooting/lyra-gen`**: `<lr-gen-view>` needs a `catalog`, and `lr-gen-error` reports failures only.
  `exportSnapshot()` is `exportDisplayedView()`, also in your own objects that you pass to `exportViewData()`. Follow its
  [upgrade notes](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-gen/docs/compatibility.md#from-2x-to-3x).
  `lr-gen-devtools` keeps the newest 100,000 events at most, whatever `logCapacity` says.
- **`@aceshooting/lyra-3d`**: install `three` (`>=0.188.0 <1`) yourself unless you use only `graph-gl2`,
  `graph-layout` or `xr`. In `graph-gl2` the wheel zooms only with a `wheelZoom` callback, `setPins()` replaces
  the `pinned` field, the fields for edge labels and particles are gone (they never drew anything), and only the
  engine functions and `GraphGl2*` types are exported. Remove every entry of `options` except `seed`. `labels` needs
  one string per node (`''` for none) and at most 4,194,304 UTF-16 code units in total; each label shows its first 256.
  `nodeMeshes` is refused. Curved edges of `graph-gl2` now bend as documented, four times as far as before; divide
  `edgeCurvatures` by 4 to keep a similar bow. For force layout or custom meshes use `@aceshooting/lyra-3d/graph`. A panorama camera must be a plain object. If your bundler
  stops at the missing `three` although you do not use it, mark it as external.

  ```ts
  createGraphGl2Engine();                               // before: the wheel zoomed
  createGraphGl2Engine({ wheelZoom: () => true });      // after
  ```

  Where the wheel zooms a 3D view, it now zooms towards the pointer, not the centre. This covers `lr-graph` in 3D too.
  For the old behaviour in `createLyra3dViewport()` and `createGraphGl2Engine()`, pass `zoomAnchor: 'center'`.

- **`@aceshooting/lyra-flags`**: `lr-flag` works with version 3 and 4. In 4 the flag tables are typed as readonly, and a
  lookup can be `undefined`. Copy a table before you edit it, and use `flagUrl()` where a code has no asset of its own.
  `@aceshooting/lyra-flags/flags/*` now serves only `.svg` and `.webp` files; import modules from the documented entries.
- **`@aceshooting/lyra-live`**: update both markup and property assignments on `<lr-live-chat>`. The old names do nothing.

  | Before | After |
  | --- | --- |
  | `hide-history` / `hideHistory` | `without-history` / `withoutHistory` |
  | `hide-usage` / `hideUsage` | `without-usage` / `withoutUsage` |
  | `show-metrics` / `showMetrics` | `with-metrics` / `withMetrics` |

  Below `45rem`, `<lr-live-chat>` now defaults to `narrow-layout="switch"` (switching between conversation and dashboard)
  and no longer auto-focuses the composer on phones; set `narrow-layout="stacked"` to restore the stacked layout. The
  activity indicator now defaults to `activity="steps"`; set `activity="dots"` for the earlier typing dots.

  A Node handler with `store` or `transcripts` throws at startup unless it can identify callers or you explicitly
  share history. Keep your existing `providers`, `catalog` and `authorize` in `options`.

  ```ts
  createLiveChatHandler({ ...options, store });                      // before
  createLiveChatHandler({ ...options, store, identify });            // after: separate histories
  createLiveChatHandler({ ...options, store, sharedHistory: true }); // after: one shared history
  ```

  With `identify`, a history store of your own must save the `owner` that `append()` gets and apply the `scope` in every other
  call. Records without an owner stay open to callers that `identify` does not name, so give old records an owner first.

  When a call needs approval, `POST /tools` answers 403 unless `approveTool` approves it. `POST /history` bypasses
  `authorize` only with `historyAppend: 'public'`. A connector `baseUrl` holds only the origin and path. Use the final
  address because redirects are refused. On Node, `GET /history/:id/export` answers 404 for an unknown conversation
  even without `identify`. Previously the starter store returned 200 with an empty list in that case.
  Provider requests send no browser cookies: pass a key as `apiKey` on the server. In a switch or table over
  `ProtocolSchemaKind`, add `'approval-decision'`. With the starter history store, begin a new conversation id when you
  change between browser and hosted turns, as `lr-live-chat` does.

  The `args` of `requiresApproval` and `approveTool` can be any JSON value, as those of the `approval-request` event
  already could: they are what the tool runs with, where a string, a list or `null` was `{}` before. Check for an object
  before you read a field, and ask for everything else. The `code` of an `error` event can be one of your own
  backend, so look it up with a fallback.
  Changing `args` in `requiresApproval`, `approveTool` or an `approval-request` listener no longer changes what runs: return
  `{ ok: true, value: changedArgs }` from `validate`, which then replaces the check against `inputSchema`. For a tool that can ask, that value must be one that `structuredClone()` can copy.

  ```ts
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

  requiresApproval: args => Number(args['amount']) > 100                      // before
  requiresApproval: args => !isRecord(args) || !(Number(args['amount']) <= 100) // after

  LIVE_ERROR_KEYS[event.code]                                                 // before
  Object.hasOwn(LIVE_ERROR_KEYS, event.code)                                  // after
    ? LIVE_ERROR_KEYS[event.code as LiveErrorCode] : 'liveErrorFailed'
  ```

  `parseSse()` accepts at most 16 MiB per event, whatever `maxEventBytes` says, and counts comments, blank lines and
  events without data between two events against the same limit: send a larger payload as several events. Every
  request of `httpConversationStore()` ends after 30 seconds, `read` and `export` included. For long conversations
  over slow connections, pass `{ timeoutMs: 120_000 }`.

  A server with `transcripts`, on Node or in Rust, runs one turn of a conversation at a time. A second turn, or a
  `DELETE` of the conversation, waits up to 2 seconds and then answers 429 `rate-limited` with `retry-after`. A client of your
  own sends it again after the running turn. When several processes share a store, send the requests of a conversation to the same one.
  `POST /history` answers 409 `conflict` for a hosted conversation, now also before its first turn is stored. A retry gets
  the same answer: store browser turns under another conversation id. `POST /chat` sends no line above 512 KiB: long text is
  split, and a tool step goes without a very large input. `GET /config` lists at most 200 models of a provider and marks a
  shortened list with `modelsTruncated`. On Node, a call whose approval request does not fit in a line is denied, and
  `GET /config` leaves out providers after the first 200 and ids that are empty or longer than 200 characters.

  The weather tools answer `No place found` when no place fits the country or region asked for, where they took the
  first place of that name before.

  `lr-live-save` and the downloaded file now carry the complete dashboard even when the canvas displays only part
  of it. To get the displayed view, use `element.liveView?.exportDisplayedView()` (replacing `exportSnapshot()` on
  `LiveViewElement`). `liveView` is null while the
  canvas has no dashboard element. `validateDashboardDefinition()` refuses a saved file with a component that the canvas isolated:
  open that file with `recovery="isolate"`. The CSV and JSON of a tool result hold all of its rows and columns, and fail above
  5,000,000 cells.
- **The Rust server of `lyra-live`** refuses to start with `LYRA_LIVE_HISTORY` or `LYRA_LIVE_STATEFUL` until you accept
  one shared history. In your own host, implement `identify()` and return `true` from `identifies_callers()` for
  separate histories, or call `shared_history(true)` to share one.

  ```bash
  LYRA_LIVE_HISTORY=memory                                # before
  LYRA_LIVE_HISTORY=memory LYRA_LIVE_SHARED_HISTORY=1     # after: all callers share one history
  ```

  With a password set, `POST /history` needs a signed-in session or `LYRA_LIVE_PUBLIC_HISTORY_APPEND=1`.
  `POST /logout` needs a JSON content type or the header `x-lyra-live: 1`. `LYRA_LIVE_ALLOWED_ORIGINS` also covers
  sign-in and sign-out, so name the origins of those pages there. It wins over `LYRA_LIVE_LOGIN_ORIGIN`.
  HTTPS requests to providers now trust the certificate authorities of the operating system. A minimal container image
  needs the package `ca-certificates`: without it the server starts, but every HTTPS provider call fails with the error `network`.
  To build the server you need Rust 1.89 and a C compiler.

  ```dockerfile
  RUN apt-get update && apt-get install -y ca-certificates   # Debian; on Alpine: apk add ca-certificates
  ```

  In Rust code, `AnthropicConnector::base_url()` returns a `Result`,
  and your own `TranscriptStore` needs `exists()`, which
  looks at the conversations of all owners. Code that builds a `HistoryRecord` sets the new field `truncated`, normally
  to `false`. `OpenAiCompatibleConnector::new()` and `OpenAiPreset::connector()` return an error for a base URL with
  credentials, a query or a fragment: pass the key as the API key, and only the origin and path as the base URL.
  A conversation file has at most 32 MiB. A turn that would exceed it is refused, and the earlier turns stay readable.
- **`@aceshooting/lyra-cdn`**: `start()` loads the messages for the `lang` of the page, as the automatic start does. Set
  `lang="en"` on `<html>` to keep English texts.
- **`@aceshooting/lyra-map`** checks TileJSON and styles. A source fails with malformed fields, bounds far outside the world, or tile
  addresses with a script, `file:` or remote `data:` scheme. With `pmtiles`, tile addresses can omit the extension.
  If present, it must be mvt, pbf, mlt, png, jpg, jpeg, webp or avif, and TileJSON has at most 64 levels and 50,000 nodes.
  Every TileJSON has at most 64 tile addresses and 2,048 `vector_layers`, with zooms from 0 to 30. Tile addresses cannot use `blob:`, `about:`, `mailto:`, `tel:`, `sms:`, `ftp:`, `ws:` or `wss:`.
  Base64 `data:` images work only for `raster` and `raster-dem` tiles that the style itself lists. For PMTiles, `maxZoom`
  must reach the lowest zoom of the archive.
  A style has at most 256 nesting levels and, without inline GeoJSON `data`, 100,000 values. The `data` of all its sources together has at most 5,000,000.
- **`@aceshooting/lyra-ide`**: in `custom-elements.json`, read `rationale` and `graduationCriteria` from
  `element.maturity`, and what is missing there from `maturityProfiles[element.maturity.profile]`.
- **`@aceshooting/lyra-docs`**: `<lr-docx-editor>` uses `readonly`; `read-only` still works, but a selector must name
  the new attribute. Links other than HTTP(S), `mailto:` and places in the document are inactive, and so are those
  with a user name or password: give relative links their full address. An edit made after `lr-before-open` refuses the
  new document with the code `stale-revision`: call `open()` again. Unsaved content on a page that still looks
  blank can now trigger `lr-before-open` or the discard prompt. If a replacement is refused, handle the refusal even
  when the page looks empty. Removing the attribute `file-actions` brings
  back New, Open and Save; to hide them, write `file-actions=""`. Replace compressed SVG pictures (`.svgz`) with plain
  ones. An SVG file that breaks the rules now stops the document from opening, even if nothing shows it.
  Percentage-stacked, multi-kind, over-64-series and over-2,000-point charts now stay as placeholders. Pasted or dropped
  web content comes in without SVG images, remote images and embedded parts that the editor cannot open. A command that
  is called while such content goes in returns `busy`: call it again.
- **The guides in the package**: `llms/shared.md` is now an index with a link from each section to the guide in
  `llms/shared/` that holds the text. Old links and anchors still work. A tool that reads the text from this file
  must read `llms/shared/*.md`.
