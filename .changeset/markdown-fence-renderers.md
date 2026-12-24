---
'@aceshooting/lyra-ui': minor
---

- `lr-markdown` and `lr-markdown-core` take `fenceRenderers`, a map from fence language to a function that renders that fence instead of the code block, inside lists and quotes too. It receives the language, the complete source and whether the fence was closed, and can answer later through a promise.
- The code block stays while a fence is arriving, while a promise is pending, and when the renderer returns nothing or fails. A shown output keeps its state and focus while the rest of the document streams, and quotes and the code header's copy button still use the source.
- `createDiagramFenceRenderer()`, from `components/viewers/diagram-viewer/diagram-fence.js`, shows Mermaid fences in `lr-diagram-viewer` and keeps the code block, without an error banner, when the source is not a supported diagram. The viewer loads on first use.
- `lr-streaming-text`, `lr-streaming-text-core` and `lr-message-parts` forward `fenceRenderers`.
