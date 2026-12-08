import { html, nothing, type PropertyValues } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { readResponseText } from '../../../internal/resource-loader.js';
import { discardBody, ViewerSourceController } from '../../../internal/viewer-source-controller.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { exampleCode, fields, readReference, resolveReference, stringField, type Fields } from './openapi-reference.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import { getNumberFormat, resolveIntlLocale } from '../../../internal/intl-cache.js';
import { viewerHostOwnsName, viewerSemanticRole } from '../viewer-semantic-owner.js';
import { styles } from './openapi-viewer.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_cancel, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_otherCategory, LYRA_DEFAULT_schemaViewerRequired, LYRA_DEFAULT_search, LYRA_DEFAULT_statusError, LYRA_DEFAULT_viewerSearchNoMatches } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_documentPreviewFailedToLoad, LYRA_DEFAULT_openapiViewerTryIt } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/** Input to a host-owned OpenAPI request. The host chooses destinations and credentials. */
export interface OpenapiOperationRequest {
  readonly method: string;
  readonly path: string;
  readonly operationId: string;
  readonly parameters: readonly Readonly<{ name: string; location: string; value: string }>[];
  readonly body: string;
  readonly signal: AbortSignal;
}

const CHILD_EVENTS = ['lr-schema-select', 'lr-copy', 'lr-copy-error', 'lr-error', 'lr-load', 'lr-toggle-request',
  'lr-toggle', 'lr-line-activate', 'lr-text-select'] as const;

export type OpenapiOperationFetcher = (request: OpenapiOperationRequest) => Response | Promise<Response>;

/**
 * OpenAPI 3 JSON reference with searchable operations grouped by their first tag.
 * @customElement lr-openapi-viewer
 * @csspart base - Reference browser.
 * @csspart error - Localized load error message.
 * @csspart spinner - Loading state.
 * @csspart operation - Selected operation details.
 * @status experimental
 * @since 35.0.0
 */
export class LyraOpenapiViewer extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    cancel: LYRA_DEFAULT_cancel,
    documentPreviewFailedToLoad: LYRA_DEFAULT_documentPreviewFailedToLoad,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    openapiViewerTryIt: LYRA_DEFAULT_openapiViewerTryIt,
    otherCategory: LYRA_DEFAULT_otherCategory,
    schemaViewerRequired: LYRA_DEFAULT_schemaViewerRequired,
    search: LYRA_DEFAULT_search,
    statusError: LYRA_DEFAULT_statusError,
    viewerSearchNoMatches: LYRA_DEFAULT_viewerSearchNoMatches,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, viewerLoadingStyles];
  /** OpenAPI document. When supplied, takes precedence over src. */
  @property({ attribute: false }) spec?: unknown;
  /** URL of an OpenAPI JSON document, limited to 4 MiB. */
  @property() src = '';
  /** Opt-in URL fragment namespace for the expanded operation. */
  @property({ attribute: 'hash-prefix' }) hashPrefix = '';
  /** Opt-in request handler, called only when the user submits the selected operation. */
  @property({ attribute: false }) operationFetcher?: OpenapiOperationFetcher;
  /** Sample languages. Authored x-codeSamples take precedence over HTTP, JavaScript and curl templates. */
  @property({ attribute: false }) clients?: readonly string[];
  @state() private reference?: ReturnType<typeof readReference>;
  @state() private status: 'empty' | 'loading' | 'ready' | 'error' = 'empty';
  @state() private filter = '';
  @state() private selected = '';
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite', 'assertive'] });
  private readonly source: ViewerSourceController = new ViewerSourceController(this, {
    maxBytes: 4 * 1024 * 1024,
    load: async (response, token) => {
      const text = await this.source.readText(response);
      if (this.source.isStale(token) || this.spec !== undefined) return;
      this.accept(JSON.parse(text));
    },
    onError: () => { this.status = 'error'; },
  });

  @state() private outcome?: { pending?: boolean; failed?: boolean; text?: string; status?: number };
  private execution?: AbortController;

  private cancelExecution(): void {
    this.execution?.abort();
    this.execution = undefined;
    this.outcome = undefined;
  }

  private eventsSealed = false;
  private readonly stopChildEvent = (event: Event): void => { event.stopPropagation(); };

  private hashWindow?: Window;
  private readonly readHash = (): void => {
    if (!this.hashPrefix || !this.hashWindow) return;
    let selected = '';
    try {
      const prefix = '#' + encodeURIComponent(this.hashPrefix) + '/';
      const hash = this.hashWindow.location.hash;
      if (hash.startsWith(prefix)) selected = decodeURIComponent(hash.slice(prefix.length));
    } catch { /* Invalid fragments select no operation. */ }
    if (selected !== this.selected) this.cancelExecution();
    this.selected = selected;
  };

  private select(key: string): void {
    this.cancelExecution();
    this.selected = key;
    if (!this.hashPrefix || !this.hashWindow) return;
    try {
      const url = new URL(this.hashWindow.location.href);
      url.hash = key ? encodeURIComponent(this.hashPrefix) + '/' + encodeURIComponent(key) : '';
      this.hashWindow.history.replaceState(this.hashWindow.history.state, '', url.href);
    } catch { /* The embedding document may restrict history access. */ }
  }

  override disconnectedCallback(): void {
    this.cancelExecution();
    this.hashWindow?.removeEventListener('hashchange', this.readHash);
    this.hashWindow = undefined;
    super.disconnectedCallback();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this.eventsSealed) {
      // Composed schema and code-block events are implementation details of this viewer.
      for (const type of CHILD_EVENTS) this.renderRoot.addEventListener(type, this.stopChildEvent);
      this.eventsSealed = true;
    }
    this.hashWindow = this.ownerDocument.defaultView ?? undefined;
    this.hashWindow?.addEventListener('hashchange', this.readHash);
    this.readHash();
    if (this.hasUpdated && this.src && this.spec === undefined) this.requestUpdate('src', undefined);
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    // A defined spec takes precedence, so a src change alone is inert while it is set.
    const sourceChanged = changed.has('spec') || (changed.has('src') && this.spec === undefined);
    if (changed.has('operationFetcher') || sourceChanged) this.cancelExecution();
    if (changed.has('hashPrefix')) this.readHash();
    if (!sourceChanged) return;
    this.searchText = new WeakMap();
    this.source.cancel();
    this.reference = undefined;
    this.filter = '';
    this.selected = '';
    this.readHash();
    if (this.spec !== undefined) this.accept(this.spec);
    else if (this.src) {
      this.status = 'loading';
      if (this.isConnected) void this.source.begin(this.src);
    } else this.status = 'empty';
  }

  private accept(input: unknown): void {
    try {
      this.reference = readReference(input);
      this.status = 'ready';
    } catch { this.status = 'error'; }
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    this.announcements.transition('source', this.status, this.message());
    const outcome = this.outcome;
    if (outcome?.pending) this.announcements.transition('execution', 'loading', this.localize('loading'));
    else if (outcome?.failed) this.announcements.transition('execution', 'error', this.localize('statusError'));
    else if (outcome?.status !== undefined) this.announcements.transition('execution', 'complete', `HTTP ${this.formatHttpStatus(outcome.status)}`, 'polite');
    else this.announcements.transition('execution', 'idle');
  }

  private formatHttpStatus(code: number): string {
    return getNumberFormat(this.effectiveLocale, { useGrouping: false }).format(code);
  }

  private message(): string {
    if (this.status === 'error') return this.localize('documentPreviewFailedToLoad');
    if (this.status === 'loading') return this.localize('loading');
    return this.localize('noData');
  }

  private schema(value: unknown) {
    if (value === undefined) return nothing;
    if (typeof value === 'boolean') return html`<code>${String(value)}</code>`;
    return html`<lr-json-schema-viewer .schema=${resolveReference(this.reference!.doc, value)}></lr-json-schema-viewer>`;
  }

  private examples(media: Fields) {
    const values: [string, unknown][] = [];
    if (media['example'] !== undefined) values.push(['example', media['example']]);
    for (const [name, raw] of Object.entries(fields(media['examples'])).slice(0, 4)) {
      const item = resolveReference(this.reference!.doc, raw);
      if (item['value'] !== undefined) values.push([name, item['value']]);
    }
    return values.map(([name, value]) => {
      const code = exampleCode(value);
      return code === undefined ? nothing : html`<p><code>${name}</code></p><lr-code-block-core language="json" .code=${code}></lr-code-block-core>`;
    });
  }

  private content(value: unknown) {
    const node = resolveReference(this.reference!.doc, value);
    const description = stringField(node['description']);
    const ref = stringField(node['$ref']);
    return html`${description ? html`<p>${description}</p>` : nothing}${ref ? html`<p><code>${ref}</code></p>` : nothing}
      ${Object.entries(fields(node['content'])).slice(0, 12).map(([type, media]) => html`
        <div><code>${type}</code>${this.schema(fields(media)['schema'])}${this.examples(fields(media))}</div>`)}`;
  }

  private async submitOperation(event: SubmitEvent, method: string, path: string, operation: Fields, parameters: readonly Fields[]): Promise<void> {
    event.preventDefault();
    const handler = this.operationFetcher;
    if (!handler || this.execution || this.selected !== method + ' ' + path || !this.isConnected) return;
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    const spec = this.spec;
    const src = this.src;
    const controller = new AbortController();
    const request = Object.freeze({
      method, path, operationId: stringField(operation['operationId']),
      parameters: Object.freeze(parameters.map((p, index) => Object.freeze({
        name: stringField(p['name']), location: stringField(p['in']),
        value: String(data.get('p' + index) ?? '').slice(0, 2048),
      }))),
      body: String(data.get('body') ?? '').slice(0, 16384),
      signal: controller.signal,
    });
    this.execution = controller;
    this.outcome = { pending: true };
    const current = () => this.execution === controller && this.operationFetcher === handler && this.isConnected && this.spec === spec && this.src === src;
    let response: Response | undefined;
    try {
      response = await handler(request);
      if (!current()) return;
      const text = await readResponseText(response, 64 * 1024);
      if (current()) this.outcome = { text, status: response.status };
    } catch {
      if (current()) this.outcome = { failed: true };
    } finally {
      discardBody(response);
      if (this.execution === controller) this.execution = undefined;
    }
  }

  private executionForm(method: string, path: string, operation: Fields, parameters: readonly Fields[]) {
    if (!this.operationFetcher) return nothing;
    const inputs = parameters.filter(p => stringField(p['name']) && stringField(p['in']));
    return html`<form @submit=${(event: SubmitEvent) => { void this.submitOperation(event, method, path, operation, inputs); }}>
      ${inputs.map((p, index) => html`<label><code>${stringField(p['in'])} ${stringField(p['name'])}</code>
        <input name=${'p' + index} maxlength="2048" ?required=${p['required'] === true}></label>`)}
      ${operation['requestBody'] ? html`<label><code>requestBody</code>
        <textarea name="body" maxlength="16384" ?required=${resolveReference(this.reference!.doc, operation['requestBody'])['required'] === true}></textarea></label>` : nothing}
      <button type="submit" ?disabled=${!!this.outcome?.pending}>${this.localize('openapiViewerTryIt')}</button>
      ${this.outcome?.pending ? html`<button type="button" @click=${() => this.cancelExecution()}>${this.localize('cancel')}</button>` : nothing}
      ${this.outcome?.pending ? this.localize('loading') : this.outcome?.failed ? this.localize('statusError') : nothing}
      ${this.outcome?.status !== undefined ? html`<code>HTTP ${this.formatHttpStatus(this.outcome.status)}</code>
        <lr-code-block-core .code=${this.outcome.text}></lr-code-block-core>` : nothing}
    </form>`;
  }

  private samples(operation: Fields, method: string, path: string) {
    const raw = operation['x-codeSamples'];
    const authored = Array.isArray(raw) ? raw.slice(0, 32).map(item => ({ lang: stringField(fields(item)['lang']), source: stringField(fields(item)['source']) }))
      .filter(sample => sample.lang && sample.source) : [];
    const url = new URL('https://example.invalid');
    url.pathname = path;
    if (!Array.isArray(this.clients)) {
      const shown = authored.length ? authored.slice(0, 8) : [{ lang: 'http', source: method + ' ' + url.pathname + ' HTTP/1.1' }];
      return shown.map(sample => html`<lr-code-block-core .language=${sample.lang} .code=${sample.source}></lr-code-block-core>`);
    }
    const clients: readonly unknown[] = this.clients.slice(0, 8);
    return clients.map(lang => {
      if (typeof lang !== 'string') return nothing;
      const name = lang.toLowerCase();
      let source = authored.find(sample => sample.lang.toLowerCase() === name)?.source;
      if (!source && name === 'http') source = method + ' ' + url.pathname + ' HTTP/1.1';
      if (!source && name === 'javascript') source = 'await fetch(' + JSON.stringify(url.href) + ', { method: ' + JSON.stringify(method) + ' });';
      if (!source && name === 'curl') source = `curl --request ${method} --url '${url.href.replaceAll("'", '%27')}'`;
      return source ? html`<lr-code-block-core .language=${lang} .code=${source}></lr-code-block-core>` : nothing;
    });
  }

  private detail(operation: Fields, inherited: readonly unknown[], method: string, path: string) {
    const own: unknown[] = Array.isArray(operation['parameters']) ? operation['parameters'] : [];
    const parameters = new Map<string, Fields>();
    for (const raw of [...inherited.slice(0, 64), ...own.slice(0, 64)]) {
      const p = resolveReference(this.reference!.doc, raw);
      parameters.set(JSON.stringify([p['in'], p['name'], p['$ref']].map(stringField)), p);
    }
    const description = stringField(operation['description']);
    return html`<article part="operation">
      ${description ? html`<p>${description}</p>` : nothing}
      ${parameters.size ? html`<h3><code>parameters</code></h3>${[...parameters.values()].map(p => html`
        <p><code>${stringField(p['in'])} ${stringField(p['name']) || stringField(p['$ref'])}</code>
          ${p['required'] === true ? this.localize('schemaViewerRequired') : nothing} ${stringField(p['description'])}</p>
        ${this.schema(p['schema'])}`)}` : nothing}
      ${operation['requestBody'] ? html`<h3><code>requestBody</code></h3>${this.content(operation['requestBody'])}` : nothing}
      ${Object.entries(fields(operation['responses'])).slice(0, 32).map(([code, response]) => html`
        <h3><code>responses / ${code}</code></h3>${this.content(response)}`)}
      ${this.samples(operation, method, path)}
      ${keyed(operation, this.executionForm(method, path, operation, [...parameters.values()]))}
    </article>`;
  }

  private searchText = new WeakMap<object, { locale: string; text: string }>();

  private operationSearchText(item: NonNullable<typeof this.reference>['operations'][number]): string {
    const locale = resolveIntlLocale(this.effectiveLocale);
    const cached = this.searchText.get(item);
    if (cached?.locale === locale) return cached.text;
    const text = [item.method, item.path, item.group, stringField(item.operation['summary']), stringField(item.operation['operationId'])]
      .join(' ').toLocaleLowerCase(locale);
    this.searchText.set(item, { locale, text });
    return text;
  }

  protected override render() {
    // A host aria-label names the whole reference, so the host becomes the named region.
    viewerSemanticRole(this, viewerHostOwnsName(this) ? 'region' : null);
    if (!this.reference?.operations.length) return html`<div part="base" aria-busy=${String(this.status === 'loading')}>
      ${this.status === 'loading'
        ? renderViewerLoading(this.message())
        : this.status === 'error'
          ? html`<p part="error">${this.message()}</p>`
          : this.message()}</div>`;
    const locale = resolveIntlLocale(this.effectiveLocale);
    const query = this.filter.trim().toLocaleLowerCase(locale);
    const groups = new Map<string, typeof this.reference.operations>();
    for (const item of this.reference.operations) {
      if (query && !this.operationSearchText(item).includes(query)) continue;
      if (!groups.has(item.group)) groups.set(item.group, []);
      groups.get(item.group)!.push(item);
    }
    return html`<section part="base" aria-busy="false">
      <label>${this.localize('search')} <input type="search" maxlength="4096" .value=${this.filter}
        @input=${(event: Event) => { this.filter = (event.target as HTMLInputElement).value.slice(0, 4096); }}></label>
      ${groups.size ? [...groups].map(([group, items]) => html`<h2>${group || this.localize('otherCategory')}</h2>
        ${items.map(item => {
          const key = item.method + ' ' + item.path;
          const expanded = key === this.selected;
          return html`<button type="button" aria-expanded=${String(expanded)}
            @click=${() => { this.select(expanded ? '' : key); }}><code>${key}</code> ${stringField(item.operation['summary'])}</button>
            ${expanded ? this.detail(item.operation, item.parameters, item.method, item.path) : nothing}`;
        })}`) : this.localize('viewerSearchNoMatches')}
    </section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-openapi-viewer': LyraOpenapiViewer;
  }
}
