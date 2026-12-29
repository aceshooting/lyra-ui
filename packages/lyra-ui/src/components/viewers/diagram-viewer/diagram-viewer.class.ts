import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import type {
  LyraClipboardWriteFailure,
  LyraClipboardWriteOutcome,
  LyraClipboardWriteSuccess,
} from '../../../internal/clipboard.js';
import {
  blankNumberConverter,
  reflectTrueDefaultBoolean,
  trueDefaultBooleanConverter,
  declaredDefaultConverter,
  optionalStringConverter,
} from '../../../internal/converters.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { warnDeprecatedUsage } from '../../../internal/dev-mode-attribute-warning.js';
import { loadDompurify } from '../../../internal/dompurify-loader.js';
import { keyEventOwnedByInnerControl } from '../../../internal/hotkey.js';
import {
  checkIcon,
  copyIcon,
  errorCircleIcon,
  minusIcon,
  plusIcon,
} from '../../../internal/icons.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { finiteRange } from '../../../internal/numbers.js';
import { capturePointer, releasePointer } from '../../../internal/pointer-capture.js';
import {
  RecordCopyFeedback,
  reportCopyOutcome,
} from '../../../internal/record-copy-feedback.js';
import { isResourceLimitError } from '../../../internal/resource-loader.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import { styleMap } from '../../../internal/style-map.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { wheelZoomDelta, wheelZoomFactor } from '../../../internal/wheel-zoom.js';
import { ViewerAnnouncementController } from '../viewer-announcements.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import { viewerSemanticLabel, viewerSemanticRole } from '../viewer-semantic-owner.js';
import {
  createMermaidDiagramRenderer,
  diagramFormatConverter,
  DiagramLimitError,
  DiagramSyntaxError,
  getDiagramRenderer,
  registerDiagramRenderer,
  resolveDiagramSvg,
  sanitizeDiagramSvg,
  subscribeDiagramRenderers,
  unregisterDiagramRenderer,
  type LyraDiagramFormat,
  type LyraDiagramRenderContext,
  type LyraDiagramRenderer,
  type LyraDiagramResolvedFormat,
  type LyraDiagramTheme,
  type LyraMermaidLike,
} from './diagram-renderer.js';
import { readDiagramTheme } from './diagram-theme.js';
import { styles } from './diagram-viewer.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_copied, LYRA_DEFAULT_copiedToClipboard, LYRA_DEFAULT_copy, LYRA_DEFAULT_copyFailed, LYRA_DEFAULT_loading, LYRA_DEFAULT_pdfViewerCurrentZoom, LYRA_DEFAULT_resetZoom, LYRA_DEFAULT_scrollerLabel, LYRA_DEFAULT_zoomControls, LYRA_DEFAULT_zoomIn, LYRA_DEFAULT_zoomOut } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_diagramViewerEmpty, LYRA_DEFAULT_diagramViewerLabel, LYRA_DEFAULT_diagramViewerRenderError, LYRA_DEFAULT_diagramViewerShowDiagram, LYRA_DEFAULT_diagramViewerShowSource, LYRA_DEFAULT_diagramViewerSourceLabel, LYRA_DEFAULT_diagramViewerSyntaxError, LYRA_DEFAULT_diagramViewerTooLarge, LYRA_DEFAULT_diagramViewerToolbarLabel, LYRA_DEFAULT_documentViewerMissingSanitizer } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export {
  createMermaidDiagramRenderer,
  getDiagramRenderer,
  registerDiagramRenderer,
  unregisterDiagramRenderer,
};
export type {
  LyraDiagramFormat,
  LyraDiagramRenderContext,
  LyraDiagramRenderer,
  LyraDiagramResolvedFormat,
  LyraDiagramTheme,
  LyraMermaidLike,
};

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.25;

type DiagramErrorKind = 'missing-sanitizer' | 'syntax' | 'limit' | 'render';

type DiagramRenderState =
  | { readonly kind: 'empty' }
  | { readonly kind: 'loading' }
  | {
      readonly kind: 'loaded';
      readonly format: LyraDiagramResolvedFormat;
      readonly svg: string;
      readonly nodes: readonly Node[];
      readonly width: number | null;
      readonly height: number | null;
    }
  | { readonly kind: 'error'; readonly errorKind: DiagramErrorKind };

export interface LyraDiagramViewerEventMap {
  'lr-load': CustomEvent<{ readonly format: LyraDiagramResolvedFormat }>;
  'lr-render-error': CustomEvent<{ readonly error: unknown }>;
  'lr-zoom-change': CustomEvent<{ readonly zoom: number }>;
  'lr-copy': CustomEvent<LyraClipboardWriteSuccess>;
  'lr-copy-error': CustomEvent<LyraClipboardWriteFailure>;
}

function normalizeString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function renderContextSignature(
  theme: LyraDiagramTheme,
  direction: 'ltr' | 'rtl',
  locale: string,
): string {
  return [
    theme.mode,
    theme.surface,
    theme.surfaceRaised,
    theme.text,
    theme.textQuiet,
    theme.border,
    theme.brand,
    theme.brandQuiet,
    theme.onBrand,
    theme.font,
    theme.fontMono,
    direction,
    locale,
  ].join('|');
}

/**
 * `<lr-diagram-viewer>` — sanitized diagram viewer for Mermaid-style flowcharts and sequence
 * diagrams with live light/dark/accent token sync, pan/zoom toolbar, source toggle, clipboard
 * copy, and pluggable renderers via `registerDiagramRenderer()`.
 *
 * Built-in peer-free SVG renderers handle `flowchart`/`graph` and `sequenceDiagram` with zero
 * external diagram peers installed. All rendered SVG output passes unconditionally through the
 * optional `dompurify` peer and a passive-SVG post-pass before entering shadow DOM; missing
 * sanitizers or invalid diagrams fail closed with a localized error banner and raw source
 * fallback.
 *
 * @customElement lr-diagram-viewer
 * @slot - Fallback diagram source text or `<script type="text/plain">` element used when `code` is empty.
 * @event lr-load - Fired after a diagram renders and sanitizes cleanly. `detail: { format }`.
 * @event lr-render-error - Fired when syntax parsing, rendering, or sanitization fails. `detail: { error }`.
 * @event lr-zoom-change - Fired when zoom changes via controls, wheel, keyboard, or zoom methods. `detail: { zoom }`.
 * @event lr-copy - Fired when copying the diagram source fulfills. `detail: { ok: true, text }`.
 * @event lr-copy-error - Fired when copying the diagram source fails. `detail: { ok: false, text, reason, error }`.
 * @csspart base - The outer bordered viewer container.
 * @csspart toolbar - The diagram controls toolbar (rendered unless `without-toolbar` is set).
 * @csspart zoom-out - Zoom-out icon button.
 * @csspart zoom-reset - Reset-to-100% zoom button showing the current percentage.
 * @csspart zoom-in - Zoom-in icon button.
 * @csspart source-toggle - Toggle button switching between rendered SVG and raw source code.
 * @csspart copy-button - Copy-source button with confirmation state.
 * @csspart viewport - The scrollable diagram canvas viewport.
 * @csspart svg - The transformed container holding the sanitized SVG output.
 * @csspart source - The raw monospace source code block (shown when `with-source` is active or as error fallback).
 * @csspart error - Localized fail-closed error banner.
 * @csspart empty - Localized empty-state message when no diagram source is provided.
 * @csspart spinner - Visible localized loading indicator during asynchronous renders.
 * @cssprop [--lr-diagram-viewer-min-height=var(--lr-size-10rem)] - Minimum block size of `[part="viewport"]`.
 * @cssprop [--lr-diagram-viewer-max-height=none] - Maximum block size of `[part="viewport"]`.
 * @cssprop [--lr-diagram-viewer-action-hover-bg=var(--lr-color-brand-quiet)] - Hover background of toolbar actions.
 * @cssprop [--lr-diagram-viewer-toggle-active-bg=var(--lr-color-brand-quiet)] - Background of `[part="source-toggle"]` while the source is shown.
 * @cssprop --lr-icon-button-bg - Resting background of toolbar icon buttons.
 * @cssprop --lr-icon-button-hover-bg - Hover background of toolbar icon buttons.
 * @cssprop --lr-icon-button-active-bg - Pressed background of toolbar icon buttons.
 * @cssprop --lr-icon-button-border - Resting border of toolbar icon buttons.
 * @cssprop --lr-icon-button-hover-border - Hover border of toolbar icon buttons.
 * @cssprop --lr-icon-button-active-border - Pressed border of toolbar icon buttons.
 * @cssprop --lr-icon-button-color - Resting foreground color of toolbar icon buttons.
 * @cssprop --lr-icon-button-hover-color - Hover foreground color of toolbar icon buttons.
 * @cssprop --lr-icon-button-active-color - Pressed foreground color of toolbar icon buttons.
 * @cssprop --lr-icon-button-radius - Corner radius of toolbar icon buttons.
 * @status experimental
 * @since 38.3.0
 */
export class LyraDiagramViewer extends LyraElement<LyraDiagramViewerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    copied: LYRA_DEFAULT_copied,
    copiedToClipboard: LYRA_DEFAULT_copiedToClipboard,
    copy: LYRA_DEFAULT_copy,
    copyFailed: LYRA_DEFAULT_copyFailed,
    diagramViewerEmpty: LYRA_DEFAULT_diagramViewerEmpty,
    diagramViewerLabel: LYRA_DEFAULT_diagramViewerLabel,
    diagramViewerRenderError: LYRA_DEFAULT_diagramViewerRenderError,
    diagramViewerShowDiagram: LYRA_DEFAULT_diagramViewerShowDiagram,
    diagramViewerShowSource: LYRA_DEFAULT_diagramViewerShowSource,
    diagramViewerSourceLabel: LYRA_DEFAULT_diagramViewerSourceLabel,
    diagramViewerSyntaxError: LYRA_DEFAULT_diagramViewerSyntaxError,
    diagramViewerTooLarge: LYRA_DEFAULT_diagramViewerTooLarge,
    diagramViewerToolbarLabel: LYRA_DEFAULT_diagramViewerToolbarLabel,
    documentViewerMissingSanitizer: LYRA_DEFAULT_documentViewerMissingSanitizer,
    loading: LYRA_DEFAULT_loading,
    pdfViewerCurrentZoom: LYRA_DEFAULT_pdfViewerCurrentZoom,
    resetZoom: LYRA_DEFAULT_resetZoom,
    scrollerLabel: LYRA_DEFAULT_scrollerLabel,
    zoomControls: LYRA_DEFAULT_zoomControls,
    zoomIn: LYRA_DEFAULT_zoomIn,
    zoomOut: LYRA_DEFAULT_zoomOut,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, viewerLoadingStyles, srOnly];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    showSource: 'withSource',
  };

  /** Diagram source text. When empty, falls back to a slotted `<script type="text/plain">` or light-DOM text. */
  @property({ converter: declaredDefaultConverter('') }) code = '';

  /** Diagram format: `'auto'`, `'mermaid'`, `'flowchart'`, or `'sequence'`.
   * @default 'auto' */
  @property({ reflect: true, converter: diagramFormatConverter })
  format: LyraDiagramFormat = 'auto';

  /** Zoom multiplier between `0.25` and `4` (default `1`). Out-of-range or non-finite values clamp on update. */
  @property({ converter: blankNumberConverter(1) }) zoom = 1;

  /** When true, displays the raw diagram source instead of the rendered SVG. */
  @property({ type: Boolean, attribute: 'with-source', reflect: true }) withSource = false;

  /**
   * When true, displays the raw diagram source instead of the rendered SVG.
   * @deprecated Use `with-source` (`withSource`) instead.
   */
  @property({ type: Boolean, attribute: 'show-source' }) showSource = false;

  /** Hides the pan/zoom, source-toggle, and copy toolbar. */
  @property({ type: Boolean, attribute: 'without-toolbar', reflect: true }) withoutToolbar = false;

  /** Whether the deprecated name was written, which alone puts its attribute into the markup. */
  private showToolbarWritten = false;

  /** Displays the pan/zoom, source-toggle, and copy toolbar. A written value is reflected.
   * @default true
   * @deprecated Use `withoutToolbar` (`without-toolbar`), which has the opposite meaning. */
  @property({ attribute: 'show-toolbar', converter: trueDefaultBooleanConverter, noAccessor: true })
  get showToolbar(): boolean {
    return !this.withoutToolbar;
  }
  set showToolbar(value: boolean) {
    warnDeprecatedUsage(this, 'property', 'showToolbar', 'without-toolbar');
    this.showToolbarWritten = true;
    const old = this.showToolbar;
    this.withoutToolbar = !value;
    this.requestUpdate('showToolbar', old);
  }

  /** Accessible label for the diagram region. A host `aria-label` attribute takes precedence. */
  @property({ converter: optionalStringConverter }) label?: string;

  @state() private slottedCode = '';
  @state() private renderState: DiagramRenderState = { kind: 'empty' };
  @state() private activeToolbarIndex = 0;

  private renderGeneration = 0;
  private renderAbort?: AbortController;
  private lastRenderContextSig = '';
  private lastRenderedDirection?: 'ltr' | 'rtl';
  private lastRenderedLocale?: string;
  private unsubscribeRenderers?: () => void;
  private panState?: {
    id: number;
    stage: HTMLElement;
    viewport: HTMLElement;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  };

  private readonly announcements = new ViewerAnnouncementController(this);
  private readonly detached = new DeferredTeardown(() => {
    this.renderAbort?.abort();
    this.renderAbort = undefined;
    this.renderGeneration += 1;
    this.renderState = { kind: 'empty' };
    this.lastRenderContextSig = '';
    this.lastRenderedDirection = undefined;
    this.lastRenderedLocale = undefined;
  });
  private readonly copyFeedback = new RecordCopyFeedback(
    this,
    () => this.effectiveCode,
    (outcome) => {
      reportCopyOutcome(
        {
          emit: (_name, detail) => {
            if (detail?.ok) this.emit('lr-copy', detail);
            else if (detail) this.emit('lr-copy-error', detail);
          },
          announce: (ok) =>
            this.announcements.announcePolite(
              this.localize(ok ? 'copiedToClipboard' : 'copyFailed'),
            ),
        },
        outcome,
        () => this.isConnected,
      );
    },
  );
  /** Edits inside the fallback leave the slot assignment as it is, so `slotchange` misses them. */
  private readonly fallbackObserver = new OwnedMutationObserver(this, () => this.readFallback());
  private scheduledCode?: string;

  constructor() {
    super();
    new ThemeWatcher(this, () => {
      this.onThemeMutated();
    });
    trackScrollRegions(this, () => {
      const viewport = this.renderRoot.querySelector<HTMLElement>('[part="viewport"]');
      return viewport ? [{ el: viewport, name: this.localize('scrollerLabel') }] : [];
    });
    repairControlFocusOnUpdate(this, () => [
      this.renderRoot.querySelector<HTMLElement>('[part="zoom-reset"]'),
      this.renderRoot.querySelector<HTMLElement>('[part="viewport"]'),
    ]);
  }

  private get safeZoom(): number {
    return Math.round(finiteRange(this.zoom, 1, MIN_ZOOM, MAX_ZOOM) * 100) / 100;
  }

  private get effectiveCode(): string {
    const propCode = normalizeString(this.code);
    return propCode.trim().length > 0 ? propCode : this.slottedCode;
  }

  private errorText(errorKind: DiagramErrorKind): string {
    switch (errorKind) {
      case 'missing-sanitizer':
        return this.localize('documentViewerMissingSanitizer');
      case 'syntax':
        return this.localize('diagramViewerSyntaxError');
      case 'limit':
        return this.localize('diagramViewerTooLarge');
      case 'render':
        return this.localize('diagramViewerRenderError');
    }
  }

  private syncSlottedCode(): void {
    const script = this.querySelector<HTMLScriptElement>('script[type="text/plain"]');
    if (script) {
      this.slottedCode = script.textContent;
      return;
    }
    const text = Array.from(this.childNodes)
      .filter((node) => node.nodeType === Node.TEXT_NODE || node.nodeType === Node.ELEMENT_NODE)
      .map((node) => node.textContent!)
      .join('');
    this.slottedCode = text.trim().length > 0 ? text : '';
  }

  private readFallback(): void {
    this.updateBrowserDerivedState(() => this.syncSlottedCode());
  }

  private onThemeMutated(): void {
    if (!this.isConnected || !this.effectiveCode.trim()) return;
    const nextSig = renderContextSignature(
      readDiagramTheme(this),
      this.effectiveDirection,
      this.effectiveLocale,
    );
    if (nextSig !== this.lastRenderContextSig) {
      this.scheduleAfterUpdate(() => {
        void this.renderDiagram();
      }, 'diagram-render');
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.announcements.connect();
    this.unsubscribeRenderers?.();
    this.unsubscribeRenderers = subscribeDiagramRenderers(() => {
      if (this.isConnected && this.effectiveCode.trim()) {
        this.scheduleAfterUpdate(() => {
          void this.renderDiagram();
        }, 'diagram-render');
      }
    });
    this.readFallback();
    this.fallbackObserver.observe(this, { childList: true, characterData: true, subtree: true });
    const moved = this.detached.cancel();
    if (!moved && this.hasUpdated && this.effectiveCode.trim()) {
      this.scheduleAfterUpdate(() => {
        void this.renderDiagram();
      }, 'diagram-render');
    }
  }

  override disconnectedCallback(): void {
    this.endPan();
    this.fallbackObserver.disconnect();
    this.unsubscribeRenderers?.();
    this.unsubscribeRenderers = undefined;
    this.announcements.disconnect();
    super.disconnectedCallback();
    this.detached.schedule();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.detached.flush();
    this.announcements.adopted();
    if (this.isConnected && this.effectiveCode.trim()) {
      this.scheduleAfterUpdate(() => {
        void this.renderDiagram();
      }, 'diagram-render');
    }
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const clamped = Math.round(finiteRange(this.zoom, 1, MIN_ZOOM, MAX_ZOOM) * 100) / 100;
    if (clamped !== this.zoom) this.zoom = clamped;
    // The stage unmounts, or its scroll offsets no longer fit the pointer that drags it.
    if (changed.has('zoom') || changed.has('withSource') || changed.has('renderState')) this.endPan();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.showToolbarWritten) reflectTrueDefaultBoolean(this, 'show-toolbar', this.showToolbar);
    const contextChanged =
      this.effectiveCode.trim().length > 0 &&
      this.lastRenderContextSig !== '' &&
      (this.effectiveDirection !== this.lastRenderedDirection ||
        this.effectiveLocale !== this.lastRenderedLocale);
    // The fallback can change while `code` is in effect, which leaves the diagram as it is.
    const code = this.effectiveCode;
    const codeChanged = code !== this.scheduledCode;
    this.scheduledCode = code;
    if (codeChanged || changed.has('format') || contextChanged) {
      this.scheduleAfterUpdate(() => {
        void this.renderDiagram();
      }, 'diagram-render');
    }
  }

  /** Returns the currently rendered sanitized SVG string, or `null` when empty, loading, or failed. */
  getSanitizedSvg(): string | null {
    return this.renderState.kind === 'loaded' ? this.renderState.svg : null;
  }

  /** Increases zoom by one step (`0.25`) up to `4`. */
  zoomIn(): void {
    this.applyZoom(this.safeZoom + ZOOM_STEP);
  }

  /** Decreases zoom by one step (`0.25`) down to `0.25`. */
  zoomOut(): void {
    this.applyZoom(this.safeZoom - ZOOM_STEP);
  }

  /** Resets zoom to `1` (`100%`) and returns the scrollable viewport to its origin. */
  resetZoom(): void {
    this.endPan();
    const viewport = this.renderRoot.querySelector<HTMLElement>('[part="viewport"]');
    viewport?.scrollTo({ left: 0, top: 0, behavior: motionScrollBehavior(this) });
    this.applyZoom(1);
  }

  /** Toggles between the rendered diagram view and the raw source view. */
  toggleSource(): void {
    this.withSource = !this.withSource;
  }

  /** Copies the active diagram source text to the owner window's clipboard. */
  async copySource(): Promise<LyraClipboardWriteOutcome | undefined> {
    const source = this.effectiveCode;
    if (!source.trim()) return undefined;
    let settled: LyraClipboardWriteOutcome | undefined;
    const onCopy = (event: CustomEvent<LyraClipboardWriteSuccess>): void => {
      settled = event.detail;
    };
    const onError = (event: CustomEvent<LyraClipboardWriteFailure>): void => {
      settled = event.detail;
    };
    this.addEventListener('lr-copy', onCopy as EventListener, { once: true });
    this.addEventListener('lr-copy-error', onError as EventListener, { once: true });
    try {
      await this.copyFeedback.write(source);
      return settled;
    } finally {
      this.removeEventListener('lr-copy', onCopy as EventListener);
      this.removeEventListener('lr-copy-error', onError as EventListener);
    }
  }

  private applyZoom(next: number): void {
    const clamped = Math.round(finiteRange(next, 1, MIN_ZOOM, MAX_ZOOM) * 100) / 100;
    if (clamped === this.safeZoom) return;
    this.zoom = clamped;
    if (this.isConnected) {
      this.emit('lr-zoom-change', Object.freeze({ zoom: clamped }));
    }
  }

  private async renderDiagram(): Promise<void> {
    this.renderAbort?.abort();
    const generation = ++this.renderGeneration;
    const controller = new AbortController();
    this.renderAbort = controller;

    const source = this.effectiveCode;
    if (!source.trim()) {
      this.lastRenderContextSig = '';
      this.lastRenderedDirection = undefined;
      this.lastRenderedLocale = undefined;
      this.renderState = { kind: 'empty' };
      return;
    }

    const ownerDocument = this.ownerDocument;
    const theme = readDiagramTheme(this);
    const direction = this.effectiveDirection;
    const locale = this.effectiveLocale;
    this.lastRenderContextSig = renderContextSignature(theme, direction, locale);
    this.lastRenderedDirection = direction;
    this.lastRenderedLocale = locale;
    const requestedFormat = this.format;

    this.renderState = { kind: 'loading' };

    const isStale = (): boolean =>
      generation !== this.renderGeneration ||
      source !== this.effectiveCode ||
      requestedFormat !== this.format ||
      !this.isConnected ||
      this.ownerDocument !== ownerDocument ||
      controller.signal.aborted;

    try {
      const sanitizer = await loadDompurify();
      if (isStale()) return;
      if (!sanitizer) {
        const error = new Error('Missing optional dompurify sanitizer.');
        this.renderState = { kind: 'error', errorKind: 'missing-sanitizer' };
        this.announcements.announceAssertive(this.errorText('missing-sanitizer'));
        this.emit('lr-render-error', Object.freeze({ error }));
        return;
      }

      const resolved = await resolveDiagramSvg(source, requestedFormat, {
        theme,
        direction,
        locale,
        signal: controller.signal,
      });
      if (isStale()) return;

      const sanitized = sanitizeDiagramSvg(sanitizer, resolved.svg, ownerDocument);
      if (isStale()) return;

      this.renderState = {
        kind: 'loaded',
        format: resolved.format,
        svg: sanitized.svg,
        nodes: sanitized.nodes,
        width: sanitized.width,
        height: sanitized.height,
      };
      this.emit('lr-load', Object.freeze({ format: resolved.format }));
    } catch (error) {
      if (isStale()) return;
      const errorKind: DiagramErrorKind =
        error instanceof DiagramLimitError || isResourceLimitError(error)
          ? 'limit'
          : error instanceof DiagramSyntaxError
            ? 'syntax'
            : 'render';
      this.renderState = { kind: 'error', errorKind };
      this.announcements.announceAssertive(this.errorText(errorKind));
      this.emit('lr-render-error', Object.freeze({ error }));
    }
  }

  private getToolbarButtons(): HTMLButtonElement[] {
    return Array.from(
      this.renderRoot.querySelectorAll<HTMLButtonElement>('[part="toolbar"] button'),
    );
  }

  private onToolbarKeyDown = (event: KeyboardEvent): void => {
    const buttons = this.getToolbarButtons();
    const enabled = buttons
      .map((btn, index) => ({ btn, index }))
      .filter(({ btn }) => !btn.disabled);
    if (enabled.length === 0) return;
    const currentPos = enabled.findIndex(({ btn }) => btn === event.target);
    if (currentPos === -1) return;

    const isRtl = this.effectiveDirection === 'rtl';
    let nextPos = -1;
    if (event.key === 'ArrowRight') {
      nextPos = (currentPos + (isRtl ? -1 : 1) + enabled.length) % enabled.length;
    } else if (event.key === 'ArrowLeft') {
      nextPos = (currentPos + (isRtl ? 1 : -1) + enabled.length) % enabled.length;
    } else if (event.key === 'Home') {
      nextPos = 0;
    } else if (event.key === 'End') {
      nextPos = enabled.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const next = enabled[nextPos]!;
    this.activeToolbarIndex = next.index;
    next.btn.focus();
  };

  private onViewportKeyDown = (event: KeyboardEvent): void => {
    if (
      event.defaultPrevented ||
      shouldIgnoreNavigationKey(event) ||
      keyEventOwnedByInnerControl(event, { container: this })
    ) {
      return;
    }
    if (this.renderState.kind !== 'loaded' || this.withSource) return;
    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      this.zoomIn();
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      this.zoomOut();
    } else if (event.key === '0') {
      event.preventDefault();
      this.resetZoom();
    }
  };

  private onViewportWheel = (event: WheelEvent): void => {
    if (!(event.ctrlKey || event.metaKey) || this.renderState.kind !== 'loaded' || this.withSource) return;
    const viewport = event.currentTarget as HTMLElement;
    const delta = wheelZoomDelta(event, viewport.clientHeight);
    if (delta === 0) return;
    event.preventDefault();
    this.applyZoom(this.safeZoom * wheelZoomFactor(delta));
  };

  private onStagePointerDown = (event: PointerEvent): void => {
    if (event.defaultPrevented || event.pointerType !== 'mouse' || event.button !== 0 || this.panState) return;
    const viewport = this.renderRoot.querySelector<HTMLElement>('[part="viewport"]');
    const stage = event.currentTarget as HTMLElement;
    if (
      !viewport ||
      (viewport.scrollWidth <= viewport.clientWidth && viewport.scrollHeight <= viewport.clientHeight)
    ) {
      return;
    }
    if (!capturePointer(stage, event.pointerId)) return;
    this.panState = {
      id: event.pointerId,
      stage,
      viewport,
      startX: event.clientX,
      startY: event.clientY,
      scrollLeft: viewport.scrollLeft,
      scrollTop: viewport.scrollTop,
    };
    stage.setAttribute('data-panning', '');
  };

  private onStagePointerMove = (event: PointerEvent): void => {
    const pan = this.panState;
    if (!pan || pan.id !== event.pointerId) return;
    pan.viewport.scrollTo({
      left: pan.scrollLeft + (pan.startX - event.clientX),
      top: pan.scrollTop + (pan.startY - event.clientY),
      behavior: 'instant',
    });
  };

  private onStagePointerEnd = (event: PointerEvent): void => {
    if (this.panState?.id === event.pointerId) this.endPan();
  };

  private endPan(): void {
    const pan = this.panState;
    if (!pan) return;
    this.panState = undefined;
    pan.stage.removeAttribute('data-panning');
    releasePointer(pan.stage, pan.id);
  }

  private onCopyClick = (): void => {
    void this.copySource();
  };

  private toolbarTabIndex(index: number, activeIndex: number, disabled: boolean): string {
    if (disabled) return '-1';
    return activeIndex === index ? '0' : '-1';
  }

  private renderToolbar(): TemplateResult | typeof nothing {
    if (this.withoutToolbar) return nothing;
    const zoom = this.safeZoom;
    const hasSource = this.effectiveCode.trim().length > 0;
    const zoomDisabled = this.renderState.kind !== 'loaded' || this.withSource;
    const zoomOutDisabled = zoomDisabled || zoom <= MIN_ZOOM;
    const zoomInDisabled = zoomDisabled || zoom >= MAX_ZOOM;
    const enabledFlags = [!zoomOutDisabled, !zoomDisabled, !zoomInDisabled, hasSource, hasSource];
    const activeIndex = enabledFlags[this.activeToolbarIndex]
      ? this.activeToolbarIndex
      : enabledFlags.findIndex(Boolean);
    const formattedPercent = getPlainNumberFormat(this.effectiveLocale, {
      maximumFractionDigits: 0,
    }).format(Math.round(zoom * 100));
    const copyStatus = this.copyFeedback.status;
    const copyLabel = copyStatus === 'success'
      ? this.localize('copied')
      : copyStatus === 'error'
        ? this.localize('copyFailed')
        : this.localize('copy');

    return html`<div
      part="toolbar"
      role="toolbar"
      aria-label=${this.localize('diagramViewerToolbarLabel')}
      @keydown=${this.onToolbarKeyDown}
    >
      <div class="toolbar-group" role="group" aria-label=${this.localize('zoomControls')}>
        <button
          part="zoom-out"
          type="button"
          tabindex=${this.toolbarTabIndex(0, activeIndex, zoomOutDisabled)}
          aria-label=${this.localize('zoomOut')}
          ?disabled=${zoomOutDisabled}
          @focus=${() => { this.activeToolbarIndex = 0; }}
          @click=${() => this.zoomOut()}
        >${minusIcon()}</button>
        <button
          part="zoom-reset"
          type="button"
          tabindex=${this.toolbarTabIndex(1, activeIndex, zoomDisabled)}
          ?disabled=${zoomDisabled}
          @focus=${() => { this.activeToolbarIndex = 1; }}
          @click=${() => this.resetZoom()}
        ><span class="sr-only">${this.localize('resetZoom')} </span><span>${this.localize('pdfViewerCurrentZoom', undefined, { percent: formattedPercent })}</span></button>
        <button
          part="zoom-in"
          type="button"
          tabindex=${this.toolbarTabIndex(2, activeIndex, zoomInDisabled)}
          aria-label=${this.localize('zoomIn')}
          ?disabled=${zoomInDisabled}
          @focus=${() => { this.activeToolbarIndex = 2; }}
          @click=${() => this.zoomIn()}
        >${plusIcon()}</button>
      </div>
      <div class="toolbar-group">
        <button
          part="source-toggle"
          type="button"
          tabindex=${this.toolbarTabIndex(3, activeIndex, !hasSource)}
          ?data-active=${this.withSource}
          ?disabled=${!hasSource}
          @focus=${() => { this.activeToolbarIndex = 3; }}
          @click=${() => this.toggleSource()}
        >${this.withSource
          ? this.localize('diagramViewerShowDiagram')
          : this.localize('diagramViewerShowSource')}</button>
        <button
          part="copy-button"
          type="button"
          tabindex=${this.toolbarTabIndex(4, activeIndex, !hasSource)}
          ?disabled=${!hasSource}
          @focus=${() => { this.activeToolbarIndex = 4; }}
          @click=${this.onCopyClick}
        >${copyStatus === 'success' ? checkIcon() : copyIcon()}<span>${copyLabel}</span></button>
      </div>
    </div>`;
  }

  private renderSourceBlock(): TemplateResult {
    return html`<pre
      part="source"
      role="region"
      aria-label=${this.localize('diagramViewerSourceLabel')}
    ><code>${this.effectiveCode}</code></pre>`;
  }

  private renderContent(): TemplateResult {
    const hasSource = this.effectiveCode.trim().length > 0;
    if (!hasSource || this.renderState.kind === 'empty') {
      return html`<p part="empty">${this.localize('diagramViewerEmpty')}</p>`;
    }
    if (this.withSource) {
      return this.renderSourceBlock();
    }
    if (this.renderState.kind === 'loading') {
      return renderViewerLoading(this.localize('loading'));
    }
    if (this.renderState.kind === 'error') {
      return html`<div part="error">
          <span class="error-icon" aria-hidden="true">${errorCircleIcon()}</span>
          <span>${this.errorText(this.renderState.errorKind)}</span>
        </div>
        ${this.renderSourceBlock()}`;
    }

    const zoom = this.safeZoom;
    const stageStyles: Record<string, string> = {};
    const footprintStyles: Record<string, string> = {};
    const hasIntrinsicSize = this.renderState.width !== null && this.renderState.height !== null;
    if (this.renderState.width !== null) {
      const scaledInline = `${Math.ceil(this.renderState.width * zoom)}px`;
      stageStyles['--_lr-diagram-stage-inline'] = scaledInline;
      footprintStyles['--_lr-diagram-footprint-inline'] = scaledInline;
      if (hasIntrinsicSize) {
        footprintStyles['--_lr-diagram-intrinsic-inline'] = `${this.renderState.width}px`;
      }
    }
    if (this.renderState.height !== null) {
      const scaledBlock = `${Math.ceil(this.renderState.height * zoom)}px`;
      stageStyles['--_lr-diagram-stage-block'] = scaledBlock;
      footprintStyles['--_lr-diagram-footprint-block'] = scaledBlock;
      if (hasIntrinsicSize) {
        footprintStyles['--_lr-diagram-intrinsic-block'] = `${this.renderState.height}px`;
      }
    }

    return html`<div
      part="viewport"
      @keydown=${this.onViewportKeyDown}
      @wheel=${this.onViewportWheel}
    >
      <div
        class="viewport-stage"
        ?data-pannable=${zoom > 1}
        style=${styleMap(stageStyles)}
        @pointerdown=${this.onStagePointerDown}
        @pointermove=${this.onStagePointerMove}
        @pointerup=${this.onStagePointerEnd}
        @pointercancel=${this.onStagePointerEnd}
        @lostpointercapture=${this.onStagePointerEnd}
      >
        <div
          class="svg-footprint"
          ?data-sized=${hasIntrinsicSize}
          style=${styleMap(footprintStyles)}
        >
          <div
            part="svg"
            style=${styleMap({ '--_lr-diagram-zoom': String(zoom) })}
          >${this.renderState.nodes}</div>
        </div>
      </div>
    </div>`;
  }

  override render(): TemplateResult {
    // Observe inherited direction and locale during render so runtime `dir`/`lang`/`locale` changes trigger re-render even without a toolbar.
    void this.effectiveDirection;
    void this.effectiveLocale;
    const regionLabel = normalizeLabel(this.label) ?? this.localize('diagramViewerLabel');
    return html`<div
      part="base"
      role=${viewerSemanticRole(this, 'region') ?? nothing}
      aria-label=${viewerSemanticLabel(this, regionLabel) ?? nothing}
      aria-busy=${this.renderState.kind === 'loading' ? 'true' : 'false'}
    >
      ${this.renderToolbar()}
      ${this.renderContent()}
      <span class="source-slot"><slot></slot></span>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-diagram-viewer': LyraDiagramViewer;
  }
}
