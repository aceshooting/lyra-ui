---
"@aceshooting/lyra-gen": major
---

JSON and OpenAPI viewers accept ordinary documents, and live data, saved dashboards and AG-UI streams follow their options.

- `json-viewer` and `openapi-viewer` accept documents with keys such as `url` and `href`. One such key refused the whole view. A role of your own can allow this for a property that its element only shows, with the new `displayData`; every other property still refuses such keys.
- The description of `openapi-viewer` tells the model how deep a specification may be.
- **Breaking:** `LyraGenRepairWorkflowOptions` no longer has `recovery`, `maxIsolated` and `requireIntactSection`, which `repairView()` ignored. Migration: remove them from the call.
- `DashboardStore` and `validateDashboardDefinition()` take `legacy: true` to open dashboards stored in an older shape of a role.
- `createAgUiViewReducer()` applies `maxIsolated` and `requireIntactSection`. It ignored both.
- `LiveDataController` and `LyraGenScriptedConversation`: when a listener causes a newer state, the others no longer get the older one after it, and a listener that was removed meanwhile is not called.
- `buildRefinementPrompt()` tells the model that replacing a node discards host state that the prompt does not show.
