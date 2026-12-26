import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { frameConverter, type LyraFrame } from '../../../internal/variants.js';
import type { LyraToolStatus } from '../../../internal/shared-unions.js';
import { hostAriaLabel, srOnly } from '../../../internal/a11y.js';
import { normalizeLabel, resolveAccessibleName } from '../../../internal/accessible-name.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { getListFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import type { FlowRunDecoration, FlowRunDecorations } from '../../../internal/flow-types.js';
import { flowStatusVariantPaint, snapshotFlowDecorations } from '../../../internal/flow-model.js';
import { styleMap } from '../../../internal/style-map.js';
import { FlowCanvasCompanionController } from '../../../internal/flow-companion-controller.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { styles } from './flow-run-status.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_flowRunStatusCount, LYRA_DEFAULT_flowRunStatusLabel, LYRA_DEFAULT_flowRunStepStatus, LYRA_DEFAULT_flowRunSummary } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_statusDenied, LYRA_DEFAULT_statusError, LYRA_DEFAULT_statusPending, LYRA_DEFAULT_statusRunning, LYRA_DEFAULT_statusSuccess } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const ALL_STATUSES: readonly LyraToolStatus[] = ['pending', 'running', 'success', 'error', 'denied'];
const DONE_STATUSES = new Set<LyraToolStatus>(['success', 'error', 'denied']);
const MAX_LISTED_TRANSITIONS = 5;
const DECORATIONS_OWNERSHIP_WARNING_KEY = 'lyra-flow-run-status-decoration-ownership-conflict';
const DECORATIONS_OWNERSHIP_WARNING =
  '<lr-flow-run-status>: direct and companion decorations writes conflict; the companion decorations take precedence.';

/** One `[part="count"]` chip: a built-in status, or a host-defined `statusVariant`. */
interface StatusGroup {
  readonly status: LyraToolStatus;
  readonly variant?: string;
  readonly label: string;
  count: number;
}

interface FlowCanvasLike extends HTMLElement {
  decorations: FlowRunDecorations | null;
  readonly nodes: readonly {
    readonly id: string;
    readonly accessibleLabel?: string;
    readonly data?: Readonly<Record<string, unknown>>;
  }[];
}

function isFlowCanvasLike(element: HTMLElement): element is FlowCanvasLike {
  const candidate = element as Partial<FlowCanvasLike>;
  return 'decorations' in candidate && Array.isArray(candidate.nodes);
}

/**
 * `<lr-flow-run-status>` — execution-state presentation for a `lr-flow-canvas`: pushes a
 * `FlowRunDecorations` map into the resolved canvas (the canvas itself renders the node/edge paint)
 * and renders a compact run-summary strip. Does not execute, poll, or time anything — pure pushed
 * state; `durationMs` is host-computed.
 *
 * @customElement lr-flow-run-status
 * @slot - Extra host chrome appended to the strip (e.g. a cancel button or a usage badge).
 * @csspart base - The root wrapper. Drops its floating-surface chrome under `frame="plain"`.
 * @csspart summary - The "{done} of {total} steps complete" line.
 * @csspart count - One per status present (text + tone dot, never color-only). A decoration with a
 *   `statusVariant` counts under its own chip, named by its first `statusLabel` (else the built-in
 *   status name) and painted from `--lr-flow-status-<variant>-color`; built-in chips come first.
 * @csspart live-region - The visually-hidden, `aria-hidden` mirror of the last step-transition
 *   announcement. The announcement itself lands in the shared light-DOM polite region
 *   (`acquireAnnouncementSink()` in `internal/announcer.ts`), because a live region inside a shadow
 *   root is not reliably announced; this part is a styling/inspection surface only.
 * @cssprop [--lr-flow-status-color=var(--lr-color-border-strong)] - Count-dot color
 *   when no execution status is set.
 * @cssprop [--lr-flow-status-pending-color=var(--lr-color-border-strong)] - Pending
 *   count-dot color.
 * @cssprop [--lr-flow-status-running-color=var(--lr-color-brand)] - Running count-dot color.
 * @cssprop [--lr-flow-status-success-color=var(--lr-color-success)] - Success count-dot color.
 * @cssprop [--lr-flow-status-error-color=var(--lr-color-danger)] - Error count-dot color.
 * @cssprop [--lr-flow-status-denied-color=var(--lr-color-warning)] - Denied count-dot color.
 * @status stable
 * @since 9.0.0
 */
export class LyraFlowRunStatus extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    flowRunStatusCount: LYRA_DEFAULT_flowRunStatusCount,
    flowRunStatusLabel: LYRA_DEFAULT_flowRunStatusLabel,
    flowRunStepStatus: LYRA_DEFAULT_flowRunStepStatus,
    flowRunSummary: LYRA_DEFAULT_flowRunSummary,
    statusDenied: LYRA_DEFAULT_statusDenied,
    statusError: LYRA_DEFAULT_statusError,
    statusPending: LYRA_DEFAULT_statusPending,
    statusRunning: LYRA_DEFAULT_statusRunning,
    statusSuccess: LYRA_DEFAULT_statusSuccess,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, srOnly];

  /** Id of the target `lr-flow-canvas`; empty resolves to the nearest ancestor canvas. */
  @property() for = '';
  private _decorations: FlowRunDecorations = Object.freeze({});
  private decorationsSource?: FlowRunDecorations;
  /** Detached, deeply frozen decoration snapshot, bounded to 10,000 keys and a finite nested-data
   * budget. Invalid status entries are omitted; assign a new record to update. An entry's optional
   * host-defined `statusVariant`/`statusLabel` refine its built-in `status` (an invalid key or a
   * blank label is dropped, keeping the entry). */
  @property({ attribute: false })
  get decorations(): FlowRunDecorations {
    return this._decorations;
  }
  set decorations(value: FlowRunDecorations) {
    if (value === this.decorationsSource || value === this._decorations) return;
    const previous = this._decorations;
    this.decorationsSource = value;
    this._decorations = snapshotFlowDecorations(value);
    this.requestUpdate('decorations', previous);
  }
  /** Omits the visible strip -- the `[part="summary"]` line and every `[part="count"]` -- while
   *  still pushing `decorations` into the canvas and announcing step transitions. */
  @property({ type: Boolean, attribute: 'without-summary' }) withoutSummary = false;

  /** Accessible name of the summary strip; defaults to a localized label. */
  @property() label = '';
  private _frame: LyraFrame = 'card';
  /** Container treatment, in the shared `LyraFrame` vocabulary. `'card'` (the default) keeps the
   *  bordered, filled, shadowed floating strip. `'plain'` removes the border, background, shadow,
   *  padding and corner radius, so a summary strip dropped directly into a host toolbar that
   *  already draws its own frame doesn't double it. */
  @property({ reflect: true, converter: frameConverter })
  get frame(): LyraFrame {
    return this._frame;
  }
  set frame(value: LyraFrame) {
    const normalized = frameConverter.normalizeReflected(this, 'frame', value);
    const previous = this._frame;
    if (previous === normalized) return;
    this._frame = normalized;
    this.requestUpdate('frame', previous);
  }

  @state() private liveText = '';
  /** Handle on the shared light-DOM live region every announcement goes through -- a region
   *  rendered inside this shadow root is not reliably announced (JAWS with Firefox ignores one
   *  outright), so `[part="live-region"]` is only an `aria-hidden` mirror. */
  private readonly announcementController = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly slots = new SlotPresenceController(this);
  /** A host `aria-describedby` cannot cross the shadow boundary; project it onto the group. */
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot?.querySelector<HTMLElement>('[part~="base"]') ?? null,
  );
  private canvasEl?: FlowCanvasLike;
  private readonly companionController = new FlowCanvasCompanionController<FlowCanvasLike>(
    this,
    isFlowCanvasLike,
    (next) => this.attachCanvas(next),
  );
  /** The exact `FlowRunDecorations` object reference this element itself last wrote into the
   *  canvas -- lets `applyDecorations()`/`disconnectedCallback()` tell "still ours" from "someone
   *  else wrote a different value since" by identity, not deep equality. */
  private lastWrittenDecorations: FlowRunDecorations | null = null;

  override connectedCallback(): void {
    super.connectedCallback();
    this.companionController.connect();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.companionController.disconnect();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcementController.adopted();
    this.hostDescription.adopted();
    this.companionController.adopt();
  }

  // `announceTransitions()` runs from `willUpdate()`, not `updated()`: it force-flushes into the
  // reactive `liveText` state, and a state write from `updated()` (after this cycle's `render()`
  // has committed and `isUpdatePending` has been reset -- Lit's own `update()` clears it before
  // `updated()`/`firstUpdated()` run) starts a brand-new, independently-promised update cycle
  // rather than folding into the one in flight. A caller that does
  // `el.prop = x; await el.updateComplete;` captures that getter's promise synchronously (before
  // the nested cycle even exists) and so resolves before the nested cycle's `render()` commits,
  // observing `[part="live-region"]` still showing the pre-transition text. Computing the derived
  // `liveText` state *before* `render()` of the *same* cycle -- Lit's own documented use for
  // `willUpdate()` -- makes the announcement visible in the exact `render()` pass `updateComplete`
  // is already waiting on, with no extra cycle and no dev-mode "scheduled an update after an
  // update completed" warning.
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // A `for` written before the first update (pre-upgrade property, or a synchronous write right
    // after `append()`) differs from the value `connectedCallback()` resolved, so it retargets too.
    if (changed.has('for')) this.companionController.syncTargetId();
    if (changed.has('decorations')) {
      this.announceTransitions(changed.get('decorations') as FlowRunDecorations | undefined);
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('decorations')) {
      this.applyDecorations();
    }
  }

  private attachCanvas(next: FlowCanvasLike | null): void {
    if (this.canvasEl && this.canvasEl.decorations === this.lastWrittenDecorations) {
      this.canvasEl.decorations = null;
    }
    this.canvasEl = next ?? undefined;
    this.lastWrittenDecorations = null;
    this.applyDecorations();
  }

  private applyDecorations(): void {
    if (!this.canvasEl) return;
    const current = this.canvasEl.decorations;
    if (this.lastWrittenDecorations !== null && current !== null && current !== this.lastWrittenDecorations) {
      devWarnOnce(DECORATIONS_OWNERSHIP_WARNING_KEY, DECORATIONS_OWNERSHIP_WARNING);
    }
    this.canvasEl.decorations = this.decorations;
    // Canvas snapshots inputs again at its own ownership boundary; track that settled public
    // reference, not this component's source snapshot, for identity-safe release/overwrite checks.
    this.lastWrittenDecorations = this.canvasEl.decorations;
  }

  /** A decoration's spoken and visible state name: its host `statusLabel`, else the built-in one. */
  private decorationLabel(decoration: Readonly<FlowRunDecoration>): string {
    return decoration.statusLabel ?? this.statusLabel(decoration.status);
  }

  private statusLabel(status: LyraToolStatus): string {
    if (status === 'pending') return this.localize('statusPending');
    if (status === 'running') return this.localize('statusRunning');
    if (status === 'success') return this.localize('statusSuccess');
    if (status === 'error') return this.localize('statusError');
    return this.localize('statusDenied');
  }

  /** Announces through the shared sink and mirrors the text into `[part="live-region"]`. A
   *  disconnected host announces nothing, so its mirror keeps the last text actually announced. */
  private announce(text: string): void {
    if (!this.isConnected) return;
    this.announcementController.announcePolite(text);
    this.liveText = text;
  }

  private announceTransitions(previous: FlowRunDecorations | undefined): void {
    if (!previous) return; // first assignment -- nothing to compare against, no spam on mount
    const decorations = this.decorations;
    // Stops one past the listing ceiling: a larger batch is summarized, never enumerated.
    const changed: [string, Readonly<FlowRunDecoration>][] = [];
    for (const id of Object.keys(decorations)) {
      const decoration = decorations[id]!;
      const before = Object.hasOwn(previous, id) ? previous[id] : undefined;
      // A host-defined state change (variant or label) is a transition even under one status.
      if (
        before?.status === decoration.status &&
        before.statusVariant === decoration.statusVariant &&
        before.statusLabel === decoration.statusLabel
      ) continue;
      changed.push([id, decoration]);
      if (changed.length > MAX_LISTED_TRANSITIONS) break;
    }
    if (changed.length === 0) return;
    if (changed.length > MAX_LISTED_TRANSITIONS) {
      const { done, total } = this.summary();
      const number = getNumberFormat(this.effectiveLocale);
      this.announce(
        this.localize('flowRunSummary', undefined, { done: number.format(done), total: number.format(total), pluralCount: total }),
      );
      return;
    }
    const labels = this.stepLabels(changed.map(([id]) => id));
    const messages = changed.map(([id, decoration]) =>
      this.localize('flowRunStepStatus', undefined, { label: labels.get(id) ?? id, status: this.decorationLabel(decoration) }),
    );
    this.announce(getListFormat(this.effectiveLocale, { type: 'conjunction', style: 'long' }).format(messages));
  }

  /** Names each changed step like the canvas does (non-blank accessible label, then non-blank
   *  `data.label`, then the id), scanning the canvas nodes once and stopping when all are found. */
  private stepLabels(ids: readonly string[]): Map<string, string> {
    const labels = new Map<string, string>();
    const wanted = new Set(ids);
    for (const node of this.canvasEl?.nodes ?? []) {
      if (wanted.size === 0) break;
      if (!wanted.delete(node.id)) continue;
      const label = normalizeLabel(node.accessibleLabel) ?? normalizeLabel(node.data?.['label']);
      if (label !== undefined) labels.set(node.id, label);
    }
    return labels;
  }

  // The tally runs directly over `this.decorations` (this element's own pushed-in state, matching
  // the class's "pure pushed state" contract) rather than filtering to node ids read fresh off
  // `this.canvasEl.nodes` at render time. Nothing re-renders *this* element when only the
  // *canvas's* `nodes` array changes (unlike a `registerCompanion()`-based sibling such as
  // `lr-flow-minimap`, which trades an extra rAF of latency for exactly that reactivity), and
  // `<lr-flow-run-status>`/`<lr-flow-canvas>` are independent custom elements with no
  // upgrade-ordering guarantee -- a canvas-membership filter would leave the summary permanently
  // stuck at whatever `nodes` happened to resolve to at this element's own first render (typically
  // `[]`, i.e. "0 of 0"), never updating again. `announceTransitions()` above still reads
  // `canvasEl.nodes` for its node-label lookup, which is safe because that one is read live at the
  // moment of an actual `decorations` change on *this* element (this element's own update cycle),
  // not cached from a possibly-long-past render.
  private summary(): { done: number; total: number; groups: StatusGroup[] } {
    const builtIn = new Map<string, StatusGroup>();
    const variants = new Map<string, StatusGroup>();
    let total = 0;
    let done = 0;
    for (const decoration of Object.values(this.decorations)) {
      total++;
      // Done-ness always follows the built-in status, whatever variant refines it.
      if (DONE_STATUSES.has(decoration.status)) done++;
      const variant = decoration.statusVariant;
      const groups = variant ? variants : builtIn;
      const key = variant ?? decoration.status;
      const group = groups.get(key);
      if (group) group.count++;
      else groups.set(key, {
        status: decoration.status,
        ...(variant ? { variant } : {}),
        label: this.decorationLabel(decoration),
        count: 1,
      });
    }
    const ordered = ALL_STATUSES.flatMap((status) => builtIn.get(status) ?? []);
    return { done, total, groups: [...ordered, ...variants.values()] };
  }

  override render(): TemplateResult {
    const label = normalizeLabel(this.label) ?? this.localize('flowRunStatusLabel');
    const ariaLabel = hostAriaLabel(this) === '' ? '' : resolveAccessibleName(this, label) ?? label;
    // With no visible strip and no slotted chrome there is nothing to frame: the base collapses
    // instead of painting an empty bordered pill. The host stays rendered for announcements.
    const bare = this.withoutSummary && !this.slots.has();
    return html`<div part="base" class=${bare ? 'bare' : ''} role="group" aria-label=${ariaLabel}>
      ${this.withoutSummary ? '' : this.renderSummary()}
      <div part="live-region" class="sr-only" aria-hidden="true">${this.liveText}</div>
      <slot></slot>
    </div>`;
  }

  private renderSummary(): TemplateResult {
    const { done, total, groups } = this.summary();
    const number = getNumberFormat(this.effectiveLocale);
    return html`
      <div part="summary">${this.localize('flowRunSummary', undefined, {
        done: number.format(done),
        total: number.format(total),
        pluralCount: total,
      })}</div>
      ${groups.map(
        (group) => html`<span
          part="count"
          data-status=${group.status}
          data-status-variant=${group.variant ?? nothing}
          style=${styleMap(flowStatusVariantPaint(group.variant))}
        ><span class="tone-dot"></span>${this.localize(
          'flowRunStatusCount',
          undefined,
          { status: group.label, count: number.format(group.count) },
        )}</span>`,
      )}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-flow-run-status': LyraFlowRunStatus;
  }
}
