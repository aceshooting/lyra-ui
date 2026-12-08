import type { ReactiveController, ReactiveControllerHost } from 'lit';

type LabelHost = ReactiveControllerHost & HTMLElement & { readonly renderRoot: ParentNode };

/**
 * The height, in CSS pixels, of the `foreignObject` boxes an SVG chart lays its HTML labels into.
 *
 * Chart geometry sizes the label boxes and their collision spacing before any label exists, so the
 * height starts at `minimum`, which also keeps the layout unchanged at the default type scale. After
 * each update the first rendered label's line box is measured; when it is taller (an enlarged root
 * font size or a retokenized label font), the measured height replaces the minimum and the host
 * renders again, so the boxes stop clipping the text.
 */
export class ChartLabelHeight implements ReactiveController {
  private measured = 0;

  constructor(
    private readonly host: LabelHost,
    private readonly selector: string,
    private readonly minimum: number,
  ) {
    host.addController(this);
  }

  /** The label box height to lay out with. */
  get value(): number {
    return Math.max(this.minimum, this.measured);
  }

  hostUpdated(): void {
    const label = this.host.renderRoot.querySelector<HTMLElement>(this.selector);
    if (!label) return;
    const previous = this.value;
    this.measured = label.offsetHeight;
    // Re-render outside this update cycle, as a follow-up measurement rather than a nested update.
    if (this.value !== previous) queueMicrotask(() => this.host.requestUpdate());
  }
}
