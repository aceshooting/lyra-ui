import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import '../../lr-breadcrumb.js';
import '../../lr-breadcrumb-item.js';
import type { LyraBreadcrumb } from '../../lr-breadcrumb.js';

describe('lr-breadcrumb first-item ownership', () => {
  it('keeps the first-item marker on an item a newly connected trail claimed before the old trail re-syncs', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-breadcrumb id="a"
      ><lr-breadcrumb-item id="x">X</lr-breadcrumb-item><lr-breadcrumb-item id="y">Y</lr-breadcrumb-item></lr-breadcrumb
    ></div>`);
    const a = wrapper.querySelector<LyraBreadcrumb>('#a')!;
    const x = wrapper.querySelector('#x')!;
    const y = wrapper.querySelector('#y')!;
    expect(x.hasAttribute('data-lr-breadcrumb-first')).to.equal(true);
    const b = document.createElement('lr-breadcrumb') as LyraBreadcrumb;
    wrapper.append(b);
    b.append(x);
    await b.updateComplete;
    await a.updateComplete;
    await nextFrame();
    expect(x.hasAttribute('data-lr-breadcrumb-first')).to.equal(true);
    expect(y.hasAttribute('data-lr-breadcrumb-first')).to.equal(true);
  });
});

describe('lr-breadcrumb template whitespace', () => {
  it('renders no template whitespace under a preserving white-space', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre-wrap"><lr-breadcrumb
      ><lr-breadcrumb-item>A</lr-breadcrumb-item><lr-breadcrumb-item>B</lr-breadcrumb-item></lr-breadcrumb
    ></div>`);
    const el = wrapper.querySelector<LyraBreadcrumb>('lr-breadcrumb')!;
    await el.updateComplete;
    expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
  });
});
