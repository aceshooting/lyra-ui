import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-rating.js';
import '../../lr-input.js';
import type { LyraRating } from './rating.class.js';

async function mount(width: number, attributes: string, dir = 'ltr') {
  const box = await fixture<HTMLElement>(`<div dir="${dir}" style="inline-size: ${width}px"><lr-rating label="Satisfaction" ${attributes}></lr-rating></div>`);
  const el = box.querySelector<LyraRating>('lr-rating')!;
  await el.updateComplete;
  const rect = (part: string) => el.shadowRoot!.querySelector(`[part~="${part}"]`)?.getBoundingClientRect();
  return { box, el, label: rect('label'), symbols: rect('rating')! };
}

describe('lr-rating label layout', () => {
  it('places the label in the same column as an input, in both directions', async () => {
    for (const dir of ['ltr', 'rtl']) {
      const { box, el, label, symbols } = await mount(640, 'with-label label-placement="start"', dir);
      const input = document.createElement('lr-input');
      Object.assign(input, { label: 'Reference', labelPlacement: 'start' });
      box.append(input);
      await input.updateComplete;
      const field = input.shadowRoot!.querySelector('[part~="input-wrapper"]')!.getBoundingClientRect();
      const edge = dir === 'ltr' ? 'left' : 'right';
      expect(Math.abs(symbols[edge] - field[edge]), dir).to.be.below(1);
      expect(label!.top, 'one row').to.be.below(symbols.bottom);
      expect(label!.bottom).to.be.above(symbols.top);
      await expect(el).to.be.accessible();
    }
  });

  it('returns the label above the symbols when narrow, and by default', async () => {
    for (const [width, attributes] of [[280, 'with-label label-placement="start"'], [640, 'with-label']] as const) {
      const { box, label, symbols } = await mount(width, attributes);
      expect(label!.bottom).to.be.at.most(symbols.top + 1);
      expect(box.scrollWidth).to.be.at.most(width);
    }
  });

  it('hides the label and keeps it as the accessible name', async () => {
    for (const placement of ['', 'label-placement="start"']) {
      const { box, el, label, symbols } = await mount(640, `with-label label-display="hidden" ${placement}`);
      expect(label!.width).to.equal(0);
      if (placement) expect(symbols.left).to.equal(box.getBoundingClientRect().left);
      expect(el.getAttribute('aria-label')).to.equal('Satisfaction');
      await expect(el).to.be.accessible();
    }
  });

  it('changes nothing while both are unset', async () => {
    const el = await fixture<LyraRating>(html`<lr-rating with-label label="Satisfaction"></lr-rating>`);
    expect([el.labelPlacement, el.labelDisplay]).to.deep.equal(['top', 'visible']);
    expect(el.hasAttribute('label-placement') || el.hasAttribute('label-display')).to.equal(false);
    expect(getComputedStyle(el).display).to.equal('inline-block');
  });
});
