import { html, nothing, type TemplateResult } from 'lit';
import { guard } from 'lit/directives/guard.js';
import { finiteNumber } from '../../../internal/numbers.js';
import { styleMap, type StyleInfo } from '../../../internal/style-map.js';
import { sliderAxisOffsetStyle, type SliderMarkPosition } from './slider-marks.js';

/** Props for rendering one draggable slider handle and its optional live value tooltip. */
export interface SliderHandleRenderProps {
  readonly handle: 'value' | 'min' | 'max';
  readonly ariaOrientation: 'horizontal' | 'vertical';
  readonly min: number;
  readonly max: number;
  readonly value: number;
  readonly valueText: string | undefined;
  readonly numericText: string;
  readonly ariaLabel: string | typeof nothing;
  readonly ariaLabelledBy: string | typeof nothing;
  readonly ariaDescribedBy: string | undefined;
  readonly disabled: boolean;
  readonly readonly: boolean;
  readonly invalid: boolean;
  readonly offsetStyle: StyleInfo;
  readonly showTooltip: boolean;
  readonly tooltipShown: boolean;
  readonly tooltipPlacement: 'top' | 'right' | 'bottom' | 'left';
  readonly tooltipStyle: StyleInfo;
  readonly onPointerDown: (event: PointerEvent) => void;
  readonly onKeyDown: (event: KeyboardEvent) => void;
  readonly onKeyUp: (event: KeyboardEvent) => void;
  readonly onFocus: (event: FocusEvent) => void;
  readonly onBlur: (event: FocusEvent) => void;
}

/** Renders one slider thumb and its paired tooltip bubble when enabled. */
export function renderSliderHandle(props: SliderHandleRenderProps): TemplateResult {
  return html`<div
      part=${props.handle === 'min' ? 'thumb thumb-min' : props.handle === 'max' ? 'thumb thumb-max' : 'thumb'}
      role="slider"
      tabindex=${props.disabled ? '-1' : '0'}
      aria-orientation=${props.ariaOrientation}
      aria-valuemin=${props.min}
      aria-valuemax=${props.max}
      aria-valuenow=${props.value}
      aria-valuetext=${props.valueText ?? nothing}
      aria-label=${props.ariaLabel}
      aria-labelledby=${props.ariaLabelledBy}
      aria-describedby=${props.ariaDescribedBy ?? nothing}
      aria-disabled=${props.disabled ? 'true' : 'false'}
      aria-readonly=${props.readonly ? 'true' : 'false'}
      aria-invalid=${props.invalid ? 'true' : 'false'}
      style=${styleMap(props.offsetStyle)}
      @pointerdown=${props.onPointerDown}
      @keydown=${props.onKeyDown}
      @keyup=${props.onKeyUp}
      @focus=${props.onFocus}
      @blur=${props.onBlur}
    ></div
    >${props.showTooltip
      ? html`<span
          part=${props.tooltipShown ? 'tooltip tooltip__tooltip tooltip-visible' : 'tooltip tooltip__tooltip'}
          data-placement=${props.tooltipPlacement}
          aria-hidden="true"
          style=${styleMap(props.tooltipStyle)}
        ><span part="tooltip__content tooltip__body">${props.valueText ?? props.numericText}</span
          ><span part="tooltip__arrow"></span
        ></span>`
      : nothing}`;
}

/** Renders step-grid tick markers for `with-markers`. */
export function renderSliderMarkers(
  markers: readonly number[],
  vertical: boolean,
): TemplateResult | typeof nothing {
  if (markers.length === 0) return nothing;
  return html`<div part="markers" aria-hidden="true"
    >${markers.map(
      (percent) => html`<span part="marker" style=${styleMap(sliderAxisOffsetStyle(percent, vertical))}></span>`,
    )}</div
  >`;
}

/** Renders arbitrary-position ticks and optional labels for `marks`. */
export function renderSliderMarks(
  marks: readonly SliderMarkPosition[],
  vertical: boolean,
): TemplateResult | typeof nothing {
  if (marks.length === 0) return nothing;
  return html`<div part="marks" aria-hidden="true"
    >${guard([marks, vertical], () =>
      marks.map(
        ({ percent, label }) => html`<span part="mark" style=${styleMap(sliderAxisOffsetStyle(percent, vertical))}></span>${label === undefined
          ? nothing
          : html`<span
              part="mark-label"
              data-mark-endpoint=${percent === 0 ? 'start' : percent === 100 ? 'end' : nothing}
              style=${styleMap({
                ...sliderAxisOffsetStyle(percent, vertical),
                '--_lr-slider-mark-ratio': percent / 100,
              })}
            >${label}</span>`}`,
      ),
    )}</div
  >`;
}

/** Renders the optional visible value readout (`part="value"`). */
export function renderSliderReadout(parts: readonly string[]): TemplateResult {
  return html`<span part="value" aria-hidden="true"
    >${parts.map((text, index) => html`${index > 0 ? '–' : nothing}<span data-readout-end>${text}</span>`)}</span
  >`;
}

/** Reserves horizontal domain endpoints when they fit, then thins overlapping mark labels. */
export function thinSliderMarkLabels(
  container: HTMLElement,
  labels: readonly HTMLElement[],
  vertical: boolean,
): void {
  const style = container.ownerDocument.defaultView?.getComputedStyle(container);
  const gap = finiteNumber(parseFloat(style?.columnGap ?? ''), 0);
  const rtl = style?.direction === 'rtl';
  const boxes = labels.map((label) => {
    const rect = label.getBoundingClientRect();
    if (vertical) return { label, start: -rect.bottom, end: -rect.top };
    return rtl ? { label, start: -rect.right, end: -rect.left } : { label, start: rect.left, end: rect.right };
  });
  const first = vertical ? undefined : boxes.find(({ label }) => label.getAttribute('data-mark-endpoint') === 'start');
  const end = vertical ? undefined : boxes.find(({ label }) => label.getAttribute('data-mark-endpoint') === 'end');
  let edge = first?.end ?? Number.NEGATIVE_INFINITY;
  const last = end && end.start >= edge + gap ? end : undefined;
  boxes.sort((a, b) => a.start - b.start);
  for (const box of boxes) {
    const reserved = box === first || box === last;
    const hidden = !reserved && (box.start < edge + gap || (last !== undefined && box.end + gap > last.start));
    box.label.part.toggle('mark-label-thinned', hidden);
    if (!hidden && !reserved) edge = box.end;
  }
}
