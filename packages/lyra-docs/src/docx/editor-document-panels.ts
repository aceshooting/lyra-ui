import { html, nothing, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import type { DocxOutline, DocxDocumentInspection, DocxDocumentDiagnostic, DocxDocumentCapability } from './document-inspection-types.js';
import { DOCX_REVIEW_LIMITS, type DocxReviewReport, type DocxReviewDecision } from './review-types.js';
import type { DocxAction, DocxRevision, DocxSnapshot } from './types.js';
import { loadDocumentControls } from './editor-controls.js';
import { type EditorTools, type CommandIntent, toolState } from './editor-tools.js';
import { buttonTag, inputTag, textareaTag } from './editor-tags.js';

type DocumentPanel = 'outline' | 'checks' | 'review';

export class EditorDocumentPanels {
  private readonly host = this.tools.host;
  private readonly doc = this.tools.doc;

  constructor(private readonly tools: EditorTools) {}

  @toolState documentPanel: DocumentPanel | null = null;
  @toolState private outlineReport: DocxOutline | null = null;
  @toolState private inspectionReport: DocxDocumentInspection | null = null;
  @toolState private reviewReport: DocxReviewReport | null = null;
  @toolState private reviewAuthor = '';
  @toolState private reviewText = '';
  @toolState private reviewReplyId: string | null = null;
  @toolState private reviewHadTextSelection = false;
  private reviewIntent: CommandIntent | null = null;
  private panelGeneration = 0;
  reviewOpenedByPointer = false;

  reset(): void {
    this.closeDocumentPanel();
    this.invalidateReports();
    this.reviewText = '';
  }

  releaseStaleIntent(next: DocxSnapshot): void {
    if (this.reviewIntent && (next.selection.version !== this.reviewIntent.selectionVersion ||
        next.revision?.documentId !== this.reviewIntent.revision?.documentId || next.revision?.value !== this.reviewIntent.revision?.value)) {
      this.reviewIntent.lease?.release();
      this.reviewIntent.lease = null;
    }
  }

  invalidateReports(): void {
    this.outlineReport = null;
    this.inspectionReport = null;
    this.reviewReport = null;
    this.reviewReplyId = null;
  }

  /** Review opens on pointerdown so the selection is captured first; the click that follows is not a second toggle,
   *  but moves focus to the panel again: the press itself focused the toggle after the panel had taken focus. */
  toggleDocumentPanel(panel: DocumentPanel): void {
    const openedByPointer = this.reviewOpenedByPointer;
    this.reviewOpenedByPointer = false;
    if (this.documentPanel !== panel) this.showDocumentPanel(panel);
    else if (panel === 'review' && openedByPointer) this.host.renderRoot.querySelector<HTMLElement>('[part="document-panel-heading"]')?.focus();
    else this.closeDocumentPanel();
  }

  closeDocumentPanel(): void {
    this.panelGeneration++;
    this.tools.cancelDocumentPanelFocus?.();
    this.documentPanel = null;
    this.reviewIntent?.lease?.release();
    this.reviewIntent = null;
    this.reviewReplyId = null;
    this.reviewHadTextSelection = false;
  }

  showDocumentPanel(
    panel: DocumentPanel,
    original?: CommandIntent,
    pendingFocus?: ReturnType<EditorTools['beginFocusReturn']>,
  ): void {
    if (!this.tools.canNavigate()) { pendingFocus?.cancel(); original?.lease?.release(); return; }
    if (this.documentPanel !== null || this.reviewIntent !== null || !pendingFocus) this.closeDocumentPanel();
    else this.panelGeneration++;
    const owner = this.doc.session;
    if (panel === 'review') {
      if (!original) this.doc.releaseToolbarSelection();
      const retained = original ? null : owner?.retainSelection();
      const snapshot = owner?.snapshot();
      this.reviewHadTextSelection = snapshot?.selection.kind === 'text';
      this.reviewIntent = original ?? { session: owner, revision: snapshot?.revision ?? null,
        selectionVersion: snapshot?.selection.version ?? 0, lease: retained?.ok ? retained.value : null };
    } else original?.lease?.release();
    if (!this.host.isConnected || this.doc.session !== owner) { pendingFocus?.cancel(); this.closeDocumentPanel(); return; }
    const generation = this.panelGeneration;
    const focus = pendingFocus ?? this.tools.beginFocusReturn('cancelDocumentPanelFocus');
    this.documentPanel = panel;
    if (panel === 'review') void loadDocumentControls('input', 'textarea');
    this.refresh();
    void this.host.updateComplete.then(() => {
      const current = !focus.cancelled && this.host.isConnected && this.doc.session === owner && this.documentPanel === panel &&
        generation === this.panelGeneration;
      focus.cancel();
      if (current) this.host.renderRoot.querySelector<HTMLElement>('[part="document-panel-heading"]')?.focus();
    }, focus.cancel);
  }

  refresh(): void {
    if (!this.tools.canNavigate() || !this.documentPanel) return;
    const owner = this.doc.session, panel = this.documentPanel;
    const result = panel === 'outline' ? this.host.outline() : panel === 'checks' ? this.host.inspectDocument() : this.host.review();
    if (!this.host.isConnected || this.doc.session !== owner || this.documentPanel !== panel) return;
    if (!result.ok) { this.doc.reportEditRefusal(result.code); return; }
    const revision = owner?.snapshot().revision;
    if (!revision || revision.documentId !== result.value.revision.documentId || revision.value !== result.value.revision.value) return;
    if (panel === 'outline') this.outlineReport = result.value as DocxOutline;
    if (panel === 'checks') this.inspectionReport = result.value as DocxDocumentInspection;
    if (panel === 'review') { this.reviewReport = result.value as DocxReviewReport; this.reviewReplyId = null; }
    this.doc.clearEditError();
  }

  private navigateDocumentTarget(kind: DocumentPanel, id: string, revision: DocxRevision): void {
    if (!this.tools.canNavigate()) return;
    const owner = this.doc.session;
    const result = kind === 'outline' ? owner?.selectOutlineItem(id, { expectedRevision: revision }) :
      kind === 'checks' ? owner?.selectDiagnostic(id, { expectedRevision: revision }) : owner?.selectReviewItem(id, { expectedRevision: revision });
    if (!this.host.isConnected || this.doc.session !== owner || !result) return;
    if (!result.ok) this.doc.reportEditRefusal(result.code);
    else { this.doc.clearEditError(); this.host.focusEditor(); }
  }

  private capabilityName(code: string | number | undefined): string {
    return this.doc.localize(code === 'body-headings' ? 'docxEditorCapabilityHeadings' :
      code === 'inline-image-descriptions' ? 'docxEditorCapabilityImages' : 'docxEditorCapabilityTables');
  }

  private diagnosticText(item: DocxDocumentDiagnostic): string {
    const { localize } = this.doc;
    if (item.rule === 'heading-level-skipped') return localize('docxEditorCheckHeading', undefined, { ...item.data });
    if (item.rule === 'image-description-missing') return localize('docxEditorCheckImage');
    if (item.rule === 'table-header-missing') return localize('docxEditorCheckTable');
    return localize('docxEditorCheckUnsupported', undefined, { family: this.capabilityName(item.data['family']) });
  }

  private capabilityText(item: DocxDocumentCapability): string {
    const { localize } = this.doc;
    const name = this.capabilityName(item.code);
    const fact = (value: DocxDocumentCapability['preserved']) => localize(value === 'supported' ?
      'docxEditorCapabilitySupported' : value === 'unsupported' ? 'docxEditorCapabilityUnsupported' : 'docxEditorCapabilityUnverified');
    return localize('docxEditorCapabilityFact', undefined, { name, count: item.count,
      preserved: fact(item.preserved), renderable: fact(item.renderable), editable: fact(item.editable) });
  }

  private chooseReviewReply(id: string, report: DocxReviewReport): void {
    const owner = this.doc.session, focus = this.tools.trackFocusReturn();
    this.reviewReplyId = id;
    void this.host.updateComplete.then(() => {
      const valid = !focus.cancelled && this.host.isConnected && this.doc.session === owner && this.documentPanel === 'review' &&
        this.reviewReplyId === id && this.reviewReport === report;
      focus.cancel();
      if (valid) this.host.renderRoot.querySelector<HTMLElement>('[part="review-text"]')?.focus();
    }, focus.cancel);
  }

  private reviewAction(): DocxAction | null {
    if (!this.reviewAuthor.trim() || !this.reviewText.trim() || !this.reviewReport) return null;
    return this.reviewReplyId ? { type: 'reply-comment', id: this.reviewReplyId, author: this.reviewAuthor, text: this.reviewText } :
      { type: 'add-comment', author: this.reviewAuthor, text: this.reviewText };
  }

  private reviewActionAvailable(action: DocxAction): boolean {
    if (!this.tools.canNavigate(true) || !this.reviewReport) return false;
    if (typeof action !== 'string' && action.type === 'add-comment' && (!this.tools.intentValid(this.reviewIntent) || !this.reviewIntent?.lease)) return false;
    return this.host.can(action).enabled;
  }

  private async runReviewAction(action: DocxAction): Promise<void> {
    const owner = this.doc.session, report = this.reviewReport, sequence = this.doc.sourceReadSequence;
    const generation = this.panelGeneration;
    if (!owner || !report || !this.reviewActionAvailable(action)) return;
    const adding = typeof action !== 'string' && action.type === 'add-comment';
    const lease = adding ? this.reviewIntent?.lease ?? null : null;
    if (lease && this.reviewIntent?.lease === lease) {
      this.reviewIntent.lease = null;
      this.host.requestUpdate();
    }
    let result;
    try {
      result = await this.host.execute(action, { expectedRevision: report.revision,
        ...(lease ? { selection: lease } : {}) });
    } finally {
      lease?.release();
    }
    if (!this.doc.commandOwnerCurrent(owner, sequence) || generation !== this.panelGeneration) return;
    const isDecision = typeof action !== 'string' && action.type === 'review-decision';
    const focusTargets = isDecision
      ? ['[part="review-items"] [part="review-decision"]:not([disabled])', '[part="review-items"] [part="review-target"]:not([disabled])',
        '[part="review-text"]:not([disabled])', '[part="document-panel-heading"]']
      : ['[part="review-text"]:not([disabled])', '[part="review-items"] [part="review-decision"]:not([disabled])',
        '[part="document-panel-heading"]'];
    const recover = () => this.tools.recoverLostFocus(focusTargets, () => this.documentPanel === 'review' && generation === this.panelGeneration);
    if (!result.ok) { this.doc.reportEditRefusal(result.code); recover(); return; }
    this.doc.clearEditError();
    // Only the comment that was sent is done; other actions, and text typed since, leave the draft.
    if (typeof action !== 'string' && (action.type === 'add-comment' || action.type === 'reply-comment') && this.reviewText === action.text) this.reviewText = '';
    recover();
    // Public execution already refreshed the report, including changes with an unchanged snapshot.
  }

  render(): TemplateResult {
    const { localize } = this.doc;
    const panel = this.documentPanel;
    if (!panel) return html``;
    const ready = this.tools.canNavigate(), report = panel === 'outline' ? this.outlineReport : panel === 'checks' ? this.inspectionReport : this.reviewReport;
    const label = localize(panel === 'outline' ? 'docxEditorOutline' : panel === 'checks' ? 'docxEditorChecks' : 'docxEditorReview');
    return staticHtml`<section part="document-panel" aria-label=${label}>
      <div part="document-panel-header"><h3 part="document-panel-heading" tabindex="-1">${label}</h3>
        <${buttonTag} part="document-panel-refresh" size="s" appearance="quiet" ?disabled=${!ready}
          @click=${() => this.refresh()}>${localize('docxEditorRefresh')}</${buttonTag}>
        <${buttonTag} part="document-panel-close" size="s" appearance="quiet"
          @click=${() => { this.closeDocumentPanel(); this.host.focusEditor(); }}>${localize('docxEditorClosePanel')}</${buttonTag}></div>
      <div part="document-panel-content">
        ${!report ? html`<p>${localize('docxEditorPanelRefreshHint')}</p>` : nothing}
        ${panel === 'outline' && this.outlineReport ? html`
          ${this.outlineReport.items.length ? html`<ol part="outline-items">${this.outlineReport.items.map(item => html`<li>
            <button part="document-target" type="button" ?disabled=${!ready}
              @click=${() => { if (this.outlineReport) this.navigateDocumentTarget('outline', item.id, this.outlineReport.revision); }}>
              <span>${localize('docxEditorOutlineHeading', undefined, { level: item.level, text: `\u2068${item.text}\u2069` })}${item.textTruncated ? '…' : nothing}</span></button></li>`)}</ol>` : html`<p>${localize('docxEditorOutlineEmpty')}</p>`}` : nothing}
        ${panel === 'checks' ? html`<p part="inspection-scope">${localize('docxEditorChecksScope')}</p>
          ${this.inspectionReport ? html`
            ${this.inspectionReport.diagnostics.length ? html`<ul part="inspection-items">${this.inspectionReport.diagnostics.map(item => html`<li>
              <p>${this.diagnosticText(item)}</p>${item.locationId ? staticHtml`<${buttonTag} part="diagnostic-target" size="s" appearance="quiet"
                ?disabled=${!ready} @click=${() => { if (this.inspectionReport && item.locationId) this.navigateDocumentTarget('checks', item.locationId, this.inspectionReport.revision); }}>
                ${localize('docxEditorCheckGo')}</${buttonTag}>` : nothing}</li>`)}</ul>` : html`<p>${localize('docxEditorChecksEmpty')}</p>`}
            <ul part="inspection-capabilities">${this.inspectionReport.capabilities.map(item => html`<li>${this.capabilityText(item)}
              ${item.refused ? html`<p>${localize('docxEditorCapabilityRefused')}</p>` : nothing}</li>`)}</ul>` : nothing}` : nothing}
        ${panel === 'review' ? this.renderReviewPanel() : nothing}
        ${report?.truncated ? html`<p part="document-panel-limit">${localize('docxEditorQueryTruncated')}</p>` : nothing}
      </div>
    </section>`;
  }

  private renderReviewPanel(): TemplateResult {
    const { localize } = this.doc;
    const report = this.reviewReport;
    if (!report) return html``;
    const available = this.tools.canNavigate(true), draft = this.reviewAction();
    const track: DocxAction = { type: 'track-changes', enabled: !report.enabled, author: this.reviewAuthor };
    const reply = report.items.find(item => item.id === this.reviewReplyId);
    const decisions = (id: string, kind: string, resolved: boolean | undefined) => {
      const options: readonly (readonly [DocxReviewDecision, string])[] = kind === 'comment' ? [
        [resolved ? 'reopen' : 'resolve', resolved ? 'docxEditorReviewReopen' : 'docxEditorReviewResolve'], ['delete', 'docxEditorReviewRemove']
      ] : [['accept', 'docxEditorReviewAccept'], ['reject', 'docxEditorReviewReject']];
      return options.map(([decision, key]) => {
        const action: DocxAction = { type: 'review-decision', id, decision };
        return staticHtml`<${buttonTag} part="review-decision" size="s" appearance="quiet" ?disabled=${!this.reviewActionAvailable(action)}
          @click=${() => this.runReviewAction(action)}>${localize(key)}</${buttonTag}>`;
      });
    };
    return staticHtml`
      ${report.hasUnsupported ? html`<p part="review-unsupported">${localize('docxEditorReviewUnsupported')}</p>` : nothing}
      <div part="review-draft">
        <${inputTag} .strings=${this.host.strings} part="review-author" size="s" label=${localize('docxEditorReviewAuthor')} hint=${localize('docxEditorReviewAuthorHint')}
          maxlength=${DOCX_REVIEW_LIMITS.author} .value=${this.reviewAuthor} ?disabled=${!available}
          @lr-input=${(event: CustomEvent<{ value: string }>) => { this.reviewAuthor = event.detail.value; }}></${inputTag}>
        ${report.trackingSupported || report.enabled ? staticHtml`<${buttonTag} part="review-track" size="s" appearance="quiet" .pressed=${report.enabled}
          ?disabled=${!this.reviewActionAvailable(track)} @click=${() => this.runReviewAction(track)}>
          ${localize(report.enabled ? 'docxEditorReviewTrackOff' : 'docxEditorReviewTrackOn')}</${buttonTag}>` : html`<p>${localize('docxEditorReviewTrackingUnavailable')}</p>`}
        ${report.enabled ? html`<p>${localize('docxEditorReviewTracking', undefined, { author: report.author ? `\u2068${report.author}\u2069` : '' })}</p>` : nothing}
        ${reply ? html`<p>${localize('docxEditorReviewReplying', undefined, { author: `\u2068${reply.author}\u2069` })}</p>` : nothing}
        <${textareaTag} .strings=${this.host.strings} part="review-text" size="s" label=${localize('docxEditorReviewText')} maxlength=${DOCX_REVIEW_LIMITS.text}
          .value=${this.reviewText} ?disabled=${!available}
          @lr-input=${(event: CustomEvent<{ value: string }>) => { this.reviewText = event.detail.value; }}></${textareaTag}>
        ${!this.reviewReplyId && (!this.tools.intentValid(this.reviewIntent) || (this.reviewHadTextSelection && !this.reviewIntent?.lease)) ? html`<p>${localize('docxEditorReviewStale')}</p>` : nothing}
        ${!this.reviewReplyId && this.tools.intentValid(this.reviewIntent) && !this.reviewHadTextSelection ?
          html`<p>${localize('docxEditorReviewSelectText')}</p>` : nothing}
        <${buttonTag} part="review-submit" size="s" appearance="quiet" ?disabled=${!draft || !this.reviewActionAvailable(draft)}
          @click=${() => { if (draft) void this.runReviewAction(draft); }}>${localize(this.reviewReplyId ? 'docxEditorReviewSend' : 'docxEditorReviewAdd')}</${buttonTag}>
        ${this.reviewReplyId ? staticHtml`<${buttonTag} part="review-reply-cancel" size="s" appearance="quiet"
          @click=${() => { this.reviewReplyId = null; this.tools.recoverLostFocus(['[part="review-text"]'], () => this.documentPanel === 'review'); }}>${localize('docxEditorCancel')}</${buttonTag}>` : nothing}
      </div>
      ${report.items.length ? html`<ol part="review-items">${report.items.map(item => html`<li>
        <p><strong>${localize(item.kind === 'comment' ? 'docxEditorReviewComment' : item.kind === 'insert' ? 'docxEditorReviewInsert' :
          item.kind === 'delete' ? 'docxEditorReviewDelete' : 'docxEditorReviewUnknown')}</strong> <bdi>${item.author}</bdi></p>
        <p part="review-item-text">${item.text}</p>${item.orphaned ? html`<p>${localize('docxEditorReviewOrphan')}</p>` : nothing}
        <div part="review-actions">
          ${item.navigable ? staticHtml`<${buttonTag} part="review-target" size="s" appearance="quiet" ?disabled=${!this.tools.canNavigate()}
            @click=${() => this.navigateDocumentTarget('review', item.id, report.revision)}>${localize('docxEditorReviewGo')}</${buttonTag}>` : nothing}
          ${item.kind === 'comment' && !item.readOnly ? staticHtml`<${buttonTag} part="review-reply" size="s" appearance="quiet" ?disabled=${!available}
            @click=${() => this.chooseReviewReply(item.id, report)}>
            ${localize('docxEditorReviewReply')}</${buttonTag}>` : nothing}
          ${!item.readOnly && item.kind !== 'unsupported' ? decisions(item.id, item.kind, item.resolved) : nothing}
        </div></li>`)}</ol>` : html`<p>${localize('docxEditorReviewEmpty')}</p>`}`;
  }
}
