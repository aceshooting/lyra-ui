import type { DocxEngineOutlineReport, DocxEngineInspectionReport, DocxEngineFragmentReport, DocxEngineFragmentRequest } from './eigenpal-document-inspection.js';
import type { EigenpalReviewReport } from './eigenpal-review.js';
import type { DocxReviewAction } from './review-types.js';
import type { DocxChartPlacement } from './eigenpal-charts.js';
import type { DocxEditPreviewResult, PreviewPlanStep } from './edit-preview.js';
import type {
  DocxAction, DocxBatchEdit, DocxCommandAvailability, DocxRefusalCode, DocxResult, DocxRevision, DocxSelection,
  DocxSource, DocxFormatting, DocxParagraphStyles, DocxFontFamilies, DocxTableContext, DocxImageContext, DocxImageDescription, DocxImageDirection
} from './types.js';
import type { OwnedDocxImageInput, OwnedDocxImageReplacement } from './image-insertion-input.js';

export type DocxEngineImageInsertion = DocxEngineImageOperation<OwnedDocxImageInput>;
export type DocxEngineImageReplacement = DocxEngineImageOperation<OwnedDocxImageReplacement>;
export interface DocxEngineImageOperation<T> {
  validate(retainedSelection?: object): DocxResult<void>;
  execute(source: T, operation: {
    readonly retainedSelection?: object;
    readonly signal: AbortSignal;
    validateOriginal(): DocxResult<void>;
    armCommit(): DocxResult<void>;
  }): Promise<DocxResult<void>>;
  release(): void;
}

/** Internal ownership seam; no browser validation is implemented here. */
export interface DocxMountOwnership {
  /** Callback-free ownership check for a synchronous commit guard. */
  check?(): boolean;
  /** Must detect removal/adoption, including transient remove/reinsert. */
  valid(): boolean;
  /** Release observer and exclusive mount claim, idempotently. */
  release(): void;
}
export type DocxEngineEvent = 'change' | 'user-selection' | 'focus-selection' | 'composition' | 'state' | 'content-left-out';
interface DocxEngineState {
  readonly selection: DocxSelection['kind'];
  readonly composing: boolean;
  readonly table?: Readonly<DocxTableContext> | null;
  readonly image?: Readonly<DocxImageContext> | null;
  readonly imageReady?: boolean;
  readonly formatting: Readonly<DocxFormatting>;
}
/** Private search addresses never cross the public session boundary. */
interface DocxEngineMatch {
  readonly token: object;
  readonly text: string;
  readonly before: string;
  readonly after: string;
}
export interface DocxEngineSearchOptions {
  readonly matchCase: boolean;
  readonly wholeWord: boolean;
  readonly limit: number;
}
/** `rolledBack` reports that steps were written and then verifiably reverted. */
export type DocxEngineBatchResult =
  | Readonly<{ ok: true }>
  | Readonly<{ ok: false; code: DocxRefusalCode; step: number | null; rolledBack: boolean }>;
export type DocxTableLabels = Readonly<{ insertRowBelow: string; insertColumnRight: string }>;
/** DOCX-specific engine seam. An implementation must qualify these guarantees. */
export interface DocxEnginePort {
  /** Capture immutable native intent before caller reflection or notifications. */
  beginImageInsertion?(): DocxResult<DocxEngineImageInsertion>;
  /** Capture the original selected image before caller reflection or notifications. */
  beginImageReplacement?(): DocxResult<DocxEngineImageReplacement>;
  inspect(): DocxEngineState;
  /** Presentation only; must not lay out, flush input or mutate the document. */
  refreshTableLabels?(labels: DocxTableLabels): boolean;
  /** Presentation only: body charts with cached series, read once per package revision. */
  charts?(): readonly DocxChartPlacement[];
  /** Presentation only: page zoom as a factor (0.25–4) or the bounded page-width fit. */
  setZoom?(zoom: number | 'fit'): boolean;
  /** Whether the document itself holds anything to lose, painted or not. */
  hasContent?(): boolean;
  /** Current direct body paragraph identities keyed to readFragment block indexes. */
  paragraphIndexes?(): ReadonlyMap<string, number> | null;
  /** Presentation only: the painted node of the selected supported image, for pointer chrome. */
  selectedImageElement?(): HTMLElement | null;
  /** A change event is one committed document change, never initial loading. */
  subscribe(listener: (event: DocxEngineEvent) => void): () => void;
  can(command: DocxAction): DocxCommandAvailability;
  execute(command: DocxAction, retainedSelection?: object, validateSettled?: () => DocxResult<void>): Promise<DocxResult<void>> | DocxResult<void>;
  outline?(): DocxResult<DocxEngineOutlineReport>;
  /** Top-level body ordinal of the semantic selection head without settling native input. */
  selectionBlock?(): DocxResult<number | null>;
  inspectDocument?(): DocxResult<DocxEngineInspectionReport>;
  selectDocumentTarget?(token: object): DocxResult<void>;
  /** Bounded body block slice; paragraph tokens share the outline/diagnostic navigation store. */
  fragment?(request: DocxEngineFragmentRequest): DocxResult<DocxEngineFragmentReport>;
  /**
   * Apply validated steps in order. Every await happens before `arm()`, which must succeed immediately
   * before the first write; the writes then run synchronously. Resolve only after all steps committed,
   * or after every written step was reverted and the package verified unchanged. A revert that cannot
   * be verified must fault the engine and resolve `engine-failed`.
   */
  executeBatch?(steps: readonly Readonly<{ edit: DocxBatchEdit; target?: object }>[],
    control: { validate(): DocxResult<void>; arm(): DocxResult<void> }): Promise<DocxEngineBatchResult>;
  /** Dry-run preview of validated batch steps without mutating the document, selection or history. */
  previewBatch?(revision: DocxRevision, steps: readonly PreviewPlanStep[]): DocxEditPreviewResult;
  review?(): DocxResult<EigenpalReviewReport>;
  selectReviewItem?(token: object): DocxResult<void>;
  canReview?(action: DocxReviewAction, token?: object): DocxCommandAvailability;
  executeReview?(action: DocxReviewAction, token: object | undefined,
    retainedSelection?: object, validateSettled?: () => DocxResult<void>): Promise<DocxResult<void>> | DocxResult<void>;
  selectImage?(direction: DocxImageDirection): DocxResult<void>;
  imageDescription?(): DocxResult<Readonly<DocxImageDescription>>;
  paragraphStyles(): DocxParagraphStyles;
  fontFamilies(): DocxFontFamilies;
  /** Refuses `busy` while native input has not settled into the document. */
  find(query: string, options: DocxEngineSearchOptions): { readonly matches: readonly DocxEngineMatch[]; readonly truncated: boolean } |
    Readonly<{ ok: false; code: DocxRefusalCode }>;
  selectMatch(token: object): DocxResult<void>;
  replaceMatch(token: object, text: string): DocxResult<void>;
  focus(): void;
  retainSelection(): object;
  releaseSelection(token: object): void;
  /**
   * Export one coherent committed snapshot. Resolve/reject only after the input
   * suspension or transaction barrier is released, including after cancellation.
   * A revision check alone cannot supply this guarantee.
   */
  save(signal: AbortSignal): Promise<Uint8Array>;
  /** Input that was accepted but has not reached the document yet; settles without a rejection. */
  pendingInput?(): Promise<void> | null;
  /** Whether accepted input could not be put into the document since the last call. */
  takeLostInput?(): boolean;
  /** Terminal, releases engine-owned resources even if the facade is retained. */
  destroy(): void;
}
export interface DocxSessionPort {
  /** Validates empty, connected same-document light DOM and exclusive ownership. */
  claimMount(mount: HTMLElement, lost: () => void): DocxResult<DocxMountOwnership>;
  /**
   * Resolves only after parsing, attach, initial selection/capabilities and layout.
   * On rejection, clean all partially allocated resources. A late successful
   * result remains destroyable after abort, and is never attached by the facade.
   * Native editing must not start before the caller subscribes to this handle.
   */
  open(source: DocxSource, options: { readOnly: boolean; signal: AbortSignal }): Promise<DocxResult<DocxEnginePort>>;
  /** Isolated notification-fault diagnostic, with no document/error payload. */
  subscriberFailed?(): void;
}
