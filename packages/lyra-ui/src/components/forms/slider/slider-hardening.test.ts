import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-slider.js';
import type { LyraSlider } from '../../lr-slider.js';
import type { LyraSliderMark } from './slider.class.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

const thumb = (slider: LyraSlider): HTMLElement =>
  slider.shadowRoot!.querySelector<HTMLElement>('[role="slider"]')!;

const pressKey = (slider: LyraSlider, key: string): void => {
  thumb(slider).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
};

describe('lr-slider default value attribute', () => {
  it('leaves the value attribute absent after it is removed', async () => {
    const el = await fixture<LyraSlider>(html`<lr-slider value="40" aria-label="Level"></lr-slider>`);
    el.removeAttribute('value');
    await el.updateComplete;
    expect(el.hasAttribute('value')).to.equal(false);
    expect([el.defaultValue, el.value]).to.deep.equal([0, 0]);
  });

  it('removes the value attribute for a null default and does not reflect it back later', async () => {
    const el = await fixture<LyraSlider>(html`<lr-slider value="40" aria-label="Level"></lr-slider>`);
    (el as unknown as { defaultValue: number | null }).defaultValue = null;
    await el.updateComplete;
    expect(el.hasAttribute('value')).to.equal(false);
    expect(el.defaultValue).to.equal(0);
  });

  it('keeps a blank value attribute as authored', async () => {
    const el = await fixture<LyraSlider>(html`<lr-slider aria-label="Level"></lr-slider>`);
    el.setAttribute('value', '');
    await el.updateComplete;
    expect(el.getAttribute('value')).to.equal('');
    expect(el.defaultValue).to.equal(0);
  });

  it('still reflects a numeric default written as a property', async () => {
    const el = await fixture<LyraSlider>(html`<lr-slider aria-label="Level"></lr-slider>`);
    el.defaultValue = 30;
    await el.updateComplete;
    expect([el.getAttribute('value'), el.value]).to.deep.equal(['30', 30]);
  });
});

describe('lr-slider huge domains', () => {
  it('moves an unstepped handle by one hundredth of a domain wider than Number.MAX_VALUE', async () => {
    const el = await fixture<LyraSlider>(html`<lr-slider aria-label="Level"></lr-slider>`);
    el.min = -Number.MAX_VALUE;
    el.max = Number.MAX_VALUE;
    el.step = 0;
    el.value = 0;
    await el.updateComplete;
    pressKey(el, 'ArrowRight');
    expect(el.value).to.equal(Number.MAX_VALUE / 50);
    pressKey(el, 'ArrowLeft');
    pressKey(el, 'ArrowLeft');
    expect(el.value).to.equal(-Number.MAX_VALUE / 50);
  });

  it('draws the step grid of a domain wider than Number.MAX_VALUE', async () => {
    const el = await fixture<LyraSlider>(html`<lr-slider aria-label="Level" with-markers></lr-slider>`);
    el.min = -Number.MAX_VALUE;
    el.max = Number.MAX_VALUE;
    el.step = Number.MAX_VALUE / 5;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="marker"]')).to.have.lengthOf(11);
  });
});

describe('lr-slider same-task disablement', () => {
  it('refuses focus and click in the same task an ancestor fieldset disables it', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-slider aria-label="Level"></lr-slider></fieldset>`);
    const el = fieldset.querySelector('lr-slider')!;
    await el.updateComplete;
    fieldset.disabled = true;
    el.focus();
    expect(el.shadowRoot!.activeElement === null, 'focus()').to.equal(true);
    el.click();
    expect(el.shadowRoot!.activeElement === null, 'click()').to.equal(true);
  });

  it('does not treat reportValidity() on a barred slider as interaction', async () => {
    const el = await fixture<LyraSlider>(html`<lr-slider aria-label="Level" disabled></lr-slider>`);
    el.reportValidity();
    el.disabled = false;
    await el.updateComplete;
    expect(el.matches(':state(user-valid)')).to.equal(false);
  });
});

describe('lr-slider tooltip vocabulary and indicator offset', () => {
  it('normalizes an out-of-vocabulary tooltip and placement', async () => {
    const el = await fixture<LyraSlider>(html`<lr-slider aria-label="Level" tooltip="sideways"></lr-slider>`);
    expect(el.tooltip).to.equal('none');
    expect(el.shadowRoot!.querySelector('[part~="tooltip"]') === null).to.equal(true);
    el.withTooltip = true;
    el.setAttribute('tooltip-placement', 'diagonal');
    await el.updateComplete;
    expect(el.tooltipPlacement).to.equal('top');
    expect(el.shadowRoot!.querySelector('[part~="tooltip"]')!.getAttribute('data-placement')).to.equal('top');
    (el as unknown as { tooltipPlacement: string }).tooltipPlacement = 'diagonal';
    (el as unknown as { tooltip: string }).tooltip = 'sideways';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="tooltip"]')!.getAttribute('data-placement')).to.equal('top');
  });

  it('shifts the indicator along the value axis under RTL and vertical orientation', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-slider id="ltr" aria-label="A" style="--track-active-offset: 10px"></lr-slider>
      <lr-slider id="rtl" dir="rtl" aria-label="B" style="--track-active-offset: 10px"></lr-slider>
      <lr-slider id="vertical" orientation="vertical" aria-label="C" style="--track-active-offset: 10px"></lr-slider>
    </div>`);
    const translate = (id: string): string =>
      getComputedStyle(wrapper.querySelector(`#${id}`)!.shadowRoot!.querySelector('[part="indicator"]')!).translate;
    expect(translate('ltr')).to.match(/^10px( 0px)?$/);
    expect(translate('rtl')).to.match(/^-10px( 0px)?$/);
    expect(translate('vertical')).to.equal('0px -10px');
  });
});

describe('lr-slider marks projection', () => {
  it('does not re-read unchanged marks while the value moves', async () => {
    const source: LyraSliderMark[] = Array.from({ length: 50 }, (_unused, index) => ({ value: index * 2 }));
    let reads = 0;
    const marks = new Proxy(source, {
      getOwnPropertyDescriptor(target, key) {
        reads += 1;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const el = await fixture<LyraSlider>(html`<lr-slider aria-label="Level" .marks=${marks}></lr-slider>`);
    expect(el.shadowRoot!.querySelectorAll('[part="mark"]')).to.have.lengthOf(50);
    reads = 0;
    for (let value = 1; value <= 5; value += 1) {
      el.value = value;
      await el.updateComplete;
    }
    expect(reads).to.equal(0);
    el.marks = [{ value: 10 }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="mark"]')).to.have.lengthOf(1);
    el.min = 20;
    el.marks = [{ value: 10 }, { value: 30 }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="mark"]')).to.have.lengthOf(1);
  });
});

describe('lr-slider template whitespace', () => {
  it('renders no template whitespace under an inherited preserving white-space', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap"><lr-slider label="Level"
      ><span slot="reference">Low</span></lr-slider></div>`);
    await wrapper.querySelector('lr-slider')!.updateComplete;
    expect(renderedTemplateWhitespace(wrapper)).to.deep.equal([]);
  });
});

describe('lr-slider same-task thumb focus', () => {
  it('relays no focus from a thumb an ancestor fieldset disabled in this task', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-slider aria-label="Level"></lr-slider></fieldset>`);
    const el = fieldset.querySelector('lr-slider')!;
    await el.updateComplete;
    let focuses = 0;
    el.addEventListener('focus', () => focuses++);
    fieldset.disabled = true;
    thumb(el).focus();
    expect(el.shadowRoot!.activeElement === thumb(el), 'the thumb is still focusable').to.equal(true);
    expect(focuses).to.equal(0);
    expect(el.matches(':state(focused)')).to.equal(false);
    thumb(el).blur();
    fieldset.disabled = false;
    await el.updateComplete;
    thumb(el).focus();
    expect(focuses, 'an enabled thumb still relays').to.equal(1);
  });
});
