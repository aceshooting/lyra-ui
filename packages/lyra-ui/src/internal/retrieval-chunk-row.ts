import type { RetrievalChunk } from '../ai/types.js';
import { normalizeLabel } from './accessible-name.js';

/** Projects a retrieval chunk into a display row with its structured source locator. */
export function toLyraChunk(chunk: RetrievalChunk) {
  const title = normalizeLabel(chunk.source.name);
  return {
    id: chunk.id,
    text: chunk.text,
    score: chunk.score,
    sourceId: chunk.source.id,
    ...(title !== undefined ? { title } : {}),
    ...(chunk.locator ? { anchor: chunk.locator } : {}),
    ...(chunk.locator?.kind === 'page' ? { page: chunk.locator.page } : {}),
  };
}
