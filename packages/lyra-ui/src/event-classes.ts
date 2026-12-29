// GENERATED FILE — do not edit by hand. Per-event classes for `instanceof` narrowing.
// Regenerate with `pnpm --filter @aceshooting/lyra-ui run events`
// (`node scripts/generate-event-types.mjs`); `scripts/check-event-types.mjs` gates freshness.
// Side-effect free: components dispatch the shared `LyraEvent`, never these classes.

import { LyraEvent } from './internal/lyra-event.js';
import type { LyraEventDetailOf, LyraEventOptions } from './internal/lyra-event.js';
import type { LyraGlobalEventMap } from './events.js';

export { LyraEvent } from './internal/lyra-event.js';
export type { LyraEventDetailOf, LyraEventOptions } from './internal/lyra-event.js';

/**
 * Class of every `lr-action` event; `event instanceof LyraActionEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraActionEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-action']>> {
  static override get eventName(): 'lr-action' { return 'lr-action'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-action']>, options?: LyraEventOptions) {
    super('lr-action', detail, options);
  }
}

/**
 * Class of every `lr-activate` event; `event instanceof LyraActivateEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-activate']>> {
  static override get eventName(): 'lr-activate' { return 'lr-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-activate']>, options?: LyraEventOptions) {
    super('lr-activate', detail, options);
  }
}

/**
 * Class of every `lr-add` event; `event instanceof LyraAddEvent` is true for the events components
 * dispatch and narrows `detail`.
 */
export class LyraAddEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-add']>> {
  static override get eventName(): 'lr-add' { return 'lr-add'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-add']>, options?: LyraEventOptions) {
    super('lr-add', detail, options);
  }
}

/**
 * Class of every `lr-add-condition` event; `event instanceof LyraAddConditionEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraAddConditionEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-add-condition']>> {
  static override get eventName(): 'lr-add-condition' { return 'lr-add-condition'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-add-condition']>, options?: LyraEventOptions) {
    super('lr-add-condition', detail, options);
  }
}

/**
 * Class of every `lr-after-collapse` event; `event instanceof LyraAfterCollapseEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraAfterCollapseEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-after-collapse']>> {
  static override get eventName(): 'lr-after-collapse' { return 'lr-after-collapse'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-after-collapse']>, options?: LyraEventOptions) {
    super('lr-after-collapse', detail, options);
  }
}

/**
 * Class of every `lr-after-expand` event; `event instanceof LyraAfterExpandEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraAfterExpandEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-after-expand']>> {
  static override get eventName(): 'lr-after-expand' { return 'lr-after-expand'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-after-expand']>, options?: LyraEventOptions) {
    super('lr-after-expand', detail, options);
  }
}

/**
 * Class of every `lr-after-hide` event; `event instanceof LyraAfterHideEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraAfterHideEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-after-hide']>> {
  static override get eventName(): 'lr-after-hide' { return 'lr-after-hide'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-after-hide']>, options?: LyraEventOptions) {
    super('lr-after-hide', detail, options);
  }
}

/**
 * Class of every `lr-after-show` event; `event instanceof LyraAfterShowEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraAfterShowEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-after-show']>> {
  static override get eventName(): 'lr-after-show' { return 'lr-after-show'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-after-show']>, options?: LyraEventOptions) {
    super('lr-after-show', detail, options);
  }
}

/**
 * Class of every `lr-anchor-result` event; `event instanceof LyraAnchorResultEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraAnchorResultEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-anchor-result']>> {
  static override get eventName(): 'lr-anchor-result' { return 'lr-anchor-result'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-anchor-result']>, options?: LyraEventOptions) {
    super('lr-anchor-result', detail, options);
  }
}

/**
 * Class of every `lr-annotatable-change` event; `event instanceof LyraAnnotatableChangeEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraAnnotatableChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-annotatable-change']>> {
  static override get eventName(): 'lr-annotatable-change' { return 'lr-annotatable-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-annotatable-change']>, options?: LyraEventOptions) {
    super('lr-annotatable-change', detail, options);
  }
}

/**
 * Class of every `lr-annotation-activate` event; `event instanceof LyraAnnotationActivateEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraAnnotationActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-annotation-activate']>> {
  static override get eventName(): 'lr-annotation-activate' { return 'lr-annotation-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-annotation-activate']>, options?: LyraEventOptions) {
    super('lr-annotation-activate', detail, options);
  }
}

/**
 * Class of every `lr-annotation-change` event; `event instanceof LyraAnnotationChangeEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraAnnotationChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-annotation-change']>> {
  static override get eventName(): 'lr-annotation-change' { return 'lr-annotation-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-annotation-change']>, options?: LyraEventOptions) {
    super('lr-annotation-change', detail, options);
  }
}

/**
 * Class of every `lr-annotation-create` event; `event instanceof LyraAnnotationCreateEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraAnnotationCreateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-annotation-create']>> {
  static override get eventName(): 'lr-annotation-create' { return 'lr-annotation-create'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-annotation-create']>, options?: LyraEventOptions) {
    super('lr-annotation-create', detail, options);
  }
}

/**
 * Class of every `lr-annotation-create-request` event; `event instanceof
 * LyraAnnotationCreateRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraAnnotationCreateRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-annotation-create-request']>> {
  static override get eventName(): 'lr-annotation-create-request' { return 'lr-annotation-create-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-annotation-create-request']>, options?: LyraEventOptions) {
    super('lr-annotation-create-request', detail, options);
  }
}

/**
 * Class of every `lr-annotation-delete-request` event; `event instanceof
 * LyraAnnotationDeleteRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraAnnotationDeleteRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-annotation-delete-request']>> {
  static override get eventName(): 'lr-annotation-delete-request' { return 'lr-annotation-delete-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-annotation-delete-request']>, options?: LyraEventOptions) {
    super('lr-annotation-delete-request', detail, options);
  }
}

/**
 * Class of every `lr-annotation-update-request` event; `event instanceof
 * LyraAnnotationUpdateRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraAnnotationUpdateRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-annotation-update-request']>> {
  static override get eventName(): 'lr-annotation-update-request' { return 'lr-annotation-update-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-annotation-update-request']>, options?: LyraEventOptions) {
    super('lr-annotation-update-request', detail, options);
  }
}

/**
 * Class of every `lr-approval-close` event; `event instanceof LyraApprovalCloseEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraApprovalCloseEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-approval-close']>> {
  static override get eventName(): 'lr-approval-close' { return 'lr-approval-close'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-approval-close']>, options?: LyraEventOptions) {
    super('lr-approval-close', detail, options);
  }
}

/**
 * Class of every `lr-approval-decision-request` event; `event instanceof
 * LyraApprovalDecisionRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraApprovalDecisionRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-approval-decision-request']>> {
  static override get eventName(): 'lr-approval-decision-request' { return 'lr-approval-decision-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-approval-decision-request']>, options?: LyraEventOptions) {
    super('lr-approval-decision-request', detail, options);
  }
}

/**
 * Class of every `lr-approval-open` event; `event instanceof LyraApprovalOpenEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraApprovalOpenEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-approval-open']>> {
  static override get eventName(): 'lr-approval-open' { return 'lr-approval-open'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-approval-open']>, options?: LyraEventOptions) {
    super('lr-approval-open', detail, options);
  }
}

/**
 * Class of every `lr-approval-select` event; `event instanceof LyraApprovalSelectEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraApprovalSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-approval-select']>> {
  static override get eventName(): 'lr-approval-select' { return 'lr-approval-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-approval-select']>, options?: LyraEventOptions) {
    super('lr-approval-select', detail, options);
  }
}

/**
 * Class of every `lr-approve-request` event; `event instanceof LyraApproveRequestEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraApproveRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-approve-request']>> {
  static override get eventName(): 'lr-approve-request' { return 'lr-approve-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-approve-request']>, options?: LyraEventOptions) {
    super('lr-approve-request', detail, options);
  }
}

/**
 * Class of every `lr-artifact-view-change` event; `event instanceof LyraArtifactViewChangeEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraArtifactViewChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-artifact-view-change']>> {
  static override get eventName(): 'lr-artifact-view-change' { return 'lr-artifact-view-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-artifact-view-change']>, options?: LyraEventOptions) {
    super('lr-artifact-view-change', detail, options);
  }
}

/**
 * Class of every `lr-artifact-view-change-request` event; `event instanceof
 * LyraArtifactViewChangeRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraArtifactViewChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-artifact-view-change-request']>> {
  static override get eventName(): 'lr-artifact-view-change-request' { return 'lr-artifact-view-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-artifact-view-change-request']>, options?: LyraEventOptions) {
    super('lr-artifact-view-change-request', detail, options);
  }
}

/**
 * Class of every `lr-attachment-open` event; `event instanceof LyraAttachmentOpenEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraAttachmentOpenEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-attachment-open']>> {
  static override get eventName(): 'lr-attachment-open' { return 'lr-attachment-open'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-attachment-open']>, options?: LyraEventOptions) {
    super('lr-attachment-open', detail, options);
  }
}

/**
 * Class of every `lr-attachment-preview-request` event; `event instanceof
 * LyraAttachmentPreviewRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraAttachmentPreviewRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-attachment-preview-request']>> {
  static override get eventName(): 'lr-attachment-preview-request' { return 'lr-attachment-preview-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-attachment-preview-request']>, options?: LyraEventOptions) {
    super('lr-attachment-preview-request', detail, options);
  }
}

/**
 * Class of every `lr-attachment-remove` event; `event instanceof LyraAttachmentRemoveEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraAttachmentRemoveEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-attachment-remove']>> {
  static override get eventName(): 'lr-attachment-remove' { return 'lr-attachment-remove'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-attachment-remove']>, options?: LyraEventOptions) {
    super('lr-attachment-remove', detail, options);
  }
}

/**
 * Class of every `lr-attachment-retry` event; `event instanceof LyraAttachmentRetryEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraAttachmentRetryEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-attachment-retry']>> {
  static override get eventName(): 'lr-attachment-retry' { return 'lr-attachment-retry'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-attachment-retry']>, options?: LyraEventOptions) {
    super('lr-attachment-retry', detail, options);
  }
}

/**
 * Class of every `lr-attachments-add` event; `event instanceof LyraAttachmentsAddEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraAttachmentsAddEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-attachments-add']>> {
  static override get eventName(): 'lr-attachments-add' { return 'lr-attachments-add'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-attachments-add']>, options?: LyraEventOptions) {
    super('lr-attachments-add', detail, options);
  }
}

/**
 * Class of every `lr-audio-request` event; `event instanceof LyraAudioRequestEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraAudioRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-audio-request']>> {
  static override get eventName(): 'lr-audio-request' { return 'lr-audio-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-audio-request']>, options?: LyraEventOptions) {
    super('lr-audio-request', detail, options);
  }
}

/**
 * Class of every `lr-autoload-error` event; `event instanceof LyraAutoloadErrorEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraAutoloadErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-autoload-error']>> {
  static override get eventName(): 'lr-autoload-error' { return 'lr-autoload-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-autoload-error']>, options?: LyraEventOptions) {
    super('lr-autoload-error', detail, options);
  }
}

/**
 * Class of every `lr-autoload-loaded` event; `event instanceof LyraAutoloadLoadedEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraAutoloadLoadedEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-autoload-loaded']>> {
  static override get eventName(): 'lr-autoload-loaded' { return 'lr-autoload-loaded'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-autoload-loaded']>, options?: LyraEventOptions) {
    super('lr-autoload-loaded', detail, options);
  }
}

/**
 * Class of every `lr-autoload-preload` event; `event instanceof LyraAutoloadPreloadEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraAutoloadPreloadEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-autoload-preload']>> {
  static override get eventName(): 'lr-autoload-preload' { return 'lr-autoload-preload'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-autoload-preload']>, options?: LyraEventOptions) {
    super('lr-autoload-preload', detail, options);
  }
}

/**
 * Class of every `lr-autoload-traversal-error` event; `event instanceof
 * LyraAutoloadTraversalErrorEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraAutoloadTraversalErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-autoload-traversal-error']>> {
  static override get eventName(): 'lr-autoload-traversal-error' { return 'lr-autoload-traversal-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-autoload-traversal-error']>, options?: LyraEventOptions) {
    super('lr-autoload-traversal-error', detail, options);
  }
}

/**
 * Class of every `lr-before-page-change` event; `event instanceof LyraBeforePageChangeEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraBeforePageChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-before-page-change']>> {
  static override get eventName(): 'lr-before-page-change' { return 'lr-before-page-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-before-page-change']>, options?: LyraEventOptions) {
    super('lr-before-page-change', detail, options);
  }
}

/**
 * Class of every `lr-before-page-size-change` event; `event instanceof
 * LyraBeforePageSizeChangeEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraBeforePageSizeChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-before-page-size-change']>> {
  static override get eventName(): 'lr-before-page-size-change' { return 'lr-before-page-size-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-before-page-size-change']>, options?: LyraEventOptions) {
    super('lr-before-page-size-change', detail, options);
  }
}

/**
 * Class of every `lr-before-step-change` event; `event instanceof LyraBeforeStepChangeEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraBeforeStepChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-before-step-change']>> {
  static override get eventName(): 'lr-before-step-change' { return 'lr-before-step-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-before-step-change']>, options?: LyraEventOptions) {
    super('lr-before-step-change', detail, options);
  }
}

/**
 * Class of every `lr-branch-change` event; `event instanceof LyraBranchChangeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraBranchChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-branch-change']>> {
  static override get eventName(): 'lr-branch-change' { return 'lr-branch-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-branch-change']>, options?: LyraEventOptions) {
    super('lr-branch-change', detail, options);
  }
}

/**
 * Class of every `lr-bulk-toggle` event; `event instanceof LyraBulkToggleEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraBulkToggleEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-bulk-toggle']>> {
  static override get eventName(): 'lr-bulk-toggle' { return 'lr-bulk-toggle'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-bulk-toggle']>, options?: LyraEventOptions) {
    super('lr-bulk-toggle', detail, options);
  }
}

/**
 * Class of every `lr-calendar-geometry-change` event; `event instanceof
 * LyraCalendarGeometryChangeEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraCalendarGeometryChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-calendar-geometry-change']>> {
  static override get eventName(): 'lr-calendar-geometry-change' { return 'lr-calendar-geometry-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-calendar-geometry-change']>, options?: LyraEventOptions) {
    super('lr-calendar-geometry-change', detail, options);
  }
}

/**
 * Class of every `lr-camera-change` event; `event instanceof LyraCameraChangeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraCameraChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-camera-change']>> {
  static override get eventName(): 'lr-camera-change' { return 'lr-camera-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-camera-change']>, options?: LyraEventOptions) {
    super('lr-camera-change', detail, options);
  }
}

/**
 * Class of every `lr-camera-request` event; `event instanceof LyraCameraRequestEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraCameraRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-camera-request']>> {
  static override get eventName(): 'lr-camera-request' { return 'lr-camera-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-camera-request']>, options?: LyraEventOptions) {
    super('lr-camera-request', detail, options);
  }
}

/**
 * Class of every `lr-cancel` event; `event instanceof LyraCancelEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraCancelEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-cancel']>> {
  static override get eventName(): 'lr-cancel' { return 'lr-cancel'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-cancel']>, options?: LyraEventOptions) {
    super('lr-cancel', detail, options);
  }
}

/**
 * Class of every `lr-card-activate` event; `event instanceof LyraCardActivateEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraCardActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-card-activate']>> {
  static override get eventName(): 'lr-card-activate' { return 'lr-card-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-card-activate']>, options?: LyraEventOptions) {
    super('lr-card-activate', detail, options);
  }
}

/**
 * Class of every `lr-card-move` event; `event instanceof LyraCardMoveEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraCardMoveEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-card-move']>> {
  static override get eventName(): 'lr-card-move' { return 'lr-card-move'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-card-move']>, options?: LyraEventOptions) {
    super('lr-card-move', detail, options);
  }
}

/**
 * Class of every `lr-card-move-request` event; `event instanceof LyraCardMoveRequestEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraCardMoveRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-card-move-request']>> {
  static override get eventName(): 'lr-card-move-request' { return 'lr-card-move-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-card-move-request']>, options?: LyraEventOptions) {
    super('lr-card-move-request', detail, options);
  }
}

/**
 * Class of every `lr-category-activate` event; `event instanceof LyraCategoryActivateEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraCategoryActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-category-activate']>> {
  static override get eventName(): 'lr-category-activate' { return 'lr-category-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-category-activate']>, options?: LyraEventOptions) {
    super('lr-category-activate', detail, options);
  }
}

/**
 * Class of every `lr-cell-activate` event; `event instanceof LyraCellActivateEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraCellActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-cell-activate']>> {
  static override get eventName(): 'lr-cell-activate' { return 'lr-cell-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-cell-activate']>, options?: LyraEventOptions) {
    super('lr-cell-activate', detail, options);
  }
}

/**
 * Class of every `lr-cell-click` event; `event instanceof LyraCellClickEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraCellClickEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-cell-click']>> {
  static override get eventName(): 'lr-cell-click' { return 'lr-cell-click'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-cell-click']>, options?: LyraEventOptions) {
    super('lr-cell-click', detail, options);
  }
}

/**
 * Class of every `lr-cell-contextmenu` event; `event instanceof LyraCellContextmenuEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraCellContextmenuEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-cell-contextmenu']>> {
  static override get eventName(): 'lr-cell-contextmenu' { return 'lr-cell-contextmenu'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-cell-contextmenu']>, options?: LyraEventOptions) {
    super('lr-cell-contextmenu', detail, options);
  }
}

/**
 * Class of every `lr-cell-edit` event; `event instanceof LyraCellEditEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraCellEditEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-cell-edit']>> {
  static override get eventName(): 'lr-cell-edit' { return 'lr-cell-edit'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-cell-edit']>, options?: LyraEventOptions) {
    super('lr-cell-edit', detail, options);
  }
}

/**
 * Class of every `lr-cell-edit-invalid` event; `event instanceof LyraCellEditInvalidEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraCellEditInvalidEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-cell-edit-invalid']>> {
  static override get eventName(): 'lr-cell-edit-invalid' { return 'lr-cell-edit-invalid'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-cell-edit-invalid']>, options?: LyraEventOptions) {
    super('lr-cell-edit-invalid', detail, options);
  }
}

/**
 * Class of every `lr-cell-edit-request` event; `event instanceof LyraCellEditRequestEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraCellEditRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-cell-edit-request']>> {
  static override get eventName(): 'lr-cell-edit-request' { return 'lr-cell-edit-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-cell-edit-request']>, options?: LyraEventOptions) {
    super('lr-cell-edit-request', detail, options);
  }
}

/**
 * Class of every `lr-cell-input` event; `event instanceof LyraCellInputEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraCellInputEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-cell-input']>> {
  static override get eventName(): 'lr-cell-input' { return 'lr-cell-input'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-cell-input']>, options?: LyraEventOptions) {
    super('lr-cell-input', detail, options);
  }
}

/**
 * Class of every `lr-cell-move` event; `event instanceof LyraCellMoveEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraCellMoveEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-cell-move']>> {
  static override get eventName(): 'lr-cell-move' { return 'lr-cell-move'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-cell-move']>, options?: LyraEventOptions) {
    super('lr-cell-move', detail, options);
  }
}

/**
 * Class of every `lr-cell-range-change` event; `event instanceof LyraCellRangeChangeEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraCellRangeChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-cell-range-change']>> {
  static override get eventName(): 'lr-cell-range-change' { return 'lr-cell-range-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-cell-range-change']>, options?: LyraEventOptions) {
    super('lr-cell-range-change', detail, options);
  }
}

/**
 * Class of every `lr-cell-resize` event; `event instanceof LyraCellResizeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraCellResizeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-cell-resize']>> {
  static override get eventName(): 'lr-cell-resize' { return 'lr-cell-resize'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-cell-resize']>, options?: LyraEventOptions) {
    super('lr-cell-resize', detail, options);
  }
}

/**
 * Class of every `lr-change` event; `event instanceof LyraChangeEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-change']>> {
  static override get eventName(): 'lr-change' { return 'lr-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-change']>, options?: LyraEventOptions) {
    super('lr-change', detail, options);
  }
}

/**
 * Class of every `lr-change-decision-request` event; `event instanceof
 * LyraChangeDecisionRequestEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraChangeDecisionRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-change-decision-request']>> {
  static override get eventName(): 'lr-change-decision-request' { return 'lr-change-decision-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-change-decision-request']>, options?: LyraEventOptions) {
    super('lr-change-decision-request', detail, options);
  }
}

/**
 * Class of every `lr-change-request` event; `event instanceof LyraChangeRequestEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-change-request']>> {
  static override get eventName(): 'lr-change-request' { return 'lr-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-change-request']>, options?: LyraEventOptions) {
    super('lr-change-request', detail, options);
  }
}

/**
 * Class of every `lr-chart-row-select` event; `event instanceof LyraChartRowSelectEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraChartRowSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-chart-row-select']>> {
  static override get eventName(): 'lr-chart-row-select' { return 'lr-chart-row-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-chart-row-select']>, options?: LyraEventOptions) {
    super('lr-chart-row-select', detail, options);
  }
}

/**
 * Class of every `lr-chart-row-select-request` event; `event instanceof
 * LyraChartRowSelectRequestEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraChartRowSelectRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-chart-row-select-request']>> {
  static override get eventName(): 'lr-chart-row-select-request' { return 'lr-chart-row-select-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-chart-row-select-request']>, options?: LyraEventOptions) {
    super('lr-chart-row-select-request', detail, options);
  }
}

/**
 * Class of every `lr-chunk-open` event; `event instanceof LyraChunkOpenEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraChunkOpenEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-chunk-open']>> {
  static override get eventName(): 'lr-chunk-open' { return 'lr-chunk-open'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-chunk-open']>, options?: LyraEventOptions) {
    super('lr-chunk-open', detail, options);
  }
}

/**
 * Class of every `lr-chunk-select` event; `event instanceof LyraChunkSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraChunkSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-chunk-select']>> {
  static override get eventName(): 'lr-chunk-select' { return 'lr-chunk-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-chunk-select']>, options?: LyraEventOptions) {
    super('lr-chunk-select', detail, options);
  }
}

/**
 * Class of every `lr-citation-activate` event; `event instanceof LyraCitationActivateEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraCitationActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-citation-activate']>> {
  static override get eventName(): 'lr-citation-activate' { return 'lr-citation-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-citation-activate']>, options?: LyraEventOptions) {
    super('lr-citation-activate', detail, options);
  }
}

/**
 * Class of every `lr-citation-open` event; `event instanceof LyraCitationOpenEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraCitationOpenEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-citation-open']>> {
  static override get eventName(): 'lr-citation-open' { return 'lr-citation-open'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-citation-open']>, options?: LyraEventOptions) {
    super('lr-citation-open', detail, options);
  }
}

/**
 * Class of every `lr-citation-select` event; `event instanceof LyraCitationSelectEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraCitationSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-citation-select']>> {
  static override get eventName(): 'lr-citation-select' { return 'lr-citation-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-citation-select']>, options?: LyraEventOptions) {
    super('lr-citation-select', detail, options);
  }
}

/**
 * Class of every `lr-claim-select` event; `event instanceof LyraClaimSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraClaimSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-claim-select']>> {
  static override get eventName(): 'lr-claim-select' { return 'lr-claim-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-claim-select']>, options?: LyraEventOptions) {
    super('lr-claim-select', detail, options);
  }
}

/**
 * Class of every `lr-clear` event; `event instanceof LyraClearEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraClearEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-clear']>> {
  static override get eventName(): 'lr-clear' { return 'lr-clear'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-clear']>, options?: LyraEventOptions) {
    super('lr-clear', detail, options);
  }
}

/**
 * Class of every `lr-clear-request` event; `event instanceof LyraClearRequestEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraClearRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-clear-request']>> {
  static override get eventName(): 'lr-clear-request' { return 'lr-clear-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-clear-request']>, options?: LyraEventOptions) {
    super('lr-clear-request', detail, options);
  }
}

/**
 * Class of every `lr-close` event; `event instanceof LyraCloseEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraCloseEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-close']>> {
  static override get eventName(): 'lr-close' { return 'lr-close'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-close']>, options?: LyraEventOptions) {
    super('lr-close', detail, options);
  }
}

/**
 * Class of every `lr-close-request` event; `event instanceof LyraCloseRequestEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraCloseRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-close-request']>> {
  static override get eventName(): 'lr-close-request' { return 'lr-close-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-close-request']>, options?: LyraEventOptions) {
    super('lr-close-request', detail, options);
  }
}

/**
 * Class of every `lr-cluster-activate` event; `event instanceof LyraClusterActivateEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraClusterActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-cluster-activate']>> {
  static override get eventName(): 'lr-cluster-activate' { return 'lr-cluster-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-cluster-activate']>, options?: LyraEventOptions) {
    super('lr-cluster-activate', detail, options);
  }
}

/**
 * Class of every `lr-collapse` event; `event instanceof LyraCollapseEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraCollapseEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-collapse']>> {
  static override get eventName(): 'lr-collapse' { return 'lr-collapse'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-collapse']>, options?: LyraEventOptions) {
    super('lr-collapse', detail, options);
  }
}

/**
 * Class of every `lr-collision` event; `event instanceof LyraCollisionEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraCollisionEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-collision']>> {
  static override get eventName(): 'lr-collision' { return 'lr-collision'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-collision']>, options?: LyraEventOptions) {
    super('lr-collision', detail, options);
  }
}

/**
 * Class of every `lr-column-move` event; `event instanceof LyraColumnMoveEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraColumnMoveEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-column-move']>> {
  static override get eventName(): 'lr-column-move' { return 'lr-column-move'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-column-move']>, options?: LyraEventOptions) {
    super('lr-column-move', detail, options);
  }
}

/**
 * Class of every `lr-column-pin` event; `event instanceof LyraColumnPinEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraColumnPinEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-column-pin']>> {
  static override get eventName(): 'lr-column-pin' { return 'lr-column-pin'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-column-pin']>, options?: LyraEventOptions) {
    super('lr-column-pin', detail, options);
  }
}

/**
 * Class of every `lr-column-resize` event; `event instanceof LyraColumnResizeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraColumnResizeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-column-resize']>> {
  static override get eventName(): 'lr-column-resize' { return 'lr-column-resize'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-column-resize']>, options?: LyraEventOptions) {
    super('lr-column-resize', detail, options);
  }
}

/**
 * Class of every `lr-column-resize-request` event; `event instanceof LyraColumnResizeRequestEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraColumnResizeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-column-resize-request']>> {
  static override get eventName(): 'lr-column-resize-request' { return 'lr-column-resize-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-column-resize-request']>, options?: LyraEventOptions) {
    super('lr-column-resize-request', detail, options);
  }
}

/**
 * Class of every `lr-column-visibility-change` event; `event instanceof
 * LyraColumnVisibilityChangeEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraColumnVisibilityChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-column-visibility-change']>> {
  static override get eventName(): 'lr-column-visibility-change' { return 'lr-column-visibility-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-column-visibility-change']>, options?: LyraEventOptions) {
    super('lr-column-visibility-change', detail, options);
  }
}

/**
 * Class of every `lr-comment-delete` event; `event instanceof LyraCommentDeleteEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraCommentDeleteEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-comment-delete']>> {
  static override get eventName(): 'lr-comment-delete' { return 'lr-comment-delete'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-comment-delete']>, options?: LyraEventOptions) {
    super('lr-comment-delete', detail, options);
  }
}

/**
 * Class of every `lr-comment-delete-request` event; `event instanceof
 * LyraCommentDeleteRequestEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraCommentDeleteRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-comment-delete-request']>> {
  static override get eventName(): 'lr-comment-delete-request' { return 'lr-comment-delete-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-comment-delete-request']>, options?: LyraEventOptions) {
    super('lr-comment-delete-request', detail, options);
  }
}

/**
 * Class of every `lr-comment-edit` event; `event instanceof LyraCommentEditEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraCommentEditEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-comment-edit']>> {
  static override get eventName(): 'lr-comment-edit' { return 'lr-comment-edit'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-comment-edit']>, options?: LyraEventOptions) {
    super('lr-comment-edit', detail, options);
  }
}

/**
 * Class of every `lr-comment-edit-request` event; `event instanceof LyraCommentEditRequestEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraCommentEditRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-comment-edit-request']>> {
  static override get eventName(): 'lr-comment-edit-request' { return 'lr-comment-edit-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-comment-edit-request']>, options?: LyraEventOptions) {
    super('lr-comment-edit-request', detail, options);
  }
}

/**
 * Class of every `lr-comment-react` event; `event instanceof LyraCommentReactEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraCommentReactEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-comment-react']>> {
  static override get eventName(): 'lr-comment-react' { return 'lr-comment-react'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-comment-react']>, options?: LyraEventOptions) {
    super('lr-comment-react', detail, options);
  }
}

/**
 * Class of every `lr-comment-submit` event; `event instanceof LyraCommentSubmitEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraCommentSubmitEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-comment-submit']>> {
  static override get eventName(): 'lr-comment-submit' { return 'lr-comment-submit'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-comment-submit']>, options?: LyraEventOptions) {
    super('lr-comment-submit', detail, options);
  }
}

/**
 * Class of every `lr-comment-submit-request` event; `event instanceof
 * LyraCommentSubmitRequestEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraCommentSubmitRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-comment-submit-request']>> {
  static override get eventName(): 'lr-comment-submit-request' { return 'lr-comment-submit-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-comment-submit-request']>, options?: LyraEventOptions) {
    super('lr-comment-submit-request', detail, options);
  }
}

/**
 * Class of every `lr-community-activate` event; `event instanceof LyraCommunityActivateEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraCommunityActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-community-activate']>> {
  static override get eventName(): 'lr-community-activate' { return 'lr-community-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-community-activate']>, options?: LyraEventOptions) {
    super('lr-community-activate', detail, options);
  }
}

/**
 * Class of every `lr-complete` event; `event instanceof LyraCompleteEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraCompleteEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-complete']>> {
  static override get eventName(): 'lr-complete' { return 'lr-complete'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-complete']>, options?: LyraEventOptions) {
    super('lr-complete', detail, options);
  }
}

/**
 * Class of every `lr-connect` event; `event instanceof LyraConnectEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraConnectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-connect']>> {
  static override get eventName(): 'lr-connect' { return 'lr-connect'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-connect']>, options?: LyraEventOptions) {
    super('lr-connect', detail, options);
  }
}

/**
 * Class of every `lr-connector-action` event; `event instanceof LyraConnectorActionEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraConnectorActionEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-connector-action']>> {
  static override get eventName(): 'lr-connector-action' { return 'lr-connector-action'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-connector-action']>, options?: LyraEventOptions) {
    super('lr-connector-action', detail, options);
  }
}

/**
 * Class of every `lr-content-change` event; `event instanceof LyraContentChangeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraContentChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-content-change']>> {
  static override get eventName(): 'lr-content-change' { return 'lr-content-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-content-change']>, options?: LyraEventOptions) {
    super('lr-content-change', detail, options);
  }
}

/**
 * Class of every `lr-content-filtered` event; `event instanceof LyraContentFilteredEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraContentFilteredEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-content-filtered']>> {
  static override get eventName(): 'lr-content-filtered' { return 'lr-content-filtered'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-content-filtered']>, options?: LyraEventOptions) {
    super('lr-content-filtered', detail, options);
  }
}

/**
 * Class of every `lr-content-settled` event; `event instanceof LyraContentSettledEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraContentSettledEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-content-settled']>> {
  static override get eventName(): 'lr-content-settled' { return 'lr-content-settled'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-content-settled']>, options?: LyraEventOptions) {
    super('lr-content-settled', detail, options);
  }
}

/**
 * Class of every `lr-copy` event; `event instanceof LyraCopyEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraCopyEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-copy']>> {
  static override get eventName(): 'lr-copy' { return 'lr-copy'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-copy']>, options?: LyraEventOptions) {
    super('lr-copy', detail, options);
  }
}

/**
 * Class of every `lr-copy-error` event; `event instanceof LyraCopyErrorEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraCopyErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-copy-error']>> {
  static override get eventName(): 'lr-copy-error' { return 'lr-copy-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-copy-error']>, options?: LyraEventOptions) {
    super('lr-copy-error', detail, options);
  }
}

/**
 * Class of every `lr-create` event; `event instanceof LyraCreateEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraCreateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-create']>> {
  static override get eventName(): 'lr-create' { return 'lr-create'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-create']>, options?: LyraEventOptions) {
    super('lr-create', detail, options);
  }
}

/**
 * Class of every `lr-cue-change` event; `event instanceof LyraCueChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraCueChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-cue-change']>> {
  static override get eventName(): 'lr-cue-change' { return 'lr-cue-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-cue-change']>, options?: LyraEventOptions) {
    super('lr-cue-change', detail, options);
  }
}

/**
 * Class of every `lr-data-error` event; `event instanceof LyraDataErrorEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraDataErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-data-error']>> {
  static override get eventName(): 'lr-data-error' { return 'lr-data-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-data-error']>, options?: LyraEventOptions) {
    super('lr-data-error', detail, options);
  }
}

/**
 * Class of every `lr-data-view-change` event; `event instanceof LyraDataViewChangeEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraDataViewChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-data-view-change']>> {
  static override get eventName(): 'lr-data-view-change' { return 'lr-data-view-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-data-view-change']>, options?: LyraEventOptions) {
    super('lr-data-view-change', detail, options);
  }
}

/**
 * Class of every `lr-data-view-change-request` event; `event instanceof
 * LyraDataViewChangeRequestEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraDataViewChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-data-view-change-request']>> {
  static override get eventName(): 'lr-data-view-change-request' { return 'lr-data-view-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-data-view-change-request']>, options?: LyraEventOptions) {
    super('lr-data-view-change-request', detail, options);
  }
}

/**
 * Class of every `lr-data-view-column-change` event; `event instanceof
 * LyraDataViewColumnChangeEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraDataViewColumnChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-data-view-column-change']>> {
  static override get eventName(): 'lr-data-view-column-change' { return 'lr-data-view-column-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-data-view-column-change']>, options?: LyraEventOptions) {
    super('lr-data-view-column-change', detail, options);
  }
}

/**
 * Class of every `lr-data-view-column-change-request` event; `event instanceof
 * LyraDataViewColumnChangeRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraDataViewColumnChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-data-view-column-change-request']>> {
  static override get eventName(): 'lr-data-view-column-change-request' { return 'lr-data-view-column-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-data-view-column-change-request']>, options?: LyraEventOptions) {
    super('lr-data-view-column-change-request', detail, options);
  }
}

/**
 * Class of every `lr-date-select` event; `event instanceof LyraDateSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraDateSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-date-select']>> {
  static override get eventName(): 'lr-date-select' { return 'lr-date-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-date-select']>, options?: LyraEventOptions) {
    super('lr-date-select', detail, options);
  }
}

/**
 * Class of every `lr-datum-activate` event; `event instanceof LyraDatumActivateEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraDatumActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-datum-activate']>> {
  static override get eventName(): 'lr-datum-activate' { return 'lr-datum-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-datum-activate']>, options?: LyraEventOptions) {
    super('lr-datum-activate', detail, options);
  }
}

/**
 * Class of every `lr-datum-visibility-change` event; `event instanceof
 * LyraDatumVisibilityChangeEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraDatumVisibilityChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-datum-visibility-change']>> {
  static override get eventName(): 'lr-datum-visibility-change' { return 'lr-datum-visibility-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-datum-visibility-change']>, options?: LyraEventOptions) {
    super('lr-datum-visibility-change', detail, options);
  }
}

/**
 * Class of every `lr-datum-visibility-change-request` event; `event instanceof
 * LyraDatumVisibilityChangeRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraDatumVisibilityChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-datum-visibility-change-request']>> {
  static override get eventName(): 'lr-datum-visibility-change-request' { return 'lr-datum-visibility-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-datum-visibility-change-request']>, options?: LyraEventOptions) {
    super('lr-datum-visibility-change-request', detail, options);
  }
}

/**
 * Class of every `lr-decision-settled` event; `event instanceof LyraDecisionSettledEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraDecisionSettledEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-decision-settled']>> {
  static override get eventName(): 'lr-decision-settled' { return 'lr-decision-settled'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-decision-settled']>, options?: LyraEventOptions) {
    super('lr-decision-settled', detail, options);
  }
}

/**
 * Class of every `lr-deny-request` event; `event instanceof LyraDenyRequestEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraDenyRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-deny-request']>> {
  static override get eventName(): 'lr-deny-request' { return 'lr-deny-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-deny-request']>, options?: LyraEventOptions) {
    super('lr-deny-request', detail, options);
  }
}

/**
 * Class of every `lr-detect` event; `event instanceof LyraDetectEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraDetectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-detect']>> {
  static override get eventName(): 'lr-detect' { return 'lr-detect'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-detect']>, options?: LyraEventOptions) {
    super('lr-detect', detail, options);
  }
}

/**
 * Class of every `lr-disconnect` event; `event instanceof LyraDisconnectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraDisconnectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-disconnect']>> {
  static override get eventName(): 'lr-disconnect' { return 'lr-disconnect'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-disconnect']>, options?: LyraEventOptions) {
    super('lr-disconnect', detail, options);
  }
}

/**
 * Class of every `lr-dismiss` event; `event instanceof LyraDismissEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraDismissEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-dismiss']>> {
  static override get eventName(): 'lr-dismiss' { return 'lr-dismiss'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-dismiss']>, options?: LyraEventOptions) {
    super('lr-dismiss', detail, options);
  }
}

/**
 * Class of every `lr-download` event; `event instanceof LyraDownloadEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraDownloadEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-download']>> {
  static override get eventName(): 'lr-download' { return 'lr-download'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-download']>, options?: LyraEventOptions) {
    super('lr-download', detail, options);
  }
}

/**
 * Class of every `lr-download-request` event; `event instanceof LyraDownloadRequestEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraDownloadRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-download-request']>> {
  static override get eventName(): 'lr-download-request' { return 'lr-download-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-download-request']>, options?: LyraEventOptions) {
    super('lr-download-request', detail, options);
  }
}

/**
 * Class of every `lr-drill` event; `event instanceof LyraDrillEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraDrillEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-drill']>> {
  static override get eventName(): 'lr-drill' { return 'lr-drill'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-drill']>, options?: LyraEventOptions) {
    super('lr-drill', detail, options);
  }
}

/**
 * Class of every `lr-drilldown-category-change` event; `event instanceof
 * LyraDrilldownCategoryChangeEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraDrilldownCategoryChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-drilldown-category-change']>> {
  static override get eventName(): 'lr-drilldown-category-change' { return 'lr-drilldown-category-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-drilldown-category-change']>, options?: LyraEventOptions) {
    super('lr-drilldown-category-change', detail, options);
  }
}

/**
 * Class of every `lr-drilldown-document-download` event; `event instanceof
 * LyraDrilldownDocumentDownloadEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraDrilldownDocumentDownloadEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-drilldown-document-download']>> {
  static override get eventName(): 'lr-drilldown-document-download' { return 'lr-drilldown-document-download'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-drilldown-document-download']>, options?: LyraEventOptions) {
    super('lr-drilldown-document-download', detail, options);
  }
}

/**
 * Class of every `lr-drilldown-document-highlight-activate` event; `event instanceof
 * LyraDrilldownDocumentHighlightActivateEvent` is true for the events components dispatch and
 * narrows `detail`.
 */
export class LyraDrilldownDocumentHighlightActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-drilldown-document-highlight-activate']>> {
  static override get eventName(): 'lr-drilldown-document-highlight-activate' { return 'lr-drilldown-document-highlight-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-drilldown-document-highlight-activate']>, options?: LyraEventOptions) {
    super('lr-drilldown-document-highlight-activate', detail, options);
  }
}

/**
 * Class of every `lr-drilldown-document-render-error` event; `event instanceof
 * LyraDrilldownDocumentRenderErrorEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraDrilldownDocumentRenderErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-drilldown-document-render-error']>> {
  static override get eventName(): 'lr-drilldown-document-render-error' { return 'lr-drilldown-document-render-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-drilldown-document-render-error']>, options?: LyraEventOptions) {
    super('lr-drilldown-document-render-error', detail, options);
  }
}

/**
 * Class of every `lr-drilldown-entity-activate` event; `event instanceof
 * LyraDrilldownEntityActivateEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraDrilldownEntityActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-drilldown-entity-activate']>> {
  static override get eventName(): 'lr-drilldown-entity-activate' { return 'lr-drilldown-entity-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-drilldown-entity-activate']>, options?: LyraEventOptions) {
    super('lr-drilldown-entity-activate', detail, options);
  }
}

/**
 * Class of every `lr-drilldown-evidence-expand` event; `event instanceof
 * LyraDrilldownEvidenceExpandEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraDrilldownEvidenceExpandEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-drilldown-evidence-expand']>> {
  static override get eventName(): 'lr-drilldown-evidence-expand' { return 'lr-drilldown-evidence-expand'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-drilldown-evidence-expand']>, options?: LyraEventOptions) {
    super('lr-drilldown-evidence-expand', detail, options);
  }
}

/**
 * Class of every `lr-drilldown-evidence-open` event; `event instanceof
 * LyraDrilldownEvidenceOpenEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraDrilldownEvidenceOpenEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-drilldown-evidence-open']>> {
  static override get eventName(): 'lr-drilldown-evidence-open' { return 'lr-drilldown-evidence-open'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-drilldown-evidence-open']>, options?: LyraEventOptions) {
    super('lr-drilldown-evidence-open', detail, options);
  }
}

/**
 * Class of every `lr-drilldown-navigate` event; `event instanceof LyraDrilldownNavigateEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraDrilldownNavigateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-drilldown-navigate']>> {
  static override get eventName(): 'lr-drilldown-navigate' { return 'lr-drilldown-navigate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-drilldown-navigate']>, options?: LyraEventOptions) {
    super('lr-drilldown-navigate', detail, options);
  }
}

/**
 * Class of every `lr-edge-activate` event; `event instanceof LyraEdgeActivateEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraEdgeActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-edge-activate']>> {
  static override get eventName(): 'lr-edge-activate' { return 'lr-edge-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-edge-activate']>, options?: LyraEventOptions) {
    super('lr-edge-activate', detail, options);
  }
}

/**
 * Class of every `lr-edge-enter` event; `event instanceof LyraEdgeEnterEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraEdgeEnterEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-edge-enter']>> {
  static override get eventName(): 'lr-edge-enter' { return 'lr-edge-enter'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-edge-enter']>, options?: LyraEventOptions) {
    super('lr-edge-enter', detail, options);
  }
}

/**
 * Class of every `lr-edge-leave` event; `event instanceof LyraEdgeLeaveEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraEdgeLeaveEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-edge-leave']>> {
  static override get eventName(): 'lr-edge-leave' { return 'lr-edge-leave'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-edge-leave']>, options?: LyraEventOptions) {
    super('lr-edge-leave', detail, options);
  }
}

/**
 * Class of every `lr-edit` event; `event instanceof LyraEditEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraEditEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-edit']>> {
  static override get eventName(): 'lr-edit' { return 'lr-edit'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-edit']>, options?: LyraEventOptions) {
    super('lr-edit', detail, options);
  }
}

/**
 * Class of every `lr-edit-start` event; `event instanceof LyraEditStartEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraEditStartEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-edit-start']>> {
  static override get eventName(): 'lr-edit-start' { return 'lr-edit-start'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-edit-start']>, options?: LyraEventOptions) {
    super('lr-edit-start', detail, options);
  }
}

/**
 * Class of every `lr-editing-error` event; `event instanceof LyraEditingErrorEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraEditingErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-editing-error']>> {
  static override get eventName(): 'lr-editing-error' { return 'lr-editing-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-editing-error']>, options?: LyraEventOptions) {
    super('lr-editing-error', detail, options);
  }
}

/**
 * Class of every `lr-editor-error` event; `event instanceof LyraEditorErrorEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraEditorErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-editor-error']>> {
  static override get eventName(): 'lr-editor-error' { return 'lr-editor-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-editor-error']>, options?: LyraEventOptions) {
    super('lr-editor-error', detail, options);
  }
}

/**
 * Class of every `lr-element-hover` event; `event instanceof LyraElementHoverEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraElementHoverEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-element-hover']>> {
  static override get eventName(): 'lr-element-hover' { return 'lr-element-hover'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-element-hover']>, options?: LyraEventOptions) {
    super('lr-element-hover', detail, options);
  }
}

/**
 * Class of every `lr-element-pick` event; `event instanceof LyraElementPickEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraElementPickEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-element-pick']>> {
  static override get eventName(): 'lr-element-pick' { return 'lr-element-pick'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-element-pick']>, options?: LyraEventOptions) {
    super('lr-element-pick', detail, options);
  }
}

/**
 * Class of every `lr-element-pick-cancel` event; `event instanceof LyraElementPickCancelEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraElementPickCancelEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-element-pick-cancel']>> {
  static override get eventName(): 'lr-element-pick-cancel' { return 'lr-element-pick-cancel'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-element-pick-cancel']>, options?: LyraEventOptions) {
    super('lr-element-pick-cancel', detail, options);
  }
}

/**
 * Class of every `lr-ended` event; `event instanceof LyraEndedEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraEndedEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-ended']>> {
  static override get eventName(): 'lr-ended' { return 'lr-ended'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-ended']>, options?: LyraEventOptions) {
    super('lr-ended', detail, options);
  }
}

/**
 * Class of every `lr-engine-fallback` event; `event instanceof LyraEngineFallbackEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraEngineFallbackEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-engine-fallback']>> {
  static override get eventName(): 'lr-engine-fallback' { return 'lr-engine-fallback'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-engine-fallback']>, options?: LyraEventOptions) {
    super('lr-engine-fallback', detail, options);
  }
}

/**
 * Class of every `lr-entity-open` event; `event instanceof LyraEntityOpenEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraEntityOpenEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-entity-open']>> {
  static override get eventName(): 'lr-entity-open' { return 'lr-entity-open'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-entity-open']>, options?: LyraEventOptions) {
    super('lr-entity-open', detail, options);
  }
}

/**
 * Class of every `lr-entity-select` event; `event instanceof LyraEntitySelectEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraEntitySelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-entity-select']>> {
  static override get eventName(): 'lr-entity-select' { return 'lr-entity-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-entity-select']>, options?: LyraEventOptions) {
    super('lr-entity-select', detail, options);
  }
}

/**
 * Class of every `lr-entry-add` event; `event instanceof LyraEntryAddEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraEntryAddEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-entry-add']>> {
  static override get eventName(): 'lr-entry-add' { return 'lr-entry-add'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-entry-add']>, options?: LyraEventOptions) {
    super('lr-entry-add', detail, options);
  }
}

/**
 * Class of every `lr-entry-remove` event; `event instanceof LyraEntryRemoveEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraEntryRemoveEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-entry-remove']>> {
  static override get eventName(): 'lr-entry-remove' { return 'lr-entry-remove'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-entry-remove']>, options?: LyraEventOptions) {
    super('lr-entry-remove', detail, options);
  }
}

/**
 * Class of every `lr-entry-toggle` event; `event instanceof LyraEntryToggleEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraEntryToggleEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-entry-toggle']>> {
  static override get eventName(): 'lr-entry-toggle' { return 'lr-entry-toggle'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-entry-toggle']>, options?: LyraEventOptions) {
    super('lr-entry-toggle', detail, options);
  }
}

/**
 * Class of every `lr-error` event; `event instanceof LyraErrorEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-error']>> {
  static override get eventName(): 'lr-error' { return 'lr-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-error']>, options?: LyraEventOptions) {
    super('lr-error', detail, options);
  }
}

/**
 * Class of every `lr-event-create-request` event; `event instanceof LyraEventCreateRequestEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraEventCreateRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-event-create-request']>> {
  static override get eventName(): 'lr-event-create-request' { return 'lr-event-create-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-event-create-request']>, options?: LyraEventOptions) {
    super('lr-event-create-request', detail, options);
  }
}

/**
 * Class of every `lr-event-move-request` event; `event instanceof LyraEventMoveRequestEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraEventMoveRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-event-move-request']>> {
  static override get eventName(): 'lr-event-move-request' { return 'lr-event-move-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-event-move-request']>, options?: LyraEventOptions) {
    super('lr-event-move-request', detail, options);
  }
}

/**
 * Class of every `lr-event-resize-request` event; `event instanceof LyraEventResizeRequestEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraEventResizeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-event-resize-request']>> {
  static override get eventName(): 'lr-event-resize-request' { return 'lr-event-resize-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-event-resize-request']>, options?: LyraEventOptions) {
    super('lr-event-resize-request', detail, options);
  }
}

/**
 * Class of every `lr-event-select` event; `event instanceof LyraEventSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraEventSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-event-select']>> {
  static override get eventName(): 'lr-event-select' { return 'lr-event-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-event-select']>, options?: LyraEventOptions) {
    super('lr-event-select', detail, options);
  }
}

/**
 * Class of every `lr-example-add-request` event; `event instanceof LyraExampleAddRequestEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraExampleAddRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-example-add-request']>> {
  static override get eventName(): 'lr-example-add-request' { return 'lr-example-add-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-example-add-request']>, options?: LyraEventOptions) {
    super('lr-example-add-request', detail, options);
  }
}

/**
 * Class of every `lr-example-citation-open` event; `event instanceof LyraExampleCitationOpenEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraExampleCitationOpenEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-example-citation-open']>> {
  static override get eventName(): 'lr-example-citation-open' { return 'lr-example-citation-open'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-example-citation-open']>, options?: LyraEventOptions) {
    super('lr-example-citation-open', detail, options);
  }
}

/**
 * Class of every `lr-example-citation-select` event; `event instanceof
 * LyraExampleCitationSelectEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraExampleCitationSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-example-citation-select']>> {
  static override get eventName(): 'lr-example-citation-select' { return 'lr-example-citation-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-example-citation-select']>, options?: LyraEventOptions) {
    super('lr-example-citation-select', detail, options);
  }
}

/**
 * Class of every `lr-example-claim-select` event; `event instanceof LyraExampleClaimSelectEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraExampleClaimSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-example-claim-select']>> {
  static override get eventName(): 'lr-example-claim-select' { return 'lr-example-claim-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-example-claim-select']>, options?: LyraEventOptions) {
    super('lr-example-claim-select', detail, options);
  }
}

/**
 * Class of every `lr-example-remove-request` event; `event instanceof
 * LyraExampleRemoveRequestEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraExampleRemoveRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-example-remove-request']>> {
  static override get eventName(): 'lr-example-remove-request' { return 'lr-example-remove-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-example-remove-request']>, options?: LyraEventOptions) {
    super('lr-example-remove-request', detail, options);
  }
}

/**
 * Class of every `lr-example-select` event; `event instanceof LyraExampleSelectEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraExampleSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-example-select']>> {
  static override get eventName(): 'lr-example-select' { return 'lr-example-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-example-select']>, options?: LyraEventOptions) {
    super('lr-example-select', detail, options);
  }
}

/**
 * Class of every `lr-example-select-request` event; `event instanceof
 * LyraExampleSelectRequestEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraExampleSelectRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-example-select-request']>> {
  static override get eventName(): 'lr-example-select-request' { return 'lr-example-select-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-example-select-request']>, options?: LyraEventOptions) {
    super('lr-example-select-request', detail, options);
  }
}

/**
 * Class of every `lr-example-toggle` event; `event instanceof LyraExampleToggleEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraExampleToggleEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-example-toggle']>> {
  static override get eventName(): 'lr-example-toggle' { return 'lr-example-toggle'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-example-toggle']>, options?: LyraEventOptions) {
    super('lr-example-toggle', detail, options);
  }
}

/**
 * Class of every `lr-example-tool-activate` event; `event instanceof LyraExampleToolActivateEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraExampleToolActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-example-tool-activate']>> {
  static override get eventName(): 'lr-example-tool-activate' { return 'lr-example-tool-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-example-tool-activate']>, options?: LyraEventOptions) {
    super('lr-example-tool-activate', detail, options);
  }
}

/**
 * Class of every `lr-example-tool-render-error` event; `event instanceof
 * LyraExampleToolRenderErrorEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraExampleToolRenderErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-example-tool-render-error']>> {
  static override get eventName(): 'lr-example-tool-render-error' { return 'lr-example-tool-render-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-example-tool-render-error']>, options?: LyraEventOptions) {
    super('lr-example-tool-render-error', detail, options);
  }
}

/**
 * Class of every `lr-expand` event; `event instanceof LyraExpandEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraExpandEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-expand']>> {
  static override get eventName(): 'lr-expand' { return 'lr-expand'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-expand']>, options?: LyraEventOptions) {
    super('lr-expand', detail, options);
  }
}

/**
 * Class of every `lr-export` event; `event instanceof LyraExportEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraExportEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-export']>> {
  static override get eventName(): 'lr-export' { return 'lr-export'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-export']>, options?: LyraEventOptions) {
    super('lr-export', detail, options);
  }
}

/**
 * Class of every `lr-export-complete` event; `event instanceof LyraExportCompleteEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraExportCompleteEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-export-complete']>> {
  static override get eventName(): 'lr-export-complete' { return 'lr-export-complete'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-export-complete']>, options?: LyraEventOptions) {
    super('lr-export-complete', detail, options);
  }
}

/**
 * Class of every `lr-export-error` event; `event instanceof LyraExportErrorEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraExportErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-export-error']>> {
  static override get eventName(): 'lr-export-error' { return 'lr-export-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-export-error']>, options?: LyraEventOptions) {
    super('lr-export-error', detail, options);
  }
}

/**
 * Class of every `lr-export-request` event; `event instanceof LyraExportRequestEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraExportRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-export-request']>> {
  static override get eventName(): 'lr-export-request' { return 'lr-export-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-export-request']>, options?: LyraEventOptions) {
    super('lr-export-request', detail, options);
  }
}

/**
 * Class of every `lr-feedback-change` event; `event instanceof LyraFeedbackChangeEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraFeedbackChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-feedback-change']>> {
  static override get eventName(): 'lr-feedback-change' { return 'lr-feedback-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-feedback-change']>, options?: LyraEventOptions) {
    super('lr-feedback-change', detail, options);
  }
}

/**
 * Class of every `lr-feedback-submit-request` event; `event instanceof
 * LyraFeedbackSubmitRequestEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraFeedbackSubmitRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-feedback-submit-request']>> {
  static override get eventName(): 'lr-feedback-submit-request' { return 'lr-feedback-submit-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-feedback-submit-request']>, options?: LyraEventOptions) {
    super('lr-feedback-submit-request', detail, options);
  }
}

/**
 * Class of every `lr-feedback-withdraw-request` event; `event instanceof
 * LyraFeedbackWithdrawRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraFeedbackWithdrawRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-feedback-withdraw-request']>> {
  static override get eventName(): 'lr-feedback-withdraw-request' { return 'lr-feedback-withdraw-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-feedback-withdraw-request']>, options?: LyraEventOptions) {
    super('lr-feedback-withdraw-request', detail, options);
  }
}

/**
 * Class of every `lr-file-open` event; `event instanceof LyraFileOpenEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraFileOpenEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-file-open']>> {
  static override get eventName(): 'lr-file-open' { return 'lr-file-open'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-file-open']>, options?: LyraEventOptions) {
    super('lr-file-open', detail, options);
  }
}

/**
 * Class of every `lr-file-select` event; `event instanceof LyraFileSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraFileSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-file-select']>> {
  static override get eventName(): 'lr-file-select' { return 'lr-file-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-file-select']>, options?: LyraEventOptions) {
    super('lr-file-select', detail, options);
  }
}

/**
 * Class of every `lr-files` event; `event instanceof LyraFilesEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraFilesEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-files']>> {
  static override get eventName(): 'lr-files' { return 'lr-files'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-files']>, options?: LyraEventOptions) {
    super('lr-files', detail, options);
  }
}

/**
 * Class of every `lr-filter` event; `event instanceof LyraFilterEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraFilterEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-filter']>> {
  static override get eventName(): 'lr-filter' { return 'lr-filter'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-filter']>, options?: LyraEventOptions) {
    super('lr-filter', detail, options);
  }
}

/**
 * Class of every `lr-filter-change` event; `event instanceof LyraFilterChangeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraFilterChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-filter-change']>> {
  static override get eventName(): 'lr-filter-change' { return 'lr-filter-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-filter-change']>, options?: LyraEventOptions) {
    super('lr-filter-change', detail, options);
  }
}

/**
 * Class of every `lr-filter-request` event; `event instanceof LyraFilterRequestEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraFilterRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-filter-request']>> {
  static override get eventName(): 'lr-filter-request' { return 'lr-filter-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-filter-request']>, options?: LyraEventOptions) {
    super('lr-filter-request', detail, options);
  }
}

/**
 * Class of every `lr-filters-change` event; `event instanceof LyraFiltersChangeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraFiltersChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-filters-change']>> {
  static override get eventName(): 'lr-filters-change' { return 'lr-filters-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-filters-change']>, options?: LyraEventOptions) {
    super('lr-filters-change', detail, options);
  }
}

/**
 * Class of every `lr-finish` event; `event instanceof LyraFinishEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraFinishEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-finish']>> {
  static override get eventName(): 'lr-finish' { return 'lr-finish'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-finish']>, options?: LyraEventOptions) {
    super('lr-finish', detail, options);
  }
}

/**
 * Class of every `lr-fit-change` event; `event instanceof LyraFitChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraFitChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-fit-change']>> {
  static override get eventName(): 'lr-fit-change' { return 'lr-fit-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-fit-change']>, options?: LyraEventOptions) {
    super('lr-fit-change', detail, options);
  }
}

/**
 * Class of every `lr-focus-day` event; `event instanceof LyraFocusDayEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraFocusDayEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-focus-day']>> {
  static override get eventName(): 'lr-focus-day' { return 'lr-focus-day'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-focus-day']>, options?: LyraEventOptions) {
    super('lr-focus-day', detail, options);
  }
}

/**
 * Class of every `lr-follow-change` event; `event instanceof LyraFollowChangeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraFollowChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-follow-change']>> {
  static override get eventName(): 'lr-follow-change' { return 'lr-follow-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-follow-change']>, options?: LyraEventOptions) {
    super('lr-follow-change', detail, options);
  }
}

/**
 * Class of every `lr-forget` event; `event instanceof LyraForgetEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraForgetEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-forget']>> {
  static override get eventName(): 'lr-forget' { return 'lr-forget'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-forget']>, options?: LyraEventOptions) {
    super('lr-forget', detail, options);
  }
}

/**
 * Class of every `lr-form-field-change` event; `event instanceof LyraFormFieldChangeEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraFormFieldChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-form-field-change']>> {
  static override get eventName(): 'lr-form-field-change' { return 'lr-form-field-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-form-field-change']>, options?: LyraEventOptions) {
    super('lr-form-field-change', detail, options);
  }
}

/**
 * Class of every `lr-form-field-input` event; `event instanceof LyraFormFieldInputEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraFormFieldInputEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-form-field-input']>> {
  static override get eventName(): 'lr-form-field-input' { return 'lr-form-field-input'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-form-field-input']>, options?: LyraEventOptions) {
    super('lr-form-field-input', detail, options);
  }
}

/**
 * Class of every `lr-frame-hover` event; `event instanceof LyraFrameHoverEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraFrameHoverEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-frame-hover']>> {
  static override get eventName(): 'lr-frame-hover' { return 'lr-frame-hover'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-frame-hover']>, options?: LyraEventOptions) {
    super('lr-frame-hover', detail, options);
  }
}

/**
 * Class of every `lr-frame-select` event; `event instanceof LyraFrameSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraFrameSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-frame-select']>> {
  static override get eventName(): 'lr-frame-select' { return 'lr-frame-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-frame-select']>, options?: LyraEventOptions) {
    super('lr-frame-select', detail, options);
  }
}

/**
 * Class of every `lr-frame-zoom` event; `event instanceof LyraFrameZoomEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraFrameZoomEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-frame-zoom']>> {
  static override get eventName(): 'lr-frame-zoom' { return 'lr-frame-zoom'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-frame-zoom']>, options?: LyraEventOptions) {
    super('lr-frame-zoom', detail, options);
  }
}

/**
 * Class of every `lr-fullscreen-change` event; `event instanceof LyraFullscreenChangeEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraFullscreenChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-fullscreen-change']>> {
  static override get eventName(): 'lr-fullscreen-change' { return 'lr-fullscreen-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-fullscreen-change']>, options?: LyraEventOptions) {
    super('lr-fullscreen-change', detail, options);
  }
}

/**
 * Class of every `lr-fullscreen-request` event; `event instanceof LyraFullscreenRequestEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraFullscreenRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-fullscreen-request']>> {
  static override get eventName(): 'lr-fullscreen-request' { return 'lr-fullscreen-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-fullscreen-request']>, options?: LyraEventOptions) {
    super('lr-fullscreen-request', detail, options);
  }
}

/**
 * Class of every `lr-graph-view-change` event; `event instanceof LyraGraphViewChangeEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraGraphViewChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-graph-view-change']>> {
  static override get eventName(): 'lr-graph-view-change' { return 'lr-graph-view-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-graph-view-change']>, options?: LyraEventOptions) {
    super('lr-graph-view-change', detail, options);
  }
}

/**
 * Class of every `lr-group-collapse` event; `event instanceof LyraGroupCollapseEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraGroupCollapseEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-group-collapse']>> {
  static override get eventName(): 'lr-group-collapse' { return 'lr-group-collapse'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-group-collapse']>, options?: LyraEventOptions) {
    super('lr-group-collapse', detail, options);
  }
}

/**
 * Class of every `lr-group-expand` event; `event instanceof LyraGroupExpandEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraGroupExpandEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-group-expand']>> {
  static override get eventName(): 'lr-group-expand' { return 'lr-group-expand'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-group-expand']>, options?: LyraEventOptions) {
    super('lr-group-expand', detail, options);
  }
}

/**
 * Class of every `lr-group-toggle` event; `event instanceof LyraGroupToggleEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraGroupToggleEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-group-toggle']>> {
  static override get eventName(): 'lr-group-toggle' { return 'lr-group-toggle'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-group-toggle']>, options?: LyraEventOptions) {
    super('lr-group-toggle', detail, options);
  }
}

/**
 * Class of every `lr-group-toggle-request` event; `event instanceof LyraGroupToggleRequestEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraGroupToggleRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-group-toggle-request']>> {
  static override get eventName(): 'lr-group-toggle-request' { return 'lr-group-toggle-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-group-toggle-request']>, options?: LyraEventOptions) {
    super('lr-group-toggle-request', detail, options);
  }
}

/**
 * Class of every `lr-hidden-types-change` event; `event instanceof LyraHiddenTypesChangeEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraHiddenTypesChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-hidden-types-change']>> {
  static override get eventName(): 'lr-hidden-types-change' { return 'lr-hidden-types-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-hidden-types-change']>, options?: LyraEventOptions) {
    super('lr-hidden-types-change', detail, options);
  }
}

/**
 * Class of every `lr-hidden-types-change-request` event; `event instanceof
 * LyraHiddenTypesChangeRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraHiddenTypesChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-hidden-types-change-request']>> {
  static override get eventName(): 'lr-hidden-types-change-request' { return 'lr-hidden-types-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-hidden-types-change-request']>, options?: LyraEventOptions) {
    super('lr-hidden-types-change-request', detail, options);
  }
}

/**
 * Class of every `lr-hide` event; `event instanceof LyraHideEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraHideEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-hide']>> {
  static override get eventName(): 'lr-hide' { return 'lr-hide'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-hide']>, options?: LyraEventOptions) {
    super('lr-hide', detail, options);
  }
}

/**
 * Class of every `lr-highlight-activate` event; `event instanceof LyraHighlightActivateEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraHighlightActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-highlight-activate']>> {
  static override get eventName(): 'lr-highlight-activate' { return 'lr-highlight-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-highlight-activate']>, options?: LyraEventOptions) {
    super('lr-highlight-activate', detail, options);
  }
}

/**
 * Class of every `lr-hover` event; `event instanceof LyraHoverEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraHoverEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-hover']>> {
  static override get eventName(): 'lr-hover' { return 'lr-hover'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-hover']>, options?: LyraEventOptions) {
    super('lr-hover', detail, options);
  }
}

/**
 * Class of every `lr-import-request` event; `event instanceof LyraImportRequestEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraImportRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-import-request']>> {
  static override get eventName(): 'lr-import-request' { return 'lr-import-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-import-request']>, options?: LyraEventOptions) {
    super('lr-import-request', detail, options);
  }
}

/**
 * Class of every `lr-include-error` event; `event instanceof LyraIncludeErrorEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraIncludeErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-include-error']>> {
  static override get eventName(): 'lr-include-error' { return 'lr-include-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-include-error']>, options?: LyraEventOptions) {
    super('lr-include-error', detail, options);
  }
}

/**
 * Class of every `lr-index-change` event; `event instanceof LyraIndexChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraIndexChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-index-change']>> {
  static override get eventName(): 'lr-index-change' { return 'lr-index-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-index-change']>, options?: LyraEventOptions) {
    super('lr-index-change', detail, options);
  }
}

/**
 * Class of every `lr-ingestion-cancel` event; `event instanceof LyraIngestionCancelEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraIngestionCancelEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-ingestion-cancel']>> {
  static override get eventName(): 'lr-ingestion-cancel' { return 'lr-ingestion-cancel'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-ingestion-cancel']>, options?: LyraEventOptions) {
    super('lr-ingestion-cancel', detail, options);
  }
}

/**
 * Class of every `lr-ingestion-item-action` event; `event instanceof LyraIngestionItemActionEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraIngestionItemActionEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-ingestion-item-action']>> {
  static override get eventName(): 'lr-ingestion-item-action' { return 'lr-ingestion-item-action'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-ingestion-item-action']>, options?: LyraEventOptions) {
    super('lr-ingestion-item-action', detail, options);
  }
}

/**
 * Class of every `lr-ingestion-retry` event; `event instanceof LyraIngestionRetryEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraIngestionRetryEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-ingestion-retry']>> {
  static override get eventName(): 'lr-ingestion-retry' { return 'lr-ingestion-retry'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-ingestion-retry']>, options?: LyraEventOptions) {
    super('lr-ingestion-retry', detail, options);
  }
}

/**
 * Class of every `lr-initial-focus` event; `event instanceof LyraInitialFocusEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraInitialFocusEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-initial-focus']>> {
  static override get eventName(): 'lr-initial-focus' { return 'lr-initial-focus'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-initial-focus']>, options?: LyraEventOptions) {
    super('lr-initial-focus', detail, options);
  }
}

/**
 * Class of every `lr-input` event; `event instanceof LyraInputEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraInputEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-input']>> {
  static override get eventName(): 'lr-input' { return 'lr-input'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-input']>, options?: LyraEventOptions) {
    super('lr-input', detail, options);
  }
}

/**
 * Class of every `lr-input-settled` event; `event instanceof LyraInputSettledEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraInputSettledEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-input-settled']>> {
  static override get eventName(): 'lr-input-settled' { return 'lr-input-settled'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-input-settled']>, options?: LyraEventOptions) {
    super('lr-input-settled', detail, options);
  }
}

/**
 * Class of every `lr-interrupt` event; `event instanceof LyraInterruptEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraInterruptEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-interrupt']>> {
  static override get eventName(): 'lr-interrupt' { return 'lr-interrupt'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-interrupt']>, options?: LyraEventOptions) {
    super('lr-interrupt', detail, options);
  }
}

/**
 * Class of every `lr-intersect` event; `event instanceof LyraIntersectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraIntersectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-intersect']>> {
  static override get eventName(): 'lr-intersect' { return 'lr-intersect'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-intersect']>, options?: LyraEventOptions) {
    super('lr-intersect', detail, options);
  }
}

/**
 * Class of every `lr-intersection` event; `event instanceof LyraIntersectionEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraIntersectionEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-intersection']>> {
  static override get eventName(): 'lr-intersection' { return 'lr-intersection'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-intersection']>, options?: LyraEventOptions) {
    super('lr-intersection', detail, options);
  }
}

/**
 * Class of every `lr-invalid` event; `event instanceof LyraInvalidEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraInvalidEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-invalid']>> {
  static override get eventName(): 'lr-invalid' { return 'lr-invalid'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-invalid']>, options?: LyraEventOptions) {
    super('lr-invalid', detail, options);
  }
}

/**
 * Class of every `lr-item-action` event; `event instanceof LyraItemActionEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraItemActionEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-item-action']>> {
  static override get eventName(): 'lr-item-action' { return 'lr-item-action'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-item-action']>, options?: LyraEventOptions) {
    super('lr-item-action', detail, options);
  }
}

/**
 * Class of every `lr-item-activate` event; `event instanceof LyraItemActivateEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraItemActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-item-activate']>> {
  static override get eventName(): 'lr-item-activate' { return 'lr-item-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-item-activate']>, options?: LyraEventOptions) {
    super('lr-item-activate', detail, options);
  }
}

/**
 * Class of every `lr-item-change` event; `event instanceof LyraItemChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraItemChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-item-change']>> {
  static override get eventName(): 'lr-item-change' { return 'lr-item-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-item-change']>, options?: LyraEventOptions) {
    super('lr-item-change', detail, options);
  }
}

/**
 * Class of every `lr-layout` event; `event instanceof LyraLayoutEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraLayoutEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-layout']>> {
  static override get eventName(): 'lr-layout' { return 'lr-layout'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-layout']>, options?: LyraEventOptions) {
    super('lr-layout', detail, options);
  }
}

/**
 * Class of every `lr-layout-change` event; `event instanceof LyraLayoutChangeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraLayoutChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-layout-change']>> {
  static override get eventName(): 'lr-layout-change' { return 'lr-layout-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-layout-change']>, options?: LyraEventOptions) {
    super('lr-layout-change', detail, options);
  }
}

/**
 * Class of every `lr-lazy-change` event; `event instanceof LyraLazyChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraLazyChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-lazy-change']>> {
  static override get eventName(): 'lr-lazy-change' { return 'lr-lazy-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-lazy-change']>, options?: LyraEventOptions) {
    super('lr-lazy-change', detail, options);
  }
}

/**
 * Class of every `lr-lazy-load` event; `event instanceof LyraLazyLoadEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraLazyLoadEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-lazy-load']>> {
  static override get eventName(): 'lr-lazy-load' { return 'lr-lazy-load'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-lazy-load']>, options?: LyraEventOptions) {
    super('lr-lazy-load', detail, options);
  }
}

/**
 * Class of every `lr-legend-visibility-change` event; `event instanceof
 * LyraLegendVisibilityChangeEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraLegendVisibilityChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-legend-visibility-change']>> {
  static override get eventName(): 'lr-legend-visibility-change' { return 'lr-legend-visibility-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-legend-visibility-change']>, options?: LyraEventOptions) {
    super('lr-legend-visibility-change', detail, options);
  }
}

/**
 * Class of every `lr-legend-visibility-change-request` event; `event instanceof
 * LyraLegendVisibilityChangeRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraLegendVisibilityChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-legend-visibility-change-request']>> {
  static override get eventName(): 'lr-legend-visibility-change-request' { return 'lr-legend-visibility-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-legend-visibility-change-request']>, options?: LyraEventOptions) {
    super('lr-legend-visibility-change-request', detail, options);
  }
}

/**
 * Class of every `lr-level` event; `event instanceof LyraLevelEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraLevelEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-level']>> {
  static override get eventName(): 'lr-level' { return 'lr-level'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-level']>, options?: LyraEventOptions) {
    super('lr-level', detail, options);
  }
}

/**
 * Class of every `lr-line-activate` event; `event instanceof LyraLineActivateEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraLineActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-line-activate']>> {
  static override get eventName(): 'lr-line-activate' { return 'lr-line-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-line-activate']>, options?: LyraEventOptions) {
    super('lr-line-activate', detail, options);
  }
}

/**
 * Class of every `lr-link-activate` event; `event instanceof LyraLinkActivateEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraLinkActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-link-activate']>> {
  static override get eventName(): 'lr-link-activate' { return 'lr-link-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-link-activate']>, options?: LyraEventOptions) {
    super('lr-link-activate', detail, options);
  }
}

/**
 * Class of every `lr-load` event; `event instanceof LyraLoadEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraLoadEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-load']>> {
  static override get eventName(): 'lr-load' { return 'lr-load'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-load']>, options?: LyraEventOptions) {
    super('lr-load', detail, options);
  }
}

/**
 * Class of every `lr-load-children` event; `event instanceof LyraLoadChildrenEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraLoadChildrenEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-load-children']>> {
  static override get eventName(): 'lr-load-children' { return 'lr-load-children'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-load-children']>, options?: LyraEventOptions) {
    super('lr-load-children', detail, options);
  }
}

/**
 * Class of every `lr-load-error` event; `event instanceof LyraLoadErrorEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraLoadErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-load-error']>> {
  static override get eventName(): 'lr-load-error' { return 'lr-load-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-load-error']>, options?: LyraEventOptions) {
    super('lr-load-error', detail, options);
  }
}

/**
 * Class of every `lr-load-more` event; `event instanceof LyraLoadMoreEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraLoadMoreEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-load-more']>> {
  static override get eventName(): 'lr-load-more' { return 'lr-load-more'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-load-more']>, options?: LyraEventOptions) {
    super('lr-load-more', detail, options);
  }
}

/**
 * Class of every `lr-locale-change` event; `event instanceof LyraLocaleChangeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraLocaleChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-locale-change']>> {
  static override get eventName(): 'lr-locale-change' { return 'lr-locale-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-locale-change']>, options?: LyraEventOptions) {
    super('lr-locale-change', detail, options);
  }
}

/**
 * Class of every `lr-location-change` event; `event instanceof LyraLocationChangeEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraLocationChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-location-change']>> {
  static override get eventName(): 'lr-location-change' { return 'lr-location-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-location-change']>, options?: LyraEventOptions) {
    super('lr-location-change', detail, options);
  }
}

/**
 * Class of every `lr-log-select` event; `event instanceof LyraLogSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraLogSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-log-select']>> {
  static override get eventName(): 'lr-log-select' { return 'lr-log-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-log-select']>, options?: LyraEventOptions) {
    super('lr-log-select', detail, options);
  }
}

/**
 * Class of every `lr-map-anchor-close` event; `event instanceof LyraMapAnchorCloseEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraMapAnchorCloseEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-anchor-close']>> {
  static override get eventName(): 'lr-map-anchor-close' { return 'lr-map-anchor-close'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-anchor-close']>, options?: LyraEventOptions) {
    super('lr-map-anchor-close', detail, options);
  }
}

/**
 * Class of every `lr-map-anchor-close-request` event; `event instanceof
 * LyraMapAnchorCloseRequestEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraMapAnchorCloseRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-anchor-close-request']>> {
  static override get eventName(): 'lr-map-anchor-close-request' { return 'lr-map-anchor-close-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-anchor-close-request']>, options?: LyraEventOptions) {
    super('lr-map-anchor-close-request', detail, options);
  }
}

/**
 * Class of every `lr-map-anchor-disconnect` event; `event instanceof LyraMapAnchorDisconnectEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraMapAnchorDisconnectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-anchor-disconnect']>> {
  static override get eventName(): 'lr-map-anchor-disconnect' { return 'lr-map-anchor-disconnect'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-anchor-disconnect']>, options?: LyraEventOptions) {
    super('lr-map-anchor-disconnect', detail, options);
  }
}

/**
 * Class of every `lr-map-anchor-dismiss` event; `event instanceof LyraMapAnchorDismissEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraMapAnchorDismissEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-anchor-dismiss']>> {
  static override get eventName(): 'lr-map-anchor-dismiss' { return 'lr-map-anchor-dismiss'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-anchor-dismiss']>, options?: LyraEventOptions) {
    super('lr-map-anchor-dismiss', detail, options);
  }
}

/**
 * Class of every `lr-map-anchor-dismiss-request` event; `event instanceof
 * LyraMapAnchorDismissRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraMapAnchorDismissRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-anchor-dismiss-request']>> {
  static override get eventName(): 'lr-map-anchor-dismiss-request' { return 'lr-map-anchor-dismiss-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-anchor-dismiss-request']>, options?: LyraEventOptions) {
    super('lr-map-anchor-dismiss-request', detail, options);
  }
}

/**
 * Class of every `lr-map-attribution-toggle` event; `event instanceof
 * LyraMapAttributionToggleEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraMapAttributionToggleEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-attribution-toggle']>> {
  static override get eventName(): 'lr-map-attribution-toggle' { return 'lr-map-attribution-toggle'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-attribution-toggle']>, options?: LyraEventOptions) {
    super('lr-map-attribution-toggle', detail, options);
  }
}

/**
 * Class of every `lr-map-camera-interrupt` event; `event instanceof LyraMapCameraInterruptEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraMapCameraInterruptEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-camera-interrupt']>> {
  static override get eventName(): 'lr-map-camera-interrupt' { return 'lr-map-camera-interrupt'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-camera-interrupt']>, options?: LyraEventOptions) {
    super('lr-map-camera-interrupt', detail, options);
  }
}

/**
 * Class of every `lr-map-click` event; `event instanceof LyraMapClickEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraMapClickEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-click']>> {
  static override get eventName(): 'lr-map-click' { return 'lr-map-click'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-click']>, options?: LyraEventOptions) {
    super('lr-map-click', detail, options);
  }
}

/**
 * Class of every `lr-map-contextmenu` event; `event instanceof LyraMapContextmenuEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraMapContextmenuEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-contextmenu']>> {
  static override get eventName(): 'lr-map-contextmenu' { return 'lr-map-contextmenu'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-contextmenu']>, options?: LyraEventOptions) {
    super('lr-map-contextmenu', detail, options);
  }
}

/**
 * Class of every `lr-map-coordinate-copy` event; `event instanceof LyraMapCoordinateCopyEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraMapCoordinateCopyEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-coordinate-copy']>> {
  static override get eventName(): 'lr-map-coordinate-copy' { return 'lr-map-coordinate-copy'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-coordinate-copy']>, options?: LyraEventOptions) {
    super('lr-map-coordinate-copy', detail, options);
  }
}

/**
 * Class of every `lr-map-draw-cancel` event; `event instanceof LyraMapDrawCancelEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraMapDrawCancelEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-draw-cancel']>> {
  static override get eventName(): 'lr-map-draw-cancel' { return 'lr-map-draw-cancel'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-draw-cancel']>, options?: LyraEventOptions) {
    super('lr-map-draw-cancel', detail, options);
  }
}

/**
 * Class of every `lr-map-draw-change` event; `event instanceof LyraMapDrawChangeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraMapDrawChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-draw-change']>> {
  static override get eventName(): 'lr-map-draw-change' { return 'lr-map-draw-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-draw-change']>, options?: LyraEventOptions) {
    super('lr-map-draw-change', detail, options);
  }
}

/**
 * Class of every `lr-map-draw-complete` event; `event instanceof LyraMapDrawCompleteEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraMapDrawCompleteEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-draw-complete']>> {
  static override get eventName(): 'lr-map-draw-complete' { return 'lr-map-draw-complete'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-draw-complete']>, options?: LyraEventOptions) {
    super('lr-map-draw-complete', detail, options);
  }
}

/**
 * Class of every `lr-map-draw-start` event; `event instanceof LyraMapDrawStartEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraMapDrawStartEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-draw-start']>> {
  static override get eventName(): 'lr-map-draw-start' { return 'lr-map-draw-start'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-draw-start']>, options?: LyraEventOptions) {
    super('lr-map-draw-start', detail, options);
  }
}

/**
 * Class of every `lr-map-draw-vertex-end` event; `event instanceof LyraMapDrawVertexEndEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraMapDrawVertexEndEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-draw-vertex-end']>> {
  static override get eventName(): 'lr-map-draw-vertex-end' { return 'lr-map-draw-vertex-end'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-draw-vertex-end']>, options?: LyraEventOptions) {
    super('lr-map-draw-vertex-end', detail, options);
  }
}

/**
 * Class of every `lr-map-export-error` event; `event instanceof LyraMapExportErrorEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraMapExportErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-export-error']>> {
  static override get eventName(): 'lr-map-export-error' { return 'lr-map-export-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-export-error']>, options?: LyraEventOptions) {
    super('lr-map-export-error', detail, options);
  }
}

/**
 * Class of every `lr-map-feature-enter` event; `event instanceof LyraMapFeatureEnterEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraMapFeatureEnterEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-feature-enter']>> {
  static override get eventName(): 'lr-map-feature-enter' { return 'lr-map-feature-enter'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-feature-enter']>, options?: LyraEventOptions) {
    super('lr-map-feature-enter', detail, options);
  }
}

/**
 * Class of every `lr-map-feature-leave` event; `event instanceof LyraMapFeatureLeaveEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraMapFeatureLeaveEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-feature-leave']>> {
  static override get eventName(): 'lr-map-feature-leave' { return 'lr-map-feature-leave'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-feature-leave']>, options?: LyraEventOptions) {
    super('lr-map-feature-leave', detail, options);
  }
}

/**
 * Class of every `lr-map-geolocate` event; `event instanceof LyraMapGeolocateEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraMapGeolocateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-geolocate']>> {
  static override get eventName(): 'lr-map-geolocate' { return 'lr-map-geolocate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-geolocate']>, options?: LyraEventOptions) {
    super('lr-map-geolocate', detail, options);
  }
}

/**
 * Class of every `lr-map-geolocate-error` event; `event instanceof LyraMapGeolocateErrorEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraMapGeolocateErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-geolocate-error']>> {
  static override get eventName(): 'lr-map-geolocate-error' { return 'lr-map-geolocate-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-geolocate-error']>, options?: LyraEventOptions) {
    super('lr-map-geolocate-error', detail, options);
  }
}

/**
 * Class of every `lr-map-geolocate-out-of-bounds` event; `event instanceof
 * LyraMapGeolocateOutOfBoundsEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraMapGeolocateOutOfBoundsEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-geolocate-out-of-bounds']>> {
  static override get eventName(): 'lr-map-geolocate-out-of-bounds' { return 'lr-map-geolocate-out-of-bounds'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-geolocate-out-of-bounds']>, options?: LyraEventOptions) {
    super('lr-map-geolocate-out-of-bounds', detail, options);
  }
}

/**
 * Class of every `lr-map-idle` event; `event instanceof LyraMapIdleEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraMapIdleEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-idle']>> {
  static override get eventName(): 'lr-map-idle' { return 'lr-map-idle'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-idle']>, options?: LyraEventOptions) {
    super('lr-map-idle', detail, options);
  }
}

/**
 * Class of every `lr-map-layer-change` event; `event instanceof LyraMapLayerChangeEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraMapLayerChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-layer-change']>> {
  static override get eventName(): 'lr-map-layer-change' { return 'lr-map-layer-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-layer-change']>, options?: LyraEventOptions) {
    super('lr-map-layer-change', detail, options);
  }
}

/**
 * Class of every `lr-map-legend-panel-toggle-request` event; `event instanceof
 * LyraMapLegendPanelToggleRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraMapLegendPanelToggleRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-legend-panel-toggle-request']>> {
  static override get eventName(): 'lr-map-legend-panel-toggle-request' { return 'lr-map-legend-panel-toggle-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-legend-panel-toggle-request']>, options?: LyraEventOptions) {
    super('lr-map-legend-panel-toggle-request', detail, options);
  }
}

/**
 * Class of every `lr-map-legend-toggle-request` event; `event instanceof
 * LyraMapLegendToggleRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraMapLegendToggleRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-legend-toggle-request']>> {
  static override get eventName(): 'lr-map-legend-toggle-request' { return 'lr-map-legend-toggle-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-legend-toggle-request']>, options?: LyraEventOptions) {
    super('lr-map-legend-toggle-request', detail, options);
  }
}

/**
 * Class of every `lr-map-load` event; `event instanceof LyraMapLoadEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraMapLoadEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-load']>> {
  static override get eventName(): 'lr-map-load' { return 'lr-map-load'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-load']>, options?: LyraEventOptions) {
    super('lr-map-load', detail, options);
  }
}

/**
 * Class of every `lr-map-marker-activate` event; `event instanceof LyraMapMarkerActivateEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraMapMarkerActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-marker-activate']>> {
  static override get eventName(): 'lr-map-marker-activate' { return 'lr-map-marker-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-marker-activate']>, options?: LyraEventOptions) {
    super('lr-map-marker-activate', detail, options);
  }
}

/**
 * Class of every `lr-map-move` event; `event instanceof LyraMapMoveEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraMapMoveEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-move']>> {
  static override get eventName(): 'lr-map-move' { return 'lr-map-move'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-move']>, options?: LyraEventOptions) {
    super('lr-map-move', detail, options);
  }
}

/**
 * Class of every `lr-map-pick` event; `event instanceof LyraMapPickEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraMapPickEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-pick']>> {
  static override get eventName(): 'lr-map-pick' { return 'lr-map-pick'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-pick']>, options?: LyraEventOptions) {
    super('lr-map-pick', detail, options);
  }
}

/**
 * Class of every `lr-map-pick-cancel` event; `event instanceof LyraMapPickCancelEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraMapPickCancelEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-pick-cancel']>> {
  static override get eventName(): 'lr-map-pick-cancel' { return 'lr-map-pick-cancel'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-pick-cancel']>, options?: LyraEventOptions) {
    super('lr-map-pick-cancel', detail, options);
  }
}

/**
 * Class of every `lr-map-pick-cancel-request` event; `event instanceof
 * LyraMapPickCancelRequestEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraMapPickCancelRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-pick-cancel-request']>> {
  static override get eventName(): 'lr-map-pick-cancel-request' { return 'lr-map-pick-cancel-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-pick-cancel-request']>, options?: LyraEventOptions) {
    super('lr-map-pick-cancel-request', detail, options);
  }
}

/**
 * Class of every `lr-map-playback-ended` event; `event instanceof LyraMapPlaybackEndedEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraMapPlaybackEndedEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-playback-ended']>> {
  static override get eventName(): 'lr-map-playback-ended' { return 'lr-map-playback-ended'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-playback-ended']>, options?: LyraEventOptions) {
    super('lr-map-playback-ended', detail, options);
  }
}

/**
 * Class of every `lr-map-playback-progress` event; `event instanceof LyraMapPlaybackProgressEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraMapPlaybackProgressEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-playback-progress']>> {
  static override get eventName(): 'lr-map-playback-progress' { return 'lr-map-playback-progress'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-playback-progress']>, options?: LyraEventOptions) {
    super('lr-map-playback-progress', detail, options);
  }
}

/**
 * Class of every `lr-map-pointer-leave` event; `event instanceof LyraMapPointerLeaveEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraMapPointerLeaveEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-pointer-leave']>> {
  static override get eventName(): 'lr-map-pointer-leave' { return 'lr-map-pointer-leave'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-pointer-leave']>, options?: LyraEventOptions) {
    super('lr-map-pointer-leave', detail, options);
  }
}

/**
 * Class of every `lr-map-pointer-move` event; `event instanceof LyraMapPointerMoveEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraMapPointerMoveEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-pointer-move']>> {
  static override get eventName(): 'lr-map-pointer-move' { return 'lr-map-pointer-move'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-pointer-move']>, options?: LyraEventOptions) {
    super('lr-map-pointer-move', detail, options);
  }
}

/**
 * Class of every `lr-map-projection-change` event; `event instanceof LyraMapProjectionChangeEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraMapProjectionChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-projection-change']>> {
  static override get eventName(): 'lr-map-projection-change' { return 'lr-map-projection-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-projection-change']>, options?: LyraEventOptions) {
    super('lr-map-projection-change', detail, options);
  }
}

/**
 * Class of every `lr-map-projection-change-request` event; `event instanceof
 * LyraMapProjectionChangeRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraMapProjectionChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-projection-change-request']>> {
  static override get eventName(): 'lr-map-projection-change-request' { return 'lr-map-projection-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-projection-change-request']>, options?: LyraEventOptions) {
    super('lr-map-projection-change-request', detail, options);
  }
}

/**
 * Class of every `lr-map-scene-activate` event; `event instanceof LyraMapSceneActivateEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraMapSceneActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-scene-activate']>> {
  static override get eventName(): 'lr-map-scene-activate' { return 'lr-map-scene-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-scene-activate']>, options?: LyraEventOptions) {
    super('lr-map-scene-activate', detail, options);
  }
}

/**
 * Class of every `lr-map-scene-state` event; `event instanceof LyraMapSceneStateEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraMapSceneStateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-scene-state']>> {
  static override get eventName(): 'lr-map-scene-state' { return 'lr-map-scene-state'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-scene-state']>, options?: LyraEventOptions) {
    super('lr-map-scene-state', detail, options);
  }
}

/**
 * Class of every `lr-map-style-load` event; `event instanceof LyraMapStyleLoadEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraMapStyleLoadEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-style-load']>> {
  static override get eventName(): 'lr-map-style-load' { return 'lr-map-style-load'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-style-load']>, options?: LyraEventOptions) {
    super('lr-map-style-load', detail, options);
  }
}

/**
 * Class of every `lr-map-terrain-change` event; `event instanceof LyraMapTerrainChangeEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraMapTerrainChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-terrain-change']>> {
  static override get eventName(): 'lr-map-terrain-change' { return 'lr-map-terrain-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-terrain-change']>, options?: LyraEventOptions) {
    super('lr-map-terrain-change', detail, options);
  }
}

/**
 * Class of every `lr-map-terrain-change-request` event; `event instanceof
 * LyraMapTerrainChangeRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraMapTerrainChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-terrain-change-request']>> {
  static override get eventName(): 'lr-map-terrain-change-request' { return 'lr-map-terrain-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-terrain-change-request']>, options?: LyraEventOptions) {
    super('lr-map-terrain-change-request', detail, options);
  }
}

/**
 * Class of every `lr-map-view-change` event; `event instanceof LyraMapViewChangeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraMapViewChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-map-view-change']>> {
  static override get eventName(): 'lr-map-view-change' { return 'lr-map-view-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-map-view-change']>, options?: LyraEventOptions) {
    super('lr-map-view-change', detail, options);
  }
}

/**
 * Class of every `lr-matrix-geometry-change` event; `event instanceof
 * LyraMatrixGeometryChangeEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraMatrixGeometryChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-matrix-geometry-change']>> {
  static override get eventName(): 'lr-matrix-geometry-change' { return 'lr-matrix-geometry-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-matrix-geometry-change']>, options?: LyraEventOptions) {
    super('lr-matrix-geometry-change', detail, options);
  }
}

/**
 * Class of every `lr-matrix-range-select` event; `event instanceof LyraMatrixRangeSelectEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraMatrixRangeSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-matrix-range-select']>> {
  static override get eventName(): 'lr-matrix-range-select' { return 'lr-matrix-range-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-matrix-range-select']>, options?: LyraEventOptions) {
    super('lr-matrix-range-select', detail, options);
  }
}

/**
 * Class of every `lr-maximize-change` event; `event instanceof LyraMaximizeChangeEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraMaximizeChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-maximize-change']>> {
  static override get eventName(): 'lr-maximize-change' { return 'lr-maximize-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-maximize-change']>, options?: LyraEventOptions) {
    super('lr-maximize-change', detail, options);
  }
}

/**
 * Class of every `lr-maximize-change-request` event; `event instanceof
 * LyraMaximizeChangeRequestEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraMaximizeChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-maximize-change-request']>> {
  static override get eventName(): 'lr-maximize-change-request' { return 'lr-maximize-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-maximize-change-request']>, options?: LyraEventOptions) {
    super('lr-maximize-change-request', detail, options);
  }
}

/**
 * Class of every `lr-mcp-initialized` event; `event instanceof LyraMcpInitializedEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraMcpInitializedEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-mcp-initialized']>> {
  static override get eventName(): 'lr-mcp-initialized' { return 'lr-mcp-initialized'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-mcp-initialized']>, options?: LyraEventOptions) {
    super('lr-mcp-initialized', detail, options);
  }
}

/**
 * Class of every `lr-mcp-log` event; `event instanceof LyraMcpLogEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraMcpLogEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-mcp-log']>> {
  static override get eventName(): 'lr-mcp-log' { return 'lr-mcp-log'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-mcp-log']>, options?: LyraEventOptions) {
    super('lr-mcp-log', detail, options);
  }
}

/**
 * Class of every `lr-mcp-open-link` event; `event instanceof LyraMcpOpenLinkEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraMcpOpenLinkEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-mcp-open-link']>> {
  static override get eventName(): 'lr-mcp-open-link' { return 'lr-mcp-open-link'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-mcp-open-link']>, options?: LyraEventOptions) {
    super('lr-mcp-open-link', detail, options);
  }
}

/**
 * Class of every `lr-mcp-ready` event; `event instanceof LyraMcpReadyEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraMcpReadyEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-mcp-ready']>> {
  static override get eventName(): 'lr-mcp-ready' { return 'lr-mcp-ready'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-mcp-ready']>, options?: LyraEventOptions) {
    super('lr-mcp-ready', detail, options);
  }
}

/**
 * Class of every `lr-mcp-request` event; `event instanceof LyraMcpRequestEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraMcpRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-mcp-request']>> {
  static override get eventName(): 'lr-mcp-request' { return 'lr-mcp-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-mcp-request']>, options?: LyraEventOptions) {
    super('lr-mcp-request', detail, options);
  }
}

/**
 * Class of every `lr-mcp-resize` event; `event instanceof LyraMcpResizeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraMcpResizeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-mcp-resize']>> {
  static override get eventName(): 'lr-mcp-resize' { return 'lr-mcp-resize'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-mcp-resize']>, options?: LyraEventOptions) {
    super('lr-mcp-resize', detail, options);
  }
}

/**
 * Class of every `lr-mcp-send-message` event; `event instanceof LyraMcpSendMessageEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraMcpSendMessageEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-mcp-send-message']>> {
  static override get eventName(): 'lr-mcp-send-message' { return 'lr-mcp-send-message'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-mcp-send-message']>, options?: LyraEventOptions) {
    super('lr-mcp-send-message', detail, options);
  }
}

/**
 * Class of every `lr-mcp-tool-call` event; `event instanceof LyraMcpToolCallEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraMcpToolCallEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-mcp-tool-call']>> {
  static override get eventName(): 'lr-mcp-tool-call' { return 'lr-mcp-tool-call'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-mcp-tool-call']>, options?: LyraEventOptions) {
    super('lr-mcp-tool-call', detail, options);
  }
}

/**
 * Class of every `lr-media-download-request` event; `event instanceof
 * LyraMediaDownloadRequestEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraMediaDownloadRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-media-download-request']>> {
  static override get eventName(): 'lr-media-download-request' { return 'lr-media-download-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-media-download-request']>, options?: LyraEventOptions) {
    super('lr-media-download-request', detail, options);
  }
}

/**
 * Class of every `lr-media-open` event; `event instanceof LyraMediaOpenEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraMediaOpenEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-media-open']>> {
  static override get eventName(): 'lr-media-open' { return 'lr-media-open'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-media-open']>, options?: LyraEventOptions) {
    super('lr-media-open', detail, options);
  }
}

/**
 * Class of every `lr-mention-close` event; `event instanceof LyraMentionCloseEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraMentionCloseEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-mention-close']>> {
  static override get eventName(): 'lr-mention-close' { return 'lr-mention-close'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-mention-close']>, options?: LyraEventOptions) {
    super('lr-mention-close', detail, options);
  }
}

/**
 * Class of every `lr-mention-select` event; `event instanceof LyraMentionSelectEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraMentionSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-mention-select']>> {
  static override get eventName(): 'lr-mention-select' { return 'lr-mention-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-mention-select']>, options?: LyraEventOptions) {
    super('lr-mention-select', detail, options);
  }
}

/**
 * Class of every `lr-menu-item-change-request` event; `event instanceof
 * LyraMenuItemChangeRequestEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraMenuItemChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-menu-item-change-request']>> {
  static override get eventName(): 'lr-menu-item-change-request' { return 'lr-menu-item-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-menu-item-change-request']>, options?: LyraEventOptions) {
    super('lr-menu-item-change-request', detail, options);
  }
}

/**
 * Class of every `lr-menu-item-state-change` event; `event instanceof
 * LyraMenuItemStateChangeEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraMenuItemStateChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-menu-item-state-change']>> {
  static override get eventName(): 'lr-menu-item-state-change' { return 'lr-menu-item-state-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-menu-item-state-change']>, options?: LyraEventOptions) {
    super('lr-menu-item-state-change', detail, options);
  }
}

/**
 * Class of every `lr-message-reorder-request` event; `event instanceof
 * LyraMessageReorderRequestEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraMessageReorderRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-message-reorder-request']>> {
  static override get eventName(): 'lr-message-reorder-request' { return 'lr-message-reorder-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-message-reorder-request']>, options?: LyraEventOptions) {
    super('lr-message-reorder-request', detail, options);
  }
}

/**
 * Class of every `lr-message-retry` event; `event instanceof LyraMessageRetryEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraMessageRetryEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-message-retry']>> {
  static override get eventName(): 'lr-message-retry' { return 'lr-message-retry'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-message-retry']>, options?: LyraEventOptions) {
    super('lr-message-retry', detail, options);
  }
}

/**
 * Class of every `lr-metric-change-request` event; `event instanceof LyraMetricChangeRequestEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraMetricChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-metric-change-request']>> {
  static override get eventName(): 'lr-metric-change-request' { return 'lr-metric-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-metric-change-request']>, options?: LyraEventOptions) {
    super('lr-metric-change-request', detail, options);
  }
}

/**
 * Class of every `lr-mode-change` event; `event instanceof LyraModeChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraModeChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-mode-change']>> {
  static override get eventName(): 'lr-mode-change' { return 'lr-mode-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-mode-change']>, options?: LyraEventOptions) {
    super('lr-mode-change', detail, options);
  }
}

/**
 * Class of every `lr-model-change` event; `event instanceof LyraModelChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraModelChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-model-change']>> {
  static override get eventName(): 'lr-model-change' { return 'lr-model-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-model-change']>, options?: LyraEventOptions) {
    super('lr-model-change', detail, options);
  }
}

/**
 * Class of every `lr-month-change` event; `event instanceof LyraMonthChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraMonthChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-month-change']>> {
  static override get eventName(): 'lr-month-change' { return 'lr-month-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-month-change']>, options?: LyraEventOptions) {
    super('lr-month-change', detail, options);
  }
}

/**
 * Class of every `lr-month-select` event; `event instanceof LyraMonthSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraMonthSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-month-select']>> {
  static override get eventName(): 'lr-month-select' { return 'lr-month-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-month-select']>, options?: LyraEventOptions) {
    super('lr-month-select', detail, options);
  }
}

/**
 * Class of every `lr-move-request` event; `event instanceof LyraMoveRequestEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraMoveRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-move-request']>> {
  static override get eventName(): 'lr-move-request' { return 'lr-move-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-move-request']>, options?: LyraEventOptions) {
    super('lr-move-request', detail, options);
  }
}

/**
 * Class of every `lr-multi-split-collapse-change` event; `event instanceof
 * LyraMultiSplitCollapseChangeEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraMultiSplitCollapseChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-multi-split-collapse-change']>> {
  static override get eventName(): 'lr-multi-split-collapse-change' { return 'lr-multi-split-collapse-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-multi-split-collapse-change']>, options?: LyraEventOptions) {
    super('lr-multi-split-collapse-change', detail, options);
  }
}

/**
 * Class of every `lr-multi-split-constraints-invalid` event; `event instanceof
 * LyraMultiSplitConstraintsInvalidEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraMultiSplitConstraintsInvalidEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-multi-split-constraints-invalid']>> {
  static override get eventName(): 'lr-multi-split-constraints-invalid' { return 'lr-multi-split-constraints-invalid'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-multi-split-constraints-invalid']>, options?: LyraEventOptions) {
    super('lr-multi-split-constraints-invalid', detail, options);
  }
}

/**
 * Class of every `lr-multi-split-orientation-change` event; `event instanceof
 * LyraMultiSplitOrientationChangeEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraMultiSplitOrientationChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-multi-split-orientation-change']>> {
  static override get eventName(): 'lr-multi-split-orientation-change' { return 'lr-multi-split-orientation-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-multi-split-orientation-change']>, options?: LyraEventOptions) {
    super('lr-multi-split-orientation-change', detail, options);
  }
}

/**
 * Class of every `lr-multi-split-panel-collapse-change` event; `event instanceof
 * LyraMultiSplitPanelCollapseChangeEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraMultiSplitPanelCollapseChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-multi-split-panel-collapse-change']>> {
  static override get eventName(): 'lr-multi-split-panel-collapse-change' { return 'lr-multi-split-panel-collapse-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-multi-split-panel-collapse-change']>, options?: LyraEventOptions) {
    super('lr-multi-split-panel-collapse-change', detail, options);
  }
}

/**
 * Class of every `lr-mutation` event; `event instanceof LyraMutationEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraMutationEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-mutation']>> {
  static override get eventName(): 'lr-mutation' { return 'lr-mutation'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-mutation']>, options?: LyraEventOptions) {
    super('lr-mutation', detail, options);
  }
}

/**
 * Class of every `lr-mute-change` event; `event instanceof LyraMuteChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraMuteChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-mute-change']>> {
  static override get eventName(): 'lr-mute-change' { return 'lr-mute-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-mute-change']>, options?: LyraEventOptions) {
    super('lr-mute-change', detail, options);
  }
}

/**
 * Class of every `lr-nav-open-change` event; `event instanceof LyraNavOpenChangeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraNavOpenChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-nav-open-change']>> {
  static override get eventName(): 'lr-nav-open-change' { return 'lr-nav-open-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-nav-open-change']>, options?: LyraEventOptions) {
    super('lr-nav-open-change', detail, options);
  }
}

/**
 * Class of every `lr-nav-toggle-request` event; `event instanceof LyraNavToggleRequestEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraNavToggleRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-nav-toggle-request']>> {
  static override get eventName(): 'lr-nav-toggle-request' { return 'lr-nav-toggle-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-nav-toggle-request']>, options?: LyraEventOptions) {
    super('lr-nav-toggle-request', detail, options);
  }
}

/**
 * Class of every `lr-node-activate` event; `event instanceof LyraNodeActivateEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraNodeActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-node-activate']>> {
  static override get eventName(): 'lr-node-activate' { return 'lr-node-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-node-activate']>, options?: LyraEventOptions) {
    super('lr-node-activate', detail, options);
  }
}

/**
 * Class of every `lr-node-add` event; `event instanceof LyraNodeAddEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraNodeAddEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-node-add']>> {
  static override get eventName(): 'lr-node-add' { return 'lr-node-add'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-node-add']>, options?: LyraEventOptions) {
    super('lr-node-add', detail, options);
  }
}

/**
 * Class of every `lr-node-enter` event; `event instanceof LyraNodeEnterEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraNodeEnterEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-node-enter']>> {
  static override get eventName(): 'lr-node-enter' { return 'lr-node-enter'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-node-enter']>, options?: LyraEventOptions) {
    super('lr-node-enter', detail, options);
  }
}

/**
 * Class of every `lr-node-expand` event; `event instanceof LyraNodeExpandEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraNodeExpandEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-node-expand']>> {
  static override get eventName(): 'lr-node-expand' { return 'lr-node-expand'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-node-expand']>, options?: LyraEventOptions) {
    super('lr-node-expand', detail, options);
  }
}

/**
 * Class of every `lr-node-leave` event; `event instanceof LyraNodeLeaveEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraNodeLeaveEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-node-leave']>> {
  static override get eventName(): 'lr-node-leave' { return 'lr-node-leave'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-node-leave']>, options?: LyraEventOptions) {
    super('lr-node-leave', detail, options);
  }
}

/**
 * Class of every `lr-node-move` event; `event instanceof LyraNodeMoveEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraNodeMoveEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-node-move']>> {
  static override get eventName(): 'lr-node-move' { return 'lr-node-move'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-node-move']>, options?: LyraEventOptions) {
    super('lr-node-move', detail, options);
  }
}

/**
 * Class of every `lr-node-render-error` event; `event instanceof LyraNodeRenderErrorEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraNodeRenderErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-node-render-error']>> {
  static override get eventName(): 'lr-node-render-error' { return 'lr-node-render-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-node-render-error']>, options?: LyraEventOptions) {
    super('lr-node-render-error', detail, options);
  }
}

/**
 * Class of every `lr-node-select` event; `event instanceof LyraNodeSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraNodeSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-node-select']>> {
  static override get eventName(): 'lr-node-select' { return 'lr-node-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-node-select']>, options?: LyraEventOptions) {
    super('lr-node-select', detail, options);
  }
}

/**
 * Class of every `lr-node-toggle` event; `event instanceof LyraNodeToggleEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraNodeToggleEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-node-toggle']>> {
  static override get eventName(): 'lr-node-toggle' { return 'lr-node-toggle'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-node-toggle']>, options?: LyraEventOptions) {
    super('lr-node-toggle', detail, options);
  }
}

/**
 * Class of every `lr-notification-open` event; `event instanceof LyraNotificationOpenEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraNotificationOpenEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-notification-open']>> {
  static override get eventName(): 'lr-notification-open' { return 'lr-notification-open'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-notification-open']>, options?: LyraEventOptions) {
    super('lr-notification-open', detail, options);
  }
}

/**
 * Class of every `lr-notification-read-request` event; `event instanceof
 * LyraNotificationReadRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraNotificationReadRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-notification-read-request']>> {
  static override get eventName(): 'lr-notification-read-request' { return 'lr-notification-read-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-notification-read-request']>, options?: LyraEventOptions) {
    super('lr-notification-read-request', detail, options);
  }
}

/**
 * Class of every `lr-open` event; `event instanceof LyraOpenEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraOpenEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-open']>> {
  static override get eventName(): 'lr-open' { return 'lr-open'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-open']>, options?: LyraEventOptions) {
    super('lr-open', detail, options);
  }
}

/**
 * Class of every `lr-option-change` event; `event instanceof LyraOptionChangeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraOptionChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-option-change']>> {
  static override get eventName(): 'lr-option-change' { return 'lr-option-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-option-change']>, options?: LyraEventOptions) {
    super('lr-option-change', detail, options);
  }
}

/**
 * Class of every `lr-options-error` event; `event instanceof LyraOptionsErrorEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraOptionsErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-options-error']>> {
  static override get eventName(): 'lr-options-error' { return 'lr-options-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-options-error']>, options?: LyraEventOptions) {
    super('lr-options-error', detail, options);
  }
}

/**
 * Class of every `lr-options-request` event; `event instanceof LyraOptionsRequestEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraOptionsRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-options-request']>> {
  static override get eventName(): 'lr-options-request' { return 'lr-options-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-options-request']>, options?: LyraEventOptions) {
    super('lr-options-request', detail, options);
  }
}

/**
 * Class of every `lr-overflow` event; `event instanceof LyraOverflowEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraOverflowEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-overflow']>> {
  static override get eventName(): 'lr-overflow' { return 'lr-overflow'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-overflow']>, options?: LyraEventOptions) {
    super('lr-overflow', detail, options);
  }
}

/**
 * Class of every `lr-overflow-activate` event; `event instanceof LyraOverflowActivateEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraOverflowActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-overflow-activate']>> {
  static override get eventName(): 'lr-overflow-activate' { return 'lr-overflow-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-overflow-activate']>, options?: LyraEventOptions) {
    super('lr-overflow-activate', detail, options);
  }
}

/**
 * Class of every `lr-overflow-toggle` event; `event instanceof LyraOverflowToggleEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraOverflowToggleEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-overflow-toggle']>> {
  static override get eventName(): 'lr-overflow-toggle' { return 'lr-overflow-toggle'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-overflow-toggle']>, options?: LyraEventOptions) {
    super('lr-overflow-toggle', detail, options);
  }
}

/**
 * Class of every `lr-page-change` event; `event instanceof LyraPageChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraPageChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-page-change']>> {
  static override get eventName(): 'lr-page-change' { return 'lr-page-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-page-change']>, options?: LyraEventOptions) {
    super('lr-page-change', detail, options);
  }
}

/**
 * Class of every `lr-page-select` event; `event instanceof LyraPageSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraPageSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-page-select']>> {
  static override get eventName(): 'lr-page-select' { return 'lr-page-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-page-select']>, options?: LyraEventOptions) {
    super('lr-page-select', detail, options);
  }
}

/**
 * Class of every `lr-page-size-change` event; `event instanceof LyraPageSizeChangeEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraPageSizeChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-page-size-change']>> {
  static override get eventName(): 'lr-page-size-change' { return 'lr-page-size-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-page-size-change']>, options?: LyraEventOptions) {
    super('lr-page-size-change', detail, options);
  }
}

/**
 * Class of every `lr-page-viewer-state-change` event; `event instanceof
 * LyraPageViewerStateChangeEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraPageViewerStateChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-page-viewer-state-change']>> {
  static override get eventName(): 'lr-page-viewer-state-change' { return 'lr-page-viewer-state-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-page-viewer-state-change']>, options?: LyraEventOptions) {
    super('lr-page-viewer-state-change', detail, options);
  }
}

/**
 * Class of every `lr-palette-place` event; `event instanceof LyraPalettePlaceEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraPalettePlaceEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-palette-place']>> {
  static override get eventName(): 'lr-palette-place' { return 'lr-palette-place'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-palette-place']>, options?: LyraEventOptions) {
    super('lr-palette-place', detail, options);
  }
}

/**
 * Class of every `lr-panorama-camera-change` event; `event instanceof
 * LyraPanoramaCameraChangeEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraPanoramaCameraChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-panorama-camera-change']>> {
  static override get eventName(): 'lr-panorama-camera-change' { return 'lr-panorama-camera-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-panorama-camera-change']>, options?: LyraEventOptions) {
    super('lr-panorama-camera-change', detail, options);
  }
}

/**
 * Class of every `lr-panorama-hotspot-select` event; `event instanceof
 * LyraPanoramaHotspotSelectEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraPanoramaHotspotSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-panorama-hotspot-select']>> {
  static override get eventName(): 'lr-panorama-hotspot-select' { return 'lr-panorama-hotspot-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-panorama-hotspot-select']>, options?: LyraEventOptions) {
    super('lr-panorama-hotspot-select', detail, options);
  }
}

/**
 * Class of every `lr-part-resume` event; `event instanceof LyraPartResumeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraPartResumeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-part-resume']>> {
  static override get eventName(): 'lr-part-resume' { return 'lr-part-resume'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-part-resume']>, options?: LyraEventOptions) {
    super('lr-part-resume', detail, options);
  }
}

/**
 * Class of every `lr-part-retry` event; `event instanceof LyraPartRetryEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraPartRetryEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-part-retry']>> {
  static override get eventName(): 'lr-part-retry' { return 'lr-part-retry'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-part-retry']>, options?: LyraEventOptions) {
    super('lr-part-retry', detail, options);
  }
}

/**
 * Class of every `lr-paste` event; `event instanceof LyraPasteEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraPasteEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-paste']>> {
  static override get eventName(): 'lr-paste' { return 'lr-paste'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-paste']>, options?: LyraEventOptions) {
    super('lr-paste', detail, options);
  }
}

/**
 * Class of every `lr-path-request` event; `event instanceof LyraPathRequestEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraPathRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-path-request']>> {
  static override get eventName(): 'lr-path-request' { return 'lr-path-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-path-request']>, options?: LyraEventOptions) {
    super('lr-path-request', detail, options);
  }
}

/**
 * Class of every `lr-pause` event; `event instanceof LyraPauseEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraPauseEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-pause']>> {
  static override get eventName(): 'lr-pause' { return 'lr-pause'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-pause']>, options?: LyraEventOptions) {
    super('lr-pause', detail, options);
  }
}

/**
 * Class of every `lr-pause-change` event; `event instanceof LyraPauseChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraPauseChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-pause-change']>> {
  static override get eventName(): 'lr-pause-change' { return 'lr-pause-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-pause-change']>, options?: LyraEventOptions) {
    super('lr-pause-change', detail, options);
  }
}

/**
 * Class of every `lr-peaks-load` event; `event instanceof LyraPeaksLoadEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraPeaksLoadEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-peaks-load']>> {
  static override get eventName(): 'lr-peaks-load' { return 'lr-peaks-load'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-peaks-load']>, options?: LyraEventOptions) {
    super('lr-peaks-load', detail, options);
  }
}

/**
 * Class of every `lr-peek-change` event; `event instanceof LyraPeekChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraPeekChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-peek-change']>> {
  static override get eventName(): 'lr-peek-change' { return 'lr-peek-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-peek-change']>, options?: LyraEventOptions) {
    super('lr-peek-change', detail, options);
  }
}

/**
 * Class of every `lr-permission-decision` event; `event instanceof LyraPermissionDecisionEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraPermissionDecisionEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-permission-decision']>> {
  static override get eventName(): 'lr-permission-decision' { return 'lr-permission-decision'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-permission-decision']>, options?: LyraEventOptions) {
    super('lr-permission-decision', detail, options);
  }
}

/**
 * Class of every `lr-permission-rule-change` event; `event instanceof
 * LyraPermissionRuleChangeEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraPermissionRuleChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-permission-rule-change']>> {
  static override get eventName(): 'lr-permission-rule-change' { return 'lr-permission-rule-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-permission-rule-change']>, options?: LyraEventOptions) {
    super('lr-permission-rule-change', detail, options);
  }
}

/**
 * Class of every `lr-permission-rule-change-request` event; `event instanceof
 * LyraPermissionRuleChangeRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraPermissionRuleChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-permission-rule-change-request']>> {
  static override get eventName(): 'lr-permission-rule-change-request' { return 'lr-permission-rule-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-permission-rule-change-request']>, options?: LyraEventOptions) {
    super('lr-permission-rule-change-request', detail, options);
  }
}

/**
 * Class of every `lr-pin-change` event; `event instanceof LyraPinChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraPinChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-pin-change']>> {
  static override get eventName(): 'lr-pin-change' { return 'lr-pin-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-pin-change']>, options?: LyraEventOptions) {
    super('lr-pin-change', detail, options);
  }
}

/**
 * Class of every `lr-pin-change-request` event; `event instanceof LyraPinChangeRequestEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraPinChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-pin-change-request']>> {
  static override get eventName(): 'lr-pin-change-request' { return 'lr-pin-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-pin-change-request']>, options?: LyraEventOptions) {
    super('lr-pin-change-request', detail, options);
  }
}

/**
 * Class of every `lr-pivot-config-change` event; `event instanceof LyraPivotConfigChangeEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraPivotConfigChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-pivot-config-change']>> {
  static override get eventName(): 'lr-pivot-config-change' { return 'lr-pivot-config-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-pivot-config-change']>, options?: LyraEventOptions) {
    super('lr-pivot-config-change', detail, options);
  }
}

/**
 * Class of every `lr-pivot-config-request` event; `event instanceof LyraPivotConfigRequestEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraPivotConfigRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-pivot-config-request']>> {
  static override get eventName(): 'lr-pivot-config-request' { return 'lr-pivot-config-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-pivot-config-request']>, options?: LyraEventOptions) {
    super('lr-pivot-config-request', detail, options);
  }
}

/**
 * Class of every `lr-pivot-sort-change` event; `event instanceof LyraPivotSortChangeEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraPivotSortChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-pivot-sort-change']>> {
  static override get eventName(): 'lr-pivot-sort-change' { return 'lr-pivot-sort-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-pivot-sort-change']>, options?: LyraEventOptions) {
    super('lr-pivot-sort-change', detail, options);
  }
}

/**
 * Class of every `lr-pivot-sort-request` event; `event instanceof LyraPivotSortRequestEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraPivotSortRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-pivot-sort-request']>> {
  static override get eventName(): 'lr-pivot-sort-request' { return 'lr-pivot-sort-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-pivot-sort-request']>, options?: LyraEventOptions) {
    super('lr-pivot-sort-request', detail, options);
  }
}

/**
 * Class of every `lr-pivot-toggle` event; `event instanceof LyraPivotToggleEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraPivotToggleEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-pivot-toggle']>> {
  static override get eventName(): 'lr-pivot-toggle' { return 'lr-pivot-toggle'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-pivot-toggle']>, options?: LyraEventOptions) {
    super('lr-pivot-toggle', detail, options);
  }
}

/**
 * Class of every `lr-pivot-toggle-request` event; `event instanceof LyraPivotToggleRequestEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraPivotToggleRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-pivot-toggle-request']>> {
  static override get eventName(): 'lr-pivot-toggle-request' { return 'lr-pivot-toggle-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-pivot-toggle-request']>, options?: LyraEventOptions) {
    super('lr-pivot-toggle-request', detail, options);
  }
}

/**
 * Class of every `lr-play` event; `event instanceof LyraPlayEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraPlayEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-play']>> {
  static override get eventName(): 'lr-play' { return 'lr-play'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-play']>, options?: LyraEventOptions) {
    super('lr-play', detail, options);
  }
}

/**
 * Class of every `lr-playlist-end` event; `event instanceof LyraPlaylistEndEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraPlaylistEndEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-playlist-end']>> {
  static override get eventName(): 'lr-playlist-end' { return 'lr-playlist-end'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-playlist-end']>, options?: LyraEventOptions) {
    super('lr-playlist-end', detail, options);
  }
}

/**
 * Class of every `lr-point-select` event; `event instanceof LyraPointSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraPointSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-point-select']>> {
  static override get eventName(): 'lr-point-select' { return 'lr-point-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-point-select']>, options?: LyraEventOptions) {
    super('lr-point-select', detail, options);
  }
}

/**
 * Class of every `lr-pointer-reorder` event; `event instanceof LyraPointerReorderEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraPointerReorderEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-pointer-reorder']>> {
  static override get eventName(): 'lr-pointer-reorder' { return 'lr-pointer-reorder'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-pointer-reorder']>, options?: LyraEventOptions) {
    super('lr-pointer-reorder', detail, options);
  }
}

/**
 * Class of every `lr-poll-due` event; `event instanceof LyraPollDueEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraPollDueEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-poll-due']>> {
  static override get eventName(): 'lr-poll-due' { return 'lr-poll-due'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-poll-due']>, options?: LyraEventOptions) {
    super('lr-poll-due', detail, options);
  }
}

/**
 * Class of every `lr-preview-change` event; `event instanceof LyraPreviewChangeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraPreviewChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-preview-change']>> {
  static override get eventName(): 'lr-preview-change' { return 'lr-preview-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-preview-change']>, options?: LyraEventOptions) {
    super('lr-preview-change', detail, options);
  }
}

/**
 * Class of every `lr-preview-error` event; `event instanceof LyraPreviewErrorEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraPreviewErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-preview-error']>> {
  static override get eventName(): 'lr-preview-error' { return 'lr-preview-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-preview-error']>, options?: LyraEventOptions) {
    super('lr-preview-error', detail, options);
  }
}

/**
 * Class of every `lr-preview-request` event; `event instanceof LyraPreviewRequestEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraPreviewRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-preview-request']>> {
  static override get eventName(): 'lr-preview-request' { return 'lr-preview-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-preview-request']>, options?: LyraEventOptions) {
    super('lr-preview-request', detail, options);
  }
}

/**
 * Class of every `lr-priority-columns-visibility-change` event; `event instanceof
 * LyraPriorityColumnsVisibilityChangeEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraPriorityColumnsVisibilityChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-priority-columns-visibility-change']>> {
  static override get eventName(): 'lr-priority-columns-visibility-change' { return 'lr-priority-columns-visibility-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-priority-columns-visibility-change']>, options?: LyraEventOptions) {
    super('lr-priority-columns-visibility-change', detail, options);
  }
}

/**
 * Class of every `lr-query-change` event; `event instanceof LyraQueryChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraQueryChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-query-change']>> {
  static override get eventName(): 'lr-query-change' { return 'lr-query-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-query-change']>, options?: LyraEventOptions) {
    super('lr-query-change', detail, options);
  }
}

/**
 * Class of every `lr-query-delete` event; `event instanceof LyraQueryDeleteEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraQueryDeleteEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-query-delete']>> {
  static override get eventName(): 'lr-query-delete' { return 'lr-query-delete'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-query-delete']>, options?: LyraEventOptions) {
    super('lr-query-delete', detail, options);
  }
}

/**
 * Class of every `lr-query-delete-request` event; `event instanceof LyraQueryDeleteRequestEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraQueryDeleteRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-query-delete-request']>> {
  static override get eventName(): 'lr-query-delete-request' { return 'lr-query-delete-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-query-delete-request']>, options?: LyraEventOptions) {
    super('lr-query-delete-request', detail, options);
  }
}

/**
 * Class of every `lr-query-load` event; `event instanceof LyraQueryLoadEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraQueryLoadEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-query-load']>> {
  static override get eventName(): 'lr-query-load' { return 'lr-query-load'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-query-load']>, options?: LyraEventOptions) {
    super('lr-query-load', detail, options);
  }
}

/**
 * Class of every `lr-query-load-request` event; `event instanceof LyraQueryLoadRequestEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraQueryLoadRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-query-load-request']>> {
  static override get eventName(): 'lr-query-load-request' { return 'lr-query-load-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-query-load-request']>, options?: LyraEventOptions) {
    super('lr-query-load-request', detail, options);
  }
}

/**
 * Class of every `lr-query-run` event; `event instanceof LyraQueryRunEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraQueryRunEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-query-run']>> {
  static override get eventName(): 'lr-query-run' { return 'lr-query-run'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-query-run']>, options?: LyraEventOptions) {
    super('lr-query-run', detail, options);
  }
}

/**
 * Class of every `lr-query-run-request` event; `event instanceof LyraQueryRunRequestEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraQueryRunRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-query-run-request']>> {
  static override get eventName(): 'lr-query-run-request' { return 'lr-query-run-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-query-run-request']>, options?: LyraEventOptions) {
    super('lr-query-run-request', detail, options);
  }
}

/**
 * Class of every `lr-query-save` event; `event instanceof LyraQuerySaveEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraQuerySaveEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-query-save']>> {
  static override get eventName(): 'lr-query-save' { return 'lr-query-save'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-query-save']>, options?: LyraEventOptions) {
    super('lr-query-save', detail, options);
  }
}

/**
 * Class of every `lr-query-save-request` event; `event instanceof LyraQuerySaveRequestEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraQuerySaveRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-query-save-request']>> {
  static override get eventName(): 'lr-query-save-request' { return 'lr-query-save-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-query-save-request']>, options?: LyraEventOptions) {
    super('lr-query-save-request', detail, options);
  }
}

/**
 * Class of every `lr-question-input` event; `event instanceof LyraQuestionInputEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraQuestionInputEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-question-input']>> {
  static override get eventName(): 'lr-question-input' { return 'lr-question-input'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-question-input']>, options?: LyraEventOptions) {
    super('lr-question-input', detail, options);
  }
}

/**
 * Class of every `lr-question-response` event; `event instanceof LyraQuestionResponseEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraQuestionResponseEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-question-response']>> {
  static override get eventName(): 'lr-question-response' { return 'lr-question-response'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-question-response']>, options?: LyraEventOptions) {
    super('lr-question-response', detail, options);
  }
}

/**
 * Class of every `lr-queue-change` event; `event instanceof LyraQueueChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraQueueChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-queue-change']>> {
  static override get eventName(): 'lr-queue-change' { return 'lr-queue-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-queue-change']>, options?: LyraEventOptions) {
    super('lr-queue-change', detail, options);
  }
}

/**
 * Class of every `lr-rail-resize` event; `event instanceof LyraRailResizeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraRailResizeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-rail-resize']>> {
  static override get eventName(): 'lr-rail-resize' { return 'lr-rail-resize'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-rail-resize']>, options?: LyraEventOptions) {
    super('lr-rail-resize', detail, options);
  }
}

/**
 * Class of every `lr-rail-resize-request` event; `event instanceof LyraRailResizeRequestEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraRailResizeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-rail-resize-request']>> {
  static override get eventName(): 'lr-rail-resize-request' { return 'lr-rail-resize-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-rail-resize-request']>, options?: LyraEventOptions) {
    super('lr-rail-resize-request', detail, options);
  }
}

/**
 * Class of every `lr-range-change` event; `event instanceof LyraRangeChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraRangeChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-range-change']>> {
  static override get eventName(): 'lr-range-change' { return 'lr-range-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-range-change']>, options?: LyraEventOptions) {
    super('lr-range-change', detail, options);
  }
}

/**
 * Class of every `lr-rate-change` event; `event instanceof LyraRateChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraRateChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-rate-change']>> {
  static override get eventName(): 'lr-rate-change' { return 'lr-rate-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-rate-change']>, options?: LyraEventOptions) {
    super('lr-rate-change', detail, options);
  }
}

/**
 * Class of every `lr-reach-end` event; `event instanceof LyraReachEndEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraReachEndEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-reach-end']>> {
  static override get eventName(): 'lr-reach-end' { return 'lr-reach-end'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-reach-end']>, options?: LyraEventOptions) {
    super('lr-reach-end', detail, options);
  }
}

/**
 * Class of every `lr-reach-start` event; `event instanceof LyraReachStartEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraReachStartEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-reach-start']>> {
  static override get eventName(): 'lr-reach-start' { return 'lr-reach-start'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-reach-start']>, options?: LyraEventOptions) {
    super('lr-reach-start', detail, options);
  }
}

/**
 * Class of every `lr-readonly-change` event; `event instanceof LyraReadonlyChangeEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraReadonlyChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-readonly-change']>> {
  static override get eventName(): 'lr-readonly-change' { return 'lr-readonly-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-readonly-change']>, options?: LyraEventOptions) {
    super('lr-readonly-change', detail, options);
  }
}

/**
 * Class of every `lr-record-cancel` event; `event instanceof LyraRecordCancelEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraRecordCancelEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-record-cancel']>> {
  static override get eventName(): 'lr-record-cancel' { return 'lr-record-cancel'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-record-cancel']>, options?: LyraEventOptions) {
    super('lr-record-cancel', detail, options);
  }
}

/**
 * Class of every `lr-record-chunk` event; `event instanceof LyraRecordChunkEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraRecordChunkEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-record-chunk']>> {
  static override get eventName(): 'lr-record-chunk' { return 'lr-record-chunk'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-record-chunk']>, options?: LyraEventOptions) {
    super('lr-record-chunk', detail, options);
  }
}

/**
 * Class of every `lr-record-error` event; `event instanceof LyraRecordErrorEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraRecordErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-record-error']>> {
  static override get eventName(): 'lr-record-error' { return 'lr-record-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-record-error']>, options?: LyraEventOptions) {
    super('lr-record-error', detail, options);
  }
}

/**
 * Class of every `lr-record-start` event; `event instanceof LyraRecordStartEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraRecordStartEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-record-start']>> {
  static override get eventName(): 'lr-record-start' { return 'lr-record-start'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-record-start']>, options?: LyraEventOptions) {
    super('lr-record-start', detail, options);
  }
}

/**
 * Class of every `lr-record-state-change` event; `event instanceof LyraRecordStateChangeEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraRecordStateChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-record-state-change']>> {
  static override get eventName(): 'lr-record-state-change' { return 'lr-record-state-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-record-state-change']>, options?: LyraEventOptions) {
    super('lr-record-state-change', detail, options);
  }
}

/**
 * Class of every `lr-record-stop` event; `event instanceof LyraRecordStopEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraRecordStopEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-record-stop']>> {
  static override get eventName(): 'lr-record-stop' { return 'lr-record-stop'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-record-stop']>, options?: LyraEventOptions) {
    super('lr-record-stop', detail, options);
  }
}

/**
 * Class of every `lr-recover` event; `event instanceof LyraRecoverEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraRecoverEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-recover']>> {
  static override get eventName(): 'lr-recover' { return 'lr-recover'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-recover']>, options?: LyraEventOptions) {
    super('lr-recover', detail, options);
  }
}

/**
 * Class of every `lr-regenerate` event; `event instanceof LyraRegenerateEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraRegenerateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-regenerate']>> {
  static override get eventName(): 'lr-regenerate' { return 'lr-regenerate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-regenerate']>, options?: LyraEventOptions) {
    super('lr-regenerate', detail, options);
  }
}

/**
 * Class of every `lr-relation-activate` event; `event instanceof LyraRelationActivateEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraRelationActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-relation-activate']>> {
  static override get eventName(): 'lr-relation-activate' { return 'lr-relation-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-relation-activate']>, options?: LyraEventOptions) {
    super('lr-relation-activate', detail, options);
  }
}

/**
 * Class of every `lr-remove` event; `event instanceof LyraRemoveEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraRemoveEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-remove']>> {
  static override get eventName(): 'lr-remove' { return 'lr-remove'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-remove']>, options?: LyraEventOptions) {
    super('lr-remove', detail, options);
  }
}

/**
 * Class of every `lr-remove-condition` event; `event instanceof LyraRemoveConditionEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraRemoveConditionEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-remove-condition']>> {
  static override get eventName(): 'lr-remove-condition' { return 'lr-remove-condition'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-remove-condition']>, options?: LyraEventOptions) {
    super('lr-remove-condition', detail, options);
  }
}

/**
 * Class of every `lr-rename` event; `event instanceof LyraRenameEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraRenameEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-rename']>> {
  static override get eventName(): 'lr-rename' { return 'lr-rename'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-rename']>, options?: LyraEventOptions) {
    super('lr-rename', detail, options);
  }
}

/**
 * Class of every `lr-render-error` event; `event instanceof LyraRenderErrorEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraRenderErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-render-error']>> {
  static override get eventName(): 'lr-render-error' { return 'lr-render-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-render-error']>, options?: LyraEventOptions) {
    super('lr-render-error', detail, options);
  }
}

/**
 * Class of every `lr-reorder` event; `event instanceof LyraReorderEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraReorderEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-reorder']>> {
  static override get eventName(): 'lr-reorder' { return 'lr-reorder'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-reorder']>, options?: LyraEventOptions) {
    super('lr-reorder', detail, options);
  }
}

/**
 * Class of every `lr-reorder-request` event; `event instanceof LyraReorderRequestEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraReorderRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-reorder-request']>> {
  static override get eventName(): 'lr-reorder-request' { return 'lr-reorder-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-reorder-request']>, options?: LyraEventOptions) {
    super('lr-reorder-request', detail, options);
  }
}

/**
 * Class of every `lr-reposition` event; `event instanceof LyraRepositionEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraRepositionEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-reposition']>> {
  static override get eventName(): 'lr-reposition' { return 'lr-reposition'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-reposition']>, options?: LyraEventOptions) {
    super('lr-reposition', detail, options);
  }
}

/**
 * Class of every `lr-request` event; `event instanceof LyraRequestEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-request']>> {
  static override get eventName(): 'lr-request' { return 'lr-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-request']>, options?: LyraEventOptions) {
    super('lr-request', detail, options);
  }
}

/**
 * Class of every `lr-reset` event; `event instanceof LyraResetEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraResetEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-reset']>> {
  static override get eventName(): 'lr-reset' { return 'lr-reset'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-reset']>, options?: LyraEventOptions) {
    super('lr-reset', detail, options);
  }
}

/**
 * Class of every `lr-resize` event; `event instanceof LyraResizeEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraResizeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-resize']>> {
  static override get eventName(): 'lr-resize' { return 'lr-resize'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-resize']>, options?: LyraEventOptions) {
    super('lr-resize', detail, options);
  }
}

/**
 * Class of every `lr-resize-change` event; `event instanceof LyraResizeChangeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraResizeChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-resize-change']>> {
  static override get eventName(): 'lr-resize-change' { return 'lr-resize-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-resize-change']>, options?: LyraEventOptions) {
    super('lr-resize-change', detail, options);
  }
}

/**
 * Class of every `lr-resize-request` event; `event instanceof LyraResizeRequestEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraResizeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-resize-request']>> {
  static override get eventName(): 'lr-resize-request' { return 'lr-resize-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-resize-request']>, options?: LyraEventOptions) {
    super('lr-resize-request', detail, options);
  }
}

/**
 * Class of every `lr-restore` event; `event instanceof LyraRestoreEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraRestoreEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-restore']>> {
  static override get eventName(): 'lr-restore' { return 'lr-restore'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-restore']>, options?: LyraEventOptions) {
    super('lr-restore', detail, options);
  }
}

/**
 * Class of every `lr-resume` event; `event instanceof LyraResumeEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraResumeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-resume']>> {
  static override get eventName(): 'lr-resume' { return 'lr-resume'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-resume']>, options?: LyraEventOptions) {
    super('lr-resume', detail, options);
  }
}

/**
 * Class of every `lr-retrieval-disclosure-change` event; `event instanceof
 * LyraRetrievalDisclosureChangeEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraRetrievalDisclosureChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-retrieval-disclosure-change']>> {
  static override get eventName(): 'lr-retrieval-disclosure-change' { return 'lr-retrieval-disclosure-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-retrieval-disclosure-change']>, options?: LyraEventOptions) {
    super('lr-retrieval-disclosure-change', detail, options);
  }
}

/**
 * Class of every `lr-retrieval-select` event; `event instanceof LyraRetrievalSelectEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraRetrievalSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-retrieval-select']>> {
  static override get eventName(): 'lr-retrieval-select' { return 'lr-retrieval-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-retrieval-select']>, options?: LyraEventOptions) {
    super('lr-retrieval-select', detail, options);
  }
}

/**
 * Class of every `lr-retry` event; `event instanceof LyraRetryEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraRetryEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-retry']>> {
  static override get eventName(): 'lr-retry' { return 'lr-retry'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-retry']>, options?: LyraEventOptions) {
    super('lr-retry', detail, options);
  }
}

/**
 * Class of every `lr-retry-request` event; `event instanceof LyraRetryRequestEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraRetryRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-retry-request']>> {
  static override get eventName(): 'lr-retry-request' { return 'lr-retry-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-retry-request']>, options?: LyraEventOptions) {
    super('lr-retry-request', detail, options);
  }
}

/**
 * Class of every `lr-reveal-change` event; `event instanceof LyraRevealChangeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraRevealChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-reveal-change']>> {
  static override get eventName(): 'lr-reveal-change' { return 'lr-reveal-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-reveal-change']>, options?: LyraEventOptions) {
    super('lr-reveal-change', detail, options);
  }
}

/**
 * Class of every `lr-review-input` event; `event instanceof LyraReviewInputEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraReviewInputEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-review-input']>> {
  static override get eventName(): 'lr-review-input' { return 'lr-review-input'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-review-input']>, options?: LyraEventOptions) {
    super('lr-review-input', detail, options);
  }
}

/**
 * Class of every `lr-review-skip` event; `event instanceof LyraReviewSkipEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraReviewSkipEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-review-skip']>> {
  static override get eventName(): 'lr-review-skip' { return 'lr-review-skip'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-review-skip']>, options?: LyraEventOptions) {
    super('lr-review-skip', detail, options);
  }
}

/**
 * Class of every `lr-review-submit` event; `event instanceof LyraReviewSubmitEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraReviewSubmitEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-review-submit']>> {
  static override get eventName(): 'lr-review-submit' { return 'lr-review-submit'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-review-submit']>, options?: LyraEventOptions) {
    super('lr-review-submit', detail, options);
  }
}

/**
 * Class of every `lr-review-validity-change` event; `event instanceof
 * LyraReviewValidityChangeEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraReviewValidityChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-review-validity-change']>> {
  static override get eventName(): 'lr-review-validity-change' { return 'lr-review-validity-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-review-validity-change']>, options?: LyraEventOptions) {
    super('lr-review-validity-change', detail, options);
  }
}

/**
 * Class of every `lr-rotation-change` event; `event instanceof LyraRotationChangeEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraRotationChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-rotation-change']>> {
  static override get eventName(): 'lr-rotation-change' { return 'lr-rotation-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-rotation-change']>, options?: LyraEventOptions) {
    super('lr-rotation-change', detail, options);
  }
}

/**
 * Class of every `lr-row-activate` event; `event instanceof LyraRowActivateEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraRowActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-row-activate']>> {
  static override get eventName(): 'lr-row-activate' { return 'lr-row-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-row-activate']>, options?: LyraEventOptions) {
    super('lr-row-activate', detail, options);
  }
}

/**
 * Class of every `lr-row-collapse` event; `event instanceof LyraRowCollapseEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraRowCollapseEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-row-collapse']>> {
  static override get eventName(): 'lr-row-collapse' { return 'lr-row-collapse'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-row-collapse']>, options?: LyraEventOptions) {
    super('lr-row-collapse', detail, options);
  }
}

/**
 * Class of every `lr-row-expand` event; `event instanceof LyraRowExpandEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraRowExpandEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-row-expand']>> {
  static override get eventName(): 'lr-row-expand' { return 'lr-row-expand'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-row-expand']>, options?: LyraEventOptions) {
    super('lr-row-expand', detail, options);
  }
}

/**
 * Class of every `lr-row-expand-request` event; `event instanceof LyraRowExpandRequestEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraRowExpandRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-row-expand-request']>> {
  static override get eventName(): 'lr-row-expand-request' { return 'lr-row-expand-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-row-expand-request']>, options?: LyraEventOptions) {
    super('lr-row-expand-request', detail, options);
  }
}

/**
 * Class of every `lr-row-expand-toggle` event; `event instanceof LyraRowExpandToggleEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraRowExpandToggleEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-row-expand-toggle']>> {
  static override get eventName(): 'lr-row-expand-toggle' { return 'lr-row-expand-toggle'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-row-expand-toggle']>, options?: LyraEventOptions) {
    super('lr-row-expand-toggle', detail, options);
  }
}

/**
 * Class of every `lr-row-select` event; `event instanceof LyraRowSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraRowSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-row-select']>> {
  static override get eventName(): 'lr-row-select' { return 'lr-row-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-row-select']>, options?: LyraEventOptions) {
    super('lr-row-select', detail, options);
  }
}

/**
 * Class of every `lr-row-select-request` event; `event instanceof LyraRowSelectRequestEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraRowSelectRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-row-select-request']>> {
  static override get eventName(): 'lr-row-select-request' { return 'lr-row-select-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-row-select-request']>, options?: LyraEventOptions) {
    super('lr-row-select-request', detail, options);
  }
}

/**
 * Class of every `lr-run` event; `event instanceof LyraRunEvent` is true for the events components
 * dispatch and narrows `detail`.
 */
export class LyraRunEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-run']>> {
  static override get eventName(): 'lr-run' { return 'lr-run'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-run']>, options?: LyraEventOptions) {
    super('lr-run', detail, options);
  }
}

/**
 * Class of every `lr-run-activate` event; `event instanceof LyraRunActivateEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraRunActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-run-activate']>> {
  static override get eventName(): 'lr-run-activate' { return 'lr-run-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-run-activate']>, options?: LyraEventOptions) {
    super('lr-run-activate', detail, options);
  }
}

/**
 * Class of every `lr-run-cancel` event; `event instanceof LyraRunCancelEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraRunCancelEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-run-cancel']>> {
  static override get eventName(): 'lr-run-cancel' { return 'lr-run-cancel'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-run-cancel']>, options?: LyraEventOptions) {
    super('lr-run-cancel', detail, options);
  }
}

/**
 * Class of every `lr-run-retry` event; `event instanceof LyraRunRetryEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraRunRetryEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-run-retry']>> {
  static override get eventName(): 'lr-run-retry' { return 'lr-run-retry'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-run-retry']>, options?: LyraEventOptions) {
    super('lr-run-retry', detail, options);
  }
}

/**
 * Class of every `lr-save` event; `event instanceof LyraSaveEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraSaveEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-save']>> {
  static override get eventName(): 'lr-save' { return 'lr-save'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-save']>, options?: LyraEventOptions) {
    super('lr-save', detail, options);
  }
}

/**
 * Class of every `lr-scale-change` event; `event instanceof LyraScaleChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraScaleChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-scale-change']>> {
  static override get eventName(): 'lr-scale-change' { return 'lr-scale-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-scale-change']>, options?: LyraEventOptions) {
    super('lr-scale-change', detail, options);
  }
}

/**
 * Class of every `lr-schema-select` event; `event instanceof LyraSchemaSelectEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraSchemaSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-schema-select']>> {
  static override get eventName(): 'lr-schema-select' { return 'lr-schema-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-schema-select']>, options?: LyraEventOptions) {
    super('lr-schema-select', detail, options);
  }
}

/**
 * Class of every `lr-scroll` event; `event instanceof LyraScrollEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraScrollEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-scroll']>> {
  static override get eventName(): 'lr-scroll' { return 'lr-scroll'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-scroll']>, options?: LyraEventOptions) {
    super('lr-scroll', detail, options);
  }
}

/**
 * Class of every `lr-search` event; `event instanceof LyraSearchEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraSearchEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-search']>> {
  static override get eventName(): 'lr-search' { return 'lr-search'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-search']>, options?: LyraEventOptions) {
    super('lr-search', detail, options);
  }
}

/**
 * Class of every `lr-search-change` event; `event instanceof LyraSearchChangeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraSearchChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-search-change']>> {
  static override get eventName(): 'lr-search-change' { return 'lr-search-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-search-change']>, options?: LyraEventOptions) {
    super('lr-search-change', detail, options);
  }
}

/**
 * Class of every `lr-seek` event; `event instanceof LyraSeekEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraSeekEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-seek']>> {
  static override get eventName(): 'lr-seek' { return 'lr-seek'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-seek']>, options?: LyraEventOptions) {
    super('lr-seek', detail, options);
  }
}

/**
 * Class of every `lr-seek-request` event; `event instanceof LyraSeekRequestEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraSeekRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-seek-request']>> {
  static override get eventName(): 'lr-seek-request' { return 'lr-seek-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-seek-request']>, options?: LyraEventOptions) {
    super('lr-seek-request', detail, options);
  }
}

/**
 * Class of every `lr-segment-activate-request` event; `event instanceof
 * LyraSegmentActivateRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraSegmentActivateRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-segment-activate-request']>> {
  static override get eventName(): 'lr-segment-activate-request' { return 'lr-segment-activate-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-segment-activate-request']>, options?: LyraEventOptions) {
    super('lr-segment-activate-request', detail, options);
  }
}

/**
 * Class of every `lr-segment-selection-change` event; `event instanceof
 * LyraSegmentSelectionChangeEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraSegmentSelectionChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-segment-selection-change']>> {
  static override get eventName(): 'lr-segment-selection-change' { return 'lr-segment-selection-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-segment-selection-change']>, options?: LyraEventOptions) {
    super('lr-segment-selection-change', detail, options);
  }
}

/**
 * Class of every `lr-select` event; `event instanceof LyraSelectEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-select']>> {
  static override get eventName(): 'lr-select' { return 'lr-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-select']>, options?: LyraEventOptions) {
    super('lr-select', detail, options);
  }
}

/**
 * Class of every `lr-selection-action` event; `event instanceof LyraSelectionActionEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraSelectionActionEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-selection-action']>> {
  static override get eventName(): 'lr-selection-action' { return 'lr-selection-action'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-selection-action']>, options?: LyraEventOptions) {
    super('lr-selection-action', detail, options);
  }
}

/**
 * Class of every `lr-selection-change` event; `event instanceof LyraSelectionChangeEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraSelectionChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-selection-change']>> {
  static override get eventName(): 'lr-selection-change' { return 'lr-selection-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-selection-change']>, options?: LyraEventOptions) {
    super('lr-selection-change', detail, options);
  }
}

/**
 * Class of every `lr-selection-change-request` event; `event instanceof
 * LyraSelectionChangeRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraSelectionChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-selection-change-request']>> {
  static override get eventName(): 'lr-selection-change-request' { return 'lr-selection-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-selection-change-request']>, options?: LyraEventOptions) {
    super('lr-selection-change-request', detail, options);
  }
}

/**
 * Class of every `lr-selection-delete` event; `event instanceof LyraSelectionDeleteEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraSelectionDeleteEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-selection-delete']>> {
  static override get eventName(): 'lr-selection-delete' { return 'lr-selection-delete'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-selection-delete']>, options?: LyraEventOptions) {
    super('lr-selection-delete', detail, options);
  }
}

/**
 * Class of every `lr-send-now` event; `event instanceof LyraSendNowEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraSendNowEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-send-now']>> {
  static override get eventName(): 'lr-send-now' { return 'lr-send-now'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-send-now']>, options?: LyraEventOptions) {
    super('lr-send-now', detail, options);
  }
}

/**
 * Class of every `lr-sequence-rate` event; `event instanceof LyraSequenceRateEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraSequenceRateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-sequence-rate']>> {
  static override get eventName(): 'lr-sequence-rate' { return 'lr-sequence-rate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-sequence-rate']>, options?: LyraEventOptions) {
    super('lr-sequence-rate', detail, options);
  }
}

/**
 * Class of every `lr-sequence-seek` event; `event instanceof LyraSequenceSeekEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraSequenceSeekEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-sequence-seek']>> {
  static override get eventName(): 'lr-sequence-seek' { return 'lr-sequence-seek'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-sequence-seek']>, options?: LyraEventOptions) {
    super('lr-sequence-seek', detail, options);
  }
}

/**
 * Class of every `lr-sequence-step` event; `event instanceof LyraSequenceStepEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraSequenceStepEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-sequence-step']>> {
  static override get eventName(): 'lr-sequence-step' { return 'lr-sequence-step'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-sequence-step']>, options?: LyraEventOptions) {
    super('lr-sequence-step', detail, options);
  }
}

/**
 * Class of every `lr-show` event; `event instanceof LyraShowEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraShowEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-show']>> {
  static override get eventName(): 'lr-show' { return 'lr-show'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-show']>, options?: LyraEventOptions) {
    super('lr-show', detail, options);
  }
}

/**
 * Class of every `lr-skip` event; `event instanceof LyraSkipEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraSkipEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-skip']>> {
  static override get eventName(): 'lr-skip' { return 'lr-skip'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-skip']>, options?: LyraEventOptions) {
    super('lr-skip', detail, options);
  }
}

/**
 * Class of every `lr-slice-change-request` event; `event instanceof LyraSliceChangeRequestEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraSliceChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-slice-change-request']>> {
  static override get eventName(): 'lr-slice-change-request' { return 'lr-slice-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-slice-change-request']>, options?: LyraEventOptions) {
    super('lr-slice-change-request', detail, options);
  }
}

/**
 * Class of every `lr-slide-change` event; `event instanceof LyraSlideChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraSlideChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-slide-change']>> {
  static override get eventName(): 'lr-slide-change' { return 'lr-slide-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-slide-change']>, options?: LyraEventOptions) {
    super('lr-slide-change', detail, options);
  }
}

/**
 * Class of every `lr-snap-change` event; `event instanceof LyraSnapChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraSnapChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-snap-change']>> {
  static override get eventName(): 'lr-snap-change' { return 'lr-snap-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-snap-change']>, options?: LyraEventOptions) {
    super('lr-snap-change', detail, options);
  }
}

/**
 * Class of every `lr-sort` event; `event instanceof LyraSortEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraSortEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-sort']>> {
  static override get eventName(): 'lr-sort' { return 'lr-sort'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-sort']>, options?: LyraEventOptions) {
    super('lr-sort', detail, options);
  }
}

/**
 * Class of every `lr-sort-change` event; `event instanceof LyraSortChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraSortChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-sort-change']>> {
  static override get eventName(): 'lr-sort-change' { return 'lr-sort-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-sort-change']>, options?: LyraEventOptions) {
    super('lr-sort-change', detail, options);
  }
}

/**
 * Class of every `lr-sort-request` event; `event instanceof LyraSortRequestEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraSortRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-sort-request']>> {
  static override get eventName(): 'lr-sort-request' { return 'lr-sort-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-sort-request']>, options?: LyraEventOptions) {
    super('lr-sort-request', detail, options);
  }
}

/**
 * Class of every `lr-source-category-select` event; `event instanceof
 * LyraSourceCategorySelectEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraSourceCategorySelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-source-category-select']>> {
  static override get eventName(): 'lr-source-category-select' { return 'lr-source-category-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-source-category-select']>, options?: LyraEventOptions) {
    super('lr-source-category-select', detail, options);
  }
}

/**
 * Class of every `lr-source-create` event; `event instanceof LyraSourceCreateEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraSourceCreateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-source-create']>> {
  static override get eventName(): 'lr-source-create' { return 'lr-source-create'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-source-create']>, options?: LyraEventOptions) {
    super('lr-source-create', detail, options);
  }
}

/**
 * Class of every `lr-source-delete` event; `event instanceof LyraSourceDeleteEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraSourceDeleteEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-source-delete']>> {
  static override get eventName(): 'lr-source-delete' { return 'lr-source-delete'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-source-delete']>, options?: LyraEventOptions) {
    super('lr-source-delete', detail, options);
  }
}

/**
 * Class of every `lr-source-error` event; `event instanceof LyraSourceErrorEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraSourceErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-source-error']>> {
  static override get eventName(): 'lr-source-error' { return 'lr-source-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-source-error']>, options?: LyraEventOptions) {
    super('lr-source-error', detail, options);
  }
}

/**
 * Class of every `lr-source-page-change` event; `event instanceof LyraSourcePageChangeEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraSourcePageChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-source-page-change']>> {
  static override get eventName(): 'lr-source-page-change' { return 'lr-source-page-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-source-page-change']>, options?: LyraEventOptions) {
    super('lr-source-page-change', detail, options);
  }
}

/**
 * Class of every `lr-source-page-change-request` event; `event instanceof
 * LyraSourcePageChangeRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraSourcePageChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-source-page-change-request']>> {
  static override get eventName(): 'lr-source-page-change-request' { return 'lr-source-page-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-source-page-change-request']>, options?: LyraEventOptions) {
    super('lr-source-page-change-request', detail, options);
  }
}

/**
 * Class of every `lr-source-pause` event; `event instanceof LyraSourcePauseEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraSourcePauseEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-source-pause']>> {
  static override get eventName(): 'lr-source-pause' { return 'lr-source-pause'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-source-pause']>, options?: LyraEventOptions) {
    super('lr-source-pause', detail, options);
  }
}

/**
 * Class of every `lr-source-point-select` event; `event instanceof LyraSourcePointSelectEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraSourcePointSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-source-point-select']>> {
  static override get eventName(): 'lr-source-point-select' { return 'lr-source-point-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-source-point-select']>, options?: LyraEventOptions) {
    super('lr-source-point-select', detail, options);
  }
}

/**
 * Class of every `lr-source-selection-change` event; `event instanceof
 * LyraSourceSelectionChangeEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraSourceSelectionChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-source-selection-change']>> {
  static override get eventName(): 'lr-source-selection-change' { return 'lr-source-selection-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-source-selection-change']>, options?: LyraEventOptions) {
    super('lr-source-selection-change', detail, options);
  }
}

/**
 * Class of every `lr-source-sync` event; `event instanceof LyraSourceSyncEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraSourceSyncEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-source-sync']>> {
  static override get eventName(): 'lr-source-sync' { return 'lr-source-sync'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-source-sync']>, options?: LyraEventOptions) {
    super('lr-source-sync', detail, options);
  }
}

/**
 * Class of every `lr-sources-change` event; `event instanceof LyraSourcesChangeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraSourcesChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-sources-change']>> {
  static override get eventName(): 'lr-sources-change' { return 'lr-sources-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-sources-change']>, options?: LyraEventOptions) {
    super('lr-sources-change', detail, options);
  }
}

/**
 * Class of every `lr-span-select` event; `event instanceof LyraSpanSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraSpanSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-span-select']>> {
  static override get eventName(): 'lr-span-select' { return 'lr-span-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-span-select']>, options?: LyraEventOptions) {
    super('lr-span-select', detail, options);
  }
}

/**
 * Class of every `lr-span-toggle` event; `event instanceof LyraSpanToggleEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraSpanToggleEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-span-toggle']>> {
  static override get eventName(): 'lr-span-toggle' { return 'lr-span-toggle'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-span-toggle']>, options?: LyraEventOptions) {
    super('lr-span-toggle', detail, options);
  }
}

/**
 * Class of every `lr-span-visibility-change` event; `event instanceof
 * LyraSpanVisibilityChangeEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraSpanVisibilityChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-span-visibility-change']>> {
  static override get eventName(): 'lr-span-visibility-change' { return 'lr-span-visibility-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-span-visibility-change']>, options?: LyraEventOptions) {
    super('lr-span-visibility-change', detail, options);
  }
}

/**
 * Class of every `lr-spatial-bin-select` event; `event instanceof LyraSpatialBinSelectEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraSpatialBinSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-spatial-bin-select']>> {
  static override get eventName(): 'lr-spatial-bin-select' { return 'lr-spatial-bin-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-spatial-bin-select']>, options?: LyraEventOptions) {
    super('lr-spatial-bin-select', detail, options);
  }
}

/**
 * Class of every `lr-spatial-point-select` event; `event instanceof LyraSpatialPointSelectEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraSpatialPointSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-spatial-point-select']>> {
  static override get eventName(): 'lr-spatial-point-select' { return 'lr-spatial-point-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-spatial-point-select']>, options?: LyraEventOptions) {
    super('lr-spatial-point-select', detail, options);
  }
}

/**
 * Class of every `lr-split-panel-stack-change` event; `event instanceof
 * LyraSplitPanelStackChangeEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraSplitPanelStackChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-split-panel-stack-change']>> {
  static override get eventName(): 'lr-split-panel-stack-change' { return 'lr-split-panel-stack-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-split-panel-stack-change']>, options?: LyraEventOptions) {
    super('lr-split-panel-stack-change', detail, options);
  }
}

/**
 * Class of every `lr-stage-chunk-action` event; `event instanceof LyraStageChunkActionEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraStageChunkActionEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-stage-chunk-action']>> {
  static override get eventName(): 'lr-stage-chunk-action' { return 'lr-stage-chunk-action'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-stage-chunk-action']>, options?: LyraEventOptions) {
    super('lr-stage-chunk-action', detail, options);
  }
}

/**
 * Class of every `lr-stage-select` event; `event instanceof LyraStageSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraStageSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-stage-select']>> {
  static override get eventName(): 'lr-stage-select' { return 'lr-stage-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-stage-select']>, options?: LyraEventOptions) {
    super('lr-stage-select', detail, options);
  }
}

/**
 * Class of every `lr-stall` event; `event instanceof LyraStallEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraStallEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-stall']>> {
  static override get eventName(): 'lr-stall' { return 'lr-stall'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-stall']>, options?: LyraEventOptions) {
    super('lr-stall', detail, options);
  }
}

/**
 * Class of every `lr-start` event; `event instanceof LyraStartEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraStartEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-start']>> {
  static override get eventName(): 'lr-start' { return 'lr-start'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-start']>, options?: LyraEventOptions) {
    super('lr-start', detail, options);
  }
}

/**
 * Class of every `lr-state-change` event; `event instanceof LyraStateChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraStateChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-state-change']>> {
  static override get eventName(): 'lr-state-change' { return 'lr-state-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-state-change']>, options?: LyraEventOptions) {
    super('lr-state-change', detail, options);
  }
}

/**
 * Class of every `lr-status-change` event; `event instanceof LyraStatusChangeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraStatusChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-status-change']>> {
  static override get eventName(): 'lr-status-change' { return 'lr-status-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-status-change']>, options?: LyraEventOptions) {
    super('lr-status-change', detail, options);
  }
}

/**
 * Class of every `lr-step-change` event; `event instanceof LyraStepChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraStepChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-step-change']>> {
  static override get eventName(): 'lr-step-change' { return 'lr-step-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-step-change']>, options?: LyraEventOptions) {
    super('lr-step-change', detail, options);
  }
}

/**
 * Class of every `lr-step-hover` event; `event instanceof LyraStepHoverEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraStepHoverEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-step-hover']>> {
  static override get eventName(): 'lr-step-hover' { return 'lr-step-hover'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-step-hover']>, options?: LyraEventOptions) {
    super('lr-step-hover', detail, options);
  }
}

/**
 * Class of every `lr-step-select` event; `event instanceof LyraStepSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraStepSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-step-select']>> {
  static override get eventName(): 'lr-step-select' { return 'lr-step-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-step-select']>, options?: LyraEventOptions) {
    super('lr-step-select', detail, options);
  }
}

/**
 * Class of every `lr-stepper-orientation-change` event; `event instanceof
 * LyraStepperOrientationChangeEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraStepperOrientationChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-stepper-orientation-change']>> {
  static override get eventName(): 'lr-stepper-orientation-change' { return 'lr-stepper-orientation-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-stepper-orientation-change']>, options?: LyraEventOptions) {
    super('lr-stepper-orientation-change', detail, options);
  }
}

/**
 * Class of every `lr-stop` event; `event instanceof LyraStopEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraStopEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-stop']>> {
  static override get eventName(): 'lr-stop' { return 'lr-stop'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-stop']>, options?: LyraEventOptions) {
    super('lr-stop', detail, options);
  }
}

/**
 * Class of every `lr-style-change` event; `event instanceof LyraStyleChangeEvent` is true for the
 * events dispatched on `window` and narrows `detail`. It does not bubble.
 */
export class LyraStyleChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-style-change']>> {
  static override get eventName(): 'lr-style-change' { return 'lr-style-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-style-change']>, options?: LyraEventOptions) {
    super('lr-style-change', detail, options, false);
  }
}

/**
 * Class of every `lr-style-error` event; `event instanceof LyraStyleErrorEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraStyleErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-style-error']>> {
  static override get eventName(): 'lr-style-error' { return 'lr-style-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-style-error']>, options?: LyraEventOptions) {
    super('lr-style-error', detail, options);
  }
}

/**
 * Class of every `lr-style-error-clear` event; `event instanceof LyraStyleErrorClearEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraStyleErrorClearEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-style-error-clear']>> {
  static override get eventName(): 'lr-style-error-clear' { return 'lr-style-error-clear'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-style-error-clear']>, options?: LyraEventOptions) {
    super('lr-style-error-clear', detail, options);
  }
}

/**
 * Class of every `lr-style-fallback` event; `event instanceof LyraStyleFallbackEvent` is true for
 * the events dispatched on `window` and narrows `detail`. It does not bubble.
 */
export class LyraStyleFallbackEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-style-fallback']>> {
  static override get eventName(): 'lr-style-fallback' { return 'lr-style-fallback'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-style-fallback']>, options?: LyraEventOptions) {
    super('lr-style-fallback', detail, options, false);
  }
}

/**
 * Class of every `lr-submit` event; `event instanceof LyraSubmitEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraSubmitEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-submit']>> {
  static override get eventName(): 'lr-submit' { return 'lr-submit'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-submit']>, options?: LyraEventOptions) {
    super('lr-submit', detail, options);
  }
}

/**
 * Class of every `lr-suggestion-select` event; `event instanceof LyraSuggestionSelectEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraSuggestionSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-suggestion-select']>> {
  static override get eventName(): 'lr-suggestion-select' { return 'lr-suggestion-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-suggestion-select']>, options?: LyraEventOptions) {
    super('lr-suggestion-select', detail, options);
  }
}

/**
 * Class of every `lr-tab-change` event; `event instanceof LyraTabChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraTabChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-tab-change']>> {
  static override get eventName(): 'lr-tab-change' { return 'lr-tab-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-tab-change']>, options?: LyraEventOptions) {
    super('lr-tab-change', detail, options);
  }
}

/**
 * Class of every `lr-tab-group-select-request` event; `event instanceof
 * LyraTabGroupSelectRequestEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraTabGroupSelectRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-tab-group-select-request']>> {
  static override get eventName(): 'lr-tab-group-select-request' { return 'lr-tab-group-select-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-tab-group-select-request']>, options?: LyraEventOptions) {
    super('lr-tab-group-select-request', detail, options);
  }
}

/**
 * Class of every `lr-tab-hide` event; `event instanceof LyraTabHideEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraTabHideEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-tab-hide']>> {
  static override get eventName(): 'lr-tab-hide' { return 'lr-tab-hide'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-tab-hide']>, options?: LyraEventOptions) {
    super('lr-tab-hide', detail, options);
  }
}

/**
 * Class of every `lr-tab-show` event; `event instanceof LyraTabShowEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraTabShowEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-tab-show']>> {
  static override get eventName(): 'lr-tab-show' { return 'lr-tab-show'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-tab-show']>, options?: LyraEventOptions) {
    super('lr-tab-show', detail, options);
  }
}

/**
 * Class of every `lr-table-resize` event; `event instanceof LyraTableResizeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraTableResizeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-table-resize']>> {
  static override get eventName(): 'lr-table-resize' { return 'lr-table-resize'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-table-resize']>, options?: LyraEventOptions) {
    super('lr-table-resize', detail, options);
  }
}

/**
 * Class of every `lr-take-over` event; `event instanceof LyraTakeOverEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraTakeOverEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-take-over']>> {
  static override get eventName(): 'lr-take-over' { return 'lr-take-over'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-take-over']>, options?: LyraEventOptions) {
    super('lr-take-over', detail, options);
  }
}

/**
 * Class of every `lr-task-move-request` event; `event instanceof LyraTaskMoveRequestEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraTaskMoveRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-task-move-request']>> {
  static override get eventName(): 'lr-task-move-request' { return 'lr-task-move-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-task-move-request']>, options?: LyraEventOptions) {
    super('lr-task-move-request', detail, options);
  }
}

/**
 * Class of every `lr-task-progress-request` event; `event instanceof LyraTaskProgressRequestEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraTaskProgressRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-task-progress-request']>> {
  static override get eventName(): 'lr-task-progress-request' { return 'lr-task-progress-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-task-progress-request']>, options?: LyraEventOptions) {
    super('lr-task-progress-request', detail, options);
  }
}

/**
 * Class of every `lr-task-resize-request` event; `event instanceof LyraTaskResizeRequestEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraTaskResizeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-task-resize-request']>> {
  static override get eventName(): 'lr-task-resize-request' { return 'lr-task-resize-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-task-resize-request']>, options?: LyraEventOptions) {
    super('lr-task-resize-request', detail, options);
  }
}

/**
 * Class of every `lr-task-select` event; `event instanceof LyraTaskSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraTaskSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-task-select']>> {
  static override get eventName(): 'lr-task-select' { return 'lr-task-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-task-select']>, options?: LyraEventOptions) {
    super('lr-task-select', detail, options);
  }
}

/**
 * Class of every `lr-task-toggle` event; `event instanceof LyraTaskToggleEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraTaskToggleEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-task-toggle']>> {
  static override get eventName(): 'lr-task-toggle' { return 'lr-task-toggle'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-task-toggle']>, options?: LyraEventOptions) {
    super('lr-task-toggle', detail, options);
  }
}

/**
 * Class of every `lr-test-select` event; `event instanceof LyraTestSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraTestSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-test-select']>> {
  static override get eventName(): 'lr-test-select' { return 'lr-test-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-test-select']>, options?: LyraEventOptions) {
    super('lr-test-select', detail, options);
  }
}

/**
 * Class of every `lr-text-select` event; `event instanceof LyraTextSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraTextSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-text-select']>> {
  static override get eventName(): 'lr-text-select' { return 'lr-text-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-text-select']>, options?: LyraEventOptions) {
    super('lr-text-select', detail, options);
  }
}

/**
 * Class of every `lr-thread-archive` event; `event instanceof LyraThreadArchiveEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraThreadArchiveEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-thread-archive']>> {
  static override get eventName(): 'lr-thread-archive' { return 'lr-thread-archive'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-thread-archive']>, options?: LyraEventOptions) {
    super('lr-thread-archive', detail, options);
  }
}

/**
 * Class of every `lr-thread-delete` event; `event instanceof LyraThreadDeleteEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraThreadDeleteEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-thread-delete']>> {
  static override get eventName(): 'lr-thread-delete' { return 'lr-thread-delete'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-thread-delete']>, options?: LyraEventOptions) {
    super('lr-thread-delete', detail, options);
  }
}

/**
 * Class of every `lr-thread-drag-end` event; `event instanceof LyraThreadDragEndEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraThreadDragEndEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-thread-drag-end']>> {
  static override get eventName(): 'lr-thread-drag-end' { return 'lr-thread-drag-end'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-thread-drag-end']>, options?: LyraEventOptions) {
    super('lr-thread-drag-end', detail, options);
  }
}

/**
 * Class of every `lr-thread-drag-start` event; `event instanceof LyraThreadDragStartEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraThreadDragStartEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-thread-drag-start']>> {
  static override get eventName(): 'lr-thread-drag-start' { return 'lr-thread-drag-start'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-thread-drag-start']>, options?: LyraEventOptions) {
    super('lr-thread-drag-start', detail, options);
  }
}

/**
 * Class of every `lr-thread-pin` event; `event instanceof LyraThreadPinEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraThreadPinEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-thread-pin']>> {
  static override get eventName(): 'lr-thread-pin' { return 'lr-thread-pin'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-thread-pin']>, options?: LyraEventOptions) {
    super('lr-thread-pin', detail, options);
  }
}

/**
 * Class of every `lr-thread-rename` event; `event instanceof LyraThreadRenameEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraThreadRenameEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-thread-rename']>> {
  static override get eventName(): 'lr-thread-rename' { return 'lr-thread-rename'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-thread-rename']>, options?: LyraEventOptions) {
    super('lr-thread-rename', detail, options);
  }
}

/**
 * Class of every `lr-thread-resolve` event; `event instanceof LyraThreadResolveEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraThreadResolveEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-thread-resolve']>> {
  static override get eventName(): 'lr-thread-resolve' { return 'lr-thread-resolve'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-thread-resolve']>, options?: LyraEventOptions) {
    super('lr-thread-resolve', detail, options);
  }
}

/**
 * Class of every `lr-thread-resolve-request` event; `event instanceof
 * LyraThreadResolveRequestEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraThreadResolveRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-thread-resolve-request']>> {
  static override get eventName(): 'lr-thread-resolve-request' { return 'lr-thread-resolve-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-thread-resolve-request']>, options?: LyraEventOptions) {
    super('lr-thread-resolve-request', detail, options);
  }
}

/**
 * Class of every `lr-time-change` event; `event instanceof LyraTimeChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraTimeChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-time-change']>> {
  static override get eventName(): 'lr-time-change' { return 'lr-time-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-time-change']>, options?: LyraEventOptions) {
    super('lr-time-change', detail, options);
  }
}

/**
 * Class of every `lr-toast-overflow` event; `event instanceof LyraToastOverflowEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraToastOverflowEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-toast-overflow']>> {
  static override get eventName(): 'lr-toast-overflow' { return 'lr-toast-overflow'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-toast-overflow']>, options?: LyraEventOptions) {
    super('lr-toast-overflow', detail, options);
  }
}

/**
 * Class of every `lr-toggle` event; `event instanceof LyraToggleEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraToggleEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-toggle']>> {
  static override get eventName(): 'lr-toggle' { return 'lr-toggle'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-toggle']>, options?: LyraEventOptions) {
    super('lr-toggle', detail, options);
  }
}

/**
 * Class of every `lr-toggle-request` event; `event instanceof LyraToggleRequestEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraToggleRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-toggle-request']>> {
  static override get eventName(): 'lr-toggle-request' { return 'lr-toggle-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-toggle-request']>, options?: LyraEventOptions) {
    super('lr-toggle-request', detail, options);
  }
}

/**
 * Class of every `lr-token-add-request` event; `event instanceof LyraTokenAddRequestEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraTokenAddRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-token-add-request']>> {
  static override get eventName(): 'lr-token-add-request' { return 'lr-token-add-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-token-add-request']>, options?: LyraEventOptions) {
    super('lr-token-add-request', detail, options);
  }
}

/**
 * Class of every `lr-token-edit-request` event; `event instanceof LyraTokenEditRequestEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraTokenEditRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-token-edit-request']>> {
  static override get eventName(): 'lr-token-edit-request' { return 'lr-token-edit-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-token-edit-request']>, options?: LyraEventOptions) {
    super('lr-token-edit-request', detail, options);
  }
}

/**
 * Class of every `lr-token-remove-request` event; `event instanceof LyraTokenRemoveRequestEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraTokenRemoveRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-token-remove-request']>> {
  static override get eventName(): 'lr-token-remove-request' { return 'lr-token-remove-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-token-remove-request']>, options?: LyraEventOptions) {
    super('lr-token-remove-request', detail, options);
  }
}

/**
 * Class of every `lr-tool-activate` event; `event instanceof LyraToolActivateEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraToolActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-tool-activate']>> {
  static override get eventName(): 'lr-tool-activate' { return 'lr-tool-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-tool-activate']>, options?: LyraEventOptions) {
    super('lr-tool-activate', detail, options);
  }
}

/**
 * Class of every `lr-tool-call-chip-select` event; `event instanceof LyraToolCallChipSelectEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraToolCallChipSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-tool-call-chip-select']>> {
  static override get eventName(): 'lr-tool-call-chip-select' { return 'lr-tool-call-chip-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-tool-call-chip-select']>, options?: LyraEventOptions) {
    super('lr-tool-call-chip-select', detail, options);
  }
}

/**
 * Class of every `lr-tool-render-error` event; `event instanceof LyraToolRenderErrorEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraToolRenderErrorEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-tool-render-error']>> {
  static override get eventName(): 'lr-tool-render-error' { return 'lr-tool-render-error'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-tool-render-error']>, options?: LyraEventOptions) {
    super('lr-tool-render-error', detail, options);
  }
}

/**
 * Class of every `lr-toolbar-actions-change` event; `event instanceof
 * LyraToolbarActionsChangeEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraToolbarActionsChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-toolbar-actions-change']>> {
  static override get eventName(): 'lr-toolbar-actions-change' { return 'lr-toolbar-actions-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-toolbar-actions-change']>, options?: LyraEventOptions) {
    super('lr-toolbar-actions-change', detail, options);
  }
}

/**
 * Class of every `lr-topic-select` event; `event instanceof LyraTopicSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraTopicSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-topic-select']>> {
  static override get eventName(): 'lr-topic-select' { return 'lr-topic-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-topic-select']>, options?: LyraEventOptions) {
    super('lr-topic-select', detail, options);
  }
}

/**
 * Class of every `lr-topic-toggle` event; `event instanceof LyraTopicToggleEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraTopicToggleEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-topic-toggle']>> {
  static override get eventName(): 'lr-topic-toggle' { return 'lr-topic-toggle'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-topic-toggle']>, options?: LyraEventOptions) {
    super('lr-topic-toggle', detail, options);
  }
}

/**
 * Class of every `lr-tour-end` event; `event instanceof LyraTourEndEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraTourEndEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-tour-end']>> {
  static override get eventName(): 'lr-tour-end' { return 'lr-tour-end'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-tour-end']>, options?: LyraEventOptions) {
    super('lr-tour-end', detail, options);
  }
}

/**
 * Class of every `lr-tour-start` event; `event instanceof LyraTourStartEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraTourStartEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-tour-start']>> {
  static override get eventName(): 'lr-tour-start' { return 'lr-tour-start'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-tour-start']>, options?: LyraEventOptions) {
    super('lr-tour-start', detail, options);
  }
}

/**
 * Class of every `lr-tour-step-activate` event; `event instanceof LyraTourStepActivateEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraTourStepActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-tour-step-activate']>> {
  static override get eventName(): 'lr-tour-step-activate' { return 'lr-tour-step-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-tour-step-activate']>, options?: LyraEventOptions) {
    super('lr-tour-step-activate', detail, options);
  }
}

/**
 * Class of every `lr-tour-step-change-request` event; `event instanceof
 * LyraTourStepChangeRequestEvent` is true for the events components dispatch and narrows `detail`.
 */
export class LyraTourStepChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-tour-step-change-request']>> {
  static override get eventName(): 'lr-tour-step-change-request' { return 'lr-tour-step-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-tour-step-change-request']>, options?: LyraEventOptions) {
    super('lr-tour-step-change-request', detail, options);
  }
}

/**
 * Class of every `lr-tour-target-missing` event; `event instanceof LyraTourTargetMissingEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraTourTargetMissingEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-tour-target-missing']>> {
  static override get eventName(): 'lr-tour-target-missing' { return 'lr-tour-target-missing'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-tour-target-missing']>, options?: LyraEventOptions) {
    super('lr-tour-target-missing', detail, options);
  }
}

/**
 * Class of every `lr-track-change` event; `event instanceof LyraTrackChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraTrackChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-track-change']>> {
  static override get eventName(): 'lr-track-change' { return 'lr-track-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-track-change']>, options?: LyraEventOptions) {
    super('lr-track-change', detail, options);
  }
}

/**
 * Class of every `lr-transfer` event; `event instanceof LyraTransferEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraTransferEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-transfer']>> {
  static override get eventName(): 'lr-transfer' { return 'lr-transfer'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-transfer']>, options?: LyraEventOptions) {
    super('lr-transfer', detail, options);
  }
}

/**
 * Class of every `lr-transfer-action` event; `event instanceof LyraTransferActionEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraTransferActionEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-transfer-action']>> {
  static override get eventName(): 'lr-transfer-action' { return 'lr-transfer-action'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-transfer-action']>, options?: LyraEventOptions) {
    super('lr-transfer-action', detail, options);
  }
}

/**
 * Class of every `lr-transfer-cancel` event; `event instanceof LyraTransferCancelEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraTransferCancelEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-transfer-cancel']>> {
  static override get eventName(): 'lr-transfer-cancel' { return 'lr-transfer-cancel'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-transfer-cancel']>, options?: LyraEventOptions) {
    super('lr-transfer-cancel', detail, options);
  }
}

/**
 * Class of every `lr-transfer-clear` event; `event instanceof LyraTransferClearEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraTransferClearEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-transfer-clear']>> {
  static override get eventName(): 'lr-transfer-clear' { return 'lr-transfer-clear'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-transfer-clear']>, options?: LyraEventOptions) {
    super('lr-transfer-clear', detail, options);
  }
}

/**
 * Class of every `lr-transfer-pause` event; `event instanceof LyraTransferPauseEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraTransferPauseEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-transfer-pause']>> {
  static override get eventName(): 'lr-transfer-pause' { return 'lr-transfer-pause'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-transfer-pause']>, options?: LyraEventOptions) {
    super('lr-transfer-pause', detail, options);
  }
}

/**
 * Class of every `lr-transfer-resume` event; `event instanceof LyraTransferResumeEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraTransferResumeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-transfer-resume']>> {
  static override get eventName(): 'lr-transfer-resume' { return 'lr-transfer-resume'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-transfer-resume']>, options?: LyraEventOptions) {
    super('lr-transfer-resume', detail, options);
  }
}

/**
 * Class of every `lr-transfer-retry` event; `event instanceof LyraTransferRetryEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraTransferRetryEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-transfer-retry']>> {
  static override get eventName(): 'lr-transfer-retry' { return 'lr-transfer-retry'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-transfer-retry']>, options?: LyraEventOptions) {
    super('lr-transfer-retry', detail, options);
  }
}

/**
 * Class of every `lr-trim-change` event; `event instanceof LyraTrimChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraTrimChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-trim-change']>> {
  static override get eventName(): 'lr-trim-change' { return 'lr-trim-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-trim-change']>, options?: LyraEventOptions) {
    super('lr-trim-change', detail, options);
  }
}

/**
 * Class of every `lr-trim-input` event; `event instanceof LyraTrimInputEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraTrimInputEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-trim-input']>> {
  static override get eventName(): 'lr-trim-input' { return 'lr-trim-input'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-trim-input']>, options?: LyraEventOptions) {
    super('lr-trim-input', detail, options);
  }
}

/**
 * Class of every `lr-turn-select` event; `event instanceof LyraTurnSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraTurnSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-turn-select']>> {
  static override get eventName(): 'lr-turn-select' { return 'lr-turn-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-turn-select']>, options?: LyraEventOptions) {
    super('lr-turn-select', detail, options);
  }
}

/**
 * Class of every `lr-validity-change` event; `event instanceof LyraValidityChangeEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraValidityChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-validity-change']>> {
  static override get eventName(): 'lr-validity-change' { return 'lr-validity-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-validity-change']>, options?: LyraEventOptions) {
    super('lr-validity-change', detail, options);
  }
}

/**
 * Class of every `lr-version-change` event; `event instanceof LyraVersionChangeEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraVersionChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-version-change']>> {
  static override get eventName(): 'lr-version-change' { return 'lr-version-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-version-change']>, options?: LyraEventOptions) {
    super('lr-version-change', detail, options);
  }
}

/**
 * Class of every `lr-version-select` event; `event instanceof LyraVersionSelectEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraVersionSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-version-select']>> {
  static override get eventName(): 'lr-version-select' { return 'lr-version-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-version-select']>, options?: LyraEventOptions) {
    super('lr-version-select', detail, options);
  }
}

/**
 * Class of every `lr-video-change` event; `event instanceof LyraVideoChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraVideoChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-video-change']>> {
  static override get eventName(): 'lr-video-change' { return 'lr-video-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-video-change']>, options?: LyraEventOptions) {
    super('lr-video-change', detail, options);
  }
}

/**
 * Class of every `lr-view-change` event; `event instanceof LyraViewChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraViewChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-view-change']>> {
  static override get eventName(): 'lr-view-change' { return 'lr-view-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-view-change']>, options?: LyraEventOptions) {
    super('lr-view-change', detail, options);
  }
}

/**
 * Class of every `lr-viewer-diagnostic` event; `event instanceof LyraViewerDiagnosticEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraViewerDiagnosticEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-viewer-diagnostic']>> {
  static override get eventName(): 'lr-viewer-diagnostic' { return 'lr-viewer-diagnostic'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-viewer-diagnostic']>, options?: LyraEventOptions) {
    super('lr-viewer-diagnostic', detail, options);
  }
}

/**
 * Class of every `lr-viewport-change` event; `event instanceof LyraViewportChangeEvent` is true
 * for the events components dispatch and narrows `detail`.
 */
export class LyraViewportChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-viewport-change']>> {
  static override get eventName(): 'lr-viewport-change' { return 'lr-viewport-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-viewport-change']>, options?: LyraEventOptions) {
    super('lr-viewport-change', detail, options);
  }
}

/**
 * Class of every `lr-virtual-scroll` event; `event instanceof LyraVirtualScrollEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraVirtualScrollEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-virtual-scroll']>> {
  static override get eventName(): 'lr-virtual-scroll' { return 'lr-virtual-scroll'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-virtual-scroll']>, options?: LyraEventOptions) {
    super('lr-virtual-scroll', detail, options);
  }
}

/**
 * Class of every `lr-visibility-change` event; `event instanceof LyraVisibilityChangeEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraVisibilityChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-visibility-change']>> {
  static override get eventName(): 'lr-visibility-change' { return 'lr-visibility-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-visibility-change']>, options?: LyraEventOptions) {
    super('lr-visibility-change', detail, options);
  }
}

/**
 * Class of every `lr-visibility-change-request` event; `event instanceof
 * LyraVisibilityChangeRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraVisibilityChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-visibility-change-request']>> {
  static override get eventName(): 'lr-visibility-change-request' { return 'lr-visibility-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-visibility-change-request']>, options?: LyraEventOptions) {
    super('lr-visibility-change-request', detail, options);
  }
}

/**
 * Class of every `lr-visible-range-change` event; `event instanceof LyraVisibleRangeChangeEvent`
 * is true for the events components dispatch and narrows `detail`.
 */
export class LyraVisibleRangeChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-visible-range-change']>> {
  static override get eventName(): 'lr-visible-range-change' { return 'lr-visible-range-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-visible-range-change']>, options?: LyraEventOptions) {
    super('lr-visible-range-change', detail, options);
  }
}

/**
 * Class of every `lr-voice-change` event; `event instanceof LyraVoiceChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraVoiceChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-voice-change']>> {
  static override get eventName(): 'lr-voice-change' { return 'lr-voice-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-voice-change']>, options?: LyraEventOptions) {
    super('lr-voice-change', detail, options);
  }
}

/**
 * Class of every `lr-vote-change` event; `event instanceof LyraVoteChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraVoteChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-vote-change']>> {
  static override get eventName(): 'lr-vote-change' { return 'lr-vote-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-vote-change']>, options?: LyraEventOptions) {
    super('lr-vote-change', detail, options);
  }
}

/**
 * Class of every `lr-vote-request` event; `event instanceof LyraVoteRequestEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraVoteRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-vote-request']>> {
  static override get eventName(): 'lr-vote-request' { return 'lr-vote-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-vote-request']>, options?: LyraEventOptions) {
    super('lr-vote-request', detail, options);
  }
}

/**
 * Class of every `lr-week-select` event; `event instanceof LyraWeekSelectEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraWeekSelectEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-week-select']>> {
  static override get eventName(): 'lr-week-select' { return 'lr-week-select'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-week-select']>, options?: LyraEventOptions) {
    super('lr-week-select', detail, options);
  }
}

/**
 * Class of every `lr-widget-action` event; `event instanceof LyraWidgetActionEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraWidgetActionEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-widget-action']>> {
  static override get eventName(): 'lr-widget-action' { return 'lr-widget-action'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-widget-action']>, options?: LyraEventOptions) {
    super('lr-widget-action', detail, options);
  }
}

/**
 * Class of every `lr-widget-state-change` event; `event instanceof LyraWidgetStateChangeEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraWidgetStateChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-widget-state-change']>> {
  static override get eventName(): 'lr-widget-state-change' { return 'lr-widget-state-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-widget-state-change']>, options?: LyraEventOptions) {
    super('lr-widget-state-change', detail, options);
  }
}

/**
 * Class of every `lr-widget-view-change` event; `event instanceof LyraWidgetViewChangeEvent` is
 * true for the events components dispatch and narrows `detail`.
 */
export class LyraWidgetViewChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-widget-view-change']>> {
  static override get eventName(): 'lr-widget-view-change' { return 'lr-widget-view-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-widget-view-change']>, options?: LyraEventOptions) {
    super('lr-widget-view-change', detail, options);
  }
}

/**
 * Class of every `lr-widget-view-change-request` event; `event instanceof
 * LyraWidgetViewChangeRequestEvent` is true for the events components dispatch and narrows
 * `detail`.
 */
export class LyraWidgetViewChangeRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-widget-view-change-request']>> {
  static override get eventName(): 'lr-widget-view-change-request' { return 'lr-widget-view-change-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-widget-view-change-request']>, options?: LyraEventOptions) {
    super('lr-widget-view-change-request', detail, options);
  }
}

/**
 * Class of every `lr-word-activate` event; `event instanceof LyraWordActivateEvent` is true for
 * the events components dispatch and narrows `detail`.
 */
export class LyraWordActivateEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-word-activate']>> {
  static override get eventName(): 'lr-word-activate' { return 'lr-word-activate'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-word-activate']>, options?: LyraEventOptions) {
    super('lr-word-activate', detail, options);
  }
}

/**
 * Class of every `lr-year-change` event; `event instanceof LyraYearChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraYearChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-year-change']>> {
  static override get eventName(): 'lr-year-change' { return 'lr-year-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-year-change']>, options?: LyraEventOptions) {
    super('lr-year-change', detail, options);
  }
}

/**
 * Class of every `lr-zoom` event; `event instanceof LyraZoomEvent` is true for the events
 * components dispatch and narrows `detail`.
 */
export class LyraZoomEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-zoom']>> {
  static override get eventName(): 'lr-zoom' { return 'lr-zoom'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-zoom']>, options?: LyraEventOptions) {
    super('lr-zoom', detail, options);
  }
}

/**
 * Class of every `lr-zoom-change` event; `event instanceof LyraZoomChangeEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraZoomChangeEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-zoom-change']>> {
  static override get eventName(): 'lr-zoom-change' { return 'lr-zoom-change'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-zoom-change']>, options?: LyraEventOptions) {
    super('lr-zoom-change', detail, options);
  }
}

/**
 * Class of every `lr-zoom-request` event; `event instanceof LyraZoomRequestEvent` is true for the
 * events components dispatch and narrows `detail`.
 */
export class LyraZoomRequestEvent extends LyraEvent<LyraEventDetailOf<LyraGlobalEventMap['lr-zoom-request']>> {
  static override get eventName(): 'lr-zoom-request' { return 'lr-zoom-request'; }
  constructor(detail: LyraEventDetailOf<LyraGlobalEventMap['lr-zoom-request']>, options?: LyraEventOptions) {
    super('lr-zoom-request', detail, options);
  }
}
