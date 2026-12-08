export type { LyraChunk, LyraChunkInspectorEventMap } from './retrieval/chunk-inspector/chunk-inspector.class.js';
export type { LyraCommunity, LyraCommunityCardEventMap } from './retrieval/community-card/community-card.class.js';
export type { LyraEntity } from './retrieval/entity-card/entity-card.class.js';
export type { LyraEntityChipEventMap } from './retrieval/entity-chip/entity-chip.class.js';
export type { LyraPathElement, LyraPathStripEventMap } from './retrieval/path-strip/path-strip.class.js';
export * from './retrieval/provenance-panel/provenance-panel.class.js';
import { LyraProvenancePanel } from './retrieval/provenance-panel/provenance-panel.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
defineLazyChildren('provenance-panel', {
  'entity-chip': () => import('./lr-entity-chip.js'),
  'path-strip': () => import('./lr-path-strip.js'),
  'community-card': () => import('./lr-community-card.js'),
  'chunk-inspector': () => import('./lr-chunk-inspector.js'),
  empty: () => import('./lr-empty.js'),
});
defineElement('provenance-panel', LyraProvenancePanel);
