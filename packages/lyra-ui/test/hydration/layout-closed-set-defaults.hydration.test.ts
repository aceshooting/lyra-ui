import { html, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';

it('serves the reflected defaults of fixed-choice layout properties', async () => {
  const served = await ssrStaticDocument(html`<div>
    <lr-filter-bar></lr-filter-bar><lr-scroller></lr-scroller><lr-multi-split></lr-multi-split>
    <lr-segmented></lr-segmented><lr-tab-group></lr-tab-group><lr-stepper></lr-stepper><lr-step></lr-step>
  </div>`);
  const expected: Record<string, Record<string, string>> = {
    'lr-filter-bar': { 'active-filters-display': 'all' },
    'lr-scroller': { orientation: 'horizontal' },
    'lr-multi-split': {
      orientation: 'horizontal', 'orientation-breakpoint-basis': 'container', 'narrow-orientation': 'vertical',
      collapse: 'none', 'collapse-breakpoint-basis': 'container',
    },
    'lr-segmented': { size: 'm' },
    'lr-tab-group': { placement: 'top', activation: 'auto', overflow: 'scroll' },
    'lr-stepper': { orientation: 'horizontal', 'orientation-breakpoint-basis': 'container', 'narrow-orientation': 'vertical' },
    'lr-step': { variant: 'brand', attention: 'none' },
  };
  const actual = Object.fromEntries(Object.entries(expected).map(([name, attributes]) => {
    const element = served.querySelector(name)!;
    return [name, Object.fromEntries(Object.keys(attributes).map((attribute) => [attribute, element.getAttribute(attribute)]))];
  }));
  expect(actual).to.deep.equal(expected);
});
