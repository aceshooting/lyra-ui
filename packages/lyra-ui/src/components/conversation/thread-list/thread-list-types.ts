import type { ConversationItemStatus } from '../conversation-item/conversation-item.class.js';
import type { LyraTimestamp } from '../timestamp.js';

export interface LyraChatThread {
  id: string;
  /** Required display/search text. Runtime records without a string title are omitted. */
  title: string;
  excerpt?: string;
  timestamp?: LyraTimestamp;
  pinned?: boolean;
  archived?: boolean;
  /** Background activity shown on the row; `idle` and unset show nothing. */
  status?: ConversationItemStatus;
  /** Replaces the localized text of `status`. */
  statusLabel?: string;
  /** Milliseconds shown beside the status glyph. The application updates it. */
  elapsed?: number;
}

export type ThreadListGrouping = 'date' | 'custom' | 'none';

export type ThreadBucketKey =
  | 'pinned'
  | 'today'
  | 'yesterday'
  | 'previous7'
  | 'previous30'
  | `month:${string}`
  | 'archived';
