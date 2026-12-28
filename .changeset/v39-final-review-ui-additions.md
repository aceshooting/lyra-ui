---
"@aceshooting/lyra-ui": minor
---

- `lr-comment-thread`: new cancelable events `lr-comment-submit-request`, `lr-comment-edit-request` and `lr-comment-delete-request`. After `preventDefault()` the text stays in place and nothing is announced. `lr-comment-submit`, `lr-comment-edit` and `lr-comment-delete` follow as before when no listener cancels.
- `lr-knowledge-base-admin`: a custom action button of an ingestion item fires `lr-ingestion-item-action` with `{ itemId, actionId }`. Before, its activation did not leave the element.
- `lr-claim-evidence`: a claim that is not selected and has more than 20 citations has a "Show more" button, `::part(evidence-toggle)`.
- `lr-knowledge-graph-explorer`: `lr-node-enter`, `lr-node-leave`, `lr-edge-enter`, `lr-edge-leave` and `lr-viewport-change` of its graph are typed and documented. They already left the element.
- `lr-graph-legend`, `lr-path-strip` and `lr-mind-map` keep their default name when `label` holds only spaces.
