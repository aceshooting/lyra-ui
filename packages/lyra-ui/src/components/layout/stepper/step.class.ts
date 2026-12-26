import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { checkIcon, spinnerIcon } from '../../../internal/icons.js';
import { declaredDefaultConverter, literalSetConverter } from '../../../internal/converters.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { observeReducedMotion } from '../../../internal/motion-observer.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import type { LyraVariant } from '../../../internal/variants.js';
import { LYRA_VARIANT_VALUES } from '../../../internal/variant-values.js';
import { stepStyles } from './step.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_stepperStateDisabled, LYRA_DEFAULT_stepperStateLoading, LYRA_DEFAULT_stepperStateLocked, LYRA_DEFAULT_stepperStatePending } from '../../../internal/default-strings/layout.generated.js';
import { LYRA_DEFAULT_stepperStateCompleted } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** The stepper-owned state a step renders. */
interface StepOwnerView {
  readonly position: number;
  readonly clickable: boolean;
  readonly locked: boolean;
  readonly vertical: boolean;
  readonly first: boolean;
  readonly last: boolean;
  readonly tabStop: boolean;
  readonly connectorStartVariant?: LyraVariant;
}

/** What the server renders: it sees no owning stepper. */
const SERVER_OWNER_VIEW: StepOwnerView = Object.freeze({
  position: 0,
  clickable: false,
  locked: false,
  vertical: false,
  first: false,
  last: false,
  tabStop: false,
});

/** Attention animation drawn on a step's marker. */
export type LyraStepAttention = 'none' | 'pulse' | 'bounce';

/** An unsupported or removed `variant`/`attention` attribute falls back to the declared default. */
const STEP_VARIANT = literalSetConverter<LyraVariant>(LYRA_VARIANT_VALUES, 'brand');
const STEP_ATTENTION = literalSetConverter<LyraStepAttention>(['none', 'pulse', 'bounce'], 'none');

/** The custom states the step publishes itself; `customStates` cannot add or remove them. */
const OWN_STATES: ReadonlySet<string> = new Set(['active', 'completed', 'loading', 'disabled', 'locked', 'clickable']);
/** A CSS identifier, as `:state()` requires (no leading digit, or digit after a single hyphen). */
const STATE_NAME = /^(?:--|-?[A-Za-z_\u00A0-\uFFFF])[\w\u00A0-\uFFFF-]*$/;
const MAX_CUSTOM_STATES = 32;
const MAX_STATE_NAME_UNITS = 64;

/** The distinct, valid author state names in a space-separated list, in their first order. */
function authorStateNames(value: unknown): string[] {
  if (typeof value !== 'string') return [];
  const names: string[] = [];
  for (const token of value.split(/\s+/)) {
    if (names.length >= MAX_CUSTOM_STATES) break;
    if (!token || token.length > MAX_STATE_NAME_UNITS || OWN_STATES.has(token) || !STATE_NAME.test(token)) continue;
    if (!names.includes(token)) names.push(token);
  }
  return names;
}

/**
 * `<lr-step>` — one stage inside a child-driven `<lr-stepper>`: its position marker, label,
 * optional description and completion status. Mirrors `wa-step`.
 *
 * The owning stepper numbers the step, marks the current one, locks the steps a `linear` stepper
 * cannot reach yet and, when it is `clickable`, turns the marker and content into a real button.
 * Outside a stepper the element still renders, as a plain list item.
 *
 * `name` identifies the step to the stepper's `active` property, `goTo()` and its events.
 * `completed` shows a check mark in place of the number; `loading` shows a spinner and sets
 * `aria-busy`; `disabled` makes the step unreachable. `variant` colors the marker (a cosmetic
 * cue only: pair a failed or flagged step with an `icon` and a clear label). `attention`
 * (`pulse` or `bounce`) animates the marker to draw the eye. Both the attention animation
 * and spinner stop when the application scope or system requests reduced motion.
 *
 * `custom-states` names extra states of the author's own (for example `custom-states="error"` on a
 * step whose server check failed); each one is published as a CSS custom state, so
 * `lr-step:state(error)::part(marker)` styles it without a wrapper class. These names are a
 * styling hook only: they change neither the status text nor the stepper's behavior, so pair a
 * meaningful state with a visible label, `variant` or `icon`.
 *
 * Every state also reaches assistive technology as visually hidden status text (completed,
 * loading, unavailable, locked, not started), localized through the standard string table, and
 * the current step carries `aria-current="step"` on the element that takes focus.
 *
 * @customElement lr-step
 * @slot - The step's label.
 * @slot description - Optional text shown under the label.
 * @slot icon - An element that replaces the step number, check mark or spinner.
 * @csspart step - The outer wrapper.
 * @csspart connector - The line joining this step to its neighbours. Each step draws the half
 *   leading in and the half leading out; both carry this part name.
 * @csspart button - The `<button>` wrapping the marker and content, rendered only while the
 *   owning stepper is `clickable`; otherwise the same wrapper is a plain non-focusable element.
 * @csspart marker - The round marker showing the number, check mark, spinner or `icon` slot.
 * @csspart spinner - The spinner shown inside the marker while `loading`.
 * @csspart content - The wrapper around the label, status text and description.
 * @csspart label - The label.
 * @csspart status - Visually hidden text telling assistive technology whether the step is
 *   completed, loading, unavailable, locked or not started.
 * @csspart description - The description.
 * @cssstate active - The owning stepper's current step.
 * @cssstate completed - Mirrors `completed`.
 * @cssstate loading - Mirrors `loading`.
 * @cssstate disabled - Mirrors `disabled`.
 * @cssstate locked - A `linear` stepper cannot reach this step yet.
 * @cssstate clickable - The owning stepper is `clickable`, so the step is a button.
 * @cssprop [--lr-step-pulse-color] - Color of the marker pulse drawn by `attention="pulse"`;
 *   defaults to the step's variant color. Wins over legacy `--pulse-color`.
 * @cssprop [--pulse-color] - Compatibility fallback alias of `--lr-step-pulse-color`.
 * @cssprop [--lr-stepper-marker-size=var(--lr-size-2rem)] - Diameter of the marker. Set on the
 *   stepper or an ancestor.
 * @cssprop [--lr-stepper-connector-color=var(--lr-color-neutral-fill-normal)] - Color of the line
 *   after a step that is not completed.
 * @cssprop [--lr-stepper-connector-active-color] - Color of the line after a completed step;
 *   unset, it follows the completed step's variant.
 * @cssprop [--lr-stepper-connector-width=var(--lr-border-width-medium)] - Thickness of the line.
 * @cssprop [--lr-stepper-connector-gap=var(--lr-size-0-35em)] - Gap between the marker edge and
 *   the line on both sides.
 * @cssprop [--lr-stepper-step-gap=var(--lr-space-m)] - Block spacing between steps while the
 *   stepper is laid out vertically.
 * @cssprop [--lr-stepper-hover-bg] - Background of a hovered, enabled clickable step.
 * @cssprop [--lr-stepper-hover-color=var(--lr-color-text)] - Text color of a hovered, enabled
 *   clickable step.
 * @cssprop [--lr-stepper-active-bg] - Background of a pressed, enabled clickable step.
 * @cssprop [--lr-stepper-active-color=var(--lr-color-text)] - Text color of a pressed, enabled
 *   clickable step.
 * @status experimental
 * @since 32.1.0
 */
export class LyraStep extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    stepperStateCompleted: LYRA_DEFAULT_stepperStateCompleted,
    stepperStateDisabled: LYRA_DEFAULT_stepperStateDisabled,
    stepperStateLoading: LYRA_DEFAULT_stepperStateLoading,
    stepperStateLocked: LYRA_DEFAULT_stepperStateLocked,
    stepperStatePending: LYRA_DEFAULT_stepperStatePending,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, stepStyles];

  private readonly slots = new SlotPresenceController(this);
  private readonly stepInternals = attachInternalsSafely(this);

  /** Identifies the step. Matched against the stepper's `active` property and reported in its
   *  events. Removing the attribute restores the empty default. */
  @property({ reflect: true, converter: declaredDefaultConverter('') }) name = '';

  /** Marks the step done: a check mark replaces the number. */
  @property({ type: Boolean, reflect: true }) completed = false;

  /** Shows a spinner in place of the number, for example while an asynchronous transition runs.
   *  Sets `aria-busy` on the step. */
  @property({ type: Boolean, reflect: true }) loading = false;

  /** Makes the step unreachable: it cannot be clicked or targeted by `next()`/`goTo()`, and it
   *  renders as a disabled button while the stepper is `clickable`. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Semantic color of the marker. An upcoming `brand` step keeps a neutral outline so a default
   *  stepper reads quietly. An unsupported value, from markup or script, resolves to `brand`.
   *  @default 'brand' */
  @property({ reflect: true, converter: STEP_VARIANT })
  get variant(): LyraVariant {
    return this._variant;
  }
  set variant(next: LyraVariant) {
    const normalized = STEP_VARIANT.normalizeReflected(this, 'variant', next);
    const old = this._variant;
    if (old === normalized) return;
    this._variant = normalized;
    this.requestUpdate('variant', old);
  }
  private _variant: LyraVariant = 'brand';

  /** Animates the marker (`pulse` or `bounce`) to draw attention to it, for example the step the
   *  user should do next. Both respect the scoped and system reduced-motion preferences. An
   *  unsupported value, from markup or script, resolves to `none`.
   *  @default 'none' */
  @property({ reflect: true, converter: STEP_ATTENTION })
  get attention(): LyraStepAttention {
    return this._attention;
  }
  set attention(next: LyraStepAttention) {
    const normalized = STEP_ATTENTION.normalizeReflected(this, 'attention', next);
    const old = this._attention;
    if (old === normalized) return;
    this._attention = normalized;
    this.requestUpdate('attention', old);
  }
  private _attention: LyraStepAttention = 'none';

  /** Space-separated names of author-defined states, each published as a CSS custom state
   *  (`custom-states="error retried"` matches `lr-step:state(error)` and `lr-step:state(retried)`).
   *  Names must be CSS identifiers; names the step publishes itself (`active`, `completed`,
   *  `loading`, `disabled`, `locked`, `clickable`) are ignored, as are duplicates, names over 64
   *  characters and any after the 32nd. A styling hook only: the status text and the stepper's
   *  behavior do not change. Removing the attribute restores the empty default. */
  @property({ attribute: 'custom-states', converter: declaredDefaultConverter('') }) customStates = '';

  /** Server rendering only: set it when a `description` is slotted so the server markup includes
   *  it before hydration. */
  @property({ type: Boolean, attribute: 'with-description' }) withDescription = false;

  /** Draws the step as the stepper's current step. The owning stepper keeps it in sync with its
   *  own `active`; set it yourself only for server rendering. */
  @property({ type: Boolean, reflect: true }) active = false;

  /** @internal The 1-based position, set by the owning stepper. */
  @state() position = 0;
  /** @internal Set by the owning stepper to match its `clickable`. */
  @state() clickable = false;
  /** @internal Set by a `linear` stepper for every step that cannot be reached yet. */
  @state() locked = false;
  /** @internal Set by the owning stepper while the steps stack vertically. */
  @state() vertical = false;
  /** @internal True for the first step; it draws no leading connector. */
  @state() first = false;
  /** @internal True for the last step; it draws no trailing connector. */
  @state() last = false;
  /** @internal Whether this step is the single tab stop of a clickable stepper. */
  @state() tabStop = false;
  /** @internal The variant of the completed step before this one, so the leading half connector
   *  matches the trailing half of its neighbour. Unset when that step is not completed. */
  @state() connectorStartVariant?: LyraVariant;

  private publishedStates: readonly string[] = [];
  private stopMotionWatch?: () => void;

  private syncMotionWatch(): void {
    if (!this.isConnected || (!this.loading && this.attention !== 'pulse' && this.attention !== 'bounce')) {
      this.stopMotionWatch?.();
      this.stopMotionWatch = undefined;
      this.removeAttribute('data-step-reduced-motion');
      return;
    }
    if (this.stopMotionWatch) return;
    this.toggleAttribute('data-step-reduced-motion', prefersReducedMotion(this));
    this.stopMotionWatch = observeReducedMotion(this, reduced => {
      this.toggleAttribute('data-step-reduced-motion', reduced);
    });
  }

  constructor() {
    super();
    // An accessor has no field initializer, so the documented defaults are reflected from here.
    this.requestUpdate('variant', undefined);
    this.requestUpdate('attention', undefined);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this.hasAttribute('role')) this.setAttribute('role', 'listitem');
    this.syncMotionWatch();
  }

  override disconnectedCallback(): void {
    this.stopMotionWatch?.();
    this.stopMotionWatch = undefined;
    super.disconnectedCallback();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('loading') || changed.has('attention')) this.syncMotionWatch();
    if (changed.has('loading')) this.setAttribute('aria-busy', this.loading ? 'true' : 'false');
    setCustomState(this.stepInternals, 'active', this.active);
    setCustomState(this.stepInternals, 'completed', this.completed);
    setCustomState(this.stepInternals, 'loading', this.loading);
    setCustomState(this.stepInternals, 'disabled', this.disabled);
    setCustomState(this.stepInternals, 'locked', this.locked);
    setCustomState(this.stepInternals, 'clickable', this.clickable);
    if (changed.has('customStates')) {
      const next = authorStateNames(this.customStates);
      for (const name of this.publishedStates) if (!next.includes(name)) setCustomState(this.stepInternals, name, false);
      for (const name of next) setCustomState(this.stepInternals, name, true);
      this.publishedStates = next;
    }
    if (changed.has('active') || changed.has('clickable')) {
      // aria-current belongs on whichever element takes focus: the inner button while clickable,
      // the list item otherwise.
      if (this.active && !this.clickable) this.setAttribute('aria-current', 'step');
      else this.removeAttribute('aria-current');
    }
  }

  /** Focuses the step's button when the stepper is `clickable`. A call before the first render is
   *  applied once the step has rendered. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    const button = this.renderRoot?.querySelector<HTMLElement>('[part="button"]');
    if (button) button.focus(options);
    else super.focus(options);
  }

  /** Removes focus from the step's button, or from the step itself. */
  override blur(): void {
    const focused = shadowFocusTarget(this) as HTMLElement | null;
    if (focused) focused.blur();
    else super.blur();
  }

  /** The owning stepper's projected state, except during a hydrating first render: the stepper can
   *  project before this step hydrates, and that render must reproduce the stepper-less server
   *  markup. The corrective render right after hydration paints the projection. */
  private ownerView(): StepOwnerView {
    if (this.renderSlotPresence(false)) return SERVER_OWNER_VIEW;
    return this;
  }

  private statusText(owner: StepOwnerView): string {
    if (this.completed) return this.localize('stepperStateCompleted');
    if (this.loading) return this.localize('stepperStateLoading');
    if (this.disabled) return this.localize('stepperStateDisabled');
    if (owner.locked) return this.localize('stepperStateLocked');
    if (this.active) return '';
    return this.localize('stepperStatePending');
  }

  private markerContent(owner: StepOwnerView): TemplateResult | string | typeof nothing {
    if (this.loading) return html`<span part="spinner" class="spinner" aria-hidden="true">${spinnerIcon()}</span>`;
    if (this.completed) return html`<span class="check" aria-hidden="true">${checkIcon()}</span>`;
    return owner.position > 0 ? getNumberFormat(this.effectiveLocale).format(owner.position) : nothing;
  }

  override render(): TemplateResult {
    const owner = this.ownerView();
    const hasDescription = this.withDescription || this.slots.has('description');
    // Bound flush throughout: under an inherited white-space: pre* the template's own line breaks
    // would render and push the marker off the connectors.
    const body = html`<span part="marker" class="marker" data-attention=${this.attention}
      ><slot name="icon">${this.markerContent(owner)}</slot></span
      ><span part="content" class="content"
        ><span part="label" class="label"><slot></slot></span
        ><span part="status" class="visually-hidden">${this.statusText(owner)}</span
        ><span part="description" class="description" ?hidden=${!hasDescription}
          ><slot name="description"></slot></span
      ></span>`;
    return html`<div
        part="step"
        class="step"
        ?data-active=${this.active}
        ?data-completed=${this.completed}
        ?data-locked=${owner.locked}
        ?data-disabled=${this.disabled}
        ?data-vertical=${owner.vertical}
        ?data-first=${owner.first}
        ?data-last=${owner.last}
      ><span
          part="connector"
          class="connector connector-start"
          data-variant=${owner.connectorStartVariant ?? nothing}
        ></span
        ><span part="connector" class="connector connector-end"></span
        >${owner.clickable
          ? html`<button
              part="button"
              class="body"
              type="button"
              tabindex=${owner.tabStop ? '0' : '-1'}
              ?disabled=${this.disabled || owner.locked}
              aria-current=${this.active ? 'step' : nothing}
            >${body}</button>`
          : html`<div class="body">${body}</div>`}</div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-step': LyraStep;
  }
}
