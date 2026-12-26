import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { fitIcon, lockClosedIcon, lockOpenIcon, minusIcon, plusIcon } from '../../../internal/icons.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { frameConverter, type LyraFrame } from '../../../internal/variants.js';
import { verticalOrientationConverter, type LyraOrientation } from '../../../internal/shared-unions.js';
import type { FlowStructureSnapshot } from '../../../internal/flow-types.js';
import { FlowCanvasCompanionController } from '../../../internal/flow-companion-controller.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { styles } from './flow-controls.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_flowControlsLabel, LYRA_DEFAULT_flowLockCanvas, LYRA_DEFAULT_zoomToFit } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_zoomIn, LYRA_DEFAULT_zoomOut } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

interface FlowCanvasLike extends HTMLElement {
  registerCompanion(cb: (snapshot: FlowStructureSnapshot) => void): () => void;
  zoomIn(): void;
  zoomOut(): void;
  fit(options?: { padding?: number }): void;
  readonly: boolean;
}

export interface LyraFlowControlsEventMap {
  'lr-readonly-change': CustomEvent<Readonly<{ readonly: boolean }>>;
}

function isFlowCanvasLike(element: HTMLElement): element is FlowCanvasLike {
  const candidate = element as Partial<FlowCanvasLike>;
  return (
    typeof candidate.registerCompanion === 'function' &&
    typeof candidate.zoomIn === 'function' &&
    typeof candidate.zoomOut === 'function' &&
    typeof candidate.fit === 'function' &&
    typeof candidate.readonly === 'boolean'
  );
}

/**
 * `<lr-flow-controls>` — the canvas's button cluster: zoom in/out, fit, and interaction lock, so
 * every flow surface ships the same affordances without hosts rebuilding them. Manipulates only
 * view state, never `nodes`/`edges` — no editing commands live here. Zoom-button availability comes
 * from the canvas companion snapshot's finite, sorted effective bounds, never its raw public bound
 * inputs.
 *
 * @customElement lr-flow-controls
 * @slot - Extra host buttons appended to the cluster. A slotted `<button>` picks up the same
 *   treatment as the built-in controls through a `::slotted(button)` rule — the shared
 *   `--lr-icon-button-size` hit-area floor, the chrome-less transparent box, and the same
 *   hover/press/disabled/focus-visible affordances. Only the slotted element itself is styled, not
 *   the consumer's markup inside it.
 * @csspart base - The `role="group"` wrapper. Drops its floating-surface chrome (border,
 *   background, shadow, padding, radius) under `frame="plain"`.
 * @csspart zoom-in - Zoom-in button.
 * @csspart zoom-out - Zoom-out button.
 * @csspart fit - Zoom-to-fit button.
 * @csspart lock - Lock/unlock toggle button (omitted when `without-lock` is set).
 * @event lr-readonly-change - `detail: { readonly }`. The lock button changed the canvas's
 *   `readonly`; bubbles through a canvas this cluster is slotted into.
 * @cssprop [--lr-flow-controls-lock-active-color=var(--lr-color-brand)] - Pressed lock-button
 *   foreground. A resting `--lr-icon-button-color` does not replace it; the hover and pressed
 *   color overrides still apply.
 * @cssprop [--lr-icon-button-bg=transparent] - Control background in the resting state.
 * @cssprop --lr-flow-controls-hover-bg - Hover background for enabled built-in and slotted buttons.
 * @cssprop --lr-flow-controls-active-bg - Pressed background for enabled built-in and slotted buttons.
 * @cssprop [--lr-icon-button-border=0] - Control border in the resting state.
 * @cssprop [--lr-icon-button-color=var(--lr-color-text)] - Control foreground color in the resting state.
 * @cssprop [--lr-icon-button-radius=var(--lr-radius)] - Control corner radius.
 * @cssprop --lr-icon-button-hover-bg - Hover background of the built-in controls.
 * @cssprop --lr-icon-button-active-bg - Pressed background of the built-in controls.
 * @cssprop --lr-icon-button-hover-border - Hover border of the built-in controls.
 * @cssprop --lr-icon-button-active-border - Pressed border of the built-in controls.
 * @cssprop --lr-icon-button-hover-color - Hover foreground of the built-in controls.
 * @cssprop --lr-icon-button-active-color - Pressed foreground of the built-in controls.
 * @status stable
 * @since 4.0.0
 */
export class LyraFlowControls extends LyraElement<LyraFlowControlsEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    flowControlsLabel: LYRA_DEFAULT_flowControlsLabel,
    flowLockCanvas: LYRA_DEFAULT_flowLockCanvas,
    zoomIn: LYRA_DEFAULT_zoomIn,
    zoomOut: LYRA_DEFAULT_zoomOut,
    zoomToFit: LYRA_DEFAULT_zoomToFit,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Id of the `lr-flow-canvas` this cluster drives. Empty (the default) resolves to the nearest
   *  ancestor canvas -- the slotted-into-a-corner-slot case. Changing it at runtime re-resolves and
   *  re-subscribes; a target that mounts later is picked up too. */
  @property() for = '';
  /** Accessible name of the control group when the host has no aria-label. */
  @property() label = '';
  private _orientation: LyraOrientation = 'vertical';
  /** Layout axis of the button cluster. */
  @property({ reflect: true, converter: verticalOrientationConverter })
  get orientation(): LyraOrientation {
    return this._orientation;
  }
  set orientation(value: LyraOrientation) {
    const normalized = verticalOrientationConverter.normalizeReflected(this, 'orientation', value);
    const previous = this._orientation;
    if (previous === normalized) return;
    this._orientation = normalized;
    this.requestUpdate('orientation', previous);
  }
  /** Omits the lock/unlock toggle button entirely, for canvases that never expose an interaction
   *  lock. */
  @property({ type: Boolean, attribute: 'without-lock' }) withoutLock = false;

  private _frame: LyraFrame = 'card';
  /** Container treatment, in the shared `LyraFrame` vocabulary. `'card'` (the default) keeps the
   *  bordered, filled, shadowed floating cluster. `'plain'` removes the border, background, shadow,
   *  padding and corner radius, so a cluster placed in a host toolbar or panel that already draws
   *  its own surface doesn't double the frame. The buttons keep their shared minimum hit area and
   *  their own hover/focus affordances either way. */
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

  @state() private atMinZoom = false;
  @state() private atMaxZoom = false;
  @state() private canvasReadonly = false;
  private canvasEl?: FlowCanvasLike;
  private unsubscribe?: () => void;
  private readonly companionController = new FlowCanvasCompanionController<FlowCanvasLike>(
    this,
    isFlowCanvasLike,
    (next) => this.attachCanvas(next),
  );
  /** A host `aria-describedby` cannot cross the shadow boundary; project it onto the group. */
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot?.querySelector<HTMLElement>('[part~="base"]') ?? null,
  );

  constructor() {
    super();
    // A zoom button that disables at its limit, or every viewport button once the canvas locks,
    // hands focus to the next available control in the cluster.
    repairControlFocusOnUpdate(this);
  }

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
    this.hostDescription.adopted();
    this.companionController.adopt();
  }

  // Compares against the `for` the controller last resolved rather than gating on `hasUpdated`: a
  // `for` written after connection but before the first update is a real retarget too. Runs from
  // `willUpdate()`, not `updated()`, so the reset lands in the render this same cycle produces.
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('for')) this.companionController.syncTargetId();
  }

  /** The resolved canvas only while it is not locked. The companion snapshot that disables these
   *  buttons arrives a frame later, so each viewport action re-reads the live lock first. */
  private unlockedCanvas(): FlowCanvasLike | undefined {
    const canvas = this.canvasEl;
    if (!canvas || this.canvasReadonly) return undefined;
    try {
      return canvas.readonly === false ? canvas : undefined;
    } catch {
      return undefined;
    }
  }

  private attachCanvas(canvas: FlowCanvasLike | null): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.atMinZoom = this.atMaxZoom = false;
    this.canvasReadonly = false;
    this.canvasEl = canvas ?? undefined;
    this.requestUpdate();
    if (!canvas) return;
    this.canvasReadonly = canvas.readonly;
    this.unsubscribe = canvas.registerCompanion(({ viewport, locked }) => {
      if (!this.isConnected || this.canvasEl !== canvas) return;
      this.atMinZoom = viewport.zoom <= viewport.minZoom;
      this.atMaxZoom = viewport.zoom >= viewport.maxZoom;
      this.canvasReadonly = locked;
    });
  }

  private toggleLock = (): void => {
    const canvas = this.canvasEl;
    if (!canvas) return;
    const nextReadonly = !canvas.readonly;
    canvas.readonly = nextReadonly;
    this.emit('lr-readonly-change', Object.freeze({ readonly: nextReadonly }));
    // The authoritative snapshot follows on the canvas's next coalesced frame. Reflect the
    // canvas's state now so aria-pressed never lags a click by a frame, including a listener that
    // reverted the lock; a listener that retargeted this cluster already reset it.
    if (this.canvasEl === canvas) this.canvasReadonly = canvas.readonly;
  };

  override render(): TemplateResult {
    const disabled = !this.canvasEl;
    return html`<div
      part="base"
      role="group"
      aria-label=${hostAriaLabel(this) === '' ? '' : resolveAccessibleName(this, this.label, this.localize('flowControlsLabel'))}
    >
      <button
        part="zoom-in"
        type="button"
        ?disabled=${disabled || this.canvasReadonly || this.atMaxZoom}
        aria-label=${this.localize('zoomIn')}
        title=${this.localize('zoomIn')}
        @click=${() => this.unlockedCanvas()?.zoomIn()}
      >${plusIcon()}</button>
      <button
        part="zoom-out"
        type="button"
        ?disabled=${disabled || this.canvasReadonly || this.atMinZoom}
        aria-label=${this.localize('zoomOut')}
        title=${this.localize('zoomOut')}
        @click=${() => this.unlockedCanvas()?.zoomOut()}
      >${minusIcon()}</button>
      <button
        part="fit"
        type="button"
        ?disabled=${disabled || this.canvasReadonly}
        aria-label=${this.localize('zoomToFit')}
        title=${this.localize('zoomToFit')}
        @click=${() => this.unlockedCanvas()?.fit()}
      >${fitIcon()}</button>
      ${this.withoutLock
        ? nothing
        : html`<button
            part="lock"
            type="button"
            ?disabled=${disabled}
            aria-pressed=${this.canvasReadonly ? 'true' : 'false'}
            aria-label=${this.localize('flowLockCanvas')}
            title=${this.localize('flowLockCanvas')}
            @click=${this.toggleLock}
          >${this.canvasReadonly ? lockClosedIcon() : lockOpenIcon()}</button>`}
      <slot></slot>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-flow-controls': LyraFlowControls;
  }
}
