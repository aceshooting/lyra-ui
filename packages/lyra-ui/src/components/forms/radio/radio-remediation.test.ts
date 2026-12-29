import { aTimeout, expect, fixture, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { SLOT_PRESENCE_UNRESOLVED } from '../../../internal/lyra-element.js';
import type { LyraRadio } from '../../lr-radio.js';
import type { LyraRadioGroup } from '../../lr-radio-group.js';
import type { LyraSwitch } from '../../lr-switch.js';
import '../../lr-radio.js';
import '../../lr-radio-button.js';
import '../../lr-radio-group.js';
import '../../lr-switch.js';

type Control = LyraRadio | LyraRadioGroup | LyraSwitch;
const settle = async (el: Control) => { await el.updateComplete; await aTimeout(0); await el.updateComplete; };
const descriptions = (target: Element): readonly Element[] =>
  (target as Element & { ariaDescribedByElements?: readonly Element[] }).ariaDescribedByElements ?? [];

for (const tag of ['lr-radio', 'lr-radio-button']) {
  for (const grouped of [false, true]) {
    it(`${tag} equal live checked=false remains dirty until ${grouped ? 'group' : 'standalone'} reset`, async () => {
      const form = await fixture<HTMLFormElement>(`<form>${grouped ? '<lr-radio-group name="choice">' : ''}<${tag} name="choice" value="a">Alpha</${tag}>${grouped ? '</lr-radio-group>' : ''}</form>`);
      const el = form.querySelector<LyraRadio>(tag)!;
      await settle(el);
      const changes: string[] = [];
      form.addEventListener('change', () => changes.push('change'));
      form.addEventListener('lr-change', () => changes.push('lr-change'));
      expect(el.checked).to.equal(false);
      el.checked = false;
      el.defaultChecked = true;
      expect(el.defaultChecked).to.equal(true);
      expect(el.checked).to.equal(false);
      expect(new FormData(form).getAll('choice')).to.deep.equal([]);
      await settle(el);
      expect(el.checked).to.equal(false);
      form.reset();
      expect(el.checked).to.equal(true);
      expect(new FormData(form).getAll('choice')).to.deep.equal(['a']);
      expect(changes).to.deep.equal([]);
    });
  }

  it(`${tag} retains pristine default propagation after an owning group synchronizes an unchanged peer`, async () => {
    const group = await fixture<LyraRadioGroup>(`<lr-radio-group name="choice"><${tag} value="a">Alpha</${tag}><${tag} value="b">Beta</${tag}></lr-radio-group>`);
    await settle(group);
    const [a, b] = Array.from(group.querySelectorAll<LyraRadio>(tag));
    if (!a || !b) throw new Error('Expected two radios');
    group.value = 'a';
    expect([a.checked, b.checked]).to.deep.equal([true, false]);
    b.defaultChecked = true;
    expect([a.checked, b.checked]).to.deep.equal([false, true]);
    expect(group.value).to.equal('b');
    const pristine = await fixture<LyraRadio>(`<${tag} checked>Default</${tag}>`);
    expect(pristine.checked).to.equal(true);
    pristine.defaultChecked = false;
    expect(pristine.checked).to.equal(false);
  });
}

for (const [tag, role, local] of [
  ['lr-radio', 'radio', false],
  ['lr-radio-button', 'radio', false],
  ['lr-radio-group', 'radiogroup', true],
  ['lr-switch', 'switch', true],
] as const) {
  it(`${tag} resolves live external descriptions on its semantic owner and keeps local guidance`, async () => {
    const wrapper = await fixture<HTMLElement>(`<div><p id="${tag}-guidance">External</p><${tag} ${local ? 'hint="Hint" error-text="Error"' : ''} aria-describedby="${tag}-guidance missing ${tag}-guidance">Value</${tag}></div>`);
    const el = wrapper.querySelector<Control>(tag)!;
    await settle(el);
    const owner = el.shadowRoot!.querySelector(`[role="${role}"]`)!;
    const source = wrapper.querySelector('p')!;
    await waitUntil(() => descriptions(owner)[0] === source);
    const expected = local ? ['External', 'Error', 'Hint'] : ['External'];
    expect(descriptions(owner).map((node) => node.textContent?.trim())).to.deep.equal(expected);
    const replacement = source.cloneNode(true) as HTMLElement;
    replacement.textContent = 'Replacement';
    source.replaceWith(replacement);
    await waitUntil(() => descriptions(owner)[0] === replacement);
    replacement.remove();
    await waitUntil(() => descriptions(owner).length === (local ? 2 : 0));
    wrapper.prepend(replacement);
    await waitUntil(() => descriptions(owner)[0] === replacement);
    el.removeAttribute('aria-describedby');
    await waitUntil(() => descriptions(owner).length === (local ? 2 : 0));
    el.setAttribute('aria-describedby', replacement.id);
    await waitUntil(() => descriptions(owner)[0] === replacement);
    if (local) {
      (el as LyraRadioGroup | LyraSwitch).hint = '';
      await settle(el);
      expect(descriptions(owner).map((node) => node.textContent?.trim())).to.deep.equal(['Replacement', 'Error']);
    }
    el.remove();
    wrapper.append(el);
    await settle(el);
    await waitUntil(() => descriptions(owner)[0] === replacement);
  });

  it(`${tag} follows unresolved descriptions and ID changes after document adoption`, async () => {
    const el = await fixture<Control>(`<${tag} aria-describedby="adopted-guidance">Value</${tag}>`);
    await settle(el);
    const owner = el.shadowRoot!.querySelector(`[role="${role}"]`)!;
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const frameDocument = frame.contentDocument;
    if (!frameDocument) throw new Error('Expected iframe document');
    try {
      frameDocument.body.append(frameDocument.adoptNode(el));
      const source = frameDocument.createElement('p');
      source.id = 'adopted-guidance';
      source.textContent = 'Adopted';
      frameDocument.body.append(source);
      await waitUntil(() => descriptions(owner)[0] === source);
      expect(descriptions(owner).map((node) => node.textContent)).to.deep.equal(['Adopted']);
      source.id = 'missing';
      await waitUntil(() => descriptions(owner).length === 0);
      source.id = 'adopted-guidance';
      await waitUntil(() => descriptions(owner)[0] === source);
    } finally {
      document.adoptNode(el);
      el.remove();
      frame.remove();
    }
  });
}

it('marks a required radio group user-invalid once focus leaves it without a choice', async () => {
  const wrapper = await fixture<HTMLElement>('<div><lr-radio-group required label="Plan"><lr-radio value="a">A</lr-radio><lr-radio value="b">B</lr-radio></lr-radio-group><button type="button">after</button></div>');
  const group = wrapper.querySelector<LyraRadioGroup>('lr-radio-group')!;
  await settle(group);
  await focusByKeyboard(group.querySelector<LyraRadio>('lr-radio')!);
  expect(group.matches(':state(user-invalid)')).to.equal(false);
  await sendKeys({ press: 'Tab' });
  await group.updateComplete;
  expect(group.matches(':state(user-invalid)')).to.equal(true);
  expect(group.shadowRoot!.querySelector('[role="radiogroup"]')!.getAttribute('aria-invalid')).to.equal('true');
});

it('exposes a standalone required radio as aria-invalid only after interaction', async () => {
  const el = await fixture<LyraRadio>('<lr-radio required name="x" value="a">A</lr-radio>');
  const base = el.shadowRoot!.querySelector('[part~="base"]')!;
  expect(base.getAttribute('aria-invalid')).to.equal('false');
  el.reportValidity();
  await el.updateComplete;
  expect(base.getAttribute('aria-invalid')).to.equal('true');
});

for (const [tag, part] of [['lr-radio', 'circle'], ['lr-radio-button', 'button']] as const) {
  it(`${tag} paints its invalid state through --lr-radio-invalid-border-color`, async () => {
    const el = await fixture<LyraRadio>(`<${tag} required style="--lr-radio-invalid-border-color: rgb(1, 2, 3); --lr-transition-interactive: none">A</${tag}>`);
    el.reportValidity();
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)')).to.equal(true);
    expect(getComputedStyle(el.shadowRoot!.querySelector(`[part~="${part}"]`)!).borderTopColor).to.equal('rgb(1, 2, 3)');
  });
}

it('does not count the blur a fieldset disable forces as interaction', async () => {
  const fieldset = await fixture<HTMLFieldSetElement>('<fieldset><lr-radio required name="x" value="a">A</lr-radio></fieldset>');
  const el = fieldset.querySelector<LyraRadio>('lr-radio')!;
  await settle(el);
  await focusByKeyboard(el);
  fieldset.disabled = true;
  fieldset.disabled = false;
  await settle(el);
  expect(el.matches(':state(user-invalid)')).to.equal(false);
});

it('does not count the control swap of an appearance change as interaction', async () => {
  const el = await fixture<LyraRadio>('<lr-radio required name="x" value="a">A</lr-radio>');
  await settle(el);
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[role="radio"]')!);
  el.appearance = 'button';
  await settle(el);
  expect(el.matches(':state(user-invalid)')).to.equal(false);
});

it('keeps one run observer until the option set changes', async () => {
  const Original = window.ResizeObserver;
  let created = 0;
  window.ResizeObserver = class extends Original {
    constructor(callback: ResizeObserverCallback) {
      super(callback);
      created += 1;
    }
  };
  try {
    const group = await fixture<LyraRadioGroup>('<lr-radio-group orientation="horizontal"><lr-radio-button value="a">A</lr-radio-button><lr-radio-button value="b">B</lr-radio-button></lr-radio-group>');
    await settle(group);
    const before = created;
    const [a, b] = group.querySelectorAll<LyraRadio>('lr-radio-button');
    b!.click();
    await settle(group);
    a!.click();
    await settle(group);
    group.size = 'l';
    await settle(group);
    expect(created).to.equal(before);
  } finally {
    window.ResizeObserver = Original;
  }
});

it('observes sizes only while button radios can join', async () => {
  const Original = window.ResizeObserver;
  const live = new Set<ResizeObserver>();
  window.ResizeObserver = class extends Original {
    override observe(target: Element, options?: ResizeObserverOptions): void {
      if (target.localName === 'lr-radio') live.add(this);
      super.observe(target, options);
    }
    override disconnect(): void {
      live.delete(this);
      super.disconnect();
    }
  };
  try {
    const group = await fixture<LyraRadioGroup>('<lr-radio-group style="--lr-radio-group-option-gap: 0"><lr-radio appearance="button" value="a">A</lr-radio><lr-radio appearance="button" value="b">B</lr-radio></lr-radio-group>');
    await settle(group);
    const [a, b] = group.querySelectorAll<LyraRadio>('lr-radio');
    const runs = (): (string | null)[] => [a!, b!].map((radio) => part(radio, 'base').getAttribute('data-run'));
    expect(live.size, 'vertical').to.equal(0);
    const alone = runs();
    group.orientation = 'horizontal';
    await waitUntil(() => runs().join() === 'start,end', 'the radios never joined');
    expect(live.size, 'horizontal').to.equal(1);
    b!.appearance = 'default';
    await waitUntil(() => live.size === 0, 'the observer stayed');
    b!.appearance = 'button';
    await waitUntil(() => runs().join() === 'start,end', 'the radios never joined again');
    group.orientation = 'vertical';
    await settle(group);
    expect([live.size, runs()]).to.deep.equal([0, alone]);
  } finally {
    window.ResizeObserver = Original;
  }
});

it('reads no rendered style of a radio while the radios connect, and skips one hidden by CSS as tab stop', async () => {
  const wrap = await fixture<HTMLDivElement>('<div></div>');
  const original = window.getComputedStyle;
  let reads = 0;
  window.getComputedStyle = ((element: Element, pseudo?: string | null) => {
    if (element.localName === 'lr-radio') reads += 1;
    return original.call(window, element, pseudo);
  }) as typeof window.getComputedStyle;
  try {
    wrap.innerHTML = '<lr-radio-group label="Plan"><lr-radio value="a" style="display: none">A</lr-radio><lr-radio value="b">B</lr-radio><lr-radio value="c">C</lr-radio></lr-radio-group>';
    expect(reads).to.equal(0);
  } finally {
    window.getComputedStyle = original;
  }
  const group = wrap.firstElementChild as LyraRadioGroup;
  const stops = (): (string | null)[] =>
    [...group.querySelectorAll<LyraRadio>('lr-radio')].map((radio) => part(radio, 'base').getAttribute('tabindex'));
  await settle(group);
  expect(stops()).to.deep.equal(['-1', '0', '-1']);
  const late = document.createElement('lr-radio') as LyraRadio;
  late.value = 'first';
  late.style.display = 'none';
  group.prepend(late);
  await settle(late);
  expect(stops()).to.deep.equal(['-1', '-1', '0', '-1']);
});

it('reads each shared ancestor style once per sync, not once per radio', async () => {
  const items = Array.from({ length: 8 }, (_, index) => `<lr-radio value="${index}">${index}</lr-radio>`).join('');
  const group = await fixture<LyraRadioGroup>(`<lr-radio-group>${items}</lr-radio-group>`);
  await settle(group);
  const original = window.getComputedStyle;
  let reads = 0;
  window.getComputedStyle = ((element: Element, pseudo?: string | null) => {
    if (element === group) reads += 1;
    return original.call(window, element, pseudo);
  }) as typeof window.getComputedStyle;
  try {
    (group as unknown as { syncRadios(): void }).syncRadios();
  } finally {
    window.getComputedStyle = original;
  }
  expect(reads).to.be.lessThan(4);
});

it('emits lr-activate for every activation, after lr-change when the selection moves', async () => {
  const group = await fixture<LyraRadioGroup>('<lr-radio-group value="a"><lr-radio value="a">A</lr-radio><lr-radio value="b">B</lr-radio></lr-radio-group>');
  await settle(group);
  const seen: string[] = [];
  for (const type of ['lr-change', 'lr-activate'] as const) {
    group.addEventListener(type, (event) => seen.push(`${type}:${(event as CustomEvent<{ value: string }>).detail.value}`));
  }
  const [a, b] = group.querySelectorAll<LyraRadio>('lr-radio');
  a!.click();
  b!.click();
  expect(seen).to.deep.equal(['lr-activate:a', 'lr-change:b', 'lr-activate:b']);
  const standalone = await fixture<LyraRadio>('<lr-radio checked value="s">S</lr-radio>');
  let activated = '';
  standalone.addEventListener('lr-activate', (event) => { activated = (event as CustomEvent<{ value: string }>).detail.value; });
  standalone.click();
  expect(activated).to.equal('s');
});

it('dims the group chrome while disabled and outlines the options while invalid', async () => {
  const disabled = await fixture<LyraRadioGroup>('<lr-radio-group disabled label="Plan" hint="Hint" error-text="Error"><lr-radio value="a">A</lr-radio></lr-radio-group>');
  for (const part of ['label', 'hint', 'error']) {
    expect(Number(getComputedStyle(disabled.shadowRoot!.querySelector(`[part~="${part}"]`)!).opacity), part).to.be.below(1);
  }
  const group = await fixture<LyraRadioGroup>('<lr-radio-group required label="Plan"><lr-radio value="a">A</lr-radio></lr-radio-group>');
  const options = group.shadowRoot!.querySelector('[part~="radios"]')!;
  expect(getComputedStyle(options).outlineStyle).to.equal('none');
  group.reportValidity();
  await group.updateComplete;
  expect(getComputedStyle(options).outlineStyle).to.equal('solid');
});

it('makes standalone radios that share a name and form owner mutually exclusive', async () => {
  const form = await fixture<HTMLFormElement>('<form><lr-radio name="plan" value="a">A</lr-radio><lr-radio name="plan" value="b">B</lr-radio><lr-radio value="c">C</lr-radio></form>');
  const [a, b, c] = form.querySelectorAll<LyraRadio>('lr-radio');
  a!.click();
  b!.click();
  c!.click();
  expect([a!.checked, b!.checked, c!.checked]).to.deep.equal([false, true, true]);
  expect(new FormData(form).getAll('plan')).to.deep.equal(['b']);
});

it('keeps option and radio identities equal across a native-listener rewrite', async () => {
  const group = await fixture<LyraRadioGroup>('<lr-radio-group><lr-radio value="a">A</lr-radio><lr-radio value="b">B</lr-radio></lr-radio-group>');
  await settle(group);
  const option = group.querySelector<LyraRadio>('lr-radio')!;
  const details: { value: string; option: LyraRadio; radio: LyraRadio }[] = [];
  for (const name of ['lr-input', 'lr-change', 'lr-activate'] as const) {
    group.addEventListener(name, event => details.push(event.detail));
  }
  group.addEventListener('input', () => { option.value = 'replacement'; });
  option.click();
  expect(details.map(detail => detail.value)).to.deep.equal(['a', 'a', 'a']);
  expect(details.every(detail => detail.option === option && detail.radio === option)).to.equal(true);
});

it('dims the group label while disabled', async () => {
  const group = await fixture<LyraRadioGroup>('<lr-radio-group label="Pick" hint="Hint" disabled><lr-radio value="a">A</lr-radio></lr-radio-group>');
  await settle(group);
  const label = group.shadowRoot!.querySelector<HTMLElement>('[part~="label"]')!;
  expect(Number(getComputedStyle(label).opacity)).to.be.lessThan(1);
});

it('leaves modified arrow keys to the platform and resolves plain arrows through the shared list move', async () => {
  const group = await fixture<LyraRadioGroup>('<lr-radio-group value="a"><lr-radio value="a">A</lr-radio><lr-radio value="b">B</lr-radio></lr-radio-group>');
  await settle(group);
  const [a, b] = group.querySelectorAll<LyraRadio>('lr-radio');
  const press = (init: KeyboardEventInit): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true, ...init });
    a!.dispatchEvent(event);
    return event;
  };
  expect(press({ ctrlKey: true }).defaultPrevented).to.equal(false);
  expect(press({}).defaultPrevented).to.equal(true);
  await settle(group);
  expect(b!.checked).to.equal(true);
});

const part = (el: Element, name: string): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;

it('sizes a button-appearance label with the size tier, exactly like lr-radio-button', async () => {
  const wrap = await fixture<HTMLDivElement>(`<div>
    <lr-radio appearance="button" size="l" value="a">A</lr-radio>
    <lr-radio-button size="l" value="b">B</lr-radio-button>
    <lr-radio appearance="button" size="s" value="c">C</lr-radio>
    <lr-radio appearance="button" size="s" value="d" style="--lr-radio-label-font-size: 31px">D</lr-radio>
  </div>`);
  const [large, button, small, themed] = [...wrap.children] as LyraRadio[];
  await Promise.all([large, button, small, themed].map(el => settle(el!)));
  const fontSize = (el: LyraRadio | undefined) => getComputedStyle(part(el!, 'label')).fontSize;
  expect(fontSize(large)).to.equal(fontSize(button));
  expect(fontSize(small)).to.not.equal(fontSize(large));
  expect(fontSize(themed)).to.equal('31px');
});

it('keeps the invalid edge on a checked radio button under the pointer', async () => {
  const el = await fixture<LyraRadio>('<lr-radio-button checked value="a" style="--lr-radio-invalid-border-color: rgb(1, 2, 3); --lr-transition-interactive: none">A</lr-radio-button>');
  el.setCustomValidity('Unavailable');
  el.reportValidity();
  await settle(el);
  expect(el.matches(':state(user-invalid)')).to.equal(true);
  const button = part(el, 'button');
  try {
    await hoverUntilMatched(button, 'the checked radio button never matched :hover');
    expect(getComputedStyle(button).borderTopColor).to.equal('rgb(1, 2, 3)');
  } finally {
    await resetMouse();
  }
});

it('paints checked radio indicators with system colours under forced colors', async () => {
  const wrap = await fixture<HTMLDivElement>(`<div>
    <lr-radio checked value="a" style="--lr-radio-checked-dot-color: rgb(250, 200, 200); --lr-transition-interactive: none">A</lr-radio>
    <lr-radio-button checked value="b" style="--lr-radio-button-checked-border-color: rgb(250, 200, 200); --lr-transition-interactive: none">B</lr-radio-button>
  </div>`);
  const [radio, button] = [...wrap.children] as LyraRadio[];
  await Promise.all([settle(radio!), settle(button!)]);
  if (!(await enterForcedColors())) return;
  try {
    const dot = getComputedStyle(part(radio!, 'dot'));
    expect(dot.backgroundColor).to.not.equal(getComputedStyle(part(radio!, 'circle')).backgroundColor);
    const chrome = getComputedStyle(part(button!, 'button'));
    expect(chrome.borderTopColor).to.equal(chrome.backgroundColor);
  } finally {
    await setForcedColors('none');
  }
});

it('keeps button adornment wrappers visible while slot presence is unresolved', async () => {
  const el = document.createElement('lr-radio-button') as LyraRadio & Record<symbol, () => boolean>;
  el[SLOT_PRESENCE_UNRESOLVED] = () => true;
  document.body.append(el);
  try {
    await el.updateComplete;
    expect(['start', 'label', 'end'].map(name => part(el, name).hidden)).to.deep.equal([false, false, false]);
  } finally {
    el.remove();
  }
});

it('clears a grouped radio custom error everywhere once the group clears it', async () => {
  const group = await fixture<LyraRadioGroup>('<lr-radio-group label="Plan"><lr-radio value="a">A</lr-radio></lr-radio-group>');
  const radio = group.querySelector<LyraRadio>('lr-radio')!;
  await settle(group);
  radio.setCustomValidity('Unavailable');
  await settle(radio);
  expect(group.customError).to.equal('Unavailable');
  expect(radio.customError).to.equal('Unavailable');
  group.setCustomValidity('');
  await settle(radio);
  expect(radio.customError).to.equal(null);
  expect(radio.hasAttribute('custom-error')).to.equal(false);
  document.body.append(radio);
  try {
    await settle(radio);
    expect(radio.validity.customError, 'a cleared error is not restored on release').to.equal(false);
  } finally {
    radio.remove();
  }
});

it('moves a standalone custom error into the group without leaving a stale attribute', async () => {
  const group = await fixture<LyraRadioGroup>('<lr-radio-group label="Plan"></lr-radio-group>');
  const radio = document.createElement('lr-radio') as LyraRadio;
  radio.value = 'a';
  radio.setCustomValidity('Unavailable');
  expect(radio.getAttribute('custom-error')).to.equal('Unavailable');
  group.append(radio);
  await settle(group);
  expect(group.customError).to.equal('Unavailable');
  expect(radio.hasAttribute('custom-error')).to.equal(false);
  group.resetValidity();
  radio.remove();
  document.body.append(radio);
  try {
    await settle(radio);
    expect(radio.validity.customError).to.equal(false);
  } finally {
    radio.remove();
  }
});

it('keeps focus on the radio, without a blur, when its appearance changes', async () => {
  const el = await fixture<LyraRadio>('<lr-radio value="a">A</lr-radio>');
  await settle(el);
  await focusByKeyboard(part(el, 'base'));
  let blurs = 0;
  el.addEventListener('blur', () => { blurs += 1; });
  el.appearance = 'button';
  await settle(el);
  expect(el.shadowRoot!.activeElement === part(el, 'button')).to.equal(true);
  el.appearance = 'default';
  await settle(el);
  expect(el.shadowRoot!.activeElement === part(el, 'base')).to.equal(true);
  expect(part(el, 'base').hasAttribute('data-run')).to.equal(false);
  expect(blurs).to.equal(0);
});

for (const tag of ['lr-radio', 'lr-radio-group'] as const) {
  it(`${tag} drops aria-invalid while disabled, matching its suppressed invalid states`, async () => {
    const el = await fixture<LyraRadio | LyraRadioGroup>(tag === 'lr-radio'
      ? '<lr-radio value="a">A</lr-radio>'
      : '<lr-radio-group><lr-radio value="a">A</lr-radio></lr-radio-group>');
    await settle(el);
    el.setCustomValidity('Unavailable');
    el.reportValidity();
    await settle(el);
    const semantic = el.shadowRoot!.querySelector(tag === 'lr-radio' ? '[role="radio"]' : '[role="radiogroup"]')!;
    expect(semantic.getAttribute('aria-invalid')).to.equal('true');
    el.disabled = true;
    await settle(el);
    expect(el.matches(':state(user-invalid)')).to.equal(false);
    expect(semantic.getAttribute('aria-invalid')).to.equal('false');
  });
}

it('drops the toolbar below the options, under the field column, with label-placement="start"', async () => {
  const group = await fixture<LyraRadioGroup>(`<lr-radio-group label="Plan" label-placement="start" orientation="horizontal" style="inline-size: 600px">
    <button type="button" slot="toolbar">Filter</button>
    <lr-radio value="a">A</lr-radio>
    <lr-radio value="b">B</lr-radio>
  </lr-radio-group>`);
  await settle(group);
  const toolbar = part(group, 'toolbar').getBoundingClientRect();
  const radios = part(group, 'radios').getBoundingClientRect();
  expect(Math.round(toolbar.top)).to.be.at.least(Math.floor(radios.bottom));
  const filter = group.querySelector('button')!.getBoundingClientRect();
  expect(Math.abs(filter.left - radios.left)).to.be.lessThan(1);
});

it('re-arms membership observation and button run measurement after cross-document adoption', async () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  await new Promise<void>((resolve) => {
    if (iframe.contentDocument?.readyState === 'complete') resolve();
    else iframe.addEventListener('load', () => resolve(), { once: true });
  });
  const group = await fixture<LyraRadioGroup>(`<lr-radio-group label="Plan" orientation="horizontal" style="--lr-radio-group-option-gap: 0">
    <lr-radio-button value="a">A</lr-radio-button>
    <lr-radio-button value="b">B</lr-radio-button>
  </lr-radio-group>`);
  await settle(group);
  const targetDoc = iframe.contentDocument!;
  try {
    targetDoc.body.append(targetDoc.adoptNode(group));
    await settle(group);
    // Exercise the connected adoption branch directly so membership observation and runs must re-arm.
    group.adoptedCallback();
    const added = document.createElement('lr-radio-button') as LyraRadio;
    added.value = 'c';
    added.textContent = 'C';
    group.append(targetDoc.adoptNode(added));
    await added.updateComplete;
    await waitUntil(
      () => part(added, 'base').getAttribute('data-run') === 'end',
      'newly appended radio button never joined the adopted group run',
    );
    const [first, second] = [...group.querySelectorAll<LyraRadio>('lr-radio-button')];
    expect([
      part(first!, 'base').getAttribute('data-run'),
      part(second!, 'base').getAttribute('data-run'),
      part(added, 'base').getAttribute('data-run'),
    ]).to.deep.equal(['start', 'middle', 'end']);
  } finally {
    group.remove();
    iframe.remove();
  }
});

it('keeps every label of an adjacent run on one line', async () => {
  const group = await fixture<HTMLElement>(`
    <lr-radio-group label="Period" orientation="horizontal" style="--lr-radio-group-option-gap: 0">
      <lr-radio-button value="day">Day</lr-radio-button>
      <lr-radio-button value="week">Week</lr-radio-button>
      <lr-radio-button value="month">Month</lr-radio-button>
    </lr-radio-group>
  `);
  const buttons = [...group.querySelectorAll('lr-radio-button')].map((button) => part(button, 'base'));
  await waitUntil(() => buttons[2]!.getAttribute('data-run') === 'end', 'the run should be measured');
  const heights = buttons.map((button) => button.querySelector('[part="label"]')!.getBoundingClientRect().height);
  expect(heights[1]).to.be.closeTo(heights[0]!, 0.5);
  expect(heights[2]).to.be.closeTo(heights[0]!, 0.5);
});

it('keeps the value of a group whose radios are parsed after it over their checked attribute', async () => {
  const group = document.createElement('lr-radio-group') as LyraRadioGroup;
  group.setAttribute('value', 'a');
  const append = (value: string, checked: boolean): void => {
    group.insertAdjacentHTML('beforeend', `<lr-radio value="${value}"${checked ? ' checked' : ''}>${value}</lr-radio>`);
  };
  const state = (): unknown[] => [group.value, ...[...group.querySelectorAll('lr-radio')].map((radio) => radio.checked)];
  document.body.append(group);
  try {
    append('a', false);
    append('b', true);
    await settle(group);
    expect(state()).to.deep.equal(['a', true, false]);
    append('c', true);
    await settle(group);
    expect(state(), 'a checked radio added later').to.deep.equal(['c', false, false, true]);
  } finally {
    group.remove();
  }
});
