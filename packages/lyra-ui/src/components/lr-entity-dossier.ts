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
export type {} from './lr-entity-card.js';
export type {} from './lr-neighbor-list.js';
export type {} from './lr-tab-group.js';
export type {} from './lr-tab-panel.js';
export type {} from './lr-tab.js';
export type {} from './lr-empty.js';
import { LyraEntityDossier } from './retrieval/entity-dossier/entity-dossier.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
defineLazyChildren('entity-dossier', {
  empty: () => import('./lr-empty.js'),
  'entity-card': () => import('./lr-entity-card.js'),
  'neighbor-list': () => import('./lr-neighbor-list.js'),
  'tab-group': () => import('./lr-tab-group.js'),
  tab: () => import('./lr-tab.js'),
  'tab-panel': () => import('./lr-tab-panel.js'),
  'chunk-inspector': () => import('./lr-chunk-inspector.js'),
  'provenance-panel': () => import('./lr-provenance-panel.js'),
  stat: () => import('./lr-stat.js'),
});
defineElement('entity-dossier', LyraEntityDossier);
