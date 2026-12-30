import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-radio.js';
import '../../lr-radio-button.js';
import '../../lr-radio-group.js';
import { LyraRadio } from './radio.class.js';
import type { LyraRadioGroup } from './radio-group.class.js';

const radiosOf = (root: Element): LyraRadio[] => [...root.querySelectorAll<LyraRadio>('lr-radio')];
const settled = async (group: LyraRadioGroup): Promise<void> => {
  await group.updateComplete;
  await Promise.all(radiosOf(group).map((radio) => radio.updateComplete));
  await Promise.all(radiosOf(group).map((radio) => radio.updateComplete));
};
const stops = (group: Element): string[] => radiosOf(group)
  .filter((radio) => radio.shadowRoot!.querySelector('[role="radio"]')!.getAttribute('tabindex') === '0')
  .map((radio) => radio.value);
/** The tab stop as the group assigned it, before anything is rendered. */
const holdsStop = (item: LyraRadio): boolean => (item as unknown as { _tabbable: boolean })._tabbable;
const radio = (value: string, checked = false): LyraRadio => {
  const element = document.createElement('lr-radio') as LyraRadio;
  element.value = value;
  element.textContent = value;
  element.checked = checked;
  return element;
};

/** Counts the calls of one method of every radio while `run` works. */
async function callsOf(name: string, run: () => Promise<void>): Promise<number> {
  const prototype = LyraRadio.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
  const original = prototype[name]!;
  let calls = 0;
  prototype[name] = function (this: unknown, ...args: unknown[]) {
    calls += 1;
    return original.apply(this, args);
  };
  try {
    await run();
  } finally {
    prototype[name] = original;
  }
  return calls;
}

describe('first display of radios', () => {
  it('visits the other radios of a group once, however many join', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const mount = (count: number): Promise<number> => callsOf('setGroupTabbable', async () => {
      expect(host.childElementCount).to.equal(0);
      host.innerHTML = `<lr-radio-group label="Plan">${
        Array.from({ length: count }, (_, index) => `<lr-radio value="${index}">${index}</lr-radio>`).join('')}</lr-radio-group>`;
      await settled(host.querySelector('lr-radio-group')!);
      expect(stops(host)).to.deep.equal(['0']);
    });
    const [ten, forty] = [await mount(10), (host.replaceChildren(), await mount(40))];
    expect(forty, `${ten} calls for 10 radios, ${forty} for 40`).to.be.at.most(ten * 4);
  });

  it('reads the start and end content only for the button look', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const reads = await callsOf('assignedAdornmentNodes', async () => {
      host.innerHTML = '<lr-radio value="a"><b slot="start">+</b>A</lr-radio>';
      await radiosOf(host)[0]!.updateComplete;
    });
    expect(reads).to.equal(0);
    const plain = radiosOf(host)[0]!;
    plain.appearance = 'button';
    await plain.updateComplete;
    const part = (name: string): HTMLElement => plain.shadowRoot!.querySelector(`[part~="${name}"]`)!;
    expect([part('start').hidden, part('end').hidden]).to.deep.equal([false, true]);
    plain.insertAdjacentHTML('beforeend', '<b slot="end">!</b>');
    await new Promise((resolve) => setTimeout(resolve));
    await plain.updateComplete;
    expect(part('end').hidden).to.equal(false);
  });

  it('shows the start content of radios that begin with the button look', async () => {
    const host = await fixture<HTMLDivElement>(html`<div>
      <lr-radio appearance="button" value="a"><b slot="start">+</b>A</lr-radio>
      <lr-radio-button value="b"><b slot="start">+</b>B</lr-radio-button></div>`);
    for (const element of host.children) {
      await (element as LyraRadio).updateComplete;
      expect(element.shadowRoot!.querySelector<HTMLElement>('[part~="start"]')!.hidden, element.localName).to.equal(false);
    }
  });
});

it('hands a radio that is valid from the start to the browser only once it is not', async () => {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  const native = ElementInternals.prototype.setValidity;
  let calls = 0;
  ElementInternals.prototype.setValidity = function (...args) { calls += 1; native.apply(this, args); };
  try {
    host.innerHTML = '<lr-radio-group label="Plan"><lr-radio value="a">A</lr-radio><lr-radio value="b">B</lr-radio></lr-radio-group>';
    await settled(host.querySelector('lr-radio-group')!);
    expect(calls).to.equal(0);
    const alone = radio('c');
    alone.required = true;
    host.append(alone);
    expect([calls > 0, alone.validity.valueMissing]).to.deep.equal([true, true]);
    host.querySelector('lr-radio-group')!.append(alone);
    expect([alone.validity.valid, alone.matches(':state(valid)'), alone.matches(':state(required)')]).to.deep.equal([true, true, true]);
  } finally {
    ElementInternals.prototype.setValidity = native;
  }
});

describe('radios joining before the first render', () => {
  const group = async (attributes = ''): Promise<LyraRadioGroup> => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    host.innerHTML = `<lr-radio-group label="Plan" ${attributes}></lr-radio-group>`;
    return host.querySelector('lr-radio-group')!;
  };

  it('know the state of their group in the same task', async () => {
    const owner = await group('required size="l" name="plan"');
    owner.append(radio('a'), radio('b'), radio('c'));
    expect(radiosOf(owner).map((item) => [item.effectiveName, item.effectiveSize, item.effectiveRequired, item.validity.valid]))
      .to.deep.equal(Array.from({ length: 3 }, () => ['plan', 'l', true, true]));
    expect(radiosOf(owner).every((item) => item.hasAttribute('data-lr-group-size'))).to.equal(true);
    owner.disabled = true;
    owner.append(radio('d'));
    expect(radiosOf(owner).map((item) => item.effectiveDisabled)).to.deep.equal([true, true, true, true]);
    await settled(owner);
    expect(stops(owner)).to.deep.equal([]);
  });

  it('leave the tab stop with the first radio when they are placed in front of it', async () => {
    const owner = await group();
    owner.append(radio('c'));
    owner.prepend(radio('b'));
    owner.prepend(radio('a'));
    expect(radiosOf(owner).map(holdsStop)).to.deep.equal([true, false, false]);
    await settled(owner);
    expect(stops(owner)).to.deep.equal(['a']);
  });

  it('take the tab stop when the radio that had it is hidden or gone', async () => {
    const owner = await group();
    const [first, second] = [radio('a'), radio('b')];
    owner.append(first, second);
    first.hidden = true;
    owner.append(radio('c'));
    expect(radiosOf(owner).map(holdsStop)).to.deep.equal([false, true, false]);
    second.remove();
    owner.append(radio('d'));
    expect(radiosOf(owner).map(holdsStop)).to.deep.equal([false, true, false]);
  });

  it('keep one checked radio and drop the selection of a removed one', async () => {
    const owner = await group('name="plan"');
    const chosen = radio('a', true);
    owner.append(chosen, radio('b', true), radio('c'));
    expect([owner.value, ...radiosOf(owner).map((item) => item.checked)]).to.deep.equal(['a', true, false, false]);
    chosen.remove();
    owner.append(radio('d'));
    expect(owner.value).to.equal('');
  });

  it('answer a value the group is still waiting for', async () => {
    const owner = await group('value="c"');
    owner.append(radio('a'), radio('b'));
    expect(owner.value).to.equal('');
    owner.append(radio('c'));
    expect([owner.value, radiosOf(owner)[2]!.checked]).to.deep.equal(['c', true]);
    await settled(owner);
    expect(stops(owner)).to.deep.equal(['c']);
  });

  it('answer a value the group waits for with a radio that got it after joining', async () => {
    const form = await fixture<HTMLFormElement>(html`<form></form>`);
    const submitted = (): FormDataEntryValue | null => new FormData(form).get('plan');
    const owner = document.createElement('lr-radio-group') as LyraRadioGroup;
    owner.name = 'plan';
    form.append(owner);
    owner.value = 'pro';
    const late = radio('a');
    owner.append(late);
    late.value = 'pro';
    owner.append(radio('basic'));
    expect([owner.value, submitted(), late.checked]).to.deep.equal(['pro', 'pro', true]);
    late.value = 'premium';
    await settled(owner);
    expect([owner.value, submitted()]).to.deep.equal(['premium', 'premium']);
  });

  it('hand their own custom error to the group', async () => {
    const owner = await group();
    const failed = radio('b');
    failed.setCustomValidity('Not available');
    owner.append(radio('a'), failed);
    expect([owner.validationMessage, failed.validity.valid]).to.deep.equal(['Not available', true]);
  });
});

it('a radio that leaves a named slot before the first render joins at once, and leaves the same way', async () => {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  host.innerHTML = '<lr-radio-group label="Plan" name="plan" required><lr-radio slot="hint" value="a">A</lr-radio></lr-radio-group>';
  const owner = host.querySelector('lr-radio-group')!;
  const [item] = radiosOf(owner);
  const state = (): unknown[] => [item!.effectiveName, item!.effectiveRequired, holdsStop(item!)];
  item!.removeAttribute('slot');
  expect(state()).to.deep.equal(['plan', true, true]);
  item!.checked = true;
  expect(owner.value).to.equal('a');
  item!.slot = 'hint';
  expect([owner.value, item!.effectiveRequired]).to.deep.equal(['', false]);
  item!.slot = '';
  expect(owner.value).to.equal('a');
  await settled(owner);
  expect(stops(owner)).to.deep.equal(['a']);
});
