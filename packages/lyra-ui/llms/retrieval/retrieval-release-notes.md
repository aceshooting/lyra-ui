## Current event migration

Listen for `lr-entity-select` from community cards and relationship paths, and for
`lr-selection-change` from retrieval results and the source picker. Dashboard events are
`lr-metric-change-request`, `lr-slice-change-request` and `lr-run-activate`. Disclosure controls emit
`lr-toggle` with `expanded` and, for an item, `itemId`; the older component-specific event names are
no longer emitted. The composite panels (`lr-entity-dossier`, `lr-memory-panel`,
`lr-provenance-panel`, `lr-retrieval-trace`) emit only `lr-retrieval-disclosure-change`. The `lyra-v25` migration profile reports detail or event-reach changes that
cannot be rewritten mechanically.

## Breaking changes in 23.0.0

Retrieval components now use only their canonical density and visibility properties: use `size="s"`
instead of `compact`, and the documented `without-*` properties instead of the former positive or
`hide-*` aliases. Graph data and selection use `edges`, `selectedEdgeIds`, and `dimmedEdgeIds`;
use `edge-distance`, `with-edge-labels`, and explorer `query`. Source-card headings use `heading`;
native `title` remains an independent browser tooltip.

Listen for `lr-edge-enter`/`lr-edge-leave` with `edgeId`, `lr-community-activate`,
`lr-toggle` for chunk disclosures, and `lr-retrieval-disclosure-change` for memory disclosures; the aliases removed in that release are no
longer emitted. Graph and explorer use `lr-node-activate`/`lr-edge-activate`. Style graph
nodes and edges with `--lr-graph-node-fill` and `--lr-graph-edge-color`; the old token fallbacks are removed.
