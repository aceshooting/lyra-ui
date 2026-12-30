import { LazyPartFailures, renderLoadError } from '../../../internal/lazy-part-failures.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { resolveAccessibleName, labelWithVisibleText, normalizeLabel } from '../../../internal/accessible-name.js';
import { isPlainDataRecord } from '../../../internal/data-descriptors.js';
import { snapshotPublicCollection } from '../../../internal/collection-snapshot.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { literalSetConverter, blankNumberConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { nextId } from '../../../internal/a11y.js';
import { frameConverter, type LyraFrame } from '../../../internal/variants.js';
import { chevronIcon } from '../../../internal/icons.js';
import { formatShortDuration, safeDurationMs } from '../../../internal/duration.js';
import { awaitLazyChildren } from '../../../internal/lazy-children.js';
import { tag } from '../../../internal/prefix.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import {
  observeScrollOverflow,
  SCROLL_OVERFLOW_ATTRIBUTE,
} from '../../../internal/scroll-overflow.js';
import type { LyraJsonViewerEventMap } from '../../utility/json-viewer/json-viewer.class.js';
import { TOOL_CALL_STATUSES, TOOL_STATUS_LABEL_KEY, toolStatusIcon, type ToolStatus } from '../tool-status.js';
import {
  EMPTY_REDACTION_PATHS,
  projectedRedactionFields,
  redactToolDetail,
  TOO_MANY_REDACTION_PATHS,
  type RedactedToolDetail,
} from '../tool-redaction.js';
import { styles } from './tool-call-block.styles.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_toolCall, LYRA_DEFAULT_toolCallBlockArgumentsLabel, LYRA_DEFAULT_toolCallBlockErrorLabel, LYRA_DEFAULT_toolCallBlockHeaderDenied, LYRA_DEFAULT_toolCallBlockHeaderError, LYRA_DEFAULT_toolCallBlockHeaderIncomplete, LYRA_DEFAULT_toolCallBlockHeaderPending, LYRA_DEFAULT_toolCallBlockHeaderRunning, LYRA_DEFAULT_toolCallBlockHeaderSuccess, LYRA_DEFAULT_toolCallBlockResultLabel } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_clear, LYRA_DEFAULT_collapse, LYRA_DEFAULT_copy, LYRA_DEFAULT_date, LYRA_DEFAULT_details, LYRA_DEFAULT_durationMilliseconds, LYRA_DEFAULT_durationSeconds, LYRA_DEFAULT_envListValueHidden, LYRA_DEFAULT_loading, LYRA_DEFAULT_map, LYRA_DEFAULT_noData, LYRA_DEFAULT_open, LYRA_DEFAULT_statusDenied, LYRA_DEFAULT_statusError, LYRA_DEFAULT_statusIncomplete, LYRA_DEFAULT_statusPending, LYRA_DEFAULT_statusRunning, LYRA_DEFAULT_statusSuccess } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** `detail` for `lr-toggle`: the new expanded state, and the call it belongs to. */
export interface ToolCallBlockToggleDetail {
  expanded: boolean;
  callId: string;
  invocationId: string;
}

/** `detail` for the re-emitted `lr-render-error`: the composed result view's own detail, plus the
 *  call it belongs to. */
export interface ToolCallBlockRenderErrorDetail {
  toolName: string;
  error: unknown;
  callId: string;
  invocationId: string;
}

export interface LyraToolCallBlockEventMap extends LyraJsonViewerEventMap {
  'lr-toggle-request': CustomEvent<ToolCallBlockToggleDetail>;
  'lr-toggle': CustomEvent<ToolCallBlockToggleDetail>;
  'lr-render-error': CustomEvent<ToolCallBlockRenderErrorDetail>;
}

const TOOL_CALL_BLOCK_STATUS = literalSetConverter<ToolStatus>(TOOL_CALL_STATUSES, 'pending');

/** Header verb for each status; the verb carries the state as text. */
const HEADER_KEY: Readonly<Record<ToolStatus, string>> = {
  pending: 'toolCallBlockHeaderPending',
  running: 'toolCallBlockHeaderRunning',
  success: 'toolCallBlockHeaderSuccess',
  error: 'toolCallBlockHeaderError',
  denied: 'toolCallBlockHeaderDenied',
  incomplete: 'toolCallBlockHeaderIncomplete',
};

interface DetailMemo {
  readonly detail: RedactedToolDetail;
  readonly hasArgs: boolean;
}

/** Whether `args` should render an arguments section. A throwing inspection (a hostile Proxy)
 *  counts as present, because the composed json-viewer's bounded snapshot owns hostile input. */
function argsPresent(args: unknown): boolean {
  if (args === undefined || args === null) return false;
  if (typeof args !== 'object') return true;
  try {
    if (!isPlainDataRecord(args)) return true;
    return Object.keys(args).length > 0;
  } catch {
    return true;
  }
}

/**
 * `<lr-tool-call-block>` — one tool call shown inline as a collapsed-by-default disclosure. The
 * header reads a status-aware verb (`Used web_search`) beside a status glyph and an optional
 * duration; expanding it in place reveals the call's arguments, then its error, then its result.
 *
 * `display-name` puts the application's own, already-translated tool label into that verb in place
 * of `name` (`Used Lecture d’un fichier`), so the status wording stays localized. `name` still
 * selects the result renderer and is still reported in `lr-render-error`. `status="incomplete"`
 * is a call that ended without a result (an interrupted stream, a cancelled run): it reads
 * `Did not finish using …` with a static glyph and the neutral accent.
 *
 * Details are deferred: a collapsed block renders an empty body and never reads `args` or
 * `result`. Expanding renders `args` through `<lr-json-viewer>` and `result` through
 * `<lr-tool-result-view>`, so any renderer registered with `registerToolRenderer()` still applies.
 * `redactedFields` masks dotted paths rooted at `args`, `result` or `error` (a bare root masks the
 * whole branch) with the same bounded, fail-closed rules as `<lr-tool-timeline>`.
 *
 * The result section becomes a keyboard stop (`tabindex="0"`) only while its content overflows,
 * so a wide custom renderer stays reachable by keyboard. If it stops overflowing while focused,
 * focus returns to the header.
 *
 * `<lr-message-parts tool-display="block">` renders each paired tool-call/tool-result through one
 * of these blocks.
 *
 * @customElement lr-tool-call-block
 * @event lr-toggle-request - A header activation is about to change `expanded`;
 * `detail: { expanded, callId, invocationId }` carries the proposed state while `expanded` still
 * holds the current one. Cancelable: calling `preventDefault()` keeps the block as is and no
 * `lr-toggle` fires. A listener may instead resolve the request by assigning `expanded` itself,
 * which also suppresses the built-in commit. Not emitted for programmatic writes.
 * @event lr-toggle - A header activation changed `expanded`. Not emitted for programmatic writes.
 * `detail: { expanded, callId, invocationId }`.
 * @event lr-render-error - Re-emitted from the composed result view with `callId` added, whenever
 * no registered renderer matches or a renderer fails. Only an expanded block renders a result view;
 * each expand, and each `result`/`args` identity change while expanded, dispatches again.
 * `detail: { toolName, error, callId, invocationId }`.
 * @event lr-copy - Passthrough from the composed arguments JSON viewer.
 * @event lr-copy-error - Passthrough from the composed arguments JSON viewer.
 * @event lr-search-change - Passthrough from the composed arguments JSON viewer.
 * @csspart base - The card, or the bare row while `frame` is `plain`.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart header - The disclosure button.
 * @csspart toggle - The chevron, first in the header.
 * @csspart icon - The status glyph wrapper.
 * @csspart label - The header text.
 * @csspart status-text - The visible status text, rendered only when `label` overrides the verb.
 * @csspart duration - The duration text, rendered only when `duration-ms` is finite.
 * @csspart body - The disclosed region.
 * @csspart args - The arguments section.
 * @csspart args-label - The arguments section label.
 * @csspart result - The result section; a keyboard stop only while it overflows.
 * @csspart result-label - The result section label.
 * @csspart error - The error section.
 * @csspart error-label - The error section label.
 * @csspart empty - The message shown when there are no details yet.
 * @cssprop [--lr-tool-call-block-bg=var(--lr-color-surface)] - Card fill.
 * @cssprop [--lr-tool-call-block-border-color=var(--lr-color-border)] - Card edge and header/body divider.
 * @cssprop [--lr-tool-call-block-radius=var(--lr-radius)] - Card corner radius.
 * @cssprop [--lr-tool-call-block-accent=var(--lr-color-text-quiet)] - Status glyph colour; defaults per status (brand while running, success, danger on error, warning when denied, neutral while pending or incomplete).
 * @cssprop [--lr-tool-call-block-error-color=var(--lr-color-danger)] - Error section text colour.
 * @cssprop [--lr-tool-call-block-header-hover-bg=var(--lr-color-brand-quiet)] - Hover background of `[part="header"]`.
 * @cssprop --lr-tool-call-block-header-active-bg - Pressed background of the header. Defaults to the hover background mixed by the press step.
 * @status stable
 * @since 21.0.0
 */
export class LyraToolCallBlock extends LyraElement<LyraToolCallBlockEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    clear: LYRA_DEFAULT_clear,
    collapse: LYRA_DEFAULT_collapse,
    copy: LYRA_DEFAULT_copy,
    date: LYRA_DEFAULT_date,
    details: LYRA_DEFAULT_details,
    durationMilliseconds: LYRA_DEFAULT_durationMilliseconds,
    durationSeconds: LYRA_DEFAULT_durationSeconds,
    envListValueHidden: LYRA_DEFAULT_envListValueHidden,
    loading: LYRA_DEFAULT_loading,
    map: LYRA_DEFAULT_map,
    noData: LYRA_DEFAULT_noData,
    open: LYRA_DEFAULT_open,
    statusDenied: LYRA_DEFAULT_statusDenied,
    statusError: LYRA_DEFAULT_statusError,
    statusIncomplete: LYRA_DEFAULT_statusIncomplete,
    statusPending: LYRA_DEFAULT_statusPending,
    statusRunning: LYRA_DEFAULT_statusRunning,
    statusSuccess: LYRA_DEFAULT_statusSuccess,
    toolCall: LYRA_DEFAULT_toolCall,
    toolCallBlockArgumentsLabel: LYRA_DEFAULT_toolCallBlockArgumentsLabel,
    toolCallBlockErrorLabel: LYRA_DEFAULT_toolCallBlockErrorLabel,
    toolCallBlockHeaderDenied: LYRA_DEFAULT_toolCallBlockHeaderDenied,
    toolCallBlockHeaderError: LYRA_DEFAULT_toolCallBlockHeaderError,
    toolCallBlockHeaderIncomplete: LYRA_DEFAULT_toolCallBlockHeaderIncomplete,
    toolCallBlockHeaderPending: LYRA_DEFAULT_toolCallBlockHeaderPending,
    toolCallBlockHeaderRunning: LYRA_DEFAULT_toolCallBlockHeaderRunning,
    toolCallBlockHeaderSuccess: LYRA_DEFAULT_toolCallBlockHeaderSuccess,
    toolCallBlockResultLabel: LYRA_DEFAULT_toolCallBlockResultLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Tool name. An empty name renders the localized generic tool-call label in its place. */
  @property({ converter: declaredDefaultConverter('') }) name = '';

  /** The tool's display label, e.g. an application-translated `Lecture d’un fichier`. Replaces
   *  `name` in the header verb only; `name` still selects the result renderer and is still reported
   *  in `lr-render-error`. Unset or empty shows `name`. A `label` override replaces the whole
   *  header, this included. */
  @property({ attribute: 'display-name', converter: optionalStringConverter }) displayName?: string;

  /** Invocation id, echoed in `lr-toggle` and `lr-render-error` details. */
  @property({ attribute: 'call-id', converter: declaredDefaultConverter('') }) callId = '';

  /** Call status. `incomplete` is a call that ended without a result (an interrupted stream, a
   *  cancelled run). Values outside `pending | running | success | error | denied | incomplete`
   *  normalize and reflect as `pending`. */
  @property({ reflect: true, converter: TOOL_CALL_BLOCK_STATUS })
  status: ToolStatus = 'pending';

  /** Visual chrome. `card` (the default) draws a border, a fill and rounded corners; `plain` leaves
   *  one row whose box matches `<lr-thinking-panel frame="plain">` and the disclosure entries of
   *  `<lr-activity-feed>`. The divider above an expanded body stays.
   *  @default 'card' */
  @property({ reflect: true, useDefault: true, converter: frameConverter }) frame: LyraFrame = 'card';

  /** Whether the details are shown. Starts collapsed. */
  @property({ type: Boolean, reflect: true })
  get expanded(): boolean {
    return this.expandedValue;
  }
  set expanded(next: boolean) {
    const old = this.expandedValue;
    this.expandedValue = next;
    // Unconditional, even for an unchanged value: a `lr-toggle-request` listener that writes back
    // the current state has resolved the request itself, and the guard must observe that.
    markVetoGuardWrite(this.toggleGuard);
    this.requestUpdate('expanded', old);
  }
  private expandedValue = false;
  // Records a listener's own `expanded` write during `lr-toggle-request`, so that write wins over
  // the built-in commit even when it assigns the value `expanded` already holds.
  private readonly toggleGuard = new VetoWriteGuard();

  /** Header text override, used verbatim (including `''`). When set, the localized status text is
   *  shown beside it; unset renders the localized status verb with `name`. */
  @property({ converter: optionalStringConverter }) label?: string | undefined;

  /** How long the call took, in milliseconds. Hidden unless finite; negative values clamp to 0. */
  // numeric-guard-exempt: safeDurationMs() in internal/duration.ts rejects non-finite values and clamps negatives.
  @property({ converter: blankNumberConverter(undefined), attribute: 'duration-ms' }) durationMs?: number;

  /** Call arguments. Opaque; the block keeps the identity and reads it only while expanded. */
  @property({ attribute: false }) args: unknown;

  /** Call result. `undefined` means no result yet. */
  @property({ attribute: false }) result: unknown;

  /** Error text. A non-empty string renders the error section. */
  @property({ attribute: 'error-text', converter: optionalStringConverter }) errorText?: string;

  private redactedFieldsValue: readonly string[] = EMPTY_REDACTION_PATHS as readonly string[];
  private projectedPaths: readonly unknown[] = EMPTY_REDACTION_PATHS;
  /** The object last assigned, so a template rebinding it costs no snapshot and no new render. */
  private redactedFieldsSource?: WeakRef<object>;
  private redactedFieldsWrites = 0;

  /** Dotted paths within `args`/`result`/`error` to mask; a bare `'args'`/`'result'`/`'error'`
   *  masks the whole branch, and a path with no match is a no-op. A list that cannot be read masks
   *  every branch and reads back as an empty list; writing that list back keeps the mask. Assign a
   *  new list to replace it.
   *  @default [] */
  @property({ attribute: false })
  get redactedFields(): readonly string[] {
    return this.redactedFieldsValue;
  }
  set redactedFields(value: readonly string[]) {
    // The retained list is only a view of the active mask. Writing it back must not replace a mask
    // it cannot express: the fail-closed one reads back as an empty list.
    if (value === this.redactedFieldsValue) return;
    const write = ++this.redactedFieldsWrites;
    // An unreadable redaction list cannot drop this element the way a timeline drops an entry, so
    // it fails closed: every present branch renders the placeholder.
    const projected = projectedRedactionFields(value) ?? TOO_MANY_REDACTION_PATHS;
    const unchanged = projected.length === this.projectedPaths.length
      && projected.every((path, index) => Object.is(path, this.projectedPaths[index]));
    // Two different oversized or unreadable lists share one mask but not one public value.
    if (unchanged && (projected !== TOO_MANY_REDACTION_PATHS || this.redactedFieldsSource?.deref() === value)) return;
    // The public value is a frozen copy of the projection that masks, never a second read of the
    // source. Only a list past the path ceiling is read again, and its mask covers every branch.
    const owned = this.ownedRedactedFields(projected === TOO_MANY_REDACTION_PATHS ? value : projected);
    // Reading a Proxy can assign another list; that later write has already taken effect.
    if (write !== this.redactedFieldsWrites) return;
    const old = this.redactedFieldsValue;
    this.projectedPaths = projected;
    this.redactedFieldsValue = owned;
    this.redactedFieldsSource = value !== null && typeof value === 'object' ? new WeakRef(value) : undefined;
    this.requestUpdate('redactedFields', old);
  }

  private ownedRedactedFields(value: unknown): readonly string[] {
    try {
      if (!Array.isArray(value)) return Object.freeze([]);
      const snapshot = snapshotPublicCollection(value, this.ownerDocument?.defaultView);
      if (Array.isArray(snapshot) && Object.isFrozen(snapshot)) return snapshot as readonly string[];
    } catch {
      // Fall through to the frozen empty public value; masking already used the projection.
    }
    return Object.freeze([]);
  }

  private readonly bodyId = nextId('tool-call-block-body');
  private readonly labelId = nextId('tool-call-block-label');
  private readonly argsLabelId = nextId('tool-call-block-args-label');
  private readonly resultLabelId = nextId('tool-call-block-result-label');
  private readonly errorLabelId = nextId('tool-call-block-error-label');
  private detailMemo?: DetailMemo;
  private restoreFocusToHeader = false;

  private readonly resultOverflow = observeScrollOverflow(
    this,
    () => this.renderRoot?.querySelector('[part="result"]'),
    () => this.syncResultScrollStop(),
  );

  /** Focuses the disclosure button. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.headerButton?.focus(options);
  }

  /** Removes focus from the disclosure button. */
  override blur(): void {
    this.headerButton?.blur();
  }

  /** Activates the rendered disclosure button through its cancelable toggle request. */
  override click(): void {
    if (deferClick(this)) return;
    const header = this.headerButton;
    if (header) header.click();
    else super.click();
  }

  private get headerButton(): HTMLButtonElement | null {
    return this.renderRoot?.querySelector<HTMLButtonElement>('[part="header"]') ?? null;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    // `expanded = false` is a field default, so the first update already looks like a collapse;
    // the `hasUpdated` guard keeps mounting (and server rendering) from touching the render root.
    if (this.hasUpdated && changed.get('expanded') === true && !this.expanded) {
      this.restoreFocusToHeader = !!this.renderRoot
        ?.querySelector('[part="body"]')
        ?.contains(shadowFocusTarget(this));
    }
  }

  private readonly loadAnnouncements = new AnnouncementSinkController(this);
  private readonly lazyParts = new LazyPartFailures(this, () => this.loadAnnouncements, () => this.localize('agentQuestionFormLoadFailed'));

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (this.expanded) void this.lazyParts.children('tool-call-block');
    const view = this.renderRoot.querySelector(tag('tool-result-view'));
    if (view) this.resultOverflow.observeExtra([view]);
    this.syncResultScrollStop();
    if (this.restoreFocusToHeader) {
      this.restoreFocusToHeader = false;
      this.headerButton?.focus();
    }
  }

  /** Written as an attribute rather than through the template because overflow is measured, not
   *  rendered: the controller flips it from a resize with no state Lit could re-render from. */
  private syncResultScrollStop(): void {
    const result = this.renderRoot?.querySelector<HTMLElement>('[part="result"]');
    if (!result) return;
    if (result.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)) {
      result.setAttribute('tabindex', '0');
    } else if (result.hasAttribute('tabindex')) {
      // A result that stops overflowing while focused can no longer hold focus; keep it in the block.
      const focused = shadowFocusTarget(this) === result;
      result.removeAttribute('tabindex');
      if (focused) this.headerButton?.focus();
    }
  }

  private readonly onHeaderClick = (): void => {
    const expanded = !this.expanded;
    const callId = this.callId;
    requestThenCommit({
      requestDetail: { expanded, callId, invocationId: callId },
      emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-toggle-request', detail, init),
      guard: this.toggleGuard,
      commit: () => {
        if (this.callId !== callId) return;
        this.expanded = expanded;
        this.emit('lr-toggle', { expanded, callId, invocationId: callId });
      },
    });
  };

  private readonly onRenderError = (event: CustomEvent<{ toolName: string; error: unknown }>): void => {
    event.stopPropagation();
    this.emit('lr-render-error', {
      toolName: event.detail.toolName,
      error: event.detail.error,
      callId: this.callId,
      invocationId: this.callId,
    });
  };

  private detail(): DetailMemo {
    const detail = redactToolDetail(
      { args: this.args, result: this.result, error: this.errorText },
      this.projectedPaths,
      this.localize('envListValueHidden'),
      this.detailMemo?.detail,
    );
    if (detail !== this.detailMemo?.detail) {
      this.detailMemo = { detail, hasArgs: argsPresent(this.args) };
    }
    return this.detailMemo!;
  }

  private get safeDurationMs(): number | null {
    return safeDurationMs(this.durationMs);
  }

  private durationText(): string | null {
    const ms = this.safeDurationMs;
    if (ms == null) return null;
    return formatShortDuration(this.localize.bind(this), this.effectiveLocale, ms);
  }

  private emptyText(): string {
    if (this.status === 'pending') return this.localize('statusPending');
    if (this.status === 'running') return this.localize('statusRunning');
    return this.localize('noData');
  }

  private bodyTemplate(): TemplateResult {
    const memo = this.detail();
    const { detail, hasArgs } = memo;
    const empty =
      !hasArgs &&
      !(typeof detail.sourceError === 'string' && detail.sourceError !== '') &&
      detail.sourceResult === undefined;
    const labels = [
      this.localize('toolCallBlockArgumentsLabel'),
      this.localize('toolCallBlockErrorLabel'),
      this.localize('toolCallBlockResultLabel'),
      // Only a detail-less body shows the status-aware message, so only then may status re-render it.
      empty ? this.emptyText() : '',
    ] as const;
    // Guarded on identities and strings only, so an unrelated host update never re-evaluates the
    // payload bindings (which would inspect the payload objects).
    return html`${guard([memo, this.name, this.onRenderError, this.strings, ...labels], () =>
      this.sectionsTemplate(memo, labels),
    )}`;
  }

  private sectionsTemplate(
    { detail, hasArgs }: DetailMemo,
    [argsLabel, errorLabel, resultLabel, emptyText]: readonly [string, string, string, string],
  ): TemplateResult {
    const hasError = typeof detail.sourceError === 'string' && detail.sourceError !== '';
    const hasResult = detail.sourceResult !== undefined;
    if (!hasArgs && !hasError && !hasResult) {
      return html`<p part="empty">${emptyText}</p>`;
    }
    return html`
      ${hasArgs
        ? html`<div part="args" role="group" aria-labelledby=${this.argsLabelId}>
            <div part="args-label" id=${this.argsLabelId}>${argsLabel}</div>
            <lr-json-viewer .data=${detail.args} .strings=${this.strings}></lr-json-viewer>
          </div>`
        : nothing}
      ${hasError
        ? html`<div part="error" role="group" aria-labelledby=${this.errorLabelId}>
            <div part="error-label" id=${this.errorLabelId}>${errorLabel}</div>
            <p>${detail.error}</p>
          </div>`
        : nothing}
      ${hasResult
        ? html`<div part="result" role="group" aria-labelledby=${this.resultLabelId}>
            <div part="result-label" id=${this.resultLabelId}>${resultLabel}</div>
            <lr-tool-result-view
              tool-name=${this.name}
              .args=${detail.args}
              .result=${detail.result}
              .strings=${this.strings}
              @lr-render-error=${this.onRenderError}
            ></lr-tool-result-view>
          </div>`
        : nothing}
    `;
  }

  override render(): TemplateResult {
    const status = this.status;
    const name = normalizeLabel(this.displayName) ?? normalizeLabel(this.name) ?? this.localize('toolCall');
    const label = this.label ?? this.localize(HEADER_KEY[status], undefined, { name });
    const duration = this.durationText();
    const context = resolveAccessibleName(this);
    const details = this.label != null ? this.localize(TOOL_STATUS_LABEL_KEY[status]) : '';
    const visible = [label, details, duration].filter(Boolean).join(' ');
    return html`
      <div part="base">
        <button
          part="header"
          type="button"
          aria-label=${context ? labelWithVisibleText(visible, context) : nothing}
          aria-expanded=${this.expanded ? 'true' : 'false'}
          aria-controls=${this.bodyId}
          @click=${this.onHeaderClick}
        >
          <span part="toggle" aria-hidden="true" inert>${chevronIcon()}</span>
          <span part="icon" aria-hidden="true" inert>${toolStatusIcon(status)}</span>
          <span part="label" id=${this.labelId}>${label}</span>
          ${this.label != null
            ? html`<span part="status-text">${this.localize(TOOL_STATUS_LABEL_KEY[status])}</span>`
            : nothing}
          ${duration != null ? html`<span part="duration">${duration}</span>` : nothing}
        </button>
        <div
          part="body"
          id=${this.bodyId}
          role="group"
          aria-labelledby=${this.labelId}
          ?hidden=${!this.expanded}
        >${this.expanded ? html`${renderLoadError(this.lazyParts)}${this.bodyTemplate()}` : nothing}</div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-tool-call-block': LyraToolCallBlock;
  }
}
