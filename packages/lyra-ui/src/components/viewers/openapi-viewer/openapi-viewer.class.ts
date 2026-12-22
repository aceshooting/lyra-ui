import { html, nothing, type PropertyValues } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import { live } from 'lit/directives/live.js';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { blankNumberConverter } from '../../../internal/converters.js';
import { DEFAULT_MAX_RESOURCE_BYTES, isResourceLimitError, readResponseText, resolveMaxResourceBytes } from '../../../internal/resource-loader.js';
import { discardBody, ViewerSourceController } from '../../../internal/viewer-source-controller.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { exampleCode, fields, firstEntries, readReference, resolveNestedSchema, resolveReference, stringField, type Fields } from './openapi-reference.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { getNumberFormat, resolveIntlLocale } from '../../../internal/intl-cache.js';
import { viewerHostOwnsName, viewerSemanticLabel, viewerSemanticRole } from '../viewer-semantic-owner.js';
import { styles } from './openapi-viewer.styles.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { projectStringList } from '../../../internal/data-descriptors.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_cancel, LYRA_DEFAULT_loading, LYRA_DEFAULT_navigation, LYRA_DEFAULT_noData, LYRA_DEFAULT_otherCategory, LYRA_DEFAULT_schemaViewerRequired, LYRA_DEFAULT_search, LYRA_DEFAULT_statusError, LYRA_DEFAULT_viewerSearchNoMatches } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_documentPreviewFailedToLoad, LYRA_DEFAULT_documentPreviewResourceTooLarge, LYRA_DEFAULT_documentViewerLabel, LYRA_DEFAULT_openapiViewerTryIt } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const OPENAPI_VIEWER_CHILDREN = {
  'markdown-core': () => import('../../lr-markdown-core.js'),
};

interface ResolvedMedia {
  readonly type: string;
  readonly schema: unknown;
  readonly examples: readonly { readonly name: string; readonly code: string }[];
}

interface ResolvedContent {
  readonly description: string;
  readonly ref: string;
  readonly media: readonly ResolvedMedia[];
}

interface ResolvedOperationDetail {
  readonly description: string;
  readonly parameters: readonly {
    readonly field: Fields;
    readonly schema: unknown;
    readonly name: string;
    readonly location: string;
    readonly ref: string;
    readonly required: boolean;
    readonly description: string;
  }[];
  readonly parameterFields: readonly Fields[];
  readonly requestBody?: ResolvedContent;
  readonly requestBodyRequired: boolean;
  readonly responses: readonly { readonly code: string; readonly content: ResolvedContent }[];
  readonly authoredSamples: readonly { readonly lang: string; readonly source: string }[];
}

function resolveSchema(doc: Fields, value: unknown): unknown {
  return resolveNestedSchema(doc, value);
}

function resolveExamples(doc: Fields, media: Fields): readonly { readonly name: string; readonly code: string }[] {
  const values: [string, unknown][] = [];
  if (media['example'] !== undefined) values.push(['example', media['example']]);
  for (const [name, raw] of firstEntries(media['examples'], 4)) {
    const item = resolveReference(doc, raw);
    if (item['value'] !== undefined) values.push([name, item['value']]);
  }
  const resolved: { readonly name: string; readonly code: string }[] = [];
  for (const [name, value] of values) {
    const code = exampleCode(value);
    if (code !== undefined) resolved.push({ name, code });
  }
  return resolved;
}

function resolveContent(doc: Fields, value: unknown): ResolvedContent {
  const node = resolveReference(doc, value);
  return {
    description: stringField(node['description']),
    ref: stringField(node['$ref']),
    media: firstEntries(node['content'], 12).map(([type, rawMedia]) => {
      const media = fields(rawMedia);
      return {
        type,
        schema: resolveSchema(doc, media['schema']),
        examples: resolveExamples(doc, media),
      };
    }),
  };
}


/** Input to a host-owned OpenAPI request. The host chooses destinations and credentials. */
export interface OpenapiOperationRequest {
  readonly method: string;
  readonly path: string;
  readonly operationId: string;
  readonly parameters: readonly Readonly<{ name: string; location: string; value: string }>[];
  readonly body: string;
  readonly signal: AbortSignal;
}

// `input` is composed too: typing in the search, parameter and body fields is internal state.
const CHILD_EVENTS = ['lr-schema-select', 'lr-copy', 'lr-copy-error', 'lr-error', 'lr-load', 'lr-toggle-request',
  'lr-toggle', 'lr-line-activate', 'lr-text-select', 'lr-render-error', 'lr-content-settled', 'input'] as const;
/** Sample languages retained from `clients`, and the longest language name accepted. */
const MAX_CLIENTS = 8;
const MAX_CLIENT_NAME_LENGTH = 64;

export type OpenapiOperationFetcher = (request: OpenapiOperationRequest) => Response | Promise<Response>;

export interface LyraOpenapiViewerEventMap {
  'lr-error': CustomEvent<{ readonly reason: 'size-limit' | 'load-error' }>;
}

/**
 * OpenAPI 3 JSON reference with searchable operations grouped by their first tag.
 * @customElement lr-openapi-viewer
 * @csspart base - Reference browser.
 * @csspart overview - Document overview area rendering `info.description` when present.
 * @csspart description - Sanitized Markdown view of `info.description`.
 * @csspart navigation - Optional tag navigation sidebar rendered when `with-navigation` is set.
 * @csspart nav-item - Tag jump button inside `navigation`.
 * @csspart content - Main search and operation list column.
 * @csspart error - Localized load error message.
 * @csspart spinner - Loading state.
 * @csspart operation - Selected operation details.
 * @event lr-error - Fired once after a source failure renders. detail.reason is size-limit for
 * a resource limit or load-error for other source failures. Bubbles, composed, not cancelable.
 * @status experimental
 * @since 35.0.0
 */
export class LyraOpenapiViewer extends LyraElement<LyraOpenapiViewerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    cancel: LYRA_DEFAULT_cancel,
    documentPreviewFailedToLoad: LYRA_DEFAULT_documentPreviewFailedToLoad,
    documentPreviewResourceTooLarge: LYRA_DEFAULT_documentPreviewResourceTooLarge,
    documentViewerLabel: LYRA_DEFAULT_documentViewerLabel,
    loading: LYRA_DEFAULT_loading,
    navigation: LYRA_DEFAULT_navigation,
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
  /** URL of an OpenAPI JSON document. */
  @property() src = '';
  /** Byte limit for src only. Defaults to 25 MiB, clamped to 1 byte through 250 MiB. */
  // numeric-guard-exempt: resolveMaxResourceBytes clamps the byte budget before reading the response.
  @property({ converter: blankNumberConverter(DEFAULT_MAX_RESOURCE_BYTES), attribute: 'max-bytes' })
  maxBytes: number = DEFAULT_MAX_RESOURCE_BYTES;
  /** Opt-in URL fragment namespace for the expanded operation. */
  @property({ attribute: 'hash-prefix' }) hashPrefix = '';
  /** Renders a tag navigation sidebar that jumps to each tag group and marks the active section. */
  @property({ type: Boolean, reflect: true, attribute: 'with-navigation' }) withNavigation = false;
  /** Opt-in request handler, called only when the user submits the selected operation. */
  @property({ attribute: false }) operationFetcher?: OpenapiOperationFetcher;
  private _clients?: readonly string[];
  /** Sample languages. Authored x-codeSamples take precedence over HTTP, JavaScript and curl templates.
   *  The array is copied and frozen on assignment: at most 8 own string entries of up to 64
   *  characters are kept, later mutation of the assigned array has no effect, and an array with an
   *  accessor entry (or any non-array value) is ignored, as if unset. */
  @property({ attribute: false })
  get clients(): readonly string[] | undefined {
    return this._clients;
  }
  set clients(value: readonly string[] | undefined) {
    const previous = this._clients;
    const projected = projectStringList(value, MAX_CLIENTS);
    this._clients = projected
      ? Object.freeze(projected.filter(name => name.length > 0 && name.length <= MAX_CLIENT_NAME_LENGTH))
      : undefined;
    this.requestUpdate('clients', previous);
  }
  @state() private reference?: ReturnType<typeof readReference>;
  @state() private status: 'empty' | 'loading' | 'ready' | 'error' = 'empty';
  @state() private filter = '';
  @state() private selected = '';
  @state() private activeTag = '';
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite', 'assertive'] });
  private readonly source: ViewerSourceController = new ViewerSourceController(this, {
    retainAcrossMove: () => true,
    load: async (response, token) => {
      const text = await this.source.readText(response, resolveMaxResourceBytes(this.maxBytes));
      if (this.source.isStale(token) || this.spec !== undefined) return;
      this.accept(JSON.parse(text));
    },
    onError: error => this.fail(isResourceLimitError(error)),
  });

  @state() private outcome?: { pending?: boolean; failed?: boolean; text?: string; status?: number };
  private execution?: AbortController;
  /** Each execution and each source assignment gets its own announcement, even when repeated. */
  private attempt = 0;
  private sourceEpoch = 0;
  private reportedEpoch = -1;
  private tooLarge = false;
  /** Set while keyboard focus sits on the execution controls, so it follows them as they change. */
  private actionFocus = false;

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

  private ownerView(): Window & typeof globalThis {
    return (this.ownerDocument.defaultView ?? globalThis) as Window & typeof globalThis;
  }

  private bindHashWindow(): void {
    this.hashWindow?.removeEventListener('hashchange', this.readHash);
    // A global listener exists only while a fragment namespace is set.
    this.hashWindow = this.isConnected && this.hashPrefix ? (this.ownerDocument.defaultView ?? undefined) : undefined;
    this.hashWindow?.addEventListener('hashchange', this.readHash);
    this.readHash();
  }

  private select(key: string, group?: string): void {
    this.cancelExecution();
    this.selected = key;
    if (key && group !== undefined) this.activeTag = group;
    if (!this.hashPrefix || !this.hashWindow) return;
    try {
      const view = this.ownerView();
      const url = new view.URL(this.hashWindow.location.href);
      url.hash = key ? encodeURIComponent(this.hashPrefix) + '/' + encodeURIComponent(key) : '';
      this.hashWindow.history.replaceState(this.hashWindow.history.state, '', url.href);
    } catch { /* The embedding document may restrict history access. */ }
  }

  private selectTag(group: string, index: number): void {
    this.activeTag = group;
    const section = this.renderRoot.querySelector<HTMLElement>(`[data-tag-index="${index}"]`);
    section?.scrollIntoView?.({ block: 'start' });
  }

  /** A same-task DOM move keeps the reference, selection and pending request; a genuine
   *  disconnect ends them. */
  private readonly detached = new DeferredTeardown(() => {
    this.cancelExecution();
    this.hashWindow?.removeEventListener('hashchange', this.readHash);
    this.hashWindow = undefined;
  });

  override disconnectedCallback(): void {
    this.detached.schedule();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.detached.flush();
    this.source.cancel();
    this.cancelExecution();
    this.announcements.adopted();
    this.bindHashWindow();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this.eventsSealed) {
      // Composed schema and code-block events are implementation details of this viewer.
      for (const type of CHILD_EVENTS) this.renderRoot.addEventListener(type, this.stopChildEvent);
      this.eventsSealed = true;
    }
    if (this.detached.cancel()) return;
    this.bindHashWindow();
    if (this.hasUpdated && this.src && this.spec === undefined) this.requestUpdate('src', undefined);
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    // A defined spec takes precedence, so a src change alone is inert while it is set.
    const sourceChanged = changed.has('spec') || (this.spec === undefined && (changed.has('src') || changed.has('maxBytes')));
    if (changed.has('operationFetcher') || sourceChanged) this.cancelExecution();
    if (changed.has('hashPrefix')) this.bindHashWindow();
    if (!sourceChanged) return;
    this.sourceEpoch++;
    this.searchText = new WeakMap();
    this.resolvedOperations = new WeakMap();
    this.source.cancel();
    this.reference = undefined;
    this.filter = '';
    this.selected = '';
    this.activeTag = '';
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
    } catch (error) { this.fail(error instanceof RangeError); }
  }

  private fail(tooLarge: boolean): void {
    this.tooLarge = tooLarge;
    this.status = 'error';
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (this.infoDescription) {
      ensureLazyChildren(this, OPENAPI_VIEWER_CHILDREN);
    }
    this.announcements.transition(
      'source',
      this.status === 'error' ? `error:${this.sourceEpoch}` : this.status,
      this.message(),
      this.status === 'error' ? 'assertive' : this.status === 'loading' ? 'polite' : undefined,
    );
    if (this.status === 'error' && this.reportedEpoch !== this.sourceEpoch) {
      this.reportedEpoch = this.sourceEpoch;
      this.emit('lr-error', { reason: this.tooLarge ? 'size-limit' : 'load-error' });
    }
    const outcome = this.outcome;
    const attempt = this.attempt;
    if (outcome?.pending) this.announcements.transition('execution', `loading:${attempt}`, this.localize('loading'), 'polite');
    else if (outcome?.failed) this.announcements.transition('execution', `error:${attempt}`, this.localize('statusError'), 'assertive');
    else if (outcome?.status !== undefined) this.announcements.transition('execution', `complete:${attempt}`, `HTTP ${this.formatHttpStatus(outcome.status)}`, 'polite');
    else this.announcements.transition('execution', 'idle');
    this.keepActionFocus();
  }

  /** Moves focus from Try it to Cancel while a request is pending, and back once it settles,
   *  whenever the focused control was disabled or removed under it. */
  private keepActionFocus(): void {
    if (!this.actionFocus) return;
    const pending = this.outcome?.pending === true;
    if (!pending) this.actionFocus = false;
    const form = this.renderRoot.querySelector('form');
    const target = form?.querySelector<HTMLButtonElement>(pending ? 'button[data-action="cancel"]' : 'button[type="submit"]');
    const active = shadowFocusTarget(this);
    const documentActive = this.ownerDocument.activeElement;
    const lost = active === null
      ? documentActive === null || documentActive === this || documentActive === this.ownerDocument.body
      : active.matches(':disabled');
    if (lost && target && !target.disabled) target.focus();
  }

  private focusInForm(form: Element): boolean {
    const active = shadowFocusTarget(this);
    return active !== null && form.contains(active);
  }

  private formatHttpStatus(code: number): string {
    return getNumberFormat(this.effectiveLocale, { useGrouping: false }).format(code);
  }

  private message(): string {
    if (this.status === 'error') return this.tooLarge
      ? this.localize('documentPreviewResourceTooLarge') : this.localize('documentPreviewFailedToLoad');
    if (this.status === 'loading') return this.localize('loading');
    return this.localize('noData');
  }

  private renderSchema(value: unknown) {
    if (value === undefined) return nothing;
    if (typeof value === 'boolean') return html`<code>${String(value)}</code>`;
    return html`<lr-json-schema-viewer .schema=${value as Fields} .strings=${this.strings}></lr-json-schema-viewer>`;
  }

  private renderContent(content: ResolvedContent) {
    return html`${content.description ? html`<p>${content.description}</p>` : nothing}${content.ref ? html`<p><code>${content.ref}</code></p>` : nothing}
      ${content.media.map(media => html`
        <div><code>${media.type}</code>${this.renderSchema(media.schema)}${media.examples.map(example => html`<p><code>${example.name}</code></p><lr-code-block-core language="json" .code=${example.code} .strings=${this.strings}></lr-code-block-core>`)}</div>`)}`;
  }

  private async submitOperation(event: SubmitEvent, method: string, path: string, operation: Fields, parameters: readonly Fields[]): Promise<void> {
    event.preventDefault();
    const handler = this.operationFetcher;
    if (!handler || this.execution || this.selected !== method + ' ' + path || !this.isConnected) return;
    const form = event.currentTarget as HTMLFormElement;
    this.attempt++;
    if (this.focusInForm(form)) this.actionFocus = true;
    const view = this.ownerView();
    const data = new view.FormData(form);
    const spec = this.spec;
    const src = this.src;
    const controller = new view.AbortController();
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
    const current = () =>
      this.execution === controller
      && this.operationFetcher === handler
      && this.isConnected
      && this.spec === spec
      && (this.spec !== undefined || this.src === src);
    let response: Response | undefined;
    try {
      response = await handler(request);
      if (!current()) return;
      const text = await readResponseText(response, 64 * 1024);
      const status: unknown = response.status;
      // Only an integer HTTP status can be shown; anything else is a failed execution.
      if (!current()) return;
      this.outcome = typeof status === 'number' && Number.isSafeInteger(status) && status >= 0 && status <= 999
        ? { text, status }
        : { failed: true };
    } catch {
      if (current()) this.outcome = { failed: true };
    } finally {
      discardBody(response);
      if (this.execution === controller) this.execution = undefined;
    }
  }

  private executionForm(method: string, path: string, operation: Fields, resolved: ResolvedOperationDetail) {
    if (!this.operationFetcher) return nothing;
    const inputs = resolved.parameterFields.filter(p => stringField(p['name']) && stringField(p['in']));
    return html`<form @submit=${(event: SubmitEvent) => { void this.submitOperation(event, method, path, operation, inputs); }}>
      ${inputs.map((p, index) => html`<label><code>${stringField(p['in'])} ${stringField(p['name'])}</code>
        <input name=${'p' + index} maxlength="2048" spellcheck="false" autocorrect="off" autocapitalize="off" ?required=${p['required'] === true}></label>`)}
      ${resolved.requestBody ? html`<label><code>requestBody</code>
        <textarea name="body" maxlength="16384" spellcheck="false" autocorrect="off" autocapitalize="off" ?required=${resolved.requestBodyRequired}></textarea></label>` : nothing}
      <button type="submit" ?disabled=${!!this.outcome?.pending}>${this.localize('openapiViewerTryIt')}</button>
      ${this.outcome?.pending ? html`<button type="button" data-action="cancel" @click=${(event: Event) => {
        if (this.focusInForm(event.currentTarget as Element)) this.actionFocus = true;
        this.cancelExecution();
      }}>${this.localize('cancel')}</button>` : nothing}
      ${this.outcome?.pending ? this.localize('loading') : this.outcome?.failed ? this.localize('statusError') : nothing}
      ${this.outcome?.status !== undefined ? html`<code>HTTP ${this.formatHttpStatus(this.outcome.status)}</code>
        <lr-code-block-core .code=${this.outcome.text} .strings=${this.strings}></lr-code-block-core>` : nothing}
    </form>`;
  }

  private samples(authored: readonly { readonly lang: string; readonly source: string }[], method: string, path: string) {
    const view = this.ownerView();
    const url = new view.URL('https://example.invalid');
    url.pathname = path;
    // The URL parser percent-encodes the braces of a path template; the reader fills `{id}` in.
    const readable = (text: string) => text.replaceAll(/%7B([\w.~-]+)%7D/giu, '{$1}');
    const target = readable(url.pathname);
    const href = readable(url.href);
    if (!this.clients) {
      const shown = authored.length ? authored.slice(0, 8) : [{ lang: 'http', source: method + ' ' + target + ' HTTP/1.1' }];
      return shown.map(sample => html`<lr-code-block-core .language=${sample.lang} .code=${sample.source} .strings=${this.strings}></lr-code-block-core>`);
    }
    const clients: readonly unknown[] = this.clients.slice(0, 8);
    return clients.map(lang => {
      if (typeof lang !== 'string') return nothing;
      const name = lang.toLowerCase();
      let source = authored.find(sample => sample.lang.toLowerCase() === name)?.source;
      if (!source && name === 'http') source = method + ' ' + target + ' HTTP/1.1';
      if (!source && name === 'javascript') source = 'await fetch(' + JSON.stringify(href) + ', { method: ' + JSON.stringify(method) + ' });';
      // curl expands braces itself unless told not to.
      if (!source && name === 'curl') source = `curl --request ${method}${href.includes('{') ? ' --globoff' : ''} --url '${href.replaceAll("'", '%27')}'`;
      return source ? html`<lr-code-block-core .language=${lang} .code=${source} .strings=${this.strings}></lr-code-block-core>` : nothing;
    });
  }

  private resolvedOperations = new WeakMap<object, ResolvedOperationDetail>();

  private resolveOperationDetail(item: NonNullable<typeof this.reference>['operations'][number]): ResolvedOperationDetail {
    const cached = this.resolvedOperations.get(item);
    if (cached) return cached;
    const doc = this.reference!.doc;
    const operation = item.operation;
    const own: unknown[] = Array.isArray(operation['parameters']) ? operation['parameters'] : [];
    const parameters = new Map<string, Fields>();
    for (const raw of [...item.parameters.slice(0, 64), ...own.slice(0, 64)]) {
      const p = resolveReference(doc, raw);
      parameters.set(JSON.stringify([p['in'], p['name'], p['$ref']].map(stringField)), p);
    }
    const parameterFields = [...parameters.values()];
    const rawSamples = operation['x-codeSamples'];
    const authoredSamples = Array.isArray(rawSamples)
      ? rawSamples.slice(0, 32)
          .map(entry => ({ lang: stringField(fields(entry)['lang']), source: stringField(fields(entry)['source']) }))
          .filter(sample => sample.lang && sample.source)
      : [];
    const resolved: ResolvedOperationDetail = {
      description: stringField(operation['description']),
      parameters: parameterFields.map(field => ({
        field,
        schema: resolveSchema(doc, field['schema']),
        name: stringField(field['name']),
        location: stringField(field['in']),
        ref: stringField(field['$ref']),
        required: field['required'] === true,
        description: stringField(field['description']),
      })),
      parameterFields,
      requestBody: operation['requestBody'] ? resolveContent(doc, operation['requestBody']) : undefined,
      requestBodyRequired: operation['requestBody']
        ? resolveReference(doc, operation['requestBody'])['required'] === true
        : false,
      responses: firstEntries(operation['responses'], 32).map(([code, response]) => ({
        code,
        content: resolveContent(doc, response),
      })),
      authoredSamples,
    };
    this.resolvedOperations.set(item, resolved);
    return resolved;
  }

  private detail(item: NonNullable<typeof this.reference>['operations'][number]) {
    const resolved = this.resolveOperationDetail(item);
    return html`<article part="operation">
      ${resolved.description ? html`<p>${resolved.description}</p>` : nothing}
      ${resolved.parameters.length ? html`<h3><code>parameters</code></h3>${resolved.parameters.map(p => html`
        <p><code>${p.location} ${p.name || p.ref}</code>
          ${p.required ? this.localize('schemaViewerRequired') : nothing} ${p.description}</p>
        ${this.renderSchema(p.schema)}`)}` : nothing}
      ${resolved.requestBody ? html`<h3><code>requestBody</code></h3>${this.renderContent(resolved.requestBody)}` : nothing}
      ${resolved.responses.map(({ code, content }) => html`
        <h3><code>responses / ${code}</code></h3>${this.renderContent(content)}`)}
      ${this.samples(resolved.authoredSamples, item.method, item.path)}
      ${keyed(item.operation, this.executionForm(item.method, item.path, item.operation, resolved))}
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

  private get infoDescription(): string {
    return stringField(fields(this.reference?.doc['info'])['description']).trim();
  }

  protected override render() {
    // A host aria-label names the whole reference, so the host becomes the named region.
    const info = fields(this.reference?.doc['info']);
    const infoTitle = normalizeLabel(stringField(info['title']));
    const infoDescription = this.infoDescription;
    const ariaLabel = viewerSemanticLabel(this, infoTitle ?? this.localize('documentViewerLabel'));
    const role = viewerSemanticRole(this, ariaLabel || viewerHostOwnsName(this) ? 'region' : null);
    if (!this.reference?.operations.length) return html`<div part="base" role=${role ?? nothing} aria-label=${ariaLabel || nothing} aria-busy=${String(this.status === 'loading')}>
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
    const groupEntries = [...groups.entries()];
    const selectedGroup = this.selected
      ? this.reference.operations.find(item => item.method + ' ' + item.path === this.selected)?.group
      : undefined;
    const resolvedActiveTag =
      groups.has(this.activeTag)
        ? this.activeTag
        : selectedGroup !== undefined && groups.has(selectedGroup)
          ? selectedGroup
          : groupEntries[0]?.[0] ?? '';
    return html`<section part="base" aria-label=${ariaLabel || nothing} aria-busy="false">
      ${this.withNavigation && groupEntries.length > 0
        ? html`<nav part="navigation" aria-label=${this.localize('navigation')}>
            ${groupEntries.map(([group], index) => {
              const tagLabel = group || this.localize('otherCategory');
              const active = group === resolvedActiveTag;
              return html`<button
                type="button"
                part="nav-item"
                aria-current=${active ? 'true' : nothing}
                @click=${() => this.selectTag(group, index)}
              >${tagLabel}</button>`;
            })}
          </nav>`
        : nothing}
      <div part="content">
        ${infoDescription
          ? html`<div part="overview">
              <lr-markdown-core
                part="description"
                .content=${infoDescription}
                .strings=${this.strings}
              ></lr-markdown-core>
            </div>`
          : nothing}
        <label>${this.localize('search')} <input type="search" maxlength="4096" spellcheck="false" autocorrect="off" autocapitalize="off" .value=${live(this.filter)}
          @input=${(event: Event) => { this.filter = (event.target as HTMLInputElement).value.slice(0, 4096); }}></label>
        ${groupEntries.length ? groupEntries.map(([group, items], index) => html`<div class="tag-section" data-tag-index=${index}>
          <h2>${group || this.localize('otherCategory')}</h2>
          ${items.map(item => {
            const key = item.method + ' ' + item.path;
            const expanded = key === this.selected;
            return html`<button type="button" aria-expanded=${String(expanded)}
              @click=${() => { this.select(expanded ? '' : key, group); }}><code>${key}</code> ${stringField(item.operation['summary'])}</button>
              ${expanded ? this.detail(item) : nothing}`;
          })}
        </div>`) : this.localize('viewerSearchNoMatches')}
      </div>
    </section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-openapi-viewer': LyraOpenapiViewer;
  }
}
