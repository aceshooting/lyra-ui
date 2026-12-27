import { html, nothing, type ReactiveController, type TemplateResult } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import { live } from 'lit/directives/live.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { cancelDeferredFocusReturn, scheduleDeferredFocusReturn } from '../../../internal/deferred-focus-return.js';
import { isElementNode, isHtmlElement } from '../../../internal/dom-guards.js';
import { historyShortcut } from '../../../internal/history-shortcut.js';
import { keyEventOwnedByInnerControl } from '../../../internal/hotkey.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { awaitLazyChildren, ensureLazyChildren, hasMissingLazyChildren } from '../../../internal/lazy-children.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { tag } from '../../../internal/prefix.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import {
  createPdfAnnotationId,
  isPdfAnnotationTool,
  PDF_ANNOTATION_LIMITS,
  snapshotPdfAnnotation,
  snapshotPdfAnnotations,
  type LyraPdfAnnotation,
  type LyraPdfAnnotationKind,
  type LyraPdfAnnotationTool,
  type LyraPdfPoint,
  type LyraPdfRect,
  type PdfPageGeometry,
} from './pdf-annotation-model.js';
import type { PdfDrawingController } from './pdf-annotation-runtime.js';
import type { PdfLoadState } from './pdf-page-renderer.js';

/** What produced an annotation request: a user gesture, `undo()` or `redo()`. */
export type LyraPdfAnnotationRequestSource = 'user' | 'undo' | 'redo';

/** Detail of the cancelable `lr-annotation-create-request`/`-update-request`/`-delete-request` requests. */
export interface LyraPdfAnnotationRequestDetail {
  /** The annotation to add, its replacement, or the annotation to remove. */
  readonly annotation: LyraPdfAnnotation;
  /** The annotation an update replaces. */
  readonly previous?: LyraPdfAnnotation | undefined;
  readonly source: LyraPdfAnnotationRequestSource;
  /** For a new signature: the pad's PNG data URL (black ink, transparent), for host-side export. */
  readonly image?: string | undefined;
}

/** Detail of `lr-annotation-change`: the complete frozen array after the committed change. */
export interface LyraPdfAnnotationChangeDetail {
  readonly annotations: readonly LyraPdfAnnotation[];
  readonly action: 'create' | 'update' | 'delete';
  readonly annotation: LyraPdfAnnotation;
  readonly source: LyraPdfAnnotationRequestSource;
}

type PdfAnnotationOperation =
  | { readonly action: 'create'; readonly index?: number; readonly annotation: LyraPdfAnnotation }
  | { readonly action: 'delete'; readonly index?: number; readonly annotation: LyraPdfAnnotation }
  | { readonly action: 'update'; readonly annotation: LyraPdfAnnotation; readonly previous: LyraPdfAnnotation };

export type PdfAnnotationRuntime = typeof import('./pdf-annotation-runtime.js');

export type PdfCommentEditorState =
  | { readonly page: number; readonly point: LyraPdfPoint }
  | { readonly id: string };

export interface PdfSignatureRequestState {
  readonly page: number;
  readonly rect: LyraPdfRect;
  readonly field?: string | undefined;
  readonly opener: HTMLElement | null;
  readonly mode: 'annotate' | 'forms';
  open: boolean;
}

const PDF_SIGNATURE_CHILDREN = {
  dialog: () => import('../../lr-dialog.js'),
  'signature-pad': () => import('../../lr-signature-pad.js'),
};

export const PDF_ANNOTATION_TOOLS: readonly LyraPdfAnnotationTool[] = [
  'select',
  'highlight',
  'ink',
  'rect',
  'note',
  'signature',
];

const ANNOTATION_KIND_KEYS = {
  highlight: 'pdfViewerAnnotationHighlight',
  ink: 'pdfViewerAnnotationInk',
  rect: 'pdfViewerAnnotationRect',
  note: 'pdfViewerAnnotationNote',
  signature: 'pdfViewerAnnotationSignature',
} as const;

const EMPTY_PAGE_ANNOTATIONS: readonly LyraPdfAnnotation[] = Object.freeze([]);

function inverseOperation(operation: PdfAnnotationOperation): PdfAnnotationOperation {
  switch (operation.action) {
    case 'create': return { action: 'delete', annotation: operation.annotation };
    case 'delete': return { action: 'create', index: operation.index, annotation: operation.annotation };
    case 'update': return { action: 'update', annotation: operation.previous, previous: operation.annotation };
  }
}

export interface PdfAnnotationsHost extends HTMLElement {
  readonly annotate: boolean;
  annotationTool: LyraPdfAnnotationTool;
  activeAnnotationId: string | null;
  readonly forms: boolean;
  readonly strings?: LyraLocaleStrings;
  readonly updateComplete: Promise<boolean>;
  readonly renderRoot: HTMLElement | DocumentFragment;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
  addController(controller: ReactiveController): void;
}

export interface PdfAnnotationsHooks {
  readonly locale: () => string;
  readonly direction: () => 'ltr' | 'rtl';
  readonly localize: (key: string, fallback?: string, values?: Record<string, string | number>) => string;
  readonly loadState: () => PdfLoadState;
  readonly currentDocument: () => Extract<PdfLoadState, { kind: 'ready' }> | undefined;
  readonly sourceIdentity: () => {
    source: Blob | ArrayBuffer | string;
    workerSrc: string;
    cMapUrl: string;
    standardFontDataUrl: string;
  };
  readonly pageGeometries: () => ReadonlyMap<number, PdfPageGeometry>;
  readonly textLayerContainers: () => ReadonlyMap<number, HTMLElement>;
  readonly loadRuntime: () => Promise<PdfAnnotationRuntime>;
  readonly refreshPageRows: () => void;
  readonly rerenderMountedPages: () => void;
  readonly announcePolite: (message: string) => void;
  readonly emitRequest: (
    event: 'lr-annotation-create-request' | 'lr-annotation-update-request' | 'lr-annotation-delete-request',
    detail: LyraPdfAnnotationRequestDetail,
    init: { cancelable: true },
  ) => CustomEvent<LyraPdfAnnotationRequestDetail>;
  readonly emitChange: (detail: LyraPdfAnnotationChangeDetail) => void;
  readonly emitActivate: (annotationId: string | null) => void;
}

/** Owns PDF annotation data, undo/redo history, comment editor, signature dialog, drawing runtime,
 *  and per-page annotation rendering. */
export class PdfAnnotationsController implements ReactiveController {
  #_annotations: readonly LyraPdfAnnotation[] = Object.freeze([]);
  #annotationsSource: unknown = this.#_annotations;
  #annotationsByPageSource?: readonly LyraPdfAnnotation[];
  #annotationsByPage?: Map<number, readonly LyraPdfAnnotation[]>;
  #annotationsDropped = 0;
  #annotationsMounted = false;
  readonly #annotationGuard = new VetoWriteGuard();

  runtimeState: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
  #annotationRuntime?: PdfAnnotationRuntime;
  drawingController?: PdfDrawingController;
  #annotationHistory: PdfAnnotationOperation[] = [];
  #annotationHistoryIndex = 0;

  #commentEditor?: PdfCommentEditorState;
  #commentDraft = '';
  commentOpener: HTMLElement | null = null;
  #commentEditorGeneration = 0;

  #signatureRequest?: PdfSignatureRequestState;
  #signatureDrawn = false;
  #signatureSession = 0;

  #annotationToolbarStop = 0;
  #focusedAnnotationId: string | null = null;
  lastTextSelection?: Range;

  constructor(
    private readonly host: PdfAnnotationsHost,
    private readonly hooks: PdfAnnotationsHooks,
  ) {
    host.addController(this);
  }

  hostConnected(): void {}

  syncInitialState(initial: {
    readonly annotations: readonly LyraPdfAnnotation[];
    readonly source: unknown;
    readonly dropped: number;
    readonly mounted: boolean;
    readonly lastTextSelection?: Range | undefined;
    readonly commentEditor?: PdfCommentEditorState | undefined;
    readonly commentOpener: HTMLElement | null;
    readonly signatureRequest?: PdfSignatureRequestState | undefined;
    readonly signatureDrawn: boolean;
  }): void {
    this.#_annotations = initial.annotations;
    this.#annotationsSource = initial.source;
    this.#annotationsDropped = initial.dropped;
    this.#annotationsMounted = initial.mounted;
    this.lastTextSelection = initial.lastTextSelection;
    const editor = initial.commentEditor;
    this.#commentEditor = editor;
    this.#commentDraft = editor && 'id' in editor
      ? initial.annotations.find((annotation) => annotation.id === editor.id)?.text ?? ''
      : '';
    this.commentOpener = initial.commentOpener;
    this.#signatureRequest = initial.signatureRequest;
    this.#signatureDrawn = initial.signatureDrawn;
    if (this.host.activeAnnotationId !== null) this.#focusedAnnotationId = this.host.activeAnnotationId;
  }

  get runtime(): PdfAnnotationRuntime | undefined {
    return this.#annotationRuntime;
  }

  get annotations(): readonly LyraPdfAnnotation[] {
    return this.#_annotations;
  }

  set annotations(value: readonly LyraPdfAnnotation[]) {
    markVetoGuardWrite(this.#annotationGuard);
    if (value === this.#_annotations || value === this.#annotationsSource) return;
    const previous = this.#_annotations;
    const snapshot = snapshotPdfAnnotations(value);
    this.#annotationsSource = value;
    this.#_annotations = snapshot.annotations;
    this.#annotationsDropped = snapshot.dropped;
    this.#annotationHistory = [];
    this.#annotationHistoryIndex = 0;
    this.host.requestUpdate('annotations', previous);
  }

  get commentEditor(): PdfCommentEditorState | undefined {
    return this.#commentEditor;
  }

  set commentEditor(value: PdfCommentEditorState | undefined) {
    if (this.#commentEditor === value) return;
    this.#commentEditor = value;
    this.#commentDraft = value && 'id' in value
      ? this.#_annotations.find((annotation) => annotation.id === value.id)?.text ?? ''
      : '';
    this.host.requestUpdate();
  }

  get signatureRequest(): PdfSignatureRequestState | undefined {
    return this.#signatureRequest;
  }

  set signatureRequest(value: PdfSignatureRequestState | undefined) {
    if (this.#signatureRequest === value) return;
    this.#signatureRequest = value;
    this.host.requestUpdate();
  }

  get signatureDrawn(): boolean {
    return this.#signatureDrawn;
  }

  set signatureDrawn(value: boolean) {
    if (this.#signatureDrawn === value) return;
    this.#signatureDrawn = value;
    this.host.requestUpdate();
  }

  get effectiveTool(): LyraPdfAnnotationTool {
    return this.host.annotate && isPdfAnnotationTool(this.host.annotationTool)
      ? this.host.annotationTool
      : 'select';
  }

  get drawingToolActive(): boolean {
    const tool = this.effectiveTool;
    return tool !== 'select' && tool !== 'highlight';
  }

  /** Lazily loads the drawing/form runtime when first needed. */
  ensureRuntime(): void {
    if (!(this.host.annotate || this.host.forms || this.#_annotations.length > 0)) return;
    if (this.runtimeState !== 'idle') return;
    this.runtimeState = 'loading';
    let attempt: Promise<PdfAnnotationRuntime>;
    try {
      attempt = Promise.resolve(this.hooks.loadRuntime());
    } catch (error) {
      attempt = Promise.reject(error);
    }
    void attempt.then((runtime) => {
      if (typeof runtime?.renderAnnotationLayer !== 'function' || typeof runtime.PdfDrawingController !== 'function') {
        throw new TypeError('Invalid annotation runtime.');
      }
      this.#annotationRuntime = runtime;
      this.drawingController = new runtime.PdfDrawingController({
        tool: () => (this.host.annotate ? this.effectiveTool : 'select'),
        geometry: (page) => (this.hooks.currentDocument() ? this.hooks.pageGeometries().get(page) : undefined),
        commitInk: (page, stroke) => this.#createAnnotation({ kind: 'ink', page, strokes: [stroke] }),
        commitRect: (page, rect) => this.#createAnnotation({ kind: 'rect', page, rect }),
        placeNote: (page, point) => this.openCommentEditor({ page, point }),
        placeSignature: (page, point) => this.openSignatureDialog(page, runtime.signatureRectAt(point), undefined),
      });
      this.runtimeState = 'ready';
      if (this.host.forms) this.hooks.rerenderMountedPages();
      this.host.requestUpdate();
      this.hooks.refreshPageRows();
    }).catch(() => {
      this.runtimeState = 'failed';
      this.host.requestUpdate();
      if (this.host.isConnected && (this.host.annotate || this.host.forms || this.#_annotations.length)) {
        this.hooks.announcePolite(this.hooks.localize('pdfViewerAnnotationsUnavailable'));
      }
    });
  }

  /** Default runtime loader so the dynamic import remains statically reachable from this render controller. */
  static loadDefaultRuntime(): Promise<PdfAnnotationRuntime> {
    return import('./pdf-annotation-runtime.js');
  }

  onWillUpdate(changed: Map<PropertyKey, unknown>): void {
    if (changed.has('activeAnnotationId') && this.host.activeAnnotationId !== null) {
      this.#focusedAnnotationId = this.host.activeAnnotationId;
    }
    if (changed.has('annotate') || changed.has('annotationTool') || changed.has('forms')) {
      this.drawingController?.reset();
      if (!this.host.annotate && this.#commentEditor) this.#closeCommentEditor();
      if (this.#signatureRequest && !this.host[this.#signatureRequest.mode]) this.cancelSignature();
      if (this.runtimeState === 'failed') this.runtimeState = 'idle';
    }
  }

  onUpdated(changed: Map<PropertyKey, unknown>): void {
    this.ensureRuntime();
    // Not on the mounting update: a page that renders with bad data must not speak on load.
    if (changed.has('annotations') && this.#annotationsDropped > 0 && this.host.isConnected && this.#annotationsMounted) {
      this.hooks.announcePolite(this.hooks.localize('pdfViewerAnnotationLimit', undefined, {
        count: getNumberFormat(this.hooks.locale()).format(PDF_ANNOTATION_LIMITS.annotations),
      }));
    }
    if (changed.has('annotations')) this.#annotationsDropped = 0;
    if (this.#signatureRequest) ensureLazyChildren(this.host, PDF_SIGNATURE_CHILDREN, true);
    this.#annotationsMounted = true;
  }

  awaitUpdateComplete(updated: Promise<boolean>): Promise<boolean> {
    return this.#signatureRequest ? awaitLazyChildren(this.host, updated) : updated;
  }

  disconnect(): void {
    // An in-progress stroke cannot survive losing its pointer capture and listeners.
    this.drawingController?.reset();
    // Through the setter, which renders: a viewer that is only moved keeps its dialog element.
    this.signatureRequest = undefined;
    this.#signatureDrawn = false;
    cancelDeferredFocusReturn(this.host);
  }

  resetDocumentState(): void {
    this.drawingController?.reset();
    this.#annotationHistory = [];
    this.#annotationHistoryIndex = 0;
    this.lastTextSelection = undefined;
    this.#commentEditor = undefined;
    this.#commentDraft = '';
    this.#closeSignatureRequest();
  }

  handleSelectionRange(range: Range): void {
    this.lastTextSelection = range.cloneRange();
    if (this.effectiveTool === 'highlight') this.#highlightRange(range, range.toString());
  }

  #annotationsOnPage(page: number): readonly LyraPdfAnnotation[] {
    if (this.#_annotations.length === 0) return EMPTY_PAGE_ANNOTATIONS;
    if (this.#annotationsByPageSource !== this.#_annotations) {
      const grouped = new Map<number, LyraPdfAnnotation[]>();
      for (const annotation of this.#_annotations) {
        const list = grouped.get(annotation.page);
        if (list) list.push(annotation);
        else grouped.set(annotation.page, [annotation]);
      }
      this.#annotationsByPage = grouped;
      this.#annotationsByPageSource = this.#_annotations;
    }
    return this.#annotationsByPage!.get(page) ?? EMPTY_PAGE_ANNOTATIONS;
  }

  #annotationKindLabel(kind: LyraPdfAnnotationKind): string {
    return this.hooks.localize(ANNOTATION_KIND_KEYS[kind]);
  }

  #createAnnotation(fields: Omit<LyraPdfAnnotation, 'id'>, image?: string): boolean {
    const annotation = snapshotPdfAnnotation({ ...fields, id: createPdfAnnotationId() });
    return annotation ? this.#requestAnnotation({ action: 'create', annotation }, 'user', image) : false;
  }

  deleteAnnotation(id: string): boolean {
    const annotation = this.#_annotations.find((candidate) => candidate.id === id);
    return annotation ? this.#requestAnnotation({ action: 'delete', annotation }, 'user') : false;
  }

  undo(): boolean {
    const operation = this.#annotationHistory[this.#annotationHistoryIndex - 1];
    return operation ? this.#requestAnnotation(inverseOperation(operation), 'undo') : false;
  }

  redo(): boolean {
    const operation = this.#annotationHistory[this.#annotationHistoryIndex];
    return operation ? this.#requestAnnotation(operation, 'redo') : false;
  }

  #requestAnnotation(
    operation: PdfAnnotationOperation,
    source: LyraPdfAnnotationRequestSource,
    image?: string,
  ): boolean {
    let committed = false;
    const initial = this.hooks.sourceIdentity();
    const commit = (): void => {
      const current = this.hooks.sourceIdentity();
      if (
        initial.source === current.source
        && initial.workerSrc === current.workerSrc
        && initial.cMapUrl === current.cMapUrl
        && initial.standardFontDataUrl === current.standardFontDataUrl
      ) {
        committed = this.#commitAnnotation(operation, source);
      }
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

  #commitAnnotation(operation: PdfAnnotationOperation, source: LyraPdfAnnotationRequestSource): boolean {
    const current = this.#_annotations;
    const index = current.findIndex((annotation) => annotation.id === operation.annotation.id);
    let next: readonly LyraPdfAnnotation[];
    if (operation.action === 'create') {
      if (index >= 0) return false;
      if (current.length >= PDF_ANNOTATION_LIMITS.annotations) {
        if (this.host.isConnected) {
          this.hooks.announcePolite(this.hooks.localize('pdfViewerAnnotationLimit', undefined, {
            count: getNumberFormat(this.hooks.locale()).format(PDF_ANNOTATION_LIMITS.annotations),
          }));
        }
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
    this.#_annotations = next;
    this.#annotationsSource = next;
    this.host.requestUpdate('annotations', current);
    if (source === 'user') {
      const history = this.#annotationHistory.slice(0, this.#annotationHistoryIndex);
      history.push(operation.action === 'delete' ? { ...operation, index } : operation);
      this.#annotationHistory = history.slice(-PDF_ANNOTATION_LIMITS.history);
      this.#annotationHistoryIndex = this.#annotationHistory.length;
    } else if (source === 'undo') {
      this.#annotationHistoryIndex = Math.max(0, this.#annotationHistoryIndex - 1);
    } else {
      this.#annotationHistoryIndex = Math.min(this.#annotationHistory.length, this.#annotationHistoryIndex + 1);
    }
    const clearsActive = operation.action === 'delete' && this.host.activeAnnotationId === operation.annotation.id;
    if (clearsActive) this.host.activeAnnotationId = null;
    this.hooks.emitChange(Object.freeze({
      annotations: next,
      action: operation.action,
      annotation: operation.annotation,
      source,
    }));
    if (clearsActive) this.hooks.emitActivate(null);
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

  #activateAnnotation(id: string | null): void {
    this.host.activeAnnotationId = id;
    if (id !== null) this.#focusedAnnotationId = id;
    this.hooks.emitActivate(id);
  }

  // highlight -----------------------------------------------------------------------------------------

  #highlightRange(range: Range, text: string): boolean {
    const runtime = this.#annotationRuntime;
    if (!runtime || range.collapsed) return false;
    const geometries = this.hooks.pageGeometries();
    const boxesByPage = runtime.selectionBoxes(range, this.hooks.textLayerContainers(), geometries);
    let created = false;
    for (const [page, boxes] of boxesByPage) {
      const geometry = geometries.get(page)!;
      if (this.#createAnnotation({
        kind: 'highlight',
        page,
        rects: runtime.viewportBoxesToPdfRects(geometry, boxes),
        text: text.trim(),
      })) created = true;
    }
    return created;
  }

  #highlightCurrentSelection = (): void => {
    const range = this.lastTextSelection;
    if (!range || range.collapsed || !this.#highlightRange(range, range.toString())) {
      this.hooks.announcePolite(this.hooks.localize('pdfViewerNoTextSelected'));
    }
  };

  // comments --------------------------------------------------------------------------------------------

  #commentEditorElement(): HTMLElement | null {
    return this.host.shadowRoot?.querySelector<HTMLElement>('[part="comment-editor"]') ?? null;
  }

  openCommentEditor(target: PdfCommentEditorState): void {
    if (!this.host.annotate || !this.hooks.currentDocument()) return;
    const active = activeFocusFromHost(this.host);
    const editor = this.#commentEditorElement();
    // Reopening from inside an open editor keeps the control that first opened it.
    if (!(editor && isElementNode(active) && composedContains(editor, active))) {
      this.commentOpener = isHtmlElement(active) ? active : null;
    }
    this.#commentDraft = 'id' in target
      ? this.#_annotations.find((annotation) => annotation.id === target.id)?.text ?? ''
      : '';
    this.#commentEditor = target;
    this.host.requestUpdate();
    const generation = ++this.#commentEditorGeneration;
    void this.host.updateComplete.then(() => {
      if (!this.host.isConnected || generation !== this.#commentEditorGeneration || !this.#commentEditor) return;
      this.host.shadowRoot?.querySelector<HTMLTextAreaElement>('[part="comment-editor"] textarea')?.focus();
    });
  }

  #closeCommentEditor(): void {
    const editor = this.#commentEditorElement();
    const active = activeFocusFromHost(this.host);
    const hadFocus = Boolean(editor && isElementNode(active) && composedContains(editor, active));
    this.#commentEditor = undefined;
    this.#commentDraft = '';
    this.host.requestUpdate();
    const opener = this.commentOpener;
    this.commentOpener = null;
    const generation = ++this.#commentEditorGeneration;
    if (!hadFocus) return;
    void this.host.updateComplete.then(() => {
      if (!this.host.isConnected || generation !== this.#commentEditorGeneration || this.#commentEditor) return;
      const now = activeFocusFromHost(this.host);
      if (now && now !== this.host.ownerDocument.body && !composedContains(this.host, now)) return;
      if (opener?.isConnected) opener.focus();
      else this.#focusAnnotationToolbar();
    });
  }

  #onCommentInput = (event: Event): void => {
    this.#commentDraft = (event.target as HTMLTextAreaElement).value;
  };

  #saveComment = (): void => {
    const editor = this.#commentEditor;
    const textarea = this.host.shadowRoot?.querySelector<HTMLTextAreaElement>('[part="comment-editor"] textarea');
    const value = textarea ? textarea.value : this.#commentDraft;
    if (!editor || !this.host.annotate || !this.hooks.currentDocument()) return;
    if ('id' in editor) {
      const previous = this.#_annotations.find((annotation) => annotation.id === editor.id);
      const annotation = previous && snapshotPdfAnnotation({ ...previous, text: value || undefined });
      if (previous && annotation) this.#requestAnnotation({ action: 'update', annotation, previous }, 'user');
    } else {
      this.#createAnnotation({ kind: 'note', page: editor.page, point: editor.point, text: value });
    }
    this.#closeCommentEditor();
  };

  #onCommentKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || shouldIgnoreNavigationKey(event)) return;
    event.preventDefault();
    this.#closeCommentEditor();
  };

  // signatures ------------------------------------------------------------------------------------------

  openSignatureDialog(
    page: number,
    rect: LyraPdfRect,
    field: string | undefined,
    opener?: HTMLElement | null,
  ): void {
    const mode = opener ? 'forms' : 'annotate';
    // A dialog without its code never opened: asking again starts over and loads it again.
    const shown = this.#signatureRequest?.open && !this.host.shadowRoot?.querySelector(`${tag('dialog')}:not(:defined)`);
    if (shown || !this.host[mode] || !this.hooks.currentDocument()) return;
    const active = opener ?? activeFocusFromHost(this.host);
    cancelDeferredFocusReturn(this.host);
    this.#signatureSession++;
    this.#signatureDrawn = false;
    this.#signatureRequest = {
      page,
      rect,
      field,
      mode,
      opener: isHtmlElement(active) ? active : null,
      open: true,
    };
    this.host.requestUpdate();
  }

  #onSignatureChange = (event: Event): void => {
    const pad = event.target as { strokes?: readonly unknown[] } | null;
    this.signatureDrawn = (pad?.strokes?.length ?? 0) > 0;
  };

  #placeSignature = (): void => {
    const request = this.#signatureRequest;
    const pad = this.host.shadowRoot?.querySelector(tag('signature-pad')) as {
      strokes?: readonly (readonly LyraPdfPoint[])[];
      value?: string;
    } | null;
    const strokes = pad?.strokes;
    if (!request?.open || !this.host[request.mode] || !this.hooks.currentDocument() || !strokes?.length) return;
    const image = typeof pad?.value === 'string' && pad.value.startsWith('data:image/png;base64,')
      ? pad.value
      : undefined;
    this.#createAnnotation(
      { kind: 'signature', page: request.page, rect: request.rect, strokes, field: request.field },
      image,
    );
    this.#closeSignatureRequest();
  };

  cancelSignature = (): void => {
    this.#closeSignatureRequest();
  };

  #closeSignatureRequest(): void {
    const request = this.#signatureRequest;
    if (!request?.open) return;
    const dialog = this.host.shadowRoot?.querySelector(tag('dialog')) as
      | (HTMLElement & { open?: boolean; hasUpdated?: boolean })
      | null;
    if (dialog?.hasUpdated && dialog.open) {
      this.#signatureRequest = { ...request, open: false };
      this.host.requestUpdate();
      return;
    }
    this.#signatureRequest = undefined;
    this.#signatureDrawn = false;
    this.host.requestUpdate();
  }

  #onSignatureDialogClose(event: Event, session: number): void {
    if (event.target !== event.currentTarget || session !== this.#signatureSession || !this.#signatureRequest?.open) return;
    this.#signatureRequest = { ...this.#signatureRequest, open: false };
    this.host.requestUpdate();
  }

  #onSignatureDialogAfterHide(event: Event, session: number): void {
    if (event.target !== event.currentTarget || session !== this.#signatureSession) return;
    const request = this.#signatureRequest;
    this.#signatureRequest = undefined;
    this.#signatureDrawn = false;
    this.host.requestUpdate();
    scheduleDeferredFocusReturn({
      host: this.host,
      candidates: () => [
        request?.opener,
        this.#annotationToolbarButtons()[0],
        this.host.shadowRoot?.querySelector<HTMLElement>('[part="base"]'),
      ],
      stranded: (active) => active === this.host
        || this.host.shadowRoot?.contains(active) === true
        || active === this.host.ownerDocument.body,
    });
  }

  // toolbar ---------------------------------------------------------------------------------------------

  #annotationToolbarButtons(): HTMLElement[] {
    return Array.from(this.host.renderRoot.querySelectorAll<HTMLElement>('[part~="annotation-tool"]'));
  }

  #focusAnnotationToolbar(): void {
    const buttons = this.#annotationToolbarButtons();
    (buttons[this.#annotationToolbarStop] ?? buttons[0] ?? this.host.shadowRoot?.querySelector<HTMLElement>('[part="base"]'))?.focus();
  }

  #onAnnotationToolbarKeydown = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event)) return;
    const buttons = this.#annotationToolbarButtons();
    const current = buttons.indexOf(event.target as HTMLElement);
    if (current < 0) return;
    const next = resolveListMove(event, {
      count: buttons.length,
      current,
      orientation: 'horizontal',
      direction: this.hooks.direction(),
    });
    if (next === null) return;
    event.preventDefault();
    this.#annotationToolbarStop = next;
    this.host.requestUpdate();
    buttons[next]?.focus();
  };

  #selectAnnotationTool(tool: LyraPdfAnnotationTool, index: number): void {
    this.#annotationToolbarStop = index;
    if (this.host.annotationTool !== tool) this.host.annotationTool = tool;
    else this.host.requestUpdate();
  }

  renderAnnotationToolbar(): TemplateResult | typeof nothing {
    if (this.hooks.loadState().kind !== 'ready') return nothing;
    if (this.runtimeState === 'failed' && (this.host.annotate || this.host.forms || this.#_annotations.length)) {
      return html`<p part="annotation-error">${this.hooks.localize('pdfViewerAnnotationsUnavailable')}</p>`;
    }
    if (!this.host.annotate) return nothing;
    const tool = this.effectiveTool;
    const active = this.host.activeAnnotationId === null
      ? undefined
      : this.#_annotations.find((annotation) => annotation.id === this.host.activeAnnotationId);
    const ready = this.runtimeState === 'ready';
    const items: { label: string; pressed?: boolean; disabled: boolean; run: () => void }[] =
      PDF_ANNOTATION_TOOLS.map((candidate, index) => ({
        label: candidate === 'select'
          ? this.hooks.localize('pdfViewerToolSelect')
          : this.#annotationKindLabel(candidate),
        pressed: candidate === tool,
        disabled: false,
        run: () => this.#selectAnnotationTool(candidate, index),
      }));
    items.push(
      { label: this.hooks.localize('pdfViewerHighlightSelection'), disabled: !ready, run: this.#highlightCurrentSelection },
      { label: this.hooks.localize('pdfViewerEditComment'), disabled: !active, run: () => this.openCommentEditor({ id: active!.id }) },
      { label: this.hooks.localize('pdfViewerDeleteAnnotation'), disabled: !active, run: () => this.deleteAnnotation(active!.id) },
      { label: this.hooks.localize('pdfViewerUndo'), disabled: this.#annotationHistoryIndex <= 0, run: () => { this.undo(); } },
      { label: this.hooks.localize('pdfViewerRedo'), disabled: this.#annotationHistoryIndex >= this.#annotationHistory.length, run: () => { this.redo(); } },
    );
    const stop = Math.min(this.#annotationToolbarStop, items.length - 1);
    return html`<div part="annotation-toolbar" role="toolbar" aria-label=${this.hooks.localize('pdfViewerAnnotationTools')} @keydown=${this.#onAnnotationToolbarKeydown}>${items.map((item, index) => html`<button
      type="button"
      part=${item.pressed ? 'annotation-tool annotation-tool-pressed' : 'annotation-tool'}
      tabindex=${index === stop ? 0 : -1}
      aria-pressed=${item.pressed === undefined ? nothing : item.pressed ? 'true' : 'false'}
      aria-disabled=${item.disabled ? 'true' : 'false'}
      @click=${() => {
        this.#annotationToolbarStop = index;
        this.host.requestUpdate();
        if (!item.disabled) item.run();
      }}
    >${item.label}</button>`)}</div>${this.#renderCommentEditor()}`;
  }

  #renderCommentEditor(): TemplateResult | typeof nothing {
    if (!this.#commentEditor) return nothing;
    return html`<div part="comment-editor">
      <label>${this.hooks.localize('pdfViewerComment')}<textarea maxlength=${PDF_ANNOTATION_LIMITS.text} .value=${live(this.#commentDraft)} @input=${this.#onCommentInput} @keydown=${this.#onCommentKeydown}></textarea></label>
      <button type="button" @click=${this.#saveComment}>${this.hooks.localize('pdfViewerSaveComment')}</button>
      <button type="button" @click=${() => this.#closeCommentEditor()}>${this.hooks.localize('cancel')}</button>
    </div>`;
  }

  renderSignatureDialog(): unknown {
    const request = this.#signatureRequest;
    if (!request) return nothing;
    const session = this.#signatureSession;
    return keyed(session, html`<lr-dialog ?open=${request.open} label=${this.hooks.localize('pdfViewerSignatureDialog')} with-footer
      .strings=${this.host.strings}
      @lr-close=${(event: Event) => this.#onSignatureDialogClose(event, session)}
      @lr-after-hide=${(event: Event) => this.#onSignatureDialogAfterHide(event, session)}>
      ${hasMissingLazyChildren(this.host)
        ? html`<p part="annotation-error">${this.hooks.localize('agentQuestionFormLoadFailed')}</p>`
        : nothing}
      <lr-signature-pad label=${this.hooks.localize('pdfViewerAnnotationSignature')} .strings=${this.host.strings} @lr-change=${this.#onSignatureChange}></lr-signature-pad>
      <div slot="footer" class="signature-actions">
        <button type="button" @click=${this.cancelSignature}>${this.hooks.localize('cancel')}</button>
        <button type="button" data-action="place-signature" aria-disabled=${this.#signatureDrawn ? 'false' : 'true'} @click=${this.#placeSignature}>${this.hooks.localize('pdfViewerPlaceSignature')}</button>
      </div>
    </lr-dialog>`);
  }

  onBaseKeydown = (event: KeyboardEvent): void => {
    const action = historyShortcut(event);
    if (!action || !this.host.annotate || this.#signatureRequest || this.#commentEditor) return;
    if (keyEventOwnedByInnerControl(event, { container: event.currentTarget as Element })) return;
    event.preventDefault();
    if (this.drawingController?.drawing) return;
    if (action === 'undo') this.undo();
    else this.redo();
  };

  // per-page annotation layer ---------------------------------------------------------------------------

  #deleteWithFocusRepair(annotation: LyraPdfAnnotation, target: HTMLElement): void {
    const siblings = Array.from(target.parentNode!.querySelectorAll<HTMLElement>('[part~="annotation"]'));
    const index = siblings.indexOf(target);
    const neighbour = (siblings[index + 1] ?? siblings[index - 1])?.dataset['annotationId'] ?? null;
    if (!this.deleteAnnotation(annotation.id)) return;
    this.#focusedAnnotationId = neighbour;
    const list = this.host.shadowRoot?.querySelector<LyraVirtualList>(tag('virtual-list'));
    void Promise.resolve(list?.updateComplete).then(() => {
      if (!this.host.isConnected) return;
      const active = activeFocusFromHost(this.host);
      if (active && active !== this.host.ownerDocument.body && !composedContains(this.host, active)) return;
      const next = neighbour === null
        ? undefined
        : Array.from(list?.shadowRoot?.querySelectorAll<HTMLElement>('[part~="annotation"]') ?? [])
          .find((candidate) => candidate.dataset['annotationId'] === neighbour);
      if (next) next.focus();
      else this.#focusAnnotationToolbar();
    });
  }

  #onAnnotationTargetKeydown = (annotation: LyraPdfAnnotation, event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event)) return;
    const target = event.currentTarget as HTMLElement;
    if ((event.key === 'Delete' || event.key === 'Backspace') && this.host.annotate) {
      event.preventDefault();
      this.#deleteWithFocusRepair(annotation, target);
      return;
    }
    if (event.key === 'Escape') {
      if (this.host.activeAnnotationId === null) return;
      event.preventDefault();
      this.#activateAnnotation(null);
      return;
    }
    const buttons = Array.from(target.parentNode!.querySelectorAll<HTMLElement>('[part~="annotation"]'));
    const next = resolveListMove(event, {
      count: buttons.length,
      current: buttons.indexOf(target),
      orientation: 'both',
      direction: this.hooks.direction(),
    });
    if (next === null) return;
    event.preventDefault();
    buttons[next]?.focus();
  };

  #onSurfaceKeydown = (event: KeyboardEvent): void => {
    this.drawingController?.keydown(event);
  };

  #onSurfaceFocus = (event: FocusEvent): void => {
    const surface = event.currentTarget as HTMLElement;
    this.drawingController?.showMarker(surface, surface.matches(':focus-visible'));
  };

  #onSurfaceBlur = (event: FocusEvent): void => {
    const surface = event.currentTarget as HTMLElement;
    this.drawingController?.showMarker(surface, false);
    this.drawingController?.cancelKeyboard(surface);
  };

  renderPageLayer(pageNumber: number): TemplateResult | typeof nothing {
    const runtime = this.#annotationRuntime;
    const geometry = this.hooks.pageGeometries().get(pageNumber);
    if (!runtime || !geometry) return nothing;
    const numberFormat = getNumberFormat(this.hooks.locale());
    const page = numberFormat.format(pageNumber);
    const annotations = this.#annotationsOnPage(pageNumber);
    const drawing = this.host.annotate && this.drawingToolActive && this.drawingController !== undefined;
    if (!annotations.length && !drawing) return nothing;
    const onPage = (id: string | null): boolean => id !== null && annotations.some((annotation) => annotation.id === id);
    const tabStopId = onPage(this.#focusedAnnotationId) ? this.#focusedAnnotationId
      : onPage(this.host.activeAnnotationId) ? this.host.activeAnnotationId : annotations[0]?.id ?? null;
    const controller = this.drawingController;
    return runtime.renderAnnotationLayer({
      page: pageNumber,
      geometry,
      annotations: annotations.map((annotation, index) => ({ annotation, ordinal: index + 1 })),
      activeId: this.host.activeAnnotationId,
      tabStopId,
      groupLabel: this.hooks.localize('pdfViewerAnnotationsOnPage', undefined, { page }),
      targetLabel: (annotation, ordinal) => this.hooks.localize('pdfViewerAnnotationName', undefined, {
        kind: this.#annotationKindLabel(annotation.kind),
        index: numberFormat.format(ordinal),
        page,
      }),
      onTargetClick: (annotation, event) => { if (event.detail <= 1) this.#activateAnnotation(annotation.id); },
      onTargetKeydown: this.#onAnnotationTargetKeydown,
      onTargetFocus: (annotation) => {
        if (this.#focusedAnnotationId === annotation.id) return;
        this.#focusedAnnotationId = annotation.id;
        this.hooks.refreshPageRows();
      },
      surface: drawing && controller ? {
        label: this.hooks.localize('pdfViewerDrawingSurface', undefined, { page }),
        description: this.hooks.localize('pdfViewerDrawingInstructions'),
        onPointerDown: controller.down,
        onKeydown: this.#onSurfaceKeydown,
        onFocus: this.#onSurfaceFocus,
        onBlur: this.#onSurfaceBlur,
      } : undefined,
    });
  }

  activateAnnotationAt(pageNumber: number, canvas: HTMLCanvasElement, event: MouseEvent): boolean {
    const runtime = this.#annotationRuntime;
    const geometry = this.hooks.pageGeometries().get(pageNumber);
    const annotations = this.#annotationsOnPage(pageNumber);
    if (!runtime || !geometry || !annotations.length || event.detail > 1) return false;
    const box = canvas.getBoundingClientRect();
    if (!(box.width > 0 && box.height > 0)) return false;
    const hit = runtime.hitTestAnnotations(geometry, annotations, [
      (event.clientX - box.left) * geometry.width / box.width,
      (event.clientY - box.top) * geometry.height / box.height,
    ]);
    if (!hit) return false;
    this.#activateAnnotation(hit.id);
    return true;
  }
}
