import type {
  DocxBatchOptions, DocxBatchResult, DocxBatchStep, DocxCommandAvailability, DocxFontFamilies,
  DocxImageDescription, DocxImageDirection, DocxImageSource, DocxInsertImageOptions, DocxParagraphStyles,
  DocxResult, DocxRevision, DocxSaveReceipt, DocxSearchOptions, DocxSearchResults, DocxSelectionLease,
  DocxSerializationOptions, DocxSnapshot, DocxSource,
} from './core-types.js';
import type { DocxOutline, DocxDocumentInspection, DocxFragment, DocxFragmentRequest, DocxSelectionBlock } from './document-inspection-types.js';
import type { DocxEditPreviewResult } from './edit-preview.js';
import type { DocxAction, DocxReviewReport } from './review-types.js';

export type * from './core-types.js';
export type { DocxAction } from './review-types.js';

/** One document, explicit export and explicit persistence acknowledgement. */
export interface DocxSession {
  /** Cached immutable state; unchanged reads have the same identity. */
  snapshot(): Readonly<DocxSnapshot>;
  /** No initial callback. Read state before and after subscribing. */
  subscribe(listener: () => void): () => void;
  /** `signal` is an `AbortSignal` from any realm; a signal-like object is refused with `invalid-option`. */
  open(source: DocxSource, options?: { signal?: AbortSignal }): Promise<DocxResult<DocxRevision>>;
  /** Table availability is advisory and pure; execute verifies canonical topology and bounds. */
  can(command: DocxAction): DocxCommandAvailability;
  /** Cached caret availability; insertion separately qualifies the current package. */
  canInsertImage(): DocxCommandAvailability;
  /** Cached selected-image availability; replacement preserves its size and description. */
  canReplaceImage(): DocxCommandAvailability;
  /** Replace the original selected image with owned raster bytes in one undoable edit. */
  replaceImage(bytes: Uint8Array, options?: DocxInsertImageOptions): Promise<DocxResult<DocxRevision>>;
  /** Insert one owned raster at the original caret; success identifies its committed revision. */
  insertImage(source: DocxImageSource, options?: DocxInsertImageOptions): Promise<DocxResult<DocxRevision>>;
  retainSelection(): DocxResult<DocxSelectionLease>;
  /** Prepare required document features, then commit at the captured revision and selection. */
  execute(command: DocxAction, options?: {
    expectedRevision?: DocxRevision;
    selection?: DocxSelectionLease;
  }): Promise<DocxResult<DocxRevision>>;
  /** On-demand document paragraph styles; at most 256 copied entries. */
  paragraphStyles(): DocxResult<DocxParagraphStyles>;
  /** Pure bounded cached metadata; pending native input returns busy without settlement. */
  imageDescription(): DocxResult<Readonly<DocxImageDescription>>;
  /** Select an eligible existing body image in document order, wrapping at each end. */
  selectImage(direction: DocxImageDirection): DocxResult<void>;
  /** On-demand font choices; at most 128 entries, without downloading fonts. */
  fontFamilies(): DocxResult<DocxFontFamilies>;
  /** Bounded body headings; identifiers expire after a new outline query or content edit. */
  outline(): DocxResult<DocxOutline>;
  /** Locate the semantic selection head among the top-level body blocks at the current revision. */
  selectionBlock(options?: { expectedRevision?: DocxRevision }): DocxResult<DocxSelectionBlock>;
  /** Bounded body diagnostics, with opaque revision-scoped navigation identifiers. */
  inspectDocument(): DocxResult<DocxDocumentInspection>;
  selectOutlineItem(id: string, options?: { expectedRevision?: DocxRevision }): DocxResult<void>;
  /**
   * A bounded slice of top-level body blocks, read without copying the rest of the document.
   * A paragraph id stays valid until the next content edit; at most 4,096 are retained per revision.
   */
  readFragment(request?: DocxFragmentRequest): DocxResult<DocxFragment>;
  /** Move the caret to the start of a current fragment paragraph without editing. */
  selectFragmentBlock(id: string, options?: { expectedRevision?: DocxRevision }): DocxResult<void>;
  /**
   * Apply 1–32 formatting steps in order as one change: all succeed with one new revision and, normally,
   * one undo step, or none apply. A body move occupies its own batch. Input is suspended while the batch runs; a step the engine refuses
   * reverts the earlier steps and is reported by index.
   */
  applyEdits(steps: readonly DocxBatchStep[], options: DocxBatchOptions): Promise<DocxBatchResult>;
  /**
   * Dry-run validation and structured before/after diff preview for an edit batch at an expected
   * revision without mutating the live document, selection, dirty state or undo history.
   */
  previewEdits(steps: readonly DocxBatchStep[], options: DocxBatchOptions): DocxEditPreviewResult;
  selectDiagnostic(id: string, options?: { expectedRevision?: DocxRevision }): DocxResult<void>;
  /** Copied comments and tracked changes; reading never saves or settles pending input. */
  review(): DocxResult<DocxReviewReport>;
  selectReviewItem(id: string, options?: { expectedRevision?: DocxRevision }): DocxResult<void>;
  /** Literal search, 1–256 code units. A new search invalidates previous match ids. */
  find(query: string, options?: DocxSearchOptions): DocxResult<DocxSearchResults>;
  /** Read-only navigation does not dirty the document. Foreign, forged or invalidated ids return stale-search. */
  selectMatch(id: string, options?: { expectedRevision?: DocxRevision }): DocxResult<void>;
  /** One undoable replacement, at most 4096 code units of XML 1.0 text. Empty text deletes the match. */
  replaceMatch(id: string, text: string, options?: { expectedRevision?: DocxRevision }): DocxResult<DocxRevision>;
  focus(): DocxResult<void>;
  save(options?: DocxSerializationOptions): Promise<DocxResult<DocxSaveReceipt>>;
  /** Export caller-owned DOCX bytes and preserve the current save receipt. */
  exportBytes(options?: DocxSerializationOptions): Promise<DocxResult<Uint8Array>>;
  /** Only the latest genuine receipt at the current revision can clear dirty. */
  acknowledgeSaved(receipt: DocxSaveReceipt): DocxResult<void>;
  destroy(): void;
}
