import { html, nothing, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import type { LyraElement } from '@aceshooting/lyra-ui/utilities/lyra-element.js';
import { isSubmitKey } from './editor-controls.js';
import { imageRatioPartner } from './image-tools.js';
import { captureImageInsertionIntent, imageInsertionDefaults, imageInsertionDraft } from './image-insertion-tools.js';
import { inspectDocxImageForInsertion } from './image-bytes.js';
import { isArrayBuffer } from '../shared/realm-brands.js';
import type { DocxRefusalCode, DocxResult, DocxRevision, DocxSession } from './types.js';
import { type EditorTools, toolState, isToolActivationKey, refused } from './editor-tools.js';
import { toolIcons, renderToolIcon } from './editor-icons.js';
import { buttonTag, numberInputTag, popoverTag, inputTag, checkboxTag, textareaTag } from './editor-tags.js';

export const maxImageBytes = 4 * 1024 * 1024;
type ImageInsertionPhase = 'idle' | 'reading' | 'draft' | 'dispatched';

export class EditorImageInsertion {
  private readonly host = this.tools.host;
  private readonly doc = this.tools.doc;

  constructor(
    private readonly tools: EditorTools,
    private readonly focusFields: (event: FocusEvent) => void,
  ) {}

  @toolState private phase: ImageInsertionPhase = 'idle';
  @toolState private insertionWidth = '';
  @toolState private insertionHeight = '';
  @toolState private insertionKeepRatio = true;
  @toolState private insertTitle = '';
  @toolState private insertDescription = '';
  @toolState private insertionError: DocxRefusalCode | null = null;
  private insertionIntent: ReturnType<typeof captureImageInsertionIntent> = null;
  private defaults: ReturnType<typeof imageInsertionDefaults> = null;
  private insertionBytes: Uint8Array | null = null;
  insertionGeneration = 0;
  private awaitingPicker = false;

  get dialogActive(): boolean { return this.phase === 'reading' || this.phase === 'draft'; }

  get waitingForActivation(): boolean { return this.phase === 'idle' && !!this.insertionIntent; }

  releaseStaleIntent(owner: DocxSession): void {
    if (this.insertionIntent && !this.insertionIntent.valid(owner)) {
      if (this.phase === 'reading' || this.phase === 'idle') this.cancelImageInsertion(false);
      else this.insertionIntent.release();
    }
  }

  releaseIdleIntent(): void {
    if (this.phase === 'idle' && this.insertionIntent) this.cancelImageInsertion(false);
  }

  popover() {
    return this.tools.findEditorPopover('image-insert-dialog');
  }

  resetImageInsertion(hide = true): void {
    this.insertionGeneration++;
    this.tools.cancelInsertionFocusReturn?.();
    this.insertionIntent?.release();
    this.insertionIntent = null;
    this.insertionBytes = null;
    this.defaults = null;
    this.awaitingPicker = false;
    this.phase = 'idle';
    this.insertionWidth = '';
    this.insertionHeight = '';
    this.insertionKeepRatio = true;
    this.insertTitle = '';
    this.insertDescription = '';
    this.insertionError = null;
    const input = this.host.renderRoot.querySelector<HTMLInputElement>('[part="image-insert-file"]');
    if (input) input.value = '';
    if (hide) void this.popover()?.hide({ focusTrigger: false });
  }

  private prepareImageInsertion(): void {
    if (this.phase !== 'idle') return;
    if (this.insertionIntent?.valid(this.doc.session)) return;
    this.resetImageInsertion(false);
    this.doc.releaseToolbarSelection();
    this.insertionIntent = captureImageInsertionIntent(this.doc.session);
  }

  private onImageInsertionKey(event: KeyboardEvent): void {
    if (isToolActivationKey(event))
      this.prepareImageInsertion();
  }

  private openImageInsertionPicker(): void {
    if (this.phase !== 'idle') return;
    this.prepareImageInsertion();
    if (!this.insertionIntent?.valid(this.doc.session) || !this.host.canInsertImage().enabled) {
      this.cancelImageInsertion(false); return;
    }
    const input = this.host.renderRoot.querySelector<HTMLInputElement>('[part="image-insert-file"]');
    if (!input) { this.cancelImageInsertion(false); return; }
    input.value = '';
    this.awaitingPicker = true;
    this.phase = 'reading';
    input.click();
  }

  cancelImageInsertion(returnFocus: boolean): void {
    if (this.phase === 'dispatched' || (!this.insertionIntent && this.phase === 'idle')) return;
    const owner = this.doc.session, selectionVersion = owner?.snapshot().selection.version, popover = this.popover();
    this.resetImageInsertion(false);
    const generation = this.insertionGeneration;
    if (!returnFocus || !popover) { void popover?.hide({ focusTrigger: false }); return; }
    const focus = this.tools.beginFocusReturn('cancelInsertionFocusReturn');
    void popover.hide({ focusTrigger: false }).then(async () => {
      await this.host.updateComplete;
      if (focus.cancelled || !this.host.isConnected || this.doc.session !== owner || generation !== this.insertionGeneration || popover.open) {
        focus.cancel(); return;
      }
      const trigger = this.host.renderRoot.querySelector<LyraElement>('[part="image-insert-trigger"]');
      await trigger?.updateComplete;
      const restore = !focus.cancelled && this.host.isConnected && this.doc.session === owner && generation === this.insertionGeneration &&
        !popover.open && trigger?.isConnected && this.host.renderRoot.contains(trigger) &&
        owner?.snapshot().activity === null && owner.snapshot().selection.version === selectionVersion;
      focus.cancel();
      if (restore) trigger.focus();
    }).catch(focus.cancel);
  }

  private onHide(event: Event): void {
    if (!this.dialogActive) return;
    event.preventDefault();
    const owner = this.doc.session, popover = this.popover();
    this.resetImageInsertion(false);
    const generation = this.insertionGeneration;
    // End the current lifecycle request before closing with explicit focus ownership.
    queueMicrotask(() => {
      if (this.host.isConnected && this.doc.session === owner && generation === this.insertionGeneration &&
          popover === this.popover() && popover?.open) void popover.hide({ focusTrigger: false });
    });
  }

  insertionFeedback(code: DocxRefusalCode): string {
    return this.doc.localize(code === 'resource-limit' ? 'docxEditorImageInsertLimit' :
      code === 'invalid-document' ? 'docxEditorImageInsertInvalid' : code === 'unsupported' ? 'docxEditorImageInsertUnsupported' :
        code === 'stale-selection' || code === 'stale-revision' ? 'docxEditorImageInsertStale' : 'docxEditorImageInsertRefused');
  }

  private recoverInsertionFocus(): void {
    this.tools.recoverLostFocus([
      '[part="image-insert-trigger"]:not([disabled])',
      '[part="toolbar"] [data-tool-key]:not([disabled])',
      '[part="commands-button"]:not([disabled])',
    ], () => this.phase === 'idle');
  }

  private refuseImageInsertion(code: DocxRefusalCode, owner: DocxSession | null, generation: number): void {
    if (!this.host.isConnected || this.doc.session !== owner || this.insertionGeneration !== generation) return;
    this.cancelImageInsertion(false);
    if (!this.host.isConnected || this.doc.session !== owner || this.insertionGeneration !== generation + 1) return;
    this.insertionError = code;
    this.doc.assertiveSink?.announce(this.insertionFeedback(code));
    this.recoverInsertionFocus();
  }

  private readImageInsertionFile = async (event: Event): Promise<void> => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.item(0);
    input.value = '';
    if (!this.awaitingPicker || this.phase !== 'reading') return;
    this.awaitingPicker = false;
    if (!file) { this.cancelImageInsertion(true); return; }
    const owner = this.doc.session, intent = this.insertionIntent, generation = this.insertionGeneration;
    const valid = () => this.host.isConnected && this.doc.session === owner && this.insertionIntent === intent &&
      this.insertionGeneration === generation && this.phase === 'reading' && Boolean(intent?.valid(owner));
    try {
      if (!valid()) { this.refuseImageInsertion('stale-selection', owner, generation); return; }
      if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > maxImageBytes) {
        this.refuseImageInsertion('resource-limit', owner, generation); return;
      }
      await this.host.updateComplete;
      if (!valid()) { this.refuseImageInsertion('stale-selection', owner, generation); return; }
      const popover = this.popover();
      if (!popover) { this.refuseImageInsertion('not-ready', owner, generation); return; }
      await popover.show();
      if (!valid()) { this.refuseImageInsertion('stale-selection', owner, generation); return; }
      if (!popover.open) { this.cancelImageInsertion(false); return; }
      const buffer = await file.arrayBuffer();
      if (!valid()) { this.refuseImageInsertion('stale-selection', owner, generation); return; }
      if (!isArrayBuffer(buffer) || buffer.byteLength < 1 || buffer.byteLength > maxImageBytes) {
        this.refuseImageInsertion('resource-limit', owner, generation); return;
      }
      const inspected = inspectDocxImageForInsertion(new Uint8Array(buffer));
      if (!inspected.ok) { this.refuseImageInsertion(inspected.code, owner, generation); return; }
      const { bytes, metadata } = inspected.value;
      const defaults = imageInsertionDefaults(metadata.pixelWidth, metadata.pixelHeight);
      if (!defaults) { this.refuseImageInsertion('invalid-document', owner, generation); return; }
      if (!valid()) { this.refuseImageInsertion('stale-selection', owner, generation); return; }
      this.insertionBytes = bytes;
      this.defaults = defaults;
      this.insertionWidth = defaults.width;
      this.insertionHeight = defaults.height;
      this.insertionKeepRatio = defaults.ratioAvailable;
      this.insertTitle = '';
      this.insertDescription = '';
      this.phase = 'draft';
      await this.host.updateComplete;
      const active = this.tools.ownFocus();
      if (this.host.isConnected && this.doc.session === owner && generation === this.insertionGeneration && intent?.valid(owner) &&
          this.phase === 'draft' && popover.open && active?.closest('[part="image-insert-dialog"]') === popover)
        this.host.renderRoot.querySelector<HTMLElement>('[part="image-insert-width"]')?.focus();
    } catch {
      this.refuseImageInsertion('invalid-document', owner, generation);
    }
  };

  private changeDimension(event: CustomEvent<{ value: string }>, axis: 'width' | 'height'): void {
    const value = event.detail.value;
    if (axis === 'width') this.insertionWidth = value;
    else this.insertionHeight = value;
    if (!this.insertionKeepRatio || !this.defaults?.ratioAvailable) return;
    const partner = imageRatioPartner(value, axis, this.defaults.original);
    if (axis === 'width') this.insertionHeight = partner ?? '';
    else this.insertionWidth = partner ?? '';
  }

  private dispatch(): void {
    const owner = this.doc.session, intent = this.insertionIntent, generation = this.insertionGeneration;
    const source = this.insertionBytes && imageInsertionDraft(this.insertionBytes, this.insertionWidth,
      this.insertionHeight, this.insertTitle, this.insertDescription);
    if (this.phase !== 'draft' || !owner || !intent?.valid(owner) || !source || !this.host.canInsertImage().enabled) return;
    const popover = this.popover();
    this.phase = 'dispatched';
    this.insertionIntent = null;
    this.insertionBytes = null;
    this.defaults = null;
    this.insertionWidth = ''; this.insertionHeight = ''; this.insertTitle = ''; this.insertDescription = '';
    const focus = this.tools.beginFocusReturn('cancelInsertionFocusReturn');
    const pending = intent.dispatch(source);
    void popover?.hide({ focusTrigger: false });
    const complete = (result: DocxResult<DocxRevision>) => {
      const restoreFocus = !focus.cancelled;
      focus.cancel();
      if (!this.host.isConnected || this.doc.session !== owner || this.insertionGeneration !== generation) return;
      this.phase = 'idle';
      this.insertionError = result.ok ? null : result.code;
      if (result.ok) this.doc.politeSink?.announce(this.doc.localize('docxEditorImageInserted'));
      else this.doc.assertiveSink?.announce(this.insertionFeedback(result.code));
      if (restoreFocus && this.host.isConnected && this.doc.session === owner && this.insertionGeneration === generation) {
        if (result.ok) this.host.focusEditor();
        else this.recoverInsertionFocus();
      }
    };
    void pending.then(complete, () => complete(refused('engine-failed')));
  }

  render(): TemplateResult {
    const { localize } = this.doc;
    const intentValid = this.insertionIntent?.valid(this.doc.session) ?? false;
    const available = this.host.canInsertImage().enabled;
    const reading = this.phase === 'reading';
    const draft = this.phase === 'draft';
    const fieldsDisabled = !draft || !intentValid || !available;
    const source = this.insertionBytes && imageInsertionDraft(this.insertionBytes, this.insertionWidth,
      this.insertionHeight, this.insertTitle, this.insertDescription);
    return staticHtml`<${popoverTag} part="image-insert-dialog" popup-role="dialog" trigger="manual"
      placement="bottom-start" top-layer aria-label=${localize('docxEditorInsertImage')}
      @lr-show=${(event: Event) => {
        if ((!reading && !draft) || !intentValid) event.preventDefault();
      }}
      @lr-hide=${(event: Event) => this.onHide(event)}>
      <${buttonTag} slot="trigger" part="image-insert-trigger" id="tool-image-insert" aria-label=${localize(toolIcons['image-insert'].label)} data-tool-key="image-insert" size="s" appearance="quiet" wrap
        tabindex=${this.tools.toolbarKey === 'image-insert' ? '0' : '-1'}
        ?disabled=${!available || this.phase !== 'idle'}
        @pointerdown=${() => this.prepareImageInsertion()}
        @keydown=${(event: KeyboardEvent) => this.onImageInsertionKey(event)}
        @blur=${() => { if (this.phase === 'idle') this.cancelImageInsertion(false); }}
        @click=${() => this.openImageInsertionPicker()}>${renderToolIcon('image-insert')}</${buttonTag}>
      <div part="image-insert-fields" @focusin=${this.focusFields}
        @keydown=${(event: KeyboardEvent) => {
          if (isSubmitKey(event) && event.composedPath().some(node =>
            node instanceof HTMLElement && ['image-insert-width', 'image-insert-height', 'image-insert-title'].includes(node.getAttribute('part') ?? ''))) {
            event.preventDefault(); event.stopPropagation(); this.dispatch();
          }
        }}>
        ${reading ? html`<p part="image-insert-hint">${localize('docxEditorReadingImage')}</p>` : nothing}
        ${draft ? staticHtml`
          <${numberInputTag} .strings=${this.host.strings} part="image-insert-width" size="s" without-steppers label=${localize('docxEditorImageWidth')}
            min="1" max="1440" step="any" inputmode="decimal" .value=${this.insertionWidth} ?disabled=${fieldsDisabled}
            @lr-input=${(event: CustomEvent<{ value: string }>) => this.changeDimension(event, 'width')}></${numberInputTag}>
          <${numberInputTag} .strings=${this.host.strings} part="image-insert-height" size="s" without-steppers label=${localize('docxEditorImageHeight')}
            min="1" max="1440" step="any" inputmode="decimal" .value=${this.insertionHeight} ?disabled=${fieldsDisabled}
            @lr-input=${(event: CustomEvent<{ value: string }>) => this.changeDimension(event, 'height')}></${numberInputTag}>
          <${checkboxTag} .strings=${this.host.strings} part="image-insert-ratio" size="s" .checked=${this.insertionKeepRatio}
            ?disabled=${fieldsDisabled || !this.defaults?.ratioAvailable}
            @lr-change=${(event: Event) => {
              this.insertionKeepRatio = (event.currentTarget as HTMLElement & { checked: boolean }).checked;
              if (this.insertionKeepRatio && this.defaults?.ratioAvailable)
                this.insertionHeight = imageRatioPartner(this.insertionWidth, 'width', this.defaults.original) ?? '';
            }}>${localize('docxEditorImageRatio')}</${checkboxTag}>
          <p part="image-insert-hint">${localize(!intentValid ? 'docxEditorImageInsertStale' :
            this.defaults?.ratioAvailable ? 'docxEditorImageInsertSizeHint' : 'docxEditorImageInsertRatioUnavailable')}</p>
          <${inputTag} .strings=${this.host.strings} part="image-insert-title" size="s" label=${localize('docxEditorImageTitle')}
            maxlength="256" .value=${this.insertTitle} ?disabled=${fieldsDisabled}
            @lr-input=${(event: CustomEvent<{ value: string }>) => { this.insertTitle = event.detail.value; }}></${inputTag}>
          <${textareaTag} .strings=${this.host.strings} part="image-insert-description" size="s" with-count label=${localize('docxEditorImageDescription')}
            rows="4" resize="vertical" maxlength="2048" .value=${this.insertDescription} ?disabled=${fieldsDisabled}
            @lr-input=${(event: CustomEvent<{ value: string }>) => { this.insertDescription = event.detail.value; }}></${textareaTag}>
          <p part="image-insert-hint">${localize('docxEditorImageInsertMetadataHint')}</p>
          <p part="image-insert-hint">${localize('docxEditorImageInsertScopeHint')}</p>` : nothing}
        <div part="image-insert-actions">
          ${draft ? staticHtml`<${buttonTag} part="image-insert-apply" size="s" wrap ?disabled=${fieldsDisabled || !source}
            @click=${() => this.dispatch()}>${localize('docxEditorInsertImage')}</${buttonTag}>` : nothing}
          ${reading || draft ? staticHtml`<${buttonTag} part="image-insert-cancel" size="s" appearance="quiet" ?autofocus=${reading}
            @click=${() => this.cancelImageInsertion(true)}>${localize('docxEditorCancel')}</${buttonTag}>` : nothing}
        </div>
      </div>
    </${popoverTag}>
    <input part="image-insert-file" type="file" accept=".png,.jpg,.jpeg,.gif,image/png,image/jpeg,image/gif"
      tabindex="-1" aria-hidden="true" @change=${this.readImageInsertionFile}
      @cancel=${() => { if (this.awaitingPicker) this.cancelImageInsertion(true); }}>
    ${this.insertionError ? html`<p part="image-insert-status">${this.insertionFeedback(this.insertionError)}</p>` : nothing}`;
  }
}
