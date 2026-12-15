import {
  getOwnDataDescriptor,
  ownDataDescriptorValue,
  projectFrozenRows,
  readOwnArrayLength,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from './data-descriptors.js';

export const MAX_PROJECTED_QUEUE_ITEMS = 10_000;
export const MAX_PROJECTED_QUEUE_ATTACHMENTS = 10_000;

interface QueueAttachmentBudget {
  remaining: number;
  readonly onTruncate?: (omitted: number) => void;
}

export interface CanonicalPromptQueueAttachment {
  readonly id: string;
  readonly name: string;
  readonly mimeType?: string;
  readonly uri?: string;
  readonly version?: string;
}

export interface ProjectedPromptQueueItem {
  id: string;
  value: string;
  attachments?: readonly CanonicalPromptQueueAttachment[];
  createdAt?: number;
  metadata?: Record<string, unknown>;
}

/** An admitted row keeps its source only as an opaque identity. All later reads use copied data. */
export interface CanonicalPromptQueueItem {
  readonly source: ProjectedPromptQueueItem;
  readonly id: string;
  readonly value: string;
  readonly attachments?: readonly CanonicalPromptQueueAttachment[];
  readonly createdAt?: number;
  readonly metadata?: unknown;
}

const canonicalByExportedItem = new WeakMap<object, CanonicalPromptQueueItem>();
const exportedItems = new WeakMap<CanonicalPromptQueueItem, ProjectedPromptQueueItem>();

export const EMPTY_CANONICAL_PROMPT_QUEUE_ITEMS: readonly CanonicalPromptQueueItem[] = Object.freeze([]);

function projectPromptQueueAttachment(value: unknown): CanonicalPromptQueueAttachment | undefined {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const idDescriptor = getOwnDataDescriptor(value, 'id');
    const nameDescriptor = getOwnDataDescriptor(value, 'name');
    const mimeTypeDescriptor = getOwnDataDescriptor(value, 'mimeType');
    const uriDescriptor = getOwnDataDescriptor(value, 'uri');
    const versionDescriptor = getOwnDataDescriptor(value, 'version');
    if (
      [idDescriptor, nameDescriptor, mimeTypeDescriptor, uriDescriptor, versionDescriptor]
        .some((descriptor) => descriptor === UNSAFE_OWN_DATA_DESCRIPTOR)
    ) return undefined;

    const id = ownDataDescriptorValue(idDescriptor);
    const name = ownDataDescriptorValue(nameDescriptor);
    if (typeof id !== 'string' || id.trim().length === 0 || typeof name !== 'string') return undefined;

    const mimeType = ownDataDescriptorValue(mimeTypeDescriptor);
    const uri = ownDataDescriptorValue(uriDescriptor);
    const version = ownDataDescriptorValue(versionDescriptor);
    return Object.freeze({
      id,
      name,
      ...(typeof mimeType === 'string' ? { mimeType } : {}),
      ...(typeof uri === 'string' ? { uri } : {}),
      ...(typeof version === 'string' ? { version } : {}),
    });
  } catch {
    return undefined;
  }
}

function projectPromptQueueAttachments(
  value: unknown,
  budget: QueueAttachmentBudget,
): readonly CanonicalPromptQueueAttachment[] | undefined {
  try {
    if (!Array.isArray(value)) return undefined;
    const sourceLength = readOwnArrayLength(value);
    if (sourceLength === undefined) return undefined;

    const attachments: CanonicalPromptQueueAttachment[] = [];
    const length = Math.min(sourceLength, budget.remaining);
    if (length < sourceLength) budget.onTruncate?.(sourceLength - length);
    for (let index = 0; index < length; index += 1) {
      budget.remaining--;
      const descriptor = getOwnDataDescriptor(value, String(index));
      if (
        descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
        descriptor === UNSAFE_OWN_DATA_DESCRIPTOR
      ) continue;
      const attachment = projectPromptQueueAttachment(descriptor.value);
      if (attachment) attachments.push(attachment);
    }
    return Object.freeze(attachments);
  } catch {
    return undefined;
  }
}

function projectPromptQueueItem(
  value: unknown,
  budget: QueueAttachmentBudget,
  seenIds: Set<string>,
): CanonicalPromptQueueItem | undefined {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const owned = canonicalByExportedItem.get(value);
    if (owned) {
      if (seenIds.has(owned.id)) return undefined;
      if ((owned.attachments?.length ?? 0) <= budget.remaining) {
        seenIds.add(owned.id);
        budget.remaining -= owned.attachments?.length ?? 0;
        return owned;
      }
    }
    const idDescriptor = getOwnDataDescriptor(value, 'id');
    const valueDescriptor = getOwnDataDescriptor(value, 'value');
    const attachmentsDescriptor = getOwnDataDescriptor(value, 'attachments');
    const createdAtDescriptor = getOwnDataDescriptor(value, 'createdAt');
    const metadataDescriptor = getOwnDataDescriptor(value, 'metadata');
    if (
      [idDescriptor, valueDescriptor, attachmentsDescriptor, createdAtDescriptor, metadataDescriptor]
        .some((descriptor) => descriptor === UNSAFE_OWN_DATA_DESCRIPTOR)
    ) return undefined;

    const id = ownDataDescriptorValue(idDescriptor);
    const prompt = ownDataDescriptorValue(valueDescriptor);
    if (typeof id !== 'string' || id.trim().length === 0 || typeof prompt !== 'string') return undefined;
    if (seenIds.has(id)) return undefined;
    seenIds.add(id);

    const attachmentsValue = ownDataDescriptorValue(attachmentsDescriptor);
    const attachments = attachmentsDescriptor === MISSING_OWN_DATA_DESCRIPTOR || attachmentsValue === undefined
      ? undefined
      : projectPromptQueueAttachments(attachmentsValue, budget);
    const createdAt = ownDataDescriptorValue(createdAtDescriptor);
    const metadata = ownDataDescriptorValue(metadataDescriptor);
    return Object.freeze({
      source: value as ProjectedPromptQueueItem,
      id,
      value: prompt,
      ...(attachments === undefined ? {} : { attachments }),
      ...(typeof createdAt === 'number' && Number.isFinite(createdAt) ? { createdAt } : {}),
      ...(metadata !== undefined ? { metadata } : {}),
    });
  } catch {
    return undefined;
  }
}

/** Projects a bounded, descriptor-safe prompt queue sharing one attachment budget across all rows.
 *  Each row is validated before deduplicating by `id`, and opaque `metadata` retains identity. */
export function projectPromptQueueItems(
  value: unknown,
  onTruncate?: (omitted: number) => void,
): readonly CanonicalPromptQueueItem[] {
  const budget: QueueAttachmentBudget = { remaining: MAX_PROJECTED_QUEUE_ATTACHMENTS, onTruncate };
  const seenIds = new Set<string>();
  return projectFrozenRows(
    value,
    (entry) => projectPromptQueueItem(entry, budget, seenIds),
    MAX_PROJECTED_QUEUE_ITEMS,
    EMPTY_CANONICAL_PROMPT_QUEUE_ITEMS,
    (item) => item.id,
  );
}

/** Canonical attachment records already implement the closed DocumentRef schema and are frozen.
 *  Keep those arrays and unchanged exported rows stable across complete controlled proposals. */
export function toPromptQueueItem(
  item: CanonicalPromptQueueItem,
  value = item.value,
): ProjectedPromptQueueItem {
  let exported = exportedItems.get(item);
  if (!exported) {
    exported = Object.freeze({
      id: item.id,
      value: item.value,
      ...(item.attachments === undefined ? {} : { attachments: item.attachments }),
      ...(item.createdAt === undefined ? {} : { createdAt: item.createdAt }),
      ...(item.metadata === undefined ? {} : { metadata: item.metadata as Record<string, unknown> }),
    });
    exportedItems.set(item, exported);
    canonicalByExportedItem.set(exported, item);
  }
  if (value === item.value) return exported;
  const edited = Object.freeze({ ...exported, value });
  const canonical = Object.freeze({ ...item, source: edited, value });
  canonicalByExportedItem.set(edited, canonical);
  exportedItems.set(canonical, edited);
  return edited;
}
