import { expect, fixture, html, unsafeStatic } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import '../lr-checkbox.js';
import '../lr-checkbox-group.js';
import '../lr-chip.js';
import '../lr-chip-group.js';
import '../lr-radio.js';
import '../lr-radio-button.js';
import '../lr-radio-group.js';
import '../lr-switch.js';
import '../lr-toggle.js';
import '../lr-toggle-group.js';

type Choice = HTMLElement & {
  checked?: boolean;
  pressed?: boolean;
  selected?: boolean;
  readonly updateComplete: Promise<boolean>;
};

const RETIRED = [
  'lr-checkbox-toggle-request',
  'lr-switch-toggle-request',
  'lr-radio-select-request',
  'lr-checkbox-group-toggle-request',
  'lr-toggle-toggle-request',
  'lr-toggle-group-toggle-request',
  'lr-chip-toggle-request',
];
const SETTLED = ['input', 'change', 'lr-input', 'lr-change', 'lr-chip-change', 'lr-activate'];

interface Case {
  readonly name: string;
  readonly template: TemplateResult;
  /** The control the user acts on. */
  readonly control: string;
  /** The element that raises the request. */
  readonly source: string;
  readonly detail: Record<string, unknown>;
}

const cases: Case[] = [
  { name: 'checkbox', template: html`<lr-checkbox value="a">A</lr-checkbox>`,
    control: 'lr-checkbox', source: 'lr-checkbox', detail: { checked: true, value: 'a' } },
  { name: 'switch', template: html`<lr-switch value="a">A</lr-switch>`,
    control: 'lr-switch', source: 'lr-switch', detail: { checked: true, value: 'a' } },
  { name: 'radio', template: html`<lr-radio value="a">A</lr-radio>`,
    control: 'lr-radio', source: 'lr-radio', detail: { checked: true, value: 'a' } },
  { name: 'radio button', template: html`<lr-radio-button value="a">A</lr-radio-button>`,
    control: 'lr-radio-button', source: 'lr-radio-button', detail: { checked: true, value: 'a' } },
  { name: 'toggle', template: html`<lr-toggle value="a">A</lr-toggle>`,
    control: 'lr-toggle', source: 'lr-toggle', detail: { pressed: true, value: 'a' } },
  { name: 'chip', template: html`<lr-chip toggleable value="a">A</lr-chip>`,
    control: 'lr-chip', source: 'lr-chip', detail: { selected: true, value: 'a' } },
  { name: 'checkbox group',
    template: html`<lr-checkbox-group label="G"><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group>`,
    control: 'lr-checkbox', source: 'lr-checkbox-group', detail: { value: ['a'], previousValue: [] } },
  { name: 'toggle group',
    template: html`<lr-toggle-group label="G"><lr-toggle value="a">A</lr-toggle></lr-toggle-group>`,
    control: 'lr-toggle', source: 'lr-toggle-group', detail: { value: ['a'], previousValue: [] } },
  { name: 'radio group',
    template: html`<lr-radio-group label="G"><lr-radio value="a">A</lr-radio></lr-radio-group>`,
    control: 'lr-radio', source: 'lr-radio-group', detail: { value: 'a' } },
  { name: 'chip group',
    template: html`<lr-chip-group aria-label="G" selection="multiple"><lr-chip value="a">A</lr-chip></lr-chip-group>`,
    control: 'lr-chip', source: 'lr-chip', detail: { selected: true, value: 'a' } },
];

const isOn = (el: Choice): boolean => Boolean(el.checked ?? el.pressed ?? el.selected);
const inner = (el: Choice): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>('[role="checkbox"], [role="switch"], [role="radio"], button')!;
const ariaState = (el: Choice): string | null =>
  inner(el).getAttribute('aria-checked') ?? inner(el).getAttribute('aria-pressed');

async function mount(template: TemplateResult, control: string): Promise<{ outside: HTMLElement; el: Choice }> {
  const outside = await fixture<HTMLElement>(html`<div>${template}</div>`);
  const el = outside.querySelector<Choice>(control)!;
  // A chip becomes toggleable from its group, one update after the first render.
  for (let turn = 0; turn < 3; turn += 1) {
    await el.updateComplete;
    await new Promise(requestAnimationFrame);
  }
  return { outside, el };
}

for (const { name, template, control, source, detail } of cases) {
  describe(`${name} lr-change-request`, () => {
    it('reaches an outside listener once per user action in each phase, under this name only', async () => {
      const { outside, el } = await mount(template, control);
      const seen: string[] = [];
      let request: CustomEvent<Record<string, unknown>> | undefined;
      const heard = (phase: string) => (event: Event): void => {
        seen.push(`${phase}:${(event.target as Element).localName}:${String(isOn(el))}`);
        request = event as CustomEvent<Record<string, unknown>>;
      };
      outside.addEventListener('lr-change-request', heard('capture'), true);
      outside.addEventListener('lr-change-request', heard('bubble'));
      for (const type of RETIRED) outside.addEventListener(type, () => seen.push(type), true);

      inner(el).click();
      await el.updateComplete;

      expect(seen).to.deep.equal([`capture:${source}:false`, `bubble:${source}:false`]);
      expect(request!.cancelable).to.equal(true);
      for (const [key, value] of Object.entries(detail)) {
        expect(JSON.stringify(request!.detail[key]), key).to.equal(JSON.stringify(value));
      }
      expect(isOn(el)).to.equal(true);
    });

    it('keeps state, rendered state and focus when an outside listener refuses it', async () => {
      const { outside, el } = await mount(template, control);
      const settled: string[] = [];
      for (const type of SETTLED) outside.addEventListener(type, () => settled.push(type));
      for (const capture of [true, false]) {
        const refuse = (event: Event): void => event.preventDefault();
        outside.addEventListener('lr-change-request', refuse, capture);
        await focusByKeyboard(inner(el));
        inner(el).click();
        await el.updateComplete;
        expect(isOn(el), `capture ${String(capture)}`).to.equal(false);
        expect(ariaState(el)).to.equal('false');
        expect(document.activeElement === el, 'focus stays').to.equal(true);
        expect(settled).to.deep.equal([]);
        outside.removeEventListener('lr-change-request', refuse, capture);
      }
    });
  });
}

it('a listener for a retired choice request can no longer refuse the change', async () => {
  for (const { template, control } of cases) {
    const { outside, el } = await mount(template, control);
    for (const type of RETIRED) outside.addEventListener(type, (event) => event.preventDefault(), true);
    inner(el).click();
    await el.updateComplete;
    expect(isOn(el), control).to.equal(true);
  }
});

it('restores a checked and mixed checkbox exactly when its request is refused', async () => {
  const { outside, el } = await mount(html`<lr-checkbox checked indeterminate>A</lr-checkbox>`, 'lr-checkbox');
  outside.addEventListener('lr-change-request', (event) => event.preventDefault());
  inner(el).click();
  await el.updateComplete;
  expect(el.checked).to.equal(true);
  expect((el as Choice & { indeterminate: boolean }).indeterminate).to.equal(true);
  expect(inner(el).getAttribute('aria-checked')).to.equal('mixed');
});

for (const [kind, option] of [['checkbox-group', 'checkbox'], ['toggle-group', 'toggle']] as const) {
  it(`only the nearest ${kind} raises the request for a nested option`, async () => {
    const [groupTag, optionTag] = [unsafeStatic(`lr-${kind}`), unsafeStatic(`lr-${option}`)];
    const { outside, el } = await mount(html`<${groupTag} id="outer" label="Outer">
      <${optionTag} value="o">O</${optionTag}>
      <${groupTag} id="inner" label="Inner"><${optionTag} class="nested" value="i">I</${optionTag}></${groupTag}>
    </${groupTag}>`, '.nested');
    const targets: string[] = [];
    outside.addEventListener('lr-change-request', (event) => targets.push((event.target as Element).id), true);
    inner(el).click();
    await el.updateComplete;
    expect(targets).to.deep.equal(['inner']);
    expect(isOn(el)).to.equal(true);
    expect([...outside.querySelector<HTMLElement & { value: readonly string[] }>('#outer')!.value]).to.deep.equal([]);
  });

  it(`a listener that writes the option itself still wins inside a ${kind}`, async () => {
    const [groupTag, optionTag] = [unsafeStatic(`lr-${kind}`), unsafeStatic(`lr-${option}`)];
    const { outside, el } = await mount(
      html`<${groupTag} label="G"><${optionTag} value="a">A</${optionTag}></${groupTag}>`, `lr-${option}`);
    const settled: string[] = [];
    outside.addEventListener('lr-change', () => settled.push('lr-change'));
    outside.addEventListener('lr-change-request', () => {
      if (option === 'checkbox') el.checked = false;
      else el.pressed = false;
    });
    inner(el).click();
    await el.updateComplete;
    expect(isOn(el)).to.equal(false);
    expect(settled).to.deep.equal([]);
  });

  it(`an option appended to a ${kind} in the same task already answers through the group`, async () => {
    const { outside, el: group } = await mount(html`<${unsafeStatic(`lr-${kind}`)} label="G"></${unsafeStatic(`lr-${kind}`)}>`, `lr-${kind}`);
    const standalone = await fixture<HTMLElement>(html`<div><${unsafeStatic(`lr-${option}`)} value="a">A</${unsafeStatic(`lr-${option}`)}></div>`);
    const el = standalone.querySelector<Choice>(`lr-${option}`)!;
    await el.updateComplete;
    const sources: string[] = [];
    outside.addEventListener('lr-change-request', (event) => sources.push((event.target as Element).localName), true);
    group.append(el);
    inner(el).click();
    expect(sources).to.deep.equal([`lr-${kind}`]);
  });
}
