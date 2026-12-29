import { html, nothing, type TemplateResult } from 'lit';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { PDF_ANNOTATION_LIMITS, snapshotPdfAnnotations, type LyraPdfAnnotation } from './pdf-annotation-model.js';
import type { LyraPdfAnnotationRequestSource, PdfAnnotationAccess, PdfAnnotationOperation, PdfAnnotationsHooks, PdfAnnotationsHost } from './pdf-annotations-controller.js';

function inverseOperation(operation: PdfAnnotationOperation): PdfAnnotationOperation {
  switch (operation.action) {
    case 'create': return { action: 'delete', annotation: operation.annotation };
    case 'delete': return { action: 'create', index: operation.index, annotation: operation.annotation };
    case 'update': return { action: 'update', annotation: operation.previous, previous: operation.annotation };
  }
}

/** Synchronous edits and history belong to the viewer even before its drawing UI loads. */
export class PdfAnnotationStore implements PdfAnnotationAccess {
  #items: readonly LyraPdfAnnotation[] = Object.freeze([]);
  #annotationsSource: unknown = this.#items;
  #annotationsDropped = 0;
  /** What was last left out: entries of the assigned list, or an annotation that could not be added. */
  #leftOut?: 'input' | 'creation' | undefined;
  #annotationsMounted = false;
  readonly #annotationGuard = new VetoWriteGuard();

  #annotationHistory: PdfAnnotationOperation[] = [];
  #annotationHistoryIndex = 0;

  constructor(
    private readonly host: PdfAnnotationsHost,
    private readonly hooks: PdfAnnotationsHooks,
  ) {}

  get annotations(): readonly LyraPdfAnnotation[] {
    return this.#items;
  }

  set annotations(value: readonly LyraPdfAnnotation[]) {
    markVetoGuardWrite(this.#annotationGuard);
    if (value === this.#items || value === this.#annotationsSource) return;
    const previous = this.#items;
    const snapshot = snapshotPdfAnnotations(value);
    this.#annotationsSource = value;
    this.#items = snapshot.annotations;
    this.#annotationsDropped = snapshot.dropped;
    this.#leftOut = snapshot.dropped > 0 ? 'input' : undefined;
    this.resetHistory();
    this.host.requestUpdate('annotations', previous);
  }

  onUpdated(changed: Map<PropertyKey, unknown>): void {
    // Not on the mounting update: a page that renders with bad data must not speak on load.
    if (changed.has('annotations') && this.#annotationsDropped > 0 && this.host.isConnected && this.#annotationsMounted) {
      this.hooks.announcePolite(this.#limitMessage());
    }
    if (changed.has('annotations')) this.#annotationsDropped = 0;
    this.#annotationsMounted = true;
  }

  /** The visible counterpart of the limit announcements. */
  renderLimit(): TemplateResult | typeof nothing {
    return this.#leftOut
      ? html`<p part="limit" role="note">${this.#limitMessage()}</p>` : nothing;
  }

  #limitMessage(): string {
    return this.hooks.localize('pdfViewerAnnotationLimit', undefined, {
      count: getNumberFormat(this.hooks.locale()).format(PDF_ANNOTATION_LIMITS.annotations),
    });
  }

  get canUndo(): boolean { return this.#annotationHistoryIndex > 0; }
  get canRedo(): boolean { return this.#annotationHistoryIndex < this.#annotationHistory.length; }

  resetHistory(): void {
    this.#annotationHistory = [];
    this.#annotationHistoryIndex = 0;
    if (this.#leftOut === 'creation') this.#leftOut = undefined;
  }

  deleteAnnotation(id: string): boolean {
    const annotation = this.#items.find((candidate) => candidate.id === id);
    return annotation ? this.requestAnnotation({ action: 'delete', annotation }, 'user') : false;
  }

  undo(): boolean {
    const operation = this.#annotationHistory[this.#annotationHistoryIndex - 1];
    return operation ? this.requestAnnotation(inverseOperation(operation), 'undo', undefined, operation) : false;
  }

  redo(): boolean {
    const operation = this.#annotationHistory[this.#annotationHistoryIndex];
    return operation ? this.requestAnnotation(operation, 'redo', undefined, operation) : false;
  }

  requestAnnotation(
    operation: PdfAnnotationOperation,
    source: LyraPdfAnnotationRequestSource,
    image?: string,
    step?: PdfAnnotationOperation,
  ): boolean {
    let committed = false;
    const initial = this.hooks.sourceIdentity();
    const sameSource = (): boolean => {
      const current = this.hooks.sourceIdentity();
      return initial.source === current.source
        && initial.workerSrc === current.workerSrc
        && initial.cMapUrl === current.cMapUrl
        && initial.standardFontDataUrl === current.standardFontDataUrl;
    };
    const commit = (): void => {
      if (sameSource()) committed = this.#commitAnnotation(operation, source, sameSource, step);
    };
    const guard = this.#annotationGuard;
    switch (operation.action) {
      case 'create':
        requestThenCommit({
          requestDetail: Object.freeze(image
            ? { annotation: operation.annotation, source, image }
            : { annotation: operation.annotation, source }),
          emitRequest: (detail, init: { cancelable: true }) => this.hooks.emitRequest('lr-annotation-create-request', detail, init),
          commit,
          guard,
        });
        break;
      case 'update':
        requestThenCommit({
          requestDetail: Object.freeze({ annotation: operation.annotation, previous: operation.previous, source }),
          emitRequest: (detail, init: { cancelable: true }) => this.hooks.emitRequest('lr-annotation-update-request', detail, init),
          commit,
          guard,
        });
        break;
      case 'delete':
        requestThenCommit({
          requestDetail: Object.freeze({ annotation: operation.annotation, source }),
          emitRequest: (detail, init: { cancelable: true }) => this.hooks.emitRequest('lr-annotation-delete-request', detail, init),
          commit,
          guard,
        });
        break;
    }
    return committed;
  }

  /** `step` is the history entry that an undo or redo replays. */
  #commitAnnotation(
    operation: PdfAnnotationOperation,
    source: LyraPdfAnnotationRequestSource,
    sameSource: () => boolean,
    step?: PdfAnnotationOperation,
  ): boolean {
    // A request listener can make changes of its own, which move this step or already replay it.
    const at = step ? this.#annotationHistory.indexOf(step) : -1;
    if (source === 'undo' ? at < 0 || at >= this.#annotationHistoryIndex
      : source === 'redo' && at >= 0 && at < this.#annotationHistoryIndex) return false;
    const current = this.#items;
    const index = current.findIndex((annotation) => annotation.id === operation.annotation.id);
    let next: readonly LyraPdfAnnotation[];
    if (operation.action === 'create') {
      if (index >= 0) return false;
      if (current.length >= PDF_ANNOTATION_LIMITS.annotations) {
        this.#leftOut ??= 'creation';
        this.host.requestUpdate();
        if (this.host.isConnected) this.hooks.announcePolite(this.#limitMessage());
        return false;
      }
      const inserted = [...current];
      inserted.splice(operation.index ?? current.length, 0, operation.annotation);
      next = Object.freeze(inserted);
    } else {
      if (index < 0) return false;
      next = operation.action === 'delete'
        ? Object.freeze(current.filter((_, at) => at !== index))
        : Object.freeze(current.map((annotation, at) => (at === index ? operation.annotation : annotation)));
    }
    this.#items = next;
    if (this.#leftOut === 'creation') this.#leftOut = undefined;
    this.#annotationsSource = next;
    this.host.requestUpdate('annotations', current);
    if (source === 'undo') {
      // Under newer changes the step leaves the history; as the newest one it can be redone.
      if (at < this.#annotationHistoryIndex - 1) this.#annotationHistory = this.#annotationHistory.filter((entry) => entry !== step);
      this.#annotationHistoryIndex -= 1;
    } else if (source === 'redo' && at === this.#annotationHistoryIndex) {
      this.#annotationHistoryIndex += 1;
    } else {
      const history = this.#annotationHistory.slice(0, this.#annotationHistoryIndex);
      history.push(operation.action === 'delete' ? { ...operation, index } : operation);
      this.#annotationHistory = history.slice(-PDF_ANNOTATION_LIMITS.history);
      this.#annotationHistoryIndex = this.#annotationHistory.length;
    }
    const clearsActive = operation.action === 'delete' && this.host.activeAnnotationId === operation.annotation.id;
    if (clearsActive) this.host.activeAnnotationId = null;
    this.hooks.emitChange(Object.freeze({
      annotations: next,
      action: operation.action,
      annotation: operation.annotation,
      source,
    }));
    if (!sameSource()) return true;
    if (clearsActive && this.host.activeAnnotationId === null) this.hooks.emitActivate(null);
    if (this.host.isConnected) {
      const key = source === 'undo' ? 'pdfViewerAnnotationUndone'
        : source === 'redo' ? 'pdfViewerAnnotationRedone'
          : operation.action === 'create' ? 'pdfViewerAnnotationAdded'
            : operation.action === 'delete' ? 'pdfViewerAnnotationRemoved' : 'pdfViewerAnnotationUpdated';
      this.hooks.announcePolite(this.hooks.localize(key));
    }
    this.hooks.refreshPageRows();
    return true;
  }
}
