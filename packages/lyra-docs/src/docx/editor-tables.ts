import { html, nothing, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { formatNumber } from '@aceshooting/lyra-ui/utilities/format.js';
import { isSubmitKey } from './editor-controls.js';
import { refreshInternalDocxTableLabels } from './session-bridge.js';
import { captureTableToolIntent, tableInsertDraft } from './table-tools.js';
import { returnFocusAfterHide } from './deferred-focus-return.js';
import type { DocxRevision, DocxSession, DocxTableAction } from './types.js';
import { type EditorTools, toolState, settleCommand, isToolActivationKey, refused } from './editor-tools.js';
import { toolIcons, renderToolIcon } from './editor-icons.js';
import { buttonTag, selectTag, optionTag, numberInputTag, popoverTag, inputTag } from './editor-tags.js';

const verticalAlignments = ['top', 'center', 'bottom'] as const;
const borderTargets = ['all', 'outside', 'inside', 'top', 'bottom', 'left', 'right'] as const;
const borderStyles = ['none', 'single', 'dashed', 'dotted', 'double', 'triple', 'thick'] as const;
const tableActions = [
  ['row-above', { type: 'insert-table-row', where: 'above' }, 'docxEditorTableRowAbove'],
  ['row-below', { type: 'insert-table-row', where: 'below' }, 'docxEditorTableRowBelow'],
  ['column-left', { type: 'insert-table-column', where: 'left' }, 'docxEditorTableColumnLeft'],
  ['column-right', { type: 'insert-table-column', where: 'right' }, 'docxEditorTableColumnRight'],
  ['delete-row', { type: 'delete-table-row' }, 'docxEditorTableDeleteRow'],
  ['delete-column', { type: 'delete-table-column' }, 'docxEditorTableDeleteColumn'],
  ['delete-table', { type: 'delete-table' }, 'docxEditorTableDelete'],
] as const;

export class EditorTables {
  private readonly host = this.tools.host;
  private readonly doc = this.tools.doc;

  constructor(private readonly tools: EditorTools) {}

  @toolState private rows = '2';
  @toolState private columns = '2';
  @toolState dialogOpen = false;
  private insertIntent: ReturnType<typeof captureTableToolIntent> = null;
  /** The intent of the last edit. A double click or a second Enter must not use it again. */
  private spentInsertIntent: ReturnType<typeof captureTableToolIntent> = null;
  private insertEditRunning = false;
  private dialogGeneration = 0;
  private labels: { session: DocxSession; row: string; column: string } | null = null;
  @toolState private formattingOpen = false;
  @toolState private vertical: typeof verticalAlignments[number] = 'top';
  @toolState private shading = '';
  @toolState private width = '';
  @toolState private borderTarget: typeof borderTargets[number] = 'all';
  @toolState private borderStyle: typeof borderStyles[number] = 'single';
  @toolState private borderWidth = '1';
  @toolState private borderColor = 'auto';
  private formattingIntent: ReturnType<typeof captureTableToolIntent> = null;

  reset(): void {
    this.dialogGeneration++;
    this.formattingIntent?.release();
    this.formattingIntent = null;
    this.formattingOpen = false;
    void this.tools.findEditorPopover('table-format-popover')?.hide({ focusTrigger: false });
    this.tools.cancelTableFocusReturn?.();
    this.releaseInsertIntent();
    this.dialogOpen = false;
    this.rows = '2';
    this.columns = '2';
    this.labels = null;
    void this.insertPopover()?.hide({ focusTrigger: false });
  }

  releaseStaleIntents(owner: DocxSession): void {
    if (this.insertIntent && !this.insertIntent.valid(owner)) this.insertIntent.release();
    if (this.formattingIntent && !this.formattingIntent.valid(owner)) this.formattingIntent.release();
  }

  releaseIdleIntents(): void {
    if (!this.dialogOpen) this.releaseInsertIntent();
    if (!this.formattingOpen) this.releaseFormattingIntent();
  }

  refreshLabels(): void {
    const session = this.doc.session;
    if (!session) return;
    const row = this.doc.localize('docxEditorTableRowBelow');
    const column = this.doc.localize('docxEditorTableColumnRight');
    const previous = this.labels;
    if (previous?.session === session && previous.row === row && previous.column === column) return;
    if (refreshInternalDocxTableLabels(session, { insertRowBelow: row, insertColumnRight: column }))
      this.labels = { session, row, column };
  }

  private insertPopover() {
    return this.tools.findEditorPopover('table-insert-popover');
  }

  private releaseInsertIntent(): void {
    this.insertIntent?.release();
    this.insertIntent = null;
  }

  private releaseFormattingIntent(): void {
    this.formattingIntent?.release();
    this.formattingIntent = null;
  }

  private prepareInsertIntent(): void {
    if (this.dialogOpen || (this.insertEditRunning && this.insertIntent)) return;
    this.doc.releaseToolbarSelection();
    this.releaseInsertIntent();
    this.insertIntent = captureTableToolIntent(this.doc.session);
  }

  private onActivationKey(event: KeyboardEvent): void {
    if (isToolActivationKey(event)) this.prepareInsertIntent();
  }

  private openDialog(event: Event): void {
    if (!this.insertIntent?.valid(this.doc.session)) { event.preventDefault(); this.releaseInsertIntent(); return; }
    this.dialogGeneration++;
    this.tools.cancelTableFocusReturn?.();
    this.rows = '2';
    this.columns = '2';
    this.dialogOpen = true;
    this.doc.clearEditError();
  }

  private onDialogHidden(): void {
    if (this.insertPopover()?.open) return;
    this.dialogOpen = false;
    this.releaseInsertIntent();
  }

  closeDialog(returnToEditor: boolean): void {
    this.tools.cancelTableFocusReturn?.();
    const session = this.doc.session;
    const generation = this.dialogGeneration;
    const selectionVersion = session?.snapshot().selection.version;
    const popover = this.insertPopover();
    if (!popover) return;
    const focus = this.tools.beginFocusReturn('cancelTableFocusReturn');
    this.tools.hideThenReturnFocus(popover, focus, session, selectionVersion, () => generation === this.dialogGeneration,
      returnToEditor, '[part="table-insert-trigger"]');
  }

  private async runTableEdit(action: DocxTableAction, fromDialog = false): Promise<void> {
    const session = this.doc.session, sequence = this.doc.sourceReadSequence, generation = this.dialogGeneration;
    const intent = this.insertIntent;
    if (intent && intent === this.spentInsertIntent) return;
    this.spentInsertIntent = intent;
    this.insertEditRunning = true;
    const result = intent ? await settleCommand(() => intent.execute(session, action)) : refused<DocxRevision>('stale-selection');
    if (this.spentInsertIntent === intent) this.insertEditRunning = false;
    if (!this.doc.commandOwnerCurrent(session, sequence) || this.insertIntent !== intent || generation !== this.dialogGeneration) return;
    this.doc.syncSession();
    if (!this.doc.commandOwnerCurrent(session, sequence) || this.insertIntent !== intent || generation !== this.dialogGeneration) return;
    if (result.ok) {
      this.doc.clearEditError();
      if (fromDialog) this.closeDialog(true);
      else if (this.host.isConnected && this.doc.session === session) this.host.focusEditor();
    } else this.doc.reportEditRefusal(result.code);
    if (!fromDialog && this.insertIntent === intent) this.releaseInsertIntent();
  }

  private insertTable(): void {
    const action = tableInsertDraft(this.rows, this.columns);
    if (!action) return;
    void this.runTableEdit(action, true);
  }

  private prepareFormatting(): void {
    if (this.formattingIntent?.valid(this.doc.session)) return;
    this.releaseFormattingIntent();
    this.doc.releaseToolbarSelection();
    this.formattingIntent = captureTableToolIntent(this.doc.session);
  }

  private closeFormatting(returnToEditor: boolean): void {
    const owner = this.doc.session;
    const popover = this.tools.findEditorPopover('table-format-popover');
    this.formattingOpen = false;
    this.releaseFormattingIntent();
    if (!popover) return;
    const version = owner?.snapshot().selection.version;
    const focus = this.tools.trackFocusReturn();
    returnFocusAfterHide(
      popover.hide({ focusTrigger: false }), focus,
      () => this.host.isConnected && this.doc.session === owner && !popover.open &&
        owner?.snapshot().selection.version === version,
      () => {
        if (returnToEditor) this.host.focusEditor();
        else this.host.renderRoot.querySelector<HTMLElement>('[part="table-format-trigger"]')?.focus();
      },
    );
  }

  private async runFormatting(action: DocxTableAction): Promise<void> {
    const owner = this.doc.session, intent = this.formattingIntent, sequence = this.doc.sourceReadSequence;
    if (!intent?.valid(owner)) return;
    const result = await settleCommand(() => intent.execute(owner, action));
    if (!this.doc.commandOwnerCurrent(owner, sequence) || this.formattingIntent !== intent) return;
    this.doc.syncSession();
    if (!this.doc.commandOwnerCurrent(owner, sequence) || this.formattingIntent !== intent) return;
    if (!result.ok) {
      this.doc.reportEditRefusal(result.code);
      if (result.code !== 'stale-selection' && result.code !== 'stale-revision' && result.code !== 'destroyed') {
        this.formattingIntent = captureTableToolIntent(owner);
      } else {
        this.formattingIntent = null;
      }
      this.tools.recoverLostFocus(
        ['[part="table-format-cancel"]:not([disabled])', '[part="table-format-trigger"]:not([disabled])'],
        () => this.formattingOpen,
      );
      return;
    }
    this.doc.clearEditError();
    this.closeFormatting(true);
  }

  private renderFormatting(): TemplateResult {
    const { localize } = this.doc;
    if (!this.doc.snapshot?.table) return html``;
    const valid = this.formattingIntent?.valid(this.doc.session) ?? false;
    const enabled = (action: DocxTableAction) => valid && this.tools.available(action);
    const number = (value: string) => /^\d+(?:\.\d{1,3})?$/.test(value) ? Number(value) : NaN;
    const shading: DocxTableAction = { type: 'table-cell-shading', color: this.shading };
    const alignment: DocxTableAction = { type: 'table-cell-alignment', value: this.vertical };
    const width: DocxTableAction = { type: 'table-width', widthPoints: number(this.width) };
    const border: DocxTableAction = this.borderStyle === 'none' ? { type: 'table-cell-borders', target: this.borderTarget, style: 'none' } :
      { type: 'table-cell-borders', target: this.borderTarget, style: this.borderStyle,
        widthPoints: number(this.borderWidth), color: this.borderColor };
    const apply = (action: DocxTableAction, key: string, part: string) => staticHtml`<${buttonTag} part=${part} size="s" appearance="quiet"
      ?disabled=${!enabled(action)} @click=${() => this.runFormatting(action)}>${localize(key)}</${buttonTag}>`;
    return staticHtml`<${popoverTag} part="table-format-popover" popup-role="dialog" placement="bottom-start" top-layer
      aria-label=${localize('docxEditorTableFormat')}
      @lr-show=${(event: Event) => {
        if (event.target !== event.currentTarget) return;
        this.prepareFormatting();
        if (!this.formattingIntent?.valid(this.doc.session)) event.preventDefault();
        else this.formattingOpen = true;
      }}
      @lr-after-hide=${(event: Event) => {
        if (event.target !== event.currentTarget) return;
        this.formattingOpen = false;
        this.formattingIntent?.release();
        this.formattingIntent = null;
      }}>
      <${buttonTag} slot="trigger" part="table-format-trigger" size="s" appearance="quiet" id="tool-table-format" data-tool-key="table-format" aria-label=${localize('docxEditorTableFormat')}
        tabindex=${this.tools.toolbarKey === 'table-format' ? '0' : '-1'} ?disabled=${!this.tools.available({ type: 'table-cell-alignment', value: 'top' })}
        @pointerdown=${() => this.prepareFormatting()} @focusin=${() => this.prepareFormatting()}
        @blur=${() => { if (!this.formattingOpen) this.releaseFormattingIntent(); }}
        @keydown=${(event: KeyboardEvent) => { if (isToolActivationKey(event)) this.prepareFormatting(); }}>${renderToolIcon('table-format')}</${buttonTag}>
      <div part="table-format-fields">
        <p>${localize(this.formattingOpen && !valid ? 'docxEditorTableStale' : 'docxEditorTableFormatHint')}</p>
        <div part="table-format-actions">
          ${apply({ type: 'table-header-row', enabled: true }, 'docxEditorTableHeaderOn', 'table-header-on')}
          ${apply({ type: 'table-header-row', enabled: false }, 'docxEditorTableHeaderOff', 'table-header-off')}
        </div>
        <${selectTag} .strings=${this.host.strings} part="table-vertical" size="s" label=${localize('docxEditorTableVertical')} .value=${this.vertical}
          ?disabled=${!valid} @lr-change=${(event: CustomEvent<{ value: string }>) => {
            const value = event.detail.value as typeof this.vertical;
            if (verticalAlignments.includes(value)) this.vertical = value;
          }}>${verticalAlignments.map(value => staticHtml`<${optionTag} value=${value}>
            ${localize(value === 'top' ? 'docxEditorTableTop' : value === 'center' ? 'docxEditorTableMiddle' : 'docxEditorTableBottom')}</${optionTag}>`)}</${selectTag}>
        ${apply(alignment, 'docxEditorTableApplyAlignment', 'table-alignment-apply')}
        <${inputTag} .strings=${this.host.strings} part="table-shading" size="s" label=${localize('docxEditorTableShading')} .value=${this.shading}
          maxlength="7" ?disabled=${!valid} @lr-input=${(event: CustomEvent<{ value: string }>) => { this.shading = event.detail.value; }}></${inputTag}>
        <div part="table-format-actions">${apply(shading, 'docxEditorTableApplyShading', 'table-shading-apply')}
          ${apply({ type: 'table-cell-shading', color: null }, 'docxEditorTableClearShading', 'table-shading-clear')}</div>
        <${numberInputTag} .strings=${this.host.strings} part="table-width" size="s" label=${localize('docxEditorTableWidth')} hint=${localize('docxEditorTableWidthHint')}
          min="15" max="1440" step="0.05" .value=${this.width} ?disabled=${!valid}
          @lr-input=${(event: CustomEvent<{ value: string }>) => { this.width = event.detail.value; }}></${numberInputTag}>
        ${apply(width, 'docxEditorTableApplyWidth', 'table-width-apply')}
        <${selectTag} .strings=${this.host.strings} part="table-border-target" size="s" label=${localize('docxEditorTableBorderTarget')} .value=${this.borderTarget}
          ?disabled=${!valid} @lr-change=${(event: CustomEvent<{ value: string }>) => {
            const value = event.detail.value as typeof this.borderTarget;
            if (borderTargets.includes(value)) this.borderTarget = value;
          }}>${borderTargets.map(value => staticHtml`<${optionTag} value=${value}>
            ${localize(`docxEditorTableBorder${value[0]!.toUpperCase()}${value.slice(1)}`)}</${optionTag}>`)}</${selectTag}>
        <${selectTag} .strings=${this.host.strings} part="table-border-style" size="s" label=${localize('docxEditorTableBorderStyle')} .value=${this.borderStyle}
          ?disabled=${!valid} @lr-change=${(event: CustomEvent<{ value: string }>) => {
            const value = event.detail.value as typeof this.borderStyle;
            if (borderStyles.includes(value)) this.borderStyle = value;
          }}>${borderStyles.map(value => staticHtml`<${optionTag} value=${value}>
            ${localize(`docxEditorTableBorder${value[0]!.toUpperCase()}${value.slice(1)}`)}</${optionTag}>`)}</${selectTag}>
        <${numberInputTag} .strings=${this.host.strings} part="table-border-width" size="s" label=${localize('docxEditorTableBorderWidth')}
          min="0.25" max="12" step="0.125" .value=${this.borderWidth} ?disabled=${!valid || this.borderStyle === 'none'}
          @lr-input=${(event: CustomEvent<{ value: string }>) => { this.borderWidth = event.detail.value; }}></${numberInputTag}>
        <${inputTag} .strings=${this.host.strings} part="table-border-color" size="s" label=${localize('docxEditorTableBorderColor')} maxlength="7"
          .value=${this.borderColor} ?disabled=${!valid || this.borderStyle === 'none'}
          @lr-input=${(event: CustomEvent<{ value: string }>) => { this.borderColor = event.detail.value; }}></${inputTag}>
        <div part="table-format-actions">
          ${apply(border, 'docxEditorTableApplyBorders', 'table-border-apply')}
          <${buttonTag} part="table-format-cancel" size="s" appearance="quiet"
            @click=${() => this.closeFormatting(false)}>${localize('docxEditorCancel')}</${buttonTag}>
        </div>
      </div>
    </${popoverTag}><span class="tooltips">${this.tools.renderTooltip('table-format')}</span>`;
  }

  render(): TemplateResult {
    const { localize } = this.doc;
    const draft = tableInsertDraft(this.rows, this.columns);
    const intentValid = this.insertIntent?.valid(this.doc.session) ?? false;
    const table = this.doc.snapshot?.table;
    const number = (value: number) => formatNumber(value, this.doc.effectiveLocale);
    const dimensions = table ? localize('docxEditorTableDimensions', undefined, {
      rows: localize('docxEditorTableRowCount', undefined, { count: number(table.rows), pluralCount: table.rows }),
      columns: localize('docxEditorTableColumnCount', undefined, { count: number(table.columns), pluralCount: table.columns }),
    }) : '';
    const cell = table?.rowIndex != null && table.columnIndex != null ? localize('docxEditorTableCell', undefined,
      { row: number(table.rowIndex + 1), column: number(table.columnIndex + 1) }) : '';
    const summary = dimensions && cell ? localize('docxEditorTableContext', undefined, { dimensions, cell }) : dimensions;
    return staticHtml`<div part="table-tools" role="group" aria-label=${localize('docxEditorTable')}>
      <${popoverTag} part="table-insert-popover" popup-role="dialog" placement="bottom-start" top-layer
        aria-label=${localize('docxEditorInsertTable')}
        @lr-show=${(event: Event) => this.openDialog(event)} @lr-after-hide=${() => this.onDialogHidden()}>
        <${buttonTag} slot="trigger" part="table-insert-trigger" id="tool-table-insert" aria-label=${localize(toolIcons['table-insert'].label)} data-tool-key="table-insert" size="s" appearance="quiet"
          tabindex=${this.tools.toolbarKey === 'table-insert' ? '0' : '-1'}
          ?disabled=${!this.tools.available({ type: 'insert-table', rows: 2, columns: 2 })}
          @pointerdown=${() => this.prepareInsertIntent()} @focusin=${() => this.prepareInsertIntent()}
          @blur=${() => { if (!this.dialogOpen) this.releaseInsertIntent(); }}
          @keydown=${(event: KeyboardEvent) => this.onActivationKey(event)}>${renderToolIcon('table-insert')}</${buttonTag}>
        <div part="table-fields" @keydown=${(event: KeyboardEvent) => {
          if (isSubmitKey(event) && event.composedPath().some(node => node instanceof HTMLElement &&
              ['table-rows', 'table-columns'].includes(node.getAttribute('part') ?? ''))) {
            event.preventDefault(); event.stopPropagation(); this.insertTable();
          }
        }}>
          <${numberInputTag} .strings=${this.host.strings} part="table-rows" size="s" autofocus label=${localize('docxEditorTableRows')}
            min="1" max="20" step="1" .value=${this.rows}
            @lr-input=${(event: CustomEvent<{ value: string }>) => { this.rows = event.detail.value; }}></${numberInputTag}>
          <${numberInputTag} .strings=${this.host.strings} part="table-columns" size="s" label=${localize('docxEditorTableColumns')}
            min="1" max="20" step="1" .value=${this.columns}
            @lr-input=${(event: CustomEvent<{ value: string }>) => { this.columns = event.detail.value; }}></${numberInputTag}>
          <p part="table-hint">${localize(this.dialogOpen && !intentValid ? 'docxEditorTableStale' : 'docxEditorTableSizeHint')}</p>
          <div part="table-dialog-actions">
            <${buttonTag} part="table-insert-apply" size="s"
              ?disabled=${!intentValid || !draft || !this.tools.available(draft)}
              @click=${() => this.insertTable()}>${localize('docxEditorInsertTable')}</${buttonTag}>
            <${buttonTag} part="table-insert-cancel" size="s" appearance="quiet"
              @click=${() => this.closeDialog(false)}>${localize('docxEditorCancel')}</${buttonTag}>
          </div>
        </div>
      </${popoverTag}>
      ${table ? html`<span part="table-context">${summary}</span>
        <div part="table-actions">${tableActions.map(([key, action, label]) => staticHtml`
          <${buttonTag} part="table-button" id=${`tool-table-${key}`} data-table-action=${key} data-tool-key=${`table-${key}`} size="s" appearance="quiet"
            aria-label=${localize(label)}
            tabindex=${this.tools.toolbarKey === `table-${key}` ? '0' : '-1'} ?disabled=${!this.tools.available(action)}
            @pointerdown=${() => this.prepareInsertIntent()} @focusin=${() => this.prepareInsertIntent()}
            @blur=${() => { if (!this.dialogOpen) this.releaseInsertIntent(); }}
            @keydown=${(event: KeyboardEvent) => this.onActivationKey(event)}
            @click=${() => this.runTableEdit(action)}>${renderToolIcon(`table-${key}`)}</${buttonTag}>`)}
          <span class="tooltips">${tableActions.map(([key]) => this.tools.renderTooltip(`table-${key}`))}</span>${this.renderFormatting()}</div>` : nothing}
    </div>`;
  }
}
