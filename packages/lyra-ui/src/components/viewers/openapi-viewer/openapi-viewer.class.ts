import { installServerControlSupport } from '../../../internal/server-control-gate.js';
import { SERVER_TEXTAREA_TEXT } from '../../../internal/server-textarea.js';
import { html, isServer, nothing, type PropertyValues } from 'lit';
import { live } from 'lit/directives/live.js';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { blankNumberConverter, literalSetConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { DEFAULT_MAX_RESOURCE_BYTES, isResourceLimitError, resolveMaxResourceBytes } from '../../../internal/resource-loader.js';
import { ViewerSourceController } from '../../../internal/viewer-source-controller.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { fields, operationKey, readReference, schemaNames, stringField, type Operation } from './openapi-reference.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { resolveIntlLocale } from '../../../internal/intl-cache.js';
import { caseFold } from '../../../internal/search-haystack.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { viewerHostOwnsName, viewerSemanticLabel, viewerSemanticRole } from '../viewer-semantic-owner.js';
import { styles } from './openapi-viewer.styles.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { projectStringList } from '../../../internal/data-descriptors.js';
import { activeFocusFromHost, captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { awaitLazyChildren } from '../../../internal/lazy-children.js';
import { LazyPartFailures } from '../../../internal/lazy-part-failures.js';
import { ViewerLinks, type LyraViewerLinks } from '../../../internal/viewer-links.js';
import {
  createViewContext, DEFAULT_MAX_BODY_LENGTH, DEFAULT_MAX_RESPONSE_BYTES, MAX_BODY_LENGTH_CEILING,
  MAX_RESPONSE_BYTES_CEILING, renderLimitNotice, renderProse, type OpenapiMessageKey, type OpenapiViewContext,
} from './openapi-context.js';
import { fragmentPrefix, readFragment, targetFragment, type FragmentTarget } from './openapi-fragment.js';
import { OpenapiDetailBridge, OpenapiNavigationBridge, OpenapiTryItBridge } from './openapi-lazy-bridges.js';
import type { OperationGroup } from './openapi-navigation.js';
import type { ResolvedOperationDetail } from './openapi-operation.js';
import type {
  LyraOpenapiOperationFetcher,
  LyraOpenapiOperationParameter,
  LyraOpenapiOperationRequest,
} from './openapi-request.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_cancel, LYRA_DEFAULT_contextInspectorTruncated, LYRA_DEFAULT_download, LYRA_DEFAULT_invalidJson, LYRA_DEFAULT_loading, LYRA_DEFAULT_logViewerFieldsTruncated, LYRA_DEFAULT_navigation, LYRA_DEFAULT_noData, LYRA_DEFAULT_otherCategory, LYRA_DEFAULT_schemaViewerRequired, LYRA_DEFAULT_search, LYRA_DEFAULT_showMore, LYRA_DEFAULT_statusError, LYRA_DEFAULT_toolParamBooleanUnset, LYRA_DEFAULT_treeLimit, LYRA_DEFAULT_viewerSearchNoMatches } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_documentPreviewFailedToLoad, LYRA_DEFAULT_documentPreviewResourceTooLarge, LYRA_DEFAULT_documentViewerLabel, LYRA_DEFAULT_openapiViewerBinaryResponse, LYRA_DEFAULT_openapiViewerNoSecurity, LYRA_DEFAULT_openapiViewerResponseTruncated, LYRA_DEFAULT_openapiViewerScopes, LYRA_DEFAULT_openapiViewerSecurityAny, LYRA_DEFAULT_openapiViewerTagOperations, LYRA_DEFAULT_openapiViewerTryIt } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const OPENAPI_VIEWER_CHILDREN = {
  'markdown-core': () => import('../../lr-markdown-core.js'),
  'code-block-core': () => import('../../lr-code-block-core.js'),
  'json-schema-viewer': () => import('../../lr-json-schema-viewer.js'),
};

export type {
  LyraOpenapiOperationFetcher,
  LyraOpenapiOperationParameter,
  LyraOpenapiOperationRequest,
};

/** @deprecated Use `LyraOpenapiOperationFetcher`. */
export type OpenapiOperationFetcher = LyraOpenapiOperationFetcher;
/** @deprecated Use `LyraOpenapiOperationParameter`. */
export type OpenapiOperationParameter = LyraOpenapiOperationParameter;
export type {
  /** @deprecated Use `LyraOpenapiOperationRequest`. */
  LyraOpenapiOperationRequest as OpenapiOperationRequest,
};

export type { LyraViewerLinks } from '../../../internal/viewer-links.js';

/** What opening, closing or jumping to an entry does to the browser history. */
export type LyraOpenapiHashHistory = 'replace' | 'push';

/** @deprecated Use `LyraOpenapiHashHistory`. */
export type OpenapiHashHistory = LyraOpenapiHashHistory;

const HASH_HISTORY = literalSetConverter<LyraOpenapiHashHistory>(['replace', 'push'], 'replace');

// `input` is composed too: typing in the search, parameter and body fields is internal state.
const CHILD_EVENTS = ['lr-schema-select', 'lr-copy', 'lr-copy-error', 'lr-error', 'lr-load', 'lr-toggle-request',
  'lr-toggle', 'lr-line-activate', 'lr-link-activate', 'lr-text-select', 'lr-render-error', 'lr-content-settled', 'input'] as const;
/** Tag descriptions shown as Markdown; the rest stay plain text, to bound the parsing on load. */
const MAX_MARKDOWN_TAGS = 200;
/** Sample languages retained from `clients`, and the longest language name accepted. */
const MAX_CLIENTS = 8;
const MAX_CLIENT_NAME_LENGTH = 64;

export interface LyraOpenapiViewerEventMap {
  'lr-error': CustomEvent<{ readonly reason: 'size-limit' | 'load-error' }>;
  'lr-link-activate': CustomEvent<{ href: string }>;
}

/**
 * OpenAPI 3 JSON reference with searchable operations grouped by their first tag. An expanded
 * operation shows its authorization, parameters, request body, responses with their headers, and
 * samples; descriptions are sanitized Markdown.
 * @customElement lr-openapi-viewer
 * @csspart base - Reference browser.
 * @csspart overview - Document overview area rendering `info.description` when present.
 * @csspart description - Sanitized Markdown view of `info.description`.
 * @csspart navigation - Optional tag navigation sidebar rendered when `with-navigation` is set.
 * @csspart navigation-toggle - Button that discloses the navigation list in a narrow container.
 * @csspart navigation-list - Scrollable list of tags and operations inside `navigation`.
 * @csspart nav-item - Tag jump button inside `navigation`.
 * @csspart nav-toggle - Button that shows or hides the operations of a tag inside `navigation`.
 * @csspart nav-operation - Operation jump button inside `navigation`.
 * @csspart content - Main search and operation list column.
 * @csspart search-input - Search field above the operations.
 * @csspart error - Localized load error message, and the notice, above the content, that a part of the viewer could not be loaded.
 * @csspart spinner - Loading state.
 * @csspart tag-link - Link around a tag heading, rendered when `hash-prefix` is set.
 * @csspart tag-description - Description of a tag above its operations.
 * @csspart operation - Selected operation details.
 * @csspart security - Authorization an operation needs.
 * @csspart headers - Documented headers of a response.
 * @csspart schema-more - Button that shows the next part of a large schema.
 * @csspart limit - Localized notice shown when a display cap omits additional specification items.
 * @csspart response - Result of an executed request.
 * @csspart response-note - Notice that the result was cut at the size limit.
 * @csspart response-save - Button that saves a binary, cut or attached result as a file.
 * @csspart response-headers - Headers of the result.
 * @cssprop [--lr-openapi-viewer-scroll-offset=0px] - Space kept free above the navigation and above
 *   an entry it jumps to, for example the height of a fixed page header.
 * @cssprop [--lr-openapi-viewer-navigation-max-block-size=100dvh] - Tallest the navigation list grows
 *   before it scrolls, scroll offset included.
 * @event lr-error - Fired once after a source failure renders. detail.reason is size-limit for
 * a resource limit or load-error for other source failures. Bubbles, composed, not cancelable.
 * @event lr-link-activate - Cancelable. Fired when an external HTTP(S) hyperlink inside a Markdown
 *   description is activated while `links` is `'event'` or `'native'`. `detail: { href: string }`.
 * @status experimental
 * @since 35.0.0
 */
export class LyraOpenapiViewer extends LyraElement<LyraOpenapiViewerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    cancel: LYRA_DEFAULT_cancel,
    contextInspectorTruncated: LYRA_DEFAULT_contextInspectorTruncated,
    documentPreviewFailedToLoad: LYRA_DEFAULT_documentPreviewFailedToLoad,
    documentPreviewResourceTooLarge: LYRA_DEFAULT_documentPreviewResourceTooLarge,
    documentViewerLabel: LYRA_DEFAULT_documentViewerLabel,
    download: LYRA_DEFAULT_download,
    invalidJson: LYRA_DEFAULT_invalidJson,
    loading: LYRA_DEFAULT_loading,
    logViewerFieldsTruncated: LYRA_DEFAULT_logViewerFieldsTruncated,
    navigation: LYRA_DEFAULT_navigation,
    noData: LYRA_DEFAULT_noData,
    openapiViewerBinaryResponse: LYRA_DEFAULT_openapiViewerBinaryResponse,
    openapiViewerNoSecurity: LYRA_DEFAULT_openapiViewerNoSecurity,
    openapiViewerResponseTruncated: LYRA_DEFAULT_openapiViewerResponseTruncated,
    openapiViewerScopes: LYRA_DEFAULT_openapiViewerScopes,
    openapiViewerSecurityAny: LYRA_DEFAULT_openapiViewerSecurityAny,
    openapiViewerTagOperations: LYRA_DEFAULT_openapiViewerTagOperations,
    openapiViewerTryIt: LYRA_DEFAULT_openapiViewerTryIt,
    otherCategory: LYRA_DEFAULT_otherCategory,
    schemaViewerRequired: LYRA_DEFAULT_schemaViewerRequired,
    search: LYRA_DEFAULT_search,
    showMore: LYRA_DEFAULT_showMore,
    statusError: LYRA_DEFAULT_statusError,
    toolParamBooleanUnset: LYRA_DEFAULT_toolParamBooleanUnset,
    treeLimit: LYRA_DEFAULT_treeLimit,
    viewerSearchNoMatches: LYRA_DEFAULT_viewerSearchNoMatches,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static {
    installServerControlSupport();
  }

  static override styles = [LyraElement.styles, styles, viewerLoadingStyles];
  /** OpenAPI document. When supplied, takes precedence over src. */
  @property({ attribute: false }) spec?: unknown;
  /** URL of an OpenAPI JSON document. */
  @property({ converter: declaredDefaultConverter('') }) src = '';
  /** Byte limit for src only. Defaults to 25 MiB, clamped to 1 byte through 250 MiB. */
  // numeric-guard-exempt: resolveMaxResourceBytes clamps the byte budget before reading the response.
  @property({ converter: blankNumberConverter(DEFAULT_MAX_RESOURCE_BYTES), attribute: 'max-bytes' })
  maxBytes: number = DEFAULT_MAX_RESOURCE_BYTES;
  /** Opt-in URL fragment namespace for the expanded operation and tag links. A `/` in it is kept, so
   *  it can be a hash router's own route; closing the operation restores that route. */
  @property({ attribute: 'hash-prefix', converter: declaredDefaultConverter('') }) hashPrefix = '';
  /** `replace` keeps one history entry for the viewer. `push` adds one whenever the reader opens or
   *  closes an operation or jumps to a tag, so the Back button returns to the previous one. Has no
   *  effect without `hashPrefix`. */
  @property({ attribute: 'hash-history', converter: HASH_HISTORY }) hashHistory: LyraOpenapiHashHistory = 'replace';
  /** Renders a navigation sidebar of tags and their operations that marks the entry in view. In a
   *  narrow container it becomes a disclosure. */
  @property({ type: Boolean, reflect: true, attribute: 'with-navigation' }) withNavigation = false;
  /** Opt-in request handler, called only when the user submits the selected operation. */
  @property({ attribute: false }) operationFetcher?: LyraOpenapiOperationFetcher;
  /** Most characters the text body of a request accepts: 16,384 by default, clamped to 1 through 1,048,576. */
  @property({ converter: blankNumberConverter(DEFAULT_MAX_BODY_LENGTH), attribute: 'max-body-length' })
  maxBodyLength: number = DEFAULT_MAX_BODY_LENGTH;
  /** Bytes of response text shown: 65,536 by default, clamped to 1 byte through 16 MiB. Longer text is
   *  cut with a note and offered as a file. */
  @property({ converter: blankNumberConverter(DEFAULT_MAX_RESPONSE_BYTES), attribute: 'max-response-bytes' })
  maxResponseBytes: number = DEFAULT_MAX_RESPONSE_BYTES;
  /** Shows a complete JSON answer with line breaks and indentation. Its values stay as sent, and so
   *  does a saved file. */
  @property({ type: Boolean, attribute: 'indent-json' }) indentJson = false;
  /** External HTTP(S) hyperlink policy inside Markdown descriptions: `'event'` (default) emits
   *  cancelable `lr-link-activate`, `'off'` keeps links passive, and `'native'` opens uncanceled
   *  links in a new browsing context with `noopener,noreferrer`. */
  @property({ useDefault: true }) links: LyraViewerLinks = 'event';
  private _clients?: readonly string[];
  /** Sample languages. Authored x-codeSamples take precedence over the generated HTTP, JavaScript,
   *  Python and curl samples.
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
  /** Tag in view or last jumped to; undefined follows the expanded operation. */
  @state() private activeTag: string | undefined;
  @state() private activeOperation = '';
  /** Groups the user opened or closed in the navigation; the others follow the active tag. */
  @state() private navigationGroups: ReadonlyMap<string, boolean> = new Map();
  @state() private navigationOpen = false;
  /** Extra parts shown per large schema of the expanded operation. */
  @state() private schemaParts: ReadonlyMap<string, number> = new Map();
  @state() private bodyType = '';
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite', 'assertive'] });
  private readonly lazyParts = new LazyPartFailures(this, () => this.announcements, () => this.localize('agentQuestionFormLoadFailed'));
  private readonly source: ViewerSourceController = new ViewerSourceController(this, {
    retainAcrossMove: () => true,
    isSuperseded: () => this.documentSource !== this.referenceSource,
    load: async (response, token) => {
      const text = await this.source.readText(response, resolveMaxResourceBytes(this.maxBytes));
      if (this.source.isStale(token)) return;
      this.accept(JSON.parse(text));
    },
    onError: error => this.fail(isResourceLimitError(error)),
  });

  private async refreshAfterLazyLoad(): Promise<boolean> {
    if (this.isUpdatePending) await super.getUpdateComplete();
    if (!this.isConnected) return false;
    this.requestUpdate();
    return super.getUpdateComplete();
  }

  // @renderController OpenapiTryItBridge
  private readonly tryIt = new OpenapiTryItBridge(
    this,
    () => { this.requestUpdate(); },
    () => this.refreshAfterLazyLoad(),
    this.lazyParts,
  );
  // @renderController OpenapiDetailBridge
  private readonly detailBridge = new OpenapiDetailBridge(
    this,
    () => this.refreshAfterLazyLoad(),
    this.lazyParts,
  );
  private readonly documentLinks = new ViewerLinks(
    this,
    () => (this.referenceSource === this.documentSource ? this.reference : undefined),
    (href) => !this.emit('lr-link-activate', { href }, { cancelable: true }).defaultPrevented,
  );
  private sourceEpoch = 0;
  /** The source `reference` was read from. */
  private referenceSource?: unknown;
  private reportedEpoch = -1;
  private tooLarge = false;
  /** Set while keyboard focus sits on the execution controls, so it follows them as they change. */
  private actionFocus = false;

  private eventsSealed = false;
  private readonly stopChildEvent = (event: Event): void => { event.stopPropagation(); };

  private hashWindow?: Window | null;
  private pendingReveal: { readonly target: FragmentTarget; readonly settle: boolean } | undefined;
  private stopSettling: (() => void) | undefined;
  // @renderController OpenapiNavigationBridge
  private readonly navigationBridge = new OpenapiNavigationBridge(
    this,
    entry => {
      const index = Number(entry.closest<HTMLElement>('.tag-section')?.dataset['tagIndex']);
      this.activeTag = this.groups[index]?.[0];
      this.activeOperation = (entry as HTMLElement).dataset['operation'] ?? '';
    },
    () => this.refreshAfterLazyLoad(),
    this.lazyParts,
  );

  private readonly onHashChange = (): void => { this.readHash('scroll'); };

  /** Follows the fragment. `keep` leaves the page where it is when the operation is already open,
   *  as after a reconnect; `settle` is the first scroll once a document has loaded. */
  private readHash(mode: 'keep' | 'settle' | 'scroll'): void {
    if (!this.hashPrefix || !this.hashWindow) return;
    const target = readFragment(this.hashPrefix, this.hashWindow.location.hash);
    const selected = target?.kind === 'operation' ? target.key : '';
    if (selected !== this.selected) this.showOperation(selected);
    else if (mode === 'keep') return;
    if (!target) return;
    // The linked entry must be on the page, whatever was searched for before.
    this.filter = '';
    this.activeTag = target.kind === 'tag' ? target.group : undefined;
    this.activeOperation = selected;
    this.pendingReveal = { target, settle: mode !== 'scroll' };
    this.requestUpdate();
  }

  private ownerView(): Window & typeof globalThis {
    return (this.ownerDocument?.defaultView ?? globalThis) as Window & typeof globalThis;
  }

  private bindHashWindow(): void {
    this.hashWindow?.removeEventListener('hashchange', this.onHashChange);
    // A global listener exists only while a fragment namespace is set.
    this.hashWindow = this.isConnected && this.hashPrefix ? this.ownerDocument?.defaultView : undefined;
    this.hashWindow?.addEventListener('hashchange', this.onHashChange);
    this.readHash('keep');
  }

  /** Focuses the search field, for example from an application shortcut. Does nothing while no
   *  operation is available. */
  focusSearch(options?: FocusOptions): void {
    this.renderRoot?.querySelector<HTMLElement>('[part="search-input"]')?.focus(options);
  }

  /** Expands an operation, or none, dropping everything entered or shown for the previous one. */
  private showOperation(key: string): void {
    this.tryIt.cancel();
    this.selected = key;
    this.schemaParts = new Map();
    this.bodyType = '';
  }

  /** Points the fragment at `target`, or back at the namespace itself. */
  private writeHash(target: FragmentTarget | undefined): void {
    if (!this.hashPrefix || !this.hashWindow) return;
    try {
      const view = this.ownerView();
      const url = new view.URL(this.hashWindow.location.href);
      url.hash = target ? targetFragment(this.hashPrefix, target) : fragmentPrefix(this.hashPrefix);
      const { history, location } = this.hashWindow;
      if (this.hashHistory === 'push' && url.href !== location.href) history.pushState(null, '', url.href);
      else history.replaceState(history.state, '', url.href);
    } catch { /* The embedding document may restrict history access. */ }
  }

  private select(key: string, group: string): void {
    this.showOperation(key);
    this.activeOperation = key;
    if (key) this.activeTag = group;
    this.writeHash(key ? { kind: 'operation', key } : undefined);
  }

  private goToTag(group: string): void {
    this.activeTag = group;
    this.activeOperation = '';
    this.writeHash({ kind: 'tag', group });
    this.revealFromNavigation({ kind: 'tag', group });
  }

  private goToOperation(key: string, group: string): void {
    if (key !== this.selected) this.select(key, group);
    else {
      this.activeTag = group;
      this.activeOperation = key;
      this.writeHash({ kind: 'operation', key });
    }
    this.revealFromNavigation({ kind: 'operation', key });
  }

  private revealFromNavigation(target: FragmentTarget): void {
    this.pendingReveal = { target, settle: false };
    this.requestUpdate();
    if (!this.navigationOpen) return;
    // The disclosed list closes under the pressed entry, so focus returns to its button.
    this.navigationOpen = false;
    const toggle = this.renderRoot.querySelector<HTMLElement>('[part="navigation-toggle"]');
    if (toggle?.getClientRects().length && shadowFocusTarget(this)?.closest('[part="navigation-list"]')) toggle.focus({ preventScroll: true });
  }

  private readonly onTagLink = (event: MouseEvent): void => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const index = Number((event.currentTarget as Element).closest<HTMLElement>('.tag-section')?.dataset['tagIndex']);
    const group = this.groups[index]?.[0];
    if (group !== undefined) this.goToTag(group);
  };

  private entryFor(target: FragmentTarget): Element | undefined {
    const entries = [...this.renderRoot.querySelectorAll<HTMLElement>('.entry')];
    if (target.kind === 'operation') return entries.find(entry => entry.dataset['operation'] === target.key);
    const index = this.groups.findIndex(([group]) => group === target.group);
    return entries.find(entry => entry.localName === 'h2' && entry.closest<HTMLElement>('.tag-section')?.dataset['tagIndex'] === String(index));
  }

  /** Scrolls to a linked entry once it is rendered. */
  private revealPending(): void {
    const pending = this.pendingReveal;
    if (!pending || !this.reference) return;
    this.pendingReveal = undefined;
    this.stopSettling?.();
    const entry = this.entryFor(pending.target);
    if (!entry) return;
    if (this.withNavigation) this.navigationBridge.pin(entry);
    if (pending.settle) this.settleOn(entry);
    else entry.scrollIntoView({ block: 'start', behavior: motionScrollBehavior(this) });
  }

  /** The first scroll after loading: lazily rendered descriptions above the entry can still move it,
   *  so it is placed again after them unless the reader has started to scroll. */
  private settleOn(entry: Element): void {
    const place = (): void => { entry.scrollIntoView({ block: 'start', behavior: 'instant' }); };
    place();
    const view = this.ownerView();
    const intents = ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const;
    const stop = (): void => {
      for (const type of intents) view.removeEventListener(type, stop, true);
      if (this.stopSettling === stop) this.stopSettling = undefined;
    };
    for (const type of intents) view.addEventListener(type, stop, { capture: true, passive: true });
    this.stopSettling = stop;
    void this.updateComplete.then(() => {
      if (this.stopSettling !== stop) return;
      stop();
      if (entry.isConnected) place();
    });
  }

  /** A same-task DOM move keeps the reference, selection and pending request; a genuine
   *  disconnect ends them. */
  private readonly detached = new DeferredTeardown(() => {
    this.tryIt.cancel();
    this.stopSettling?.();
    this.navigationBridge.disconnect();
    this.hashWindow?.removeEventListener('hashchange', this.onHashChange);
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
    this.tryIt.cancel();
    this.navigationBridge.resume();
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
    this.navigationBridge.resume();
    this.bindHashWindow();
    if (this.hasUpdated && this.src && this.spec === undefined) this.requestUpdate('src', undefined);
    // A part that finished loading while the viewer was out of the page is still missing.
    else if (this.hasUpdated) this.requestUpdate();
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    // A defined spec takes precedence, so a src change alone is inert while it is set.
    const sourceChanged = changed.has('spec') || (this.spec === undefined && (changed.has('src') || changed.has('maxBytes')));
    if (changed.has('operationFetcher') || sourceChanged) this.tryIt.cancel();
    if (changed.has('hashPrefix')) this.bindHashWindow();
    if (this.withNavigation) this.navigationBridge.ensureLoaded();
    else this.lazyParts.forget('navigation');
    if (this.operationFetcher) this.tryIt.ensureLoaded();
    else this.lazyParts.forget('try-it');
    if (!sourceChanged) {
      if (this.selected) this.detailBridge.ensureLoaded();
      else this.lazyParts.forget('operation');
      return;
    }
    this.sourceEpoch++;
    this.searchText = new WeakMap();
    this.detailBridge.clearCaches();
    this.navigationGroups = new Map();
    this.source.cancel();
    this.reference = undefined;
    this.referenceSource = this.documentSource;
    this.filter = '';
    this.showOperation('');
    this.activeTag = undefined;
    this.pendingReveal = undefined;
    this.activeOperation = '';
    this.readHash('settle');
    if (this.selected) this.detailBridge.ensureLoaded();
    else this.lazyParts.forget('operation');
    if (this.spec !== undefined) this.accept(this.spec);
    else if (this.src) {
      this.status = 'loading';
      if (this.isConnected) void this.source.begin(this.src);
    } else this.status = 'empty';
  }

  private get documentSource(): unknown {
    return this.spec !== undefined ? this.spec : this.src;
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
    if (this.reference) void this.lazyParts.children(OPENAPI_VIEWER_CHILDREN);
    else this.lazyParts.forget('children');
    if (this.withNavigation && this.navigationHeld) this.scheduleAfterUpdate(() => { this.requestUpdate(); }, 'navigation');
    this.navigationBridge.observe(this.withNavigation ? [...this.renderRoot.querySelectorAll('.entry')] : []);
    this.revealPending();
    if (this.withNavigation && ['activeTag', 'activeOperation'].some(name => (changed as ReadonlyMap<PropertyKey, unknown>).has(name))) {
      this.navigationBridge.revealCurrentEntry(this.renderRoot);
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
    const { outcome, attempt } = this.tryIt;
    if (outcome?.pending) this.announcements.transition('execution', `loading:${attempt}`, this.localize('loading'), 'polite');
    else if (outcome?.failed) this.announcements.transition('execution', `error:${attempt}`, this.localize('statusError'), 'assertive');
    else if (outcome?.answer) this.announcements.transition('execution', `complete:${attempt}`, `HTTP ${this.tryIt.formatHttpStatus(outcome.answer.status, this.effectiveLocale)}`, 'polite');
    else this.announcements.transition('execution', 'idle');
    this.keepActionFocus();
  }

  /** Moves focus from Try it to Cancel while a request is pending, and back once it settles,
   *  whenever the focused control was disabled or removed under it. */
  private keepActionFocus(): void {
    if (!this.actionFocus) return;
    const pending = this.tryIt.outcome?.pending === true;
    if (!pending) this.actionFocus = false;
    const form = this.renderRoot.querySelector('form');
    const target = form?.querySelector<HTMLButtonElement>(pending ? 'button[data-action="cancel"]' : 'button[type="submit"]');
    const active = shadowFocusTarget(this);
    const documentActive = activeFocusFromHost(this);
    const lost = active === null
      ? documentActive === null || documentActive === this || documentActive === this.ownerDocument.body
      : active.matches(':disabled');
    if (lost && target && !target.disabled) target.focus();
  }

  private focusInForm(form: Element): boolean {
    const active = shadowFocusTarget(this);
    return active !== null && form.contains(active);
  }

  private message(): string {
    if (this.status === 'error') return this.tooLarge
      ? this.localize('documentPreviewResourceTooLarge') : this.localize('documentPreviewFailedToLoad');
    if (this.status === 'loading') return this.localize('loading');
    return this.localize('noData');
  }

  private get context(): OpenapiViewContext {
    return createViewContext({
      localize: (key: OpenapiMessageKey, fallback, values) => this.localize(key, fallback, values),
      strings: this.strings,
      locale: this.effectiveLocale,
      markdownLinks: () => this.documentLinks.surface('markdown'),
    });
  }

  private get bodyLimit(): number {
    return finiteInteger(this.maxBodyLength, DEFAULT_MAX_BODY_LENGTH, 1, MAX_BODY_LENGTH_CEILING);
  }

  private executionForm(item: Operation, detail: ResolvedOperationDetail) {
    const { operationFetcher: handler, reference, spec, src } = this;
    if (!handler) return nothing;
    const isCurrent = () => this.isConnected && this.operationFetcher === handler && this.reference === reference
      && this.spec === spec && (spec !== undefined || this.src === src) && this.selected === operationKey(item);
    return this.tryIt.render(this.context, {
      detail,
      mediaType: this.bodyType,
      maxBodyLength: this.bodyLimit,
      indentJson: this.indentJson,
      outcome: this.tryIt.outcome,
      onSubmit: event => {
        event.preventDefault();
        if (this.tryIt.running || !isCurrent()) return;
        const form = event.currentTarget as HTMLFormElement;
        void this.tryIt.submit({
          form,
          handler,
          item,
          operationId: stringField(item.operation['operationId']),
          detail,
          mediaType: this.bodyType,
          maxBodyLength: this.bodyLimit,
          maxResponseBytes: finiteInteger(this.maxResponseBytes, DEFAULT_MAX_RESPONSE_BYTES, 1, MAX_RESPONSE_BYTES_CEILING),
          invalidJsonMessage: this.localize('invalidJson'),
          view: this.ownerView(),
          onFocusInForm: () => {
            if (this.focusInForm(form)) this.actionFocus = true;
          },
          isCurrent,
        });
      },
      onMediaType: type => { this.bodyType = type; },
      onCancel: event => {
        if (this.focusInForm(event.currentTarget as Element)) this.actionFocus = true;
        this.tryIt.stop();
      },
      onSave: answer => { this.tryIt.saveAnswer(answer, this.ownerDocument); },
    });
  }

  private readonly onShowMoreSchema = (slot: string, event: Event): void => {
    const button = event.currentTarget as HTMLElement;
    const mayFocus = shadowFocusTarget(this) === button && captureFocusContinuity(this);
    this.schemaParts = new Map(this.schemaParts).set(slot, (this.schemaParts.get(slot) ?? 0) + 1);
    // With the last part the button goes, so focus moves to what it revealed.
    const container = button.parentElement;
    void this.updateComplete.then(() => {
      if (!mayFocus || !mayFocus() || button.isConnected) return;
      [...container?.querySelectorAll<HTMLElement>(':scope > .schema-part') ?? []].at(-1)?.focus({ preventScroll: true });
    });
  };

  private detail(item: Operation) {
    return this.detailBridge.renderOperation({
      doc: this.reference!.doc,
      item,
      context: this.context,
      clients: this.clients,
      view: this.ownerView(),
      base: this.documentAddress,
      schemaParts: this.schemaParts,
      showMore: this.onShowMoreSchema,
      renderExecution: detail => this.executionForm(item, detail),
    });
  }

  /** Address of a fetched document; its relative servers are resolved against it. */
  private get documentAddress(): string | undefined {
    if (this.spec !== undefined) return undefined;
    try { return new (this.ownerView().URL)(this.src, this.ownerDocument?.baseURI).href; } catch { return undefined; }
  }

  private searchText = new WeakMap<object, { locale: string; text: string }>();

  private operationSearchText(item: Operation): string {
    const locale = resolveIntlLocale(this.effectiveLocale);
    const cached = this.searchText.get(item);
    if (cached?.locale === locale) return cached.text;
    const { summary, operationId, description } = item.operation;
    const text = caseFold([item.method, item.path, item.group, ...[summary, operationId, description].map(value => stringField(value)), ...schemaNames(this.reference!.doc, item)]
      .join('\n'), locale);
    this.searchText.set(item, { locale, text });
    return text;
  }

  /** Operations by tag as rendered: filtered by the search text. */
  private groups: readonly OperationGroup[] = [];

  private groupOperations(): readonly OperationGroup[] {
    const query = caseFold(this.filter.trim(), this.effectiveLocale);
    const groups = new Map<string, Operation[]>();
    for (const item of this.reference?.operations ?? []) {
      if (query && !this.operationSearchText(item).includes(query)) continue;
      const items = groups.get(item.group);
      if (items) items.push(item);
      else groups.set(item.group, [item]);
    }
    return [...groups];
  }

  private renderGroup([group, items]: OperationGroup, index: number) {
    const { context } = this;
    const label = group || this.localize('otherCategory');
    const description = this.reference!.tags.get(group);
    return html`<div class="tag-section" data-tag-index=${index}>
      <h2 class="entry">${this.hashPrefix
        ? html`<a part="tag-link" href=${'#' + targetFragment(this.hashPrefix, { kind: 'tag', group })} @click=${this.onTagLink}>${label}</a>`
        : label}</h2>
      ${description ? html`<div part="tag-description">${index < MAX_MARKDOWN_TAGS ? renderProse(context, description, 2) : html`<p>${description}</p>`}</div>` : nothing}
      ${items.map(item => {
        const key = operationKey(item);
        const expanded = key === this.selected;
        return html`<div class="entry" data-operation=${key}><button type="button" aria-expanded=${String(expanded)}
          @click=${() => { this.select(expanded ? '' : key, group); }}><code>${key}</code> ${stringField(item.operation['summary'])}</button>
          ${expanded ? this.detail(item) : nothing}</div>`;
      })}
    </div>`;
  }

  private navigationHeld = false;

  private navigation(activeTag: string) {
    const expanded = (group: string): boolean => this.navigationGroups.get(group) ?? group === activeTag;
    return this.navigationBridge.render(this.context, {
      groups: this.groups,
      activeTag,
      activeOperation: this.activeOperation,
      open: this.navigationOpen,
      expanded,
      onToggleList: () => { this.navigationOpen = !this.navigationOpen; },
      onToggleGroup: group => { this.navigationGroups = new Map(this.navigationGroups).set(group, !expanded(group)); },
      onTag: group => { this.goToTag(group); },
      onOperation: (key, group) => { this.goToOperation(key, group); },
    });
  }

  private get infoDescription(): string {
    return stringField(fields(this.reference?.doc['info'])['description']).trim();
  }

  /** @internal */
  [SERVER_TEXTAREA_TEXT](): string | readonly string[] {
    return this.tryIt.serverTextareaText();
  }

  protected override render() {
    this.tryIt.clearServerTextareaTexts();
    // Whether the navigation code is already loaded must not decide what a server sends, nor what the
    // browser compares with it.
    this.navigationHeld = isServer || (this.hydratingServerShadow === true && !this.hasUpdated);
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
    this.groups = this.groupOperations();
    const shown = (group: string | undefined): group is string =>
      group !== undefined && this.groups.some(([candidate]) => candidate === group);
    const selectedGroup = this.reference.operations.find(item => operationKey(item) === this.selected)?.group;
    const activeTag = [this.activeTag, selectedGroup].find(shown) ?? this.groups[0]?.[0] ?? '';
    return html`<section part="base" aria-label=${ariaLabel || nothing} aria-busy="false">
      ${this.lazyParts.render()}${this.withNavigation && !this.navigationHeld && this.groups.length > 0 ? this.navigation(activeTag) : nothing}
      <div part="content">
        ${infoDescription
          ? html`<div part="overview">
              <lr-markdown-core
                part="description"
                .content=${infoDescription}
                .strings=${this.strings}
                .withoutImages=${true}
                ${this.documentLinks.surface('markdown')}
              ></lr-markdown-core>
            </div>`
          : nothing}
        ${this.reference.truncations.map(({ kind, limit }) => renderLimitNotice(this.context, limit, kind === 'strings' ? 'text' : 'items'))}
        <label>${this.localize('search')} <input part="search-input" type="search" maxlength="4096" spellcheck="false" autocorrect="off" autocapitalize="off" .value=${live(this.filter)}
          @input=${(event: Event) => { this.filter = (event.target as HTMLInputElement).value.slice(0, 4096); }}></label>
        ${this.groups.length ? this.groups.map((group, index) => this.renderGroup(group, index)) : this.localize('viewerSearchNoMatches')}
      </div>
    </section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-openapi-viewer': LyraOpenapiViewer;
  }
}
