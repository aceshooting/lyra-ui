import { PUBLIC_COLLECTION_ENTRY_LIMIT } from '../../../internal/collection-policy.js';
import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
  isPlainDataRecord,
  readOwnArrayLength,
  readOwnDataValue,
} from '../../../internal/data-descriptors.js';
import {
  getDateTimeFormat,
  getDefaultPluralRules,
  getMessageNumberFormat,
} from '../../../internal/intl-cache.js';
import type { LyraLocaleStrings, LyraMessage, LyraPluralCategory } from '../../../internal/localization.js';
import { finiteCount, finiteInteger } from '../../../internal/numbers.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { safeMediaSrc, safeMediaSrcFor, type UrlOwner } from '../../../internal/safe-url.js';
import { normalizeLyraTimestamp, type LyraTimestamp } from '../timestamp.js';

/** Default maximum visual nesting depth before replies flatten at the deepest rail. */
export const DEFAULT_MAX_DEPTH = 3;
/** Upper bound on visual nesting depth so extreme inputs cannot collapse layout width. */
export const MAX_THREAD_DEPTH = 10;
/** Maximum distinct reactions admitted per comment. */
const MAX_REACTIONS_PER_COMMENT = 64;

/** A single reaction pill on a comment. */
export interface LyraCommentReaction {
  readonly emoji: string;
  readonly label?: string;
  readonly count: number;
  readonly reacted?: boolean;
}

/** A single comment entry in a thread. */
export interface LyraComment {
  readonly id: string;
  readonly parentId?: string | null;
  readonly author: string;
  readonly authorBadge?: string;
  readonly avatarSrc?: string;
  readonly avatarInitials?: string;
  readonly timestamp?: LyraTimestamp;
  readonly body: string;
  readonly edited?: boolean;
  readonly reactions?: readonly LyraCommentReaction[];
  readonly editable?: boolean;
  readonly deletable?: boolean;
}

/** Detail carried by `lr-comment-submit`. */
export interface LyraCommentSubmitDetail {
  readonly body: string;
  readonly parentId: string | null;
}

/** Detail carried by `lr-comment-edit`. */
export interface LyraCommentEditDetail {
  readonly commentId: string;
  readonly body: string;
}

/** Detail carried by `lr-comment-delete`. */
export interface LyraCommentDeleteDetail {
  readonly commentId: string;
}

/** Detail carried by `lr-comment-react`. */
export interface LyraCommentReactDetail {
  readonly commentId: string;
  readonly emoji: string;
  readonly reacted: boolean;
}

/** Detail carried by cancelable `lr-thread-resolve`. */
export interface LyraThreadResolveDetail {
  readonly resolved: boolean;
}

/** Typed event map for `<lr-comment-thread>`. */
export interface LyraCommentThreadEventMap {
  'lr-comment-submit': CustomEvent<LyraCommentSubmitDetail>;
  'lr-comment-edit': CustomEvent<LyraCommentEditDetail>;
  'lr-comment-delete': CustomEvent<LyraCommentDeleteDetail>;
  'lr-comment-react': CustomEvent<LyraCommentReactDetail>;
  'lr-thread-resolve': CustomEvent<LyraThreadResolveDetail>;
}

/** Validated, frozen reaction entry used during rendering. */
export interface NormalizedCommentReaction {
  readonly emoji: string;
  readonly label: string;
  readonly count: number;
  readonly reacted: boolean;
}

/** Validated, frozen comment entry used during rendering. */
export interface NormalizedComment {
  readonly id: string;
  readonly parentId: string | null;
  readonly author: string;
  readonly authorBadge: string;
  readonly avatarSrc: string | null;
  readonly avatarInitials: string;
  readonly timestamp: Date | undefined;
  readonly body: string;
  readonly edited: boolean;
  readonly reactions: readonly NormalizedCommentReaction[];
  readonly editable: boolean;
  readonly deletable: boolean;
}

/** One entry in the cycle-free preorder rendering list. */
export interface CommentThreadEntry {
  readonly comment: NormalizedComment;
  readonly depth: number;
  readonly rawDepth: number;
  readonly parentAuthor: string | null;
  readonly flattened: boolean;
}

/** Component-specific English defaults not yet promoted into the shared catalog. */
const DEFAULT_COMMENT_THREAD_STRINGS = Object.freeze({
  commentThreadLabel: 'Comment thread',
  commentThreadEmpty: 'No comments yet',
  commentThreadResolved: 'Thread resolved',
  commentThreadResolvedCount: Object.freeze({
    one: 'Thread resolved ({count} comment)',
    other: 'Thread resolved ({count} comments)',
  }),
  commentThreadResolve: 'Resolve',
  commentThreadReopen: 'Reopen',
  commentThreadResolvedAnnounce: 'Thread resolved.',
  commentThreadReopenedAnnounce: 'Thread reopened.',
  commentThreadReply: 'Reply',
  commentThreadReplyTo: 'Replying to {author}',
  commentThreadCancelReply: 'Cancel reply',
  commentThreadDelete: 'Delete',
  commentThreadSave: 'Save',
  commentThreadPost: 'Comment',
  commentThreadComposerPlaceholder: 'Write a comment…',
  commentThreadEditLabel: 'Edit comment',
  commentThreadEdited: 'Edited',
  commentThreadReactionsLabel: 'Reactions',
  commentThreadReactionLabel: '{label}, {count}',
  commentThreadCommentAdded: 'Comment submitted.',
  commentThreadCommentEdited: 'Comment updated.',
  commentThreadCommentDeleted: 'Comment deleted.',
  commentThreadInputLimit: 'Some comments were omitted because an input limit was reached.',
} satisfies Record<string, LyraMessage>);

export type CommentThreadMessageKey = keyof typeof DEFAULT_COMMENT_THREAD_STRINGS;

function selectMessageTemplate(
  message: LyraMessage,
  locale: string,
  values?: Record<string, string | number>,
): string {
  if (typeof message === 'string') return message;
  const rawCount = values?.['count'];
  const numericCount = typeof rawCount === 'number' && Number.isFinite(rawCount) ? rawCount : 0;
  const category = getDefaultPluralRules(locale).select(numericCount) as LyraPluralCategory;
  const chosen = category === 'other' ? message.other : readOwnDataValue(message, category);
  return typeof chosen === 'string' ? chosen : message.other;
}

function isUsableMessage(value: unknown): value is LyraMessage {
  if (typeof value === 'string') return true;
  if (!isPlainDataRecord(value)) return false;
  return typeof readOwnDataValue(value, 'other') === 'string';
}

/** Resolves a component-specific message checking instance `.strings` overrides first. */
export function resolveCommentThreadMessage(
  strings: LyraLocaleStrings | undefined,
  key: CommentThreadMessageKey,
  locale: string,
  values?: Record<string, string | number>,
): string {
  const override = strings ? readOwnDataValue(strings, key) : undefined;
  const message: LyraMessage = isUsableMessage(override)
    ? override
    : DEFAULT_COMMENT_THREAD_STRINGS[key];
  const template = selectMessageTemplate(message, locale, values);
  if (!values) return template;
  const numberFormat = getMessageNumberFormat(locale);
  return template.replace(/\{(\w+)\}/g, (match, token: string) => {
    if (!Object.hasOwn(values, token)) return match;
    const raw = values[token];
    if (typeof raw === 'number') return Number.isFinite(raw) ? numberFormat.format(raw) : '0';
    return String(raw);
  });
}

/** Derives up to two uppercase initials from an explicit override or author display name. */
export function extractInitials(author: string, explicit?: string): string {
  if (typeof explicit === 'string') {
    const trimmed = explicit.trim();
    if (trimmed !== '') return Array.from(trimmed.toUpperCase()).slice(0, 2).join('');
  }
  const clean = author.trim();
  if (clean === '') return '?';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const first = Array.from(words[0]!.toUpperCase())[0]!;
    const last = Array.from(words[words.length - 1]!.toUpperCase())[0]!;
    return Array.from(`${first}${last}`).slice(0, 2).join('');
  }
  return Array.from(words[0]!.toUpperCase()).slice(0, 2).join('');
}

function normalizeReactions(raw: unknown): readonly NormalizedCommentReaction[] {
  if (!isRuntimeArray(raw)) return Object.freeze([]);
  const length = readOwnArrayLength(raw);
  if (length === undefined || length === 0) return Object.freeze([]);
  const limit = Math.min(length, MAX_REACTIONS_PER_COMMENT);
  const output: NormalizedCommentReaction[] = [];
  const seenEmoji = new Set<string>();
  for (let index = 0; index < limit; index += 1) {
    const descriptor = getOwnDataDescriptor(raw, String(index));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) {
      continue;
    }
    const entry = descriptor.value;
    if (!isPlainDataRecord(entry)) continue;
    const rawEmoji = readOwnDataValue(entry, 'emoji');
    if (typeof rawEmoji !== 'string') continue;
    const emoji = rawEmoji.trim();
    if (emoji === '' || seenEmoji.has(emoji)) continue;
    const rawCount = readOwnDataValue(entry, 'count');
    if (typeof rawCount !== 'number') continue;
    const count = finiteCount(rawCount, 0);
    const rawLabel = readOwnDataValue(entry, 'label');
    const label = typeof rawLabel === 'string' && rawLabel.trim() !== '' ? rawLabel.trim() : emoji;
    const rawReacted = readOwnDataValue(entry, 'reacted');
    seenEmoji.add(emoji);
    output.push(Object.freeze({
      emoji,
      label,
      count,
      reacted: rawReacted === true,
    }));
  }
  return Object.freeze(output);
}

/** Projects untrusted caller comments into a bounded, deduplicated, safe array. */
export function normalizeComments(
  rawComments: unknown,
  owner?: UrlOwner,
): readonly NormalizedComment[] {
  if (!isRuntimeArray(rawComments)) return Object.freeze([]);
  const length = readOwnArrayLength(rawComments);
  if (length === undefined || length === 0) return Object.freeze([]);
  const limit = Math.min(length, PUBLIC_COLLECTION_ENTRY_LIMIT);
  const output: NormalizedComment[] = [];
  const seenIds = new Set<string>();

  for (let index = 0; index < limit; index += 1) {
    const descriptor = getOwnDataDescriptor(rawComments, String(index));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) {
      continue;
    }
    const entry = descriptor.value;
    if (!isPlainDataRecord(entry)) continue;

    const rawId = readOwnDataValue(entry, 'id');
    if (typeof rawId !== 'string' || rawId.trim() === '' || seenIds.has(rawId)) continue;

    const rawAuthor = readOwnDataValue(entry, 'author');
    const rawBody = readOwnDataValue(entry, 'body');
    if (typeof rawAuthor !== 'string' || typeof rawBody !== 'string') continue;

    const rawParentId = readOwnDataValue(entry, 'parentId');
    const parentId =
      typeof rawParentId === 'string' && rawParentId.trim() !== '' ? rawParentId : null;

    const rawBadge = readOwnDataValue(entry, 'authorBadge');
    const authorBadge = typeof rawBadge === 'string' ? rawBadge.trim() : '';

    const rawAvatarSrc = readOwnDataValue(entry, 'avatarSrc');
    const avatarSrc =
      typeof rawAvatarSrc === 'string' && rawAvatarSrc.trim() !== ''
        ? (owner ? safeMediaSrcFor(owner, rawAvatarSrc) : safeMediaSrc(rawAvatarSrc))
        : null;

    const rawInitials = readOwnDataValue(entry, 'avatarInitials');
    const avatarInitials = extractInitials(
      rawAuthor,
      typeof rawInitials === 'string' ? rawInitials : undefined,
    );

    const rawTimestamp = readOwnDataValue(entry, 'timestamp');
    const timestamp =
      rawTimestamp === undefined || rawTimestamp === null
        ? undefined
        : normalizeLyraTimestamp(rawTimestamp as LyraTimestamp);

    const edited = readOwnDataValue(entry, 'edited') === true;
    const editable = readOwnDataValue(entry, 'editable') === true;
    const deletable = readOwnDataValue(entry, 'deletable') === true;
    const reactions = normalizeReactions(readOwnDataValue(entry, 'reactions'));

    seenIds.add(rawId);
    output.push(Object.freeze({
      id: rawId,
      parentId,
      author: rawAuthor.trim() || rawAuthor,
      authorBadge,
      avatarSrc,
      avatarInitials,
      timestamp,
      body: rawBody,
      edited,
      reactions,
      editable,
      deletable,
    }));
  }

  return Object.freeze(output);
}

/**
 * Builds a deterministic, cycle-safe preorder list from normalized comments.
 *
 * - Orphaned `parentId` references and self-parent references promote cleanly to root level.
 * - Multi-node cycles break deterministically at the earliest-in-input-order cycle member so every
 *   valid comment remains visible and appears exactly once.
 * - Replies deeper than `maxDepth` clamp visually to `maxDepth` while recording `flattened: true`
 *   and `parentAuthor` so narrow viewports stay readable without losing reply context.
 */
export function buildCommentTree(
  comments: readonly NormalizedComment[],
  maxDepth: number = DEFAULT_MAX_DEPTH,
): readonly CommentThreadEntry[] {
  if (comments.length === 0) return Object.freeze([]);
  const safeMaxDepth = finiteInteger(maxDepth, DEFAULT_MAX_DEPTH, 0, MAX_THREAD_DEPTH);

  const byId = new Map<string, NormalizedComment>();
  const indexById = new Map<string, number>();
  for (let index = 0; index < comments.length; index += 1) {
    const comment = comments[index]!;
    byId.set(comment.id, comment);
    indexById.set(comment.id, index);
  }

  const attachedParent = new Map<string, string | null>();
  for (const comment of comments) {
    const validParent =
      comment.parentId !== null &&
      comment.parentId !== comment.id &&
      byId.has(comment.parentId)
        ? comment.parentId
        : null;
    attachedParent.set(comment.id, validParent);
  }

  // Iterative cycle-breaking pass: 0 = unvisited, 1 = visiting, 2 = settled.
  const visitState = new Map<string, 0 | 1 | 2>();
  for (const comment of comments) {
    if (visitState.get(comment.id) === 2) continue;
    const path: string[] = [];
    const pathPosition = new Map<string, number>();
    let cursor: string | null = comment.id;

    while (cursor !== null) {
      const state = visitState.get(cursor) ?? 0;
      if (state === 2) break;
      if (state === 1) {
        const cycleStart = pathPosition.get(cursor)!;
        let earliestId = path[cycleStart]!;
        let earliestIndex = indexById.get(earliestId)!;
        for (let pos = cycleStart + 1; pos < path.length; pos += 1) {
          const candidateId = path[pos]!;
          const candidateIndex = indexById.get(candidateId)!;
          if (candidateIndex < earliestIndex) {
            earliestIndex = candidateIndex;
            earliestId = candidateId;
          }
        }
        attachedParent.set(earliestId, null);
        break;
      }
      visitState.set(cursor, 1);
      pathPosition.set(cursor, path.length);
      path.push(cursor);
      cursor = attachedParent.get(cursor) ?? null;
    }

    for (const id of path) visitState.set(id, 2);
  }

  const childrenByParent = new Map<string | null, NormalizedComment[]>();
  for (const comment of comments) {
    const parentId = attachedParent.get(comment.id) ?? null;
    let bucket = childrenByParent.get(parentId);
    if (!bucket) {
      bucket = [];
      childrenByParent.set(parentId, bucket);
    }
    bucket.push(comment);
  }

  // Iterative preorder traversal so arbitrarily deep chains never overflow the call stack.
  const roots = childrenByParent.get(null)!;
  const stack: Array<{ comment: NormalizedComment; rawDepth: number; parentAuthor: string | null }> = [];
  for (let index = roots.length - 1; index >= 0; index -= 1) {
    stack.push({ comment: roots[index]!, rawDepth: 0, parentAuthor: null });
  }

  const entries: CommentThreadEntry[] = [];
  while (stack.length > 0) {
    const current = stack.pop()!;
    const depth = Math.min(current.rawDepth, safeMaxDepth);
    entries.push(Object.freeze({
      comment: current.comment,
      depth,
      rawDepth: current.rawDepth,
      parentAuthor: current.parentAuthor,
      flattened: current.rawDepth > safeMaxDepth,
    }));
    const children = childrenByParent.get(current.comment.id);
    if (children) {
      for (let index = children.length - 1; index >= 0; index -= 1) {
        stack.push({
          comment: children[index]!,
          rawDepth: current.rawDepth + 1,
          parentAuthor: current.comment.author,
        });
      }
    }
  }

  return Object.freeze(entries);
}

/** Formats a comment timestamp using the shared `Intl.DateTimeFormat` cache. */
export function formatCommentTimestamp(date: Date, locale: string): string {
  return getDateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}
