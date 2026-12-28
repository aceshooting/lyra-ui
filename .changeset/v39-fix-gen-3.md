---
"@aceshooting/lyra-gen": minor
"@aceshooting/lyra-ui": patch
---

Generated views, stored dashboards and the test helpers keep what was asked for.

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
