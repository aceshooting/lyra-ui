import { SnapshotProperty } from '../../../internal/collection-source-tracker.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import {
  horizontalOrientationConverter,
  type LyraOrientation,
  type LyraToolStatus,
} from '../../../internal/shared-unions.js';
import type { FlowHandle } from '../../../internal/flow-types.js';
import {
  DEFAULT_FLOW_INPUTS,
  DEFAULT_FLOW_OUTPUTS,
  normalizeFlowStatus,
  normalizeFlowStatusLabel,
  normalizeFlowStatusVariant,
  flowStatusVariantPaint,
  snapshotFlowHandles,
} from '../../../internal/flow-model.js';
import { omittedEmptyStringConverter, blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import {
  writeOptionalSize,
  optionalSizeConverter,
  type LyraSize,
} from '../../../internal/variants.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { observeReducedMotion } from '../../../internal/motion-observer.js';
import { finiteRange } from '../../../internal/numbers.js';
import { formatShortDuration, safeDurationMs } from '../../../internal/duration.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { SlottedOverlayController } from '../../../internal/slotted-overlay-controller.js';
import { styles } from './flow-node.styles.js';
import { bdi } from '../../../internal/bidi.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_flowInputHandle, LYRA_DEFAULT_flowNodeProgressLabel, LYRA_DEFAULT_flowOutputHandle, LYRA_DEFAULT_flowStatusWithDetail, LYRA_DEFAULT_flowStatusWithDuration } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_details, LYRA_DEFAULT_durationMilliseconds, LYRA_DEFAULT_durationSeconds, LYRA_DEFAULT_map, LYRA_DEFAULT_open, LYRA_DEFAULT_popover, LYRA_DEFAULT_progress, LYRA_DEFAULT_select, LYRA_DEFAULT_statusDenied, LYRA_DEFAULT_statusError, LYRA_DEFAULT_statusPending, LYRA_DEFAULT_statusRunning, LYRA_DEFAULT_statusSuccess } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

function normalizeHandles(value: unknown): readonly FlowHandle[] {
  return snapshotFlowHandles(value) ?? Object.freeze([]);
}

/**
 * `<lr-flow-node>` — the card a workflow node renders as: header/body/toolbar chrome,
 * tool-lifecycle status tones, and the named connection-handle elements edges anchor to. Used as
 * `lr-flow-canvas`'s default card and as a slotted override; also renders standalone (palette
 * previews, docs). Purely presentational — activation, selection, movement, and connection are all
 * `lr-flow-canvas` events; this component owns none of that.
 *
 * Beyond the five built-in statuses, `status-variant` names a host-defined state (for example
 * `skipped` or `waiting`) painted from the consumer's `--lr-flow-status-<variant>-color`, and
 * `status-label` gives it a localized name; `status` still decides the fallback color and name.
 *
 * @customElement lr-flow-node
 * @slot - Body content.
 * @slot start - Leading header glyph.
 * @slot header - Replaces the built-in heading row entirely.
 * @slot toolbar - Action row at the block-end edge. Always visible on coarse-pointer/no-hover
 *   devices; pointer-hover and focus-within reveal it elsewhere, and it stays revealed while an
 *   `lr-dropdown`, `lr-popover`, `lr-context-menu` or picker (select, combobox, color picker,
 *   date/time input, export button) opened from it is open (that overlay sits in the browser top
 *   layer, where Chromium and WebKit stop matching `:hover`/`:focus-within` on the node).
 * @csspart base - The row wrapping the input handles, the card, and the output handles. Carries no
 *   card chrome of its own — style the card itself through the `card` part.
 * @csspart card - The bordered, filled node card.
 * @csspart header - The built-in header row (omitted when the `header` slot has content).
 * @csspart icon - The wrapper around the `start` slot.
 * @csspart heading - The heading text. Exposed as a heading only while `heading-level` names a
 *   level.
 * @csspart status - The visible status chip (status is never color-only).
 * @csspart progress - The determinate progress bar.
 * @csspart body - The default-slot body wrapper.
 * @csspart toolbar - The toolbar row wrapper.
 * @csspart handle - Every handle dot (input or output).
 * @csspart handle-input - An input handle dot (also carries the shared `handle` part).
 * @csspart handle-output - An output handle dot (also carries the shared `handle` part).
 * @cssprop [--lr-flow-node-min-inline-size=calc(var(--lr-size-10rem) + var(--lr-size-1rem))] - Minimum card inline size.
 * @cssprop [--lr-flow-node-compact-padding=var(--lr-space-xs)] - `[part="card"]` padding at the
 *   compact density (`size="s"` and below).
 * @cssprop [--lr-flow-node-compact-gap=var(--lr-space-2xs)] - Gap between `[part="card"]`'s rows
 *   at the compact density.
 * @cssprop [--lr-flow-node-compact-header-gap=var(--lr-space-2xs)] - Gap between `[part="header"]`'s
 *   start slot and heading at the compact density.
 * @cssprop [--lr-flow-node-selected-outline-color=var(--lr-color-brand)] - Outline color of the
 *   card while `selected`. The outline stays independent from execution-state border and glow.
 *   Inside `lr-flow-canvas` the canvas's own selection ring replaces it.
 * @cssprop [--lr-flow-node-running-border=var(--lr-color-brand)] - Border color of the card while
 *   `status="running"`. Independent from `--lr-flow-node-selected-outline-color` so a consumer can
 *   retint just one of the two states without the other following along.
 * @cssprop [--lr-flow-node-running-glow=var(--lr-color-brand-quiet)] - Box-shadow color of the
 *   running-state ring around the card, and the pulse keyframes' peak color.
 * @cssprop [--lr-flow-status-color=var(--lr-color-border-strong)] - Status-dot color when no
 *   execution status is set.
 * @cssprop [--lr-flow-status-pending-color=var(--lr-color-border-strong)] - Pending status-dot color.
 * @cssprop [--lr-flow-status-running-color=var(--lr-color-brand)] - Running status-dot color.
 * @cssprop [--lr-flow-status-success-color=var(--lr-color-success)] - Success status-dot color.
 * @cssprop [--lr-flow-status-error-color=var(--lr-color-danger)] - Error status-dot color.
 * @cssprop [--lr-flow-status-denied-color=var(--lr-color-warning)] - Denied status-dot color.
 * @cssprop [--lr-flow-node-progress-track-color=var(--lr-color-border)] - Determinate progress
 *   track color.
 * @cssprop [--lr-flow-node-progress-fill-color=var(--lr-color-brand)] - Determinate progress fill
 *   color, independent from the track and other brand-colored states.
 * @status stable
 * @since 4.0.0
 */
export class LyraFlowNode extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    details: LYRA_DEFAULT_details,
    durationMilliseconds: LYRA_DEFAULT_durationMilliseconds,
    durationSeconds: LYRA_DEFAULT_durationSeconds,
    flowInputHandle: LYRA_DEFAULT_flowInputHandle,
    flowNodeProgressLabel: LYRA_DEFAULT_flowNodeProgressLabel,
    flowOutputHandle: LYRA_DEFAULT_flowOutputHandle,
    flowStatusWithDetail: LYRA_DEFAULT_flowStatusWithDetail,
    flowStatusWithDuration: LYRA_DEFAULT_flowStatusWithDuration,
    map: LYRA_DEFAULT_map,
    open: LYRA_DEFAULT_open,
    popover: LYRA_DEFAULT_popover,
    progress: LYRA_DEFAULT_progress,
    select: LYRA_DEFAULT_select,
    statusDenied: LYRA_DEFAULT_statusDenied,
    statusError: LYRA_DEFAULT_statusError,
    statusPending: LYRA_DEFAULT_statusPending,
    statusRunning: LYRA_DEFAULT_statusRunning,
    statusSuccess: LYRA_DEFAULT_statusSuccess,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** This card's identity inside `lr-flow-canvas`, matched against a `nodes` entry's `id`. It
   *  reflects because the canvas adopts light-DOM children by reading the `node-id` *attribute*. The empty default stays absent from the DOM rather than
   *  serializing as `node-id=""`, which the canvas would have to skip anyway. */
  @property({ attribute: 'node-id', reflect: true, converter: omittedEmptyStringConverter })
  nodeId = '';
  /** Consumer taxonomy forwarded by `lr-flow-canvas` as the reachable `data-node-type` attribute. */
  @property({ attribute: 'data-node-type', reflect: true, converter: omittedEmptyStringConverter })
  flowType = '';
  /** Visible card heading. */
  @property({ converter: declaredDefaultConverter('') }) heading = '';
  /** Semantic level of the visible `heading`. `none` (the default) keeps it plain text, as cards
   *  inside a canvas usually are; `1`-`6` expose it as a heading at that level, for a standalone
   *  card in a document outline. Invalid untyped values resolve to the default `none`. A blank or
   *  whitespace-only `heading` is never exposed as a heading. */
  @property({ attribute: 'heading-level', converter: declaredDefaultConverter('none') }) headingLevel: LyraHeadingLevel = 'none';
  private _status: LyraToolStatus | null = null;
  /** Canonical tool lifecycle status. Invalid runtime/attribute values normalize to null. */
  @property({ reflect: true })
  get status(): LyraToolStatus | null {
    return this._status;
  }
  set status(value: LyraToolStatus | null) {
    const previous = this._status;
    const next = normalizeFlowStatus(value);
    this._status = next;
    if (next !== previous || value !== next) this.requestUpdate('status', previous);
  }
  /** Determinate progress percentage (0-100) shown as `[part="progress"]`; null hides the bar. */
  @property({ converter: blankNumberConverter(null) }) progress: number | null = null;
  /** Text appended to the status line. */
  @property({ attribute: 'status-detail', converter: declaredDefaultConverter('') }) statusDetail = '';
  /** Host-defined state refining `status` (for example `skipped`), painted from
   *  `--lr-flow-status-<variant>-color` with the `status` color as fallback. Only a lowercase key
   *  of 1-64 characters (`a-z`, `0-9`, `-`, starting with a letter) applies; anything else, or no
   *  `status`, renders the built-in status alone. */
  @property({ attribute: 'status-variant', converter: declaredDefaultConverter('') }) statusVariant = '';
  /** Localized name that replaces the built-in status name in the status chip; whitespace-only
   *  text keeps the built-in name. Shown only while `status` is set. */
  @property({ attribute: 'status-label', converter: declaredDefaultConverter('') }) statusLabel = '';
  /** Elapsed run time in milliseconds, formatted into the status line. */
  // numeric-guard-exempt: safeDurationMs() in internal/duration.ts rejects non-finite values and clamps negatives.
  @property({ converter: blankNumberConverter(null), attribute: 'duration-ms' }) durationMs: number | null = null;
  /** Selected state; paints the card's selected ring outside a canvas. */
  @property({ type: Boolean, reflect: true }) selected = false;
  private _size?: LyraSize;
  /** Density on the library's one size ladder, in either spelling — `2xs`/`xs`/`s`/`m`/`l`/`xl`,
   *  or `small`/`medium`/`large`. `s` and the steps below it select the compact density: tighter
   *  card padding and header icon-to-heading gap (the row gap has its own token,
   *  `--lr-flow-node-compact-gap`, and keeps the regular default), for the dense
   *  canvases and palette previews these cards usually render in. `m` and the steps above it keep
   *  the full card padding. Purely a density knob: the border, background and shadow stay, as do
   *  the `selected` and `status="running"` treatments. Opt-in: with no size the card renders at the default density. Unsupported values normalize to the omitted state and remove the
   *  attribute. */
  @property({ reflect: true, converter: optionalSizeConverter })
  get size(): LyraSize | undefined {
    return this._size;
  }
  set size(next: LyraSize | undefined) {
    writeOptionalSize(this, this._size, next, (size) => {
      this._size = size;
    });
  }
  private readonly inputsSnapshot = new SnapshotProperty<readonly FlowHandle[]>(DEFAULT_FLOW_INPUTS, normalizeHandles);
  /** Frozen snapshot of at most the first 10,000 input handles. Assign a new array to update. */
  @property({ attribute: false })
  get inputs(): readonly FlowHandle[] {
    return this.inputsSnapshot.read();
  }
  set inputs(value: readonly FlowHandle[]) {
    this.inputsSnapshot.assign(this, 'inputs', value);
  }

  private readonly outputsSnapshot = new SnapshotProperty<readonly FlowHandle[]>(DEFAULT_FLOW_OUTPUTS, normalizeHandles);
  /** Frozen snapshot of at most the first 10,000 output handles. Assign a new array to update. */
  @property({ attribute: false })
  get outputs(): readonly FlowHandle[] {
    return this.outputsSnapshot.read();
  }
  set outputs(value: readonly FlowHandle[]) {
    this.outputsSnapshot.assign(this, 'outputs', value);
  }
  /** Additive: which physical edge handles render on, mirroring the canvas's own `orientation` when
   *  this card is canvas-adopted; a standalone card defaults to `"horizontal"`.
   * @default 'horizontal' */
  @property({ reflect: true, converter: horizontalOrientationConverter })
  orientation: LyraOrientation = 'horizontal';

  private readonly slotPresence = new SlotPresenceController(this);
  @state() private pulsesRing = false;
  /** Keeps the hover/focus-revealed toolbar visible while a menu opened from it is open. */
  private readonly toolbarOverlay = new SlottedOverlayController(this, () =>
    this.renderRoot?.querySelector<HTMLSlotElement>('slot[name="toolbar"]')
  );
  private browserStateSeeded = false;
  private stopMotionWatch?: () => void;

  private syncMotionWatch(): void {
    if (this.isConnected && this.status === 'running') {
      this.stopMotionWatch ??= observeReducedMotion(this, () => this.requestUpdate());
    } else {
      this.stopMotionWatch?.();
      this.stopMotionWatch = undefined;
    }
  }

  private shouldPulseRing(): boolean {
    const ownerWindow = this.ownerDocument?.defaultView;
    return this.status === 'running' && !!ownerWindow && !prefersReducedMotion(this);
  }

  private sampleBrowserState(): void {
    this.pulsesRing = this.shouldPulseRing();
    this.browserStateSeeded = true;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.syncMotionWatch();
    if (this.hasUpdated) {
      // A reconnect may follow detached light-DOM mutation or adoption into an owner whose motion
      // preference differs, without any reactive property changing to schedule willUpdate().
      this.sampleBrowserState();
    } else {
      // A server renderer cannot inspect light DOM or a motion preference. During hydration defer
      // both browser-only answers until the first server-equivalent render has completed.
      this.seedFirstRenderState(() => this.sampleBrowserState());
    }
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.syncMotionWatch();
    // On a browser-only mount connectedCallback() seeds synchronously, so resample here to include
    // same-task property/child writes made after connection but before the first render. A
    // hydrating mount leaves this false until its server-equivalent first update has completed.
    if (this.hasUpdated || this.browserStateSeeded) this.sampleBrowserState();
  }

  override disconnectedCallback(): void {
    this.stopMotionWatch?.();
    this.stopMotionWatch = undefined;
    super.disconnectedCallback();
  }

  /** `progress` normalized to a finite `[0, 100]` percentage, or `null` -- `null`/`undefined` and a
   *  non-finite raw value (e.g. a stray `NaN` push from a decoration) both mean "no determinate
   *  progress bar," matching this property's own "omitted from render entirely when unset"
   *  contract, rather than rendering a bar at a literal `NaN%` inline-size. A finite out-of-range
   *  value clamps into `[0, 100]` instead of over/under-filling the bar -- same shape as
   *  `tool-call-chip`'s/`thinking-panel`'s own `safeDurationMs` getter. */
  private get safeProgress(): number | null {
    return this.progress != null && Number.isFinite(this.progress) ? finiteRange(this.progress, 0, 0, 100) : null;
  }

  private builtInStatusName(): string {
    switch (this.status) {
      case 'pending':
        return this.localize('statusPending');
      case 'running':
        return this.localize('statusRunning');
      case 'success':
        return this.localize('statusSuccess');
      case 'error':
        return this.localize('statusError');
      case 'denied':
        return this.localize('statusDenied');
      default:
        return '';
    }
  }

  private handleTemplate(kind: 'input' | 'output', handle: FlowHandle): TemplateResult {
    const label =
      handle.label ??
      this.localize(kind === 'input' ? 'flowInputHandle' : 'flowOutputHandle', undefined, { id: handle.id });
    return html`<span
      part="handle handle-${kind}"
      class="handle"
      data-handle-id=${handle.id}
      data-handle-kind=${kind}
      aria-hidden="true"
      title=${label}
    ></span>`;
  }

  private progressName(): string {
    const name = normalizeLabel(this.heading);
    return name === undefined
      ? this.localize('progress')
      : this.localize('flowNodeProgressLabel', undefined, { label: name });
  }

  override render(): TemplateResult {
    const clampedProgress = this.safeProgress;
    // A removed `heading-level` attribute arrives as null; it restores the plain-text default
    // rather than falling through to the invalid-value level.
    // A blank heading renders no heading semantics: an empty role="heading" names nothing.
    const hasHeading = normalizeLabel(this.heading) !== undefined;
    const headingLevel = hasHeading ? resolveHeadingLevel(this.headingLevel, 'none') : undefined;
    return html`<div part="base">
      <div class="handles handles-input" ?hidden=${this.inputs.length === 0}>${this.inputs.map((h) => this.handleTemplate('input', h))}</div>
      <div part="card" class="card" ?data-pulse=${this.pulsesRing}>
        <slot name="header"></slot>
        <div part="header" ?hidden=${this.slotPresence.hasResolved('header') || (!hasHeading && !this.slotPresence.has('start'))}>
          <slot name="start" part="icon"></slot>
          <span
            part="heading"
            role=${headingLevel ? 'heading' : nothing}
            aria-level=${headingLevel ?? nothing}
          >${bdi(this.heading)}</span>
        </div>
        ${this.status
          ? html`<div
              part="status"
              data-status=${this.status}
              data-status-variant=${normalizeFlowStatusVariant(this.statusVariant) ?? nothing}
              style=${styleMap(flowStatusVariantPaint(this.statusVariant))}
            >
              <span class="status-dot"></span>${this.statusText()}
            </div>`
          : nothing}
        ${clampedProgress != null
          ? html`<div
              part="progress"
              role="progressbar"
              aria-label=${this.progressName()}
              aria-valuemin="0"
              aria-valuemax="100"
              aria-valuenow=${clampedProgress}
            >
              <div class="progress-fill" style=${styleMap({ 'inline-size': `${clampedProgress}%` })}></div>
            </div>`
          : nothing}
        <div part="body" ?hidden=${!this.slotPresence.has()}>
          <slot></slot>
        </div>
        <div
          part="toolbar"
          ?hidden=${!this.slotPresence.has('toolbar')}
          ?data-menu-open=${this.toolbarOverlay.open}
        >
          <slot name="toolbar"></slot>
        </div>
      </div>
      <div class="handles handles-output" ?hidden=${this.outputs.length === 0}>${this.outputs.map((h) => this.handleTemplate('output', h))}</div>
    </div>`;
  }

  /** The displayed duration only; a negative value clamps to 0 and an unset or non-finite one
   *  renders nothing. */
  private formattedDuration(): string {
    const durationMs = safeDurationMs(this.durationMs);
    return durationMs == null ? '' : formatShortDuration(this.localize.bind(this), this.effectiveLocale, durationMs);
  }

  private statusText(): string {
    const label = normalizeFlowStatusLabel(this.statusLabel) ?? this.builtInStatusName();
    const duration = this.formattedDuration();
    const withDuration = duration
      ? this.localize('flowStatusWithDuration', undefined, {
          status: label,
          duration,
        })
      : label;
    return this.statusDetail
      ? this.localize('flowStatusWithDetail', undefined, {
          status: withDuration,
          detail: this.statusDetail,
        })
      : withDuration;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-flow-node': LyraFlowNode;
  }
}
