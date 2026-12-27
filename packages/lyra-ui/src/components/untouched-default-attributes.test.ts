import { expect } from '@open-wc/testing';
import './lr-bar-chart.js';
import './lr-bubble-chart.js';
import './lr-carousel.js';
import './lr-chart.js';
import './lr-color-picker.js';
import './lr-date-time-input.js';
import './lr-doughnut-chart.js';
import './lr-editable.js';
import './lr-emoji-picker.js';
import './lr-file-input.js';
import './lr-graph-query-builder.js';
import './lr-histogram.js';
import './lr-known-date.js';
import './lr-line-chart.js';
import './lr-pie-chart.js';
import './lr-polar-area-chart.js';
import './lr-prompt-input.js';
import './lr-radar-chart.js';
import './lr-rubric-form.js';
import './lr-scatter-chart.js';

type Row = readonly [tag: string, property: string, attribute: string, initial: string, other: string];
const charts = ['chart', 'bar-chart', 'bubble-chart', 'doughnut-chart', 'histogram', 'line-chart', 'pie-chart', 'polar-area-chart', 'radar-chart', 'scatter-chart'];
const rows: readonly Row[] = [
  ...charts.map((name): Row => [`lr-${name}`, 'size', 'size', 'm', 's']),
  ['lr-carousel', 'orientation', 'orientation', 'horizontal', 'vertical'],
  ['lr-prompt-input', 'frame', 'frame', 'card', 'plain'],
  ['lr-prompt-input', 'actionsLayout', 'actions-layout', 'inline', 'stacked'],
  ['lr-prompt-input', 'toolbarPlacement', 'toolbar-placement', 'above', 'actions'],
  ['lr-prompt-input', 'toolbarAlign', 'toolbar-align', 'start', 'end'],
  ['lr-color-picker', 'labelDisplay', 'label-display', 'visible', 'hidden'],
  ['lr-date-time-input', 'labelDisplay', 'label-display', 'visible', 'hidden'],
  ['lr-editable', 'labelDisplay', 'label-display', 'visible', 'hidden'],
  ['lr-emoji-picker', 'labelDisplay', 'label-display', 'visible', 'hidden'],
  ['lr-file-input', 'labelDisplay', 'label-display', 'visible', 'hidden'],
  ['lr-graph-query-builder', 'labelDisplay', 'label-display', 'visible', 'hidden'],
  ['lr-known-date', 'labelDisplay', 'label-display', 'visible', 'hidden'],
  ['lr-rubric-form', 'labelDisplay', 'label-display', 'visible', 'hidden'],
  ['lr-date-time-input', 'labelPlacement', 'label-placement', 'top', 'start'],
  ['lr-editable', 'labelPlacement', 'label-placement', 'top', 'start'],
  ['lr-graph-query-builder', 'labelPlacement', 'label-placement', 'top', 'start'],
  ['lr-known-date', 'labelPlacement', 'label-placement', 'top', 'start'],
  ['lr-rubric-form', 'labelPlacement', 'label-placement', 'top', 'start'],
  ['lr-date-time-input', 'size', 'size', 'm', 's'],
  ['lr-date-time-input', 'appearance', 'appearance', 'outlined', 'filled'],
];

for (const [tag, property, attribute, initial, other] of rows) {
  it(`${tag} writes ${attribute} only once ${property} was changed`, async () => {
    const el = document.createElement(tag) as HTMLElement & Record<string, unknown> & { updateComplete: Promise<unknown> };
    document.body.append(el);
    try {
      await el.updateComplete;
      expect([el[property], el.getAttribute(attribute)]).to.deep.equal([initial, null]);
      el[property] = other;
      await el.updateComplete;
      expect(el.getAttribute(attribute)).to.equal(other);
      el.removeAttribute(attribute);
      await el.updateComplete;
      expect([el[property], el.getAttribute(attribute)]).to.deep.equal([initial, null]);
    } finally {
      el.remove();
    }
  });
}
