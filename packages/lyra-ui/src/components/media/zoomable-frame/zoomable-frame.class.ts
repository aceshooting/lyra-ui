import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { ref } from 'lit/directives/ref.js';
import { activeElementIn, activeFocusFromHost, shadowFocusTarget } from '../../../internal/active-element.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { styleMap } from '../../../internal/style-map.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { finiteRange } from '../../../internal/numbers.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { safeDownloadHref } from '../../../internal/safe-url.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { THEME_ATTRIBUTES as OBSERVED_THEME_ATTRIBUTES } from '../../../internal/theme-observation.js';
import { styles } from './zoomable-frame.styles.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { blankNumberConverter, repairReflectedNumber, declaredDefaultConverter } from '../../../internal/converters.js';
import { deferClick } from '../../../internal/deferred-click.js';
import { minusIcon, plusIcon } from '../../../internal/icons.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_zoomableFrameLabel } from '../../../internal/default-strings/media.generated.js';
import { LYRA_DEFAULT_zoomControls, LYRA_DEFAULT_zoomIn, LYRA_DEFAULT_zoomOut } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type LyraZoomableFrameLoading = 'eager' | 'lazy';

interface FocusBoundaryMember { onOwnerFocusBoundary(event: Event): void }
interface FocusBoundaryHub { members: Set<FocusBoundaryMember>; dispose(): void }
const focusBoundaryHubs = new WeakMap<Document, FocusBoundaryHub>();

// One set of capture listeners per owner document, shared by every frame on the page.
function joinFocusBoundaryHub(doc: Document, member: FocusBoundaryMember): () => void {
  let hub = focusBoundaryHubs.get(doc);
  if (!hub) {
    const members = new Set<FocusBoundaryMember>();
    const view = doc.defaultView;
    const onEvent = (event: Event): void => { for (const m of [...members]) m.onOwnerFocusBoundary(event); };
    doc.addEventListener('focusin', onEvent, true);
    doc.addEventListener('focusout', onEvent, true);
    doc.addEventListener('keydown', onEvent, true);
    view?.addEventListener('focus', onEvent);
    view?.addEventListener('blur', onEvent);
    hub = {
      members,
      dispose: () => {
        doc.removeEventListener('focusin', onEvent, true);
        doc.removeEventListener('focusout', onEvent, true);
        doc.removeEventListener('keydown', onEvent, true);
        view?.removeEventListener('focus', onEvent);
        view?.removeEventListener('blur', onEvent);
      },
    };
    focusBoundaryHubs.set(doc, hub);
  }
  hub.members.add(member);
  const joined = hub;
  return () => {
    joined.members.delete(member);
    if (!joined.members.size && focusBoundaryHubs.get(doc) === joined) {
      joined.dispose();
      focusBoundaryHubs.delete(doc);
    }
  };
}

const DEFAULT_ZOOM_LEVELS = '25% 50% 75% 100% 125% 150% 175% 200%';
const DEFAULT_IFRAME_SANDBOX = 'allow-same-origin';

const DEFAULT_ZOOM_LEVEL_VALUES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
const MIN_ZOOM = 0.01;
const MAX_ZOOM = 1000;
// `zoomLevels` is consulted by render state and every zoom action. Bound both source scanning and
// numeric conversion before sorting, then memoize the result per component instance.
const MAX_ZOOM_LEVEL_SOURCE_CODE_UNITS = 16_384;
const MAX_ZOOM_LEVEL_TOKENS = 256;

const SANDBOX_TOKENS = new Set([
  'allow-downloads',
  'allow-forms',
  'allow-modals',
  'allow-orientation-lock',
  'allow-pointer-lock',
  'allow-popups',
  'allow-popups-to-escape-sandbox',
  'allow-presentation',
  'allow-same-origin',
  'allow-scripts',
  'allow-storage-access-by-user-activation',
  'allow-top-navigation',
  'allow-top-navigation-by-user-activation',
  'allow-top-navigation-to-custom-protocols',
]);

const REFERRER_POLICIES = new Set<ReferrerPolicy>([
  'no-referrer',
  'no-referrer-when-downgrade',
  'origin',
  'origin-when-cross-origin',
  'same-origin',
  'strict-origin',
  'strict-origin-when-cross-origin',
  'unsafe-url',
]);

type SyncedThemeAttribute = Exclude<(typeof OBSERVED_THEME_ATTRIBUTES)[number], 'class' | 'style'>;

/** Every theme attribute the watcher reacts to, except `class` and `style`, which sync per token. */
const THEME_ATTRIBUTES = OBSERVED_THEME_ATTRIBUTES.filter(
  (attribute): attribute is SyncedThemeAttribute => attribute !== 'class' && attribute !== 'style',
);

interface ThemeClassMutation {
  original: boolean;
  applied: boolean;
}

interface ThemeAttributeMutation {
  original: string | null;
  applied: string | null;
}

interface ThemeStyleMutation {
  original: string;
  originalPriority: string;
  applied: string;
  appliedPriority: string;
}

interface ThemeSyncState {
  target: HTMLElement;
  classes: Map<string, ThemeClassMutation>;
  attributes: Map<SyncedThemeAttribute, ThemeAttributeMutation>;
  properties: Map<string, ThemeStyleMutation>;
}

function isLyraThemeClass(value: string): boolean {
  return value === 'lr-light' || value === 'lr-dark' ||
    value.startsWith('lr-theme-') || value.startsWith('lr-brand-') || value.startsWith('lr-palette-');
}

/** Returns a URL suitable for active iframe navigation, or `null` when the scheme is unsafe.
 * Unlike media sinks, iframe navigation deliberately rejects `data:` because it creates an active
 * document. `mailto:` and other navigation-only schemes are rejected as non-embeddable too. */
function safeZoomableFrameSrc(value: unknown): string | null {
  if (typeof value === 'string' && value.trim().toLowerCase() === 'about:blank') return value.trim();
  return safeDownloadHref(value);
}

/** Normalizes the sandbox token list without ever dropping the `sandbox` attribute itself.
 * Unknown tokens are omitted. The dangerous `allow-scripts allow-same-origin` pair is narrowed by
 * dropping `allow-same-origin`, preventing same-origin framed code from removing its own sandbox. */
function safeZoomableFrameSandbox(value: unknown): string {
  if (typeof value !== 'string') return '';
  const tokens = [...new Set(value.toLowerCase().split(/\s+/).filter(token => SANDBOX_TOKENS.has(token)))];
  if (tokens.includes('allow-scripts') && tokens.includes('allow-same-origin')) {
    return tokens.filter(token => token !== 'allow-same-origin').join(' ');
  }
  return tokens.join(' ');
}

/** Permissions Policy features a preview may opt into through `allow`. Powerful or privacy
 * sensitive features (camera, microphone, geolocation, payment, ...) are never forwarded. */
const ALLOWED_PERMISSION_FEATURES: ReadonlySet<string> = new Set([
  'accelerometer',
  'autoplay',
  'clipboard-write',
  'encrypted-media',
  'fullscreen',
  'gyroscope',
  'magnetometer',
  'picture-in-picture',
  'web-share',
]);

/** Narrows an `allow` Permissions Policy list to the safe feature set, each restricted to the
 * `'self'`/`'src'`/`'none'` allowlist keywords (no `*`, no foreign origins). `allow` never touches
 * the sandbox policy; the sandbox attribute stays the sole authority over scripts, forms, popups,
 * downloads and navigation. Returns `null` when nothing survives. */
function safeZoomableFrameAllow(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const directives: string[] = [];
  for (const raw of value.split(';')) {
    const [feature, ...rest] = raw.trim().toLowerCase().split(/\s+/);
    if (!feature || !ALLOWED_PERMISSION_FEATURES.has(feature)) continue;
    const allowlist = rest.filter(token => token === "'self'" || token === "'src'" || token === "'none'");
    directives.push([feature, ...new Set(allowlist)].join(' '));
  }
  return directives.length > 0 ? directives.join('; ') : null;
}

/** Whether a filtered `allow` list carries its own `fullscreen` directive, which the browser applies
 * instead of `allowfullscreen`; forwarding both only logs a precedence warning. */
function allowsFullscreen(allow: string | null): boolean {
  return allow?.split('; ').some(directive => directive.split(' ')[0] === 'fullscreen') ?? false;
}

/** A browsing-context name, or `null` for blank or reserved (`_`-prefixed) keywords. */
function safeFrameName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  return name === '' || name.startsWith('_') ? null : name;
}

function safeLoading(value: unknown): LyraZoomableFrameLoading {
  return value === 'lazy' ? 'lazy' : 'eager';
}

function safeReferrerPolicy(value: unknown): ReferrerPolicy | null {
  if (value === '' || value == null) return null;
  return typeof value === 'string' && REFERRER_POLICIES.has(value as ReferrerPolicy)
    ? value as ReferrerPolicy
    : 'no-referrer';
}

function parseZoomLevels(value: unknown): readonly number[] {
  if (typeof value !== 'string') return DEFAULT_ZOOM_LEVEL_VALUES;
  const source = value.slice(0, MAX_ZOOM_LEVEL_SOURCE_CODE_UNITS);
  // Both code units exist once the value is longer than the admitted prefix.
  const finalTokenContinues = value.length > MAX_ZOOM_LEVEL_SOURCE_CODE_UNITS &&
    /\S/u.test(source.at(-1)!) && /\S/u.test(value[MAX_ZOOM_LEVEL_SOURCE_CODE_UNITS]!);
  const tokenPattern = /\S+/g;
  const unique = new Set<number>();
  let tokenCount = 0;
  let match: RegExpExecArray | null;
  while (tokenCount < MAX_ZOOM_LEVEL_TOKENS && (match = tokenPattern.exec(source)) !== null) {
    // Never reinterpret a token whose suffix lies outside the admitted source prefix. For example,
    // cutting `200%` after `200` must not turn a 2× stop into a 200× stop.
    if (finalTokenContinues && tokenPattern.lastIndex === source.length) break;
    tokenCount += 1;
    const token = match[0];
    const percent = token.endsWith('%');
    const parsed = Number(percent ? token.slice(0, -1) : token);
    const level = percent ? parsed / 100 : parsed;
    if (Number.isFinite(level) && level >= MIN_ZOOM && level <= MAX_ZOOM) unique.add(level);
  }
  if (unique.size === 0) return DEFAULT_ZOOM_LEVEL_VALUES;
  return Object.freeze([...unique].sort((left, right) => left - right));
}

export interface LyraZoomableFrameEventMap {
  'lr-zoom-change': CustomEvent<{ zoom: number }>;
  load: Event;
  error: Event;
  blur: FocusEvent;
  focus: FocusEvent;
}

/**
 * `<lr-zoomable-frame>` — a sandboxed iframe preview with discrete zoom controls. Its public
 * surface mirrors Web Awesome's `wa-zoomable-frame`; Lyra's former slotted/image inspection
 * surface now lives at `<lr-pan-zoom>`.
 *
 * Security defaults are deliberately restrictive: iframe navigation accepts only relative,
 * `http:`, `https:`, `blob:`, and exact `about:blank` URLs; the iframe always carries a sandbox; and the default
 * `allow-same-origin` token supports same-origin `contentDocument`/theme synchronization while
 * scripts, forms, popups, downloads, and top navigation remain blocked. Consumer-provided sandbox
 * tokens are allowlisted, and `allow-scripts` is never combined with `allow-same-origin`.
 *
 * The scaled iframe is a physical pixel canvas, so its origin stays at physical top-left in both
 * directions. The zoom-control group remains logical interface chrome and therefore appears at
 * inline-end (physical left in RTL). Its two native buttons remain independent Tab stops; the
 * group does not claim the roving-arrow-key contract of an ARIA toolbar.
 * `withoutInteraction` makes the browsing context genuinely unavailable: the iframe is native
 * `inert`, leaves sequential focus, refuses pointer and programmatic activation, and carries no
 * unsupported `aria-disabled` claim. Focus entry through Tab, pointer, or `focus()` is tracked on
 * the host as `data-frame-focused` so the shared focus ring remains visible across the browsing-
 * context boundary. Zoom-control focus does not enter that browsing context; transitions between
 * a zoom control and the iframe retain one balanced native focus/blur relay pair.
 *
 * `allow` is filtered to a short list of low-risk Permissions Policy features and never alters the
 * sandbox policy; `name` makes the frame a link/form target; `label` names the frame (a host
 * `aria-label` still wins).
 *
 * @customElement lr-zoomable-frame
 * @slot zoom-in-icon - Override for the decorative zoom-in glyph. Its flattened subtree is inert
 *   and hidden from assistive technology; the native zoom-in button remains the sole action.
 * @slot zoom-out-icon - Override for the decorative zoom-out glyph. Its flattened subtree is inert
 *   and hidden from assistive technology; the native zoom-out button remains the sole action.
 * @event lr-zoom-change - `zoomIn()`/`zoomOut()` (controls and keys) changed the rendered scale. `detail: { zoom }`.
 * @event load - Relayed native iframe load event; non-bubbling and non-composed.
 * @event error - Relayed native iframe error event; non-bubbling and non-composed.
 * @event {FocusEvent} focus - Relayed once from the internal iframe as a bubbling, composed native
 *   event.
 * @event {FocusEvent} blur - Relayed once from the internal iframe as a bubbling, composed native
 *   event.
 * @csspart iframe - The internal `<iframe>` element.
 * @csspart controls - The labelled zoom-control group.
 * @csspart zoom-in-button - The zoom-in button.
 * @csspart zoom-out-button - The zoom-out button.
 * @cssprop [--lr-zoomable-frame-control-hover-bg=var(--lr-color-brand-quiet)] - Zoom control
 *   hover background; its active background derives from the same value.
 * @cssprop [--lr-zoomable-frame-zoom=1] - Read-only resolved iframe scale written from `zoom`.
 * @cssprop [--lr-icon-button-bg=var(--lr-color-surface)] - Control background in the resting state.
 * @cssprop [--lr-icon-button-active-bg=color-mix(in oklab, var(--lr-icon-button-hover-bg, var(--lr-zoomable-frame-control-hover-bg, var(--lr-color-brand-quiet))), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Control background in the pressed state.
 * @cssprop [--lr-icon-button-hover-bg=var(--lr-zoomable-frame-control-hover-bg, var(--lr-color-brand-quiet))] - Control background in the hover state.
 * @cssprop [--lr-icon-button-border=var(--lr-border-width-thin) solid var(--lr-color-border)] - Control border in the resting state.
 * @cssprop [--lr-icon-button-active-border=var(--lr-icon-button-hover-border, var(--lr-icon-button-border, var(--lr-border-width-thin) solid var(--lr-color-border)))] - Control border in the pressed state.
 * @cssprop [--lr-icon-button-hover-border=var(--lr-icon-button-border, var(--lr-border-width-thin) solid var(--lr-color-border))] - Control border in the hover state.
 * @cssprop [--lr-icon-button-color=var(--lr-color-text)] - Control foreground color in the resting state.
 * @cssprop [--lr-icon-button-active-color=var(--lr-icon-button-hover-color, var(--lr-icon-button-color, inherit))] - Control foreground color in the pressed state.
 * @cssprop [--lr-icon-button-hover-color=var(--lr-icon-button-color, inherit)] - Control foreground color in the hover state.
 * @cssprop [--lr-icon-button-radius=var(--lr-radius)] - Control corner radius.
 * @status stable
 * @since 4.0.0
 */
export class LyraZoomableFrame extends LyraElement<LyraZoomableFrameEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    zoomControls: LYRA_DEFAULT_zoomControls,
    zoomIn: LYRA_DEFAULT_zoomIn,
    zoomOut: LYRA_DEFAULT_zoomOut,
    zoomableFrameLabel: LYRA_DEFAULT_zoomableFrameLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];
  private readonly hostDescription = new HostDescriptionController(
    this, () => this.renderRoot.querySelector<HTMLElement>('[part="iframe"]'),
  );

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
  }

  /** The URL of the content to display. Active/non-embeddable schemes are rejected. */
  @property({ converter: declaredDefaultConverter('') }) src = '';
  /** Inline HTML to display. A present `srcdoc` wins over `src`, including an empty attribute; a
   *  nonstring property value renders as an empty document. */
  @property({ converter: declaredDefaultConverter('') }) srcdoc = '';
  /** Forwards the native fullscreen opt-in to the iframe. */
  @property({ type: Boolean }) allowfullscreen = false;
  /** Permissions Policy for the framed document. Filtered: only `accelerometer`, `autoplay`,
   * `clipboard-write`, `encrypted-media`, `fullscreen`, `gyroscope`, `magnetometer`,
   * `picture-in-picture` and `web-share` survive, each limited to the `'self'`, `'src'` and `'none'`
   * keywords. It never alters the sandbox policy. */
  @property({ converter: declaredDefaultConverter('') }) allow = '';
  /** Browsing-context name, so links and forms can target the frame with `target="<name>"`.
   * Blank values and reserved `_`-prefixed keywords are ignored. */
  @property({ converter: declaredDefaultConverter('') }) name = '';
  /** Accessible name (iframe title). A host `aria-label` wins; blank falls back to the localized
   * default. */
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /** Controls native iframe loading behavior. Invalid runtime values fall back to `eager`. */
  @property({ converter: declaredDefaultConverter('eager') }) loading: LyraZoomableFrameLoading = 'eager';
  /** Native iframe referrer policy. Invalid non-empty values fail closed to `no-referrer`. */
  @property({ converter: declaredDefaultConverter('') }) referrerpolicy = '';
  /** Iframe sandbox tokens. The attribute is always rendered; the script/same-origin pair is
   * narrowed to scripts in a unique origin. */
  @property({ converter: declaredDefaultConverter(DEFAULT_IFRAME_SANDBOX) }) sandbox = DEFAULT_IFRAME_SANDBOX;
  private _zoom = 1;
  /** Current iframe scale. Programmatic values need not appear in `zoomLevels`. */
  // numeric-guard-exempt: setter immediately clamps every write into [MIN_ZOOM, MAX_ZOOM] via finiteRange
  @property({ converter: blankNumberConverter(1), reflect: true })
  get zoom(): number { return this._zoom; }
  set zoom(value: number) {
    const old = this._zoom;
    this._zoom = finiteRange(value, 1, MIN_ZOOM, MAX_ZOOM);
    repairReflectedNumber(this, 'zoom', this._zoom);
    this.requestUpdate('zoom', old);
  }
  private pendingZoomChange?: number;
  /** Space-separated decimal and percentage stops used only by `zoomIn()`/`zoomOut()`. The
   * normalized projection reads at most 16,384 UTF-16 code units and 256 whitespace-delimited
   * tokens, ignores a token cut by the source ceiling, and is cached until this string changes. */
  @property({ attribute: 'zoom-levels', converter: declaredDefaultConverter(DEFAULT_ZOOM_LEVELS) }) zoomLevels = DEFAULT_ZOOM_LEVELS;
  /** Removes the zoom-control group. */
  @property({ type: Boolean, attribute: 'without-controls', reflect: true }) withoutControls = false;
  /** Removes the iframe from sequential focus and disables pointer interaction. */
  @property({ type: Boolean, attribute: 'without-interaction', reflect: true }) withoutInteraction = false;
  /** Best-effort sync of Lyra theme classes, attributes, and `--lr-theme-*` values into a
   * same-origin iframe document. Turning it off restores only the iframe state this component
   * changed; cross-origin access remains untouched. */
  @property({ type: Boolean, attribute: 'with-theme-sync', reflect: true }) withThemeSync = false;
  /** Titles the iframe, like a host `aria-label` (an empty or blank value uses the default); defaults to a
   * localized purpose title. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  /** The internal iframe; replaced whenever navigation policy changes. An explicit `get` (rather
   *  than `@query`) so the generated manifest marks it readonly, not merely by convention. */
  get iframe(): HTMLIFrameElement | undefined {
    return this.renderRoot?.querySelector<HTMLIFrameElement>('iframe') ?? undefined;
  }

  private cachedZoomLevelsSource: unknown = Symbol('uncached zoom levels');
  private cachedZoomLevels: readonly number[] = DEFAULT_ZOOM_LEVEL_VALUES;

  /** Focus the internal iframe when interaction is enabled and a live frame is connected. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    const frame = this.iframe;
    if (!frame || !this.isConnected || this.withoutInteraction || frame.inert) return;
    const previous = activeFocusFromHost(this, activeElementIn);
    const wasFocused = this.frameOwnsFocus(frame);
    frame.focus(options);
    if (!wasFocused && this.frameOwnsFocus(frame)) this.emitHostFocus(undefined, previous);
  }

  /**
   * `HTMLElement.blur()` on the iframe, plus the fallback Firefox 155 needs: it leaves an iframe
   * element focused after its own `blur()` while the nested browsing context holds focus, so that
   * window is released first and the element blurred again.
   */
  private releaseFrameFocus(frame: HTMLIFrameElement | undefined): void {
    if (!frame) return;
    frame.blur();
    if (!this.frameIsActive(frame)) return;
    try { frame.contentWindow?.blur(); } catch { /* an inaccessible window cannot hold focus for us */ }
    frame.blur();
  }

  /** Blur the internal iframe. Does not blur a focused zoom control. */
  override blur(): void {
    const frame = this.iframe;
    if (!frame || !this.frameOwnsFocus(frame)) return;
    this.releaseFrameFocus(frame);
    if (!this.frameOwnsFocus(frame)) this.emitHostBlur(undefined, activeFocusFromHost(this, activeElementIn));
  }

  /** Activate the internal iframe only while interaction is enabled. */
  override click(): void {
    if (this.withoutInteraction || deferClick(this)) return;
    if (this.isConnected && !this.iframe?.inert) this.iframe?.click();
  }

  // Bound to focusin/focusout rather than focus/blur. Firefox does not dispatch focus/blur on an
  // <iframe> ELEMENT for a programmatic .focus()/.blur() (verified: the element becomes
  // shadowRoot.activeElement, but no focus event fires). focusin/focusout are dispatched for the iframe in all three engines. They also
  // bubble, which is why stopPropagation() below still matters: it keeps the internal event from
  // escaping the shadow boundary alongside the component's own re-dispatched one.
  /** Whether a host-level `focus` has been emitted without a matching `blur` yet. Guarantees the
   *  re-dispatched pair stays balanced when both the native listener and the overridden method fire
   *  for one focus change (Chromium/WebKit) and when only one of them does (Firefox). */
  private hasEmittedFocus = false;

  private frameIsActive(frame: HTMLIFrameElement | undefined = this.iframe): boolean {
    return Boolean(
      frame && this.isConnected &&
      shadowFocusTarget(this) === frame,
    );
  }

  private frameOwnsFocus(frame: HTMLIFrameElement | undefined = this.iframe): boolean {
    return Boolean(frame && !frame.inert && !this.withoutInteraction && this.frameIsActive(frame));
  }

  private setFrameFocused(focused: boolean): void {
    this.toggleAttribute('data-frame-focused', focused);
  }

  private dispatchHostFocusEvent(
    type: 'focus' | 'blur',
    source?: FocusEvent,
    relatedTarget: EventTarget | null = null,
  ): void {
    const view = this.ownerDocument.defaultView;
    if (!view) return;
    const related = source?.relatedTarget ?? relatedTarget;
    const relatedNode = related as Node | null;
    // An internal zoom control retargets to this host. Using it as the host event's
    // relatedTarget suppresses the entire relay, although the iframe boundary changed.
    const internalRelated = related === this || (relatedNode?.nodeType !== undefined && this.shadowRoot?.contains(relatedNode));
    const nativeSource = new view.FocusEvent(type, {
      relatedTarget: internalRelated ? null : related,
      view,
      detail: source?.detail ?? 0,
    });
    relayNativeEvent(this, nativeSource);
  }

  private emitHostFocus(source?: FocusEvent, relatedTarget: EventTarget | null = null): void {
    if (this.hasEmittedFocus) return;
    this.hasEmittedFocus = true;
    this.setFrameFocused(true);
    this.dispatchHostFocusEvent('focus', source, relatedTarget);
  }

  private emitHostBlur(source?: FocusEvent, relatedTarget: EventTarget | null = null): void {
    if (!this.hasEmittedFocus) return;
    this.hasEmittedFocus = false;
    this.setFrameFocused(false);
    this.dispatchHostFocusEvent('blur', source, relatedTarget);
  }

  // Bound to focusin/focusout rather than focus/blur: these bubble, so they also catch focus that
  // lands via user interaction rather than the overridden methods above. stopPropagation() keeps
  // the internal event from escaping the shadow boundary alongside our own re-dispatched one.
  private onFrameFocus = (event: FocusEvent): void => {
    event.stopPropagation();
    if (!this.frameOwnsFocus(event.currentTarget as HTMLIFrameElement)) return;
    this.emitHostFocus(event);
  };

  private onFrameBlur = (event: FocusEvent): void => {
    event.stopPropagation();
    if (this.frameOwnsFocus(event.currentTarget as HTMLIFrameElement)) return;
    this.emitHostBlur(event);
  };

  // Browsers do not consistently dispatch focusin/focusout on an <iframe> element when keyboard
  // or pointer focus crosses into its nested browsing context. The owner window does report that
  // boundary transition. Reconcile after the native event turn, then publish only when the actual
  // active-element relationship proves the frame gained or lost focus.
  private focusReconciliationGeneration = 0;
  private scheduleFrameFocusReconciliation = (): void => {
    const view = this.ownerDocument.defaultView;
    if (!view) return;
    const generation = ++this.focusReconciliationGeneration;
    view.setTimeout(() => {
      if (generation !== this.focusReconciliationGeneration || !this.isConnected) return;
      if (this.frameOwnsFocus()) this.emitHostFocus();
      else this.emitHostBlur(undefined, activeFocusFromHost(this, activeElementIn));
    }, 0);
  };

  private focusBoundaryDocument?: Document;
  private onFocusBoundaryKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Tab') this.scheduleFrameFocusReconciliation();
  };

  /**
   * Page-wide events only matter to a frame that holds focus or may be gaining it; Tab can reach
   * the iframe without a focus event, so it always reconciles.
   *
   * @internal
   */
  onOwnerFocusBoundary(event: Event): void {
    if (event.type === 'keydown') this.onFocusBoundaryKeyDown(event as KeyboardEvent);
    else if (this.hasEmittedFocus || this.frameOwnsFocus()) this.scheduleFrameFocusReconciliation();
  }

  private leaveFocusBoundaryHub?: () => void;

  private resetFocusBoundaryDocument(): void {
    this.focusBoundaryDocument?.removeEventListener('keydown', this.onFocusBoundaryKeyDown, true);
    this.focusBoundaryDocument?.removeEventListener('pointerdown', this.scheduleFrameFocusReconciliation, true);
    this.focusBoundaryDocument = undefined;
  }

  private bindFocusBoundaryDocument(): void {
    let target: Document | null = null;
    try {
      target = this.contentDocument;
    } catch {
      // A cross-origin document is intentionally opaque. Native iframe focus events and the
      // owner-document reconciliation path remain authoritative in that case.
    }
    if (target === this.focusBoundaryDocument) return;
    this.resetFocusBoundaryDocument();
    if (!target) return;
    this.focusBoundaryDocument = target;
    target.addEventListener('keydown', this.onFocusBoundaryKeyDown, true);
    target.addEventListener('pointerdown', this.scheduleFrameFocusReconciliation, true);
  }

  private navigationGeneration = 0;
  private needsReconnectFrame = false;
  private readonly frameMeta = new WeakMap<HTMLIFrameElement, { readonly generation: number; readonly signature: string }>();
  private renderedFrameMeta: { readonly generation: number; readonly signature: string } = { generation: 0, signature: '' };
  private syncedThemeClasses = new Set<string>();
  private syncedThemeProperties = new Set<string>();
  private themeSyncState?: ThemeSyncState;
  private themeWatcher?: ThemeWatcher;

  override connectedCallback(): void {
    super.connectedCallback();
    this.leaveFocusBoundaryHub?.();
    this.leaveFocusBoundaryHub = joinFocusBoundaryHub(this.ownerDocument, this);
    if (this.needsReconnectFrame) {
      this.needsReconnectFrame = false;
      this.requestUpdate();
    }
  }

  override disconnectedCallback(): void {
    this.focusReconciliationGeneration++;
    this.leaveFocusBoundaryHub?.();
    this.leaveFocusBoundaryHub = undefined;
    this.navigationGeneration++;
    this.needsReconnectFrame = true;
    this.pendingZoomChange = undefined;
    // Transient focus state, reset like every other open-state flag: a disconnected host is not
    // focused, and leaving this set would swallow the next genuine `focus` after a reconnect.
    this.hasEmittedFocus = false;
    this.setFrameFocused(false);
    this.resetFocusBoundaryDocument();
    this.resetThemeSyncState();
    super.disconnectedCallback();
  }

  override attributeChangedCallback(name: string, oldValue: string | null, value: string | null): void {
    super.attributeChangedCallback(name, oldValue, value);
    if (name === 'srcdoc' && (oldValue === null) !== (value === null)) {
      // `srcdoc=""` and an absent `srcdoc` both map to the property's empty-string default, so Lit
      // cannot otherwise observe this meaningful presence change. Rekey synchronously as well as
      // requesting an update so an event from the superseded frame cannot escape in the gap.
      this.navigationGeneration++;
      this.requestUpdate();
    }
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (
      changed.has('src') || changed.has('srcdoc') || changed.has('allowfullscreen') ||
      changed.has('loading') || changed.has('referrerpolicy') || changed.has('sandbox') ||
      changed.has('allow')
    ) {
      const frame = this.iframe;
      this.releaseFrameFocus(frame);
      // The keyed frame is replaced in this update, so a focus pair it opened closes now even when
      // the engine kept the outgoing element focused; a no-op when no host focus was emitted.
      this.emitHostBlur(undefined, activeFocusFromHost(this, activeElementIn));
      this.setFrameFocused(false);
      this.navigationGeneration++;
    }
    // An empty srcdoc presence change can replace the frame without changing a property.
    if (this.renderedFrameMeta.generation !== this.navigationGeneration) {
      this.resetFocusBoundaryDocument();
      this.resetThemeSyncState();
    }
    if (changed.has('withoutInteraction') && this.withoutInteraction) {
      this.releaseFrameFocus(this.iframe);
      // Closes any host focus still owed, even when focus left without a boundary event reaching
      // the frame; a no-op when no host focus was emitted.
      this.emitHostBlur(undefined, activeFocusFromHost(this, activeElementIn));
      this.setFrameFocused(false);
    }
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    const frame = this.iframe;
    if (frame) this.frameMeta.set(frame, this.renderedFrameMeta);
    const zoom = this.pendingZoomChange;
    this.pendingZoomChange = undefined;
    if (this.isConnected && zoom !== undefined && zoom === this.zoom) this.emit('lr-zoom-change', { zoom });
    if (!changed.has('withThemeSync')) return;
    if (this.withThemeSync) {
      // Theme observation is armed only once sync is first wanted.
      this.themeWatcher ??= new ThemeWatcher(this, () => this.syncTheme());
      this.syncTheme();
    } else {
      if (this.themeWatcher) {
        this.themeWatcher.hostDisconnected();
        this.removeController(this.themeWatcher);
        this.themeWatcher = undefined;
      }
      this.restoreTheme();
    }
  }

  /** Returns the current iframe window while connected. Cross-origin windows are still opaque. */
  get contentWindow(): Window | null {
    if (!this.isConnected) return null;
    return this.iframe?.contentWindow ?? null;
  }

  /** Returns the current same-origin iframe document, or `null` when detached/cross-origin. */
  get contentDocument(): Document | null {
    if (!this.isConnected) return null;
    try {
      return this.iframe?.contentDocument ?? null;
    } catch {
      return null;
    }
  }

  private get safeZoom(): number {
    return finiteRange(this.zoom, 1, MIN_ZOOM, MAX_ZOOM);
  }

  private get availableZoomLevels(): readonly number[] {
    const source: unknown = this.zoomLevels;
    if (source === this.cachedZoomLevelsSource) return this.cachedZoomLevels;
    this.cachedZoomLevelsSource = source;
    this.cachedZoomLevels = parseZoomLevels(source);
    return this.cachedZoomLevels;
  }

  /** The inline document markup; a nonstring property value renders as an empty document. */
  private get safeSrcdoc(): string {
    const value: unknown = this.srcdoc;
    return typeof value === 'string' ? value : '';
  }

  private get hasInlineDocument(): boolean {
    return this.hasAttribute('srcdoc') || this.safeSrcdoc !== '';
  }

  private get hasNavigation(): boolean {
    return this.hasInlineDocument || safeZoomableFrameSrc(this.src) !== null;
  }

  private navigationSignature(): string {
    const inline = this.hasInlineDocument;
    return JSON.stringify([
      inline,
      inline ? this.safeSrcdoc : safeZoomableFrameSrc(this.src),
      this.allowfullscreen,
      safeLoading(this.loading),
      safeReferrerPolicy(this.referrerpolicy),
      safeZoomableFrameSandbox(this.sandbox),
      safeZoomableFrameAllow(this.allow),
    ]);
  }

  /** Zooms to the smallest configured stop above the current programmatic value. */
  zoomIn(): void {
    const current = this.safeZoom;
    const next = this.availableZoomLevels.find(level => level > current);
    if (next !== undefined) this.zoomTo(next);
  }

  /** Zooms to the largest configured stop below the current programmatic value. */
  zoomOut(): void {
    const current = this.safeZoom;
    const levels = this.availableZoomLevels;
    for (let index = levels.length - 1; index >= 0; index--) {
      const previous = levels[index];
      if (previous !== undefined && previous < current) {
        this.zoomTo(previous);
        return;
      }
    }
  }

  private zoomTo(zoom: number): void {
    if (this.isConnected) this.pendingZoomChange = zoom;
    this.zoom = zoom;
  }

  // The parsed stops are sorted ascending, so only the endpoints decide the limits.
  private isZoomInDisabled(): boolean {
    const levels = this.availableZoomLevels;
    return !(levels.length > 0 && levels[levels.length - 1]! > this.safeZoom);
  }

  private isZoomOutDisabled(): boolean {
    const levels = this.availableZoomLevels;
    return !(levels.length > 0 && levels[0]! < this.safeZoom);
  }

  private onControlsKeyDown = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event)) return;
    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      this.zoomIn();
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      this.zoomOut();
    }
  };

  private dispatchFrameEvent(type: 'load' | 'error'): void {
    const EventConstructor = this.ownerDocument.defaultView?.Event ?? Event;
    if (type === 'load') {
      this.dispatchEvent(new EventConstructor('load', { bubbles: false, composed: false }));
    } else {
      this.dispatchEvent(new EventConstructor('error', { bubbles: false, composed: false }));
    }
  }

  private onZoomOutClick = (): void => {
    this.zoomOut();
  };

  private onZoomInClick = (): void => {
    this.zoomIn();
  };

  private onFrameRef = (element?: Element): void => {
    if (element && element.localName === 'iframe') {
      this.frameMeta.set(element as HTMLIFrameElement, this.renderedFrameMeta);
    }
  };

  private onFrameLoad = (event: Event): void => {
    this.handleFrameEvent('load', event);
  };

  private onFrameError = (event: Event): void => {
    this.handleFrameEvent('error', event);
  };

  private handleFrameEvent(type: 'load' | 'error', source: Event): void {
    const meta = this.frameMeta.get(source.currentTarget as HTMLIFrameElement);
    if (!meta) {
      source.stopPropagation();
      return;
    }
    this.onFrameEvent(type, source, meta.generation, meta.signature);
  }

  private onFrameEvent(
    type: 'load' | 'error',
    source: Event,
    generation: number,
    navigationSignature: string,
  ): void {
    source.stopPropagation();
    if (
      !this.isConnected || !this.hasNavigation || generation !== this.navigationGeneration ||
      navigationSignature !== this.navigationSignature() || source.currentTarget !== this.iframe
    ) return;
    if (type === 'load') {
      this.bindFocusBoundaryDocument();
      this.syncTheme();
    }
    this.dispatchFrameEvent(type);
  }

  private syncTheme(): void {
    if (!this.withThemeSync || !this.isConnected) return;
    const target = this.contentDocument?.documentElement;
    const source = this.ownerDocument.documentElement;
    if (!target) this.resetThemeSyncState();
    if (!target || !source) return;

    try {
      const state = this.themeStateFor(target);
      const nextClasses = new Set([...source.classList].filter(isLyraThemeClass));
      for (const className of this.syncedThemeClasses) {
        if (!nextClasses.has(className)) this.setSyncedThemeClass(state, className, false);
      }
      for (const className of nextClasses) this.setSyncedThemeClass(state, className, true);
      this.syncedThemeClasses = nextClasses;

      for (const attribute of THEME_ATTRIBUTES) {
        const value = source.getAttribute(attribute);
        this.setSyncedThemeAttribute(state, attribute, value);
      }

      const view = this.ownerDocument.defaultView;
      const computed = view?.getComputedStyle(this);
      if (!computed) return;
      const nextProperties = new Set<string>();
      // CSSOM appends custom properties after the standard longhands.
      for (let index = computed.length - 1; index >= 0; index--) {
        const property = computed.item(index);
        if (!property.startsWith('--')) break;
        if (!property.startsWith('--lr-theme-')) continue;
        this.setSyncedThemeProperty(state, property, computed.getPropertyValue(property));
        nextProperties.add(property);
      }
      for (const property of this.syncedThemeProperties) {
        if (!nextProperties.has(property)) this.setSyncedThemeProperty(state, property, null);
      }
      this.syncedThemeProperties = nextProperties;
      this.setSyncedThemeProperty(state, 'color-scheme', computed.colorScheme);
    } catch {
      // Same-Origin Policy is the authority. Theme sync is best-effort and never changes sandbox
      // tokens or navigation policy to gain access to an otherwise opaque document.
    }
  }

  private themeStateFor(target: HTMLElement): ThemeSyncState {
    if (this.themeSyncState?.target === target) return this.themeSyncState;
    this.resetThemeSyncState();
    const state: ThemeSyncState = {
      target,
      classes: new Map(),
      attributes: new Map(),
      properties: new Map(),
    };
    this.themeSyncState = state;
    return state;
  }

  private setSyncedThemeClass(state: ThemeSyncState, className: string, present: boolean): void {
    let mutation = state.classes.get(className);
    if (!mutation) {
      mutation = {
        original: state.target.classList.contains(className),
        applied: state.target.classList.contains(className),
      };
      state.classes.set(className, mutation);
    }
    state.target.classList.toggle(className, present);
    mutation.applied = state.target.classList.contains(className);
  }

  private setSyncedThemeAttribute(
    state: ThemeSyncState,
    attribute: SyncedThemeAttribute,
    value: string | null,
  ): void {
    let mutation = state.attributes.get(attribute);
    if (!mutation) {
      const original = state.target.getAttribute(attribute);
      mutation = { original, applied: original };
      state.attributes.set(attribute, mutation);
    }
    if (value === null) state.target.removeAttribute(attribute);
    else state.target.setAttribute(attribute, value);
    mutation.applied = state.target.getAttribute(attribute);
  }

  private setSyncedThemeProperty(
    state: ThemeSyncState,
    property: string,
    value: string | null,
  ): void {
    let mutation = state.properties.get(property);
    if (!mutation) {
      mutation = {
        original: state.target.style.getPropertyValue(property),
        originalPriority: state.target.style.getPropertyPriority(property),
        applied: state.target.style.getPropertyValue(property),
        appliedPriority: state.target.style.getPropertyPriority(property),
      };
      state.properties.set(property, mutation);
    }
    if (value === null) state.target.style.removeProperty(property);
    else state.target.style.setProperty(property, value);
    mutation.applied = state.target.style.getPropertyValue(property);
    mutation.appliedPriority = state.target.style.getPropertyPriority(property);
  }

  private restoreTheme(): void {
    const state = this.themeSyncState;
    if (!state) return;
    try {
      if (this.contentDocument?.documentElement !== state.target) return;
      for (const [className, mutation] of state.classes) {
        if (state.target.classList.contains(className) === mutation.applied) {
          state.target.classList.toggle(className, mutation.original);
        }
      }
      for (const [attribute, mutation] of state.attributes) {
        if (state.target.getAttribute(attribute) !== mutation.applied) continue;
        if (mutation.original === null) state.target.removeAttribute(attribute);
        else state.target.setAttribute(attribute, mutation.original);
      }
      for (const [property, mutation] of state.properties) {
        if (
          state.target.style.getPropertyValue(property) !== mutation.applied ||
          state.target.style.getPropertyPriority(property) !== mutation.appliedPriority
        ) continue;
        if (mutation.original) {
          state.target.style.setProperty(property, mutation.original, mutation.originalPriority);
        } else {
          state.target.style.removeProperty(property);
        }
      }
    } catch {
      // Same-Origin Policy can change between the last successful sync and this opt-out.
    } finally {
      this.resetThemeSyncState();
    }
  }

  private resetThemeSyncState(): void {
    this.themeSyncState = undefined;
    this.syncedThemeClasses.clear();
    this.syncedThemeProperties.clear();
  }

  private renderControls(): TemplateResult | typeof nothing {
    if (this.withoutControls) return nothing;
    return html`<div
      part="controls"
      role="group"
      aria-label=${this.localize('zoomControls')}
      @keydown=${this.onControlsKeyDown}
    >
      <button
        part="zoom-out-button"
        type="button"
        aria-label=${this.localize('zoomOut')}
        ?disabled=${this.isZoomOutDisabled()}
        @click=${this.onZoomOutClick}
      ><span aria-hidden="true" inert><slot name="zoom-out-icon">${minusIcon()}</slot></span></button>
      <button
        part="zoom-in-button"
        type="button"
        aria-label=${this.localize('zoomIn')}
        ?disabled=${this.isZoomInDisabled()}
        @click=${this.onZoomInClick}
      ><span aria-hidden="true" inert><slot name="zoom-in-icon">${plusIcon()}</slot></span></button>
    </div>`;
  }

  constructor() {
    super();
    // A zoom button disables itself at its limit or disappears with withoutControls; move focus to
    // the other control, or fall back to the interactive iframe.
    repairControlFocusOnUpdate(this, () => [this.withoutInteraction ? null : (this.iframe ?? null)]);
  }

  override render(): TemplateResult {
    const generation = this.navigationGeneration;
    // Whatever changes the signature starts a new generation, so zooming does not build it again.
    if (this.renderedFrameMeta.generation !== generation) this.renderedFrameMeta = { generation, signature: this.navigationSignature() };
    const inline = this.hasInlineDocument;
    const src = inline ? null : safeZoomableFrameSrc(this.src);
    const referrerPolicy = safeReferrerPolicy(this.referrerpolicy);
    const label = resolveAccessibleName(this, this.label, this.localize('zoomableFrameLabel'))!;
    const zoom = this.safeZoom;
    const allow = safeZoomableFrameAllow(this.allow);
    const frame = this.hasNavigation
      ? html`<iframe
          ${ref(this.onFrameRef)}
          part="iframe"
          title=${label}
          src=${src ?? nothing}
          srcdoc=${inline ? this.safeSrcdoc : nothing}
          ?allowfullscreen=${this.allowfullscreen && !allowsFullscreen(allow)}
          allow=${allow ?? nothing}
          name=${safeFrameName(this.name) ?? nothing}
          loading=${safeLoading(this.loading)}
          referrerpolicy=${referrerPolicy ?? nothing}
          sandbox=${safeZoomableFrameSandbox(this.sandbox)}
          tabindex=${this.withoutInteraction ? '-1' : '0'}
          ?inert=${this.withoutInteraction}
          style=${styleMap({ '--lr-zoomable-frame-zoom': String(zoom) })}
          @load=${this.onFrameLoad}
          @error=${this.onFrameError}
          @focusin=${this.onFrameFocus}
          @focusout=${this.onFrameBlur}
          @pointerdown=${this.scheduleFrameFocusReconciliation}
        ></iframe>`
      : html`<div
          part="iframe"
          title=${label}
          style=${styleMap({ '--lr-zoomable-frame-zoom': String(zoom) })}
        ></div>`;
    return html`${keyed(generation, frame)}${this.renderControls()}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-zoomable-frame': LyraZoomableFrame;
  }
}
