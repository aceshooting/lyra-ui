import {
  collectionSupport,
  getCollectionDateTime,
  getCollectionSnapshotEntries,
  isImmutableBlob,
} from '../../../internal/collection-snapshot.js';
import { isPlainDataRecord } from '../../../internal/data-descriptors.js';
import { sameApprovalArgs } from '../../../internal/approval-args.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { keyed } from 'lit/directives/keyed.js';
import { lengthOrNumberConverter, literalSetConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { resolveCssLength } from '../../../internal/css-length.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { safeFrameSrc } from '../../../internal/safe-url.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { styles } from './mcp-app.styles.js';
import { McpAppSession, MCP_APP_PROXY_DOCUMENT, mcpRecord } from './mcp-app-protocol.js';
import type { McpAppProtocol, McpAppHostCapabilities, McpAppRequestDetail, McpAppRequestId, McpAppResponseOptions, McpAppNotificationMethod } from './mcp-app-protocol.js';
export type { McpAppProtocol, McpAppHostCapabilities, McpAppRequestDetail, McpAppRequestId, McpAppResponseOptions, McpAppRequestMethod, McpAppNotificationMethod } from './mcp-app-protocol.js';
import { purposeAccessibleLabel } from '../semantic-owner.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_mcpAppLabel, LYRA_DEFAULT_mcpAppLoading, LYRA_DEFAULT_mcpAppUnavailable } from '../../../internal/default-strings/agent-tools.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


const MCP_APP_PROTOCOL = literalSetConverter<McpAppProtocol>(['legacy', 'mcp-apps'], 'mcp-apps');

export interface McpAppPermissions {
  readonly camera?: boolean;
  readonly microphone?: boolean;
  readonly geolocation?: boolean;
  readonly clipboardRead?: boolean;
  readonly clipboardWrite?: boolean;
}

export interface McpAppCsp {
  readonly connectDomains?: readonly string[];
  /** HTTP(S) origins authorized by the embedding host. In mcp-apps mode these also allow
   * external scripts and styles; legacy mode keeps scripts and styles inline-only. */
  readonly resourceDomains?: readonly string[];
  readonly frameDomains?: readonly string[];
}

interface McpAppResourceBase {
  readonly uri: string;
  readonly title?: string;
  readonly permissions?: McpAppPermissions;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

/** An executable app resource with exactly one document source. */
export type McpAppResource = McpAppResourceBase & (
  | {
      /** Executable app document. It is assigned only to a uniquely-origin sandboxed iframe. */
      readonly html: string;
      readonly src?: never;
      readonly csp?: McpAppCsp;
    }
  | {
      /** HTTP(S) or relative app URL; its own server's CSP governs it, so it takes no `csp`. */
      readonly src: string;
      readonly html?: never;
      readonly csp?: never;
    }
);

export interface McpAppToolCallDetail {
  requestId?: string;
  name: string;
  args: unknown;
  /** Opaque, monotonically increasing id of the frame generation that raised this request. Every
   *  valid `resource` replacement, adoption, or reconnect starts a fresh generation, so a host
   *  that hands this value back to `postToolResult()` has its asynchronous reply dropped instead
   *  of delivered into whatever unrelated app is mounted by the time it resolves. */
  frameGeneration: number;
}

export type McpAppToolResultOptions =
  | { frameGeneration: number; result: unknown; error?: never }
  | { frameGeneration: number; error: string; result?: never };

export interface LyraMcpAppEventMap {
  'lr-mcp-ready': CustomEvent<{ uri: string }>;
  'lr-mcp-initialized': CustomEvent<{ uri: string; frameGeneration: number }>;
  'lr-mcp-request': CustomEvent<McpAppRequestDetail>;
  'lr-mcp-tool-call': CustomEvent<McpAppToolCallDetail>;
  'lr-mcp-send-message': CustomEvent<{ message: unknown }>;
  'lr-mcp-open-link': CustomEvent<{ href: string }>;
  'lr-mcp-log': CustomEvent<{ level: string; value: unknown }>;
  'lr-mcp-resize': CustomEvent<{ height: number }>;
}

type HostMessage =
  | { channel: 'lyra-mcp-app'; version: 1; type: 'mcp-apps'; message: Record<string, unknown> }
  | { channel: 'lyra-mcp-app'; version: 1; type: 'mcp-resource'; title: string; allow: string; html?: string; src?: string }
  | { channel: 'lyra-mcp-app'; version: 1; type: 'host-context'; context: unknown }
  | {
      channel: 'lyra-mcp-app';
      version: 1;
      type: 'tool-result';
      requestId: string;
      result?: unknown;
      error?: string;
    };

interface ResolvedMcpAppResource {
  resource: McpAppResource;
  uri: string;
  html?: string;
  src?: string;
  srcOrigin?: string;
}

function resolveRemoteSrc(
  rawSrc: unknown,
  baseURI: string | undefined,
  URLCtor: typeof URL,
): { href: string; origin: string } | null {
  const safe = safeFrameSrc(rawSrc, URLCtor);
  if (!safe) return null;
  try {
    const resolved = new URLCtor(safe, baseURI);
    if (
      (resolved.protocol !== 'http:' && resolved.protocol !== 'https:')
      || resolved.username !== ''
      || resolved.password !== ''
    ) {
      return null;
    }
    return { href: resolved.href, origin: resolved.origin };
  } catch {
    return null;
  }
}

function resolveResource(
  resource: McpAppResource | null | undefined,
  baseURI: string | undefined,
  URLCtor: typeof URL,
): ResolvedMcpAppResource | null {
  const value = mcpRecord(resource);
  if (!value || typeof value['uri'] !== 'string') return null;
  const uri = value['uri'].trim();
  if (!uri) return null;

  const ownsHtml = Object.prototype.hasOwnProperty.call(value, 'html');
  const ownsSrc = Object.prototype.hasOwnProperty.call(value, 'src');
  if (ownsHtml === ownsSrc) return null;

  if (ownsHtml) {
    if (typeof value['html'] !== 'string' || value['html'].length === 0) return null;
    return { resource: resource!, uri, html: value['html'] };
  }

  const resolved = resolveRemoteSrc(value['src'], baseURI, URLCtor);
  return resolved ? { resource: resource!, uri, src: resolved.href, srcOrigin: resolved.origin } : null;
}

/** Rebuilds a snapshot value from arrays and records only, so that maps, sets and dates compare by
 *  content. A Blob stays itself and compares by identity. Throws when the budget is spent. */
function comparable(value: unknown, budget: { remaining: number }): unknown {
  if (!value || typeof value !== 'object') return value;
  if (--budget.remaining < 0) throw new RangeError('Too many values to compare');
  const visit = (child: unknown): unknown => comparable(child, budget);
  const collection = getCollectionSnapshotEntries(value);
  if (collection?.kind === 'map') return ['map', ...Array.from(collection.entries, (entry) => entry.map(visit))];
  if (collection) return ['set', ...Array.from(collection.values, visit)];
  const time = getCollectionDateTime(value);
  if (time !== undefined) return ['date', time];
  // Tagged like the others, so that no array equals a collection's tagged form.
  if (Array.isArray(value)) return ['array', ...value.map(visit)];
  if (!isPlainDataRecord(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, visit(child)]));
}

/** Equal app documents (`title` aside) keep the mounted frame, its port and pending replies. */
function sameAppDocument(a: ResolvedMcpAppResource | null, b: ResolvedMcpAppResource | null): boolean {
  if (!a || !b || a.uri !== b.uri || a.html !== b.html || a.src !== b.src) return false;
  const budget = { remaining: MAX_CLONE_NODES };
  const policy = ({ csp, permissions, metadata }: McpAppResource): unknown =>
    comparable([csp, permissions, metadata], budget);
  try {
    return sameApprovalArgs(policy(a.resource), policy(b.resource));
  } catch {
    return false;
  }
}

/** A plain DNS or IP host; anything else (a quote, a semicolon) could reshape the trusted policy. */
const CSP_HOST = /^(?:[a-z0-9-]+(?:\.[a-z0-9-]+)*|\[[0-9a-f:.]+\])$/i;

function cspSources(values: readonly string[] | undefined): string[] {
  if (!Array.isArray(values)) return [];
  return values.flatMap((value) => {
    if (typeof value !== 'string') return [];
    try {
      const url = new URL(value);
      return (url.protocol === 'https:' || url.protocol === 'http:') && CSP_HOST.test(url.hostname)
        ? [url.origin]
        : [];
    } catch {
      return [];
    }
  });
}

function buildCsp(csp: McpAppCsp | undefined, externalAssets: boolean): string {
  const resources = cspSources(csp?.resourceDomains);
  const connections = cspSources(csp?.connectDomains);
  const frames = cspSources(csp?.frameDomains);
  return [
    `default-src 'none'`,
    `script-src 'unsafe-inline' ${externalAssets ? resources.join(' ') : ''}`.trim(),
    `style-src 'unsafe-inline' ${externalAssets ? resources.join(' ') : ''}`.trim(),
    `img-src data: blob: ${resources.join(' ')}`.trim(),
    `font-src data: ${resources.join(' ')}`.trim(),
    `media-src data: blob: ${resources.join(' ')}`.trim(),
    `connect-src ${connections.length ? connections.join(' ') : "'none'"}`,
    `frame-src ${frames.length ? frames.join(' ') : "'none'"}`,
    `base-uri 'none'`,
    `form-action 'none'`,
  ].join('; ');
}

function withCsp(htmlSource: string, csp: McpAppCsp | undefined, externalAssets = false): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${buildCsp(csp, externalAssets)}">`;
  // Trusted policy bytes must precede every caller-controlled token. Searching for a textual
  // <head> lets a decoy inside a comment or script string capture the insertion, leaving the real
  // document unrestricted. The HTML parser implicitly creates the head for this leading meta;
  // any later doctype/head tokens from the app cannot retroactively weaken an enforced policy.
  return `${meta}${htmlSource}`;
}

/** Absolute http(s)/mailto only: a relative href would resolve against the host page. */
function absoluteLinkHref(value: unknown): string | null {
  try {
    const url = new URL(typeof value === 'string' ? value : '');
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function permissionPolicy(permissions: McpAppPermissions | undefined): string {
  const enabled = [
    permissions?.camera ? 'camera' : '',
    permissions?.microphone ? 'microphone' : '',
    permissions?.geolocation ? 'geolocation' : '',
    permissions?.clipboardRead ? 'clipboard-read' : '',
    permissions?.clipboardWrite ? 'clipboard-write' : '',
  ].filter(Boolean);
  return enabled.map((permission) => `${permission} *`).join('; ');
}

const OMIT_CLONE_VALUE = Symbol('omit-clone-value');
const MAX_CLONE_DEPTH = 256;
const MAX_CLONE_NODES = 50_000;

interface CloneBudget {
  remaining: number;
  readonly seen: WeakMap<object, unknown>;
  readonly ownerBlob: typeof Blob | undefined;
}

function normalizeMapEntries(
  source: object,
  entries: IterableIterator<readonly [unknown, unknown]>,
  budget: CloneBudget,
  depth: number,
): Map<unknown, unknown> {
  const copy = new Map<unknown, unknown>();
  budget.seen.set(source, copy);
  while (budget.remaining > 0) {
    budget.remaining -= 1;
    const next = entries.next();
    if (next.done) break;
    const key = normalizeCloneableValue(next.value[0], budget, depth + 1);
    if (key === OMIT_CLONE_VALUE) continue;
    const entry = normalizeCloneableValue(next.value[1], budget, depth + 1);
    if (entry === OMIT_CLONE_VALUE) continue;
    copy.set(key, entry);
  }
  return copy;
}

function normalizeSetValues(
  source: object,
  values: IterableIterator<unknown>,
  budget: CloneBudget,
  depth: number,
): Set<unknown> {
  const copy = new Set<unknown>();
  budget.seen.set(source, copy);
  while (budget.remaining > 0) {
    budget.remaining -= 1;
    const next = values.next();
    if (next.done) break;
    const entry = normalizeCloneableValue(next.value, budget, depth + 1);
    if (entry === OMIT_CLONE_VALUE) continue;
    copy.add(entry);
  }
  return copy;
}

/**
 * Projects snapshotted metadata into a structured-clone-safe payload for `postMessage()`.
 * `resource` is an owned collection property, so its metadata always arrives as the shared
 * boundary's snapshot: frozen arrays (holes are dropped here) and records of own data properties,
 * readonly Date/Map/Set wrappers, Blobs, and functions (omitted here). Binary views, buffers and
 * other exotic objects never cross that boundary, and the wrappers' backing collections are
 * native and private, so reading any of it runs no caller code and cannot throw.
 */
function normalizeCloneableValue(value: unknown, budget: CloneBudget, depth: number): unknown {
  if (value === null || value === undefined) return value;
  const kind = typeof value;
  if (kind === 'boolean' || kind === 'number' || kind === 'string' || kind === 'bigint') return value;
  if (kind !== 'object') return OMIT_CLONE_VALUE;
  const objectValue = value as object;
  if (budget.seen.has(objectValue)) return budget.seen.get(objectValue);
  if (depth > MAX_CLONE_DEPTH || budget.remaining <= 0) return OMIT_CLONE_VALUE;
  budget.remaining -= 1;

  if (isRuntimeArray(objectValue)) {
    const array = objectValue as readonly unknown[];
    const length = array.length;
    const copy: unknown[] = [];
    budget.seen.set(objectValue, copy);
    for (let index = 0; index < length; index += 1) {
      if (budget.remaining <= 0) break;
      budget.remaining -= 1;
      if (!Object.hasOwn(array, index)) continue;
      const normalized = normalizeCloneableValue(array[index], budget, depth + 1);
      if (normalized !== OMIT_CLONE_VALUE) copy.push(normalized);
    }
    return copy;
  }

  const collection = getCollectionSnapshotEntries(objectValue);
  if (collection) {
    return collection.kind === 'map'
      ? normalizeMapEntries(objectValue, collection.entries, budget, depth)
      : normalizeSetValues(objectValue, collection.values, budget, depth);
  }

  if (isPlainDataRecord(objectValue)) {
    const copy: Record<string, unknown> = {};
    budget.seen.set(objectValue, copy);
    // A snapshot record holds only enumerable own data properties, so reading them runs no code.
    for (const [key, entry] of Object.entries(objectValue)) {
      if (budget.remaining <= 0) break;
      budget.remaining -= 1;
      const normalized = normalizeCloneableValue(entry, budget, depth + 1);
      if (normalized === OMIT_CLONE_VALUE) continue;
      Object.defineProperty(copy, key, {
        value: normalized,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return copy;
  }

  const dateTime = getCollectionDateTime(objectValue);
  if (dateTime !== undefined) return new Date(dateTime);
  // The snapshot keeps only immutable Blobs by identity; anything unrecognised is omitted.
  return isImmutableBlob(objectValue, budget.ownerBlob) ? objectValue : OMIT_CLONE_VALUE;
}

function normalizeMetadata(metadata: unknown, ownerBlob: typeof Blob | undefined): unknown {
  if (metadata === undefined) return undefined;
  const normalized = normalizeCloneableValue(metadata, { remaining: MAX_CLONE_NODES, seen: new WeakMap(), ownerBlob }, 0);
  return normalized === OMIT_CLONE_VALUE ? undefined : normalized;
}

/**
 * `<lr-mcp-app>` — hosts an MCP App-style executable UI resource in a uniquely-origin sandbox.
 * Inline resources receive a trusted leading CSP meta before any caller-controlled HTML token, so
 * comments or script strings cannot redirect policy insertion away from the parsed document head.
 * Remote resources accept only relative and HTTP(S) document URLs and never send a referrer;
 * `csp` applies to inline resources only. An equal resource record assigned again keeps the frame.
 * The frame can request tools, messages, links, logs, and resizing only through typed events;
 * the component never performs those external actions itself. The initial host context transfers
 * a document-bound message port and nonce; later host messages stay on that port, and a navigation
 * invalidates both before the iframe is remounted.
 * Resource records and nested CSP/metadata collections are bounded clone-owned readonly
 * snapshots. Create and reassign a new resource record after changes.
 *
 * The default protocol, `mcp-apps`, is the MCP Apps 2026-01-26 host subset: negotiation, tool data,
 * host context, capability-gated tool/resource requests, inline display fallback, cancellation
 * and graceful teardown. This mode uses a
 * trusted outer proxy; the executable app uses standard JSON-RPC window messages inside its own
 * opaque sandbox. Set `protocol="legacy"` for an app that speaks Lyra's own envelope: only that
 * bridge dispatches `lr-mcp-tool-call` and `lr-mcp-send-message`, and it needs no `hostCapabilities`.
 *
 * @customElement lr-mcp-app
 * @event lr-mcp-initialized - The official app completed negotiation. `detail: { uri, frameGeneration }`.
 * @event lr-mcp-request - A capability-gated official request. `detail: { requestId, requestToken, method, params, frameGeneration, signal }`.
 * @event lr-mcp-ready - The frame loaded. `detail: { uri }`.
 * @event lr-mcp-tool-call - The frame requested a tool. Only with `protocol="legacy"`; an MCP Apps
 *   tool request is an `lr-mcp-request`.
 *   `detail: { requestId?, name, args, frameGeneration }`. `frameGeneration` is an opaque id for
 *   the frame that raised the request; hand it back in `postToolResult()`'s options so an
 *   asynchronous reply arriving after the frame changes is dropped rather than delivered into the
 *   unrelated app now mounted.
 * @event lr-mcp-send-message - The frame requested a conversation message. Only with
 *   `protocol="legacy"`.
 * @event lr-mcp-open-link - The frame requested navigation to an absolute http(s) or mailto URL;
 *   the host decides whether to honor it.
 * @event lr-mcp-log - The frame sent a diagnostic value.
 * @event lr-mcp-resize - The frame requested a clamped height.
 * @csspart base - The sandbox frame wrapper.
 * @cssprop --lr-mcp-app-frame-height - Overrides the computed frame block size.
 * @csspart frame - The sandboxed iframe.
 * @csspart loading - The pre-load status.
 * @csspart error - The invalid-resource error.
 * @status stable
 * @since 7.0.0
 */
export class LyraMcpApp extends LyraElement<LyraMcpAppEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    mcpAppLabel: LYRA_DEFAULT_mcpAppLabel,
    mcpAppLoading: LYRA_DEFAULT_mcpAppLoading,
    mcpAppUnavailable: LYRA_DEFAULT_mcpAppUnavailable,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['resource', 'hostCapabilities']);

  static override styles = [LyraElement.styles, styles];

  /** Clone-owned resource snapshot. Reassign a new record after changing its CSP collections. */
  @property({ attribute: false }) resource: McpAppResource | null = null;
  private _protocol: McpAppProtocol = 'mcp-apps';
  /** Message protocol of the app. `'mcp-apps'` is the public MCP Apps protocol; `'legacy'` is Lyra's
   *  own envelope, for an app written against it. An unknown value reads as the default. Changing it
   *  remounts the app.
   *  @default 'mcp-apps' */
  @property({ converter: MCP_APP_PROTOCOL })
  get protocol(): McpAppProtocol {
    return this._protocol;
  }
  set protocol(next: McpAppProtocol) {
    const normalized = MCP_APP_PROTOCOL.normalize(next);
    const previous = this._protocol;
    if (previous === normalized) return;
    this._protocol = normalized;
    this.requestUpdate('protocol', previous);
  }
  /** Clone-owned capabilities for official negotiation. Empty denies external actions; changing
   * these capabilities remounts the app so grants cannot drift during a session. */
  @property({ attribute: false }) hostCapabilities: McpAppHostCapabilities = {};
  /** Initial frame height: a number of pixels, or a CSS length in `px`, `rem`, `em`, `vw` or `vh`
   *  (resolved when set). Clamped to at least 120px and at most `max-height`; an unresolvable value
   *  uses the 320px default. */
  @property({ converter: lengthOrNumberConverter(320) }) height: number | string = 320;
  /** Upper bound for `height` and for the frame's own resize requests: a number of pixels, or a CSS
   *  length in `px`, `rem`, `em`, `vw` or `vh` (resolved when set). Clamped to 120px-10000px; an
   *  unresolvable value uses the 800px default. */
  @property({ attribute: 'max-height', converter: lengthOrNumberConverter(800) }) maxHeight: number | string = 800;
  /** Purpose-specific iframe title used ahead of the resource title and localized fallback. */
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /** Programmatic iframe title when no authored host `aria-label` attribute is present. An empty
   *  value cannot leave the executable frame unnamed. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  @state() private loaded = false;
  @state() private frameHeight = 320;
  private frameGeneration = 0;
  private protocolSession?: McpAppSession;
  private deliveredEnvironment?: { locale: string; direction: 'ltr' | 'rtl' };
  private pendingEnvironment?: { locale: string; direction: 'ltr' | 'rtl' };
  @query('iframe') private frame?: HTMLIFrameElement;
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite', 'assertive'] });
  private suppressNextResourceAnnouncement = true;
  /** Secret bound to the currently loaded document. It never crosses a navigation. */
  private frameNonce?: string;
  private framePort?: MessagePort;
  private bootstrapPort?: { frame: HTMLIFrameElement; port: MessagePort };
  private bootstrapFailed = false;

  private resolveAppResource(resource: McpAppResource | null | undefined): ResolvedMcpAppResource | null {
    return resolveResource(
      resource,
      this.ownerDocument?.baseURI,
      this.ownerDocument?.defaultView?.URL ?? URL,
    );
  }

  private resourceAvailable(resource: McpAppResource | null | undefined): boolean {
    return this.resolveAppResource(resource) !== null;
  }

  private invalidateFrame(): void {
    this.closeFramePort();
    this.bootstrapPort?.port.close();
    this.bootstrapPort = undefined;
    this.frameNonce = this.resourceAvailable(this.resource) ? this.createFrameNonce() : undefined;
    this.loaded = false;
    this.frameGeneration++;
    this.requestUpdate();
  }

  private closeFramePort(): void {
    this.deliveredEnvironment = undefined;
    this.protocolSession?.close();
    this.protocolSession = undefined;
    this.framePort?.removeEventListener('message', this.onPortMessage);
    this.framePort?.close();
    this.framePort = undefined;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      // Snapshot the resource already present at reconnect before announcing later replacements.
      // This also suppresses a resource write queued while the element was detached.
      this.suppressNextResourceAnnouncement = true;
      this.requestUpdate();
    }
  }

  override disconnectedCallback(): void {
    this.invalidateFrame();
    this.suppressNextResourceAnnouncement = true;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.invalidateFrame();
    this.announcements.adopted();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const keptFrame = changed.has('resource') && this.hasUpdated && sameAppDocument(
      this.resolveAppResource(changed.get('resource') as McpAppResource | null | undefined),
      this.resolveAppResource(this.resource),
    );
    if ((changed.has('resource') && !keptFrame) || changed.has('protocol') || changed.has('hostCapabilities')) {
      if (this.hasUpdated && !this.suppressNextResourceAnnouncement) {
        const wasAvailable = this.resourceAvailable(
          changed.get('resource') as McpAppResource | null | undefined,
        );
        const isAvailable = this.resourceAvailable(this.resource);
        // Every valid resource replacement starts a fresh frame load. An unavailable transition is
        // assertive, while the ordinary loading state is polite; neither resting state announces on
        // initial mount.
        if (isAvailable) this.announcements.announcePolite(this.localize('mcpAppLoading'));
        else if (wasAvailable) this.announcements.announceAssertive(this.localize('mcpAppUnavailable'));
      }
      this.loaded = false;
      this.closeFramePort();
      this.bootstrapPort?.port.close();
      this.bootstrapPort = undefined;
      this.frameNonce = this.resourceAvailable(this.resource) ? this.createFrameNonce() : undefined;
      this.frameGeneration++;
    }
    if ((changed.has('resource') && !keptFrame) || changed.has('height') || changed.has('maxHeight')) {
      this.frameHeight = finiteRange(this.heightPx(), 320, 120, this.maxHeightPx());
    }
    this.pendingEnvironment = this.loaded ? { locale: this.effectiveLocale, direction: this.effectiveDirection } : undefined;
  }

  protected override updated(_changed: PropertyValues<this>): void {
    super.updated(_changed);
    this.suppressNextResourceAnnouncement = false;
    const context = this.pendingEnvironment;
    this.pendingEnvironment = undefined;
    if (this.loaded && this.deliveredEnvironment && context) {
      if (context.locale !== this.deliveredEnvironment.locale || context.direction !== this.deliveredEnvironment.direction) {
        this.deliveredEnvironment = context;
        this.postHostContext(context);
      }
    }
  }

  private createFrameNonce(): string | undefined {
    try {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    } catch {
      return undefined;
    }
  }

  private onLoad(
    event: Event,
    frameGeneration: number,
    resource: ResolvedMcpAppResource,
  ): void {
    if (
      !this.isConnected ||
      frameGeneration !== this.frameGeneration ||
      event.currentTarget !== this.frame
    ) return;
    const currentResource = this.resolveAppResource(this.resource);
    if (!currentResource || (currentResource.resource !== resource.resource && !sameAppDocument(currentResource, resource))) return;
    // A second load on the same iframe is a navigation inside the sandbox. The WindowProxy is
    // stable across that navigation, so source/origin checks alone would continue trusting the
    // new document. Drop the port and remount before it can receive any host data.
    if (this.loaded) {
      this.invalidateFrame();
      return;
    }
    const frame = event.currentTarget as HTMLIFrameElement;
    const port = new MessageChannel();
    this.framePort = port.port1;
    this.framePort.addEventListener('message', this.onPortMessage);
    this.framePort.start();
    this.loaded = true;
    this.bootstrapFailed = false;
    this.bootstrapPort = { frame, port: port.port2 };
    this.deliveredEnvironment = { locale: this.effectiveLocale, direction: this.effectiveDirection };
    try {
      this.postHostContext(
        this.protocol === 'mcp-apps'
          ? { ...this.deliveredEnvironment }
          : {
              resource: {
                uri: resource.uri,
                metadata: normalizeMetadata(resource.resource.metadata, this.ownerDocument.defaultView?.Blob),
              },
              ...this.deliveredEnvironment,
            },
      );
    } catch {
      this.bootstrapFailed = true;
    } finally {
      // A test or consumer subclass may override postHostContext(). Do not leave an untransferred
      // port entangled with the host in that case.
      this.bootstrapPort?.port.close();
      this.bootstrapPort = undefined;
    }
    if (this.bootstrapFailed) {
      this.closeFramePort();
      this.loaded = false;
      return;
    }
    if (this.protocol === 'mcp-apps') {
      this.protocolSession = new McpAppSession({
        generation: frameGeneration,
        capabilities: this.hostCapabilities,
        context: { locale: this.effectiveLocale, displayMode: 'inline', availableDisplayModes: ['inline'] },
        send: message => {
          this.post({ channel: 'lyra-mcp-app', version: 1, type: 'mcp-apps', message });
        },
        request: detail => this.emit('lr-mcp-request', detail),
        initialized: () => this.emit('lr-mcp-initialized', { uri: resource.uri, frameGeneration }),
        resize: requested => {
          const height = finiteRange(requested, finiteNumber(this.heightPx(), 320), 120, this.maxHeightPx());
          this.frameHeight = height;
          this.emit('lr-mcp-resize', { height });
        },
        log: (level, value) => this.emit('lr-mcp-log', { level, value }),
      });
      if (!this.post({ channel: 'lyra-mcp-app', version: 1, type: 'mcp-resource',
        title: this.frame?.title ?? this.localize('mcpAppLabel'),
        allow: permissionPolicy(resource.resource.permissions),
        ...(resource.html ? { html: withCsp(resource.html, resource.resource.csp, true) } : { src: resource.src }),
      })) {
        this.closeFramePort();
        this.loaded = false;
        return;
      }
    }
    this.emit('lr-mcp-ready', { uri: resource.uri });
  }

  /** The only inbound channel: window messages are never read. */
  private onPortMessage = (event: MessageEvent): void => {
    this.handleMessage(event.data);
  };

  /** `height` in pixels, or `NaN` (the numeric fallback path) when it does not resolve. Relative
   *  units read the live root/host font size and viewport on every call. */
  private heightPx(): number {
    return resolveCssLength(this.height, { host: this }) ?? Number.NaN;
  }

  /** `max-height` in pixels, clamped to 120px-10000px, with the 800px default for an unresolvable
   *  value. */
  private maxHeightPx(): number {
    return finiteRange(resolveCssLength(this.maxHeight, { host: this }) ?? Number.NaN, 800, 120, 10_000);
  }

  private handleMessage(data: unknown): void {
    const message = mcpRecord(data);
    if (typeof this.frameNonce !== 'string' || message?.['nonce'] !== this.frameNonce) return;
    if (message?.['channel'] !== 'lyra-mcp-app' || message['version'] !== 1 || typeof message['type'] !== 'string') return;
    if (this.protocol === 'mcp-apps') {
      if (message['type'] === 'mcp-apps') this.protocolSession?.receive(message['message']);
      else if (message['type'] === 'mcp-navigation') this.invalidateFrame();
      return;
    }
    switch (message['type']) {
      case 'resize': {
        const fallback = finiteNumber(this.heightPx(), 320);
        const requested = typeof message['height'] === 'number' ? message['height'] : fallback;
        const height = finiteRange(requested, fallback, 120, this.maxHeightPx());
        this.frameHeight = height;
        this.emit('lr-mcp-resize', { height });
        break;
      }
      case 'tool-call':
        if (typeof message['name'] === 'string') {
          this.emit('lr-mcp-tool-call', {
            requestId: typeof message['requestId'] === 'string' ? message['requestId'] : undefined,
            name: message['name'],
            args: message['args'],
            frameGeneration: this.frameGeneration,
          });
        }
        break;
      case 'send-message':
        this.emit('lr-mcp-send-message', { message: message['message'] });
        break;
      case 'open-link':
        {
          const href = absoluteLinkHref(message['href']);
          if (href) this.emit('lr-mcp-open-link', { href });
        }
        break;
      case 'log':
        this.emit('lr-mcp-log', {
          level: typeof message['level'] === 'string' ? message['level'] : 'info',
          value: message['value'],
        });
        break;
    }
  };

  private post(
    message: HostMessage,
    frame: HTMLIFrameElement | undefined = this.frame,
    transferPort?: MessagePort,
  ): boolean {
    const nonce = this.frameNonce;
    if (typeof nonce !== 'string') {
      transferPort?.close();
      return false;
    }
    if (transferPort) {
      const target = frame?.contentWindow;
      if (!target) {
        transferPort.close();
        return false;
      }
      try {
        target.postMessage({ ...message, nonce }, '*', [transferPort]);
        return true;
      } catch {
        transferPort.close();
        return false;
      }
    }
    if (!this.framePort) return false;
    try {
      this.framePort.postMessage({ ...message, nonce });
      return true;
    } catch {
      return false;
    }
  }

  /** Publish host context to the current app; official sessions retain updates during initialization.
   * Locale and direction changes also publish automatically without replacing the loaded frame. */
  postHostContext(context: unknown): void {
    const bootstrap = this.bootstrapPort;
    this.bootstrapPort = undefined;
    if (this.protocol === 'mcp-apps' && !bootstrap) {
      const params = mcpRecord(context);
      if (params) this.protocolSession?.updateHostContext(params);
      return;
    }
    const posted = this.post(
      {
        channel: 'lyra-mcp-app',
        version: 1,
        type: 'host-context',
        context: this.protocol === 'mcp-apps' ? {} : context,
      },
      bootstrap?.frame,
      bootstrap?.port,
    );
    if (bootstrap && !posted) this.bootstrapFailed = true;
  }

  /** Replies to one official request instance. Return its requestToken and frameGeneration;
   * unknown, cancelled, duplicate and stale replies are ignored even when wire IDs are reused. */
  postMcpResponse(requestId: McpAppRequestId, options: McpAppResponseOptions): boolean {
    return this.protocolSession?.respond(requestId, options) ?? false;
  }

  /** Sends supported official tool/context notifications only after the app signals initialized. */
  postMcpNotification(method: McpAppNotificationMethod, params: Record<string, unknown>, frameGeneration: number): boolean {
    if (frameGeneration !== this.frameGeneration) return false;
    return this.protocolSession?.notify(method, params) ?? false;
  }

  /** Gives an initialized official app up to one second to acknowledge resource teardown.
   * Returns whether it acknowledged; the session then rejects new requests. Remove or replace
   * the resource after awaiting this method. Disconnection instead closes immediately. */
  teardownApp(): Promise<boolean> {
    return this.protocolSession?.teardownResource() ?? Promise.resolve(false);
  }

  /** Resolves a prior `lr-mcp-tool-call`. The required frame generation binds the asynchronous
   * reply to the frame that requested it; stale, uncorrelated, and ambiguous replies fail closed. */
  postToolResult(requestId: string, options: McpAppToolResultOptions): void {
    const value = mcpRecord(options);
    if (typeof requestId !== 'string' || !requestId.trim() || !value) return;
    const frameGeneration = value['frameGeneration'];
    if (
      typeof frameGeneration !== 'number' ||
      !Number.isSafeInteger(frameGeneration) ||
      frameGeneration !== this.frameGeneration
    ) return;
    const hasResult = Object.prototype.hasOwnProperty.call(value, 'result');
    const hasError = Object.prototype.hasOwnProperty.call(value, 'error');
    if (hasResult === hasError) return;
    if (hasError && (typeof value['error'] !== 'string' || !value['error'].trim())) return;
    this.post({
      channel: 'lyra-mcp-app',
      version: 1,
      type: 'tool-result',
      requestId,
      ...(hasResult ? { result: value['result'] } : {}),
      ...(hasError ? { error: value['error'] as string } : {}),
    });
  }

  /** The ancestor policy governs navigation of the app frame before any network request.
   * Inline srcdoc frames also inherit it, so approved nested frames keep the same allowlist. */
  private proxyDocument(resource: ResolvedMcpAppResource): string {
    const policy = resource.src
      ? { frameDomains: resource.srcOrigin ? [resource.srcOrigin] : [] }
      : resource.resource.csp;
    return withCsp(MCP_APP_PROXY_DOCUMENT, policy, true);
  }

  override render(): TemplateResult {
    const resource = this.resolveAppResource(this.resource);
    if (!resource || !this.frameNonce) {
      return html`<div part="base"><p part="error">${this.localize('mcpAppUnavailable')}</p></div>`;
    }
    const propertyLabel = !this.hasAttribute('aria-label') && typeof this.accessibleLabel === 'string'
      ? this.accessibleLabel
      : '';
    const fallbackLabel = normalizeLabel(propertyLabel) ?? normalizeLabel(this.label) ?? normalizeLabel(resource.resource.title) ?? this.localize('mcpAppLabel');
    const label = purposeAccessibleLabel(this, fallbackLabel);
    const frameGeneration = this.frameGeneration;
    return html`<div part="base">
      ${this.loaded ? nothing : html`<p part="loading">${this.localize('mcpAppLoading')}</p>`}
      ${keyed(
        frameGeneration,
        html`<iframe
          part="frame"
          title=${label}
          sandbox="allow-forms allow-scripts"
          referrerpolicy="no-referrer"
          allow=${permissionPolicy(resource.resource.permissions)}
          src=${this.protocol === 'mcp-apps' ? nothing : resource.src ?? nothing}
          .srcdoc=${this.protocol === 'mcp-apps' ? this.proxyDocument(resource) : resource.html ? withCsp(resource.html, resource.resource.csp) : nothing}
          style=${styleMap({ '--_lr-mcp-app-frame-height': `${this.frameHeight}px` })}
          @load=${(event: Event) => this.onLoad(event, frameGeneration, resource)}
        ></iframe>`,
      )}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-mcp-app': LyraMcpApp;
  }
}
