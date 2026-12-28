import { installServerControlSupport } from '../../../internal/server-control-gate.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { readOwnArrayLength, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { BUILDER_CHILD_EVENTS, containShadowChildEvents } from '../../../internal/child-event-containment.js';
import { awaitLazyChildren } from '../../../internal/lazy-children.js';
import { LazyPartFailures } from '../../../internal/lazy-part-failures.js';
import { needsLocalizedNumberField } from '../../../internal/native-number-locale.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { live } from 'lit/directives/live.js';
import { booleanProperty, liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { isDenseSize, requiredSizeConverter, type LyraSize } from '../../../internal/variants.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { blankNumberConverter, literalSetConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { finiteRange } from '../../../internal/numbers.js';
import { safeMediaSrcFor } from '../../../internal/safe-url.js';
import { OwnerAnimationFrameWaiter } from '../../../internal/owner-animation-frame.js';
import { defaultEditorSettings, editorImageGeometry, renderEditorImage, normalizeEditorPreviewEdge, renderEditorComparison, releaseEditorCanvas,
  type EditorDividerPaint, type EditorSettings } from './image-editor-pixels.js';
import { snapshotEditorState, sameEditorState, type LyraImageEditorEditState } from './image-editor-state.js';
export type { LyraImageEditorAdjustments, LyraImageEditorEditState } from './image-editor-state.js';
import { EditorCropInteraction, type EditorCropRect } from './image-editor-crop.js';
import { attachEditorComparisonDrag } from './image-editor-comparison.js';
import { maxAnnotations, normalizeEditorTools, sameEditorAnnotations, snapshotEditorAnnotations, type EditorMarkup, type EditorMarkupPaint,
  type LyraImageEditorAnnotation, type LyraImageEditorAnnotationChangeDetail, type LyraImageEditorTool } from './image-editor-markup.js';
export type { LyraImageEditorAnnotation, LyraImageEditorAnnotationChangeDetail, LyraImageEditorTool } from './image-editor-markup.js';
import { EditorMarkupInteraction, editorHistoryShortcut } from './image-editor-markup-interaction.js';
import { readCanvasRgba, resolveCanvasColor, toRgbaString } from '../../../internal/canvas-color.js';
import { RovingToolbarController } from '../../../internal/roving-toolbar.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { styles } from './image-editor.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_imageComparerLabel, LYRA_DEFAULT_imageEditorAfter, LYRA_DEFAULT_imageEditorAnnotationCount, LYRA_DEFAULT_imageEditorAspect, LYRA_DEFAULT_imageEditorBefore, LYRA_DEFAULT_imageEditorContrast, LYRA_DEFAULT_imageEditorCropKeyboard, LYRA_DEFAULT_imageEditorCropScale, LYRA_DEFAULT_imageEditorCropX, LYRA_DEFAULT_imageEditorCropY, LYRA_DEFAULT_imageEditorCustom, LYRA_DEFAULT_imageEditorExport, LYRA_DEFAULT_imageEditorExportError, LYRA_DEFAULT_imageEditorExposure, LYRA_DEFAULT_imageEditorFlipX, LYRA_DEFAULT_imageEditorFlipY, LYRA_DEFAULT_imageEditorFree, LYRA_DEFAULT_imageEditorHighlights, LYRA_DEFAULT_imageEditorLabel, LYRA_DEFAULT_imageEditorMarkupKeyboard, LYRA_DEFAULT_imageEditorMarkupTools, LYRA_DEFAULT_imageEditorMonochrome, LYRA_DEFAULT_imageEditorOriginal, LYRA_DEFAULT_imageEditorPreset, LYRA_DEFAULT_imageEditorRedo, LYRA_DEFAULT_imageEditorSaturation, LYRA_DEFAULT_imageEditorShadows, LYRA_DEFAULT_imageEditorStraighten, LYRA_DEFAULT_imageEditorTint, LYRA_DEFAULT_imageEditorToolArrow, LYRA_DEFAULT_imageEditorToolArrowDescription, LYRA_DEFAULT_imageEditorToolPen, LYRA_DEFAULT_imageEditorToolPenDescription, LYRA_DEFAULT_imageEditorToolRect, LYRA_DEFAULT_imageEditorToolRectDescription, LYRA_DEFAULT_imageEditorToolRedact, LYRA_DEFAULT_imageEditorToolRedactDescription, LYRA_DEFAULT_imageEditorUndo, LYRA_DEFAULT_imageEditorVibrance, LYRA_DEFAULT_imageEditorVignette, LYRA_DEFAULT_imageEditorVivid, LYRA_DEFAULT_imageEditorWarmth, LYRA_DEFAULT_imageViewerFailedToLoad, LYRA_DEFAULT_imageViewerRotate } from '../../../internal/default-strings/media.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_documentPreviewTypeImage, LYRA_DEFAULT_loading, LYRA_DEFAULT_sentencePair, LYRA_DEFAULT_signaturePadDrawingLimit } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


const adjustmentLabels = {
  exposure: 'imageEditorExposure', contrast: 'imageEditorContrast', highlights: 'imageEditorHighlights',
  shadows: 'imageEditorShadows', saturation: 'imageEditorSaturation', vibrance: 'imageEditorVibrance',
  warmth: 'imageEditorWarmth', tint: 'imageEditorTint', vignette: 'imageEditorVignette',
} as const;
type Adjustment = keyof typeof adjustmentLabels;
type CropControl = 'cropScale' | 'cropX' | 'cropY';
/** A named color adjustment preset. Omitted adjustments return to their neutral value. */
export interface LyraImageEditorPreset {
  name: string;
  adjustments: Partial<Record<Adjustment, number>>;
}

export type LyraImageEditorBuiltinPreset = 'monochrome' | 'vivid';
const neutralEdit = snapshotEditorState(undefined);
const defaultLooks: readonly LyraImageEditorBuiltinPreset[] = Object.freeze(['monochrome', 'vivid']);
export type LyraImageEditorComparison = 'buttons' | 'split';
type ImageEditorLegacyDensity = 'default' | 'compact';
/** @deprecated Use {@linkcode LyraSize} with `size`. */
export type LyraImageEditorDensity = ImageEditorLegacyDensity;
/** A named built-in aspect mode or a positive [width, height] pair. */
export type LyraImageEditorCropRatio = 'original' | 'free' | readonly [number, number];
const defaultRatios: readonly LyraImageEditorCropRatio[] = Object.freeze([
  'original', ...([[1, 1], [4, 3], [3, 4], [16, 9], [9, 16]] as const).map(pair => Object.freeze(pair)), 'free',
]);
const comparisonMode = literalSetConverter(['buttons', 'split'], 'buttons');
const toolLabelKeys = {
  pen: 'imageEditorToolPen',
  rect: 'imageEditorToolRect',
  arrow: 'imageEditorToolArrow',
  redact: 'imageEditorToolRedact',
} as const satisfies Record<LyraImageEditorTool, string>;
const toolDescriptionKeys = {
  pen: 'imageEditorToolPenDescription',
  rect: 'imageEditorToolRectDescription',
  arrow: 'imageEditorToolArrowDescription',
  redact: 'imageEditorToolRedactDescription',
} as const satisfies Record<LyraImageEditorTool, string>;
const toolList = {
  // A removed attribute (null) normalizes to no tools, exactly like an empty one.
  fromAttribute: (value: string | null) => normalizeEditorTools(value),
  toAttribute: (value: readonly LyraImageEditorTool[]) => value.join(' '),
};
const noAnnotations: readonly LyraImageEditorAnnotation[] = Object.freeze([]);
const markupStroke = 'var(--lr-image-editor-markup-color, var(--lr-color-danger))';
const markupRedact = 'var(--lr-image-editor-redact-color, var(--lr-color-overlay-strong))';
const historyLimit = 100;
const densityMode = literalSetConverter(['default', 'compact'], 'default');
const choiceLimit = 32;
const noPresets: readonly LyraImageEditorPreset[] = Object.freeze([]);
const IMAGE_EDITOR_CHILD_EVENTS = Object.freeze([
  ...BUILDER_CHILD_EVENTS,
  'lr-change-request',
  'lr-input-settled',
  'beforeinput',
  'focus',
  'blur',
]);

/** Frozen copies of the first 32 entries that carry a nonempty, not yet used name and an adjustments
 *  object; only own finite numeric adjustments are kept, so accessors and malformed entries are skipped
 *  and a revoked proxy offers nothing. */
function snapshotPresets(value: unknown): readonly LyraImageEditorPreset[] {
  if (!isRuntimeArray(value)) return noPresets;
  const presets: LyraImageEditorPreset[] = [];
  const length = Math.min(readOwnArrayLength(value) ?? 0, choiceLimit);
  for (let index = 0; index < length; index++) {
    const entry = readOwnDataValue(value, index);
    if (entry === null || typeof entry !== 'object') continue;
    const name = readOwnDataValue(entry, 'name');
    const source = readOwnDataValue(entry, 'adjustments');
    if (typeof name !== 'string' || !name || source === null || typeof source !== 'object' ||
      presets.some(preset => preset.name === name)) continue;
    const adjustments: Partial<Record<Adjustment, number>> = {};
    for (const key of Object.keys(adjustmentLabels) as Adjustment[]) {
      const amount = readOwnDataValue(source, key);
      if (typeof amount === 'number' && Number.isFinite(amount)) adjustments[key] = amount;
    }
    presets.push(Object.freeze({ name, adjustments: Object.freeze(adjustments) }));
  }
  return Object.freeze(presets);
}

export interface LyraImageEditorEventMap {
  'lr-load': CustomEvent<null>;
  'lr-error': CustomEvent<null>;
  'lr-change': CustomEvent<{ readonly editState: LyraImageEditorEditState }>;
  'lr-export': CustomEvent<{ blob: Blob }>;
  'lr-annotation-change': CustomEvent<LyraImageEditorAnnotationChangeDetail>;
}

/**
 * Edits a photo locally and exports the edited crop at its original pixel density.
 * @customElement lr-image-editor
 * @event lr-load - The first preview bitmap for this source and canvas has been drawn, including when the canvas is hidden. Detail is null.
 * @event lr-error - The current nonempty preview source was blocked, failed to decode, or could not draw. Detail is null.
 * @event lr-change - An editing control or reset() changed the edit. Detail contains the immutable editState.
 * @csspart comparison-slider - Keyboard and pointer control for the split preview.
 * @event lr-export - The export button produced a PNG. The Blob is available in detail.blob.
 * @event lr-annotation-change - Drawing, undo, redo or reset() changed the markup. Detail contains the frozen annotations.
 * @cssprop --lr-image-editor-markup-color - Pen, rectangle and arrow colour. Defaults to the danger colour token.
 * @cssprop --lr-image-editor-redact-color - Redaction fill, always painted fully opaque. Defaults to the strong overlay token.
 * @csspart base - The editor and its controls.
 * @csspart preview - The preview canvas.
 * @csspart controls - The editing controls.
 * @csspart error - The notice that a part of the editor could not be loaded.
 * @status experimental
 * @since 33.3.0
 */
export class LyraImageEditor extends LyraElement<LyraImageEditorEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    documentPreviewEmpty: LYRA_DEFAULT_documentPreviewEmpty,
    documentPreviewTypeImage: LYRA_DEFAULT_documentPreviewTypeImage,
    imageComparerLabel: LYRA_DEFAULT_imageComparerLabel,
    imageEditorAfter: LYRA_DEFAULT_imageEditorAfter,
    imageEditorAnnotationCount: LYRA_DEFAULT_imageEditorAnnotationCount,
    imageEditorAspect: LYRA_DEFAULT_imageEditorAspect,
    imageEditorBefore: LYRA_DEFAULT_imageEditorBefore,
    imageEditorContrast: LYRA_DEFAULT_imageEditorContrast,
    imageEditorCropKeyboard: LYRA_DEFAULT_imageEditorCropKeyboard,
    imageEditorCropScale: LYRA_DEFAULT_imageEditorCropScale,
    imageEditorCropX: LYRA_DEFAULT_imageEditorCropX,
    imageEditorCropY: LYRA_DEFAULT_imageEditorCropY,
    imageEditorCustom: LYRA_DEFAULT_imageEditorCustom,
    imageEditorExport: LYRA_DEFAULT_imageEditorExport,
    imageEditorExportError: LYRA_DEFAULT_imageEditorExportError,
    imageEditorExposure: LYRA_DEFAULT_imageEditorExposure,
    imageEditorFlipX: LYRA_DEFAULT_imageEditorFlipX,
    imageEditorFlipY: LYRA_DEFAULT_imageEditorFlipY,
    imageEditorFree: LYRA_DEFAULT_imageEditorFree,
    imageEditorHighlights: LYRA_DEFAULT_imageEditorHighlights,
    imageEditorLabel: LYRA_DEFAULT_imageEditorLabel,
    imageEditorMarkupKeyboard: LYRA_DEFAULT_imageEditorMarkupKeyboard,
    imageEditorMarkupTools: LYRA_DEFAULT_imageEditorMarkupTools,
    imageEditorMonochrome: LYRA_DEFAULT_imageEditorMonochrome,
    imageEditorOriginal: LYRA_DEFAULT_imageEditorOriginal,
    imageEditorPreset: LYRA_DEFAULT_imageEditorPreset,
    imageEditorRedo: LYRA_DEFAULT_imageEditorRedo,
    imageEditorSaturation: LYRA_DEFAULT_imageEditorSaturation,
    imageEditorShadows: LYRA_DEFAULT_imageEditorShadows,
    imageEditorStraighten: LYRA_DEFAULT_imageEditorStraighten,
    imageEditorTint: LYRA_DEFAULT_imageEditorTint,
    imageEditorToolArrow: LYRA_DEFAULT_imageEditorToolArrow,
    imageEditorToolArrowDescription: LYRA_DEFAULT_imageEditorToolArrowDescription,
    imageEditorToolPen: LYRA_DEFAULT_imageEditorToolPen,
    imageEditorToolPenDescription: LYRA_DEFAULT_imageEditorToolPenDescription,
    imageEditorToolRect: LYRA_DEFAULT_imageEditorToolRect,
    imageEditorToolRectDescription: LYRA_DEFAULT_imageEditorToolRectDescription,
    imageEditorToolRedact: LYRA_DEFAULT_imageEditorToolRedact,
    imageEditorToolRedactDescription: LYRA_DEFAULT_imageEditorToolRedactDescription,
    imageEditorUndo: LYRA_DEFAULT_imageEditorUndo,
    imageEditorVibrance: LYRA_DEFAULT_imageEditorVibrance,
    imageEditorVignette: LYRA_DEFAULT_imageEditorVignette,
    imageEditorVivid: LYRA_DEFAULT_imageEditorVivid,
    imageEditorWarmth: LYRA_DEFAULT_imageEditorWarmth,
    imageViewerFailedToLoad: LYRA_DEFAULT_imageViewerFailedToLoad,
    imageViewerRotate: LYRA_DEFAULT_imageViewerRotate,
    loading: LYRA_DEFAULT_loading,
    sentencePair: LYRA_DEFAULT_sentencePair,
    signaturePadDrawingLimit: LYRA_DEFAULT_signaturePadDrawingLimit,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static {
    installServerControlSupport();
  }

  protected static override collectionSupport = eventCollectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-annotation-change',
  ]);

  protected static override readonly identityEventDetailProperties = Object.freeze({
    // Already the bounded, deeply frozen snapshot the annotations getter returns; keep that identity.
    'lr-annotation-change': Object.freeze(['annotations']),
  });

  static override styles = [LyraElement.styles, styles];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    density: [
      'size',
      (value: unknown): LyraSize => (value === 'compact' ? 's' : 'm'),
      (value: unknown): LyraImageEditorDensity => (isDenseSize(value as LyraSize | undefined) ? 'compact' : 'default'),
    ],
  };

  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    const root = super.createRenderRoot();
    containShadowChildEvents(root, IMAGE_EDITOR_CHILD_EVENTS);
    return root;
  }

  /** Image URL. Cross-origin sources must permit anonymous CORS access. */
  @property({ converter: declaredDefaultConverter('') }) src = '';
  /** Optional original image URL for the Export button and exportBlob(). A per-call source overrides this URL. */
  @property({ attribute: 'export-src', converter: declaredDefaultConverter('') }) exportSrc = '';
  private readyTargets = new WeakSet<HTMLCanvasElement>();
  private exportRequest?: { source: string; original: string };
  /** Accessible description of the image preview. Omitted uses the localized image-editor name; an
   *  explicit empty string marks the preview as decorative. */
  @property({ converter: optionalStringConverter }) alt: string | undefined;

  /** Application presets appended to the built-ins. Give each preset a unique, localized name.
   *  At most 32 entries are offered; entries without a nonempty name or an adjustments object, and
   *  repeated names, are ignored. */
  @property({ attribute: false }) presets: readonly LyraImageEditorPreset[] = [];
  private presetSource?: unknown;
  private presetChoices = noPresets;

  /** The validated application presets, re-read only when a new array is assigned. */
  private applicationPresets(): readonly LyraImageEditorPreset[] {
    if (this.presets !== this.presetSource) {
      this.presetSource = this.presets;
      this.presetChoices = snapshotPresets(this.presets);
    }
    return this.presetChoices;
  }
  /** Optional caller-owned canvas for the preview. Provide its accessible image role and name. */
  @property({ attribute: false }) previewCanvas?: HTMLCanvasElement | undefined;
  /** Maximum preview long edge in pixels. Defaults to 1024 and is bounded to 4096; exports use source resolution. */
  // numeric-guard-exempt: normalizeEditorPreviewEdge() bounds the integer to 1–4096 before allocating the preview.
  @property({ attribute: 'preview-max-edge', converter: blankNumberConverter(1024) }) previewMaxEdge = 1024;
  /** Compare using the original/edited buttons or a draggable split on a shared crop. */
  @property({ converter: comparisonMode })
  get comparison(): LyraImageEditorComparison { return this._comparison; }
  set comparison(value: LyraImageEditorComparison) { this._comparison = comparisonMode.normalize(value); }
  private _comparison: LyraImageEditorComparison = 'buttons';
  /** Control sizing tier. Dense tiers (`2xs`, `xs`, `s`, `small`) place each adjustment label, slider and precise value in one row. */
  @property({ reflect: true, converter: requiredSizeConverter })
  get size(): LyraSize { return this._size; }
  set size(value: LyraSize) {
    const normalized = requiredSizeConverter.normalizeReflected(this, 'size', value);
    const previous = this._size;
    if (previous === normalized) return;
    this._size = normalized;
    this.requestUpdate('size', previous);
  }
  private _size: LyraSize = 'm';
  /**
   * Compact density places each adjustment label, slider and precise value in one row.
   * @deprecated Use `size` (`size="s"` for compact, `size="m"` for default).
   */
  @property({ converter: densityMode })
  get density(): LyraImageEditorDensity { return this._density; }
  set density(value: LyraImageEditorDensity) {
    const normalized = densityMode.normalize(value);
    const previous = this._density;
    if (previous === normalized) return;
    this._density = normalized;
    this.requestUpdate('density', previous);
  }
  private _density: LyraImageEditorDensity = 'default';
  /** Hide Monochrome and Vivid in the preset selector. Original and application presets stay available. */
  @property({ type: Boolean, attribute: 'without-builtin-presets' }) withoutBuiltinPresets = false;
  /** Ordered built-in looks to show, in addition to Original. without-builtin-presets hides all these looks.
   *  Only the array's own entries are read (at most 32); an unreadable array restores both built-ins. */
  @property({ attribute: false })
  get builtinPresets(): readonly LyraImageEditorBuiltinPreset[] { return this._builtinPresets; }
  set builtinPresets(value: readonly LyraImageEditorBuiltinPreset[]) {
    const accepted: LyraImageEditorBuiltinPreset[] = [];
    // Caller data: read own data slots only, so a hostile proxy or a prototype index cannot
    // throw out of the setter or contribute a look the array never held.
    const length = isRuntimeArray(value) ? readOwnArrayLength(value) : undefined;
    const choices: readonly unknown[] = length === undefined ? defaultLooks : value;
    const count = Math.min(length ?? defaultLooks.length, 32);
    for (let index = 0; index < count; index++) {
      const look = length === undefined ? defaultLooks[index] : readOwnDataValue(choices, index);
      if ((look === 'monochrome' || look === 'vivid') && !accepted.includes(look)) accepted.push(look);
    }
    this._builtinPresets = Object.freeze(accepted);
  }
  private _builtinPresets = defaultLooks;
  /** Ordered crop menu choices. Supply 'original', 'free', or [width, height] pairs. At most 32 entries are displayed. */
  @property({ attribute: false }) cropRatios: readonly LyraImageEditorCropRatio[] = defaultRatios;
  /** Edit the crop on the full oriented preview. Set false to compare without altering the crop,
   *  or assign undefined to restore automatic editing when Free is selected.
   *  @default false */
  @property({ type: Boolean, attribute: 'crop-box', converter: value => value === null ? undefined : true })
  get cropBox(): boolean { return this.cropBoxOverride ?? this.settings.freeCrop; }
  set cropBox(value: boolean | undefined) {
    const previous = this.cropBox;
    this.cropBoxOverride = value;
    this.requestUpdate('cropBox', previous);
  }
  private cropBoxOverride?: boolean;
  /** Markup tools to offer, as a space-separated attribute (`tools="pen rect arrow redact"`) or an
   *  array. Unknown and repeated names are ignored. Empty, the default, renders no markup toolbar.
   *  @default [] */
  @property({ converter: toolList })
  get tools(): readonly LyraImageEditorTool[] { return this._tools; }
  set tools(value: readonly LyraImageEditorTool[]) {
    const previous = this._tools;
    this._tools = normalizeEditorTools(value);
    this.requestUpdate('tools', previous);
  }
  private _tools: readonly LyraImageEditorTool[] = Object.freeze([]);
  private _annotations = noAnnotations;
  private markupHistory: readonly (readonly LyraImageEditorAnnotation[])[] = [noAnnotations];
  private historyIndex = 0;
  private explicitAnnotationsPending = false;
  /** Markup over the image, in source-image pixels. Assignment stores a frozen, validated copy,
   *  clears undo history and emits nothing. The export flattens it into the pixels. Drawing stops at
   *  100,000 shapes. Assigning a longer list throws a `RangeError` and keeps the current markup. */
  @property({ attribute: false })
  get annotations(): readonly LyraImageEditorAnnotation[] { return this._annotations; }
  set annotations(value: readonly LyraImageEditorAnnotation[]) {
    const previous = this._annotations;
    this._annotations = snapshotEditorAnnotations(value);
    this.markupHistory = [this._annotations];
    this.historyIndex = 0;
    this.explicitAnnotationsPending = true;
    this.requestUpdate('annotations', previous);
  }
  @state() private activeTool?: LyraImageEditorTool | undefined;
  @state() private markupDraft?: LyraImageEditorAnnotation | undefined;
  @state() private toolbarStop = 0;
  private readonly markupInteraction = new EditorMarkupInteraction();
  private readonly toolbarRoving = new RovingToolbarController();
  private previewMarkupCache?: EditorMarkup;
  private readonly cropInteraction = new EditorCropInteraction();
  private comparisonScratch?: HTMLCanvasElement;
  private comparisonDrag?: { canvas: HTMLCanvasElement; rtl: boolean; dispose: () => void };
  private comparisonDragging = false;
  /** Preview colours resolved by the last draw, reused while a pointer gesture repaints each frame. */
  private previewPaint?: EditorMarkupPaint;
  private dividerPaint?: EditorDividerPaint;
  @state() private comparisonPosition = 50;
  private settings = neutralEdit;
  private explicitEditPending = false;
  /** An immutable snapshot of the full edit. Assignment restores a detached copy without emitting lr-change. */
  @property({ attribute: false, noAccessor: true, hasChanged: () => true })
  get editState(): LyraImageEditorEditState { return this.settings; }
  set editState(value: LyraImageEditorEditState) {
    const previous = this.settings;
    this.explicitEditPending = true;
    if (this.applyEdit(value, false)) {
      this.preset = !sameEditorState(this.settings, neutralEdit) ? 'custom' : 'original';
    } else {
      // Equal restores still override earlier writes and protect this update's source change only.
      this.requestUpdate('editState', previous);
    }
  }

  /** Compare the current edit with a normalized saved snapshot, or with the original when omitted.
   *  Non-empty markup annotations always report edits present. */
  hasEdits(baseline?: LyraImageEditorEditState): boolean {
    if (this._annotations.length > 0) return true;
    if (baseline === this.settings) return false;
    return !sameEditorState(this.settings, baseline === undefined ? neutralEdit : snapshotEditorState(baseline));
  }

  private applyEdit(value: LyraImageEditorEditState, notify = true): boolean {
    const next = snapshotEditorState(value);
    const previous = this.settings;
    if (sameEditorState(previous, next)) return false;
    this.settings = next;
    this.requestUpdate('editState', previous);
    if (notify) this.emit('lr-change', Object.freeze({ editState: next }));
    return true;
  }

  /** Clear all edits, markup, and any explicit `cropBox` override, returning to the original preset.
   *  Emits lr-change if the edit changed and lr-annotation-change if markup was removed; undo() restores the markup. */
  reset(): void {
    this.preset = 'original';
    this.showOriginal = false;
    if (this.cropBoxOverride !== undefined) {
      const previousCropBox = this.cropBox;
      this.cropBoxOverride = undefined;
      this.requestUpdate('cropBox', previousCropBox);
    }
    this.applyEdit(defaultEditorSettings());
    if (this._annotations.length) this.commitAnnotations(noAnnotations);
  }

  /** Retry loading the current `src` without clearing it across frames. */
  reload(): void {
    this.loadAttempt += 1;
    this.readyTargets = new WeakSet();
    this.markupDraft = undefined;
    this.image = undefined;
    this.failed = false;
    this.exportFailed = false;
    this.exportRequest = undefined;
  }

  /** Undo the latest markup change. Returns false when there is nothing to undo. */
  undo(): boolean { return this.stepHistory(-1); }

  /** Redo the latest undone markup change. Returns false when there is nothing to redo. */
  redo(): boolean { return this.stepHistory(1); }

  private stepHistory(step: -1 | 1): boolean {
    const index = this.historyIndex + step;
    const next = this.markupHistory[index];
    if (!next) return false;
    this.historyIndex = index;
    this.setAnnotations(next);
    return true;
  }

  private commitAnnotations(next: readonly LyraImageEditorAnnotation[]): void {
    if (sameEditorAnnotations(next, this._annotations)) return;
    const history = this.markupHistory.slice(0, this.historyIndex + 1);
    history.push(next);
    this.markupHistory = history.slice(-historyLimit);
    this.historyIndex = this.markupHistory.length - 1;
    this.setAnnotations(next);
  }

  private setAnnotations(next: readonly LyraImageEditorAnnotation[]): void {
    const previous = this._annotations;
    this._annotations = next;
    this.requestUpdate('annotations', previous);
    this.emit('lr-annotation-change', Object.freeze({ annotations: next }));
    if (this.isConnected) {
      this.announcements.announcePolite(
        this.localize('imageEditorAnnotationCount', undefined, {
          count: this.formatLocaleNumber(next.length),
          pluralCount: next.length,
        }),
      );
    }
  }

  @state() private preset = 'original';
  @state() private showOriginal = false;
  @state() private image?: HTMLImageElement;
  @state() private failed = false;
  @state() private exportFailed = false;
  @state() private loadAttempt = 0;
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['assertive', 'polite'] });
  private readonly lazyParts = new LazyPartFailures(this, () => this.announcements, () => this.localize('agentQuestionFormLoadFailed'));
  private readonly themeWatcher = new ThemeWatcher(this, () => {
    this.invalidatePreviewPaint();
    if (this.isConnected && this.image) this.queuePreview();
  });
  private readonly previewFrame = new OwnerAnimationFrameWaiter(this);
  private pendingPreview?: Promise<boolean>;
  private mounted = false;

  private releaseComparisonScratch(): void {
    releaseEditorCanvas(this.comparisonScratch);
    this.comparisonScratch = undefined;
  }

  private invalidatePreviewPaint(): void {
    this.previewPaint = undefined;
    this.dividerPaint = undefined;
    this.markupInteraction.invalidateOverlayColors();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.invalidatePreviewPaint();
    // A disconnect cancels a queued redraw, so repaint the latest edit on return.
    if (this.hasUpdated) {
      if (this.image) this.queuePreview();
      else if (this.previewCanvas) this.previewCanvas.width = 0;
    }
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
    this.previewFrame.cancel();
    this.pendingPreview = undefined;
    this.releaseComparisonScratch();
    this.invalidatePreviewPaint();
    if (this.isConnected) {
      this.themeWatcher.hostConnected();
      if (this.image) this.queuePreview();
    }
  }

  override disconnectedCallback(): void {
    this.releaseComparisonScratch();
    this.exportRequest = undefined;
    this.releasePreviewInteraction();
    this.markupDraft = undefined;
    this.pendingPreview = undefined;
    this.previewFrame.cancel();
    this.invalidatePreviewPaint();
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('presets') && this.preset.startsWith('app:')) this.preset = 'custom';
    if ((changed.has('withoutBuiltinPresets') || changed.has('builtinPresets')) &&
      (this.preset === 'monochrome' || this.preset === 'vivid') && (this.withoutBuiltinPresets || !this.builtinPresets.includes(this.preset))) this.preset = 'custom';
    if (changed.has('src') || changed.has('exportSrc')) {
      if (this.exportRequest && (this.exportRequest.source !== this.src || this.exportRequest.original !== this.exportSrc)) this.exportRequest = undefined;
      this.exportFailed = false;
    }
    if (changed.has('tools') && this.activeTool && !this.tools.includes(this.activeTool)) this.activeTool = undefined;
    // The canvas stops listening here, so nothing could finish or cancel an open shape any more.
    // Left in the preview, it would show a redaction that no export contains.
    if (!this.drawingMarkup() || changed.has('previewCanvas') || changed.has('src')) {
      this.markupDraft = undefined;
    } else if (changed.has('annotations') && this.markupInteraction.drawing && !this.canAddAnnotation()) {
      // A restore or redo can fill the last slot while a shape is still open.
      this.markupInteraction.discard();
    }
    if (changed.has('src')) {
      this.readyTargets = new WeakSet();
      // Markup coordinates belong to the replaced image.
      if (changed.get('src') && !this.explicitAnnotationsPending) {
        this._annotations = noAnnotations;
        this.markupHistory = [noAnnotations];
        this.historyIndex = 0;
      }
      this.image = undefined;
      this.failed = false;
      if (changed.get('src') && !this.explicitEditPending) {
        this.applyEdit(defaultEditorSettings(), false);
        this.preset = 'original';
      }
      this.comparisonPosition = 50;
      this.showOriginal = false;
    }
    this.explicitEditPending = false;
    this.explicitAnnotationsPending = false;
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // Only the precise value fields compose a child element (the localized number field).
    if (this.image && needsLocalizedNumberField(this.effectiveLocale, this.ownerDocument)) void this.lazyParts.children('image-editor');
    else this.lazyParts.forget('children');
    // A server-rendered image can finish before hydration attaches its load listener.
    if ((changed.has('src') || changed.has('loadAttempt')) && !this.image && !this.failed) {
      // A source that is already unusable on mount is shown, and reported, without interrupting.
      const announce = this.mounted;
      const source = this.renderRoot.querySelector('img');
      if (typeof this.src === 'string' && this.src.trim() && !safeMediaSrcFor(this, this.src)) {
        const blocked = this.src;
        const attempt = this.loadAttempt;
        queueMicrotask(() => { if (this.src === blocked && this.loadAttempt === attempt) this.loadFailed(announce); });
      } else if (source?.complete) {
        const attempt = this.loadAttempt;
        queueMicrotask(() => {
          if (this.image || this.failed || this.loadAttempt !== attempt || source !== this.renderRoot.querySelector('img') || source.getAttribute('src') !== safeMediaSrcFor(this, this.src)) return;
          if (source.naturalWidth > 0) this.image = source;
          else this.loadFailed(announce);
        });
      }
    }
    this.mounted = true;
    if (!this.isConnected) return;
    if (!this.image) {
      this.releaseComparisonScratch();
      this.releasePreviewInteraction();
      if (this.previewCanvas && (changed.has('src') || changed.has('loadAttempt') || changed.has('image') || changed.has('previewCanvas'))) {
        this.previewCanvas.width = 0;
      }
      return;
    }
    // A new picture paints at once; edits coalesce into one redraw per frame.
    if (changed.has('image') || changed.has('previewCanvas') || changed.has('cropBox') || changed.has('comparison') ||
      changed.has('activeTool')) this.drawPreview();
    else this.queuePreview();
  }

  private queuePreview(): void {
    if (this.pendingPreview) return;
    const frame = this.previewFrame.wait();
    this.pendingPreview = frame;
    void frame.then(current => {
      if (this.pendingPreview !== frame) return;
      this.pendingPreview = undefined;
      if (current && this.isConnected) this.drawPreview();
    });
  }

  private releasePreviewInteraction(): void {
    this.cropInteraction.disconnect();
    this.markupInteraction.disconnect();
    this.comparisonDrag?.dispose();
    this.comparisonDrag = undefined;
  }

  private updateCrop(rect: EditorCropRect, width: number, height: number): void {
    const aspect = rect.width * width / (rect.height * height);
    const size = Math.max(rect.width, rect.height) * 100;
    this.applyEdit({ ...this.settings, aspect: this.settings.freeCrop ? aspect : this.settings.aspect,
      cropScale: size, cropX: rect.width < 1 ? 100 * rect.x / (1 - rect.width) : 50,
      cropY: rect.height < 1 ? 100 * rect.y / (1 - rect.height) : 50 });
  }

  /** Whether the preview currently takes markup from the pointer and the keyboard. */
  private drawingMarkup(): boolean {
    return !!this.activeTool && !this.cropBox && this.comparison !== 'split' && !this.showOriginal;
  }

  private drawPreview(): void {
    const image = this.image;
    const canvas = this.previewCanvas ?? this.renderRoot.querySelector('canvas');
    if (!image || !canvas) return;
    const edge = normalizeEditorPreviewEdge(this.previewMaxEdge);
    const crop = this.cropBox;
    const split = this.comparison === 'split' && !crop;
    const rtl = this.effectiveDirection === 'rtl';
    if (!split || this.comparisonDrag?.canvas !== canvas || this.comparisonDrag.rtl !== rtl) {
      this.comparisonDrag?.dispose();
      this.comparisonDrag = undefined;
    }
    if (!crop) this.cropInteraction.disconnect();
    const drawing = this.drawingMarkup();
    if (!drawing) this.markupInteraction.disconnect();
    const markup = this.previewMarkup();
    try {
      if (crop) {
        const geometry = editorImageGeometry(image.naturalWidth, image.naturalHeight, this.settings);
        const { orientedWidth: width, orientedHeight: height } = geometry;
        const rect = { x: geometry.cropLeft / width, y: geometry.cropTop / height,
          width: geometry.cropWidth / width, height: geometry.cropHeight / height };
        this.cropInteraction.drawPhoto(canvas, image, this.settings, edge, rect, markup);
        this.cropInteraction.connect(canvas, { rect, ratio: this.settings.freeCrop ? undefined : rect.width / rect.height,
          minWidth: Math.max(0.01, 1 / width), minHeight: Math.max(0.01, 1 / height),
          description: this.localize('imageEditorCropKeyboard'), onResize: () => this.queuePreview(),
          onDragEnd: () => this.queuePreview(), onChange: next => this.updateCrop(next, width, height) });
        this.cropInteraction.draw();
      } else if (split) {
        // An adopted editor draws through a scratch canvas from its current document.
        if (this.comparisonScratch?.ownerDocument !== this.ownerDocument) {
          this.releaseComparisonScratch();
          this.comparisonScratch = this.ownerDocument.createElement('canvas');
        }
        const divider = this.comparisonDragging && this.dividerPaint ? this.dividerPaint : (this.dividerPaint = {
          dark: resolveCanvasColor(canvas, 'var(--lr-color-overlay-strong)', 'black'),
          light: resolveCanvasColor(canvas, 'var(--lr-color-on-strong-overlay)', 'white'),
        });
        renderEditorComparison(canvas, this.comparisonScratch, image, this.settings, edge, this.comparisonPosition, rtl, markup, divider);
        this.comparisonDrag ??= { canvas, rtl, dispose: attachEditorComparisonDrag(canvas, position => { this.comparisonPosition = position; },
          rtl, active => { this.comparisonDragging = active; }) };
      } else {
        this.releaseComparisonScratch();
        const matrix = renderEditorImage(canvas, image, this.showOriginal ? defaultEditorSettings() : this.settings, edge,
          undefined, this.showOriginal ? undefined : markup);
        if (drawing) this.connectMarkup(canvas, image, matrix);
      }
    } catch {
      queueMicrotask(() => {
        if (this.image === image && image.getAttribute('src') === safeMediaSrcFor(this, this.src) &&
          canvas === (this.previewCanvas ?? this.renderRoot.querySelector('canvas'))) this.loadFailed();
      });
      return;
    }
    if (!this.readyTargets.has(canvas)) {
      // A readiness listener may replace the source or canvas, which schedules a new render.
      queueMicrotask(() => {
        if (!this.isConnected || this.image !== image || image.getAttribute('src') !== safeMediaSrcFor(this, this.src) ||
          canvas !== (this.previewCanvas ?? this.renderRoot.querySelector('canvas')) || this.readyTargets.has(canvas)) return;
        this.readyTargets.add(canvas);
        this.emit('lr-load', null);
      });
    }
  }

  private get drawingLimitMessage(): string | undefined {
    return this._annotations.length >= maxAnnotations ? this.localize('signaturePadDrawingLimit') : undefined;
  }

  private readonly canAddAnnotation = (): boolean => {
    const message = this.drawingLimitMessage;
    if (message === undefined) return true;
    this.announcements.announcePolite(message);
    return false;
  };

  private connectMarkup(canvas: HTMLCanvasElement, image: HTMLImageElement, matrix: DOMMatrix): void {
    const tool = this.activeTool!;
    this.markupInteraction.connect(canvas, {
      tool, matrix, sourceWidth: image.naturalWidth, sourceHeight: image.naturalHeight,
      description: this.drawingLimitMessage ?? this.localize('sentencePair', undefined, {
        first: this.localize(toolDescriptionKeys[tool]), second: this.localize('imageEditorMarkupKeyboard'),
      }),
      canStart: this.canAddAnnotation,
      onDraft: draft => { this.markupDraft = draft; },
      onCommit: annotation => {
        if (this.canAddAnnotation()) this.commitAnnotations(Object.freeze([...this._annotations, annotation]));
      },
      onHistory: action => { if (action === 'undo') this.undo(); else this.redo(); },
      onRepaint: () => this.queuePreview(),
    });
    this.markupInteraction.drawOverlay();
  }

  /** Resolves markup colours from tokens in a scope that opts out of forced colours, so exports
   *  keep the authored colours. Forced-colours previews stroke in the system highlight instead. */
  private markupPaint(preview: boolean): EditorMarkupPaint {
    const rendered = this.renderRoot.querySelector<HTMLElement>('.markup-scope');
    // Markup assigned since the last render (an export in the same task) probes a temporary scope.
    const scope = rendered ?? this.ownerDocument.createElement('span');
    if (!rendered) {
      scope.className = 'markup-scope';
      scope.hidden = true;
      this.renderRoot.append(scope);
    }
    try {
      const forced = preview && !!this.ownerDocument.defaultView?.matchMedia?.('(forced-colors: active)').matches;
      const highlight = forced ? resolveCanvasColor(scope, 'Highlight', 'blue') : undefined;
      const redact = readCanvasRgba(this.ownerDocument, resolveCanvasColor(scope, markupRedact, 'black'));
      return {
        stroke: highlight ?? resolveCanvasColor(scope, markupStroke, 'red'),
        redact: redact ? toRgbaString([redact[0], redact[1], redact[2], 1]) : 'black',
        outline: highlight,
      };
    } finally {
      if (!rendered) scope.remove();
    }
  }

  private previewMarkup(): EditorMarkup | undefined {
    const annotations = this.markupDraft ? [...this._annotations, this.markupDraft] : this._annotations;
    if (!annotations.length) return this.previewMarkupCache = undefined;
    // Probing token colours forces style work; ThemeWatcher, reconnect and adoption invalidate the cache.
    // Also verify forced-colors parity when a repaint runs before MediaQueryList dispatches change.
    const forced = !!this.ownerDocument.defaultView?.matchMedia?.('(forced-colors: active)').matches;
    if (this.previewPaint && Boolean(this.previewPaint.outline) !== forced) this.previewPaint = undefined;
    const paint = this.previewPaint ?? (this.previewPaint = this.markupPaint(true));
    const cached = this.previewMarkupCache;
    if (cached && sameEditorAnnotations(cached.annotations, annotations) && cached.paint.stroke === paint.stroke &&
      cached.paint.redact === paint.redact && cached.paint.outline === paint.outline) return cached;
    return this.previewMarkupCache = { annotations, paint };
  }

  private currentImage(event: Event): HTMLImageElement | undefined {
    const img = event.currentTarget as HTMLImageElement;
    return img.getAttribute('src') === safeMediaSrcFor(this, this.src) && img === this.renderRoot.querySelector('img') ? img : undefined;
  }

  private loadFailed(announce = true): void {
    if (this.failed) return;
    this.image = undefined;
    this.failed = true;
    if (this.isConnected) {
      if (announce) this.announcements.announceAssertive(this.localize('imageViewerFailedToLoad'));
      this.emit('lr-error', null);
    }
  }

  /** Encode the current edit at full cropped resolution, including when the original is displayed. Markup is flattened into the pixels and redactions are burned in. Pass a separate image URL to apply the captured edit to a higher-resolution original. The working canvas is released once encoding settles. */
  async exportBlob(type: string = 'image/png', quality?: number, source?: string): Promise<Blob> {
    const image = this.image;
    if (!image || image.getAttribute('src') !== safeMediaSrcFor(this, this.src)) throw new DOMException('Image unavailable', 'InvalidStateError');
    const edit = this.settings;
    const annotations = this._annotations;
    const paint = annotations.length ? this.markupPaint(false) : undefined;
    let original = image;
    const requestedSource = source ?? (this.exportSrc || undefined);
    if (requestedSource !== undefined) {
      const url = safeMediaSrcFor(this, requestedSource);
      if (!url) throw new DOMException('Invalid export image URL', 'NotSupportedError');
      original = this.ownerDocument.createElement('img');
      original.crossOrigin = 'anonymous';
      original.src = url;
      await original.decode();
    }
    const canvas = this.ownerDocument.createElement('canvas');
    try {
      renderEditorImage(canvas, original, edit, undefined, undefined, paint && {
        annotations, paint, scaleX: original.naturalWidth / image.naturalWidth, scaleY: original.naturalHeight / image.naturalHeight,
      });
    } catch (error) {
      releaseEditorCanvas(canvas);
      throw error;
    }
    return new Promise((resolve, reject) => {
      try {
        canvas.toBlob(
          blob => {
            // The encoded copy is all the caller keeps; free the full-resolution surface now.
            releaseEditorCanvas(canvas);
            if (blob) resolve(blob);
            else reject(new DOMException('Image encoding failed', 'EncodingError'));
          },
          type, quality === undefined ? undefined : finiteRange(quality, 1, 0, 1),
        );
      } catch (error) {
        releaseEditorCanvas(canvas);
        reject(error);
      }
    });
  }

  private async exportFromControl(): Promise<void> {
    // The preview already shows an unfinished keyboard shape; the exported file must hold it too.
    this.markupInteraction.finishKeyboardShape();
    if (!this.image || this.exportRequest) return;
    const image = this.image, source = this.src, original = this.exportSrc;
    const request = { source, original };
    this.exportRequest = request;
    const current = () => this.exportRequest === request && this.isConnected && this.image === image &&
      this.src === source && this.exportSrc === original;
    this.exportFailed = false;
    try {
      const blob = await this.exportBlob();
      if (current()) this.emit('lr-export', { blob });
    } catch {
      if (current()) {
        this.exportFailed = true;
        this.announcements.announceAssertive(this.localize('imageEditorExportError'));
      }
    } finally {
      if (this.exportRequest === request) this.exportRequest = undefined;
    }
  }

  private setPreset(preset: string): void {
    this.preset = preset;
    const { adjustments } = defaultEditorSettings();
    const applicationPreset = preset.startsWith('app:') ? this.applicationPresets().find(item => item.name === preset.slice(4)) : undefined;
    if (applicationPreset) {
      for (const key of Object.keys(adjustmentLabels) as Adjustment[]) {
        adjustments[key] = Math.round(finiteRange(applicationPreset.adjustments[key] ?? 0, 0, key === 'vignette' ? 0 : -100, 100));
      }
    }
    if (preset === 'monochrome') adjustments.saturation = -100;
    if (preset === 'vivid') {
      adjustments.contrast = 15;
      adjustments.vibrance = 40;
    }
    this.applyEdit({ ...this.settings, adjustments });
  }

  private rotate(): void {
    const settings = this.settings;
    // The crop coordinates and flip switches describe the oriented image.
    this.applyEdit({
      ...settings, turns: (settings.turns + 1) % 4,
      aspect: settings.aspect ? 1 / settings.aspect : 0,
      cropX: 100 - settings.cropY, cropY: settings.cropX,
      flipX: settings.flipY, flipY: settings.flipX,
    });
  }

  private flip(horizontal: boolean): void {
    const settings = this.settings;
    this.applyEdit(horizontal
      ? { ...settings, straighten: -settings.straighten, flipX: !settings.flipX, cropX: 100 - settings.cropX }
      : { ...settings, straighten: -settings.straighten, flipY: !settings.flipY, cropY: 100 - settings.cropY });
  }

  private range(key: Adjustment | CropControl | 'straighten', label: string, value: number, min: number, mirrored = false): TemplateResult {
    const max = key === 'straighten' ? 10 : 100;
    const step = key === 'straighten' ? 0.1 : 1;
    const displayed = mirrored ? 100 - value : value;
    const onInput = (event: Event) => {
      const control = event.currentTarget as HTMLInputElement;
      const precision = key === 'straighten' ? 10 : 1;
      const input = Math.round(finiteRange(control.valueAsNumber, displayed, min, max) * precision) / precision;
      control.value = String(input);
      const next = mirrored ? 100 - input : input;
      if (key === 'straighten' || key === 'cropScale' || key === 'cropX' || key === 'cropY') {
        this.applyEdit({ ...this.settings, [key]: next });
      } else {
        this.preset = 'custom';
        this.applyEdit({ ...this.settings, adjustments: { ...this.settings.adjustments, [key]: next } });
      }
    };
    const slider = html`<input name=${key} type="range" min=${min} max=${max} step=${step}
      .value=${live(String(displayed))} @input=${onInput}>`;
    const numeric = needsLocalizedNumberField(this.effectiveLocale, this.ownerDocument)
      ? html`<lr-number-input localized without-steppers name=${`${key}-number`} aria-label=${label}
          .strings=${this.strings} min=${min} max=${max} step=${step} .value=${String(displayed)} @change=${onInput}></lr-number-input>`
      : html`<input name=${`${key}-number`} aria-label=${label} type="number" lang=${this.effectiveLocale} min=${min} max=${max} step=${step}
          .value=${live(String(displayed))} @change=${onInput}>`;
    return html`<div class="adjustment"><label><span>${label}</span>${slider}</label>${numeric}</div>`;
  }

  private cropChoices(): Map<string, string> {
    const choices = new Map<string, string>();
    const ratios: readonly unknown[] = isRuntimeArray(this.cropRatios) ? this.cropRatios : defaultRatios;
    const length = Math.min(readOwnArrayLength(ratios) ?? 0, choiceLimit);
    const fmt = getPlainNumberFormat(this.effectiveLocale, { useGrouping: false });
    for (let index = 0; index < length; index++) {
      const ratio = readOwnDataValue(ratios, index);
      if (ratio === 'original') choices.set('0', this.localize('imageEditorOriginal'));
      else if (ratio === 'free') choices.set('free', this.localize('imageEditorFree'));
      else if (isRuntimeArray(ratio) && readOwnArrayLength(ratio) === 2) {
        const w = readOwnDataValue(ratio, 0), h = readOwnDataValue(ratio, 1);
        if (typeof w === 'number' && typeof h === 'number' && Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0 &&
          Number.isFinite(w / h)) {
          choices.set(String(w / h), `${fmt.format(w)}:${fmt.format(h)}`);
        }
      }
    }
    return choices;
  }

  private markupItems(locked: boolean): { label: string; available: boolean }[] {
    return [
      ...this.tools.map(tool => ({ label: tool, available: !locked })),
      { label: 'undo', available: this.historyIndex > 0 },
      { label: 'redo', available: this.historyIndex < this.markupHistory.length - 1 },
    ];
  }

  private renderMarkupTools(locked: boolean): TemplateResult {
    const items = this.markupItems(locked);
    const limit = this.drawingLimitMessage;
    // Keep one tab stop: rehome to the nearest available item when the current one is disabled.
    const preferred = items[this.toolbarStop]?.available ? this.toolbarStop : items.findIndex(item => item.available);
    const stop = preferred < 0 ? 0 : preferred;
    const canUndo = items[items.length - 2]!.available, canRedo = items[items.length - 1]!.available;
    const tabIndex = (index: number) => index === stop ? 0 : -1;
    return html`<div class="markup" role="toolbar" aria-label=${this.localize('imageEditorMarkupTools')}
      @keydown=${this.toolbarKey} @focusin=${this.toolbarFocus}>
      ${this.tools.map((tool, index) => html`<button type="button" data-tool=${tool} tabindex=${tabIndex(index)}
        aria-pressed=${this.activeTool === tool ? 'true' : 'false'} aria-describedby=${`markup-${tool}`} ?disabled=${locked}
        @click=${() => this.selectTool(tool)}>${this.localize(toolLabelKeys[tool])}</button>`)}
      <button type="button" data-history="undo" tabindex=${tabIndex(items.length - 2)} ?disabled=${!canUndo}
        @click=${(event: Event) => this.historyFrom(event, 'undo')}>${this.localize('imageEditorUndo')}</button>
      <button type="button" data-history="redo" tabindex=${tabIndex(items.length - 1)} ?disabled=${!canRedo}
        @click=${(event: Event) => this.historyFrom(event, 'redo')}>${this.localize('imageEditorRedo')}</button>
      ${this.tools.map(tool => html`<span id=${`markup-${tool}`} hidden>${this.localize(toolDescriptionKeys[tool])}</span>`)}
    </div>${limit ? html`<span>${limit}</span>` : nothing}`;
  }

  private selectTool(tool: LyraImageEditorTool): void {
    this.markupDraft = undefined;
    this.markupInteraction.disconnect();
    this.activeTool = this.activeTool === tool ? undefined : tool;
    if (this.activeTool) this.showOriginal = false;
  }

  private toolbarButtons(): HTMLButtonElement[] {
    return [...this.renderRoot.querySelectorAll<HTMLButtonElement>('.markup > button')];
  }

  private readonly toolbarFocus = (event: FocusEvent) => {
    const index = this.toolbarButtons().indexOf(event.target as HTMLButtonElement);
    if (index >= 0) this.toolbarStop = index;
  };

  private readonly toolbarKey = (event: KeyboardEvent) => {
    const history = editorHistoryShortcut(event);
    if (history) {
      event.preventDefault();
      this.historyFrom(event, history);
      return;
    }
    const buttons = this.toolbarButtons();
    const current = buttons.indexOf(event.target as HTMLButtonElement);
    if (current < 0) return;
    const next = this.toolbarRoving.move(event, buttons.length, current, this.effectiveDirection,
      index => !buttons[index]!.disabled && !buttons[index]!.closest('[inert]'));
    if (next === null) return;
    event.preventDefault();
    this.toolbarStop = next;
    buttons[next]!.focus();
  };

  /** Steps markup history from a toolbar click or shortcut. A focused history button that just ran
   *  out of steps disables itself, so focus moves to the toolbar's current stop after the update. */
  private historyFrom(event: Event, action: 'undo' | 'redo'): void {
    const button = this.toolbarButtons().find(item => item === event.target);
    if (action === 'undo') this.undo(); else this.redo();
    void this.updateComplete.then(() => {
      if (!button?.disabled || !this.isConnected) return;
      const root = this.renderRoot as ShadowRoot;
      if (root.activeElement && root.activeElement !== button) return;
      this.toolbarButtons().find(item => item.tabIndex === 0 && !item.disabled)?.focus();
    });
  }

  override render(): TemplateResult {
    const url = safeMediaSrcFor(this, this.src);
    const settings: EditorSettings = this.settings;
    const source = url ? keyed(`${this.loadAttempt}:${url}`, html`<img hidden alt="" crossorigin="anonymous" src=${url}
      @load=${(event: Event) => { const image = this.currentImage(event); if (image && !this.failed) this.image = image; }}
      @error=${(event: Event) => { if (this.currentImage(event)) this.loadFailed(); }}>`) : nothing;
    const crop = this.cropBox;
    const split = this.comparison === 'split' && !crop;
    // While markup or the crop box makes the canvas focusable it always needs a name and an image role.
    const decorative = this.alt === '' && !this.activeTool && !crop;
    const canvas = html`<canvas part="preview" role=${decorative ? 'presentation' : 'img'}
      aria-label=${decorative ? nothing : this.alt || this.localize('imageEditorLabel')}></canvas>`;
    const choices = this.cropChoices();
    const currentAspect = settings.freeCrop ? 'free' : String(settings.aspect);
    const unavailable = this.failed || (typeof this.src === 'string' && this.src.trim() !== '' && !url);
    return html`<section part="base" aria-label=${hostAriaLabel(this) ?? this.localize('imageEditorLabel')}>
      ${source}
      ${this.image ? this.previewCanvas ? nothing : html`<div class=${split ? 'comparison-stage' : nothing}>${canvas}</div>`
        : html`<p>${unavailable ? this.localize('imageViewerFailedToLoad') : url ? this.localize('loading')
          : this.localize('documentPreviewEmpty', undefined, { type: this.localize('documentPreviewTypeImage') })}</p>`}
      ${this.tools.length || this._annotations.length ? html`<span class="markup-scope" hidden></span>` : nothing}
      ${this.lazyParts.render()}${this.image ? html`<div part="controls">
        ${this.tools.length ? this.renderMarkupTools(crop || split) : nothing}
        ${split ? html`<label>${this.localize('imageComparerLabel')}
          <input part="comparison-slider" type="range" min="0" max="100" .value=${live(String(this.comparisonPosition))}
            @input=${(event: Event) => {
              this.comparisonPosition = Math.round(finiteRange((event.currentTarget as HTMLInputElement).valueAsNumber, this.comparisonPosition, 0, 100));
            }}></label>`
          : crop ? nothing : html`<div class="actions">
          <button type="button" aria-pressed=${String(this.showOriginal)} @click=${() => { this.showOriginal = true; }}>${this.localize('imageEditorBefore')}</button>
          <button type="button" aria-pressed=${String(!this.showOriginal)} @click=${() => { this.showOriginal = false; }}>${this.localize('imageEditorAfter')}</button>
        </div>`}
        <label>${this.localize('imageEditorPreset')}<select name="preset" @change=${(e: Event) => this.setPreset((e.currentTarget as HTMLSelectElement).value)}>
          <option value="original" .selected=${liveBooleanProperty(this.preset === 'original')}>${this.localize('imageEditorOriginal')}</option>
          ${this.withoutBuiltinPresets ? nothing : this.builtinPresets.map(look => html`<option value=${look}
            .selected=${liveBooleanProperty(this.preset === look)}>${look === 'monochrome' ? this.localize('imageEditorMonochrome') : this.localize('imageEditorVivid')}</option>`)}
          ${this.applicationPresets().map(item => html`<option value=${`app:${item.name}`}
            .selected=${liveBooleanProperty(this.preset === `app:${item.name}`)}>${item.name}</option>`)}
          <option value="custom" disabled .selected=${liveBooleanProperty(this.preset === 'custom')}>${this.localize('imageEditorCustom')}</option>
        </select></label>
        <div class="ranges">${(Object.keys(adjustmentLabels) as Adjustment[]).map(key =>
          this.range(key, this.localize(adjustmentLabels[key]), settings.adjustments[key], key === 'vignette' ? 0 : -100))}</div>
        <label>${this.localize('imageEditorAspect')}<select name="aspect" @change=${(e: Event) => {
          const value = (e.currentTarget as HTMLSelectElement).value;
          this.applyEdit({ ...this.settings, freeCrop: value === 'free', aspect: value === 'free' ? settings.aspect : Number(value) });
        }}>
          ${!choices.has(currentAspect) ? html`<option disabled value=${currentAspect} .selected=${booleanProperty(true)}>${this.localize('imageEditorCustom')}</option>` : nothing}
          ${Array.from(choices, ([value, label]) => html`<option value=${value} .selected=${liveBooleanProperty(value === currentAspect)}>${label}</option>`)}
        </select></label>
        <div class="ranges">
          ${this.range('straighten', this.localize('imageEditorStraighten'), settings.straighten, -10)}
          ${this.range('cropScale', this.localize('imageEditorCropScale'), settings.cropScale, 1)}
          ${this.range('cropX', this.localize('imageEditorCropX'), settings.cropX, 0, this.effectiveDirection === 'rtl')}
          ${this.range('cropY', this.localize('imageEditorCropY'), settings.cropY, 0)}
        </div>
        <div class="actions">
          <button type="button" @click=${this.rotate}>${this.localize('imageViewerRotate')}</button>
          <button type="button" aria-pressed=${String(settings.flipX)} @click=${() => this.flip(true)}>${this.localize('imageEditorFlipX')}</button>
          <button type="button" aria-pressed=${String(settings.flipY)} @click=${() => this.flip(false)}>${this.localize('imageEditorFlipY')}</button>
          <button type="button" @click=${() => { void this.exportFromControl(); }}>${this.localize('imageEditorExport')}</button>
        </div>
        ${this.exportFailed ? html`<p>${this.localize('imageEditorExportError')}</p>` : nothing}
      </div>` : nothing}
    </section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-image-editor': LyraImageEditor;
  }
}
