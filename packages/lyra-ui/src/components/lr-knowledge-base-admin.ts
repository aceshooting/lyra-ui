export type { IngestionQueueAction, IngestionQueueStagePresentation } from './retrieval/ingestion-queue/ingestion-queue-presentation.js';
export type { IngestionQueueSource, IngestionStage } from './retrieval/ingestion-queue/ingestion-queue.class.js';
export type { KnowledgeBaseSource, KnowledgeSourceIndexingHealth, KnowledgeSourcePermission, KnowledgeSourceSyncStatus } from './retrieval/knowledge-base/knowledge-base.class.js';
export * from './retrieval/knowledge-base-admin/knowledge-base-admin.class.js';
export type {} from './lr-knowledge-base.js';
export type {} from './lr-ingestion-queue.js';
import { LyraKnowledgeBaseAdmin } from './retrieval/knowledge-base-admin/knowledge-base-admin.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
// Both tab panels register the first time their tab opens.
defineLazyChildren('knowledge-base-admin', {
  'knowledge-base': () => import('./lr-knowledge-base.js'),
  'ingestion-queue': () => import('./lr-ingestion-queue.js'),
});
defineElement('knowledge-base-admin', LyraKnowledgeBaseAdmin);
