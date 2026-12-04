---
'@aceshooting/lyra-gen': minor
---

`LyraGenComponent` gains `hostState`: declared properties that carry host runtime state (a loading flag, a failed-load message, a server validation error) are left out of `buildCatalogPrompt()`, `buildRefinementPrompt()`, `describeCatalogRole()`, `exportCatalogArtifact()`, `exportCatalogJsonSchema()`, `exportCatalogRootSchema()` and the provider tools unless called with the new `includeHostState: true`; validation is unchanged, so stored views that set them stay valid. A host-state property must be declared and not required, bound or `hostOwned`. The published roles now mark `table` and `data-grid` `loading`, `error`, `errorHeading` and `errorDescription`, `button` `loading`, `input`, `textarea` and `select` `errorText`, and `search` `loading`, `empty` and `errorText`, so prompts and model-facing schemas for those roles shrink by default; the `data-grid` purpose line and the `search` example no longer mention them.
