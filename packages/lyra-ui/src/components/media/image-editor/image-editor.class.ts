import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { live } from 'lit/directives/live.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { blankNumberConverter, literalSetConverter } from '../../../internal/converters.js';
import { finiteRange } from '../../../internal/numbers.js';
import { safeMediaSrc } from '../../../internal/safe-url.js';
import { OwnerAnimationFrameWaiter } from '../../../internal/owner-animation-frame.js';
import { defaultEditorSettings, editorImageGeometry, renderEditorImage, normalizeEditorPreviewEdge, renderEditorComparison, type EditorSettings } from './image-editor-pixels.js';
import { snapshotEditorState, sameEditorState, type LyraImageEditorEditState } from './image-editor-state.js';
export type { LyraImageEditorAdjustments, LyraImageEditorEditState } from './image-editor-state.js';
import { EditorCropInteraction, type EditorCropRect } from './image-editor-crop.js';
import { attachEditorComparisonDrag } from './image-editor-comparison.js';
import { styles } from './image-editor.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_imageComparerLabel, LYRA_DEFAULT_imageEditorAfter, LYRA_DEFAULT_imageEditorAspect, LYRA_DEFAULT_imageEditorBefore, LYRA_DEFAULT_imageEditorContrast, LYRA_DEFAULT_imageEditorCropKeyboard, LYRA_DEFAULT_imageEditorCropScale, LYRA_DEFAULT_imageEditorCropX, LYRA_DEFAULT_imageEditorCropY, LYRA_DEFAULT_imageEditorCustom, LYRA_DEFAULT_imageEditorExport, LYRA_DEFAULT_imageEditorExportError, LYRA_DEFAULT_imageEditorExposure, LYRA_DEFAULT_imageEditorFlipX, LYRA_DEFAULT_imageEditorFlipY, LYRA_DEFAULT_imageEditorFree, LYRA_DEFAULT_imageEditorHighlights, LYRA_DEFAULT_imageEditorLabel, LYRA_DEFAULT_imageEditorMonochrome, LYRA_DEFAULT_imageEditorOriginal, LYRA_DEFAULT_imageEditorPreset, LYRA_DEFAULT_imageEditorSaturation, LYRA_DEFAULT_imageEditorShadows, LYRA_DEFAULT_imageEditorStraighten, LYRA_DEFAULT_imageEditorTint, LYRA_DEFAULT_imageEditorVibrance, LYRA_DEFAULT_imageEditorVignette, LYRA_DEFAULT_imageEditorVivid, LYRA_DEFAULT_imageEditorWarmth, LYRA_DEFAULT_imageViewerFailedToLoad, LYRA_DEFAULT_imageViewerRotate } from '../../../internal/default-strings/media.generated.js';
import { LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_documentPreviewTypeImage, LYRA_DEFAULT_loading } from '../../../internal/default-strings/shared.generated.js';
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
export type LyraImageEditorDensity = 'default' | 'compact';
/** A named built-in aspect mode or a positive [width, height] pair. */
export type LyraImageEditorCropRatio = 'original' | 'free' | readonly [number, number];
const defaultRatios: readonly LyraImageEditorCropRatio[] = Object.freeze([
  'original', ...([[1, 1], [4, 3], [3, 4], [16, 9], [9, 16]] as const).map(pair => Object.freeze(pair)), 'free',
]);
const comparisonMode = literalSetConverter(['buttons', 'split'], 'buttons');
const densityMode = literalSetConverter(['default', 'compact'], 'default');

export interface LyraImageEditorEventMap {
  'lr-load': CustomEvent<null>;
  'lr-error': CustomEvent<null>;
  'lr-change': CustomEvent<{ readonly editState: LyraImageEditorEditState }>;
  'lr-export': CustomEvent<{ blob: Blob }>;
}

/**
 * Edits a photo locally and exports the edited crop at its original pixel density.
 * @customElement lr-image-editor
 * @event lr-load - The first preview bitmap for this source and canvas has been drawn, including when the canvas is hidden. Detail is null.
 * @event lr-error - The current nonempty preview source was blocked, failed to decode, or could not draw. Detail is null.
 * @event lr-change - An editing control or reset() changed the edit. Detail contains the immutable editState.
 * @csspart comparison-slider - Keyboard and pointer control for the split preview.
 * @event lr-export - The export button produced a PNG. The Blob is available in detail.blob.
 * @csspart base - The editor and its controls.
 * @csspart preview - The preview canvas.
 * @csspart controls - The editing controls.
 * @status experimental
 * @since 33.3.0
 */
export class LyraImageEditor extends LyraElement<LyraImageEditorEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    documentPreviewEmpty: LYRA_DEFAULT_documentPreviewEmpty,
    documentPreviewTypeImage: LYRA_DEFAULT_documentPreviewTypeImage,
    imageComparerLabel: LYRA_DEFAULT_imageComparerLabel,
    imageEditorAfter: LYRA_DEFAULT_imageEditorAfter,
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
    imageEditorMonochrome: LYRA_DEFAULT_imageEditorMonochrome,
    imageEditorOriginal: LYRA_DEFAULT_imageEditorOriginal,
    imageEditorPreset: LYRA_DEFAULT_imageEditorPreset,
    imageEditorSaturation: LYRA_DEFAULT_imageEditorSaturation,
    imageEditorShadows: LYRA_DEFAULT_imageEditorShadows,
    imageEditorStraighten: LYRA_DEFAULT_imageEditorStraighten,
    imageEditorTint: LYRA_DEFAULT_imageEditorTint,
    imageEditorVibrance: LYRA_DEFAULT_imageEditorVibrance,
    imageEditorVignette: LYRA_DEFAULT_imageEditorVignette,
    imageEditorVivid: LYRA_DEFAULT_imageEditorVivid,
    imageEditorWarmth: LYRA_DEFAULT_imageEditorWarmth,
    imageViewerFailedToLoad: LYRA_DEFAULT_imageViewerFailedToLoad,
    imageViewerRotate: LYRA_DEFAULT_imageViewerRotate,
    loading: LYRA_DEFAULT_loading,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Image URL. Cross-origin sources must permit anonymous CORS access. */
  @property() src = '';
  /** Optional original image URL for the Export button and exportBlob(). A per-call source overrides this URL. */
  @property({ attribute: 'export-src' }) exportSrc = '';
  private readyTargets = new WeakSet<HTMLCanvasElement>();
  private exportRequest?: { source: string; original: string };
  /** Accessible description of the image preview. */
  @property() alt = '';

  /** Application presets appended to the built-ins. Give each preset a unique, localized name. */
  @property({ attribute: false }) presets: readonly LyraImageEditorPreset[] = [];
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
  /** Compact density places each adjustment label, slider and precise value in one row. */
  @property({ reflect: true, converter: densityMode })
  get density(): LyraImageEditorDensity { return this._density; }
  set density(value: LyraImageEditorDensity) { this._density = densityMode.normalizeReflected(this, 'density', value); }
  private _density: LyraImageEditorDensity = 'default';
  /** Hide Monochrome and Vivid in the preset selector. Original and application presets stay available. */
  @property({ type: Boolean, attribute: 'without-builtin-presets' }) withoutBuiltinPresets = false;
  /** Ordered built-in looks to show, in addition to Original. without-builtin-presets hides all these looks. */
  @property({ attribute: false })
  get builtinPresets(): readonly LyraImageEditorBuiltinPreset[] { return this._builtinPresets; }
  set builtinPresets(value: readonly LyraImageEditorBuiltinPreset[]) {
    const accepted: LyraImageEditorBuiltinPreset[] = [];
    const choices = Array.isArray(value) ? value : defaultLooks;
    for (let index = 0; index < Math.min(choices.length, 32); index++) {
      const look = choices[index];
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
  set cropBox(value: boolean | undefined) { this.cropBoxOverride = value; }
  private cropBoxOverride?: boolean;
  private readonly cropInteraction = new EditorCropInteraction();
  private comparisonScratch?: HTMLCanvasElement;
  private comparisonDrag?: { canvas: HTMLCanvasElement; rtl: boolean; dispose: () => void };
  @state() private comparisonPosition = 50;
  private settings = neutralEdit;
  private explicitEditPending = false;
  /** An immutable snapshot of the full edit. Assignment restores a detached copy without emitting lr-change. */
  @property({ attribute: false })
  get editState(): LyraImageEditorEditState { return this.settings; }
  set editState(value: LyraImageEditorEditState) {
    this.explicitEditPending = true;
    this.requestUpdate();
    if (this.applyEdit(value, false)) this.preset = this.hasEdits() ? 'custom' : 'original';
  }

  /** Compare the current edit with a normalized saved snapshot, or with the original when omitted. */
  hasEdits(baseline?: LyraImageEditorEditState): boolean {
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

  /** Clear all edits and return to the original preset. Emits lr-change if the edit changed. */
  reset(): void {
    this.preset = 'original';
    this.showOriginal = false;
    this.applyEdit(defaultEditorSettings());
  }

  @state() private preset = 'original';
  @state() private showOriginal = false;
  @state() private image?: HTMLImageElement;
  @state() private failed = false;
  @state() private exportFailed = false;
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['assertive'] });
  private readonly previewFrame = new OwnerAnimationFrameWaiter(this);
  private pendingPreview?: Promise<boolean>;

  override connectedCallback(): void {
    super.connectedCallback();
    // A disconnect cancels a queued redraw, so repaint the latest edit on return.
    if (this.hasUpdated) {
      if (this.image) this.queuePreview();
      else if (this.previewCanvas) this.previewCanvas.width = 0;
    }
  }

  override disconnectedCallback(): void {
    this.exportRequest = undefined;
    this.releasePreviewInteraction();
    this.pendingPreview = undefined;
    this.previewFrame.cancel();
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
    if (changed.has('src')) {
      this.readyTargets = new WeakSet();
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
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // A server-rendered image can finish before hydration attaches its load listener.
    if (changed.has('src') && !this.image && !this.failed) {
      const source = this.renderRoot.querySelector('img');
      if (typeof this.src === 'string' && this.src.trim() && !safeMediaSrc(this.src)) {
        const blocked = this.src;
        queueMicrotask(() => { if (this.src === blocked) this.loadFailed(); });
      } else if (source?.complete) {
        queueMicrotask(() => {
          if (this.image || this.failed || source !== this.renderRoot.querySelector('img') || source.getAttribute('src') !== safeMediaSrc(this.src)) return;
          if (source.naturalWidth > 0) this.image = source;
          else this.loadFailed();
        });
      }
    }
    if (!this.isConnected) return;
    if (!this.image) {
      this.comparisonScratch = undefined;
      this.releasePreviewInteraction();
      if (this.previewCanvas && (changed.has('src') || changed.has('image') || changed.has('previewCanvas'))) {
        this.previewCanvas.width = 0;
      }
      return;
    }
    // A new picture paints at once; edits coalesce into one redraw per frame.
    if (changed.has('image') || changed.has('previewCanvas') || changed.has('cropBox') || changed.has('comparison')) this.drawPreview();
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
    try {
      if (crop) {
        const geometry = editorImageGeometry(image.naturalWidth, image.naturalHeight, this.settings);
        const { orientedWidth: width, orientedHeight: height } = geometry;
        const rect = { x: geometry.cropLeft / width, y: geometry.cropTop / height,
          width: geometry.cropWidth / width, height: geometry.cropHeight / height };
        this.cropInteraction.drawPhoto(canvas, image, this.settings, edge, rect);
        this.cropInteraction.connect(canvas, { rect, ratio: this.settings.freeCrop ? undefined : rect.width / rect.height,
          minWidth: Math.max(0.01, 1 / width), minHeight: Math.max(0.01, 1 / height),
          description: this.localize('imageEditorCropKeyboard'), onResize: () => this.queuePreview(),
          onDragEnd: () => this.queuePreview(), onChange: next => this.updateCrop(next, width, height) });
        this.cropInteraction.draw();
      } else if (split) {
        this.comparisonScratch ??= this.ownerDocument.createElement('canvas');
        renderEditorComparison(canvas, this.comparisonScratch, image, this.settings, edge, this.comparisonPosition, rtl);
        this.comparisonDrag ??= { canvas, rtl, dispose: attachEditorComparisonDrag(canvas, position => { this.comparisonPosition = position; }, rtl) };
      } else {
        this.comparisonScratch = undefined;
        renderEditorImage(canvas, image, this.showOriginal ? defaultEditorSettings() : this.settings, edge);
      }
    } catch {
      queueMicrotask(() => {
        if (this.image === image && image.getAttribute('src') === safeMediaSrc(this.src) &&
          canvas === (this.previewCanvas ?? this.renderRoot.querySelector('canvas'))) this.loadFailed();
      });
      return;
    }
    if (!this.readyTargets.has(canvas)) {
      // A readiness listener may replace the source or canvas, which schedules a new render.
      queueMicrotask(() => {
        if (!this.isConnected || this.image !== image || image.getAttribute('src') !== safeMediaSrc(this.src) ||
          canvas !== (this.previewCanvas ?? this.renderRoot.querySelector('canvas')) || this.readyTargets.has(canvas)) return;
        this.readyTargets.add(canvas);
        this.emit('lr-load', null);
      });
    }
  }

  private currentImage(event: Event): HTMLImageElement | undefined {
    const img = event.currentTarget as HTMLImageElement;
    return img.getAttribute('src') === safeMediaSrc(this.src) && img === this.renderRoot.querySelector('img') ? img : undefined;
  }

  private loadFailed(): void {
    if (this.failed) return;
    this.image = undefined;
    this.failed = true;
    if (this.isConnected) {
      this.announcements.announceAssertive(this.localize('imageViewerFailedToLoad'));
      this.emit('lr-error', null);
    }
  }

  /** Encode the current edit at full cropped resolution, including when the original is displayed. Pass a separate image URL to apply the captured edit to a higher-resolution original. */
  async exportBlob(type: string = 'image/png', quality?: number, source?: string): Promise<Blob> {
    const image = this.image;
    if (!image || image.getAttribute('src') !== safeMediaSrc(this.src)) throw new DOMException('Image unavailable', 'InvalidStateError');
    const edit = this.settings;
    let original = image;
    const requestedSource = source ?? (this.exportSrc || undefined);
    if (requestedSource !== undefined) {
      const url = safeMediaSrc(requestedSource);
      if (!url) throw new DOMException('Invalid export image URL', 'NotSupportedError');
      original = this.ownerDocument.createElement('img');
      original.crossOrigin = 'anonymous';
      original.src = url;
      await original.decode();
    }
    const canvas = this.ownerDocument.createElement('canvas');
    renderEditorImage(canvas, original, edit);
    return new Promise((resolve, reject) => canvas.toBlob(
      blob => blob ? resolve(blob) : reject(new DOMException('Image encoding failed', 'EncodingError')),
      type, quality === undefined ? undefined : finiteRange(quality, 1, 0, 1),
    ));
  }

  private async exportFromControl(): Promise<void> {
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
    const applicationPreset = preset.startsWith('app:') ? this.presets.find(item => item.name === preset.slice(4)) : undefined;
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
      .value=${String(displayed)} @input=${onInput}>`;
    return html`<div class="adjustment"><label><span>${label}</span>${slider}</label>
      <input name=${`${key}-number`} aria-label=${label} type="number" min=${min} max=${max} step=${step}
        .value=${live(String(displayed))} @change=${onInput}></div>`;
  }

  private cropChoices(): Map<string, string> {
    const choices = new Map<string, string>();
    const ratios: readonly LyraImageEditorCropRatio[] = Array.isArray(this.cropRatios) ? this.cropRatios.slice(0, 32) : defaultRatios;
    for (const ratio of ratios) {
      if (ratio === 'original') choices.set('0', this.localize('imageEditorOriginal'));
      else if (ratio === 'free') choices.set('free', this.localize('imageEditorFree'));
      else if (Array.isArray(ratio) && ratio.length === 2) {
        const [w, h] = ratio;
        if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0 && Number.isFinite(w / h)) {
          choices.set(String(w / h), `${w}:${h}`);
        }
      }
    }
    return choices;
  }

  override render(): TemplateResult {
    const url = safeMediaSrc(this.src);
    const settings: EditorSettings = this.settings;
    const source = url ? keyed(url, html`<img hidden alt="" crossorigin="anonymous" src=${url}
      @load=${(event: Event) => { const image = this.currentImage(event); if (image && !this.failed) this.image = image; }}
      @error=${(event: Event) => { if (this.currentImage(event)) this.loadFailed(); }}>`) : nothing;
    const crop = this.cropBox;
    const split = this.comparison === 'split' && !crop;
    const canvas = html`<canvas part="preview" role="img" aria-label=${this.alt || this.localize('imageEditorLabel')}></canvas>`;
    const choices = this.cropChoices();
    const currentAspect = settings.freeCrop ? 'free' : String(settings.aspect);
    const unavailable = this.failed || (!!this.src && !url);
    return html`<section part="base" aria-label=${hostAriaLabel(this) ?? this.localize('imageEditorLabel')}>
      ${source}
      ${this.image ? this.previewCanvas ? nothing : html`<div class=${split ? 'comparison-stage' : nothing}>${canvas}</div>`
        : html`<p>${unavailable ? this.localize('imageViewerFailedToLoad') : url ? this.localize('loading')
          : this.localize('documentPreviewEmpty', undefined, { type: this.localize('documentPreviewTypeImage') })}</p>`}
      ${this.image ? html`<div part="controls">
        ${split ? html`<label>${this.localize('imageComparerLabel')}
          <input part="comparison-slider" type="range" min="0" max="100" .value=${String(this.comparisonPosition)}
            @input=${(event: Event) => { this.comparisonPosition = (event.currentTarget as HTMLInputElement).valueAsNumber; }}></label>`
          : crop ? nothing : html`<div class="actions">
          <button type="button" aria-pressed=${String(this.showOriginal)} @click=${() => { this.showOriginal = true; }}>${this.localize('imageEditorBefore')}</button>
          <button type="button" aria-pressed=${String(!this.showOriginal)} @click=${() => { this.showOriginal = false; }}>${this.localize('imageEditorAfter')}</button>
        </div>`}
        <label>${this.localize('imageEditorPreset')}<select name="preset" @change=${(e: Event) => this.setPreset((e.currentTarget as HTMLSelectElement).value)}>
          <option value="original" .selected=${live(this.preset === 'original')}>${this.localize('imageEditorOriginal')}</option>
          ${this.withoutBuiltinPresets ? nothing : this.builtinPresets.map(look => html`<option value=${look}
            .selected=${live(this.preset === look)}>${look === 'monochrome' ? this.localize('imageEditorMonochrome') : this.localize('imageEditorVivid')}</option>`)}
          ${this.presets.map(item => html`<option value=${`app:${item.name}`}
            .selected=${live(this.preset === `app:${item.name}`)}>${item.name}</option>`)}
          <option value="custom" disabled .selected=${live(this.preset === 'custom')}>${this.localize('imageEditorCustom')}</option>
        </select></label>
        <div class="ranges">${(Object.keys(adjustmentLabels) as Adjustment[]).map(key =>
          this.range(key, this.localize(adjustmentLabels[key]), settings.adjustments[key], key === 'vignette' ? 0 : -100))}</div>
        <label>${this.localize('imageEditorAspect')}<select name="aspect" @change=${(e: Event) => {
          const value = (e.currentTarget as HTMLSelectElement).value;
          this.applyEdit({ ...this.settings, freeCrop: value === 'free', aspect: value === 'free' ? settings.aspect : Number(value) });
        }}>
          ${!choices.has(currentAspect) ? html`<option disabled value=${currentAspect} .selected=${true}>${this.localize('imageEditorCustom')}</option>` : nothing}
          ${Array.from(choices, ([value, label]) => html`<option value=${value} .selected=${live(value === currentAspect)}>${label}</option>`)}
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
