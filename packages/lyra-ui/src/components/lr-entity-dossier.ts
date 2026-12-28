export type {} from './lr-stat.js';
export type { StatRow } from './data/stat/stat.class.js';
export type { LyraTabGroupEventMap } from './layout/tab-group/tab-group.class.js';
export type { LyraChunkInspectorEventMap } from './retrieval/chunk-inspector/chunk-inspector.class.js';
export type { LyraCommunity } from './retrieval/community-card/community-card.class.js';
export type { LyraNeighborListEventMap } from './retrieval/neighbor-list/neighbor-list.class.js';
export type { LyraPathElement } from './retrieval/path-strip/path-strip.class.js';
export type { LyraProvenancePanelDisclosureDetail, LyraProvenancePanelEventMap } from './retrieval/provenance-panel/provenance-panel.class.js';
export type { LyraScoreThresholds } from '../internal/score-tiers.js';
export * from './retrieval/entity-dossier/entity-dossier.class.js';
import { LyraEntityDossier } from './retrieval/entity-dossier/entity-dossier.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
// Every view of an entity shows these, so loading them later would only add requests and a second
// render. `lr-neighbor-list` brings the empty state with it.
import './lr-empty.js';
import './lr-entity-card.js';
import './lr-neighbor-list.js';
import './lr-tab-group.js';
import './lr-tab.js';
import './lr-tab-panel.js';
// Already here; the names let a scoped registry without one of them report it as missing.
const registered = (): Promise<void> => Promise.resolve();
// The confidence stat and the panels of the other tabs register on first use.
defineLazyChildren('entity-dossier', {
  empty: registered,
  'entity-card': registered,
  'neighbor-list': registered,
  'tab-group': registered,
  tab: registered,
  'tab-panel': registered,
  'chunk-inspector': () => import('./lr-chunk-inspector.js'),
  'provenance-panel': () => import('./lr-provenance-panel.js'),
  stat: () => import('./lr-stat.js'),
});
defineElement('entity-dossier', LyraEntityDossier);
