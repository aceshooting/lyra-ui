# Changelog

## 3.0.2

### Patch Changes

- 3c52d42: Keep the dashboard publication selected when a read, export, fork or data request starts, even if the reader selects another revision before it finishes.

## 3.0.1

### Patch Changes

- 5d385ef: A narrow table in a generated view keeps whole words and scrolls sideways. Short words such as a plan name were broken in the middle.

## 3.0.0

### Major Changes

- 8a4a430: Map validation now applies `propertyNames` length limits to declared keys as well as additional keys, matching the exported JSON Schema. Hosts that declare keys outside the range can adjust the bounds to include them. Exporting nested schemas also avoids repeatedly copying their annotations.

  Exported schemas now require `children` when a role specifies a positive minimum child count, either overall or for a particular child role.
- b90aea5: Clearer names, and an event of its own for warnings.

  - **Breaking:** `lr-gen-error` reports failures only, with `{ diagnostics }`. Warnings about a view that renders are the new `lr-gen-warning`, with `{ diagnostics, isolated }`. `event.detail.rejected` is gone, so `event.detail.rejected ? fail() : note()` now treats every failure as a note. Before: `view.addEventListener('lr-gen-error', e => e.detail.rejected ? fail(e.detail.diagnostics) : note(e.detail.isolated))`. After: `view.addEventListener('lr-gen-error', e => fail(e.detail.diagnostics))` and `view.addEventListener('lr-gen-warning', e => note(e.detail.isolated))`.
  - **Breaking:** with `recovery="isolate"`, a root that fails while it renders is an error with `status` `error`, because nothing of the view is left; it was reported as contained.
  - **Breaking:** `observeGenView()` counts warnings in `lyra.gen.warning` instead of recording a failed `lyra.gen.error` span. Before: alert on `lyra.gen.error` with `errorCount > 0`. After: alert on `lyra.gen.error`.
  - **Breaking:** `exportSnapshot()` of `<lr-gen-view>` and `ExportableViewElement` is `exportDisplayedView()`, because its result is what the reader sees and cannot be restored. Before: `view.exportSnapshot()`. After: `view.exportDisplayedView()`; to restore later, use `if (view.acceptedView) save(createSnapshot(view.acceptedView, view.surfaceState))`, because `acceptedView` is `undefined` while no view is accepted.
  - **Breaking:** `assertComponentContentPolicy()`, `validateContentProperties()`, `isContentUrlProperty()`, `snapshotFieldPolicy()`, `validateFieldPurpose()` and `copyDashboardJson()` are no longer exported; each did only one part of a check. Before: `copyDashboardJson(input)`. After: `validateDashboardDefinition(input, catalog)`, and `createCatalog()` or `validateView()` for the others.
  - `restoreGenSnapshotElement()` no longer gives up on a view that only has warnings.
- 5f96e1f: Upgrade `@aceshooting/lyra-ui` alongside this package: the peer dependency is now `^39.0.0`.
- c5bfcab: JSON and OpenAPI viewers accept ordinary documents, and live data, saved dashboards and AG-UI streams follow their options.

  - `json-viewer` and `openapi-viewer` accept documents with keys such as `url` and `href`. One such key refused the whole view. A role of your own can allow this for a property that its element only shows, with the new `displayData`; every other property still refuses such keys.
  - The description of `openapi-viewer` tells the model how deep a specification may be.
  - **Breaking:** `LyraGenRepairWorkflowOptions` no longer has `recovery`, `maxIsolated` and `requireIntactSection`, which `repairView()` ignored. Migration: remove them from the call.
  - `DashboardStore` and `validateDashboardDefinition()` take `legacy: true` to open dashboards stored in an older shape of a role.
  - `createAgUiViewReducer()` applies `maxIsolated` and `requireIntactSection`. It ignored both.
  - `LiveDataController` and `LyraGenScriptedConversation`: when a listener causes a newer state, the others no longer get the older one after it, and a listener that was removed meanwhile is not called.
  - `buildRefinementPrompt()` tells the model that replacing a node discards host state that the prompt does not show.
- 1bf2fa5: `<lr-gen-view>` no longer assumes a catalog or leaks the events of the elements it renders, and A2UI exports leave out what the host owns.

  - **Breaking:** `<lr-gen-view>` has no default catalog and reports `view.catalog` without one. Migration: set `view.catalog = initialCatalog`, imported from `@aceshooting/lyra-gen/catalog.js`, or your own catalog.
  - **Breaking:** common events of the rendered elements, such as `input`, `change`, `lr-change` and `lr-select`, no longer leave `<lr-gen-view>`. Migration: listen to its own `lr-gen-*` events, or declare an action or a binding in the catalog.
  - **Breaking:** A2UI catalogs and prompts no longer offer properties that the host owns or that hold state, and refuse them in a message. Migration: set such properties in the host after the view is admitted, and regenerate stored A2UI catalogs.
  - **Breaking:** `createCatalog()` refuses a role that maps a property it does not declare. Migration: a role of your own that copies `bar-list` or `chat-composer` and removes a property also removes it from `elementProperties`.
  - `dashboardCatalog()` adds eleven roles: `waterfall-chart`, `flame-graph`, `log-viewer`, `diagram-viewer`, `barcode`, `masonry`, `comment-thread`, `tree-select`, `search-query-input`, `key-value-input` and `transfer-list`. A role of your own with one of these names stays as it is.
  - **Breaking:** exporting a sorted `data-grid` needs `sort` in its mapping. Migration: add `sort` to the mapped properties.
  - **Breaking:** the A2UI v1.0 `toView()` fails while a binding in an action context has no value. Migration: send the data before you show the view.
  - **Breaking:** `createA2uiCatalog()` throws when a role that a parent accepts in a named slot declares a property named `slot`, because `slot` is now a member of the message. Migration: use the `slot` member and remove the property, or rename a property that means something else.
  - **Breaking:** `createCatalog()` refuses a copy of the `data-grid` role that also declares `query`, because `searchTerm` now sets that property of the element. Migration: remove `query` and move stored values to `searchTerm`, or remove `searchTerm` from the copied `elementProperties`.
  - Exports keep properties that count tokens, such as `maxTokens`. Names that hold a token, such as `githubToken`, are still left out.
  - **Breaking:** the dashboard store refuses a storage page of more than 10,000 records. Migration: return smaller pages with a `cursor`.
  - **Breaking:** the dashboard store refuses a storage page that is a class instance or has getters, and a `records` array with holes. Migration: `const records = [...page.records].filter((record) => record !== undefined); return page.cursor === undefined ? { records } : { records, cursor: page.cursor };`.
  - `applyViewPatch()` takes an optional `nodeId` and then refuses, with `patch.scope`, a patch that changes anything outside that node. The refinement guide said this happened already; it needs the option.
  - `exportLyraTemplate()` still accepts a mapping that lists `withoutFocusButton` for `entity-card`; the property is now `withoutFocus`.
  - `lyra-gen init` writes nothing when one of its file names is taken by a broken link. It left some of its files behind.
  - The dashboard example shows a detail from the current records when a refresh ends first, and returns to the overview when the record is gone. The saved dashboard example clears the revision history when another dashboard opens.
  - The `gauge` and `sparkline` roles map `showThresholds` and `appearance` to `withThresholds` and `fillStyle`. Views keep their existing property names.
  - `exportLyraTemplate()` refuses a URL with a backslash, a tab or a line break.
  - `createModelContext()` fails for a context over the snapshot limits instead of returning no value.
  - `<lr-gen-devtools>`: focus stays on its node when nodes are added or removed above it.
  - `moveChatSurface()` and `restoreGenSnapshotElement()` work reliably near a `<form>` whose controls share names with DOM properties.
  - Schema `pattern` validation runs in linear time, including with lookarounds, modifier groups and large counts. Nested repetition is still refused, and so is a counted group with thousands of copies.
  - An isolated view that was prepared once can be validated, patched and rendered again: the isolation markers no longer count against the allowed children of a container, and validating it again reports no extra warning for them.
  - `diffDashboardDefinitions()` compares a value under a key such as `toString` or `valueOf` correctly when only one of the two definitions has it.
  - `whenSettled()` of `<lr-gen-view>` resolves with `superseded` when its document is replaced or removed before the first frame. It stayed pending when the replacement belonged to another surface.
  - `exportDisplayedView()` keeps `slot` and `a11y`, leaves out empty `props`, and gives repeated nodes ids that `validateView()` accepts (`row:sa` instead of `row@sa` for the string key `a`).
  - `exportLyraTemplate()` accepts a view whose component takes its accessible name from an ancestor, such as a heatmap in a panel.
  - A2UI: deleting an array item no longer leaves an empty component, and a surface id that no view can have is refused with `a2ui-surface-id`. AG-UI: a patch that removes the whole state container clears the state.
  - `DashboardApplication.refresh()` gives way to a navigation that `onChange` or a cleanup hook starts while it takes the old dashboard down. It mounted the old one again.
  - A `tree-select` that becomes `multiple` in an update keeps every selected value.
  - `DashboardStore` saves a draft as it was at the call, also when the host changes the object while the save runs.
  - A line of exactly `maxLineLength` is accepted when its CRLF ending arrives in two pieces.
  - A2UI: a component that takes its accessible name from an ancestor is accepted while that name is a data binding without a value yet.
  - `<lr-gen-view>`: `whenSettled()` always agrees with `lr-gen-settled`. A replacement that never got its first update resolves `interrupted` when the element is removed, a skipped revision resolves `superseded` at once instead of waiting for the next one to load, a document that a newer `partial` covers before the first frame resolves `superseded` instead of staying pending, removing the element after an equal copy of a ready document was assigned keeps `ready`, a call during a repeated admission waits for its outcome, and after new content under a ready revision was refused it reports `error`, which now also fires the event.
  - `<lr-gen-view>`: a document or other input that an `lr-gen-error` or `lr-gen-settled` listener assigns is shown. It was lost when the event came during an update.
  - `exportDisplayedView()` leaves out a component that failed to load, since the reader sees its notice and not its content.
  - With `recovery: 'isolate'`, a replaced component counts for its own role only: removing the last valid child of a required role is refused again.
  - A2UI v0.9.1: `toView()` refuses a surface whose inputs write the same data path with `identity.binding`. It returned a view that no `<lr-gen-view>` accepts.

### Minor Changes

- f7043d6: Generated views, stored dashboards and the test helpers keep what was asked for.

  - `LyraGenScriptedConversation`: a run that an abort listener starts is no longer overwritten by the older one, and a dispose during a run always ends as `disposed`.
  - `createModelContext()` sets `truncated` when entries are left out or two shortened names collide, and returns the error of a snapshot that fails.
  - `DashboardStore` returns exactly the record it wrote, and `rollback()` checks the definition before it publishes it.
  - Provider tools with `output: 'root'` and `extraProperties` describe their whole input, not only `root`. `buildCatalogPrompt()` takes the names of such fields as `rootFields`.
  - `buildRefinementPrompt()` no longer shows the model properties that it may not write.
  - `<lr-gen-view>`: removing a property that belongs to a checked group sets the group again.
  - Identical queries share one request also when the keys of their parameters come in another order.
  - `parseReplayRecord()` refuses a source kind that is not a string.
  - `renderGenSnapshot()` reads each option once.
  - A `pattern` with a long quantifier is read whole, and patterns inside `properties` are checked under any property name.
  - Test helpers of lyra-ui: `typeIntoSearch()` stops when the field is replaced during `beforeinput`, and `waitForLyraElement()` follows elements of a scoped registry.
  - `lyraHydrationPlugin()` warns when Lit is external to the build.
- bd68798: Catalog roles can drive an element property under another name.

  - lyra-gen: a catalog role can map a schema property to the element's own name with `elementProperties`; built-in roles including `bar-list`, `chat-composer`, `data-grid`, `gauge`, `sparkline`, `waterfall-chart`, `diagram-viewer`, `key-value-input` and `transfer-list` use it, so saved views keep their existing property names such as `selected`, `readOnly`, `maxLength`, `searchTerm`, `showThresholds` and `appearance`.

### Patch Changes

- d5d6507: The edit bar of `lr-gen-view` and the rows of the developer tools show drawn icons that look the same with every font.
- 0bc646b: `lr-tree`, `lr-task-list`, `lr-stepper`, `lr-neighbor-list`, `lr-knowledge-base-admin`, `lr-color-picker`, `lr-markdown-editor`, `lr-rich-text-editor` and the lyra-gen inspector keep keyboard focus when the focused row, step, button or panel goes away, also when several go at once. Focus moves to the next one left, else to the one before, else to the component. A closed tree branch hands it to its row. Focus you moved elsewhere stays there. In `lr-task-list`, the first row took over before; the tab stop a list starts with is unchanged.
- 11a1c87: `moveChatSurface()` moves a surface into a form, or a surface that is a form, whatever the names of the form's fields. A field named `moveBefore` or `insertBefore` made the move fail.
- df43277: The generated-view inspector now updates redacted and unreadable text in recorded events when its language or messages change. The event counter uses the log capacity to select the singular or plural form.
- 8a4a430: Generated views reuse pending and completed queries when panels exchange parameters. Cancelled queries skip queued provider calls and ignore late results before validation.
  A cancelled dashboard dry run can no longer approve a dashboard without queries.
- 50cf1a5: `dashboardCatalog()` without arguments builds its catalog once and returns the same frozen object afterwards, so a page that calls it for every update does much less work. A call with another base or with options still returns a catalog of its own. `<lr-gen-view>` reads the text direction only while it is `editable`.
- 454c7ce: Generated views now leave unchanged nodes in place during live data updates and patches instead of rewriting their attributes, and progressive chat previews avoid re-validating unchanged views.
- c192324: - Toolbars keep keyboard navigation working when a slotted form contains fields named `getAttribute` or `hasAttribute`.
  - The attachment trigger keeps keyboard focus when switching between one action and a menu.
  - A linked card inside another card handles its own clicks. Disabling the inner card also keeps those clicks off the outer card.
  - Looping carousels stop copying at a slide that cannot be copied, so the next slide never appears out of order.
  - An accordion stops closing other items when a collapse listener switches it to multiple mode.
  - Arrow keys, resizing and positioning follow the rendered text direction in app rails, split panes, carousels, navigation menus and dashboard grids.
  - PDF search waits for the matching text to render on a distant page and respects newer navigation.
  - Table viewers recalculate the visible columns after a reconnect or source error. Spreadsheet sheets starting beyond the read window report the existing size limits.
  - Migration review now catches popover anchor assignments in inline handlers and shorthand bindings.
  - Generated forms keep working when fields share names with browser methods. Changing a generated table's sort column restores the default direction when no direction was specified.
- 454c7ce: - The context inspector no longer shows "Copied" for content that has changed since, and `diagnoseLyraHydration()` reports a detached element with server markup instead of waiting for it.
  - Generated views send `lr-gen-warning` when a hidden repeat leaves out items.
- 11a1c87: - `DashboardApplication`: a `navigate()` call from an `abort` listener of the previous dashboard keeps its own signal, which is aborted when that dashboard is left or the application is disposed.
- 13b97b3: In editable `<lr-gen-view>` panels, holding an arrow key no longer moves focus repeatedly through the toolbar. Enter and Escape with a modifier key leave the title draft open.
- d008332: `@aceshooting/lyra-ui/utils/safe-pattern.js` exports `compileSafePattern()`, the pattern matcher behind the form checks. Its cost stays proportional to the text, whatever the pattern. The schema checks of `@aceshooting/lyra-gen` now use it instead of a copy of their own.
- 8a822a9: Reduce the package size and the JavaScript needed to validate, stream and render generated views. Some validation messages and hints are shorter. Diagnostic codes and paths stay the same.
- 1bf2fa5: The `tree-select` role accepts an array as `value`, so a state binding on `value` keeps the whole selection of a control with `multiple`.
- f7043d6: - Forced colors follow one rule: an enabled selected or pressed control is filled with the selection color and draws its focus, hover and press outlines in the text color of that fill, and a disabled one has gray text and no fill. This now holds in `lr-compare-panel`, `lr-prompt-studio`, `lr-agent-eval-dashboard`, `lr-agent-trace`, `lr-approval-queue`, `lr-subagent-panel`, `lr-eval-dataset`, `lr-widget`, `lr-flow-canvas`, the playback control of `lr-map` and the `lr-gen-devtools` inspector. The color keys of the `lr-map` layer list stay visible.
  - `lr-drilldown-panel`: new `without-focus`, the name `lr-entity-card` and `lr-entity-dossier` use. `without-focus-button` still works and is deprecated.
  - Documented custom properties count when they are set with `::part()` on the part that uses them: in `lr-activity-feed`, `lr-code-block`, `lr-code-editor`, `lr-combobox`, `lr-flame-graph`, `lr-markdown`, `lr-message-actions`, `lr-reorder-item`, `lr-tree-select` and `lr-live-chat`.
  - `lr-code-block`: in a dark theme, a block without syntax colors keeps the colors set on its parts.
  - `lr-code-editor`: the line-number gutter has the same fill as the editor in every `appearance`, and covers the scrolled code with `appearance="plain"`.
  - `lr-color-picker`: only a swatch that is not available is dimmed; the swatches of a read-only picker keep their real color.
  - `lr-flame-graph`: the hover and focus outlines of the canvas are no longer cut off.
  - `lr-masonry`: a nested masonry with an empty or invalid `gap` uses its own default instead of the gap of the one around it.
  - `lr-subagent-panel`: hovering an action paints exactly `--lr-subagent-panel-hover-bg`, and pressing it goes one step further.
  - `lr-tab-group`: a served tab link shows its pressed fill.
- f7043d6: Generated views, live data and exports stay correct when something changes at the wrong moment.

  - `<lr-gen-view>`: `whenSettled()` no longer stays pending when `editable` changes while a component is still updating.
  - `<lr-gen-view>` leaves hidden parts out of the announcements of a live group.
  - Table exports keep the column with the effective currency when the exported currency column has a missing or invalid code.
  - `editDashboardLayout()` places a new pinned panel after the existing ones instead of moving them.
  - `SharedDashboardState`: when a listener updates the state, the others get the newest state once. They could end with an older one.
  - `LiveDataController`: a refresh that an abort listener starts is kept, and `setContext()` never runs it with the old context.
  - `DashboardDataQueue` releases items as soon as they are dropped or taken.
  - `buildDashboardAgentPrompt()` suggests follow-up buttons only when the `ask` action accepts `{ question }`.
  - The event log of `<lr-gen-devtools>` keeps at most 100,000 events.
  - `evaluateModel()` counts characters split over two chunks correctly, and `evaluateLineup()` charges the full reservation for a call that broke off.
  - `exportLyraTemplate()` refuses element names that HTML reserves, such as `font-face`.
  - The prose part before an island ends where the fence starts, and `retry()` of a chat stream keeps that prose. A replayed island whose attributes come in another order is still the same island.
  - `encodeLines()` fails with `lines.encode.limit` for a view that no Lines reader accepts.
  - With `recovery: 'isolate'`, `maxIsolated` and `requireIntactSection` also count components that an earlier validation replaced, and the reason of a refusal fits within `maxDiagnostics`.
  - `validateView()` admits `props: null` as no props, so every later step can read the view.
  - Mock data has property names within their length limits and list keys that fit the properties showing them.
- 21e14b3: - `<lr-gen-view>`: `whenSettled()` resolves when an equal document replaces one that is already ready. It stayed pending before. No event fires twice.
  - `<lr-gen-view>`: a new surface shows its own values while its data query runs or after it fails, no longer the result of the previous surface. A repeated query of the same surface still keeps its last result.
- f3b1b13: - `encodeLines()` also fails with `lines.encode.limit` when the catalog id and version make the first line too long for any reader.
  - Mock data can fill maps that need more than 62 names of one character, and finds list keys that fit all properties showing them, for example integers from 0 to 500 and from 100 to 103. It also uses an `enum` beside `anyOf`, and the empty name where a map allows no other.
  - `buildDashboardAgentPrompt()` no longer says that a click on a follow-up button only fills the message box. That is up to the host.
- 5f96e1f: - `createJsonViewStream()`: with `progressive`, a `null` or other non-node entry in a node's `children` no longer makes `push()` throw. The preview leaves it out and `finish()` reports it.
- 0bc646b: A generated list that repeats over more items than the limit allows now says how many it shows, in the new `limit` part, and `lr-gen-warning` reports it.
- Updated dependencies [75896e6]
- Updated dependencies [66bca30]
- Updated dependencies [9c637b4]
- Updated dependencies [8a4a430]
- Updated dependencies [346b723]
- Updated dependencies [71d8b9e]
- Updated dependencies [346b723]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [8a4a430]
- Updated dependencies [f7043d6]
- Updated dependencies [6dce7f5]
- Updated dependencies [8ab519a]
- Updated dependencies [f8237af]
- Updated dependencies [823771b]
- Updated dependencies [823771b]
- Updated dependencies [997fafc]
- Updated dependencies [64c759b]
- Updated dependencies [c6764f0]
- Updated dependencies [d5d6507]
- Updated dependencies [8a4a430]
- Updated dependencies [1a0239b]
- Updated dependencies [7bbf153]
- Updated dependencies [8a4a430]
- Updated dependencies [c6f424c]
- Updated dependencies [ef313f2]
- Updated dependencies [5b4b574]
- Updated dependencies [454c7ce]
- Updated dependencies [50cf1a5]
- Updated dependencies [8a4a430]
- Updated dependencies [24049cd]
- Updated dependencies [de95203]
- Updated dependencies [7951e38]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [4d64575]
- Updated dependencies [f7043d6]
- Updated dependencies [dca4e9b]
- Updated dependencies [266c35e]
- Updated dependencies [ae10c7d]
- Updated dependencies [64c759b]
- Updated dependencies [4532d38]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [c6764f0]
- Updated dependencies [999bc6a]
- Updated dependencies [75896e6]
- Updated dependencies [c6764f0]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [f7043d6]
- Updated dependencies [7561cc7]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [2011cc6]
- Updated dependencies [f95d954]
- Updated dependencies [0fc996a]
- Updated dependencies [50cf1a5]
- Updated dependencies [f95d954]
- Updated dependencies [d5d6507]
- Updated dependencies [f95d954]
- Updated dependencies [f95d954]
- Updated dependencies [454c7ce]
- Updated dependencies [d008332]
- Updated dependencies [5f96e1f]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [64c759b]
- Updated dependencies [454c7ce]
- Updated dependencies [1a0239b]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [9a2ace6]
- Updated dependencies [d5d6507]
- Updated dependencies [2d51e82]
- Updated dependencies [1ba893e]
- Updated dependencies [346b723]
- Updated dependencies [c0f5bfc]
- Updated dependencies [f7043d6]
- Updated dependencies [8a4a430]
- Updated dependencies [8a4a430]
- Updated dependencies [8a4a430]
- Updated dependencies [15bc3d0]
- Updated dependencies [9b0818c]
- Updated dependencies [9b0818c]
- Updated dependencies [f3a5a63]
- Updated dependencies [c3ffca4]
- Updated dependencies [315a8ce]
- Updated dependencies [dc2bb22]
- Updated dependencies [346b723]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [9f3dd05]
- Updated dependencies [e02d188]
- Updated dependencies [f7043d6]
- Updated dependencies [fab2e13]
- Updated dependencies [64c759b]
- Updated dependencies [0bc646b]
- Updated dependencies [f95d954]
- Updated dependencies [2011cc6]
- Updated dependencies [1aa8112]
- Updated dependencies [454c7ce]
- Updated dependencies [8a4a430]
- Updated dependencies [25c8704]
- Updated dependencies [f7043d6]
- Updated dependencies [ef313f2]
- Updated dependencies [11a1c87]
- Updated dependencies [6e599a2]
- Updated dependencies [f7043d6]
- Updated dependencies [454c7ce]
- Updated dependencies [11c0413]
- Updated dependencies [7bbf153]
- Updated dependencies [e02d188]
- Updated dependencies [346b723]
- Updated dependencies [8a4a430]
- Updated dependencies [8a4a430]
- Updated dependencies [454c7ce]
- Updated dependencies [2011cc6]
- Updated dependencies [31dbe96]
- Updated dependencies [2011cc6]
- Updated dependencies [454c7ce]
- Updated dependencies [31dbe96]
- Updated dependencies [2011cc6]
- Updated dependencies [29035f1]
- Updated dependencies [64c759b]
- Updated dependencies [1de24c9]
- Updated dependencies [8a4a430]
- Updated dependencies [705432a]
- Updated dependencies [8a4a430]
- Updated dependencies [346b723]
- Updated dependencies [454c7ce]
- Updated dependencies [8a4a430]
- Updated dependencies [64c759b]
- Updated dependencies [e463c93]
- Updated dependencies [231ad09]
- Updated dependencies [c192324]
- Updated dependencies [454c7ce]
- Updated dependencies [7bbf153]
- Updated dependencies [94ef073]
- Updated dependencies [94ef073]
- Updated dependencies [a33dedb]
- Updated dependencies [94e7718]
- Updated dependencies [94e7718]
- Updated dependencies [6cf99bc]
- Updated dependencies [11c0413]
- Updated dependencies [f3a5a63]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [bd68798]
- Updated dependencies [454c7ce]
- Updated dependencies [7bbf153]
- Updated dependencies [1ba893e]
- Updated dependencies [c6764f0]
- Updated dependencies [454c7ce]
- Updated dependencies [05b7cae]
- Updated dependencies [346b723]
- Updated dependencies [a7aacc8]
- Updated dependencies [31dbe96]
- Updated dependencies [454c7ce]
- Updated dependencies [94ef073]
- Updated dependencies [929fc1e]
- Updated dependencies [8a4a430]
- Updated dependencies [0fc996a]
- Updated dependencies [d5d6507]
- Updated dependencies [454c7ce]
- Updated dependencies [f5d16a5]
- Updated dependencies [7bbf153]
- Updated dependencies [7bbf153]
- Updated dependencies [0b03ecc]
- Updated dependencies [f7043d6]
- Updated dependencies [8a4a430]
- Updated dependencies [9f3dd05]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [f1bbd93]
- Updated dependencies [454c7ce]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [6c9c504]
- Updated dependencies [64c759b]
- Updated dependencies [de4175a]
- Updated dependencies [64c759b]
- Updated dependencies [7105276]
- Updated dependencies [1b9bbae]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [230d611]
- Updated dependencies [346b723]
- Updated dependencies [0bc646b]
- Updated dependencies [d5d6507]
- Updated dependencies [64c759b]
- Updated dependencies [a8886d8]
- Updated dependencies [64c759b]
- Updated dependencies [e02d188]
- Updated dependencies [8a4a430]
- Updated dependencies [dc2bb22]
- Updated dependencies [7561cc7]
- Updated dependencies [c6764f0]
- Updated dependencies [454c7ce]
- Updated dependencies [ac6f367]
- Updated dependencies [8a4a430]
- Updated dependencies [8a4a430]
- Updated dependencies [f95d954]
- Updated dependencies [c6364cf]
- Updated dependencies [64c759b]
- Updated dependencies [346b723]
- Updated dependencies [9a2ace6]
- Updated dependencies [dc2bb22]
- Updated dependencies [dc2bb22]
- Updated dependencies [454c7ce]
- Updated dependencies [1691ef4]
- Updated dependencies [58f34fa]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [94ef073]
- Updated dependencies [e964835]
- Updated dependencies [997fafc]
- Updated dependencies [346b723]
- Updated dependencies [75b1301]
- Updated dependencies [f7043d6]
- Updated dependencies [454c7ce]
- Updated dependencies [c6764f0]
- Updated dependencies [2011cc6]
- Updated dependencies [454c7ce]
- Updated dependencies [823771b]
- Updated dependencies [8a4a430]
- Updated dependencies [48932f2]
- Updated dependencies [9f3dd05]
- Updated dependencies [5b4b574]
- Updated dependencies [0bc646b]
- Updated dependencies [1b7263c]
- Updated dependencies [d5d6507]
- Updated dependencies [7bbf153]
- Updated dependencies [6d5f133]
- Updated dependencies [f61d576]
- Updated dependencies [1603a65]
- Updated dependencies [f95d954]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [c6764f0]
- Updated dependencies [9b0818c]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [d008332]
- Updated dependencies [f7043d6]
- Updated dependencies [64c759b]
- Updated dependencies [f95d954]
- Updated dependencies [e287060]
- Updated dependencies [64c759b]
- Updated dependencies [6f9b054]
- Updated dependencies [40d6e0b]
- Updated dependencies [f7043d6]
- Updated dependencies [7561cc7]
- Updated dependencies [2722086]
- Updated dependencies [4f4e54a]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [71d9e1c]
- Updated dependencies [d5cc3d9]
- Updated dependencies [7bbf153]
- Updated dependencies [9b0818c]
- Updated dependencies [f95d954]
- Updated dependencies [31dbe96]
- Updated dependencies [31dbe96]
- Updated dependencies [64c759b]
- Updated dependencies [346b723]
- Updated dependencies [71d8b9e]
- Updated dependencies [8a4a430]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [8a4a430]
- Updated dependencies [454c7ce]
- Updated dependencies [a49339a]
- Updated dependencies [dc2bb22]
- Updated dependencies [d5d6507]
- Updated dependencies [7bbf153]
- Updated dependencies [9f3dd05]
- Updated dependencies [454c7ce]
- Updated dependencies [f95d954]
- Updated dependencies [9c637b4]
- Updated dependencies [64c759b]
- Updated dependencies [31dbe96]
- Updated dependencies [7bbf153]
- Updated dependencies [64c759b]
- Updated dependencies [3b335b6]
- Updated dependencies [7efd865]
- Updated dependencies [64c759b]
- Updated dependencies [75896e6]
- Updated dependencies [64c759b]
- Updated dependencies [7bbf153]
- Updated dependencies [0e35229]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [346b723]
- Updated dependencies [d7e794b]
- Updated dependencies [14111d5]
- Updated dependencies [14111d5]
- Updated dependencies [fb10ca8]
- Updated dependencies [0fc996a]
- Updated dependencies [0fc996a]
- Updated dependencies [5b4b574]
- Updated dependencies [9f3dd05]
- Updated dependencies [c6764f0]
- Updated dependencies [8a4a430]
- Updated dependencies [1b94cd6]
- Updated dependencies [d5d6507]
- Updated dependencies [a1b1d2b]
- Updated dependencies [1603a65]
- Updated dependencies [f7043d6]
- Updated dependencies [9a2ace6]
- Updated dependencies [f7043d6]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1bf2fa5]
- Updated dependencies [71d8b9e]
- Updated dependencies [db0d9a4]
- Updated dependencies [5f96e1f]
- Updated dependencies [bd68798]
- Updated dependencies [f7043d6]
- Updated dependencies [8c6011c]
- Updated dependencies [823771b]
- Updated dependencies [f7043d6]
- Updated dependencies [5f96e1f]
- Updated dependencies [7951e38]
- Updated dependencies [f7043d6]
- Updated dependencies [2011cc6]
- Updated dependencies [1ba831c]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [e261695]
- Updated dependencies [5f96e1f]
- Updated dependencies [2011cc6]
- Updated dependencies [c0c3bf7]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [064d522]
- Updated dependencies [d4b5df1]
- Updated dependencies [5f96e1f]
- Updated dependencies [e261695]
- Updated dependencies [71d8b9e]
- Updated dependencies [e261695]
- Updated dependencies [e261695]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [1ba831c]
- Updated dependencies [e75f9ad]
- Updated dependencies [f7043d6]
- Updated dependencies [1bf2fa5]
- Updated dependencies [588e312]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1bf2fa5]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [1bf2fa5]
- Updated dependencies [f7043d6]
- Updated dependencies [1bf2fa5]
- Updated dependencies [604bcbd]
- Updated dependencies [026530a]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1067af1]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [346b723]
- Updated dependencies [346b723]
- Updated dependencies [a244f7d]
- Updated dependencies [c412d23]
- Updated dependencies [5f96e1f]
- Updated dependencies [f7043d6]
- Updated dependencies [2011cc6]
- Updated dependencies [823771b]
- Updated dependencies [c0c3bf7]
- Updated dependencies [2519655]
- Updated dependencies [7951e38]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [bd68798]
- Updated dependencies [fef5e98]
- Updated dependencies [66bca30]
- Updated dependencies [9f3dd05]
- Updated dependencies [d5e114c]
- Updated dependencies [10f3ed0]
- Updated dependencies [f7043d6]
- Updated dependencies [346b723]
- Updated dependencies [5f96e1f]
- Updated dependencies [f7043d6]
- Updated dependencies [05b7cae]
- Updated dependencies [3e0d31e]
- Updated dependencies [4f64f95]
- Updated dependencies [9b0818c]
- Updated dependencies [1067af1]
- Updated dependencies [1067af1]
- Updated dependencies [5f96e1f]
- Updated dependencies [f7043d6]
- Updated dependencies [a87fd43]
- Updated dependencies [39c579c]
- Updated dependencies [bd68798]
- Updated dependencies [0222de2]
- Updated dependencies [63d2248]
- Updated dependencies [3a810c6]
- Updated dependencies [7b138e1]
- Updated dependencies [1ba831c]
- Updated dependencies [3912c20]
- Updated dependencies [b56e605]
- Updated dependencies [6e1c5ac]
- Updated dependencies [7557714]
- Updated dependencies [13cdcc6]
- Updated dependencies [71d8b9e]
- Updated dependencies [bd68798]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [83d8f0e]
- Updated dependencies [d957d12]
- Updated dependencies [c9b52ac]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [db0d9a4]
- Updated dependencies [f3b1b13]
- Updated dependencies [71d8b9e]
- Updated dependencies [71d8b9e]
- Updated dependencies [50cf1a5]
- Updated dependencies [df51b43]
- Updated dependencies [a244f7d]
- Updated dependencies [f7043d6]
- Updated dependencies [1ba831c]
- Updated dependencies [346b723]
- Updated dependencies [7ec072d]
- Updated dependencies [f7043d6]
- Updated dependencies [a09523f]
- Updated dependencies [9b0818c]
- Updated dependencies [1834ede]
- Updated dependencies [346b723]
- Updated dependencies [f7043d6]
- Updated dependencies [e2ba14c]
- Updated dependencies [05b7cae]
- Updated dependencies [27a74fb]
- Updated dependencies [df51b43]
- Updated dependencies [25dc805]
- Updated dependencies [441b9a7]
- Updated dependencies [2011cc6]
- Updated dependencies [2011cc6]
- Updated dependencies [9f3dd05]
- Updated dependencies [1ba831c]
- Updated dependencies [0bc646b]
- Updated dependencies [33b85d0]
- Updated dependencies [346b723]
- Updated dependencies [a33dedb]
- Updated dependencies [454c7ce]
- Updated dependencies [d5d6507]
- Updated dependencies [5f96e1f]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [823771b]
- Updated dependencies [c6764f0]
- Updated dependencies [823771b]
- Updated dependencies [7bbf153]
- Updated dependencies [823771b]
- Updated dependencies [8a4a430]
  - @aceshooting/lyra-ui@39.0.0

## 2.5.0

### Minor Changes

- b7a55b1: Validation reports `chord` and `sankey` data that the charts cannot draw, with a repair hint, so a model can correct it instead of the reader seeing the chart's error state: a chord matrix that is not square and symmetric or repeats an entity id, and sankey links that form a loop.

  A stored view with such data now fails strict validation (`props.invalid` at the matrix, entity or link); `recovery: 'isolate'` replaces only that chart.

  Prompt change for catalogs with the `sankey` role (it invalidates cached prompts): its description says that flows never run in a loop.
- b7a55b1: Saved dashboards survive a change of the catalog.

  - `DashboardStore` accepts `migrateCatalog`, trusted host code that rewrites a definition written for another catalog id or version when it is opened, published, forked, exported or imported. Its result is validated like any definition, and stored revisions stay as they were written until the next save.
  - `history()` lists every stored revision. One that the current catalog or policy no longer accepts carries a `problem` (new type `DashboardHistoryEntry`) with its stored definition; before, a single old revision made the whole call fail. Do not render an entry that has a `problem`.
- b7a55b1: Exports show what the view shows.

  - `exportLyraTemplate()` accepts views with `alert`, `panel`, `rating`, `entity-card`, `graph`, `markdown`, `stream-status`, `generation-metrics` and `number-input`, which it rejected because these roles always set some fixed properties. Those properties are written out too, so your mapping has to list them and your policy has to allow them.
  - The printable document writes numbers and dates that have a format as they read on screen, in the given `locale` or else in English. CSV exports keep the raw values.
- 35ab860: A role's `hostProperties` may name a property the role also generates: the host keeps it, and it leaves the generated schema. A catalog that spreads a packaged role and reserves a property therefore keeps working when a later version of that role starts to generate it. Required, bound and URL properties still cannot be reserved.
- 930a7db: `<lr-gen-view>` with live data:

  - A `repeat` that shows no items because its live data is not a list, holds more than 10,000 items or cannot be read reports it: one `lr-gen-error` with `rejected: false` and a `live.refused` warning that names the `repeat`. A query result or state value that is not a list is reported the same way. One that is above its limits is still a failed query or a rejected state, with `rejected: true`.
  - A live value that is `undefined` counts as missing and gives no `live.refused` warning, like one that is absent or `null`. Neither does a value that only a cancelled `partial` preview read. A property with `liveReads` used to report both.
  - While only `liveData` changes, a ready view stays `ready`, with `busy` false and `aria-busy="false"`. Before, each update reported `loading` for a moment. An update that fails still ends in `error`, and one that shows a component that has to load still reports `loading`.
  - The built-in functions `sum`, `count` and `multiply` take up to 10,000 items, as many as a live value may hold, instead of 2,000. Prompts that describe the functions change, which invalidates cached prompts.

  `period-picker` role: a picker with an authored `value` and a bound `period`, or an authored `period` and a bound `value`, shows the authored period from the start and again after a reset. Before, it was empty until the reader picked a period.
- b7a55b1: `<lr-gen-view>` with much data:

  - Nodes that ask the same data query with the same parameters share one request to the query provider. `nodeId` in the request names the node that asked first, and the request is aborted once no node uses it.
  - A `repeat` keeps the rendered view within `maxComponents`: it shows its first item and as many more as the limit leaves room for. One `lr-gen-error` with `rejected: false` and a `limit.components` warning names the repeat. Before, a long list could render many times the limit.
  - Previews of a long streamed view keep arriving at a steady pace instead of further and further apart.

## 2.4.2

### Patch Changes

- 0857930: Update the A2UI binding guide to the AG-UI 1.0.6 clients verified by the HTTP streaming compatibility tests.
- fc42e27: The AG-UI view reducer no longer discards a reader's edits on unrelated deltas. `bindingState` stays the same object until a snapshot or a delta writes it, and holds only the values the agent supplied, so a view delta can still change the default of a field the reader has not edited.
- fc42e27: Faster rejection of bad views, steadier live views, and honest reports about live values.

  - Validating a view with very many unknown names takes milliseconds instead of many seconds: the "did you mean" hints are worked out only for the diagnostics that are returned, so a hostile model answer can no longer block a server.
  - `<lr-gen-view>` keeps what a reader changed on a control that the view does not bind (a closed alert, a folded section, a tab, a page size, a typed value) when live data, a query or another control updates the view. A new revision that authors another value still wins.
  - Adding, removing or replacing a node, a loading component that becomes ready, or a live list that drops its first row no longer takes the untouched siblings out of the document, so a frame does not reload and an open list stays open.
  - Live values and query results are held to the hard limits (10,000 items per array, 100,000 JSON values, 4 MiB) instead of the stricter defaults for generated content, in `<lr-gen-view>`, in `HostQueryRegistry` and in `dryRunDashboard()`. A query result still follows a limit you set in `limits`. A live value that its property cannot take is reported once by `lr-gen-error` as a `live.refused` warning with `rejected: false`; the node keeps showing its own `props`.
  - Actions, form submission and reset keep working while a live update of the displayed revision is being prepared.
  - An accepted view starts loading the code of all its components at once instead of level by level.
  - `LyraGenRepairSession` measures its time budget on the monotonic clock, and `repairView()` continues each attempt from the previous answer, so a part that was already fixed need not be sent again.

## 2.4.1

### Patch Changes

- 905dc6c: Document the `@aceshooting/lyra-live` companion in the package READMEs and the shipped agent guides: what it adds (`<lr-live-chat>`, provider connectors, agent loop, server handler, `lyra-live/1` wire protocol) and where to start.

## 2.4.0

### Minor Changes

- bdbb6ba: Add the `@aceshooting/lyra-gen/dashboard-input.js` subpath. `validateDashboardInput()` admits a `{ title, board }` dashboard tool argument in one network-free call (bounded parse, board shape checks, validation with bounded isolation and an intact section, a repair message on rejection, `layout.last-row` warnings on acceptance), and `lookupCatalogDocs()` answers a bounded `{ element, query? }` role-documentation request from a catalog.
- fd67ba5: Add the `@aceshooting/lyra-gen/dashboard-prompt.js` subpath. `buildDashboardAgentPrompt(catalog, options)` returns a provider-neutral system prompt for a dashboard agent: reply, working, layout, composition and untrusted-content rules, an optional worked example validated against the catalog, then the root-output signature catalog prompt. The render and docs tool names, an opening `preamble`, web-tool rules, the example and the role tiers (`DASHBOARD_FULL_ROLES`, `DASHBOARD_EXAMPLE_ROLES`) are options.

  String schemas accept a bounded `pattern`: at most 256 characters, compiled once with the `u` flag, matched as an unanchored search, reported as `schema.pattern` with a hint on mismatch, and passed through exported JSON Schemas, provider tools and signature prompts. A pattern that does not compile, uses a backreference or repeats a group holding a variable quantifier or an alternation makes the schema invalid and `createCatalog()` throw. `compileSchemaPattern()` and `SCHEMA_PATTERN_MAX_LENGTH` are exported from `schema.js`.
- ce540e7: A scripted conversation step may build `null`: an empty step that shows its choices with no view (for example a start that only offers choices). The snapshot is `ready` without a `document`, and a patch on the following step fails closed because there is no view to extend.
- 848f6c4: Dashboard tool input, data export, scripted conversation, chat and repair fixes.

  - `describeDashboardInputOutcome(result, { show?, renderTool?, docsTool? })` (`dashboard-input.js`) returns the model-facing `{ text, isError, shown, provisional }` for a rejected, isolated, layout-advice or accepted dashboard, so hosts share one wording.
  - `validateDashboardInput()` accepts `revision` as a function, called once and only for an accepted board, and stamps both `view` and `storable` with it. Its `warnings` now carry every `planDashboard()` warning with a `blocking` flag (`true` for `layout.last-row`), so hosts no longer match codes. The 120-character title bound now applies after trimming, as documented. `maxLength` and `maxIsolated` clamp to hard ceilings (1,000,000 and 32); a NaN, infinite or negative value keeps the default.
  - `toCsvBundle(tables, { titles?, ...csvOptions })` writes several tables into one CSV with shared formula neutralization, locale, delimiter, byte order mark and size bound.
  - `exportableNodes()` file names stay unique when a title slugs to an already numbered name (`Sales`, `Sales`, `Sales 2` no longer repeat `sales-2.csv`) and avoid Windows device stems (`con`, `nul`, `com1`...). Export caps (`maxTables`, `maxCells`, `maxLength`, `maxBytes`) clamp to hard ceilings; NaN, Infinity, zero or a negative value keeps the default.
  - `exportPrintableHtml()` documents that a string input is markup, not text.
  - `connectScriptedConversation()` takes `assign: false` for hosts that render the document themselves; readiness then follows a matching `lr-gen-ready` event. A render report for a document committed before the latest navigation no longer takes that navigation's focus hint.
  - `requestSuggestion()` releases the activation id of a `'failed'` request so the same activation can be tried again.
  - `repairView()` measures its elapsed-time budget on the monotonic clock.

## 2.3.1

### Patch Changes

- Upgrade `@aceshooting/lyra-ui` alongside this package. The peer dependency is now `^38.0.0`.

## 2.3.0

### Minor Changes

- 6cba24f: - `bindDashboardSelection()` has its own entry, `@aceshooting/lyra-gen/dashboard-selection.js`, which registers no element. `dashboard-binding.js` still exports it.
  - `lr-gen-view` passes its `strings` overrides to the generated Lyra components.
  - Number formats in a view without a locale use English instead of the platform default, and negative durations let the locale place the sign.

### Patch Changes

- e5f579e: Generated views keep their `error` readiness after a failed render until an input is fixed, instead of returning to `loading`. The DevTools panel outlines a conditional element only while the view shows it, releases the inspected element of a rejected view, and forgets the records of a target replaced while the panel is outside the document. A stored dashboard record whose metadata is not an object is refused before its isolation checks run.

  In the 3D engines, a mount that cannot create its viewport can be retried, and graph and model engines keep their own copy of a style or visual state passed after mounting. Graph dragging stays accurate under a CSS transform, graph labels keep rendering after a resize, also when glow was on before the first frame, and extreme canvas sizes neither overflow nor lose the shorter edge. Panorama picks agree before and after a frame, and an object that claims another document or window no longer passes as panorama media. Model descriptors refuse hidden attributes and storage whose buffer reports another size; the real size counts toward the memory limit.

  In the document editor, Escape on a closed link tool closes its tooltip and then leaves the toolbar. A held or modified Escape no longer runs on into the discard prompt or the toolbar. Alt+F10 reaches the file or navigation tools while no formatting tool is enabled, and dismissing the native Open picker returns lost focus to the editor's controls. An SVG `url()` whose fragment follows a no-break space or another character that CSS does not treat as whitespace is refused as an external resource.

  In the map companion, a scene layer told of a style replacement during a WebGL context loss waits for the new style before it remounts.

  Turning off `coordinate-menu` on `<lr-map>` closes an open coordinate menu within the same update instead of scheduling another one.

  In the single-script build, the `optionalPeers` of one `start()` or `discover()` call apply to that scan only; a narrow or refused call no longer removes companion elements and flag artwork from a page that is already watched.
- 6cba24f: - `<lr-gen-devtools>` and generated boards read the shared size tokens and logical container queries; under forced colors the devtools buttons and tree rows outline hover and press without covering the focus ring.
  - The docx editor uses a logical container query and the shared font-weight token, gives its image handles a pressed state, and outlines hovered and pressed find results, outline targets and image handles under forced colors.
  - A selected `<lr-gen-devtools>` tree row shows a pressed state.
- 6cba24f: Number and date formats in generated views, tables and time ranges treat an invalid, private-use-only (`x-acme`) or undetermined (`und`) locale as English, and an underscore tag (`fr_FR`) as `fr-FR`, instead of throwing a `RangeError` or dropping the formatting.
- e5f579e: Harden generated views, the developer inspector, dashboards, chat, catalogs, policy checks, adapters and exports:

  - Streaming previews in `lr-gen-view` no longer change committed state: they start no data queries, their missing controls no longer drop dirty edits, and the committed document is reconciled and revision-checked against the last committed revision, not the preview.
  - `lr-gen-view` reads each live value a node shows through a frozen JSON copy and reads document and preview metadata without running accessors. A render whose child property write throws ends in an error state instead of retrying every frame, data queries abort as soon as the view becomes empty or is rejected, and `whenSettled()` waits for the new outcome of a revision re-armed by a reconnect.
  - `reset()` keeps native form resets when a controlled host accepts the proposals synchronously, forms that contain a repeat now submit, and focus is restored after reorders in views adopted into another document.
  - Chat source authorization now also strips generated reads, live reads, item reads, computations, bindings and accessibility labels that target a host-authorized citation or source-card property, and refreshing sources no longer falls back to a preview authorized before the refresh. Moving a chat surface restores focus inside iframe and adopted documents.
  - The developer inspector reads documents, state and event details as bounded JSON, so rejected or cyclic inputs display as unreadable instead of crashing. It masks numeric copies of sensitive values and sensitive paths in submit payloads, forgets the records and selection of a cleared or replaced target or surface, shows one focus ring per tree item, uses system highlight colours for the selection in forced-colors mode, leaves modified key presses to the page, and caches its number and time formatters.
  - `DashboardApplication` lets a navigation supersede earlier ones only once it commits, so a cancelled leave prompt or an unresolved share link no longer abandons a navigation already loading, and `refresh()` no longer reloads a route the viewer is already leaving.
  - `planDashboard()` and `dryRunDashboard()` cover root-level queries, so a failing root query blocks publishing. A repeat with a missing item list counts as empty, each host live value a panel reads must be bounded JSON, and long timeouts are clamped instead of firing at once.
  - Dashboard grid cells carry the layout's minimum sizes, and layouts that change nothing are no longer saved. A shared-state listener removed during a dispatch is no longer called, clearing dangling selection with nothing dangling has no effect, and selection bindings ignore calls after disposal and report only real changes.
  - `createCatalog()` deep-freezes the whole definition, including objects below an already frozen shell, and validates and keeps a single snapshot of `fieldPolicy`. Reviewed URLs refuse percent-encoded dot segments, bidirectional controls, an empty `@` userinfo and values over 2048 characters, and open-map URL inspection refuses values or schemas beyond its bounds instead of passing them.
  - `neutralizeCsvFormula()` also quotes formula triggers after leading blanks or NUL characters, line-feed starts and full-width triggers; localized CSV prints negative zero as `0` and keeps non-finite spellings; a `NaN` export cap falls back to its default; printable HTML ends raw-text elements such as `textarea` and `script` at their first end tag, honours abrupt comments, and refuses oversized input before reducing it; timeline rows resolve bound state; printing a live view reads one snapshot.
  - JSON equality and admission treat negative zero as zero, matching a JSON round trip, and compiled schema caches keep a bounded number of limit variants per schema.
  - A2UI v1 resolves an absolute `/` binding inside a template to the data model root, and the exported catalog `$ref`s use standard URI encoding.
  - JSON Patch counts added and removed member keys toward its byte budget and checks the patched view against every limit; child diffing no longer rescans sibling lists.
  - `readPointer()`, the AG-UI reducer, `LyraGenAiSdkBridge.resolveData()` and `DashboardStore` treat revoked or throwing proxies as unreadable instead of throwing, and a listed dashboard is authorized from the same metadata copy it returns.
  - `LyraGenAiSdkBridge` keeps isolation metadata on interrupted parts, keeps id-less transient chunks in their own namespace, and requires a transient chunk to pass every earlier transient revision of its surface.
  - `exportLyraTemplate()` exports the computed `format-date` `timeZone` only when the mapping lists `timeZone` and the policy allows it, and refuses static export of a `tracker` category that names a `variant`.
  - `mcpAppCatalog()` keeps generated input away from resources declared `input: false`, requires a resource `src` to be a relative or HTTP(S) URL of at most 2048 characters, refuses a base catalog that already defines `mcp-tool-call`, admits its options once, and deep-freezes resources, host capabilities and map region features.
  - Condition and computation references to state or live data cannot read the whole root, a rejected one records no ownership read, and a `NaN` or non-numeric `maxIsolated` allows no isolation (`Infinity` stays unlimited).
  - Model evaluation rejects cumulative usage that falls back or arrives as an array, keeps earlier figures for undefined members, reports malformed requests instead of throwing, and tracks lineup spend without floating-point drift.
  - Built-in `sum` fails instead of overflowing, `formatNumber` and `pluralCategory` reuse a bounded per-locale formatter cache, registered function contracts are deep-frozen, and time and duration formats of huge finite values no longer throw.
  - `mockLiveData()` never builds sparse or oversized arrays and treats a non-finite `itemCount` as the default; `connectScriptedConversation()` recognizes a view from another realm when restoring focus.
- Updated dependencies [e0aebd0]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [6ec91cf]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [01fc3aa]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [d7cf20f]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [ea999d8]
- Updated dependencies [d7cf20f]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [23bfe3d]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [d7cf20f]
- Updated dependencies [d7eded2]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [71f4391]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
  - @aceshooting/lyra-ui@37.0.0

## 2.2.0

### Minor Changes

- b811022: Data export keeps per-row currencies. A table or data grid column whose currency comes from each row's `currencyKey` field now exports its raw amounts under its plain label, followed by a column holding each row's effective currency code (the row's valid code, else the column `currency`, else empty), the same precedence the view displays. Previously the header named only the fallback currency, so every amount appeared in that currency, and without a fallback the codes were lost. When the key field is already an exported column, no companion column is added. A fixed-currency header now shows the code in upper case, as the view does.

## 2.1.0

### Minor Changes

- 3be1bed: The package now ships generated JSON artifacts under `artifacts/` for agents that do not run JavaScript: a versioned `index.json`, and for the reviewed catalog, each request preset and the live dashboard starter a prompt, a JSON Schema 2020-12 and a portable catalog file, plus a validated saved-dashboard template that `DashboardStore` accepts. Each file is exported individually, for example `@aceshooting/lyra-gen/artifacts/index.json`, and a freshness check keeps them in step with the catalogs. A standard-library Python agent host example (`examples/python-agent/`) loads the artifacts, validates provider output against a schema and serves answers from a fake provider.
- 4be2592: `createScriptedConversation()` accepts `controlsOnNavigate: 'keep' | 'reset'` (default `'keep'`, unchanged behaviour). With `'reset'`, each `restart()`, `choose()`, `back()` or `goTo()` rebuilds the control values from the initial `controls` merged with the entered step's new optional `controls`, so Back re-enters a step from its defaults; `retry()` and edits on the same step keep the current values and still coalesce. `validateScriptedTree()` reports invalid step `controls` as `scripted.controls`.

## 2.0.0

### Major Changes

- 9a4acc3: Harden public contracts, keyboard and accessibility behavior, security limits, lazy registration, and companion APIs for `36.0.0`.

  ### Breaking Changes & Migration Notes (`@aceshooting/lyra-ui`)

  - **Event detail types and immutability:**
    - `LyraToggleGroupEventMap['lr-change']`: `detail.previousValue` and `detail.option` are now required (`readonly string[]` and `LyraToggle`). Listeners can drop optional chaining; code constructing synthetic `lr-change` events must supply both fields.
    - `LyraRetrievalCompareEventMap['lr-chunk-select']`: `detail.chunkId` and `detail.sourceId` are now required (`string`). Synthetic producers must supply both fields.
    - `LyraDocumentViewerEventMap['lr-load']`: `detail` is now `PdfLoadDetail | PptxLoadDetail | NotebookLoadDetail | null` to match null-detail document renderers. Narrow `event.detail` for `null` before accessing payload fields.
    - `lr-rag-eval-dashboard` `lr-run-activate`: `detail` and `detail.run` are now frozen readonly snapshots (`LyraEventDetailSnapshot`). Clone before mutating inside event listeners.
  - **Snapshot properties, reflected attribute normalization, and clamping:**
    - `lr-known-date`: `parts` now returns a frozen snapshot (`Object.freeze`); assign a new object (`el.parts = { ...el.parts, day: '15' }`) instead of mutating in place. Clearing `min` or `max` removes the reflected attribute rather than reflecting `min=""` / `max=""`; update CSS selectors from `[min=""]` to `:not([min])`.
    - `lr-calendar-viewer` (`events`) and `lr-geojson-viewer` (`data`): converted to accessors that synchronously snapshot plain input data at assignment time (`lr-geojson-viewer` rejects own accessor getters without invoking them) and cancel superseded `src` fetches immediately. Pass plain objects and assign a new copy to update.
    - `lr-dataset-viewer`: admitted `table.rows` entries are frozen null-prototype objects (`Object.create(null)`), and empty `fields: []` short-circuits to empty rows. Use `Object.hasOwn(row, key)` or bracket access rather than `Object.prototype` methods directly on row objects.
    - `lr-random-content` (`animation`), `lr-resize-observer` (`box`), and `lr-transfer-manager` (`placement`): unsupported initial attribute values and programmatic assignments now normalize immediately on both property readback and the reflected host attribute (`'none'`, `'content-box'`, `'header'`).
    - `lr-pan-zoom`: out-of-range or non-finite `zoom` values clamp into `[minZoom, maxZoom]` on update for both `el.zoom` and the reflected `zoom` attribute. Set `minZoom`/`maxZoom` before (or in the same update as) assigning `zoom`.
    - `lr-export-button`: assigning `.rows` or `.columns` updates frozen snapshots synchronously without scheduling a redundant Lit render cycle.
  - **Lazy conditional child registration on granular entries:**
    - `lr-entity-dossier.js`, `lr-notification-list.js`, `lr-rag-eval-dashboard.js`, `lr-provenance-panel.js`, `lr-rag-answer.js`, and `lr-source-picker.js` now register their conditional child custom elements lazily via `defineLazyChildren(...)` on first render of the state that uses them (awaited by `updateComplete`; `HTMLElementTagNameMap` augmentations remain preserved). Consumers relying on synchronous transitive registration or server-rendering populated instances without the all-components entry should import the needed child entries explicitly.
  - **Keyboard, overlay, styling, and viewer contracts:**
    - `lr-page-rail`: `<button part="page">` now uses roving `tabindex` (`0` on the active/focused stop, `-1` on others); navigate between pages with Arrow/Home/End/Page keys or digit type-ahead.
    - `lr-json-viewer`: per-row `treeSource` copy buttons use `tabindex="-1"` integrated with roving keyboard focus (`ArrowRight`/`F2` from a row, `ArrowLeft` back to the row) rather than adding a Tab stop per mounted row; the toolbar copy button no longer stops `keydown` propagation.
    - `lr-mention-popover`: `[part="limit"]` now renders inside `[part="listbox"]` only while open (`role="option" aria-selected="false" aria-disabled="true"`), and `[part="option"]` transitions with `var(--lr-transition-interactive)`. Scope CSS and test selectors to `[part="listbox"] [part="limit"]` while open.
    - `lr-pdf-viewer`: `toolbar="compact"` buttons render centered inline SVG icons with localized `aria-label` names and no native `title` attributes instead of raw Unicode glyph text. Query compact toolbar controls by `part` or `aria-label`.
    - `lr-spreadsheet-viewer`: `fill` now propagates through `<lr-tab-group fill-body>` for tabbed workbooks; ensure parents hosting `<lr-spreadsheet-viewer fill>` supply a definite block size.
    - `lr-pptx-viewer`: a superseded `search()` promise now resolves `0` rather than returning a newer search's live count.
    - `lr-openapi-viewer`: `[part="base"]` now exposes `role="region"` and a localized default accessible name (`info.title` or `documentViewerLabel`) when no host `aria-label` is set; pass `aria-label=""` to suppress or `aria-label="..."` to override.
    - `lr-attachment-chip`: `--lr-attachment-chip-action-hover-bg` defaults to `color-mix(in srgb, var(--lr-color-text) var(--lr-color-mix-hover), transparent)` (12% theme hover mix). Set `--lr-attachment-chip-action-hover-bg: color-mix(in srgb, var(--lr-color-text) 8%, transparent)` to preserve the previous 8% fill.
    - Documented `@cssprop` default annotations on `lr-kbd`, `lr-lite-chart`, `lr-model-settings-panel`, `lr-prompt-input`, `lr-prompt-queue`, `lr-card`, and `lr-dataset-viewer` now match their rendered stylesheet fallbacks.
  - **Security and runtime limits:**
    - `styleMap()` (`@aceshooting/lyra-ui/utilities/style-map.js`): throws if non-empty static text precedes or follows `${styleMap(...)}` inside a `style` attribute. Move static declarations into the `styleMap({ ... })` object or a stylesheet.
    - Passive SVG sanitization (`lr-svg-viewer`, `lr-notebook-viewer`, `lr-icon`): rejects SVGs exceeding `100,000` elements or `256` levels of DOM nesting with `LyraResourceLimitError`.
    - Widget documents (`lr-widget-renderer`): `createWidgetDocument()` rejects `$bind` pointers over `16,384` characters (`TypeError`), `resolveTree()` returns `null` for over-length bindings, and `readWidgetPointer()` returns `undefined` for pointers exceeding `64` segments.
  - **Additive enhancements (`@aceshooting/lyra-ui`):**
    - `lr-duration-input` exposes reflected `appearance`, `pill`, `labelDisplay`, `:state(blank)`, and `data-invalid`.
    - `lr-retrieval-trace` discloses `stages` truncation via `<p part="limit" role="note">`.
    - `findUnscopedThemeInputs(root?)` is SSR-safe when `document` is undefined.

  ### Companion Package Changes & Migration Notes

  - **`@aceshooting/lyra-gen` (major):** `parseToolInput()` now rejects duplicate JSON keys and unsafe prototype keys (`__proto__`, `constructor`, `prototype`); `exportLyraTemplate()` explicitly rejects `visible`, `checks`, and `computes` directives while merging `defaults`, `hostOwned`, and `a11y.label`; `recovery: 'isolate'` refuses isolating a binding owner still referenced by a surviving node; expandable block roles reject unsupported directives (`reads`, `liveReads`, `dataQuery`, `itemReads`, `computes`); `subsetCatalog()` enforces target primitive dependencies for expandable blocks; `createSurfaceState`, `createSnapshot`, and `createAction` accept optional `limits`; `exportableNodes(source, options?)` adds a 2-argument overload; adds registration-free `@aceshooting/lyra-gen/devtools.class.js`.
  - **`@aceshooting/lyra-docs` (minor):** exports `DocxDocumentToolsPlacement`, `DocxEditorZoom`, `DocxFileRequestDetail`, `DocxToolbarDensity`, `DocxToolbarLayout`, and `DocxToolbarPlacement`; hardens SVG `<style>` inspection against comment/chunk splits, nested `<style>`, CSS backslash escapes, and `image-set(`; resets stale `imageReplacementIntent`; caps `AvailabilityMemo`; uses measured chart-title/legend sizing.
  - **`@aceshooting/lyra-3d` (major):** rejects `ResizableArrayBuffer`-backed typed arrays at engine admission boundaries and excludes unexported `dist/map/*` and `dist/model/model-asset.*` from the npm tarball; accepts cross-realm typed-array views; adds optional `direction?: 'ltr' | 'rtl'` on `Lyra3dStyle`; fixes worker fallback/error cleanup, panorama/points/graph/model admission and mount error recovery, XR allocations, reduced-motion graph settle, and glTF texture `colorSpace` caching.
  - **`@aceshooting/lyra-map` (minor):** adds `SceneLayer.setInteraction(state)` and `FakeMap.addPreparedFeatures()`; defaults omitted `host.reducedMotion` to the media query; narrows `package.json#sideEffects`; fixes `observeContextLoss()` reporting, `registerMarkers()` rollback, and failed async `setStyle` metadata restoration.
  - **`@aceshooting/lyra-flags` (major):** exported singleton maps (`FLAG_LOADERS`, `FLAG_LOADERS_DETAILED`, `FLAG_LOADERS_COMPACT`, `FLAG_URLS`) are now `Object.freeze()`d and `engines.node` is raised to `>=22`; adds `./standard/bulk` subpath export (`flagUrls`, `createFlagUrlResolver`).
  - **`@aceshooting/lyra-cdn` & `@aceshooting/lyra-translations` (patch):** removes global `ignoreAnnotations: true`, deduplicates `tslib`, adds atomic staging builds and `lint`/`test:coverage` scripts in `lyra-cdn`; hardens `compactCatalog()` string-literal parsing in `lyra-translations`.

### Patch Changes

- 9ef6b88: Improve reliability, accessibility, localization, bundle splitting, and runtime performance across the component library and companion packages:

  - Harden EPUB XML preflight and archive reuse in `lr-ebook-viewer`, guard inherited direction/locale reads, repair form control validation/focus/readonly synchronization, and protect cross-realm DOM, observer, and revoked-Proxy paths.
  - Prevent ancestor text-wrap/transform bleed into overlay surfaces, avoid phantom empty layout gaps, improve quiet-text WCAG contrast on filled/tinted surfaces, preserve native modified-click link semantics, and add `[part="error"]` to `lr-openapi-viewer`.
  - Eliminate eager first-render layout flushes, scroll/resize layout thrashing, and per-item Intl/snapshot allocations; lazy-load conditional child components and hierarchy source runtimes; deduplicate shared listbox, hover-bridge, layout, and browser-registry internals.
  - Harden and optimize `@aceshooting/lyra-gen`, `@aceshooting/lyra-docs`, `@aceshooting/lyra-3d`, `@aceshooting/lyra-map`, `@aceshooting/lyra-flags`, and `@aceshooting/lyra-cdn`.
- 58641bb: Harden the document viewers (document preview and viewer, DOCX, ebook, email, GeoJSON, highlight layer, HTML, include, model, notebook, OpenAPI, page rail, PDF, PPTX, spreadsheet, SVG and XML), the shared internal core, overlay, form, collection, viewer-source, sanitizer and widget modules, and the lyra-gen, lyra-docs, lyra-3d, lyra-map, lyra-flags, lyra-cdn and lyra-translations companions. lyra-flags adds a `./package.json` export.
- Updated dependencies [29b4d16]
- Updated dependencies [9768ad4]
- Updated dependencies [40a1e33]
- Updated dependencies [28c4cce]
- Updated dependencies [dc71eab]
- Updated dependencies [12a84ef]
- Updated dependencies [d760f85]
- Updated dependencies [d760f85]
- Updated dependencies [54a5606]
- Updated dependencies [9ef6b88]
- Updated dependencies [bd9cec1]
- Updated dependencies [58641bb]
- Updated dependencies [3fd5b6f]
- Updated dependencies [9a4acc3]
  - @aceshooting/lyra-ui@36.0.0

## 1.9.0

### Minor Changes

- 3982671: Validation no longer lets `a11y.hidden` hide keyboard-focusable content from assistive technology.
  When a node is, or contains, an interactive role, an action or binding, or a role whose element
  renders its own controls (`panel`, `tabs`, `tab`, `details`, `accordion`, `data-grid`, `table`,
  `tree`, `map` and similar), the accepted view drops `a11y.hidden` from that node and reports an
  `a11y.hidden-focus` warning. Stored views that set it keep validating; decorative content without
  controls stays hidden.
- c50073e: `LyraGenAccessibleName.fromAncestor` lets a role take its accessible name from the nearest labelled ancestor of a listed role, for example `fromAncestor: ['panel']` on a heatmap or chart inside a titled panel. `validateView()` accepts the node when that ancestor is named (own name property, `a11y.label` or text) and otherwise still reports `a11y.name` with a hint naming the role; a role outside the list lends nothing, and an unlabelled node outside any such panel still fails. `lr-gen-view` assigns the ancestor's name to the node's first name property unless the node named itself. The exported JSON Schema leaves the cross-node rule to runtime validation, the signature prompt adds `name-from:` only for roles that use it, and static export still requires the node's own name. Roles that do not set it behave as before.
- cba7c40: The `bar-list` role accepts an optional boolean `labelWrap` (off by default) that sets the element's `label-wrap`, so long labels such as ids wrap instead of truncating. Stored boards without it are unchanged.
- 4c32244: The `board` role states its column grid and `planDashboard()` warns about an unfilled last row. The role description now says the grid has 3 columns on desktop (2 on medium, 1 on narrow), that a panel takes one column, `span: 2` two and `span: 'full'` or a `metric-row` a whole row, and asks for rows that add up to 3. `planDashboard()` flows a board's children through that grid like CSS auto-placement and reports `layout.last-row` at the last child (also on its panel entry) when the final row is partly empty; it is a warning, so stored boards keep validating. The opt-in fill mode that stretches the last row is not included.
- f02e929: `LyraGenComponent` gains `minChildren`, `maxChildren` and per-role `childLimits`. `validateView()` reports `children.min`, `children.max`, `children.role-min` and `children.role-max` at the node's `/children` path (isolatable and repairable, so repair rounds see them), `exportCatalogJsonSchema()` emits `minItems`/`maxItems` and `contains` with `minContains`/`maxContains`, and `buildCatalogPrompt()` and `describeCatalogRole()` show the bounds (signature profile: `children:panel[1..5] count:1..6`, its legend line added only when used). Roles that declare nothing are unchanged; a repeat's single template child is not counted.
- eb1adc1: Table number column formats accept an optional `locale`, a BCP 47 language tag validated with `Intl.getCanonicalLocales`, that formats the column instead of the view locale. Sorting and exported values are unchanged.
- 1d74320: A `comparison` row whose `values` do not match its `columns` is now reported as `props.invalid` at
  that row's own path (`/props/rows/<index>/values`) with a repair hint, as the role's documentation
  described, instead of a block-level `block.invalid` at the node.
- c41cac5: A `computes` entry takes an optional `format` (the new `LyraGenNumberFormat`: `style` `decimal`,
  `currency`, `percent` or `unit`, with `currency`, `unit`, `unitDisplay`, `notation` and fraction
  digits, the same bounded shape as the `format` of slider, bar-list and treemap) that shows a finite
  numeric result as localized text in the view's locale, following locale changes; a contradictory
  format fails validation with `compute.format` and a repair hint, and is isolatable. The default
  function registry adds `divide` (`[dividend, divisor]`; a zero divisor fails the call) and `round`
  (`[value]` or `[value, digits]`, 0 to 12 places, half up). For example
  `{ "fn": "multiply", "arg": [{ "source": "state", "pointer": "/units" }, { "value": 12.5 }], "format": { "style": "currency", "currency": "EUR", "notation": "compact", "maximumFractionDigits": 1 } }`
  shows `€1.4M` for 112,000 units.

  Prompt and schema changes (they invalidate cached prompts): `buildCatalogPrompt()` now ends its content
  rules with "computes {fn, arg, format?} calls a host function by name on references and {value}
  literals; format (a number format with style) displays a numeric result." instead of "computes calls
  a host function by name on referenced values."; `exportCatalogJsonSchema()` adds the `format` member
  to every `computes` entry.
- d905de6: A `computes` argument array may mix value references with literal `{ value }` entries (at most 32
  entries, each literal exactly one `value` member, like a single literal argument), so a generated
  what-if control can compute "slider × 1250" without host code. The new `LyraGenLiteralArgument` type
  names a literal entry, and the catalog JSON Schema admits the mixed array. The default function
  registry adds bounded `multiply` (1 to 2000 factors), `percentOf` (`[part, whole]`, `part / whole × 100`)
  and `clamp` (`[value, min, max]`). They take finite numbers only and fail with a structured
  `function.failure` diagnostic on overflow, a zero whole or `min > max`, so the node keeps its own
  `props` and no NaN or Infinity reaches a component.

  `exportCatalogJsonSchema()` changes for every role with `computes`: an argument array's items are now
  `{ anyOf: [reference, literal] }`. `buildCatalogPrompt()` text is unchanged by this entry.
- 2641bd5: `dashboardCatalog()` accepts `{ extras: false }` to leave out `period-picker`, `description-list`, `format-duration` and `histogram-core` and the prompt text they add; the default is unchanged.
- 491c5b4: The dashboard overlay reaches more of Lyra UI 35. New roles `period-picker` (bind `value` and the resolved `period` `{ granularity, start, end }`), `description-list`, `format-duration` and `histogram-core`, outside the live preset. Added optional members: `stat` `sub`, `exactValue`, `rows` and a `sparkline` child in slot `spark` (dashboard overlay only; the reviewed base `stat` is unchanged); `scatter-chart` `colorScale`, `colorMin`, `colorMax`, `colorLabel` and point `colorValue`; `histogram` `zones` (theme-token colours) and `binEdges`; `gauge` `target`, `targetKind`, `showThresholds`; `panel` `sublabel`; `box-plot` `dataTableToggle`, `withLegend`. `time-range` bounds widen to ±9e12 so epoch milliseconds validate, and its new `format: { kind: 'date' | 'datetime', timeZone: 'UTC' }` labels the handles as dates. No published role gains a required property.
- 3a69b75: The `data-grid` dashboard role's columns accept the same bounded `format` object as the `table`
  role (`kind` `number` with `style` `decimal`, `currency`, `percent` or `unit`, `currency`,
  `currencyKey`, `currencyDisplay`, `unit`, `unitDisplay`, `notation` and fraction digits, or a UTC
  `date`/`datetime`), and optional integer `width` and `minWidth` in CSS pixels (48 to 960). A formatted column
  becomes a host-owned `lr-data-grid` `formatter` in the view's locale, sharing the table's formatter;
  the grid still sorts, searches and exports the raw value (numbers numerically, dates
  chronologically), and a styled number column aligns at the end unless the column sets `align`.
  Static Lit export keeps unformatted grids and rejects formatted ones, as it does for tables.

  Prompt changes for catalogs with the dashboard roles (they invalidate cached prompts): the
  `data-grid` role's column schema gains `format`, `width` and `minWidth`, its `useWhen` adds "Keep
  numbers raw and give a column a format (as in table) to display currency, percent or unit values in
  the reader's locale; such columns sort by the number. width and minWidth are column widths in CSS
  pixels (48 to 960).", and it gains a second example (`orders`, a currency and a percent column).
- f48c4b2: `lr-gen-error` details carry `rejected` and `isolated` (typed as the new exported
  `LyraGenErrorDetail`). An accepted view whose component-local defects were contained by
  `recovery="isolate"` still emits the event with its warnings, now with `rejected: false` and the
  replaced node ids in `isolated`; a rejected view or state, a failed load or a refused action carries
  `rejected: true` and an empty `isolated`. Hosts should check `rejected` (or `status`) before treating
  `lr-gen-error` as a failure. Failure-category callbacks fire as before.
- cbb7447: Data export and printing now follow what the reader sees.

  - `exportViewData()` accepts a live `lr-gen-view` element in place of a view: `exportViewData(element)` exports its displayed snapshot (live data, query results, repeats, computes and state resolved; hidden nodes omitted). The two-argument `(view, state)` form is unchanged. The new `lr-gen-view.exportSnapshot()` returns that snapshot.
  - `exportableNodes(viewOrElement, state?)` lists `{ nodeId, role, label, suggestedFilename }` for each node that yields rows.
  - Default column headings are localized: `lr-gen-view.exportHeadings()` reads `genExport<Name>` strings (overridable through `.strings` or a registered locale), `exportViewData(element)` uses them, and `options.headings` still wins per key.
  - Formatted table and data-grid columns carry their currency or unit in the header (`Price (EUR)`); cells stay raw numbers. The `map` export is one table with a `kind` column (`marker` or `region`).
  - `exportPrintableHtml(element)` builds the printable page from a live view in the browser, with the same allowlist sanitization and no scripts, images or links; charts print as data tables.
  - `toCsv({ locale })` no longer writes native digits, U+2212 or bidi marks: digits and sign are always ASCII and only the locale decimal comma is kept.
- 7358e08: `exportViewData()` now exports every role whose props carry tabular data, not just the original fourteen: bar-list, box-plot, bubble-chart, calendar, category-bar, chord, comparison, context-meter, donut-chart, graph, histogram, horizontal-bar, kpi-row, map (markers and choropleth values), mind-map, radar-chart, radial-bar, radial-chart, scatter-chart, span-waterfall, test-results, tile-map, timeline, trace-tree, tracker and tree. Numbers stay raw. `exportableRoles` lists the exportable roles and `canExportNode(node, state?)` tells a host whether a node yields at least one row, so empty menu entries can be hidden. `DataExportHeadings` gains translatable keys `q1`, `median`, `q3`, `x`, `y`, `radius`, `status`, `kind`, `start`, `end`, `duration`, `time`, `location`, `longitude` and `latitude`; existing keys are reused where they apply, and hosts that omit the new keys get English defaults.
- 25528cf: Export titles and role filters.

  - A table with no label, caption or summary is now titled by the nearest labelled ancestor's `label` or `heading` (for example its panel) before falling back to its node id, in `exportViewData()` and the `exportableNodes()` label and file name.
  - `DataExportOptions.roles` and `excludeRoles` choose which roles export (for example `excludeRoles: ['stat', 'gauge']` drops single-value tables); excluded nodes' children are still visited.
  - `DataExportOptions.untitled: 'empty'` leaves such a title empty, so a host can show its own localized name; the default keeps the node id.
- 2c7a560: The `format-date` role shows a date-only value (`YYYY-MM-DD`) as that calendar day: it now formats
  in UTC, like a table date column, instead of showing the previous day for readers west of UTC. A new
  optional `timeZone` property (`'UTC'` or `'local'`) chooses the zone explicitly; `'local'` keeps the
  reader's zone. Static template export still accepts `format-date` nodes and writes the chosen zone
  as a literal property.
- b15c149: `LyraGenComponent` gains `hostState`: declared properties that carry host runtime state (a loading flag, a failed-load message, a server validation error) are left out of `buildCatalogPrompt()`, `buildRefinementPrompt()`, `describeCatalogRole()`, `exportCatalogArtifact()`, `exportCatalogJsonSchema()`, `exportCatalogRootSchema()` and the provider tools unless called with the new `includeHostState: true`; validation is unchanged, so stored views that set them stay valid. A host-state property must be declared and not required, bound or `hostOwned`. The published roles now mark `table` and `data-grid` `loading`, `error`, `errorHeading` and `errorDescription`, `button` `loading`, `input`, `textarea` and `select` `errorText`, and `search` `loading`, `empty` and `errorText`, so prompts and model-facing schemas for those roles shrink by default; the `data-grid` purpose line and the `search` example no longer mention them.
- 6b25a02: `validateView(..., { recovery: 'isolate' })` takes opt-in budgets.
  `maxIsolated` rejects once more components are isolated than allowed (`isolation.limit`), and
  `requireIntactSection` rejects when every top-level section holds an isolated component
  (`isolation.no-intact-section`), each as an error so the repair loop runs. Without them isolation
  behaves as before.
- 6b25a02: A role may carry a trusted `legacy(node, { parent })` normalizer that
  `validateView(view, catalog, { legacy: true })` applies to stored nodes before validation, so views
  written against an earlier role shape (a renamed property, a value a later release requires) stay
  replayable without re-declaring the published role. Each rewrite is a `node.legacy` warning; the
  normalizer keeps the node's `id`, never reaches `buildCatalogPrompt()` or the exported schemas, and
  nothing changes unless `legacy: true` is passed. Hosts that re-declare roles in their own catalog
  can replace those overrides with `legacy` normalizers on the published roles.
- ab46866: `mcpAppCatalog()` can omit the `input` object: set `input: false` on the options, or on every resource, and the `mcp-app` role no longer offers or accepts `input` and the prompt drops its mention. The default is unchanged, so existing catalogs and stored views keep validating.
- dd9f373: `mediaCatalog(base, { assets })` offers a host-reviewed asset map. Each asset is `{ src, kind, alt?, filename? }` under a lowercase id; the `media-card` role then takes an `asset` id enum (plus optional `alt` and `frame`) and the trusted adapter supplies `src`, `kind` and `filename`, so `src` may be a same-origin path or any reviewed canonical HTTPS URL and the model never writes an address. `LyraGenUrlSink` gains `urls` (exact reviewed URLs, usable on a `hostProperties` entry with empty `origins`); the asset URLs stay out of the prompt and JSON Schema. `{ origins }` behaves as before and is exclusive with `assets`.
- 5154db0: Security fix: `parseModelContext()` (`model-context.js`) validates a model
  context received from an untrusted client before `toPromptText()`: bounded plain JSON, known members
  only, well-formed ids and JSON Pointers, agreement with the server's view (surface, revision, node ids,
  types and children), and removal of private and sensitive-field state; failures are `model-context.*`
  diagnostics. `toPromptText()` now writes the surface id, node ids, types, child ids and edited paths
  as escaped JSON strings unless they are plain (letters, digits and `_ . : / ~ -`, output unchanged for
  those), and escapes `<`, `>`, `&` and line separators in every embedded JSON value, so newlines or
  markup in an id or path cannot start a new prompt line or tag.
- 5e6b8a8: the shared number format adds `style: 'time'` and `style: 'duration'`.
  `time` shows a fractional `unit` (`hour` by default, or `minute` or `second`) as a locale clock
  time of day through `Intl.DateTimeFormat` (8.5 hours reads `8:30 AM` in English and `08:30` in
  German; `hourCycle` `h12` or `h23` overrides the locale; values wrap every 24 hours). `duration` shows
  it as an elapsed span (`unit` `millisecond`, `second`, `minute`, `hour` or `day`; 2.5 hours reads
  `2 hr 30 min`) through `Intl.DurationFormat` where the engine has it, otherwise a localized unit list
  of the same fields; `unitDisplay` picks `short`, `long` or `narrow`. Slider labels, tooltips and
  `aria-valuetext`, every other role that takes `format`, `stat` values and computation results all use
  it, so a what-if slider over opening hours needs no custom prop or `prepareProperties` override.
  A format that mixes fields (`hourCycle` outside `time`, `unit` `day` for `time`) fails validation with
  `compute.format` for computations and fails the node otherwise.

  Prompt and schema changes (they invalidate cached prompts): the number-format schema's `style` gains
  `time` and `duration`, and the schema gains `hourCycle` (`h12`, `h23`); the computation format repair
  hint lists the new styles.
- 5e6b8a8: one number-format vocabulary reaches every numeric role. `series-chart`,
  `chart`, `donut-chart`, `radial-chart`, `radar-chart`, `horizontal-bar`, `sankey`, `chord`,
  `funnel`, `tile-map`, `heatmap`, `radial-bar`, `category-bar`, `budget-meter`, `number-ticker`,
  `time-range` and `gauge` gain the `format` object that `slider`, `bar-list` and `treemap` already
  took, now with `currencyDisplay` (`symbol`, `narrowSymbol`, `code`, `name`); a trusted adapter maps it
  to the element's host-owned value formatter in the view's locale (`valueFormatter`, `formatter` for
  `chart`, `valueText` for `gauge` unless the node sets its own), so axes, tooltips, legends, data
  tables and spoken values follow it. A contradictory format fails the node like the existing
  formats do. `lr-bubble-chart` keeps no format because its x, y and radius axes are different
  quantities. Static Lit export still exports these roles without a `format` (previously every role with an
  adapter was rejected) and rejects a node that sets one. `numberFormatter()` in the catalog internals is
  the one builder used by every role and by computations.

  Prompt and schema changes (they invalidate cached prompts): the number-format schema gains
  `currencyDisplay`, `hourCycle` and the styles `time` and `duration` (see the time-of-day entry);
  `buildCatalogPrompt()` now spells the number format once under a top-level `shared.numberFormat`
  member (a `numberFormat=` line in the signature profile) and each role property that takes it reads
  `{"$ref":"numberFormat"}`; its value rules end "Never replace source numbers with locale-formatted
  strings: give a role its format property (numberFormat, as {$ref} or in the shared listing) to show
  currency, percent, unit, time or duration." instead of "Never replace source numbers with
  locale-formatted strings."; the roles above gain a `format` property in their schemas and JSON schema.
- 03c24c0: Table columns without a `format` now display finite numbers in the view's locale with the plain
  number format's three-digit default (`1234567.891` reads "1.234.567,891" in German, and `0.1 + 0.2`
  reads "0.3") instead of their raw JavaScript text, and sort by value; strings, booleans and dates are
  unchanged. Server snapshots without a host locale keep the plain text. A `comparison` block without
  `rowLabel` now heads its first column with its own caption instead of the English word "Item".
- 3b7b715: `buildCatalogPrompt({ examples })` accepts a role list as well as a boolean: `examples: ['board', 'panel', 'series-chart']` includes only those roles' examples in the JSON, Markup and signature prompts, an empty list means none, and an unknown role throws a `RangeError`. `true`, `false` and the profile defaults are unchanged, and naming every role equals `true`. `createAnthropicTool`, `createOpenAiTool` and `createAiSdkTool` pass it through `prompt.examples`.
- 9f6c533: `LyraGenFunction` takes an optional `description` (the built-ins have one) and the registry
  exposes `describe()`. `buildCatalogPrompt(catalog, { functions })` appends `Functions (computes fn):` and one compact
  `name(arguments) => result -- description` line per function in name order, for both profiles; without the option the
  prompt is unchanged. `exportCatalogJsonSchema(catalog, { functions })` restricts `computes.fn` to the registry names
  (otherwise any string up to 64 characters, as before). The exported schema's accessible-name alternatives now include a
  non-blank `a11y.label` for roles with name properties, matching the validator, so constrained decoding no longer rejects
  views the runtime accepts. This changes the exported schema for such roles (it invalidates cached schemas).
- 084a74e: `buildCatalogPrompt()` gains `fullRoles`: the listed roles are described in full (signature or compact JSON, plus their examples) and every other catalog role moves to a compact index under `Also available (valid roles; read a role's full description before using it):`, so a large catalog prompt shrinks while every role stays valid output. Index roles that share the new role member `family` share one line (`Charts: bar-list (ranked bars), box-plot, ...`, with the new `indexHint` gloss on non-obvious names); other roles get one `role -- summary` line from the new one-line `summary` or the shortened first sentence of `useWhen`, and `indexStyle: 'summaries'` lists every index role that way. Every published role carries a family and a summary. Required child roles of a full role and roles named in `examples` are promoted to full, and an unknown role throws a `RangeError` that names it. Validation, `exportCatalogJsonSchema()` and the default prompt (option absent) are unchanged.
- 6852b3a: Catalog roles can declare a trusted `validateProperties(props)` check for rules the bounded schema
  cannot express. Validation reports each problem as an isolatable `props.invalid` at the node's own
  property path, with a repair hint. The table, shared number `format` (bar-list, treemap, slider)
  and map choropleth roles use it: a currency format without a currency, a unit format without a
  unit, a currency code that is not three letters, or an undeclared region id now fails validation at
  that node instead of throwing while rendering. Table and number-format currency codes are accepted
  in either case and displayed uppercase.

  A node whose values cannot be prepared at render time no longer puts every node of its role into
  the error state: only that node renders a fallback, the `lr-gen-error` diagnostic names its path,
  and under `recovery="isolate"` it is isolated while the rest of the view becomes ready.
- fef9334: `lr-gen-view` resets bound dashboard controls, not only native forms. New `resetState(pointers?)` resets every owned binding, or only the named state paths, to its accepted default (host `bindingState`, else the node's `props`, else the element's initial value), clears their dirty flags and publishes one `lr-gen-state-change` proposal; `reset()` now also resets bound controls outside any form after the native form resets. Controlled views still only propose.
- e9c0782: Catalog roles accept host-owned `defaults` and `hostOwned`. `defaults: { rowLabelWidth: 'auto' }` is applied under the node's props before bindings, reads and `prepareProperties`, and shows as the property's `default` in prompts and the JSON Schema; `hostOwned: ['withDataTable']` (a subset of `defaults`) always wins over generated values and drops the property from prompts, `describeCatalogRole()` and the exported schema. `createCatalog()` validates each default against its schema and refuses a host-owned property that is required, bound or a URL sink. Stored views keep validating.
- fde9f7a: `describeCatalogRole()` and `listCatalogRoles()` resolve aliases and take a text query. `describeCatalogRole(catalog, 'donut')` accepts a `type` alias (case-insensitive; a role name wins) and returns the canonical role's reference with `requestedType` echoing the input; an alias shared by several roles returns `{ requestedType, ambiguous: true, candidates }`; unknown names still throw `RangeError`. `listCatalogRoles(catalog, { query, limit })` ranks by role, alias and summary matches (adding `matchedBy`) and drops non-matches; without options it is unchanged.
- 718eb2e: Root-only generation for hosts that own the view envelope. `buildCatalogPrompt({ output: 'root' })` asks for the root node only; `exportCatalogRootSchema(catalog, { extraProperties, extraRequired, inline })` exports `{ root, ...extra }` over the same node definitions; `createAnthropicTool`, `createOpenAiTool` and `createAiSdkTool` take `output: 'root'`, `extraProperties` and `extraRequired` (a host `title`, say) and default their description to the root-only prompt, with `description` still replacing it for hosts that keep the prompt in a cached system message; `createViewFromRoot(catalog, root, { surfaceId, revision? })` wraps the result into a `LyraGenView` to validate. The default output is unchanged.
- ea43159: Generated dashboards can cross-filter. `bar-list` binds `selected` (new `selectable` and item `key`), `data-grid` binds `selectedKeys` (new `rowKey`, `selectable`), `heatmap` binds `selectedCell`, and `scatter-chart` binds `selectedPoints` (new point `id`), so the reader's pick writes owned state that other nodes `reads`, show by or pass to a query. Binding definitions take an optional `kind: 'selection'`, which never makes a role a collecting field or interactive unless a node binds it, and a trusted `fromEvent(event, current)` adapter for elements that keep selection controlled. Nodes that bind nothing validate as before. The catalog prompt marks these properties bindable and adds one clause to its content rules.
- 2cc5014: The `series-chart` role takes the same optional `valueAxisGutter` and `maxLabels` (a number or `auto`)
  as the `chart` role, so a prompt that asks for them no longer fails
  validation. `lr-chart` has no such properties, so the host maps them to a host-only `config` axis
  setting (`hostProperties: ['config']`): a number `valueAxisGutter` is the least width of the value axis
  and a number `maxLabels` caps the category labels with even thinning; `auto`, radial and slice chart
  types and the value axis of a horizontal chart keep the chart's own sizing. Static Lit export keeps
  series charts that do not use them and refuses the ones that do.

  `buildCatalogPrompt()` text changes: the `series-chart` signature gains
  `valueAxisGutter?:int(0..1024)|auto` and `maxLabels?:int(1..200)|auto`, and its `useWhen` gains "valueAxisGutter
  (value-axis width in pixels) and maxLabels (category labels shown) take a number or auto."
- 2cc5014: One colour vocabulary across roles. `tracker` categories take `variant`
  (`neutral`, `brand`, `success`, `warning` or `danger`), which the host maps to the matching theme
  colour token; the raw `color` token strings stay accepted as a deprecated alias (`variant` wins when both
  are set, and a category with neither is neutral), so `color` is no longer required. Datasets of
  `series-chart`, `chart`, `radar-chart`, `horizontal-bar` and `bubble-chart` take the same bounded
  `variant`, which becomes the series colour, so one entity keeps one colour across a board; slice
  charts (`pie`, `doughnut`, `polarArea`) colour per category and ignore it, and a dataset without one keeps the
  automatic palette. Stored boards stay valid. Static Lit export keeps nodes that use neither a variant
  nor a missing tracker colour and refuses the others.

  `buildCatalogPrompt()` text changes: a `tracker` category's signature gains `variant?` (the `variant`
  enum) and `color` becomes optional; the `tracker` `useWhen` now ends "each category picks a variant
  (neutral, brand, success, warning or danger)" instead of "each category picks a theme colour token", and its example
  uses `variant`; dataset objects of the roles above gain `variant?`; the `series-chart` `useWhen` gains
  "A dataset variant colours a line, bar or radar series with a theme colour so one entity keeps one colour
  across charts".
- 863c691: A chart role that plots several datasets always keeps its legend. A role
  declares the rule with the new `LyraGenComponent.seriesKey` (`{ property, keep, collection }`, validated
  by `createCatalog()`), and the `series-chart`, `chart`, `donut-chart`, `radar-chart`, `horizontal-bar`
  and `bubble-chart` roles do: with more than one dataset, `withoutLegend: true` (or a missing or false
  `withLegend` on `chart`) is ignored at render time, so stored boards and every host show the key.
  `validateView()` now accepts such a view with a `props.series-key` warning at the property's path, and
  `validateView(view, catalog, { normalize: true })` repairs the value and reports the same warning. A
  single dataset may still hide its legend, and `scatter-chart` has no legend switch, so it always
  shows its key. A host that rewrites `withoutLegend` before validation can drop that rewrite.

  `buildCatalogPrompt()` text changes for `series-chart` only: its `useWhen` gains "Several datasets
  always keep their legend."
- 5e6b8a8: `stat`, `kpi-row` items and `metric-row` stats accept `value` as a number
  plus the shared `format` object, formatted in the view's locale (digit grouping, numerals, currency,
  percent, compact, time, duration). A numeric value without a format shows as a localized decimal
  (up to three fraction digits, so 0.1 + 0.2 reads 0.3 instead of 0.30000000000000004). When rounding
  or compact notation hides digits, the full-precision localized value (to 12 places) fills the stat's
  `exactValue` reveal. String values are still accepted and render as written, so stored boards keep
  validating and rendering. `kpi-row` forwards the number and `format` to its `stat` nodes instead of
  `String(value)`. A numeric kpi value now shows localized (`1,204,000.5`) where it showed the raw
  number string before. Static Lit export keeps string-valued stats and rejects numeric ones, which need
  the host locale.

  Prompt changes (they invalidate cached prompts): `stat`'s `useWhen` is now "Highlight one named
  metric with a value, unit and optional trend delta. Give value as a number (with an optional
  format) and the reader's locale formats it; text only for values that are not numbers." (was
  "Highlight one named metric with a readable value, unit and optional trend delta."), and its
  example is `{"label":"Open tasks","value":12,...}` (was the string `"12"`); `kpi-row`'s `useWhen`
  appends "Give each value as a number with an optional format, never pre-formatted text." and its
  items gain `format`; its example now uses `1200000` with a compact format and `0.021` as a percent
  instead of `"1.2M"` and `"2.1%"`; the `metric-row` example uses `1204` and `0.012` with a percent format
  instead of `"1,204"` and `"12"`; `stat` gains a `format` property and `value` is `string | number`.
- 06f5357: `validateView()` takes `keepDefective: true` and then returns `storable`: the admitted, normalized input view before block expansion, with defective subtrees kept in place, as frozen plain JSON. Validating it again with `recovery: 'isolate'` (or rendering it with `recovery="isolate"`) yields the same accepted view and `isolated` list, so server-validating hosts store and transport it instead of re-inserting isolated subtrees by hand. Its options are now named `LyraGenViewValidationOptions`.
- 2047b4f: `lr-gen-view` exposes the read-only `acceptedView` and `surfaceState` getters: the accepted view of
  the current surface and revision and its frozen current binding state (surface id, revision, values,
  dirty pointers and owners). The state follows edits, resets and revision reconciliation, reflects the
  host's `bindingState` in controlled mode, and is `undefined` while the view is empty, rejected or only
  a streaming preview. `exportViewData()` and `createModelContext()` also accept the element (or any
  `LyraGenViewStateSource`) alone; `createModelContext()` then defaults `catalog` to the element's, and
  both fail with `export.state` or `model-context.state` while nothing is accepted.
- da8f461: The `table` role's columns accept a bounded `wrap` of `wrap` or `nowrap` (the `lr-table` column
  `wrap`), fixing. A column without its own `wrap` now keeps each value on one line
  (`nowrap`) when it has a `format` or its rows hold only numbers (and null), so generated figures such as
  `1 234` no longer break mid-value in a narrow panel; text and mixed columns keep the table's own
  wrapping and an explicit `wrap` always wins. Stored boards stay valid; only the default presentation
  of numeric and formatted columns changes. A host `prepareProperties` override that forces `nowrap`
  on every column can be removed. The `data-grid` role is unchanged: `lr-data-grid` has no column
  `wrap`. Static Lit export keeps the authored `wrap` but does not apply the numeric default.

  `buildCatalogPrompt()` text changes for the `table` role only: its column signature gains
  `wrap?:wrap|nowrap`.
- 5774022: The `table` and `data-grid` roles gain the bounded members a generated panel needs.
  `table` columns take `align` (`start` or `end`) and `priority` (`medium`
  or `low`); the table takes `sortKey` (a column key) and `sortDir` (`asc` or `desc`) as an initial
  sort, `emptyHeading` and `emptyDescription` for the no-rows state, and `errorHeading` and
  `errorDescription` for the failed-load state (labels up to 256 and descriptions up to 512 characters).
  An explicit column `align` now wins over the end alignment a styled number column gets.
  `data-grid` takes `sortKey` (a column `field`) and `sortDir`, which the host maps to the grid's
  controlled `sort` (an unknown column is ignored), and `errorHeading` and `errorDescription`. The
  grid has no column `priority` or `wrap` and its empty text is slot-only, so those are not exposed.
  All new members are optional, so stored boards stay valid.

  `LyraGenComponent` gains `initialProperties`, a list of generated or host-only properties the
  renderer assigns when the node is created or their authored value changes (all of them together),
  then leaves to the control, so a column the reader sorts survives later renders of the view. The
  roles above declare their sort that way; other roles keep re-applying every property on each
  render. `createCatalog()` rejects an `initialProperties` entry that is neither a property nor a host
  property, and `exportCatalogArtifact()` omits the member.

  `buildCatalogPrompt()` text changes: the `table` role's column signature gains `align?:start|end`
  and `priority?:medium|low`, and its props gain `sortKey?`, `sortDir?`, `emptyHeading?`,
  `emptyDescription?`, `errorHeading?` and `errorDescription?`; the `data-grid` role's props gain
  `sortKey?`, `sortDir?`, `errorHeading?` and `errorDescription?`, and its `useWhen` gains the
  sentence "sortKey (a column field) and sortDir set the initial sort the reader may change;
  errorHeading and errorDescription replace the failed-load text shown while error is true."
- 0c27060: `formatRepairMessage()` opens a `tool-input.*`-only repair with the neutral preamble "The tool input could not be read as the expected JSON object." instead of the node-replacement one, since no node is involved. `parseToolInput()` diagnostics now carry a `hint` naming the action: send the object itself, send a smaller object within the stated limit, or send a JSON object for the member.
- 9c05c2e: `parseToolInput()` (`provider-tools.js`) is an opt-in, bounded parser
  for a tool-call argument that a model sent as a JSON string, optionally with up to four stray
  trailing brackets. It never evaluates anything, requires an object, and reports
  `tool-input.stringified` / `tool-input.trimmed` warnings or `tool-input.too-large` /
  `tool-input.invalid` errors; validation stays strict. Hosts can drop their own detect-and-parse
  step before `validateView()`.
- 06adfe5: `lr-gen-view` gains a `legacy` property and attribute that brings a stored document up to today's contract before validation, like `validateView(view, catalog, { legacy: true, normalize: true })`: each role's `legacy` normalizer rewrites retired props and the normalize repairs apply (such as a hidden legend on a multi-dataset chart), so an older stored document renders instead of having those nodes isolated or rejected. It is off by default.
- 7c19948: `lr-gen-view` fires `lr-gen-settled` (new `LyraGenSettled` detail `{ surfaceId, revision,
  outcome }`, `LyraGenSettledOutcome`) once per committed document revision when it ends: `ready` (after `lr-gen-ready`),
  `error` (rejected, or a load or child update failed), `interrupted` (the element was disconnected first) or `superseded`
  (another document replaced it first). `await view.whenSettled(revision?)` resolves with the same detail, immediately for a
  revision that already ended, and `superseded` for a lower revision that never rendered; it never rejects. Replaces polling
  `status` and `document.revision`. Streaming `partial` previews do not settle. Existing events are unchanged.
- a01e8e8: `validateView()` warns `visible.self-owned` (at the node's `visible`
  path, naming the control) when a `visible` state condition reads a state path owned by a binding on
  that node or inside its subtree, a dead end once the condition turns false. It is a warning only;
  accepted views stay accepted.

### Patch Changes

- 4e9a2e4: A role whose accessible-name property is listed in `required` and that sets `accessibleName.fromAncestor` no longer fails `props.required` when a named ancestor of a listed role supplies the name; the property stays required at the root or outside such an ancestor. The signature prompt profile marks that property `@^` with one legend sentence (only when a role uses it) instead of `!`, and the exported JSON schema no longer lists it in `required`.
- 8ed230e: `lr-gen-error` for a property-preparation failure contained by `recovery="isolate"` now reports `{ rejected: false, isolated: [nodeId] }`, matching validation-time isolation and the view's ready status, instead of `{ rejected: true, isolated: [] }`.
- d69f5ff: With `recovery="isolate"`, the `lr-gen-view` isolation marker keeps its localized "cannot be
  displayed" text after render; child placement no longer empties it. The text follows later revisions
  and locale changes, and also names the marker's `group` role through `aria-label`.
- bde834e: `parseModelContext` now accepts the `storable` form of a `keepDefective` validation result as `view`, besides the accepted view: a node the browser reports as an isolation marker matches the same id in either. The option documents that the accepted view (`validateView(...).value`) is the one to pass.
- faf3335: `planDashboard` plans a board's desktop rows per state of its `visible` conditions: a conditional panel takes no slot while hidden, children whose conditions on one state are provably exclusive (`equals` with distinct literals, or a truthy/falsy pair) share one slot, and a `layout.last-row` warning names the state that leaves the last row unfilled (for example "when /range = year"). The what-if pattern with week and year alternatives no longer gets a false warning.
- bb71aaa: `planDashboard` no longer reports `panel.empty` for a panel whose content carries its data in props (a bar list's `items`, a table's `rows`, any exportable data role, or a non-empty array or object property declared by the catalog).
- b05d35f: The JSON catalog prompt spells the table and data-grid column `format` once in `shared.columnFormat` and references it with `{"$ref":"columnFormat"}`, as it already does for the shared number format; a prompt that includes both roles is about 1.9K characters shorter. Validation is unchanged.
- 5aee4e5: `buildCatalogPrompt` and `buildRefinementPrompt` now state, for a catalog with bindable roles, that a visible condition must never hide the control that writes its state (the rule the `visible.self-owned` warning enforces). The preset prompt fixtures grow by 70 characters for the presets that include a bindable role.

## 1.8.0

### Minor Changes

- a903559: Add `preloadCatalog(catalog, roles?)` to `catalog.js` and the package root. It warms the lazy
  component modules a catalog's roles declare, for every role or only the named ones, before any
  generated view connects. `lr-gen-view` does not call a loader a preload completed again and shares
  a preload still in flight, so nothing loads twice. The returned promise never rejects: it resolves to the `loaded`, `failed` and
  `unknown` roles, and a failed load is retried by the next preload or render.

  Table column number formats accept a `style` of `decimal`, `currency`, `percent` or `unit`, with
  `currency`, `currencyDisplay`, `unit`, `unitDisplay`, `notation` and minimum/maximum fraction
  digits. `currencyKey` reads each row's ISO 4217 currency from another row field, falling back to
  the column `currency` and then to a plain number. Values stay numbers and display in the view's
  locale; styled number columns align at the inline end. Formatted table columns now sort by their
  raw number or date instead of the displayed text.

### Patch Changes

- 199da87: Generated boards now replace each panel's loading placeholder inside the board grid when its component loads.
- 1a9f73f: Document that `planDashboard()` warning and `dryRunDashboard()` panel `message` text is an English developer explanation, and that publishing interfaces show localized text keyed by the warning `code` and panel `status`.
- 7c0a714: `lr-gen-view` now retries a catalog component whose load failed when the next document arrives or
  the view reconnects, instead of showing the load failure until the catalog is replaced. Rendering
  and `lr-gen-ready` no longer stall in a page that delivers no animation frames, such as a hidden tab
  or an undisplayed frame.

  `lr-gen-devtools` now follows scrolling and resizing in the window of the document it is
  connected in, so its highlight stays aligned inside an iframe or a popup window.
- 6189f5c: `lr-gen-view` reformats table cells and other locale-formatted values when the inherited locale changes back to an earlier one, such as `ar` to `en`; previously a return to the first rendered locale kept the previous locale's formatting.

## 1.7.0

### Minor Changes

- e0691d4: Expose each pie, doughnut and polar-area slice's share to tooltip and table formatters. Generated bar lists and treemaps can request locale-aware currency, percent, unit and compact decimal formats.
- e0691d4: Bound generated views with independent component count and nesting limits. Structured input diagnostics identify the component that exceeds the budget.
- e0691d4: Allow generated dashboard heatmaps to measure long row labels with `rowLabelWidth: 'auto'` or reserve a fixed gutter of 0–512 CSS pixels. Existing views keep the default gutter.
- e0691d4: Add responsive dashboard board and metric-row roles, bounded panel spans, and a host-owned viewStyles property for styling generated components with constructed stylesheets.
- e0691d4: Add UTC calendar ticks and point radius styling to prepared SVG line charts, expose chart label density and gutter sizing in generated views, and preserve formatted accessible summaries and data alternatives across chart renderers.

  Keep box-plot data alternatives visible after a missing rendering peer, format prepared SVG summary extrema on the spoken surface, and fit doughnut center content inside the innermost rendered ring.
- e0691d4: Add a peer-free regional tile map with built-in and custom layouts, localized labels and a ranked table. Generated dashboards can use the tile-map role, and map catalogs can provide a host-owned dark basemap.
- e0691d4: Add `without-mode` to the retrieval search, and `withoutMode` to the generated `search` role, to omit the Vector/Keyword/Hybrid selector for a plain text filter.

### Patch Changes

- e0691d4: Expose roving chip focus on suggestion chips. Preserve keyboard focus when controls disappear, respect event listeners that move focus, and track focus through application shadow roots. Keep rail flyouts open during overlapping hover and keyboard focus, and resolve referenced labels through composed content.
- e0691d4: Open generated alerts by default while honoring an explicit closed state. Generated dashboard heatmaps accept bounded cell sizing, radius and column-label interval settings for narrow panels.
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [5536430]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d5c61d0]
- Updated dependencies [3586ca6]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [5536430]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [0e49577]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [5536430]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [d3fceee]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [3586ca6]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
  - @aceshooting/lyra-ui@35.0.0

## 1.6.0

### Minor Changes

- ce45e8e: Add role discovery and bounded per-role references to the prompt module. Model tools can find a role by name or chart type and load its generation schema and examples on demand.

  Role discovery adds 1,489 bytes of JavaScript and 1,106 bytes of type declarations to the existing prompt module. The catalog guide grows by 1,257 bytes. Together these changes add 1,049 compressed bytes to the package and keep its file count at 225.
- Add a `panel` dashboard role: a titled card (`lr-widget`) with a maximize toggle that opens it over the page and restores it in place. Its header is a single row: a one-line title that truncates with an ellipsis (the full text stays available as a tooltip and as the accessible name) beside the maximize control. A maximized panel fills the viewport, and the charts, tables, heatmaps, treemaps, Sankey diagrams, funnels and gauges inside it grow to the panel's width and height; restoring returns them to their previous size. The maximize and collapse controls are host policy (`dashboardCatalog(base, { panel: { expandable, collapsible } })`, maximize on and collapse off by default); generated content supplies only the title (`label`) and the card's content. `liveDashboardCatalog` includes the role, and `dashboardPanelRole()` returns it for host-assembled catalogs.

  Fullscreen widget sizing and centred SVG control glyphs reach the UI chunks loaded by Gen. Lazy JavaScript measures 925,690 raw and 274,775 gzip bytes for gen-view and 1,120,158 raw and 324,486 gzip bytes for chat-composition. Chat-composition eager JavaScript measures 548,990 raw and 182,436 gzip bytes. The six exceeded ceilings advance to 64-byte boundaries.

### Patch Changes

- a303d65: Account for app rail metadata, context meter formatting, heatmap labels, table and editor styles, and modal keyboard navigation in browser bundle and package size limits.
- a3ce3fd: Review package and browser bundle limits for chart hydration, attachment chip spacing, draggable conversation threads and focus restoration when an overlay closes.
- 8b8f4fb: Update bundle limits for chart annotations, forced-colors rendering, form and focus behavior, and the separate browser and server registration paths. Generated views retain their existing optional dependency inventory.
- Updated dependencies [5cbb5df]
- Updated dependencies [ece86cd]
- Updated dependencies [dccef6f]
- Updated dependencies [ece86cd]
- Updated dependencies [3beb2b7]
- Updated dependencies [1675eb5]
- Updated dependencies [bd8fd00]
- Updated dependencies
- Updated dependencies [e73b7a5]
- Updated dependencies [e56959e]
- Updated dependencies [fdf92a9]
- Updated dependencies [b99a014]
- Updated dependencies [6b87240]
- Updated dependencies [9461214]
- Updated dependencies [1586320]
- Updated dependencies [a0dcf8d]
- Updated dependencies
- Updated dependencies [e30e030]
- Updated dependencies [95067bb]
- Updated dependencies [a303d65]
- Updated dependencies [5ae7f63]
- Updated dependencies [c73af78]
- Updated dependencies [62e9327]
- Updated dependencies [fe0a70e]
- Updated dependencies [ece86cd]
- Updated dependencies [a3ce3fd]
- Updated dependencies [d03c22c]
- Updated dependencies
- Updated dependencies [a043e8b]
- Updated dependencies [43c9018]
- Updated dependencies [aa99437]
- Updated dependencies
- Updated dependencies
- Updated dependencies [c5bb38c]
- Updated dependencies [e495e20]
- Updated dependencies [bc50a56]
- Updated dependencies [fbb0007]
- Updated dependencies
- Updated dependencies [b13df28]
- Updated dependencies [8b8f4fb]
- Updated dependencies
- Updated dependencies [721b488]
- Updated dependencies [d3f45a2]
- Updated dependencies [1e2e8d3]
- Updated dependencies [e4f8677]
- Updated dependencies [c14069c]
- Updated dependencies [8e2d830]
- Updated dependencies [1c4da14]
- Updated dependencies [800c4d7]
- Updated dependencies [6327f06]
- Updated dependencies
- Updated dependencies [2f9195b]
- Updated dependencies [583fa8e]
- Updated dependencies
- Updated dependencies [ee11c13]
- Updated dependencies [d9ed037]
- Updated dependencies [b99722b]
- Updated dependencies [583fa8e]
- Updated dependencies [38a58ab]
- Updated dependencies [d0b9a11]
- Updated dependencies [b5e9f4b]
- Updated dependencies [fdb3e08]
- Updated dependencies [849a701]
  - @aceshooting/lyra-ui@34.0.0

## 1.5.1

### Patch Changes

- 2e7fcd7: The devtools panel's highlight outline and tree indentation are written through the CSSOM, so they apply under a `style-src` Content-Security-Policy without `'unsafe-inline'`.
- eb3ac64: The published `package.json` no longer carries the repository's internal `scripts`, `devDependencies` or package-manager pin, so consumers see only the fields that describe the package.

## 1.5.0

### Minor Changes

- 40f8be5: `@aceshooting/lyra-gen/adapters/a2ui-candidate.js` adds `A2uiV1Processor`, an opt-in processor for a declared A2UI v1.0 candidate profile that is separate from the stable v0.9.1 processor. It accepts `createSurface` with an initial component tree and data model, component replacement by id, data model updates with explicit-null deletion, and per-component `@catalogId` limited to host-registered catalogs built with `createA2uiV1Catalog()`. It enforces `allowedParents` and `allowedChildren` nesting and maps `@accessibility.label` onto the target role's accessible-name property. Each surface becomes a `validateView`-admitted lyra-gen view whose node identities stay stable across updates. Out-of-profile input is rejected with a v1.0 `error` message (`VALIDATION_FAILED`, `UNALLOWED_PARENT`, `UNALLOWED_CHILD`, `INTEGRITY_ERROR` or `INVALID_FUNCTION_CALL`) that the host can return to the model. `exportA2uiV1Catalog()` exports the catalog with its nesting rules, and `a2uiV1RendererCapabilities()` advertises nothing unless the host asserts qualification.
- 522a4c8: Validation errors are now actionable for models and common content mistakes can enter the repair loop. Every diagnostic a model can fix carries a concise `hint`: allowed enum values, the expected type and bounds of a value, the missing required property and its shape, the nearest declared name for an unknown component, property, slot, action, query or state path, and the owning node for a duplicate identity or an overlapping binding; hints never repeat generated values. Content-shape failures that `recovery: 'isolate'` can contain (unknown properties and component types, reads of unowned state, wrong types, out-of-range values, missing required properties) are now in `REPAIRABLE_DIAGNOSTIC_CODES`, and the new `isRepairableDiagnostic()` keeps schema failures outside a node's own properties, such as action payloads, terminal; identity, binding ownership, content policy, catalog version, revision and resource-limit failures stay non-repairable, and every repaired candidate is still validated as a whole. The new `formatRepairMessage(diagnostics, { maxCharacters, view })` renders diagnostics as a compact, deterministic, size-bounded repair instruction grouped by node.
- 40f8be5: New reviewed chart roles exported as `chartExtraRoles` broaden the dashboard vocabulary: `donut-chart` (`lr-doughnut-chart`), `radial-chart` (`lr-polar-area-chart`), `radar-chart` (`lr-radar-chart`), `horizontal-bar` and `bar-list` (`lr-bar-chart` profiles whose horizontal axis, and for the ranked list the hidden legend and grid, are pinned by a trusted adapter), `bubble-chart` (`lr-bubble-chart`), `category-bar` (`lr-context-meter` segments with variant tones), `tracker` (`lr-sequence-strip` cells coloured only from a closed set of theme colour tokens) and `chord` (`lr-chord`). Every role renders from plain bounded JSON with a usage guide and one reviewed example; raw colours, formatters, plugins, chart configuration and activation callbacks stay host-owned.
- 83884b3: Smaller model-facing prompts and schemas, plus provider tool helpers. `buildCatalogPrompt()` now leaves out renderer-only metadata and the implicit object closure and default number range while keeping every bound a model must respect (about 15-19% fewer tokens), and accepts `format: 'markup'` (Lyra Markup output with Markup examples), an opt-in `profile: 'signature'` that describes each role on one typed line (about a quarter of the size), and `examples`. `exportCatalogJsonSchema()` hoists repeated sub-schemas into `$defs` (about a quarter of the size; `{ inline: true }` returns the equivalent inline schema). New `buildRefinementPrompt()` asks for a patch scoped to one node with only the roles it uses, and `@aceshooting/lyra-gen/provider-tools.js` wraps prompt and schema as Anthropic, OpenAI and AI SDK-style tool definitions with an `estimatePromptTokens()` approximation.
- 40f8be5: New `@aceshooting/lyra-gen/dashboard-plan.js` entry point: `planDashboard(view, catalog)` returns a deterministic, frozen plan of a dashboard's panels (role, accessible label, query name with literal or state-pointer parameters, live and repeat sources, interactive controls with the state paths they own) plus static warnings for unowned parameter reads, live reads with no data source, repeats without a template and panels with nothing to show. `dryRunDashboard(view, catalog, { queryProvider, ... })` runs every bound query once against the current state without running actions or changing state, checks results against the catalog schemas as `lr-gen-view` does with a per-query timeout and abort, and reports each panel as ok, empty, failed, invalid-result or oversized (generic messages only) with an overall `publishable` flag, so a host can verify a dashboard before publishing it.
- 9e94ac0: New opt-in `dashboardCatalog()` overlay and `liveDashboardCatalog` preset add reviewed live-dashboard roles — `gauge`, `sparkline`, `progress-bar`, `progress-ring`, `budget-meter`, `number-ticker`, `funnel`, `poll-status`, `tabs`/`tab`/`tab-panel`, `details`, `timeline`/`timeline-item`, `series-chart`, `treemap`, `sankey`, `word-cloud`, `heatmap`, `data-grid`, `time-range` and `filter-bar` — each rendering from plain bounded JSON with host-owned formatters and callbacks. `mapCatalog(base, { mapStyle })` adds a `map` role with bounded markers and camera over a host-owned basemap, plus choropleth values keyed to a host-declared region set when `regions` is supplied.
- 40f8be5: New `@aceshooting/lyra-gen/data-export.js` extracts the data of every data-bearing node of a view (tables, charts, data grids, heatmaps, funnels, stats, gauges, sparklines, treemaps, sankeys, word clouds) as named tables with `exportViewData()`, writes them as RFC 4180 CSV with spreadsheet formula protection, an optional byte order mark and a size bound with `toCsv()`, and builds a standalone, script-free, print-styled HTML document for printing to PDF or rasterizing with `exportPrintableHtml()`. New `@aceshooting/lyra-gen/dashboard-copy.js` adds `copyDashboardPanel()`, which copies one saved panel subtree into another view as a validated patch insertion with collision-free ids, dropping bindings, reads and actions the target catalog does not allow.
- 8a8ecb0: The dashboard chart roles `bar-list` and `category-bar` now render the dedicated `lr-bar-list` and `lr-category-bar` components with plain-data schemas (`items`/`sort`/`max`, and `values`/`variants`/`marker`/`withLabels`), and a new `radial-bar` role renders concentric progress rings through `lr-radial-bar`. The polar-area `radial-chart` role is unchanged. The `tracker` role now requires a `label`, used as the strip's accessible name.
- 83884b3: Developer tools for building generated dashboards without a backend or a model: `mock-data.js` derives deterministic, bound-respecting sample JSON from a catalog (`mockQueryResult()`, `mockLiveData()` and `createMockQueryProvider()` for `lr-gen-view.queryProvider`), `telemetry.js` adds dependency-free OpenTelemetry-shaped spans and counters for parse, validate, preview, repair and render phases plus `observeGenView()` and `recordUsage()` that never report state values, prompts or user text, and `lyra-gen init [dir]` scaffolds a static starter host that streams a canned dashboard with mock data and refuses to overwrite existing files.
- 40f8be5: Add `<lr-gen-devtools>`, a read-only developer inspector for an `lr-gen-view` loaded from its own `@aceshooting/lyra-gen/devtools.js` entry point. Assign `.target` to a generated view to browse its node tree (selecting a node outlines it and marks it with a temporary `data-gen-inspected` attribute), the current and last ready revision with its `changes`, binding state with dirty pointers, live data, a bounded log of ready, state-change, action and error events, and the catalog's roles and actions. It never dispatches actions or edits state, always masks values bound by password, one-time code, payment card and secret fields, and is localized, keyboard and screen-reader accessible. Nothing else in the package imports it, so production bundles leave it out.
- 1d41e18: `lr-gen-view` gains `elementForNode(nodeId)`, returning a generated node's rendered element in the current revision (stable across revisions and keyed reorders), and documents the `data-gen-id` and `data-gen-type` attributes every rendered element carries, so hosts can highlight, scroll to or annotate a node without inferring it from DOM order.
- 40f8be5: Catalog components can declare a trusted `eventPayload(event)` adapter that derives an action payload from the event that initiated it; the result is validated against the action schema, and a throw denies the action. The `mcp-app` role uses it so an embedded app's own tool name and arguments reach the host's authorization instead of the node's static payload.
- 40f8be5: Generated nodes can declare `visible` (show only while a condition over owned state, live data or the current repeat item holds, keeping the element and its state), `checks` (conditions that must all hold, otherwise a role with `disabled` renders disabled) and `computes` (a declared property computed by a host-registered pure function from referenced values, through `lr-gen-view.functions`, defaulting to the built-in bounded registry). Conditions use a closed operator set and literal comparisons; no generated code is evaluated.
- 522a4c8: `@aceshooting/lyra-gen/lines.js` adds Lyra Lines, an opt-in compact output profile: one indented line per node with the catalog's required properties written positionally, optional properties as `key=value`, node members as `@member=JSON` and text after `| `. `parseLines()` and the streaming `createLinesParser()` turn it into an ordinary JSON v1 view before validation and storage, so nothing is stored in a new format; `encodeLines()` writes it losslessly, and `buildLinesPrompt()` (`@aceshooting/lyra-gen/prompts-lines.js`) asks a model for it. A header pins the positional order to the catalog id and version, ids are explicit unless `elideIds` derives `<type>-<n>` before validation, and the bounded parser rejects ambiguous or oversized input with line and column diagnostics instead of guessing. On the offline dashboard benchmark it measures about 0.56x the approximate tokens of JSON; it stays opt in until evaluated with a real model.
- 9e94ac0: Generated nodes can declare `liveReads`, mapping a declared, non-URL property to a pointer into the host-published `lr-gen-view.liveData`; reassigning `.liveData` updates those properties without a new revision or state change, falling back to the node's own props when a value is missing or violates its schema.
- 40f8be5: New opt-in `mcp-app` role embeds a sandboxed MCP App through `lr-mcp-app`. The host supplies the reviewed resources (`ui://` identity, inline document or URL, CSP and permissions), the protocol and capability grants, and the allowed tool names; generated content can only choose one of the host-allowlisted resource ids, set a label and pass bounded scalar input. Tool requests from the app initiate a confirmed `mcp-tool-call` action limited to the allowlisted tools, so `lr-gen-view`'s existing action authorization applies and lyra-gen never executes a tool.
- 83884b3: Add media and entity answer roles. `mediaComponents(base, { origins })` supplies a `media-card` role whose `src` is a declared media URL sink limited to the exact HTTPS origins the host approves, with a required kind and accessible description, and the plain-data `entity-card` role shows one entity's label, description, text or number rows, relationship count and community without type colours, links or actions.
- 40f8be5: New `@aceshooting/lyra-gen/model-context.js` entry point: `createModelContext(view, state, options)` serializes what the user currently sees and has edited (surface id, revision, a compact node outline, bound values, dirty pointers, host selection and live-data summary) into a frozen, deterministic, byte-bounded plain-JSON object to send back to a model on the next turn, and `toPromptText(context)` renders it as a compact text block. Host-declared private JSON Pointers and every state path owned by a password, one-time-code, payment-card or secret field are never emitted, and oversize contexts drop the least relevant parts first and are marked `truncated`.
- 40f8be5: Generated nodes can declare `a11y`: `label` fills the role's own accessible-name property (and satisfies required names), `description` becomes `aria-description`, and on non-interactive roles `live` (`off`/`polite`) and `hidden` set a live region or hide decorative content; interactive roles can never be hidden or made live regions.
- 9e94ac0: `editDashboardLayout()` accepts `add` (a panel with a new id, placed in the first free cell under `pack`) and `remove` (unpinned panels only) edits; every other panel keeps its position and the layout constraints still hold.
- 40f8be5: `lr-gen-view.partial` renders a progressive parser's partial view as a streaming preview: the surface is inert, no `lr-gen-ready` fires, state is not reconciled, and nodes whose subtree is still open carry the `partial` part and `aria-busy`; the committed `document` for the same surface and revision replaces it while keeping every shown element.
- 1d41e18: `applyViewPatch()` accepts an `insert` operation (`{ op: 'insert', parentId, node, before?, after? }`) that adds a new node under an existing parent, before or after one of its current children or appended last, validated against the parent's catalog children and the same limits, with every untouched sibling keeping its identity.
- 83884b3: Chat islands can preview while they stream. `createChatStream({ progressive: true })` (or `{ minCodeUnits }`) gives each `loading` island a `partial` view: a validated, only-growing preview of the fenced `lyra` block received so far, carrying the surface and revision of the committed document and with host source authorization already applied. Hosts pass it to the island's `lr-gen-view` as `.partial`, which renders inert until the committed `.document` of the same surface and revision replaces it. Cancellation, interruption, rejection and invalid islands clear the preview and keep their existing fallbacks, previews never contain nodes absent from or invalid in the source, and the committed document is identical with or without the option. `createIslandParser()` accepts the same opt-in as `progressive: { catalog, minCodeUnits? }` and exposes the preview on the open island part.
- 40f8be5: Generated views can now render progressively while they stream. `createJsonViewStream({ progressive: true })` and the new `createProgressiveMarkupParser()` return a validated `partial` preview on `incomplete` pushes: the complete nodes received so far, with still-open containers closed and listed in `partialNodes`, and the unfinished trailing node left out rather than guessed. Previews only grow (a shown node keeps its identity), carry the surface and revision of the final commit, are spaced so validation work stays linear in the stream length, and stop at the first syntax defect; `finish()` returns exactly the result of a non-progressive stream. Lyra Markup also accepts `visible`, `checks`, `computes` and `a11y` node members.
- 40f8be5: Catalogs can declare host data `queries`, and generated nodes name one through `dataQuery` with literal `params` and `paramReads` from owned state (filters, selection, time range); `lr-gen-view.queryProvider` runs it once per distinct argument set, aborts superseded runs, keeps the last result with the `query-pending`/`query-failed` parts, and the node's `liveReads` read the result. A node's `repeat` renders its single template child once per keyed item of a live-data, query or state array, with `itemReads` relative to each item and stable element identity across reorders.
- 1d41e18: `lr-gen-ready` now carries `changes` — the node ids a revision `added`, `changed` and `removed` since the previous ready revision of the same surface (absent for a surface's first one) — and the added and changed components carry the unstyled `changed` part until the next ready revision, so hosts can highlight a refinement. The new `diffViews(previous, next)` helper computes the same comparison.
- 40f8be5: Add reviewed rich answer roles, exported as `richAnswerRoles`: `markdown` (Markdown source rendered with raw HTML shown as text and with links and images rendered as plain text), the agent metrics `context-meter`, `stream-status` and `generation-metrics` (plain numbers and status; the built-in Stop and Resume actions and the stall timer stay host-owned), bounded `graph` (at most 200 nodes and 400 edges, sized to its cell) and `mind-map` (one root, at most 12 by 12 topics), and driving controls that write view state through bindings: `segmented`, `toggle-group` with `toggle`, `checkbox-group` with `checkbox-option`, `radio-group` with `radio`, `number-input` (bind `valueAsNumber` to share a number) and `date-input` (one `YYYY-MM-DD` day). Every role carries a reviewed example and usage guide, and none exposes callbacks, URL sinks, data providers or editing.
- 40f8be5: Add `@aceshooting/lyra-gen/scripted-conversation.js`, a framework-free controller for branching scripted (no-model) conversations on one generated surface. `createScriptedConversation({ tree, catalog, surfaceId, buildStep })` validates a bounded, acyclic choice tree; tracks the current path through `choose()`, `back()`, `restart()`, `goTo()` and `retry()`; and gives every transition a new, strictly increasing revision, including Back. A later transition aborts and discards a superseded build. Control edits through `setControls()` are coalesced into at most one in-flight build, and the latest values win. Each step result is validated against the host catalog, and the controller publishes frozen snapshots with the current choices, a transcript of application-owned copy and a focus hint. `connectScriptedConversation()` binds the controller to an `lr-gen-view`: it assigns each committed document, accepts `lr-gen-ready` only for that revision and restores focus to the next choices only when the host opts in.
- 40f8be5: The reviewed `slider` role accepts `withValue`, `withTooltip`, `tooltipPlacement` and a declarative `format` (`decimal`, `currency`, `percent` or an Intl unit, with fraction digits); the trusted adapter turns the format into a locale-bound `valueFormatter`, so generated sliders show and announce values such as "€200" or "80%" instead of a bare thumb and a raw number.
- 1d41e18: Generated nodes can declare `reads`: a declared, non-URL component property shown from a local-state path that a binding in the same view owns, so a slider bound to `/limit` updates a sibling gauge or stat live without a new revision. A read value applies only while it satisfies the property schema; the prompt schema, markup, templates and static SSR understand `reads`.
- 40f8be5: The dashboard overlay gains reviewed technical-answer roles: `code-block` (bounded source text with a closed language list), `json-viewer` (JSON at most four containers deep), `diff-view` (two bounded texts), `test-results` (bounded suites and tests with status and duration) and `trace-tree` and `span-waterfall` (bounded spans linked by parent with status and timing). Copy actions, remote sources, highlight anchors, callbacks and editing stay host-owned.
- 40f8be5: Generated views can now be driven by any agent stack over standard wire formats. The new `@aceshooting/lyra-gen/adapters/json-patch.js` entry translates RFC 6902 JSON Patch operations addressed at node positions (for example `/root/children/1/props/title` or `/root/children/-`) into identity-addressed revision patches applied through `applyViewPatch`, so the revision, catalog, limit and identity guards all still apply, and `viewPatchToJsonPatch()` turns two view revisions back into RFC 6902 operations for clients that consume JSON Patch. The new `@aceshooting/lyra-gen/adapters/ag-ui.js` entry provides `createAgUiViewReducer()`, a synchronous reducer from AG-UI `STATE_SNAPSHOT`/`STATE_DELTA` (and optionally `ACTIVITY_SNAPSHOT`/`ACTIVITY_DELTA`) events to validated `view`, `liveData` and `bindingState` values that rejects invalid deltas with diagnostics while keeping the previous valid view. The AI SDK bridge now reconciles data parts by name and id as the SDK does, and its new `resolveData()` admits raw `onData` chunks, including transient view updates that advance the revision without replacing message history.

### Patch Changes

- 83884b3: `<lr-gen-view>` renders large views and live dashboards faster. Preparation slices are time-budgeted instead of capped at a fixed step count, so a small view commits in one frame and a 500-node view in a few instead of about twenty. A `liveData`, state or query-result update re-prepares only the nodes whose `liveReads`, `reads`, `bindings`, `itemReads`, `visible`, `checks`, `computes` or `dataQuery` read the changed source and reuses every other prepared node and its element. Live data that changes while a render is in flight no longer restarts it: the render commits, then re-prepares the affected nodes, so frequent ticks cannot starve a large view. Rendered output, events and readiness are unchanged; `lr-gen-ready` still fires once per document revision, not on live ticks.
- 83884b3: Validation, patching and streaming previews are several times faster with identical results. A catalog schema is admitted and inspected once per set of limits instead of once per property value (`createCatalog()` now deep-freezes property, action payload and query schemas), property values already admitted with their view are not copied again, and resolved limits are reused. A view returned by validation, or by `applyViewPatch()`, validates again at no cost against the same created catalog and limits, so a patch no longer re-validates its unchanged base and addresses nodes through one identity index. Progressive JSON and Markup previews reuse the admitted copy and recorded checks of every completed subtree, so each preview validates only new or still-open nodes while identity, binding-ownership and read checks still run over the whole preview. `applyViewPatch()` also accepts `{ op: 'set', nodeId, prop, value }` to assign one property and `{ op: 'move', nodeId, parentId, before?, after? }` to relocate a subtree; both pass the same full validation of the patched view.

## 1.4.2

### Patch Changes

- Updated dependencies [d02b1b6]
- Updated dependencies [22a4f2f]
- Updated dependencies [6dc25b2]
- Updated dependencies [53802fc]
- Updated dependencies [5b4d9ac]
- Updated dependencies [6dc25b2]
- Updated dependencies [3cbc444]
- Updated dependencies [6dc25b2]
- Updated dependencies [6dc25b2]
- Updated dependencies [e4f09a0]
- Updated dependencies [7f10f6e]
- Updated dependencies [6dc25b2]
- Updated dependencies [6dc25b2]
- Updated dependencies [6756f15]
- Updated dependencies [6dc25b2]
- Updated dependencies [6dc25b2]
- Updated dependencies [6dc25b2]
- Updated dependencies [599ae22]
- Updated dependencies [e2ef760]
- Updated dependencies [1fa99d5]
- Updated dependencies [91a6b10]
- Updated dependencies [52a9ecf]
- Updated dependencies [6dc25b2]
- Updated dependencies [6dc25b2]
- Updated dependencies [6dc25b2]
- Updated dependencies [52a9ecf]
- Updated dependencies [6dc25b2]
- Updated dependencies [f920ad2]
- Updated dependencies [72f11d6]
  - @aceshooting/lyra-ui@33.0.0

## 1.4.1

### Patch Changes

- cd597ad: Size ceilings follow reviewed measurements after the consumer-gap theming tokens and options. These are the form, overlay, map, chart, table and layout hooks, plus dialog `fullscreen-narrow` and panel tokens, drawer `floating`, popover sizing, toast insets, chip-group selection, label placement, and the shared form-control transition and focus-outline hooks. Measured gzip bytes:

  - 1,815,368 for `dist/autoloader-cdn.js` and 1,815,250 for `dist/autoloader.js`
  - 487,533 for the data barrel, 296,640 for forms, 401,656 for media, 160,986 for overlays and 248,451 for utility
  - 152,747 for `dist/lyra.js`; `prompt()` stays on its granular subpath, so the root entry does not carry `lr-input`
  - 95,916 for the standalone combobox and 153,922 for the component p95
  - 39,447 initial marginal bytes for combobox and 16,827 for tooltip

  In `@aceshooting/lyra-gen`, the same additions change how gen-view's lazy chunks split. Lazy raw JavaScript grows by only 362 bytes, but the per-file gzip sum reaches 257,942 bytes. Chat-composition lazy JavaScript measures 1,044,304 raw and 305,790 gzip bytes.

  Each exceeded ceiling advances only to the next 64-byte boundary above its measurement. Passing ceilings, the headroom policy and optional-peer exclusions are unchanged.
- 67cef2a: Size ceilings follow reviewed measurements after the `lr-table` structure options (stacked headers, header-less rows, row headers, row attributes, cell wrapping and the `--lr-table-*` tokens) and the consumer theming tokens and options across forms, layout, overlays, utility, data, media, charts and conversation. Measured gzip bytes:

  - 1,835,181 for `dist/autoloader-cdn.js`, 1,835,012 for `dist/autoloader.js`, 1,595,774 for `dist/all.js` and 1,859,275 for `dist/ssr/all.js`
  - 491,093 for the data barrel, 298,510 for forms, 415,697 for layout, 407,286 for media and 253,095 for utility
  - 153,301 for `dist/lyra.js`
  - 39,626 initial marginal bytes for combobox

  With their documented styling hooks, the lyra-ui package measures 24,321,454 unpacked bytes (npm estimate) and the generated IDE data 1,946,895 packed archive bytes.

  In `@aceshooting/lyra-gen`, gen-view lazy JavaScript measures 259,887 gzip bytes and chat-composition lazy JavaScript 1,051,747 raw and 307,678 gzip bytes.

  Each exceeded ceiling advances only to the next 64-byte boundary above its measurement. Passing ceilings, the headroom policy and optional-peer exclusions are unchanged.

## 1.4.0

### Minor Changes

- d72f7b0: Add optional catalog-directed normalization for misplaced generated properties, theme generated heading and paragraph typography, and document styling generated component parts.
- 59cb878: - `lr-heatmap` gains `label` and `description`, matching `lr-chart`: a host `aria-label` still wins, a blank label falls back to the generated summary (which moves to the new `[part="description"]` while a label names the chart), and `description` replaces that summary as the canvas, grid or `matrixSource` description.
  - Lyra Gen object schemas accept a bounded open map: `additionalProperties: <schema>` with required `maxProperties` and `propertyNames.maxLength`. Validation, the exported catalog JSON Schema and the content policy (URL-named map keys are refused) all honor it; the closed profile rejects it.
  - Lyra Gen roles can declare `hostProperties`: element properties only `prepareProperties` supplies. The view assigns them, generated content cannot set or bind them, and prompts, catalog artifacts and exported schemas omit them.
- 3814758: - `lr-chart`: a `type: 'band'` series with per-category `lower`/`upper` bounds fills a confidence
    interval or percentile envelope beneath every line on line and bar charts, tinted by the new
    `--lr-chart-band-opacity` token. The tooltip, generated data table, keyboard announcement, summary,
    CSV export (`<label> lower`/`<label> upper`) and legend swatch carry both bounds; formatters receive
    them as `statistic: 'min'`/`'max'`. New localized string `chartBandRange`.
  - Chart legends: `--lr-chart-legend-gap`, `--lr-chart-legend-padding`, `--lr-chart-legend-font-size`,
    `--lr-chart-legend-item-min-height`, `--lr-chart-legend-item-padding`,
    `--lr-chart-legend-swatch-size` and `--lr-chart-legend-swatch-radius` style the DOM legend of
    `lr-chart` and its typed aliases (such as `lr-doughnut-chart`) and `lr-box-plot`; `lr-lite-chart`
    honors the gap, padding, font-size and swatch tokens. Defaults are unchanged.
  - `lyra-gen`: the reviewed `stat` role accepts `frame`, `deltaPercent` and `goodDirection`, sharing the
    `kpi-row` validators.

### Patch Changes

- afb2b75: Keep keyboard focus and text selection when a generated view reorders a keyed input inside a consumer shadow root.

  Ignore confirmation results from replaced documents and retire deferred form resets when their binding state or document changes.

  Fix the installed README and guide links for the existing AG-UI transport and catalog preset examples.
- 7f71f81: - `lr-diff-view` no longer paints a highlight whose start lies outside the diff on the last line; painting and `scrollToAnchor()` now agree.
  - `lr-email-viewer` shows a localized note instead of a blank body when an HTML-only message sanitizes to nothing.
  - `lr-include` resolves a same-page `#id` inside the shadow root that contains it before falling back to the document.
  - `lr-format-bytes` and `formatBytes()` show a value that rounds up to the next unit step on that unit (`1 MB`, not `1,000 kB`).
  - `lr-image-comparer` drops a pending keyboard change when it is disconnected.
  - `lr-model-viewer` keeps the loaded model when only `name` changes and the detected format stays the same.
  - `lr-word-cloud` keeps words legible in a narrow host (scrolls instead of shrinking) via the new `--lr-word-cloud-legible-font-size` token.
  - `lyra-docs` and `lyra-gen` publish a `custom-elements.json` for `lr-docx-editor` and `lr-gen-view`.
- Updated dependencies [d72f7b0]
- Updated dependencies [7f5ec4a]
- Updated dependencies [d7c393e]
- Updated dependencies [844a92c]
- Updated dependencies [6962da4]
- Updated dependencies [6962da4]
- Updated dependencies [6962da4]
- Updated dependencies [b42179f]
- Updated dependencies [6962da4]
- Updated dependencies [6962da4]
- Updated dependencies [dba234e]
- Updated dependencies [afb2b75]
- Updated dependencies [5bb1448]
- Updated dependencies [f226c9b]
- Updated dependencies [8e9ad29]
- Updated dependencies [67673cb]
- Updated dependencies [c768915]
- Updated dependencies [71a8b37]
- Updated dependencies [376f3e2]
- Updated dependencies [8e9ad29]
- Updated dependencies [c768915]
- Updated dependencies [96166b2]
- Updated dependencies [376f3e2]
- Updated dependencies [c768915]
- Updated dependencies [96166b2]
- Updated dependencies [376f3e2]
- Updated dependencies [8e9ad29]
- Updated dependencies [376f3e2]
- Updated dependencies [f226c9b]
- Updated dependencies [67673cb]
- Updated dependencies [8e9ad29]
- Updated dependencies [71a8b37]
- Updated dependencies [8e9ad29]
- Updated dependencies [8e9ad29]
- Updated dependencies [71a8b37]
- Updated dependencies [8e9ad29]
- Updated dependencies [c768915]
- Updated dependencies [8e9ad29]
- Updated dependencies [8e9ad29]
- Updated dependencies [cb9fb3d]
- Updated dependencies [d72f7b0]
- Updated dependencies [8e9ad29]
- Updated dependencies [376f3e2]
- Updated dependencies [376f3e2]
- Updated dependencies [376f3e2]
- Updated dependencies [7e55a01]
- Updated dependencies [b68579a]
- Updated dependencies [5026900]
- Updated dependencies [0a87a8b]
- Updated dependencies [d72f7b0]
- Updated dependencies [14a0730]
- Updated dependencies [600bf98]
- Updated dependencies [369dc81]
- Updated dependencies [81bd291]
- Updated dependencies [921d77a]
- Updated dependencies [8b312f4]
- Updated dependencies [6fb4cdf]
- Updated dependencies [7d210b5]
- Updated dependencies [d266133]
- Updated dependencies [44b9c4f]
- Updated dependencies [7f31eef]
- Updated dependencies [59cb878]
- Updated dependencies [9ba9cca]
- Updated dependencies [9ba9cca]
- Updated dependencies [0e15a2a]
- Updated dependencies [70a9046]
- Updated dependencies [0e15a2a]
- Updated dependencies [0e15a2a]
- Updated dependencies [70a9046]
- Updated dependencies [0e15a2a]
- Updated dependencies [0e15a2a]
- Updated dependencies [5cbe812]
- Updated dependencies [70a9046]
- Updated dependencies [0d12725]
- Updated dependencies [2a6d019]
- Updated dependencies [7386ae0]
- Updated dependencies [2a6d019]
- Updated dependencies [55c733d]
- Updated dependencies [2a6d019]
- Updated dependencies [55c733d]
- Updated dependencies [2a6d019]
- Updated dependencies [55c733d]
- Updated dependencies [181418d]
- Updated dependencies [55c733d]
- Updated dependencies [3814758]
- Updated dependencies [23afcda]
- Updated dependencies [b183985]
- Updated dependencies [17a0be0]
- Updated dependencies [b183985]
- Updated dependencies [8db6263]
- Updated dependencies [23afcda]
- Updated dependencies [ee5dc18]
- Updated dependencies [ee5dc18]
- Updated dependencies [3bd1aa6]
- Updated dependencies [8db6263]
- Updated dependencies [88f2a91]
- Updated dependencies [e75ecdd]
- Updated dependencies [e75ecdd]
- Updated dependencies [4b94b62]
- Updated dependencies [4b94b62]
- Updated dependencies [4b94b62]
- Updated dependencies [17a0be0]
- Updated dependencies [181418d]
- Updated dependencies [e75ecdd]
- Updated dependencies [17a0be0]
- Updated dependencies [e0ab518]
- Updated dependencies [c6489ec]
- Updated dependencies [fdb38b1]
- Updated dependencies [3f4a1ef]
- Updated dependencies [e87ee1d]
- Updated dependencies [2a4a51c]
- Updated dependencies [76d8604]
- Updated dependencies [81f9ed8]
- Updated dependencies [f7fc46c]
- Updated dependencies [a3635b5]
- Updated dependencies [a9446ce]
- Updated dependencies [f92b674]
- Updated dependencies [5608cb5]
- Updated dependencies [d8397b8]
- Updated dependencies [1e2bd68]
- Updated dependencies [ce63ef5]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [d8c0eb1]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [150dd68]
- Updated dependencies [d8c0eb1]
- Updated dependencies [d8c0eb1]
- Updated dependencies [d8c0eb1]
- Updated dependencies [d8c0eb1]
- Updated dependencies [d8c0eb1]
- Updated dependencies [d8c0eb1]
- Updated dependencies [d8c0eb1]
- Updated dependencies [ef57ee6]
- Updated dependencies [723f026]
- Updated dependencies [fff6b42]
- Updated dependencies [e4d6610]
- Updated dependencies [fff6b42]
- Updated dependencies [fff6b42]
- Updated dependencies [180a4ba]
- Updated dependencies [52e8c37]
  - @aceshooting/lyra-ui@32.0.0

## 1.3.3

### Patch Changes

- fe6ba7d: Update the A2UI binding guide to the AG-UI 1.0.5 clients verified by the HTTP streaming compatibility tests.

  Account for the select keyboard fix and shared tree size styles in the chat composition bundle budget. Lazy JavaScript measures 1,035,590 bytes, 31 bytes above the preceding prepared build; its raw limit advances by 64 bytes to 1,035,648. Gzip, eager-loading and all other limits remain unchanged.
- Updated dependencies [fe6ba7d]
- Updated dependencies [fe6ba7d]
- Updated dependencies [fe6ba7d]
- Updated dependencies [fe6ba7d]
- Updated dependencies [fe6ba7d]
  - @aceshooting/lyra-ui@31.2.0

## 1.3.2

### Patch Changes

- Updated dependencies [47d5ced]
- Updated dependencies [fceec2c]
- Updated dependencies [c3498de]
- Updated dependencies [44b9773]
- Updated dependencies [5e894d7]
- Updated dependencies [53874fa]
- Updated dependencies [3b2998e]
- Updated dependencies [5cc0590]
- Updated dependencies [a0d873c]
- Updated dependencies [33515ec]
- Updated dependencies [f9b769c]
- Updated dependencies [e69c1a0]
- Updated dependencies [f044d39]
- Updated dependencies [411cb01]
- Updated dependencies [055fb82]
- Updated dependencies [fdee86f]
- Updated dependencies [926d1b0]
- Updated dependencies [2dbef4f]
- Updated dependencies [eb64a53]
- Updated dependencies [88c0382]
- Updated dependencies [43c4859]
- Updated dependencies [a182932]
- Updated dependencies [4decda0]
- Updated dependencies [5d47cee]
- Updated dependencies [71b8079]
- Updated dependencies [81b0923]
- Updated dependencies [d77a865]
- Updated dependencies [b23677f]
- Updated dependencies [a1dadb4]
- Updated dependencies [7b61dc8]
- Updated dependencies [4e1f338]
- Updated dependencies [707146a]
- Updated dependencies [11cb9f6]
- Updated dependencies [5236f0d]
- Updated dependencies [6a59684]
- Updated dependencies [c6fde08]
- Updated dependencies [bc213b1]
- Updated dependencies [ec87368]
- Updated dependencies [26bef2a]
- Updated dependencies [a1dadb4]
- Updated dependencies [5363490]
- Updated dependencies [ddac560]
- Updated dependencies [7a85d8d]
- Updated dependencies [2391e13]
- Updated dependencies [2f03bb2]
- Updated dependencies [ddf7081]
- Updated dependencies [04fb410]
- Updated dependencies [fed2225]
- Updated dependencies [a7a5763]
- Updated dependencies [e52be70]
- Updated dependencies [e104409]
- Updated dependencies [29cb92f]
- Updated dependencies [7bf8abe]
- Updated dependencies [474c4cb]
- Updated dependencies [524f2f4]
- Updated dependencies [b5c8da4]
- Updated dependencies [7378f05]
- Updated dependencies [65c60d4]
- Updated dependencies [644b1f2]
- Updated dependencies [bdb0150]
- Updated dependencies [644b1f2]
- Updated dependencies [a76b936]
- Updated dependencies [79d296f]
- Updated dependencies [2229e1a]
- Updated dependencies [50f634b]
- Updated dependencies [88e7806]
- Updated dependencies [2060c47]
- Updated dependencies [b43b4dc]
- Updated dependencies [ccb0d35]
- Updated dependencies [57fb2a3]
- Updated dependencies [f7ccc57]
- Updated dependencies [d531e88]
- Updated dependencies [fbbfdda]
- Updated dependencies [f916304]
- Updated dependencies [7b1badf]
- Updated dependencies [fdee86f]
- Updated dependencies [f282fc2]
- Updated dependencies [a49df38]
- Updated dependencies [353292c]
- Updated dependencies [922d2d3]
- Updated dependencies [52fafa4]
- Updated dependencies [45063a8]
- Updated dependencies [711b1fa]
- Updated dependencies [f4ffb25]
- Updated dependencies [40780b4]
- Updated dependencies [6218e9e]
- Updated dependencies [644b7ab]
- Updated dependencies [2170466]
- Updated dependencies [bac361a]
- Updated dependencies [d867044]
- Updated dependencies [6a24221]
- Updated dependencies [f251b0d]
- Updated dependencies [ee91edf]
- Updated dependencies [38b99fa]
- Updated dependencies [e868ed4]
- Updated dependencies [cf16424]
- Updated dependencies [ecaebc3]
- Updated dependencies [c8b457a]
- Updated dependencies [2479fe6]
- Updated dependencies [31a13bc]
- Updated dependencies [fbbfdda]
- Updated dependencies [5b86df0]
- Updated dependencies [4ba3e5e]
- Updated dependencies [2279caf]
  - @aceshooting/lyra-ui@31.0.0

## 1.3.1

### Patch Changes

- 5481ded: Preserve resource-limit diagnostics when a schema exceeds JSON admission budgets, including the original error code and path. Unsafe or malformed schemas remain rejected as `schema.invalid`.

  Clarify that `maxNodes` counts JSON values in input and schema snapshots and separately bounds schema validation work, rather than rendered components.
- Updated dependencies [630bae1]
- Updated dependencies [9a6b7bb]
- Updated dependencies [ee377e2]
- Updated dependencies [5afdde7]
- Updated dependencies [4bcb093]
- Updated dependencies [80e85b6]
- Updated dependencies [a1cde90]
- Updated dependencies [ee377e2]
- Updated dependencies [df2c163]
- Updated dependencies [6113927]
- Updated dependencies [4c6b8d9]
- Updated dependencies [8d430ea]
- Updated dependencies [5979980]
- Updated dependencies [7f8a11f]
- Updated dependencies [c77649c]
- Updated dependencies [36f1381]
- Updated dependencies [f0277da]
- Updated dependencies [cfc6524]
- Updated dependencies [6488a11]
- Updated dependencies [5481ded]
  - @aceshooting/lyra-ui@30.7.0

## 1.3.0

### Minor Changes

- 0bd9ba4: Let a subset catalog leave out optional child roles. `LyraGenComponent` gains `optionalChildren`
  (a subset of `children`); the built-in `alert` (`text`, `button`), `empty` (`button`) and
  `source-card` (`text`) declare theirs, so `subsetCatalog()` accepts `alert` or `empty` without
  `button` in a read-only catalog. The unselected role is removed from that parent's allowed children,
  so generated content placing it there is rejected by `validateView()`. Required child roles
  (`select` to `option`, `source-list` to `source-card`, `chat-viewport` to `chat-message`) still fail
  with `catalog.dependency`. The catalog presets document each role's required and optional companions.

### Patch Changes

- Updated dependencies [0bd9ba4]
- Updated dependencies [0bd9ba4]
  - @aceshooting/lyra-ui@30.6.0

## 1.2.0

### Minor Changes

- d2a48f9: Add opt-in error isolation. With `recovery: 'isolate'`, `validateView`, `applyViewPatch`, the JSON
  and completion parse routes, the AI SDK bridge, chat options and `<lr-gen-view recovery="isolate">`
  replace a component-local failure (unknown role, invalid or missing property, invalid text or slot,
  disallowed child, missing accessible name, invalid block content) by an in-place fallback with part
  `isolated` and the localized invalid-view message, and report it in `isolated` plus warning
  diagnostics. Identity, binding, action, URL and security, budget and root failures still reject the
  whole view, and identities are never renamed. Strict rejection remains the default; persist the
  original input and isolate again on load.

  Add `answerBlocksCatalog()`, an opt-in catalog overlay with three composite answer blocks:
  `kpi-row` (one to six metrics rendered as stat cards), `comparison` (rendered as a table) and
  `steps` (a read-only stepper). Blocks expand during validation into existing components with
  deterministic child identities; existing catalogs and stored views are unchanged.

### Patch Changes

- Updated dependencies [13b4c5d]
  - @aceshooting/lyra-ui@30.5.0

## 1.1.0

### Minor Changes

- 348dba9: Saved dashboards no longer become unreadable after many revisions: records are validated against record-level bounds, and the new `maxHistory` store option (default 100) prunes the oldest drafts while keeping the current revision and every publication. `delete` works for oversized legacy records.

  Fix recovery and navigation edge cases: a component type that failed on bad data renders again once a later revision is valid; a rejected push keeps the already completed prose and islands beside its diagnostic; `refresh()` asks the leave guard before unmounting and keeps the screen and route when the answer is to stay; rejected `enter` or `back` no longer cancels a pending navigation; one throwing shared-state listener no longer prevents the others from receiving the committed update.

  Streaming, JSON input, rendering and live data do less repeated work: chunk scanning no longer copies the accumulated source, JSON streams compare character codes and skip a redundant second parse, unchanged views are recognized by identity before structural comparison, prepared component inputs are compared per property, binding ownership and state creation avoid quadratic walks, and SSR restoration watches only the container's ancestors. Live-data and shared dashboard snapshots are now deep-frozen and shared between listeners instead of copied for each one; their types were already read-only, so code that mutated them at runtime must copy first.

  The guided demo example now shows each scripted reply once.

## 1.0.0

### Major Changes

- c8fab8e: Establish the 1.x compatibility contract for constrained generated views, interactive chat, saved and live dashboards, static semantic SSR, and the documented SDK and protocol profiles. The A2UI candidate artifact entry remains experimental. Replace wildcard imports with the documented explicit entry points; supported public imports remain available.

  Add deterministic Markets, Weather, and Travel Budget walkthroughs with authored prompts, streamed replies, follow-up actions, cancellation, replay, and host-provided translations. Expand input-route, localization, restoration, declaration, and packed-example checks, and add reproducible browser performance and memory qualification tools. These examples require no model credentials and do not claim provider quality or token-cost results.

## 0.1.0

Initial experimental release. The package guides document the supported profiles and
qualification limits.

- Restricted Lyra Markup and JSON input, reviewed catalogs, schemas, diagnostics and bounded parsing.
- Incremental generated views, local and controlled form state, host-authorized actions and repairs.
- Chat integration, replay tooling and portable dashboard, revision and host-persistence contracts.
- Keyboard focus return after host approval cancellation, preserving focus deliberately moved elsewhere.
- Live-dashboard selection binds to loaded chart and table controls, including delayed role loaders.
- Versioned A2UI processing with explicit capability limits and independent protocol fixtures.

The package does not provide model credentials, a hosted generation service, application identity
or a production dashboard database. Stored definitions have explicit versions and must be validated
against the host's selected catalog before use.
