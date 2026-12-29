import { html, nothing, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { live } from 'lit/directives/live.js';
import { styleMap } from '@aceshooting/lyra-ui/utilities/style-map.js';
import { formatNumber } from '@aceshooting/lyra-ui/utilities/format.js';
import type { DocxCommand, DocxEdit, DocxHighlight } from './types.js';
import { type EditorTools, toolState } from './editor-tools.js';
import { returnFocusAfterHide } from './deferred-focus-return.js';
import { toolIcons, type ToolIcon, renderToolIcon } from './editor-icons.js';
import {
  swatchPickerTag, buttonTag, selectTag, optionTag, comboboxTag, numberInputTag, colorPickerTag, popoverTag, inputTag,
} from './editor-tags.js';

const commands: readonly DocxCommand[] = ['bold', 'italic', 'underline', 'strikethrough', 'superscript', 'subscript'];
/** Word's standard text colors; the hex values are the document's own `w:color` vocabulary. */
const textColors = [
  ['#C00000', 'DarkRed'], ['#FF0000', 'Red'], ['#FFC000', 'Orange'], ['#FFFF00', 'Yellow'], ['#92D050', 'LightGreen'],
  ['#00B050', 'Green'], ['#00B0F0', 'LightBlue'], ['#0070C0', 'Blue'], ['#002060', 'DarkBlue'], ['#7030A0', 'Purple'],
  ['#000000', 'Black'], ['#7F7F7F', 'Gray'],
] as const;
/** Word's highlight palette, keyed by its `w:highlight` names. */
const highlightColors = [
  ['yellow', '#FFFF00', 'Yellow'], ['green', '#00FF00', 'BrightGreen'], ['cyan', '#00FFFF', 'Turquoise'],
  ['magenta', '#FF00FF', 'Pink'], ['blue', '#0000FF', 'Blue'], ['red', '#FF0000', 'Red'], ['darkBlue', '#000080', 'DarkBlue'],
  ['darkCyan', '#008080', 'Teal'], ['darkGreen', '#008000', 'Green'], ['darkMagenta', '#800080', 'Violet'],
  ['darkRed', '#800000', 'DarkRed'], ['darkYellow', '#808000', 'DarkYellow'], ['darkGray', '#808080', 'DarkGray'],
  ['lightGray', '#C0C0C0', 'LightGray'], ['black', '#000000', 'Black'],
] as const satisfies readonly (readonly [Exclude<DocxHighlight, 'none'>, string, string])[];
const lineSpacings = [1, 1.15, 1.5, 2, 2.5, 3] as const;
const alignments = ['left', 'center', 'right', 'justify'] as const;
const listKinds = ['bullet', 'numbered'] as const;

export class EditorFormatting {
  private readonly host = this.tools.host;
  private readonly doc = this.tools.doc;

  constructor(
    private readonly tools: EditorTools,
    private readonly search: { readonly findOpen: boolean; closeFind(): void; showFind(): void },
    private readonly actions: {
      retainToolbarSelection(): void;
      runEdit(edit: DocxEdit, returnFocus?: boolean): Promise<boolean>;
      runToolbarCommand(command: DocxCommand): Promise<void>;
    },
  ) {}

  @toolState private paragraphStyleItems: readonly { id: string; label: string }[] = [];
  @toolState private fontFamilyItems: readonly string[] = [];
  /** The pickers whose list leaves entries of the document out. */
  @toolState private stylesCut = false;
  @toolState private fontsCut = false;
  @toolState private linkHref = '';
  @toolState private linkText = '';
  /** Word-style split color tools remember the last applied value; the engine cannot report the current one. */
  @toolState private lastTextColor = '#FF0000';
  @toolState private lastHighlight: Exclude<DocxHighlight, 'none'> = 'yellow';
  private colorItems: {
    text: readonly { readonly value: string; readonly color: string; readonly label: string }[];
    highlight: readonly { readonly value: string; readonly color: string; readonly label: string }[];
  } | null = null;
  private spacingLabels: { locale: string; labels: readonly string[] } | null = null;
  private openPicker: 'paragraph-style' | 'font-family' | null = null;
  pickerFocusReturn = false;

  reset(): void {
    // Tool panels belong to the document they were opened for; none survives a new document or a disconnect.
    for (const part of ['text-color-popover', 'highlight-popover', 'line-spacing-popover', 'link-popover'])
      void this.tools.findEditorPopover(part)?.hide({ focusTrigger: false });
    this.tools.openPanelTrigger = null;
    this.openPicker = null;
    this.pickerFocusReturn = false;
    this.paragraphStyleItems = [];
    this.fontFamilyItems = [];
    this.stylesCut = this.fontsCut = false;
    this.linkHref = '';
    this.linkText = '';
  }

  private loadParagraphStyles(): void {
    this.openPicker = 'paragraph-style';
    this.pickerFocusReturn = false;
    this.actions.retainToolbarSelection();
    const result = this.host.paragraphStyles();
    if (result.ok) { this.paragraphStyleItems = result.value.items; this.stylesCut = result.value.truncated; }
    else this.doc.reportEditRefusal(result.code);
  }

  private loadFontFamilies(): void {
    this.openPicker = 'font-family';
    this.pickerFocusReturn = false;
    this.actions.retainToolbarSelection();
    const result = this.host.fontFamilies();
    if (result.ok) { this.fontFamilyItems = result.value.items; this.fontsCut = result.value.truncated; }
    else this.doc.reportEditRefusal(result.code);
  }

  private onParagraphStyleChange(event: CustomEvent<{ value: string | string[] }>): void {
    if (typeof event.detail.value === 'string' && event.detail.value) {
      if (this.openPicker === 'paragraph-style') this.pickerFocusReturn = true;
      void this.actions.runEdit({ type: 'paragraph-style', styleId: event.detail.value }, false);
    }
  }

  private onFontFamilyChange(event: CustomEvent<{ value: string | string[] }>): void {
    if (typeof event.detail.value === 'string' && event.detail.value) {
      if (this.openPicker === 'font-family') this.pickerFocusReturn = true;
      void this.actions.runEdit({ type: 'font-family', family: event.detail.value }, false);
    }
  }

  private onFontSizeChange(event: CustomEvent<{ value: string }>): void {
    const points = Number(event.detail.value);
    void this.actions.runEdit({ type: 'font-size', points });
  }

  /** Apply a color tool's edit; palette picks close their popover and return to the document. */
  private applyPopoverEdit(edit: DocxEdit, close: string | null): void { void this.settlePopoverEdit(edit, close); }

  /** Swatch state and the closing panel follow only an edit that applied. */
  private async settlePopoverEdit(edit: DocxEdit, close: string | null): Promise<void> {
    const owner = this.doc.session, sequence = this.doc.sourceReadSequence;
    if (!await this.actions.runEdit(edit, false)) return;
    if (edit.type === 'text-color' && edit.color !== 'auto') this.lastTextColor = edit.color;
    if (edit.type === 'highlight' && edit.color !== 'none') this.lastHighlight = edit.color;
    // Only a pick whose panel is still open hides it and returns focus; a panel already closed by the
    // user leaves focus wherever the user put it and never leaks focus return into a later open.
    if (!close) return;
    const popover = this.tools.findEditorPopover(close);
    if (!popover?.open) return;
    const focus = this.tools.trackFocusReturn();
    returnFocusAfterHide(
      popover.hide({ focusTrigger: false }),
      focus,
      () => this.doc.commandOwnerCurrent(owner, sequence) && !popover.open,
      () => this.host.focusEditor(),
    );
  }

  /**
   * A click on an enabled swatch, or a plain Enter/Space on one, applies; arrow keys only move between
   * swatches, and a click on the picker's padding or gaps applies nothing.
   */
  private onSwatchActivation(event: Event, apply: (value: string) => void): void {
    const picker = event.currentTarget as (HTMLElement & { value: string | null; disabled?: boolean }) | null;
    if (event.type === 'keydown') {
      const key = event as KeyboardEvent;
      if ((key.key !== 'Enter' && key.key !== ' ') || key.defaultPrevented || key.isComposing || key.keyCode === 229 ||
          key.repeat || key.ctrlKey || key.metaKey || key.altKey || key.shiftKey) return;
    } else if (event.type !== 'click') return;
    const swatch = event.composedPath().find(node => {
      const element = node as Partial<Element>;
      return typeof element.getAttribute === 'function' && (element.getAttribute('part') ?? '').split(/\s+/u).includes('swatch');
    }) as Element | undefined;
    if (!picker || picker.disabled || !swatch || swatch.hasAttribute('disabled')) return;
    if (event.type === 'keydown') event.preventDefault();
    const value = picker.value;
    if (value) apply(value);
  }

  /** A palette closed without applying shows the last applied color again when it reopens. */
  private resetPaletteDrafts(): void {
    for (const [part, value] of [['text-color-swatches', this.lastTextColor], ['highlight-swatches', this.lastHighlight],
      ['text-color-custom', this.lastTextColor]] as const) {
      const picker = this.host.renderRoot.querySelector?.<HTMLElement & { value: string | null }>(`[part~="${part}"]`);
      if (picker && picker.value !== value) picker.value = value;
    }
  }

  private onCustomColorChange(event: Event): void {
    const color = (event.currentTarget as HTMLElement & { value: string }).value;
    if (/^#[0-9a-f]{6}$/i.test(color)) this.applyPopoverEdit({ type: 'text-color', color }, null);
  }

  private onPickerClosed(picker?: 'paragraph-style' | 'font-family'): void {
    if (picker && this.openPicker === picker) this.openPicker = null;
    this.doc.releaseToolbarSelection();
    this.resetPaletteDrafts();
    if (!this.pickerFocusReturn) return;
    this.pickerFocusReturn = false;
    const owner = this.doc.session, sequence = this.doc.sourceReadSequence;
    const focus = this.tools.trackFocusReturn();
    queueMicrotask(() => {
      const current = !focus.cancelled && this.doc.commandOwnerCurrent(owner, sequence);
      focus.cancel();
      if (current) this.host.focusEditor();
    });
  }

  private openLinkEditor(): void {
    this.actions.retainToolbarSelection();
    this.linkHref = '';
    this.linkText = '';
  }

  closeLinkEditor(returnFocus = true): void {
    const popover = this.tools.findEditorPopover('link-popover');
    if (!popover) return;
    const owner = this.doc.session, sequence = this.doc.sourceReadSequence;
    // Focus returns only while the same document is open and the user has not moved focus meanwhile.
    const focus = returnFocus ? this.tools.trackFocusReturn() : null;
    void popover.hide({ focusTrigger: false }).then(() => {
      this.doc.releaseToolbarSelection();
      const current = focus !== null && !focus.cancelled && this.doc.commandOwnerCurrent(owner, sequence) && !popover.open;
      focus?.cancel();
      if (current) this.host.focusEditor();
    }, () => { focus?.cancel(); });
  }

  private applyLink(): void { void this.settleLink(this.linkEdit()); }

  private removeLink(): void { void this.settleLink({ type: 'remove-link' }); }

  /** The link editor closes only once its edit applied; a refusal keeps the draft for correction. */
  private async settleLink(edit: DocxEdit): Promise<void> {
    if (await this.actions.runEdit(edit, false)) this.closeLinkEditor();
  }

  private linkEdit(): DocxEdit {
    const href = this.linkHref.trim();
    const text = this.linkText;
    return text ? { type: 'link', href, text } : { type: 'link', href };
  }

  renderCommand(command: DocxCommand): TemplateResult {
    const availability = this.doc.snapshot?.commands[command];
    const formatting = command !== 'undo' && command !== 'redo';
    const active = availability?.active, enabled = this.tools.usable(command, availability);
    return staticHtml`<${buttonTag}
      part="format-button"
      id=${`tool-${command}`} aria-label=${this.doc.localize(toolIcons[command].label)}
      data-command=${command}
      data-tool-key=${command}
      data-active=${active === true ? 'true' : 'false'}
      size="s"
      appearance=${active === true ? 'filled' : active === 'mixed' ? 'filled-outlined' : 'quiet'}
      ?disabled=${!enabled}
      tabindex=${enabled && this.tools.toolbarKey === command ? '0' : '-1'}
      .pressed=${formatting ? active === 'mixed' ? 'mixed' : active === true : null}
      @pointerdown=${() => { if (formatting) this.actions.retainToolbarSelection(); }}
      @click=${() => this.actions.runToolbarCommand(command)}
    >${renderToolIcon(command)}</${buttonTag}>`;
  }

  private renderAlignment(value: typeof alignments[number]): TemplateResult {
    const edit: DocxEdit = { type: 'alignment', value };
    const active = this.doc.snapshot?.formatting.alignment === value;
    const key = toolIcons[`alignment-${value}`].label;
    return staticHtml`<${buttonTag} part="edit-button" data-edit="alignment" data-value=${value}
      id=${`tool-alignment-${value}`} aria-label=${this.doc.localize(key)}
      data-tool-key=${`alignment-${value}`}
      size="s" appearance=${active ? 'filled' : 'quiet'} .pressed=${active}
      ?disabled=${!this.tools.available(edit)}
      tabindex=${this.tools.toolbarKey === `alignment-${value}` ? '0' : '-1'}
      @pointerdown=${() => this.actions.retainToolbarSelection()}
      @click=${() => this.actions.runEdit(edit)}>${renderToolIcon(`alignment-${value}`)}</${buttonTag}>`;
  }

  private renderList(kind: typeof listKinds[number]): TemplateResult {
    const edit: DocxEdit = { type: 'toggle-list', kind };
    const active = kind === 'bullet' ? this.doc.snapshot?.formatting.bulletList :
      this.doc.snapshot?.formatting.numberedList;
    return staticHtml`<${buttonTag} part="edit-button" data-edit="toggle-list" data-kind=${kind}
      id=${`tool-list-${kind}`} aria-label=${this.doc.localize(toolIcons[`list-${kind}`].label)}
      data-tool-key=${`toggle-list-${kind}`}
      size="s" appearance=${active ? 'filled' : 'quiet'} .pressed=${Boolean(active)}
      ?disabled=${!this.tools.available(edit)}
      tabindex=${this.tools.toolbarKey === `toggle-list-${kind}` ? '0' : '-1'}
      @pointerdown=${() => this.actions.retainToolbarSelection()}
      @click=${() => this.actions.runEdit(edit)}>${renderToolIcon(`list-${kind}`)}</${buttonTag}>`;
  }

  private renderLimit(shown: number): TemplateResult {
    const text = this.doc.localize('treeLimit', undefined, { count: formatNumber(shown, this.doc.effectiveLocale) });
    return staticHtml`<${optionTag} value=${text} disabled>${text}</${optionTag}>`;
  }

  renderEditingTools(): TemplateResult {
    const { localize } = this.doc;
    const ready = this.doc.snapshot?.status === 'ready';
    const editable = ready && !this.doc.snapshot?.readOnly && !this.doc.snapshot?.composing &&
      this.doc.snapshot?.activity === null;
    const formatting = this.doc.snapshot?.formatting;
    const swatches = this.swatchItems();
    return staticHtml`<div part="editing-tools" role="group" aria-label=${localize('docxEditorFormatting')}>
      <div class="font-tools">
      <${selectTag} .strings=${this.host.strings} part="paragraph-style" data-edit="paragraph-style" size="s" top-layer
        aria-label=${localize('docxEditorParagraphStyle')}
        placeholder=${localize('docxEditorParagraphStyle')}
        .value=${live(formatting?.paragraphStyleId ?? '')} ?disabled=${!editable}
        @pointerdown=${() => this.actions.retainToolbarSelection()}
        @lr-show=${() => this.loadParagraphStyles()}
        @lr-after-hide=${() => this.onPickerClosed('paragraph-style')}
        @lr-change=${(event: CustomEvent<{ value: string | string[] }>) => this.onParagraphStyleChange(event)}>
        ${formatting?.paragraphStyleId && !this.paragraphStyleItems.some(item => item.id === formatting.paragraphStyleId) ?
          staticHtml`<${optionTag} value=${formatting.paragraphStyleId}>${formatting.paragraphStyleId}</${optionTag}>` : nothing}
        ${this.paragraphStyleItems.map(item => staticHtml`<${optionTag} value=${item.id}>${item.label}</${optionTag}>`)}
        ${this.stylesCut ? this.renderLimit(this.paragraphStyleItems.length) : nothing}
      </${selectTag}>
      <${comboboxTag} .strings=${this.host.strings} part="font-family" data-edit="font-family" size="s" top-layer allow-custom-value
        aria-label=${localize('docxEditorFontFamily')}
        placeholder=${localize('docxEditorFontFamily')}
        .value=${live(formatting?.fontFamily ?? '')} ?disabled=${!editable}
        @pointerdown=${() => this.actions.retainToolbarSelection()}
        @lr-show=${() => this.loadFontFamilies()}
        @lr-after-hide=${() => this.onPickerClosed('font-family')}
        @lr-change=${(event: CustomEvent<{ value: string | string[] }>) => this.onFontFamilyChange(event)}>
        ${formatting?.fontFamily && !this.fontFamilyItems.includes(formatting.fontFamily) ?
          staticHtml`<${optionTag} value=${formatting.fontFamily}>${formatting.fontFamily}</${optionTag}>` : nothing}
        ${this.fontFamilyItems.map(family => staticHtml`<${optionTag} value=${family}>${family}</${optionTag}>`)}
        ${this.fontsCut ? this.renderLimit(this.fontFamilyItems.length) : nothing}
      </${comboboxTag}>
      <${numberInputTag} .strings=${this.host.strings} part="font-size" data-edit="font-size" size="s"
        aria-label=${localize('docxEditorFontSize')}
        placeholder=${localize('docxEditorFontSize')}
        min="1" max="1638" step="0.5" inputmode="decimal"
        .value=${live(formatting?.fontSizePoints == null ? '' : String(formatting.fontSizePoints))}
        ?disabled=${!editable}
        @pointerdown=${() => this.actions.retainToolbarSelection()}
        @lr-change=${(event: CustomEvent<{ value: string }>) => this.onFontSizeChange(event)}></${numberInputTag}>
      </div>
      <div part="format-actions">${commands.map(command => this.renderCommand(command))}
        ${this.renderEditButton({ type: 'clear-formatting' }, 'clear-formatting')}</div>
      <div part="alignment-actions" role="group" aria-label=${localize('docxEditorAlignment')}>
        ${alignments.map(value => this.renderAlignment(value))}
      </div>
      <div part="list-actions" role="group" aria-label=${localize('docxEditorLists')}>
        ${listKinds.map(kind => this.renderList(kind))}
        ${this.renderEditButton({ type: 'indent', direction: 'decrease' }, 'indent-decrease')}
        ${this.renderEditButton({ type: 'indent', direction: 'increase' }, 'indent-increase')}
        ${this.renderToolPopover('line-spacing', Boolean(editable) && this.tools.available({ type: 'line-spacing', multiple: 1 }), html`
          <div part="line-spacing-options" role="group" aria-label=${localize('docxEditorLineSpacing')}>
            ${lineSpacings.map((multiple, index) => staticHtml`<${buttonTag} part="line-spacing-option" data-value=${multiple} size="s" appearance="quiet"
              ?disabled=${!editable}
              @click=${() => this.applyPopoverEdit({ type: 'line-spacing', multiple }, 'line-spacing-popover')}>${this.lineSpacingLabels()[index]}</${buttonTag}>`)}
          </div>`)}
      </div>
      <div class="color-tools">
        ${this.renderToolPopover('text-color', Boolean(editable), staticHtml`
          <div part="text-color-fields" class="color-fields">
            <${swatchPickerTag} part="text-color-swatches" size="s" aria-label=${localize('docxEditorTextColor')}
              .items=${swatches.text} .value=${live(this.lastTextColor)} ?disabled=${!editable} .strings=${this.host.strings}
              @click=${(event: Event) => this.onSwatchActivation(event, color => this.applyPopoverEdit({ type: 'text-color', color }, 'text-color-popover'))}
              @keydown=${(event: Event) => this.onSwatchActivation(event, color => this.applyPopoverEdit({ type: 'text-color', color }, 'text-color-popover'))}></${swatchPickerTag}>
            <${buttonTag} part="color-auto" data-edit="text-color-auto" size="s" appearance="quiet"
              ?disabled=${!this.tools.available({ type: 'text-color', color: 'auto' })}
              @click=${() => this.applyPopoverEdit({ type: 'text-color', color: 'auto' }, 'text-color-popover')}>${localize('docxEditorAutomaticColor')}</${buttonTag}>
            <${colorPickerTag} part="text-color-custom" inline size="s" format="hex" without-format-toggle
              label=${localize('docxEditorCustomColor')} .value=${live(this.lastTextColor)} ?disabled=${!editable}
              .strings=${this.host.strings}
              @lr-change=${(event: Event) => this.onCustomColorChange(event)}></${colorPickerTag}>
          </div>`, this.lastTextColor)}
        ${this.renderToolPopover('highlight', Boolean(editable), staticHtml`
          <div part="highlight-fields" class="color-fields">
            <${swatchPickerTag} part="highlight-swatches" size="s" aria-label=${localize('docxEditorHighlight')}
              .items=${swatches.highlight} .value=${live(this.lastHighlight)} ?disabled=${!editable} .strings=${this.host.strings}
              @click=${(event: Event) => this.onSwatchActivation(event, color => this.applyPopoverEdit({ type: 'highlight', color: color as DocxHighlight }, 'highlight-popover'))}
              @keydown=${(event: Event) => this.onSwatchActivation(event, color => this.applyPopoverEdit({ type: 'highlight', color: color as DocxHighlight }, 'highlight-popover'))}></${swatchPickerTag}>
            <${buttonTag} part="highlight-none" size="s" appearance="quiet"
              ?disabled=${!this.tools.available({ type: 'highlight', color: 'none' })}
              @click=${() => this.applyPopoverEdit({ type: 'highlight', color: 'none' }, 'highlight-popover')}>${localize('docxEditorNoHighlight')}</${buttonTag}>
          </div>`, highlightColors.find(([value]) => value === this.lastHighlight)![1])}
      </div>
    </div>`;
  }

  /** Formatted line-spacing multiples cached per locale so keystroke renders skip Intl formatting. */
  private lineSpacingLabels(): readonly string[] {
    const locale = this.doc.effectiveLocale;
    if (this.spacingLabels?.locale !== locale) {
      this.spacingLabels = { locale, labels: lineSpacings.map(multiple => formatNumber(multiple, locale, { minimumFractionDigits: 1 })) };
    }
    return this.spacingLabels.labels;
  }

  /** Swatch items keep their identity until a label changes, without allocating per render when unchanged. */
  private swatchItems() {
    const cached = this.colorItems;
    if (cached &&
        textColors.every(([, name], i) => cached.text[i]!.label === this.doc.localize(`docxEditorColor${name}`)) &&
        highlightColors.every(([, , name], i) => cached.highlight[i]!.label === this.doc.localize(`docxEditorColor${name}`))) {
      return cached;
    }
    const text = textColors.map(([color, name]) => ({ value: color, color, label: this.doc.localize(`docxEditorColor${name}`) }));
    const highlight = highlightColors.map(([value, color, name]) => ({ value, color, label: this.doc.localize(`docxEditorColor${name}`) }));
    this.colorItems = { text, highlight };
    return this.colorItems;
  }

  /** One icon action that edits the current selection and returns to the document. */
  renderEditButton(edit: DocxEdit, icon: ToolIcon): TemplateResult {
    return staticHtml`<${buttonTag} part="edit-button" id=${`tool-${icon}`} data-edit=${edit.type} data-tool-key=${icon}
      size="s" appearance="quiet" aria-label=${this.doc.localize(toolIcons[icon].label)}
      ?disabled=${!this.tools.available(edit)} tabindex=${this.tools.toolbarKey === icon ? '0' : '-1'}
      @pointerdown=${() => this.actions.retainToolbarSelection()}
      @click=${() => this.actions.runEdit(edit)}>${renderToolIcon(icon)}</${buttonTag}>`;
  }

  /** An icon trigger opening a small panel; the selection is leased before focus leaves the document. */
  private renderToolPopover(name: 'text-color' | 'highlight' | 'line-spacing', enabled: boolean, content: TemplateResult, swatch?: string): TemplateResult {
    return staticHtml`<${popoverTag} part=${`${name}-popover`} popup-role="dialog" placement="bottom-start" top-layer
      aria-label=${this.doc.localize(toolIcons[name].label)}
      @lr-show=${() => { this.pickerFocusReturn = false; }}
      @lr-after-hide=${() => this.onPickerClosed()}>
      <${buttonTag} slot="trigger" part=${name} id=${`tool-${name}`} data-tool-key=${name} size="s" appearance="quiet"
        aria-label=${this.doc.localize(toolIcons[name].label)} ?disabled=${!enabled}
        tabindex=${this.tools.toolbarKey === name ? '0' : '-1'}
        @pointerdown=${() => this.actions.retainToolbarSelection()}
        @keydown=${(event: KeyboardEvent) => { if (event.key === 'Enter' || event.key === ' ') this.actions.retainToolbarSelection(); }}>
        <span class="tool-glyph" style=${styleMap(swatch ? { '--_tool-swatch': swatch } : {})}>${renderToolIcon(name)}</span>
      </${buttonTag}>
      ${content}
    </${popoverTag}>`;
  }

  renderDocumentTools(): TemplateResult {
    const ready = this.doc.snapshot?.status === 'ready';
    const editable = ready && !this.doc.snapshot?.readOnly && !this.doc.snapshot?.composing &&
      this.doc.snapshot?.activity === null;
    return staticHtml`      <div class="insert-tools">
      ${this.renderLinkEditor(Boolean(editable))}
      <${buttonTag} part="find-toggle" id="tool-find" aria-label=${this.doc.localize(toolIcons['find'].label)} data-tool-key="find" size="s" appearance=${this.search.findOpen ? 'filled' : 'quiet'}
        tabindex=${this.tools.toolbarKey === 'find' ? '0' : '-1'}
        .pressed=${this.search.findOpen} ?disabled=${!ready}
        @click=${() => { if (this.search.findOpen) this.search.closeFind(); else this.search.showFind(); }}>
        ${renderToolIcon('find')}
      </${buttonTag}>
      </div>
`;
  }

  private renderLinkEditor(editable: boolean): TemplateResult {
    const { localize } = this.doc;
    return staticHtml`<${popoverTag} part="link-popover" data-edit="link" popup-role="dialog" top-layer
      aria-label=${localize('docxEditorLink')}
      @lr-show=${() => this.openLinkEditor()}
      @lr-after-hide=${() => this.doc.releaseToolbarSelection()}>
      <${buttonTag} slot="trigger" part="link-trigger" id="tool-link" aria-label=${localize(toolIcons['link'].label)} data-tool-key="link" size="s" appearance="quiet"
        tabindex=${this.tools.toolbarKey === 'link' ? '0' : '-1'}
        ?disabled=${!editable} @pointerdown=${() => this.actions.retainToolbarSelection()}>
        ${renderToolIcon('link')}
      </${buttonTag}>
      <div part="link-fields">
        <${inputTag} .strings=${this.host.strings} part="link-href" type="text" inputmode="url" size="s" label=${localize('docxEditorLinkUrl')}
          hint=${localize('docxEditorLinkHint')}
          .value=${this.linkHref} @lr-input=${(event: CustomEvent<{ value: string }>) => { this.linkHref = event.detail.value; }}></${inputTag}>
        <${inputTag} .strings=${this.host.strings} part="link-text" size="s" label=${localize('docxEditorLinkText')}
          .value=${this.linkText} @lr-input=${(event: CustomEvent<{ value: string }>) => { this.linkText = event.detail.value; }}></${inputTag}>
        <div part="link-actions">
          <${buttonTag} part="link-apply" size="s" ?disabled=${!this.tools.available(this.linkEdit())}
            @click=${() => this.applyLink()}>${localize('docxEditorApplyLink')}</${buttonTag}>
          <${buttonTag} part="link-remove" data-edit="remove-link" size="s" appearance="quiet"
            ?disabled=${!this.tools.available({ type: 'remove-link' })}
            @click=${() => this.removeLink()}>
            ${localize('docxEditorRemoveLink')}
          </${buttonTag}>
          <${buttonTag} part="link-cancel" size="s" appearance="quiet"
            @click=${() => this.closeLinkEditor()}>${localize('docxEditorCancel')}</${buttonTag}>
        </div>
      </div>
    </${popoverTag}>`;
  }
}
