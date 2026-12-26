import { html, nothing, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { isSubmitKey, loadDocumentControls, replacementSearchIndex } from './editor-controls.js';
import { DOCX_LIMITS } from './docx-limits.js';
import type { DocxSearchResults } from './types.js';
import { type EditorTools, toolState } from './editor-tools.js';
import { buttonTag, inputTag, checkboxTag } from './editor-tags.js';

export class EditorSearch {
  private readonly host = this.tools.host;
  private readonly doc = this.tools.doc;

  constructor(
    private readonly tools: EditorTools,
    private readonly formatLocaleNumber: (value: number) => string,
  ) {}

  @toolState findOpen = false;
  @toolState private results: DocxSearchResults | null = null;
  @toolState private index = -1;
  @toolState private query = '';
  @toolState private matchCase = false;
  @toolState private wholeWord = false;
  @toolState private replacement = '';

  reset(): void {
    this.invalidateResults();
    this.findOpen = false;
    this.query = '';
    this.replacement = '';
  }

  invalidateResults(): void {
    this.results = null;
    this.index = -1;
  }

  showFind(): void {
    if (!this.tools.canNavigate()) return;
    this.findOpen = true;
    void loadDocumentControls('input', 'checkbox');
    const owner = this.doc.session;
    void this.host.updateComplete.then(() => {
      if (this.host.isConnected && this.doc.session === owner && this.findOpen)
        this.host.renderRoot.querySelector<HTMLElement>('[part="find-query"]')?.focus();
    });
  }

  private runFind(): void {
    if (!this.tools.canNavigate() || !this.query) return;
    const owner = this.doc.session;
    const query = this.query, matchCase = this.matchCase, wholeWord = this.wholeWord;
    const result = this.host.find(query, { matchCase, wholeWord, limit: DOCX_LIMITS.matches });
    if (!this.host.isConnected || this.doc.session !== owner || query !== this.query || matchCase !== this.matchCase || wholeWord !== this.wholeWord) return;
    if (!result.ok) { this.doc.reportEditRefusal(result.code); return; }
    const revision = owner?.snapshot().revision;
    if (!revision || revision.documentId !== result.value.revision.documentId || revision.value !== result.value.revision.value) return;
    this.doc.clearEditError();
    this.results = result.value;
    this.index = -1;
    this.doc.politeSink?.announce(this.doc.localize('docxEditorFindCount', undefined,
      { count: result.value.matches.length }));
  }

  private chooseMatch(index: number): void {
    if (!this.tools.canNavigate()) return;
    const owner = this.doc.session, results = this.results;
    const match = results?.matches[index];
    if (!match || !results) return;
    const result = this.host.selectMatch(match.id, { expectedRevision: results.revision });
    if (!this.host.isConnected || this.doc.session !== owner || this.results !== results) return;
    if (result.ok) { this.index = index; this.doc.clearEditError(); }
    else { this.invalidateResults(); this.doc.reportEditRefusal(result.code); }
  }

  private navigateMatch(direction: -1 | 1): void {
    const results = this.results;
    if (!results?.matches.length) return;
    const index = this.index < 0 && direction === -1 ? results.matches.length - 1 :
      (this.index + direction + results.matches.length) % results.matches.length;
    this.chooseMatch(index);
  }

  private replaceCurrentMatch(): void {
    if (!this.tools.canNavigate(true)) return;
    const owner = this.doc.session, results = this.results, index = this.index;
    const match = results?.matches[index];
    if (!owner || !match || !results) return;
    const query = this.query, matchCase = this.matchCase, wholeWord = this.wholeWord, replacement = this.replacement;
    const fromFindBar = Boolean(this.tools.ownFocus()?.closest('[part="find"]'));
    const result = this.host.replaceMatch(match.id, replacement, { expectedRevision: results.revision });
    if (!this.host.isConnected || this.doc.session !== owner) return;
    if (!result.ok) { this.doc.reportEditRefusal(result.code); return; }
    const revision = owner.snapshot().revision;
    if (!revision || revision.documentId !== result.value.documentId || revision.value !== result.value.value ||
        query !== this.query || matchCase !== this.matchCase || wholeWord !== this.wholeWord) return;
    this.results = null;
    this.index = -1;
    this.doc.clearEditError();
    // Replacing invalidates every old match id. Advance only within a newly qualified result set.
    this.runFind();
    const fresh = this.results as DocxSearchResults | null;
    if (fresh?.matches.length) {
      const next = replacementSearchIndex({ query, replacement, before: match.before, after: match.after, matchCase, wholeWord,
        previousCount: results.matches.length, nextCount: fresh.matches.length, index, truncated: results.truncated || fresh.truncated });
      if (next >= 0) this.chooseMatch(next);
    }
    this.doc.politeSink?.announce(this.doc.localize('docxEditorReplaced'));
    // The engine focuses the document to edit it, where the next Enter would type into the text. Keep
    // focus on the button, or in the query once replacing the last match has disabled the button.
    if (fromFindBar) this.tools.recoverLostFocus(['[part="find-replace-button"]:not([disabled])', '[part="find-query"]'], () => this.findOpen, true);
  }

  render(): TemplateResult {
    const { localize } = this.doc;
    if (!this.findOpen) return html``;
    const results = this.results;
    const count = results?.matches.length ?? 0;
    const available = this.tools.canNavigate();
    const replaceAvailable = this.tools.canNavigate(true);
    return staticHtml`<div part="find" role="search" aria-label=${localize('docxEditorFind')}>
      <${inputTag} .strings=${this.host.strings} part="find-query" type="search" size="s" label=${localize('docxEditorFindQuery')}
        .value=${this.query} @lr-input=${(event: CustomEvent<{ value: string }>) => {
          this.query = event.detail.value; this.invalidateResults();
        }}
        @keydown=${(event: KeyboardEvent) => {
          if (isSubmitKey(event)) { event.preventDefault(); this.runFind(); }
        }}></${inputTag}>
      <${checkboxTag} .strings=${this.host.strings} part="find-match-case" size="s" .checked=${this.matchCase}
        @lr-change=${(event: CustomEvent<{ checked: boolean }>) => {
          this.matchCase = event.detail.checked; this.invalidateResults();
        }}>${localize('docxEditorMatchCase')}</${checkboxTag}>
      <${checkboxTag} .strings=${this.host.strings} part="find-whole-word" size="s" .checked=${this.wholeWord}
        @lr-change=${(event: CustomEvent<{ checked: boolean }>) => {
          this.wholeWord = event.detail.checked; this.invalidateResults();
        }}>${localize('docxEditorWholeWord')}</${checkboxTag}>
      <${buttonTag} part="find-submit" size="s" appearance="quiet"
        ?disabled=${!this.query || !available}
        @click=${() => this.runFind()}>${localize('docxEditorFindSubmit')}</${buttonTag}>
      <span part="find-current">${count && this.index >= 0 ? localize('docxEditorFindCurrent', undefined,
        { current: this.index + 1, count }) : nothing}</span>
      <span part="find-count">${results ? localize('docxEditorFindCount', undefined, { count }) : nothing}
        ${results?.truncated ? localize('docxEditorFindTruncated') : nothing}</span>
      <${buttonTag} part="find-previous" size="s" appearance="quiet" ?disabled=${!count || !available}
        @click=${() => this.navigateMatch(-1)}>${localize('docxEditorPrevious')}</${buttonTag}>
      <${buttonTag} part="find-next" size="s" appearance="quiet" ?disabled=${!count || !available}
        @click=${() => this.navigateMatch(1)}>${localize('docxEditorNext')}</${buttonTag}>
      <${inputTag} .strings=${this.host.strings} part="find-replace" size="s" label=${localize('docxEditorReplacement')}
        hint=${count && this.index < 0 ? localize('docxEditorFindSelectMatch') : ''}
        .value=${this.replacement} ?disabled=${this.doc.snapshot?.readOnly || !count}
        @lr-input=${(event: CustomEvent<{ value: string }>) => { this.replacement = event.detail.value; }}></${inputTag}>
      <${buttonTag} part="find-replace-button" size="s" appearance="quiet"
        ?disabled=${!replaceAvailable || this.index < 0 || !count}
        @click=${() => this.replaceCurrentMatch()}>${localize('docxEditorReplaceAdvance')}</${buttonTag}>
      ${results ? html`<ol part="find-results" aria-label=${localize('docxEditorFindResults')}>${results.matches.map((match, index) => html`
        <li><button part="find-match" type="button" ?disabled=${!available}
          aria-current=${this.index === index ? 'true' : 'false'}
          aria-description=${localize('docxEditorFindCurrent', undefined, { current: index + 1, count })}
          @click=${() => this.chooseMatch(index)}><span>${this.formatLocaleNumber(index + 1)}.</span>
          <bdi>${match.before}<mark>${match.text}</mark>${match.after}</bdi></button></li>`)}</ol>` : nothing}
    </div>`;
  }
}
