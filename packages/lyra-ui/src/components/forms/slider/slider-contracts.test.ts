import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-slider.js';
import type { LyraSlider } from '../../lr-slider.js';

describe('lr-slider label fallback, reflected attrs, and value white-space token', () => {
  it('keeps fallback sliderLabel when bare with-label or whitespace label is provided', async () => {
    const bare = await fixture<LyraSlider>(html`<lr-slider with-label></lr-slider>`);
    await bare.updateComplete;
    const bareThumb = bare.shadowRoot!.querySelector<HTMLElement>('[part~="thumb"]')!;
    expect(bareThumb.hasAttribute('aria-labelledby')).to.equal(false);
    expect(bareThumb.getAttribute('aria-label')).to.equal('Slider');

    const whitespace = await fixture<LyraSlider>(html`<lr-slider label="   "></lr-slider>`);
    await whitespace.updateComplete;
    const wsThumb = whitespace.shadowRoot!.querySelector<HTMLElement>('[part~="thumb"]')!;
    expect(wsThumb.hasAttribute('aria-labelledby')).to.equal(false);
    expect(wsThumb.getAttribute('aria-label')).to.equal('Slider');
  });

  it('restores defaults on attribute removal and normalizes invalid reflected closed-set attributes', async () => {
    const el = await fixture<LyraSlider>(html`
      <lr-slider
        label="Volume"
        size="bogus"
        label-display="bogus"
        label-placement="bogus"
        orientation="bogus"
        tooltip-placement="bogus"
      ></lr-slider>
    `);
    await el.updateComplete;
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.getAttribute('label-display')).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
    expect(el.getAttribute('label-placement')).to.not.equal('bogus');
    expect(el.orientation).to.equal('horizontal');
    expect(el.getAttribute('orientation')).to.equal('horizontal');
    expect(el.tooltipPlacement).to.equal('top');
    expect(el.getAttribute('tooltip-placement')).to.equal('top');

    el.size = 'l';
    el.labelDisplay = 'hidden';
    el.labelPlacement = 'start';
    el.orientation = 'vertical';
    el.tooltipPlacement = 'bottom';
    await el.updateComplete;
    el.removeAttribute('size');
    el.removeAttribute('label-display');
    el.removeAttribute('label-placement');
    el.removeAttribute('orientation');
    el.removeAttribute('tooltip-placement');
    await el.updateComplete;
    expect(el.size).to.equal('m');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
    expect(el.orientation).to.equal('horizontal');
    expect(el.tooltipPlacement).to.equal('top');
  });

  it('exposes --lr-slider-value-white-space on the value readout', async () => {
    const el = await fixture<LyraSlider>(html`
      <lr-slider label="Rate" with-value value="42"></lr-slider>
    `);
    await el.updateComplete;
    const readout = el.shadowRoot!.querySelector<HTMLElement>('[part="value"]')!;
    expect(getComputedStyle(readout).whiteSpace).to.equal('normal');

    el.style.setProperty('--lr-slider-value-white-space', 'nowrap');
    expect(getComputedStyle(readout).whiteSpace).to.equal('nowrap');
  });
});
