// Admits a feedback detail record and resolves the record that belongs to each rating.
import { normalizeLabel } from '../../../internal/accessible-name.js';
import {
  getOwnDataDescriptor,
  isObjectValue,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { normalizeLengthLimit } from '../../../internal/length-constraints.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';

const MAX_PROJECTED_FEEDBACK_REASONS = 10_000;

interface ProjectedReason {
  readonly id: string;
  readonly label: string;
}

export interface FeedbackDetailProjection {
  readonly reasons: readonly ProjectedReason[];
  readonly commentable: boolean;
  readonly reasonSelection: 'multiple' | 'single';
  readonly commentMaxLength: number | undefined;
}

export const EMPTY_FEEDBACK_DETAIL_PROJECTION: FeedbackDetailProjection = Object.freeze({
  reasons: Object.freeze([]),
  commentable: false,
  reasonSelection: 'multiple',
  commentMaxLength: undefined,
});

/**
 * Admits only own-data reason fields and copies their later-used values once. The shared ownership
 * boundary protects the outer collection, but schema projection still must not re-read a retained
 * row: it may be an opaque object with accessor-backed fields after a caller bypasses TypeScript.
 */
export function projectFeedbackDetail(detail: unknown): FeedbackDetailProjection {
  if (!isObjectValue(detail)) return EMPTY_FEEDBACK_DETAIL_PROJECTION;
  const selectionDescriptor = getOwnDataDescriptor(detail, 'reasonSelection');
  const limitDescriptor = getOwnDataDescriptor(detail, 'commentMaxLength');
  const reasonSelection = selectionDescriptor !== MISSING_OWN_DATA_DESCRIPTOR &&
    selectionDescriptor !== UNSAFE_OWN_DATA_DESCRIPTOR && selectionDescriptor.value === 'single'
    ? 'single' : 'multiple';
  const commentMaxLength = limitDescriptor !== MISSING_OWN_DATA_DESCRIPTOR &&
    limitDescriptor !== UNSAFE_OWN_DATA_DESCRIPTOR ? normalizeLengthLimit(limitDescriptor.value) : undefined;
  const reasonsDescriptor = getOwnDataDescriptor(detail, 'reasons');
  const commentableDescriptor = getOwnDataDescriptor(detail, 'commentable');
  const commentable =
    commentableDescriptor !== MISSING_OWN_DATA_DESCRIPTOR &&
    commentableDescriptor !== UNSAFE_OWN_DATA_DESCRIPTOR &&
    commentableDescriptor.value === true;
  const reasonsValue =
    reasonsDescriptor !== MISSING_OWN_DATA_DESCRIPTOR &&
    reasonsDescriptor !== UNSAFE_OWN_DATA_DESCRIPTOR
      ? reasonsDescriptor.value
      : undefined;
  if (!isRuntimeArray(reasonsValue)) {
    return Object.freeze({ reasons: Object.freeze([]), commentable, reasonSelection, commentMaxLength });
  }
  const lengthDescriptor = getOwnDataDescriptor(reasonsValue, 'length');
  if (
    lengthDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
    lengthDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
    typeof lengthDescriptor.value !== 'number' ||
    !Number.isSafeInteger(lengthDescriptor.value) ||
    lengthDescriptor.value < 0
  ) {
    return Object.freeze({ reasons: Object.freeze([]), commentable, reasonSelection, commentMaxLength });
  }
  const reasons: ProjectedReason[] = [];
  const seen = new Set<string>();
  const length = Math.min(lengthDescriptor.value, MAX_PROJECTED_FEEDBACK_REASONS);
  for (let index = 0; index < length; index += 1) {
    const rowDescriptor = getOwnDataDescriptor(reasonsValue, String(index));
    if (
      rowDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      rowDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
      !isObjectValue(rowDescriptor.value)
    )
      continue;
    const row = rowDescriptor.value;
    const idDescriptor = getOwnDataDescriptor(row, 'id');
    const labelDescriptor = getOwnDataDescriptor(row, 'label');
    if (
      idDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      idDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
      labelDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      labelDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
      typeof idDescriptor.value !== 'string'
    )
      continue;
    const id = idDescriptor.value;
    const label = normalizeLabel(labelDescriptor.value);
    if (!label || id.trim().length === 0 || seen.has(id)) continue;
    seen.add(id);
    reasons.push(Object.freeze({ id, label }));
  }
  return Object.freeze({ reasons: Object.freeze(reasons), commentable, reasonSelection, commentMaxLength });
}

/** The rating's own record from a per-rating configuration, read without running caller getters. */
export function ownFeedbackDetail(details: unknown, rating: 'up' | 'down'): unknown {
  if (!isObjectValue(details)) return undefined;
  const entry = getOwnDataDescriptor(details, rating);
  return entry === MISSING_OWN_DATA_DESCRIPTOR || entry === UNSAFE_OWN_DATA_DESCRIPTOR
    ? undefined
    : entry.value ?? undefined;
}

export function hasFeedbackDetailContent(detail: FeedbackDetailProjection): boolean {
  return detail.reasons.length > 0 || detail.commentable;
}
