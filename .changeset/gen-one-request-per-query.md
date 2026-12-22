---
'@aceshooting/lyra-gen': minor
---

`<lr-gen-view>` with much data:

- Nodes that ask the same data query with the same parameters share one request to the query provider. `nodeId` in the request names the node that asked first, and the request is aborted once no node uses it.
- A `repeat` keeps the rendered view within `maxComponents`: it shows its first item and as many more as the limit leaves room for. One `lr-gen-error` with `rejected: false` and a `limit.components` warning names the repeat. Before, a long list could render many times the limit.
- Previews of a long streamed view keep arriving at a steady pace instead of further and further apart.
