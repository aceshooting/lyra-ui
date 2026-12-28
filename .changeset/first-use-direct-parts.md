---
"@aceshooting/lyra-ui": patch
---

`lr-knowledge-base-admin`, `lr-context-inspector` and `lr-entity-dossier` load the elements that every filled view shows together with the component again, not after its first render. The first view needs fewer requests and less processor time. Parts that only some views show, such as the ingestion queue, a citation, the confidence figure and the other tabs of the dossier, still load on first use.
