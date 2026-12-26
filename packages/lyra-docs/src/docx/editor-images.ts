import { html, nothing, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { formatNumber } from '@aceshooting/lyra-ui/utilities/format.js';
import { isSubmitKey } from './editor-controls.js';
import {
  captureImageToolIntent, imageDescriptionDraft, imageDimensionDraft, imageRatioPartner, imageResizeDraft,
  imageResizeUnchanged,
} from './image-tools.js';
import { inspectDocxImageForInsertion } from './image-bytes.js';
import { isArrayBuffer } from '../shared/realm-brands.js';
import type { DocxRefusalCode, DocxRevision, DocxSession, DocxSnapshot, DocxImageAction, DocxImageDirection } from './types.js';
import { type EditorTools, type CommandIntent, toolState, settleCommand, isToolActivationKey, refused } from './editor-tools.js';
import { type EditorImageInsertion, maxImageBytes } from './editor-image-insertion.js';
import { toolIcons, renderToolIcon } from './editor-icons.js';
import { buttonTag, numberInputTag, popoverTag, inputTag, checkboxTag, textareaTag } from './editor-tags.js';

export class EditorImages {
  private readonly host = this.tools.host;
  private readonly doc = this.tools.doc;

  constructor(
    private readonly tools: EditorTools,
    private readonly insertion: EditorImageInsertion,
  ) {}

  @toolState imageDialog: 'resize' | 'description' | null = null;
  @toolState private imageWidth = '';
  @toolState private imageHeight = '';
  @toolState private imageKeepRatio = true;
  @toolState private titleDraft = '';
  @toolState private descriptionText = '';
  @toolState imageNavigationEmpty = false;
  private imageIntent: ReturnType<typeof captureImageToolIntent> = null;
  /** The intent of the last edit. A double click or a second Enter must not use it again. */
  private spentImageIntent: ReturnType<typeof captureImageToolIntent> = null;
  private imageEditRunning = false;
  private imageDialogGeneration = 0;
  @toolState replacementPhase: 'idle' | 'reading' | 'replacing' | 'done' | 'error' = 'idle';
  @toolState replacementError: DocxRefusalCode | null = null;
  private imageReplacementIntent: CommandIntent | null = null;
  private replacementGeneration = 0;
  private replacementAbort: AbortController | null = null;
  private stopImageFieldScroll?: () => void;

  clearDialog(): void {
    this.imageDialogGeneration++;
    this.tools.cancelImageFocusReturn?.();
    this.releaseImageIntent();
    this.imageDialog = null;
    this.imageWidth = '';
    this.imageHeight = '';
    this.imageKeepRatio = true;
    this.titleDraft = '';
    this.descriptionText = '';
    this.imageNavigationEmpty = false;
    for (const kind of ['resize', 'description'] as const) void this.imagePopover(kind)?.hide({ focusTrigger: false });
  }

  releaseStaleIntent(owner: DocxSession): void {
    if (this.imageIntent && !this.imageIntent.valid(owner)) this.imageIntent.release();
  }

  releaseIdleIntents(): void {
    if (!this.imageDialog) this.releaseImageIntent();
    if (!this.replacing) this.releaseImageReplacementIntent();
  }

  get replacementPending(): boolean {
    return !!this.imageReplacementIntent && (this.replacementPhase === 'idle' || this.replacementPhase === 'reading');
  }

  get replacing(): boolean { return this.replacementPhase === 'reading' || this.replacementPhase === 'replacing'; }

  syncReplacement(owner: DocxSession, next: DocxSnapshot): void {
    // A replacement that has not started (an open or abandoned picker) releases its stale lease and re-enables its trigger.
    if (this.replacementPending && !this.replacementIntentCurrent(owner, next)) this.resetImageReplacement();
  }

  stopFieldScroll(): void {
    this.stopImageFieldScroll?.();
    this.stopImageFieldScroll = undefined;
  }

  private imagePopover(kind: 'resize' | 'description') {
    return this.tools.findEditorPopover(`image-${kind}-popover`);
  }

  private navigateImage(direction: DocxImageDirection): void {
    const result = this.host.selectImage(direction);
    this.imageNavigationEmpty = !result.ok && result.code === 'no-selection';
    if (result.ok) this.doc.clearEditError();
    else if (result.code === 'no-selection') {
      this.doc.politeSink?.announce(this.doc.localize('docxEditorNoImage'));
    } else this.doc.reportEditRefusal(result.code);
  }

  private releaseImageIntent(): void {
    this.imageIntent?.release();
    this.imageIntent = null;
  }

  private prepareImageIntent(): void {
    if (this.imageDialog || (this.imageEditRunning && this.imageIntent)) return;
    this.doc.releaseToolbarSelection();
    this.releaseImageIntent();
    this.imageIntent = captureImageToolIntent(this.doc.session);
  }

  private onImageActivationKey(event: KeyboardEvent): void {
    if (isToolActivationKey(event)) this.prepareImageIntent();
  }

  private openImageDialog(event: Event, kind: 'resize' | 'description'): void {
    const intent = this.imageIntent;
    if (!intent?.valid(this.doc.session)) { event.preventDefault(); this.releaseImageIntent(); return; }
    if (kind === 'description') {
      const description = intent.description(this.doc.session);
      if (!description.ok) {
        event.preventDefault(); this.releaseImageIntent(); this.doc.reportEditRefusal(description.code); return;
      }
      this.titleDraft = description.value.title;
      this.descriptionText = description.value.description;
    } else {
      this.imageWidth = imageDimensionDraft(intent.image.widthPoints);
      this.imageHeight = imageDimensionDraft(intent.image.heightPoints);
      this.imageKeepRatio = true;
    }
    this.imageDialogGeneration++;
    this.tools.cancelImageFocusReturn?.();
    this.imageDialog = kind;
    this.doc.clearEditError();
  }

  readonly onImageFieldFocus = (event: FocusEvent, insertion = false): void => {
    const fields = event.currentTarget;
    const kind = insertion ? 'insert' : this.imageDialog;
    if (!event.isTrusted || !(fields instanceof HTMLElement) || !kind) return;
    const popover = kind === 'insert' ? this.insertion.popover() : this.imagePopover(kind);
    const generation = insertion ? this.insertion.insertionGeneration : this.imageDialogGeneration;
    const parts = ['image-width', 'image-height', 'image-ratio', 'image-title', 'image-description',
      'image-resize-apply', 'image-resize-cancel', 'image-description-apply', 'image-description-cancel',
      'image-insert-width', 'image-insert-height', 'image-insert-ratio', 'image-insert-title',
      'image-insert-description', 'image-insert-apply', 'image-insert-cancel'];
    const path = event.composedPath();
    const host = path.find(node => node instanceof HTMLElement && fields.contains(node) &&
      parts.includes(node.getAttribute('part') ?? '')) as HTMLElement | undefined;
    const native = path.find(node => node instanceof HTMLElement) as HTMLElement | undefined;
    const owned = () => {
      let active = this.tools.ownFocus();
      if (active !== host) return false;
      while (active instanceof HTMLElement && active.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      const current = insertion ? this.insertion.dialogActive &&
        generation === this.insertion.insertionGeneration : this.imageDialog === kind && generation === this.imageDialogGeneration;
      return active === native && this.host.isConnected && current &&
        popover?.open && fields === popover.querySelector(`[part="image-${kind}-fields"]`);
    };
    if (!host || !native || !owned()) return;
    const align = (): void => {
      const content = popover?.shadowRoot?.querySelector<HTMLElement>('[part~="content"]');
      if (!content?.offsetHeight || !content.clientHeight) return;
      const clip = content.getBoundingClientRect();
      const scale = clip.height / content.offsetHeight;
      if (!Number.isFinite(scale) || scale <= 0) return;
      const top = Math.max(0, clip.top + content.clientTop * scale);
      const bottom = Math.min(this.host.ownerDocument.defaultView?.innerHeight ?? 0,
        clip.top + (content.clientTop + content.clientHeight) * scale);
      const box = host.getBoundingClientRect(), nativeBox = native.getBoundingClientRect();
      const target = box.height <= bottom - top ? box : nativeBox.height <= bottom - top ? nativeBox : null;
      // Oversized controls keep the browser's own caret scrolling.
      if (!target || bottom <= top) return;
      const delta = target.top < top ? target.top - top : target.bottom > bottom ? target.bottom - bottom : 0;
      const next = Math.min(Math.max(0, content.scrollTop + delta / scale), Math.max(0, content.scrollHeight - content.clientHeight));
      if (Number.isFinite(next) && next !== content.scrollTop && owned()) content.scrollTop = next;
    };
    align();
    // Firefox can scroll the content again after focusin settles, toward the oversized field host, and
    // push an already visible control out of the clip. Re-align once per frame on scrolls that land
    // shortly after this focus. The window ends early on the first wheel, touch, pointer press or
    // key press, so a user scroll inside the dialog is never pulled back.
    const content = popover?.shadowRoot?.querySelector<HTMLElement>('[part~="content"]');
    const view = this.host.ownerDocument.defaultView;
    if (!content || !view) return;
    this.stopImageFieldScroll?.();
    let frame = 0;
    const intents = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    const onScroll = (): void => {
      if (frame) return;
      frame = view.requestAnimationFrame(() => { frame = 0; if (owned()) align(); });
    };
    const stop = (): void => {
      if (this.stopImageFieldScroll === stop) this.stopImageFieldScroll = undefined;
      view.clearTimeout(timer);
      content.removeEventListener('scroll', onScroll);
      for (const type of intents) content.removeEventListener(type, stop, { capture: true });
      if (frame) view.cancelAnimationFrame(frame);
      frame = 0;
    };
    this.stopImageFieldScroll = stop;
    content.addEventListener('scroll', onScroll, { passive: true });
    for (const type of intents) content.addEventListener(type, stop, { capture: true, passive: true });
    const timer = view.setTimeout(stop, 500);
  };

  // A picture drag claims its press inside the document, before it can bubble to the popover.
  onDocumentPress = (): void => {
    if (this.imageDialog) void this.imagePopover(this.imageDialog)?.hide({ focusTrigger: false });
  };

  private onImageDialogHidden(kind: 'resize' | 'description'): void {
    if (this.imagePopover(kind)?.open || this.imageDialog !== kind) return;
    this.stopImageFieldScroll?.();
    this.stopImageFieldScroll = undefined;
    this.imageDialog = null;
    this.releaseImageIntent();
  }

  closeImageDialog(returnToEditor: boolean): void {
    const kind = this.imageDialog;
    if (!kind) return;
    this.tools.cancelImageFocusReturn?.();
    const session = this.doc.session;
    const generation = this.imageDialogGeneration;
    const selectionVersion = session?.snapshot().selection.version;
    const popover = this.imagePopover(kind);
    if (!popover) return;
    const focus = this.tools.beginFocusReturn('cancelImageFocusReturn');
    this.tools.hideThenReturnFocus(popover, focus, session, selectionVersion, () => generation === this.imageDialogGeneration,
      returnToEditor, `[part="image-${kind}-trigger"]`);
  }

  private changeImageDimension(event: CustomEvent<{ value: string }>, axis: 'width' | 'height'): void {
    const value = event.detail.value;
    if (axis === 'width') this.imageWidth = value;
    else this.imageHeight = value;
    if (!this.imageKeepRatio || !this.imageIntent) return;
    const partner = imageRatioPartner(value, axis, this.imageIntent.image);
    if (axis === 'width') this.imageHeight = partner ?? '';
    else this.imageWidth = partner ?? '';
  }

  /** Turning the ratio back on fits the height to the current width, as the insertion dialog does. */
  private changeImageKeepRatio(checked: boolean): void {
    this.imageKeepRatio = checked;
    if (checked && this.imageIntent) this.imageHeight = imageRatioPartner(this.imageWidth, 'width', this.imageIntent.image) ?? '';
  }

  private async runImageEdit(action: DocxImageAction, fromDialog = false): Promise<void> {
    const session = this.doc.session, sequence = this.doc.sourceReadSequence, generation = this.imageDialogGeneration;
    const intent = this.imageIntent;
    if (intent && intent === this.spentImageIntent) return;
    this.spentImageIntent = intent;
    this.imageEditRunning = true;
    const result = intent ? await settleCommand(() => intent.execute(session, action)) : refused<DocxRevision>('stale-selection');
    if (this.spentImageIntent === intent) this.imageEditRunning = false;
    if (!this.doc.commandOwnerCurrent(session, sequence) || this.imageIntent !== intent || generation !== this.imageDialogGeneration) return;
    this.doc.syncSession();
    if (!this.doc.commandOwnerCurrent(session, sequence) || this.imageIntent !== intent || generation !== this.imageDialogGeneration) return;
    if (result.ok) {
      this.doc.clearEditError();
      if (fromDialog) this.closeImageDialog(true);
      else if (this.host.isConnected && this.doc.session === session) this.host.focusEditor();
    } else this.doc.reportEditRefusal(result.code);
    if (!fromDialog && this.imageIntent === intent) this.releaseImageIntent();
  }

  private applyImageResize(): void {
    let action = imageResizeDraft(this.imageWidth, this.imageHeight);
    if (!action || !this.imageIntent) return;
    if (imageResizeUnchanged(action, this.imageIntent.image)) action = { type: 'resize-image', ...this.imageIntent.image };
    void this.runImageEdit(action, true);
  }

  private applyImageDescription(): void {
    const action = imageDescriptionDraft(this.titleDraft, this.descriptionText);
    if (action) void this.runImageEdit(action, true);
  }

  releaseImageReplacementIntent(): void {
    this.imageReplacementIntent?.lease?.release();
    this.imageReplacementIntent = null;
  }

  private recoverReplacementFocus(): void {
    this.tools.recoverLostFocus(
      ['[part="image-replace-trigger"]:not([disabled])', '[part="commands-button"]:not([disabled])'],
      () => !this.replacing,
    );
  }

  cancelImageReplacement(): void {
    this.resetImageReplacement();
    this.recoverReplacementFocus();
  }

  resetImageReplacement(): void {
    this.replacementGeneration++;
    this.replacementAbort?.abort();
    this.replacementAbort = null;
    this.releaseImageReplacementIntent();
    this.replacementPhase = 'idle';
    this.replacementError = null;
    const input = this.host.renderRoot.querySelector<HTMLInputElement>('[part="image-replace-file"]');
    if (input) input.value = '';
  }

  prepareImageReplacement(): void {
    if (this.replacing) return;
    if (this.tools.intentValid(this.imageReplacementIntent)) return;
    this.releaseImageReplacementIntent();
    this.doc.releaseToolbarSelection();
    const owner = this.doc.session, retained = owner?.retainSelection(), snapshot = owner?.snapshot();
    if (!this.host.isConnected || this.doc.session !== owner || !snapshot?.image || !this.host.canReplaceImage().enabled || !retained?.ok) {
      if (retained?.ok) retained.value.release(); return;
    }
    this.imageReplacementIntent = { session: owner, revision: snapshot.revision,
      selectionVersion: snapshot.selection.version, lease: retained.value };
  }

  chooseReplacementFile(): void {
    this.prepareImageReplacement();
    if (!this.tools.intentValid(this.imageReplacementIntent) || !this.host.canReplaceImage().enabled) return;
    const input = this.host.renderRoot.querySelector<HTMLInputElement>('[part="image-replace-file"]');
    if (!input) return;
    input.value = '';
    this.replacementError = null;
    this.replacementPhase = 'reading';
    input.click();
  }

  replacementFeedback(code: DocxRefusalCode): string {
    const { localize } = this.doc;
    return code === 'stale-selection' || code === 'stale-revision' ? localize('docxEditorReplaceImageStale') :
      code === 'resource-limit' || code === 'invalid-document' || code === 'unsupported' ? this.insertion.insertionFeedback(code) :
        localize('docxEditorReplaceImageRefused');
  }

  readReplacementFile = async (event: Event): Promise<void> => {
    const input = event.currentTarget as HTMLInputElement, file = input.files?.item(0);
    input.value = '';
    if (this.replacementPhase !== 'reading') return;
    if (!file) { this.cancelImageReplacement(); return; }
    const owner = this.doc.session, intent = this.imageReplacementIntent, generation = this.replacementGeneration;
    const current = () => this.host.isConnected && this.doc.session === owner && generation === this.replacementGeneration && this.imageReplacementIntent === intent;
    const fail = (code: DocxRefusalCode) => {
      if (!current()) return;
      intent?.lease?.release(); this.imageReplacementIntent = null;
      this.replacementPhase = 'error'; this.replacementError = code;
      this.doc.reportEditRefusal(code);
      this.recoverReplacementFocus();
    };
    try {
      if (!this.tools.intentValid(intent)) { fail('stale-selection'); return; }
      if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > maxImageBytes) { fail('resource-limit'); return; }
      const buffer = await file.arrayBuffer();
      if (!current()) return;
      if (!this.tools.intentValid(intent)) { fail('stale-selection'); return; }
      if (!isArrayBuffer(buffer) || buffer.byteLength < 1 || buffer.byteLength > maxImageBytes) { fail('resource-limit'); return; }
      const inspected = inspectDocxImageForInsertion(new Uint8Array(buffer));
      if (!inspected.ok) { fail(inspected.code); return; }
      if (!current() || !this.tools.intentValid(intent) || !owner || !intent?.lease || !intent.revision) { fail('stale-selection'); return; }
      this.replacementPhase = 'replacing';
      const abort = new AbortController(); this.replacementAbort = abort;
      const result = await this.host.replaceImage(inspected.value.bytes, { expectedRevision: intent.revision, selection: intent.lease, signal: abort.signal });
      intent.lease.release();
      if (!current()) return;
      this.replacementAbort = null;
      this.imageReplacementIntent = null;
      if (!result.ok) {
        this.replacementPhase = 'error'; this.replacementError = result.code; this.doc.reportEditRefusal(result.code);
        this.recoverReplacementFocus();
        return;
      }
      this.replacementPhase = 'done'; this.replacementError = null; this.doc.clearEditError();
      this.doc.politeSink?.announce(this.doc.localize('docxEditorImageReplaced'));
      this.recoverReplacementFocus();
    } catch { fail('invalid-document'); }
  };

  render(): TemplateResult {
    const { localize } = this.doc;
    const image = this.doc.snapshot?.image;
    if (this.doc.snapshot?.status !== 'ready' && !this.imageDialog) return html``;
    const navigationDisabled = this.doc.snapshot?.status !== 'ready' || this.doc.snapshot.activity !== null || this.doc.snapshot.composing;
    const intentValid = this.imageIntent?.valid(this.doc.session) ?? false;
    const available = this.tools.available({ type: 'delete-image' });
    const fieldsDisabled = !intentValid || !available;
    const resize = imageResizeDraft(this.imageWidth, this.imageHeight);
    const description = imageDescriptionDraft(this.titleDraft, this.descriptionText);
    const dimension = (value: number) => formatNumber(value, this.doc.effectiveLocale, { maximumFractionDigits: 1 });
    const resizeLabel = image ? localize('docxEditorResizeImageWithSize', undefined, { action: localize('docxEditorResizeImage'),
      dimensions: localize('docxEditorImageDimensions', undefined, { width: dimension(image.widthPoints), height: dimension(image.heightPoints) }) })
      : localize('docxEditorResizeImage');
    return staticHtml`<div part="image-tools" role="group" aria-label=${localize('docxEditorImage')}>
      <${buttonTag} part="image-previous" id="tool-image-previous" aria-label=${localize(toolIcons['image-previous'].label)} data-tool-key="image-previous" size="s" appearance="quiet" wrap
        tabindex=${this.tools.toolbarKey === 'image-previous' ? '0' : '-1'} ?disabled=${navigationDisabled}
        @click=${() => this.navigateImage('previous')}>${renderToolIcon('image-previous')}</${buttonTag}>
      <${buttonTag} part="image-next" id="tool-image-next" aria-label=${localize(toolIcons['image-next'].label)} data-tool-key="image-next" size="s" appearance="quiet" wrap
        tabindex=${this.tools.toolbarKey === 'image-next' ? '0' : '-1'} ?disabled=${navigationDisabled}
        @click=${() => this.navigateImage('next')}>${renderToolIcon('image-next')}</${buttonTag}>
      ${this.imageNavigationEmpty ? html`<span part="image-navigation-status">${localize('docxEditorNoImage')}</span>` : nothing}
      ${!image && !this.imageDialog ? nothing : staticHtml`
      <${popoverTag} part="image-resize-popover" popup-role="dialog" placement="bottom-start" top-layer
        aria-label=${localize('docxEditorResizeImage')}
        @lr-show=${(event: Event) => this.openImageDialog(event, 'resize')}
        @lr-after-hide=${() => this.onImageDialogHidden('resize')}>
        <${buttonTag} slot="trigger" part="image-resize-trigger" id="tool-image-resize" data-tool-key="image-resize" size="s" appearance="quiet"
          aria-label=${resizeLabel} tabindex=${this.tools.toolbarKey === 'image-resize' ? '0' : '-1'}
          ?disabled=${!available || this.imageDialog === 'description'}
          @pointerdown=${() => this.prepareImageIntent()} @focusin=${() => this.prepareImageIntent()}
          @blur=${() => { if (!this.imageDialog) this.releaseImageIntent(); }}
          @keydown=${(event: KeyboardEvent) => this.onImageActivationKey(event)}>${renderToolIcon('image-resize')}</${buttonTag}>
        <div part="image-resize-fields" @focusin=${this.onImageFieldFocus} @keydown=${(event: KeyboardEvent) => {
          if (isSubmitKey(event) && event.composedPath().some(node =>
            node instanceof HTMLElement && ['image-width', 'image-height'].includes(node.getAttribute('part') ?? ''))) {
            event.preventDefault(); event.stopPropagation(); this.applyImageResize();
          }
        }}>
          <${numberInputTag} .strings=${this.host.strings} part="image-width" size="s" autofocus label=${localize('docxEditorImageWidth')}
            min="1" max="1440" step="any" inputmode="decimal" without-steppers .value=${this.imageWidth} ?disabled=${fieldsDisabled}
            @lr-input=${(event: CustomEvent<{ value: string }>) => this.changeImageDimension(event, 'width')}></${numberInputTag}>
          <${numberInputTag} .strings=${this.host.strings} part="image-height" size="s" label=${localize('docxEditorImageHeight')}
            min="1" max="1440" step="any" inputmode="decimal" without-steppers .value=${this.imageHeight} ?disabled=${fieldsDisabled}
            @lr-input=${(event: CustomEvent<{ value: string }>) => this.changeImageDimension(event, 'height')}></${numberInputTag}>
          <${checkboxTag} .strings=${this.host.strings} part="image-ratio" size="s" .checked=${this.imageKeepRatio} ?disabled=${fieldsDisabled}
            @lr-change=${(event: CustomEvent<{ checked: boolean }>) => this.changeImageKeepRatio(event.detail.checked)}>${localize('docxEditorImageRatio')}</${checkboxTag}>
          <p part="image-resize-hint">${localize(this.imageDialog === 'resize' && !intentValid ? 'docxEditorImageStale' : 'docxEditorImageSizeHint')}</p>
          <div part="image-resize-actions">
            <${buttonTag} part="image-resize-apply" size="s"
              ?disabled=${!intentValid || !resize || !this.tools.available(resize)}
              @click=${() => this.applyImageResize()}>${localize('docxEditorImageApply')}</${buttonTag}>
            <${buttonTag} part="image-resize-cancel" size="s" appearance="quiet"
              @click=${() => this.closeImageDialog(false)}>${localize('docxEditorCancel')}</${buttonTag}>
          </div>
        </div>
      </${popoverTag}>
      <${popoverTag} part="image-description-popover" popup-role="dialog" placement="bottom-start" top-layer
        aria-label=${localize('docxEditorDescribeImage')}
        @lr-show=${(event: Event) => this.openImageDialog(event, 'description')}
        @lr-after-hide=${() => this.onImageDialogHidden('description')}>
        <${buttonTag} slot="trigger" part="image-description-trigger" id="tool-image-description" data-tool-key="image-description" size="s" appearance="quiet"
          aria-label=${localize('docxEditorDescribeImage')} tabindex=${this.tools.toolbarKey === 'image-description' ? '0' : '-1'}
          ?disabled=${!available || this.imageDialog === 'resize'}
          @pointerdown=${() => this.prepareImageIntent()} @focusin=${() => this.prepareImageIntent()}
          @blur=${() => { if (!this.imageDialog) this.releaseImageIntent(); }}
          @keydown=${(event: KeyboardEvent) => this.onImageActivationKey(event)}>${renderToolIcon('image-description')}</${buttonTag}>
        <div part="image-description-fields" @focusin=${this.onImageFieldFocus} @keydown=${(event: KeyboardEvent) => {
          if (isSubmitKey(event) && event.composedPath().some(node =>
            node instanceof HTMLElement && node.getAttribute('part') === 'image-title')) {
            event.preventDefault(); event.stopPropagation(); this.applyImageDescription();
          }
        }}>
          <${inputTag} .strings=${this.host.strings} part="image-title" size="s" autofocus label=${localize('docxEditorImageTitle')}
            maxlength="256" .value=${this.titleDraft} ?disabled=${fieldsDisabled}
            @lr-input=${(event: CustomEvent<{ value: string }>) => { this.titleDraft = event.detail.value; }}></${inputTag}>
          <${textareaTag} .strings=${this.host.strings} part="image-description" size="s" rows="4" resize="vertical" with-count
            label=${localize('docxEditorImageDescription')} maxlength="2048" .value=${this.descriptionText}
            ?disabled=${fieldsDisabled}
            @lr-input=${(event: CustomEvent<{ value: string }>) => { this.descriptionText = event.detail.value; }}></${textareaTag}>
          <p part="image-description-hint">${localize(this.imageDialog === 'description' && !intentValid ? 'docxEditorImageStale' : 'docxEditorImageDescriptionHint')}</p>
          <div part="image-description-actions">
            <${buttonTag} part="image-description-apply" size="s"
              ?disabled=${!intentValid || !description || !this.tools.available(description)}
              @click=${() => this.applyImageDescription()}>${localize('docxEditorImageApply')}</${buttonTag}>
            <${buttonTag} part="image-description-cancel" size="s" appearance="quiet"
              @click=${() => this.closeImageDialog(false)}>${localize('docxEditorCancel')}</${buttonTag}>
          </div>
        </div>
      </${popoverTag}>
      <${buttonTag} part="image-delete" id="tool-image-delete" data-tool-key="image-delete" size="s" appearance="quiet"
        aria-label=${localize('docxEditorDeleteImage')} tabindex=${this.tools.toolbarKey === 'image-delete' ? '0' : '-1'} ?disabled=${!available || this.imageDialog !== null}
        @pointerdown=${() => this.prepareImageIntent()} @focusin=${() => this.prepareImageIntent()}
        @blur=${() => { if (!this.imageDialog) this.releaseImageIntent(); }}
        @keydown=${(event: KeyboardEvent) => this.onImageActivationKey(event)}
        @click=${() => this.runImageEdit({ type: 'delete-image' })}>${renderToolIcon('image-delete')}</${buttonTag}>
      <span class="tooltips">${this.tools.renderTooltip('image-resize', resizeLabel)}${this.tools.renderTooltip('image-description')}${this.tools.renderTooltip('image-delete')}</span>`}
    </div>`;
  }

  private replacementIntentCurrent(owner: DocxSession, snapshot: DocxSnapshot): boolean {
    const intent = this.imageReplacementIntent;
    return Boolean(intent && intent.session === owner && snapshot.revision?.documentId === intent.revision?.documentId &&
      snapshot.revision?.value === intent.revision?.value && snapshot.selection.version === intent.selectionVersion);
  }
}
