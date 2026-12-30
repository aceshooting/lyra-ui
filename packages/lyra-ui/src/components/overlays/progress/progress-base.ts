import { nothing, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { AccessibleTextController } from '../../../internal/accessible-text-controller.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { variantConverter, type LyraVariant } from '../../../internal/variants.js';
import {
  formatProgressPercent,
  progressPercent,
  progressSafeMax,
  progressSafeValue,
  resolveProgressLabel,
} from './progress-shared.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';

/** The library's one semantic-tone vocabulary. */
export type LyraProgressVariant = LyraVariant;

const PROGRESS_VARIANT = variantConverter('brand');

/** Properties whose changes leave the slotted label's content and exposure as they were, so the
 *  label observer can keep its binding across the frequent value ticks of a running task. */
const LABEL_NEUTRAL_PROPERTIES: ReadonlySet<PropertyKey> = new Set([
  'value', 'max', 'variant', 'size', 'label', 'hostAriaLabel',
]);

/** State and label plumbing the bar and the ring share, so they cannot disagree about the same numbers. */
export abstract class LyraProgressBase extends LyraElement {
  /** Current progress, clamped to `0` through `max`. Reflects to the `value` attribute. */
  // numeric-guard-exempt: normalized by progressSafeValue() in ./progress-shared.ts, which is where this component's finiteRange() guard now lives
  @property({ converter: blankNumberConverter(0), reflect: true }) value = 0;
  /** Value at which progress is complete. Non-positive or non-finite values fall back to `100`. */
  // numeric-guard-exempt: normalized by progressSafeMax() in ./progress-shared.ts, which is where this component's finiteRange() guard now lives
  @property({ converter: blankNumberConverter(100) }) max = 100;
  /** Shows an indeterminate busy state instead of a measured value. Reflects to the `indeterminate` attribute. */
  @property({ type: Boolean, reflect: true }) indeterminate = false;
  /** Semantic palette, read from the library's shared semantic-tone vocabulary. Recolors the
   *  indicator via the variant's loud fill from the shared semantic grid. */
  @property({ reflect: true, converter: PROGRESS_VARIANT })
  variant: LyraProgressVariant = 'brand';
  /** Shows the locale-formatted percentage while determinate: in the label row on the bar, as the
   *  default slot's fallback content on the ring. */
  @property({ type: Boolean, attribute: 'with-value' }) withValue = false;
  /** Mapped accessible-name property. */
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /** The host `aria-label`: names the progressbar ahead of every other source, by presence, so an
   *  explicitly empty value stays empty. */
  @property({ attribute: 'aria-label' }) protected hostAriaLabel: string | null = null;
  // Assigned nodes do not exist in Lit's server DOM, so the text is cached once the browser can sample it.
  protected cachedVisibleLabelText = '';
  private readonly labelTextObserver = new AccessibleTextController(
    this, ['', 'label'], () => this.recomputeVisibleLabelText(), [], false,
  );

  private labelObserved = false;

  protected abstract computeVisibleLabelText(): string;

  /** The live indicator element, or `null` before the render root is populated. */
  get indicator(): Element | null {
    return this.renderRoot?.querySelector('[part="indicator"]') ?? null;
  }

  /** How far the indicator is from full: the unfilled percentage on the bar, the normalized stroke
   *  offset on the ring. */
  abstract get indicatorOffset(): number;

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hasUpdated && !this.hydratingRender && this.observeLabel()) {
      this.cachedVisibleLabelText = this.computeVisibleLabelText();
    }
    if (this.hasUpdated && changed.size > 0 && [...changed.keys()].every((key) => LABEL_NEUTRAL_PROPERTIES.has(key)))
      this.labelTextObserver.preserveBindingForNextUpdate();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.observeLabel(); // a slot from the server has reported content that came before this update
    this.renderRoot.addEventListener('slotchange', () => {
      if (this.observeLabel()) this.recomputeVisibleLabelText();
    });
  }

  /** Observes the label once there is content: most progress elements never get any. */
  private observeLabel(): boolean {
    if (this.labelObserved || !this.firstChild) return false;
    this.labelTextObserver.setEnabled(true);
    return (this.labelObserved = true);
  }

  override connectedCallback(): void {
    this.observeLabel();
    super.connectedCallback();
    if (this.hasUpdated) this.recomputeVisibleLabelText();
    else this.seedFirstRenderState(this.sampleVisibleLabelText);
  }

  /** A MutationObserver stays bound to the window that built it, so adoption rebuilds it in the new realm. */
  override adoptedCallback(): void {
    super.adoptedCallback();
    this.labelTextObserver.adopted();
  }

  /** The label observer also samples between connection and the first update. A hydrating render
   *  must not see that text: it would adopt the server's attributes as if they already matched. */
  private recomputeVisibleLabelText(): void {
    if (this.hydratingRender) this.seedFirstRenderState(this.sampleVisibleLabelText);
    else this.sampleVisibleLabelText();
  }

  private readonly sampleVisibleLabelText = (): void => {
    const next = this.computeVisibleLabelText();
    if (next === this.cachedVisibleLabelText) return;
    this.cachedVisibleLabelText = next;
    this.requestUpdate();
  };

  protected get safeMax(): number {
    return progressSafeMax(this.max);
  }

  protected get safeValue(): number {
    return progressSafeValue(this.value, this.safeMax);
  }

  protected get percent(): number {
    return progressPercent(this.safeValue, this.safeMax);
  }

  protected get formattedPercent(): string {
    return formatProgressPercent(this.effectiveLocale, this.percent);
  }

  /** The accessible name both renderings give their `progressbar`. */
  protected get resolvedLabel(): string {
    return resolveProgressLabel({
      hostAriaLabel: this.hostAriaLabel,
      label: this.label,
      visibleText: this.cachedVisibleLabelText,
      localizedFallback: () => this.localize('progress'),
    });
  }

  protected get progressValueNow(): number | typeof nothing {
    return this.indeterminate ? nothing : this.safeValue;
  }

  protected get progressValueText(): string | typeof nothing {
    return this.indeterminate ? nothing : this.formattedPercent;
  }
}
