export type { IngestionQueueAction, IngestionQueueStagePresentation } from './retrieval/ingestion-queue/ingestion-queue-presentation.js';
export type { IngestionQueueSource, IngestionStage } from './retrieval/ingestion-queue/ingestion-queue.class.js';
export type { KnowledgeBaseSource, KnowledgeSourceIndexingHealth, KnowledgeSourcePermission, KnowledgeSourceSyncStatus } from './retrieval/knowledge-base/knowledge-base.class.js';
export * from './retrieval/knowledge-base-admin/knowledge-base-admin.class.js';
export type {} from './lr-ingestion-queue.js';
import { LyraKnowledgeBaseAdmin } from './retrieval/knowledge-base-admin/knowledge-base-admin.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
// Every populated Sources tab shows these, so loading them later would only add requests and a
// second render. `lr-knowledge-base` defers the last four for the applications that hide them there.
import './lr-knowledge-base.js';
import './lr-badge.js';
import './lr-button.js';
import './lr-dropdown.js';
import './lr-stat.js';
// The ingestion queue registers the first time its tab opens.
defineLazyChildren('knowledge-base-admin', {
  // Already here; the name lets a scoped registry without this element report it as missing.
  'knowledge-base': () => Promise.resolve(),
  'ingestion-queue': () => import('./lr-ingestion-queue.js'),
});
defineElement('knowledge-base-admin', LyraKnowledgeBaseAdmin);
