import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-radio.js';
import '../../lr-radio-group.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraRadio } from './radio.class.js';
import type { LyraRadioGroup } from './radio-group.class.js';

const MARKUP = `<lr-radio-group label="Plan" name="plan" value="b">
  <lr-radio value="a">A</lr-radio><lr-radio value="b">B</lr-radio><lr-radio value="c">C</lr-radio>
</lr-radio-group>`;

const radiosOf = (group: Element): LyraRadio[] => [...group.querySelectorAll<LyraRadio>('lr-radio')];
const stops = (group: Element): string[] => radiosOf(group)
  .filter((radio) => radio.shadowRoot!.querySelector('[role="radio"]')!.getAttribute('tabindex') === '0')
  .map((radio) => radio.value);
const settled = async (group: LyraRadioGroup): Promise<void> => {
  await group.updateComplete;
  await Promise.all(radiosOf(group).map((radio) => radio.updateComplete));
  await Promise.all(radiosOf(group).map((radio) => radio.updateComplete));
};

describe('lr-radio-group settles once', () => {
  it('reads the rendered state of its tab stop once per mount', async () => {
    const form = await fixture<HTMLFormElement>(html`<form></form>`);
    const native = window.getComputedStyle;
    const reads = new Map<Element, number>();
    window.getComputedStyle = function (element: Element, pseudo?: string | null) {
      if (element.localName === 'lr-radio') reads.set(element, (reads.get(element) ?? 0) + 1);
      return native.call(window, element, pseudo);
    };
    try {
      form.innerHTML = MARKUP;
      await settled(form.querySelector('lr-radio-group')!);
    } finally {
      window.getComputedStyle = native;
    }
    expect(radiosOf(form).map((radio) => reads.get(radio) ?? 0)).to.deep.equal([0, 1, 0]);
    expect(stops(form)).to.deep.equal(['b']);
  });

  it('looks up the group of an enabled radio only where the answer matters', async () => {
    const group = await fixture<LyraRadioGroup>(html`<lr-radio-group name="plan">
      <lr-radio value="a">A</lr-radio></lr-radio-group>`);
    const radio = radiosOf(group)[0]!;
    const lookup = radio as unknown as { currentGroup(): unknown };
    let lookups = 0;
    const original = lookup.currentGroup;
    lookup.currentGroup = function () { lookups += 1; return original.call(radio); };
    expect([radio.effectiveDisabled, radio.effectiveRequired]).to.deep.equal([false, false]);
    expect(lookups).to.equal(0);
  });

  it('answers in the task that adds the group', async () => {
    const form = await fixture<HTMLFormElement>(html`<form></form>`);
    form.innerHTML = MARKUP;
    const group = form.querySelector('lr-radio-group')!;
    expect(group.value).to.equal('b');
    expect(radiosOf(group).map((radio) => radio.checked)).to.deep.equal([false, true, false]);
    expect(new FormData(form).getAll('plan')).to.deep.equal(['b']);
    group.value = null;
    group.required = true;
    expect(new FormData(form).has('plan')).to.equal(false);
    expect([group.checkValidity(), group.validity.valueMissing]).to.deep.equal([false, true]);
    expect(radiosOf(group).every((radio) => radio.effectiveRequired && radio.validity.valid)).to.equal(true);
    radiosOf(group)[2]!.checked = true;
    expect([group.value, group.checkValidity()]).to.deep.equal(['c', true]);
    expect(new FormData(form).getAll('plan')).to.deep.equal(['c']);
    group.disabled = true;
    expect(radiosOf(group).every((radio) => radio.effectiveDisabled)).to.equal(true);
    expect(new FormData(form).has('plan')).to.equal(false);
    await settled(group);
    expect(stops(group)).to.deep.equal([]);
  });

  it('gives a radio back its own state in the task that takes it out', async () => {
    const box = await fixture<HTMLElement>(html`<div><lr-radio-group disabled required>
      <lr-radio value="a">A</lr-radio><lr-radio value="b">B</lr-radio></lr-radio-group></div>`);
    const radio = radiosOf(box)[0]!;
    expect([radio.effectiveDisabled, radio.effectiveRequired]).to.deep.equal([true, false]);
    box.append(radio);
    expect([radio.effectiveDisabled, radio.effectiveRequired]).to.deep.equal([false, false]);
    await radio.updateComplete;
    expect(radio.shadowRoot!.querySelector('[role="radio"]')!.getAttribute('aria-disabled')).to.equal('false');
  });

  it('moves the tab stop when options come, go or hide', async () => {
    const group = await fixture<LyraRadioGroup>(html`<lr-radio-group>
      <style>.gone { display: none; }</style>
      <lr-radio class="gone" value="a">A</lr-radio><lr-radio value="b">B</lr-radio></lr-radio-group>`);
    await settled(group);
    expect(stops(group)).to.deep.equal(['b']);
    const first = document.createElement('lr-radio');
    first.value = 'first';
    group.prepend(first);
    await settled(group);
    expect(stops(group)).to.deep.equal(['first']);
    first.className = 'gone';
    await settled(group);
    expect(stops(group)).to.deep.equal(['b']);
    radiosOf(group)[2]!.remove();
    first.className = '';
    await settled(group);
    expect(stops(group)).to.deep.equal(['first']);
  });

  const change = {
    selection: (radio: LyraRadio) => { radio.checked = true; },
    'selection, focus elsewhere': (radio: LyraRadio) => {
      radio.checked = true;
      radio.closest('form')!.querySelector('button')!.focus();
    },
    fieldset: (radio: LyraRadio) => { radio.closest('fieldset')!.disabled = true; },
  };
  for (const [kind, apply] of Object.entries(change)) {
    it(`takes up what a focus listener changes while focus moves to the next option (${kind})`, async () => {
      const form = await fixture<HTMLFormElement>(html`<form><fieldset><lr-radio-group name="plan" required>
        <lr-radio value="a">A</lr-radio><lr-radio value="b">B</lr-radio></lr-radio-group></fieldset><button type="button">Next</button></form>`);
      const group = form.querySelector('lr-radio-group')!;
      await settled(group);
      const [first, second] = radiosOf(group);
      await focusByKeyboard(first!);
      let moved = 0;
      second!.addEventListener('focusin', () => { moved += 1; apply(second!); }, { once: true });
      first!.remove();
      await settled(group);
      expect(moved).to.equal(1);
      const chosen = kind !== 'fieldset';
      expect([second!.checked, group.value, group.validity.valueMissing, new FormData(form).get('plan')])
        .to.deep.equal(chosen ? [true, 'b', false, 'b'] : [false, '', false, null]);
      expect(stops(group)).to.deep.equal(chosen ? ['b'] : []);
    });
  }
});
