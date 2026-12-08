import { normalizeLabel } from '../../../internal/accessible-name.js';
import { ref } from 'lit/directives/ref.js';
import { acquireResolvedAriaRelationship, HostDescriptionController, type ResolvedAriaRelationshipLease } from '../../../internal/aria-controls.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import type { DocumentRef } from '../../../ai/types.js';
import { mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import {
  getOwnDataDescriptor,
  projectFrozenRows,
  readOwnArrayLength,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import { styles } from './prompt-queue.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_promptInputAttachments, LYRA_DEFAULT_promptQueueActionLabel, LYRA_DEFAULT_promptQueueEmpty, LYRA_DEFAULT_promptQueueInputLimit, LYRA_DEFAULT_promptQueueItemAttachments, LYRA_DEFAULT_promptQueueItemLabel, LYRA_DEFAULT_promptQueueItemRemoved, LYRA_DEFAULT_promptQueueLabel, LYRA_DEFAULT_promptQueueSendNow } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_attachmentUntitledFile, LYRA_DEFAULT_moveDown, LYRA_DEFAULT_moveUp, LYRA_DEFAULT_next, LYRA_DEFAULT_paginationApplied, LYRA_DEFAULT_paginationFirstPage, LYRA_DEFAULT_paginationLabel, LYRA_DEFAULT_paginationLastPage, LYRA_DEFAULT_previous, LYRA_DEFAULT_promptQueueAttachmentLimit, LYRA_DEFAULT_remove, LYRA_DEFAULT_reorderItemMoved } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface PromptQueueItem {
  id: string;
  value: string;
  attachments?: readonly DocumentRef[];
  createdAt?: number;
  /** Opaque caller metadata preserved in proposed queue and send-now payloads. */
  metadata?: Record<string, unknown>;
}

export type PromptQueueChangeReason = 'edit' | 'remove' | 'reorder';

export interface PromptQueueChangeDetail {
  items: PromptQueueItem[];
  reason: PromptQueueChangeReason;
  itemId: string;
}

export interface LyraPromptQueueEventMap {
  'lr-queue-change': CustomEvent<LyraEventDetailSnapshot<PromptQueueChangeDetail>>;
  'lr-send-now': CustomEvent<LyraEventDetailSnapshot<{ item: PromptQueueItem }>>;
}

const MAX_PROJECTED_QUEUE_ITEMS = 10_000;
const MAX_PROJECTED_QUEUE_ATTACHMENTS = 10_000;
const QUEUE_PAGE_SIZE = 20;
const ATTACHMENT_PREVIEW_SIZE = 50;
interface QueueAttachmentBudget { remaining: number; readonly onTruncate: (omitted: number) => void; }

interface CanonicalPromptQueueAttachment {
  readonly id: string;
  readonly name: string;
  readonly mimeType?: string;
  readonly uri?: string;
  readonly version?: string;
}

/** An admitted row keeps its source only as an opaque identity. All later reads use copied data. */
interface CanonicalPromptQueueItem {
  readonly source: PromptQueueItem;
  readonly id: string;
  readonly value: string;
  readonly attachments?: readonly CanonicalPromptQueueAttachment[];
  readonly createdAt?: number;
  readonly metadata?: unknown;
}

const canonicalByExportedItem = new WeakMap<object, CanonicalPromptQueueItem>();

const EMPTY_CANONICAL_PROMPT_QUEUE_ITEMS: readonly CanonicalPromptQueueItem[] = Object.freeze([]);

function valueOfDescriptor(descriptor: ReturnType<typeof getOwnDataDescriptor>): unknown {
  return descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR
    ? undefined
    : descriptor.value;
}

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

    const id = valueOfDescriptor(idDescriptor);
    const name = valueOfDescriptor(nameDescriptor);
    if (typeof id !== 'string' || id.trim().length === 0 || typeof name !== 'string') return undefined;

    const mimeType = valueOfDescriptor(mimeTypeDescriptor);
    const uri = valueOfDescriptor(uriDescriptor);
    const version = valueOfDescriptor(versionDescriptor);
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

function projectPromptQueueAttachments(value: unknown, budget: QueueAttachmentBudget): readonly CanonicalPromptQueueAttachment[] | undefined {
  try {
    if (!Array.isArray(value)) return undefined;
    const sourceLength = readOwnArrayLength(value);
    if (sourceLength === undefined) return undefined;

    const attachments: CanonicalPromptQueueAttachment[] = [];
    const length = Math.min(sourceLength, budget.remaining);
    if (length < sourceLength) budget.onTruncate(sourceLength - length);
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

function projectPromptQueueItem(value: unknown, budget: QueueAttachmentBudget): CanonicalPromptQueueItem | undefined {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const owned = canonicalByExportedItem.get(value);
    if (owned && (owned.attachments?.length ?? 0) <= budget.remaining) {
      budget.remaining -= owned.attachments?.length ?? 0;
      return owned;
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

    const id = valueOfDescriptor(idDescriptor);
    const prompt = valueOfDescriptor(valueDescriptor);
    if (typeof id !== 'string' || id.trim().length === 0 || typeof prompt !== 'string') return undefined;

    const attachmentsValue = valueOfDescriptor(attachmentsDescriptor);
    const attachments = attachmentsDescriptor === MISSING_OWN_DATA_DESCRIPTOR || attachmentsValue === undefined
      ? undefined
      : projectPromptQueueAttachments(attachmentsValue, budget);
    const createdAt = valueOfDescriptor(createdAtDescriptor);
    const metadata = valueOfDescriptor(metadataDescriptor);
    return Object.freeze({
      source: value as PromptQueueItem,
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

function projectPromptQueueItems(value: unknown, onTruncate: (omitted: number) => void): readonly CanonicalPromptQueueItem[] {
  const budget: QueueAttachmentBudget = { remaining: MAX_PROJECTED_QUEUE_ATTACHMENTS, onTruncate };
  return projectFrozenRows(
    value,
    entry => projectPromptQueueItem(entry, budget),
    MAX_PROJECTED_QUEUE_ITEMS,
    EMPTY_CANONICAL_PROMPT_QUEUE_ITEMS,
    item => item.id,
  );
}

const exportedItems = new WeakMap<CanonicalPromptQueueItem, PromptQueueItem>();

/** Canonical attachment records already implement the closed DocumentRef schema and are frozen.
 * Keep those arrays and unchanged exported rows stable across complete controlled proposals. */
function toPromptQueueItem(item: CanonicalPromptQueueItem, value = item.value): PromptQueueItem {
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

/**
 * `<lr-prompt-queue>` — a controlled queue of follow-up prompts that can be edited, reordered,
 * removed, or sent immediately while another agent turn is active.
 * Item ids are unique occurrence identities. Empty ids and later duplicate occurrences are
 * ignored before rendering or proposing a mutation, so every `itemId` remains unambiguous.
 * When the host accepts a removal while that row's action owns focus, the equivalent action on
 * the nearest surviving row receives focus; an emptied queue focuses its stable region instead.
 * An accepted reorder keeps focus on the moved row's action, or its nearest enabled one. Once the
 * host's reassigned `items` applies a requested move or removal, the new position
 * (`reorderItemMoved`) or the removal (`promptQueueItemRemoved`) is announced politely.
 * Controlled updates never steal focus when the removed row did not own it.
 *
 * Public item sequences are bounded, frozen snapshots. Admitted item identities remain opaque only
 * while a descriptor-safe projection copies the queue's display and proposal fields once; later
 * rendering and events never reread the source row or its opaque metadata. Create a new collection
 * and reassign it after changes; mutating an assigned array does not update the view.
 * At most 10,000 outer positions and 10,000 attachment positions across the entire assignment
 * are inspected. Internal pages keep every admitted prompt addressable, while each row previews
 * at most 50 retained attachment names. Change events still contain all canonical admitted items.
 *
 * @customElement lr-prompt-queue
 * @event lr-queue-change - A proposed controlled queue update. `detail: { items, reason, itemId }`.
 * @event lr-send-now - Immediate send was requested. `detail: { item }` includes the row's
 *   visible draft while editable, without applying that draft to the controlled queue.
 * @cssprop [--lr-prompt-queue-radius=var(--lr-radius)] - Corner radius of the item surface.
 * @cssprop [--lr-prompt-queue-bg=var(--lr-color-surface)] - Background color of the item surface.
 * @cssprop [--lr-prompt-queue-border-color=var(--lr-color-border-subtle)] - Border color of the item surface.
 * @cssprop [--lr-prompt-queue-padding=var(--lr-space-xs)] - Inner padding of the item surface.
 * @csspart base - The queue wrapper.
 * @csspart heading - The queue heading; omitted when the visible label is empty.
 * @csspart list - The current page of at most 20 admitted queued prompts.
 * @csspart input-limit - The input-admission loss notice for prompts or attachments.
 * @csspart attachment-limit - Retained attachment counts when a row's preview exceeds 50 names.
 * @csspart pagination - Internal queue page controls.
 * @csspart page-status - Localized current page and page count.
 * @csspart page-button - One page navigation button.
 * @csspart item - One queued prompt.
 * @csspart value - Read-only prompt text while `readonly`.
 * @csspart editor - A queued prompt editor.
 * @csspart attachments - The visible attachment-name list for one prompt, named
 *   `Attachments for prompt {index}` (`promptQueueItemAttachments`) while several prompts are queued.
 * @csspart attachment - One attachment name.
 * @csspart actions - One item's action row.
 * @csspart action - Every item action.
 * @csspart empty - The empty state.
 * @status stable
 * @since 7.0.0
 */
export class LyraPromptQueue extends LyraElement<LyraPromptQueueEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    attachmentUntitledFile: LYRA_DEFAULT_attachmentUntitledFile,
    moveDown: LYRA_DEFAULT_moveDown,
    moveUp: LYRA_DEFAULT_moveUp,
    next: LYRA_DEFAULT_next,
    paginationApplied: LYRA_DEFAULT_paginationApplied,
    paginationFirstPage: LYRA_DEFAULT_paginationFirstPage,
    paginationLabel: LYRA_DEFAULT_paginationLabel,
    paginationLastPage: LYRA_DEFAULT_paginationLastPage,
    previous: LYRA_DEFAULT_previous,
    promptInputAttachments: LYRA_DEFAULT_promptInputAttachments,
    promptQueueActionLabel: LYRA_DEFAULT_promptQueueActionLabel,
    promptQueueAttachmentLimit: LYRA_DEFAULT_promptQueueAttachmentLimit,
    promptQueueEmpty: LYRA_DEFAULT_promptQueueEmpty,
    promptQueueInputLimit: LYRA_DEFAULT_promptQueueInputLimit,
    promptQueueItemAttachments: LYRA_DEFAULT_promptQueueItemAttachments,
    promptQueueItemLabel: LYRA_DEFAULT_promptQueueItemLabel,
    promptQueueItemRemoved: LYRA_DEFAULT_promptQueueItemRemoved,
    promptQueueLabel: LYRA_DEFAULT_promptQueueLabel,
    promptQueueSendNow: LYRA_DEFAULT_promptQueueSendNow,
    remove: LYRA_DEFAULT_remove,
    reorderItemMoved: LYRA_DEFAULT_reorderItemMoved,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  private regionLabel?: ResolvedAriaRelationshipLease;
  private regionEl: HTMLElement | null = null;
  private readonly labelRegion = (target?: Element): void => {
    this.regionEl = (target as HTMLElement | undefined) ?? null;
    if (!this.isConnected) {
      this.releaseRegionLabel();
      return;
    }
    this.syncRegionLabel();
  };
  private syncRegionLabel(): void {
    if (!this.isConnected) return;
    const target = this.regionEl ?? this.shadowRoot?.querySelector<HTMLElement>('[part="base"]') ?? null;
    if (!target) {
      this.releaseRegionLabel();
      return;
    }
    if (this.regionLabel) this.regionLabel.update(target);
    else this.regionLabel = acquireResolvedAriaRelationship(this, target, 'aria-labelledby');
  }
  private releaseRegionLabel(): void {
    this.regionLabel?.release();
    this.regionLabel = undefined;
  }
  private readonly hostDescription = new HostDescriptionController(this, () => this.shadowRoot?.querySelector('[part="base"]') ?? null);
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['items']);
  /** Queue items may carry opaque host metadata. Keep each admitted source identity only while the
   * canonical projection copies its closed row schema once, rather than deep-cloning unknown data. */
  protected static override readonly identityCollectionProperties = Object.freeze(['items']);

  static override styles = [LyraElement.styles, styles];
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-queue-change',
    'lr-send-now',
  ]);
  /** Queue metadata is opaque caller state. Preserve it through the frozen event envelope instead
   * of recursively reflecting it after the canonical row projection has admitted it. */
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-send-now': Object.freeze(['item']),
  });
  protected static override readonly identityEventDetailCollectionItems = Object.freeze({
    'lr-queue-change': Object.freeze(['items']),
  });

  /** Controlled queued prompts. Accessor-backed or malformed rows and attachments are omitted;
   * duplicate nonblank item ids normalize first-wins after full row validation. Assign a new array to update: mutating an array and assigning it again does not. */
  @property({ attribute: false }) items: readonly PromptQueueItem[] = [];
  /** Renders each queued prompt as read-only text instead of an editor. */
  @property({ type: Boolean, reflect: true }) readonly = false;

  /** Disables the queue as a unit: editing, actions and paging. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Visible queue heading and accessible-name fallback. Omitting it localizes the default
   *  `promptQueueLabel` message; an explicit empty string (`label=""` or `.label = ''`) suppresses
   *  that default, rendering no visible heading (`accessibleLabel` still overrides the region's
   *  own accessible name independently). */
  @property() label?: string;
  /** Overrides the region's accessible name; wins over `label` and the localized default. Reads from the `aria-label` attribute. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  /** Heading level of the visible label; `none` renders it as plain text. */
  @property({ attribute: 'heading-level' }) headingLevel: LyraHeadingLevel = '3';

  @state() private page = 0;
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly attachmentLossByItems = new WeakMap<readonly CanonicalPromptQueueItem[], number>();
  private readonly drafts = new Map<string, { sourceValue: string; value: string }>();

  /** The move or removal this queue last requested, awaiting the host's controlled `items`. */
  private requestedChange?: { id: string; reason: 'remove' | 'reorder'; toIndex: number };
  private changeAnnouncement = '';

  private pendingRemovalFocus?: {
    editor: boolean;
    pageAction?: string;
    targetId?: string;
    action?: string;
    actionIndex: number;
    origin: Element;
  };

  private readonly canonicalItemsBySource = new WeakMap<
    object,
    readonly CanonicalPromptQueueItem[]
  >();

  private canonicalItemsFor(source: unknown): readonly CanonicalPromptQueueItem[] {
    if (
      source === null ||
      (typeof source !== 'object' && typeof source !== 'function')
    )
      return EMPTY_CANONICAL_PROMPT_QUEUE_ITEMS;
    const cached = this.canonicalItemsBySource.get(source);
    if (cached) return cached;
    let omittedAttachments = 0;
    const result = projectPromptQueueItems(source, (omitted) => { omittedAttachments += omitted; });
    if (omittedAttachments > 0) this.attachmentLossByItems.set(result, omittedAttachments);
    this.canonicalItemsBySource.set(source, result);
    return result;
  }

  /** Never reproject a prior retained collection: a caller may have made its opaque rows hostile
   * after admission, while focused controlled-update recovery needs only its recorded identities. */
  private cachedCanonicalItemsFor(
    source: unknown
  ): readonly CanonicalPromptQueueItem[] {
    return source !== null &&
      (typeof source === 'object' || typeof source === 'function')
      ? this.canonicalItemsBySource.get(source) ?? EMPTY_CANONICAL_PROMPT_QUEUE_ITEMS
      : EMPTY_CANONICAL_PROMPT_QUEUE_ITEMS;
  }

  private get effectiveItems(): readonly CanonicalPromptQueueItem[] {
    return this.canonicalItemsFor(this.items);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const currentItems = this.effectiveItems;
    this.page = Math.min(this.page, Math.max(0, Math.ceil(currentItems.length / QUEUE_PAGE_SIZE) - 1));
    if (changed.has('items')) {
      const byId = new Map(currentItems.map(item => [item.id, item]));
      for (const [id, draft] of this.drafts) {
        if (byId.get(id)?.value !== draft.sourceValue) this.drafts.delete(id);
      }
      this.resolveRequestedChange(currentItems);
    }
    if (!changed.has('items') && !changed.has('readonly') && !changed.has('disabled') && !changed.has('page')) return;
    const focusedControl = shadowFocusTarget(this) as HTMLElement | null;
    const pageAction = focusedControl?.dataset['pageAction'];
    if (pageAction && focusedControl) {
      this.pendingRemovalFocus = { pageAction, editor: false, actionIndex: -1, origin: focusedControl };
      return;
    }
    const action = focusedControl?.getAttribute('data-action') ?? undefined;
    const editorFocused = focusedControl?.getAttribute('part') === 'editor';
    if (!action && !editorFocused) return;
    const focusedItem = focusedControl?.closest<HTMLElement>('[data-id]');
    const focusedId = focusedItem?.dataset['id'];
    if (!focusedId || !focusedControl) return;

    const previousItems = changed.has('items')
      ? this.cachedCanonicalItemsFor(changed.get('items'))
      : EMPTY_CANONICAL_PROMPT_QUEUE_ITEMS;
    const items = this.effectiveItems;
    const previousIndex = previousItems.findIndex((item) => item.id === focusedId);
    const index = items.findIndex((item) => item.id === focusedId);
    const rowRemoved = changed.has('items') && index < 0;
    const rowMoved = changed.has('items') && index >= 0 && index !== previousIndex;
    const editorRemoved = editorFocused && changed.has('readonly') && this.readonly;
    const controlDisabled = changed.has('disabled') && this.disabled;
    if (!rowRemoved && !rowMoved && !editorRemoved && !controlDisabled) return;
    const targetIndex = rowRemoved
      ? Math.min(Math.max(previousIndex, 0), items.length - 1)
      : index;
    const target = targetIndex >= 0 ? items[targetIndex] : undefined;
    if (target) this.page = Math.floor(targetIndex / QUEUE_PAGE_SIZE);
    const rowActions = focusedItem?.querySelectorAll<HTMLElement>('[data-action]') ?? [];
    this.pendingRemovalFocus = {
      editor: editorFocused,
      targetId: target?.id,
      action,
      actionIndex: action ? [...rowActions].findIndex((candidate) => candidate === focusedControl) : -1,
      origin: focusedControl,
    };
  }

  /** Confirms a user-requested move or removal once the host's reassigned `items` applies it, so
   *  the outcome is spoken; a host that rejects or reshapes the request stays silent. */
  private resolveRequestedChange(items: readonly CanonicalPromptQueueItem[]): void {
    const requested = this.requestedChange;
    this.requestedChange = undefined;
    if (!requested || !this.hasUpdated) return;
    const index = items.findIndex((item) => item.id === requested.id);
    const format = getNumberFormat(this.effectiveLocale);
    if (requested.reason === 'remove' && index < 0) {
      this.changeAnnouncement = this.localize('promptQueueItemRemoved', undefined, {
        count: format.format(items.length),
      });
    } else if (requested.reason === 'reorder' && index === requested.toIndex) {
      this.changeAnnouncement = this.localize('reorderItemMoved', undefined, {
        index: format.format(index + 1),
        total: format.format(items.length),
      });
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.syncInputLimitAnnouncement();
    if (this.changeAnnouncement) {
      this.announcements.announcePolite(this.changeAnnouncement);
      this.changeAnnouncement = '';
    }
    if (this.pendingRemovalFocus?.pageAction) {
      this.scheduleAfterUpdate(() => this.restoreQueueFocus(), 'page-focus');
    } else {
      this.restoreQueueFocus();
    }
  }

  private restoreQueueFocus(): void {
    const pending = this.pendingRemovalFocus;
    if (!pending) return;
    this.pendingRemovalFocus = undefined;
    const internalActive = shadowFocusTarget(this);
    if (!mayRestoreHostFocus(this, pending.origin)) return;
    if (pending.pageAction) {
      const pages = [...(this.renderRoot.querySelectorAll<HTMLElement>('[data-page-action]:not(:disabled)'))];
      const page = pages.find(button => button.dataset['pageAction'] === pending.pageAction) ?? pages[0];
      if (page) { if (internalActive !== page) page.focus(); return; }
    }
    if (!pending.targetId) {
      this.shadowRoot?.querySelector<HTMLElement>('[part="base"]')?.focus();
      return;
    }
    const targetItem = [...(this.shadowRoot?.querySelectorAll<HTMLElement>('[data-id]') ?? [])]
      .find((item) => item.dataset['id'] === pending.targetId);
    if (pending.editor && !this.readonly && !this.disabled) {
      const editor = targetItem?.querySelector<HTMLElement>('[part="editor"]');
      if (editor) { editor.focus(); return; }
    }
    const actions = [...(targetItem?.querySelectorAll<HTMLElement>('[data-action]') ?? [])];
    const isEnabled = (candidate: HTMLElement): boolean =>
      (candidate as HTMLElement & { disabled?: boolean }).disabled !== true &&
      candidate.getAttribute('aria-disabled') !== 'true';
    const equivalentAction = pending.action
      ? actions.find(
          (candidate) => candidate.dataset['action'] === pending.action && isEnabled(candidate),
        )
      : undefined;
    if (equivalentAction) {
      equivalentAction.focus();
      return;
    }
    const preferredIndex = pending.actionIndex >= 0 ? pending.actionIndex : 0;
    for (let distance = 0; distance < actions.length; distance++) {
      const before = actions[preferredIndex - distance];
      if (before && isEnabled(before)) {
        before.focus();
        return;
      }
      const after = actions[preferredIndex + distance];
      if (after && isEnabled(after)) {
        after.focus();
        return;
      }
    }
    this.shadowRoot?.querySelector<HTMLElement>('[part="base"]')?.focus();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      this.syncRegionLabel();
      this.syncInputLimitAnnouncement();
    }
  }
  override adoptedCallback(): void {
    super.adoptedCallback();
    this.releaseRegionLabel();
    if (this.hasUpdated) this.syncRegionLabel();
    this.hostDescription.adopted();
    this.announcements.adopted();
  }
  override disconnectedCallback(): void {
    this.releaseRegionLabel();
    this.pendingRemovalFocus = undefined;
    this.requestedChange = undefined;
    this.changeAnnouncement = '';
    super.disconnectedCallback();
  }

  private get inputTruncationState(): string {
    const itemsLoss = publicCollectionTruncation(this, 'items');
    const attachmentLoss = this.attachmentLossByItems.get(this.effectiveItems) ?? 0;
    if (!itemsLoss && attachmentLoss === 0) return '';
    return `${itemsLoss ? `${itemsLoss.source}:${itemsLoss.retained}:${itemsLoss.kept}` : ''}|${attachmentLoss}`;
  }

  private get inputTruncated(): boolean {
    return this.inputTruncationState !== '';
  }

  private syncInputLimitAnnouncement(): void {
    const state = this.inputTruncationState;
    this.announcements.transition(
      'input-limit',
      state,
      state ? this.localize('promptQueueInputLimit') : '',
      'polite',
      true,
    );
  }

  private changePage(page: number): void {
    if (this.disabled) return;
    this.page = Math.max(0, Math.min(page, Math.ceil(this.effectiveItems.length / QUEUE_PAGE_SIZE) - 1));
    this.announcements.announcePolite(this.pageText());
  }

  private pageText(): string {
    const format = getNumberFormat(this.effectiveLocale);
    return this.localize('paginationApplied', undefined, { page: format.format(this.page + 1),
      totalPages: format.format(Math.ceil(this.effectiveItems.length / QUEUE_PAGE_SIZE)) });
  }

  private renderPagination(): TemplateResult | typeof nothing {
    const pages = Math.ceil(this.effectiveItems.length / QUEUE_PAGE_SIZE);
    return pages > 1 ? html`<div part="pagination" role="group" aria-label=${this.localize('paginationLabel')}>
      <lr-button exportparts="button:page-button" size="s" data-page-action="first" type="button" ?disabled=${this.disabled || this.page === 0} @click=${() => this.changePage(0)}>${this.localize('paginationFirstPage')}</lr-button>
      <lr-button exportparts="button:page-button" size="s" data-page-action="previous" type="button" ?disabled=${this.disabled || this.page === 0} @click=${() => this.changePage(this.page - 1)}>${this.localize('previous')}</lr-button>
      <span part="page-status">${this.pageText()}</span>
      <lr-button exportparts="button:page-button" size="s" data-page-action="next" type="button" ?disabled=${this.disabled || this.page >= pages - 1} @click=${() => this.changePage(this.page + 1)}>${this.localize('next')}</lr-button>
      <lr-button exportparts="button:page-button" size="s" data-page-action="last" type="button" ?disabled=${this.disabled || this.page >= pages - 1} @click=${() => this.changePage(pages - 1)}>${this.localize('paginationLastPage')}</lr-button>
    </div>` : nothing;
  }

  private emitChange(items: PromptQueueItem[], reason: PromptQueueChangeReason, itemId: string): void {
    if (this.disabled) return;
    this.emit('lr-queue-change', { items, reason, itemId });
  }

  private edit(item: CanonicalPromptQueueItem, value: string): void {
    if (this.disabled || this.readonly) return;
    this.drafts.set(item.id, { sourceValue: item.value, value });
    this.emitChange(
      this.effectiveItems.map((candidate) => toPromptQueueItem(
        candidate,
        candidate.id === item.id ? value : candidate.value,
      )),
      'edit',
      item.id,
    );
  }

  private removeItem(item: CanonicalPromptQueueItem): void {
    if (this.disabled) return;
    if (!this.effectiveItems.some((candidate) => candidate.id === item.id)) return;
    this.requestedChange = { id: item.id, reason: 'remove', toIndex: -1 };
    this.emitChange(
      this.effectiveItems
        .filter((candidate) => candidate.id !== item.id)
        .map((candidate) => toPromptQueueItem(candidate)),
      'remove',
      item.id,
    );
  }

  private move(item: CanonicalPromptQueueItem, offset: -1 | 1): void {
    if (this.disabled) return;
    const items = this.effectiveItems;
    const index = items.findIndex((candidate) => candidate.id === item.id);
    const target = index + offset;
    if (index < 0 || target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    this.requestedChange = { id: item.id, reason: 'reorder', toIndex: target };
    this.emitChange(next.map((candidate) => toPromptQueueItem(candidate)), 'reorder', item.id);
  }

  private editableValue(item: CanonicalPromptQueueItem): string {
    const draft = this.drafts.get(item.id);
    return draft?.sourceValue === item.value ? draft.value : item.value;
  }

  private sendNow(item: CanonicalPromptQueueItem, renderedReadonly: boolean, event: Event): void {
    if (this.disabled || this.readonly !== renderedReadonly || !(event.currentTarget as Element).isConnected) return;
    const current = this.effectiveItems.find((candidate) => candidate.id === item.id);
    if (!current) return;

    const value = renderedReadonly ? item.value : this.editableValue(item);
    // A controlled write may have landed before this button's row rerenders. The visible
    // draft is still applicable if the host kept its base value or accepted that draft.
    if (current.value !== item.value && current.value !== value) return;
    this.emit('lr-send-now', { item: toPromptQueueItem(current, value) });
  }

  private containNativeEvent = (event: Event): void => {
    event.stopPropagation();
  };

  private renderItem(item: CanonicalPromptQueueItem, index: number, itemCount: number): TemplateResult {
    const readonly = this.readonly;
    const formattedIndex = getNumberFormat(this.effectiveLocale).format(index + 1);
    const editorLabel = this.localize('promptQueueItemLabel', undefined, {
      index: formattedIndex,
    });
    const actionLabel = (action: string): string =>
      this.localize('promptQueueActionLabel', undefined, { action, index: formattedIndex });
    return html`<li part="item" data-id=${item.id} aria-posinset=${index + 1} aria-setsize=${itemCount}>
      ${!readonly
        ? html`<lr-textarea .strings=${this.strings}
            part="editor"
            .value=${this.editableValue(item)}
            .disabled=${this.disabled}
            .label=${editorLabel}
            resize="auto"
            @lr-input=${(event: CustomEvent<{ value: string }>) => {
              event.stopPropagation();
              if (this.disabled || this.readonly) return;
              this.edit(item, event.detail.value);
            }}
          ></lr-textarea>`
        : html`<span part="value">${item.value}</span>`}
      ${item.attachments?.length
        ? html`<ul part="attachments" aria-label=${itemCount > 1
            ? this.localize('promptQueueItemAttachments', undefined, { index: formattedIndex })
            : this.localize('promptInputAttachments')}>
            ${item.attachments.slice(0, ATTACHMENT_PREVIEW_SIZE).map((attachment) => html`
              <li part="attachment">${attachment.name || this.localize('attachmentUntitledFile')}</li>
            `)}
          </ul>`
        : nothing}
      ${(item.attachments?.length ?? 0) > ATTACHMENT_PREVIEW_SIZE ? html`<p part="attachment-limit" role="note">${this.localize('promptQueueAttachmentLimit', undefined, {
        shown: getNumberFormat(this.effectiveLocale).format(ATTACHMENT_PREVIEW_SIZE),
        total: getNumberFormat(this.effectiveLocale).format(item.attachments!.length),
      })}</p>` : nothing}
      <div part="actions">
        <lr-button
          part="action"
          data-action="up"
          size="xs"
          appearance="plain"
          aria-label=${actionLabel(this.localize('moveUp'))}
          .disabled=${this.disabled || index === 0}
          @click=${() => this.move(item, -1)}
        >${this.localize('moveUp')}</lr-button>
        <lr-button
          part="action"
          data-action="down"
          size="xs"
          appearance="plain"
          aria-label=${actionLabel(this.localize('moveDown'))}
          .disabled=${this.disabled || index === itemCount - 1}
          @click=${() => this.move(item, 1)}
        >${this.localize('moveDown')}</lr-button>
        <lr-button
          part="action"
          data-action="send"
          size="xs"
          appearance="plain"
          aria-label=${actionLabel(this.localize('promptQueueSendNow'))}
          .disabled=${this.disabled}
          @click=${(event: Event) => this.sendNow(item, readonly, event)}
        >${this.localize('promptQueueSendNow')}</lr-button>
        <lr-button
          part="action"
          data-action="remove"
          size="xs"
          appearance="plain"
          variant="danger"
          aria-label=${actionLabel(this.localize('remove'))}
          .disabled=${this.disabled}
          @click=${() => this.removeItem(item)}
        >${this.localize('remove')}</lr-button>
      </div>
    </li>`;
  }

  override render(): TemplateResult {
    const visibleLabel = this.label === '' ? '' : normalizeLabel(this.label) ?? this.localize('promptQueueLabel');
    const accessibleLabel = this.accessibleLabel === '' ? '' : normalizeLabel(this.accessibleLabel) ?? visibleLabel;
    const items = this.effectiveItems;
    const level = resolveHeadingLevel(this.headingLevel);
    return html`<section
      ${ref(this.labelRegion)} part="base"
      aria-label=${accessibleLabel}
      tabindex="-1"
      @input=${this.containNativeEvent}
      @change=${this.containNativeEvent}
      @lr-change=${this.containNativeEvent}
      @focus=${this.containNativeEvent}
      @blur=${this.containNativeEvent}
    >
      ${visibleLabel
        ? html`<div part="heading" role=${level ? 'heading' : nothing} aria-level=${level ?? nothing}>${visibleLabel}</div>`
        : nothing}
      ${this.inputTruncated ? html`<p part="input-limit" role="note">${this.localize('promptQueueInputLimit')}</p>` : nothing}
      ${this.renderPagination()}
      ${items.length
        ? html`<ol part="list" role="list" start=${this.page * QUEUE_PAGE_SIZE + 1}>
            ${repeat(items.slice(this.page * QUEUE_PAGE_SIZE, (this.page + 1) * QUEUE_PAGE_SIZE), (item) => item.id, (item, index) => this.renderItem(item, this.page * QUEUE_PAGE_SIZE + index, items.length))}
          </ol>`
        : html`<p part="empty">${this.localize('promptQueueEmpty')}</p>`}
    </section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-prompt-queue': LyraPromptQueue;
  }
}
