import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import '../../lr-filter-bar.js';
import '../../lr-select.js';
import '../../lr-combobox.js';
import '../../lr-dropdown.js';
import '../../lr-dropdown-item.js';
import '../../lr-date-input.js';
import '../../lr-input.js';
import '../../lr-button.js';
import '../../lr-number-input.js';
import '../../lr-textarea.js';
import '../../lr-token-input.js';
import '../../lr-phone-input.js';
import '../../lr-search-query-input.js';
import '../../lr-known-date.js';
import '../../lr-tree-select.js';
import '../../lr-locale-picker.js';
import '../../lr-time-input.js';
import '../../lr-date-time-input.js';
import '../../lr-period-picker.js';
import '../../lr-country-picker.js';
import '../../lr-currency-picker.js';
import '../../lr-time-zone-picker.js';
import '../../lr-model-select.js';
import '../../lr-voice-picker.js';
import '../../lr-otp-input.js';
import type { LyraFilterBar, LyraFilterBarFilterDefinition } from '../../lr-filter-bar.js';

const options = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }];
const filters: LyraFilterBarFilterDefinition[] = [
  { filterId: 'select', label: 'Select', type: 'select', options },
  { filterId: 'combo', label: 'Combo', type: 'combobox', options, size: 's' },
  { filterId: 'date', label: 'Date', type: 'date' },
  { filterId: 'text', label: 'Text', type: 'text', size: 'l' },
  { filterId: 'menu', label: 'Menu', type: 'checkbox-menu', options },
];

async function mount(style: string): Promise<LyraFilterBar> {
  const el = await fixture<LyraFilterBar>(html`<lr-filter-bar style=${style} .filters=${filters}></lr-filter-bar>`);
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="filter-control"]').length >= 5
    && el.shadowRoot!.querySelector('.checkbox-menu lr-button') !== null, 'every filter control renders');
  await el.updateComplete;
  return el;
}

const controls = (el: LyraFilterBar): HTMLElement[] => [
  ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="filter-control"], .checkbox-menu lr-button, [part="reset-button"]'),
].filter((control) => control.localName.includes('-') && control.localName !== 'lr-dropdown');
const height = (control: HTMLElement): string => getComputedStyle(control).getPropertyValue('--lr-form-control-height').trim();

describe('lr-filter-bar control height and font tokens', () => {
  it('gives every filter type and the reset button one height and field font size', async () => {
    const el = await mount('--lr-filter-bar-control-height: 30px; --lr-filter-bar-control-font-size: 19px');
    const all = controls(el);
    expect(all.length).to.be.at.least(5);
    expect(all.filter((control) => height(control) === '').map((control) => control.localName)).to.deep.equal([]);
    expect(all.map(height)).to.deep.equal(all.map(() => '30px'));
    const input = el.shadowRoot!.querySelector('lr-input')!;
    expect(getComputedStyle(input.shadowRoot!.querySelector('[part="input"]')!).fontSize).to.equal('19px');
    const wrapper = input.shadowRoot!.querySelector('[part~="input-wrapper"]')!;
    expect(wrapper.getBoundingClientRect().height).to.be.closeTo(30, 0.5);
    const trigger = el.shadowRoot!.querySelector('.checkbox-menu lr-button')!;
    expect(getComputedStyle(trigger.shadowRoot!.querySelector('[part~="base"]')!).fontSize).to.equal('19px');
    for (const name of ['--_lr-select-font-size', '--_lr-combobox-font-size', '--_lr-date-input-font-size']) {
      expect(all.some((control) => getComputedStyle(control).getPropertyValue(name).trim() === '19px'), name).to.equal(true);
    }
  });

  it('applies to the Lyra controls that a custom filter renders', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
      style="--lr-filter-bar-control-height: 30px; --lr-filter-bar-control-font-size: 19px"
      .filters=${[{
        filterId: 'own', label: 'Own', type: 'custom', custom: {
          render: () => html`<span><lr-input aria-label="Own"></lr-input></span>`,
          adapter: { valueFromEvent: () => '', isEmpty: () => true, clearValue: '' },
        },
      }] as unknown as LyraFilterBarFilterDefinition[]}
    ></lr-filter-bar>`);
    await waitUntil(() => el.shadowRoot!.querySelector('lr-input')?.shadowRoot?.querySelector('[part="input"]') != null, 'the custom control');
    const root = el.shadowRoot!.querySelector('lr-input')!.shadowRoot!;
    expect(getComputedStyle(root.querySelector('[part="input"]')!).fontSize).to.equal('19px');
    expect(root.querySelector('[part~="input-wrapper"]')!.getBoundingClientRect().height).to.be.closeTo(30, 0.5);
  });

  it('sizes every kind of text field in a custom filter and keeps their tiers while unset', async () => {
    const names = ['input', 'number-input', 'textarea', 'token-input', 'phone-input', 'search-query-input', 'known-date',
      'select', 'combobox', 'date-input', 'tree-select', 'locale-picker', 'time-input', 'date-time-input', 'period-picker',
      'country-picker', 'currency-picker', 'time-zone-picker', 'model-select', 'voice-picker', 'otp-input'];
    const definition = [{
      filterId: 'own', label: 'Own', type: 'custom', custom: {
        render: () => html`<div>${names.map(markup)}</div>`,
        adapter: { valueFromEvent: () => '', isEmpty: () => true, clearValue: '' },
      },
    }] as unknown as LyraFilterBarFilterDefinition[];
    const markup = (name: string) => unsafeHTML(`<lr-${name}${name === 'period-picker' ? ' aria-label' : ' size="s" label'}="${name}"${name === 'locale-picker' ? ' without-flags' : ''}></lr-${name}>`);
    // The visible text of the field; some controls are composed of another Lyra field.
    const field = (control: Element): Element | null | undefined => {
      const root = control.shadowRoot;
      if (/date-time|country|currency|time-zone/.test(control.localName)) {
        const inner = root?.querySelector('lr-combobox, lr-select, lr-date-input');
        return inner && field(inner);
      }
      return root?.querySelector(/select|picker/.test(control.localName) ? '[part~="trigger"], [part="combobox"]' : control.localName === 'lr-known-date' ? '[part~="field-input"]'
        : /otp|time-input/.test(control.localName) ? '[part~="segment"]' : 'input:not([type="hidden"]), textarea');
    };
    const sizes = async (style: string): Promise<Record<string, string>> => {
      const el = await fixture<LyraFilterBar>(html`<lr-filter-bar style=${style} .filters=${definition}></lr-filter-bar>`);
      const all = (): HTMLElement[] => names.map((name) => el.shadowRoot!.querySelector<HTMLElement>(`lr-${name}`)!);
      await waitUntil(() => all().every((control) => control && field(control)), 'every custom control renders');
      return Object.fromEntries(all().map((control) => [control.localName, getComputedStyle(field(control)!).fontSize]));
    };
    const plain = await fixture<HTMLElement>(html`<div>${names.map(markup)}</div>`);
    for (const control of plain.children) await waitUntil(() => field(control), `${control.localName} renders`);
    const own = Object.fromEntries([...plain.children].map((control) => [control.localName, getComputedStyle(field(control)!).fontSize]));
    expect(await sizes('')).to.deep.equal(own);
    expect(await sizes('--lr-filter-bar-control-font-size: 19px')).to.deep.equal(Object.fromEntries(names.map((name) => [`lr-${name}`, '19px'])));
  });

  it('spaces the active filter row independently of the controls row', async () => {
    const el = await mount('--lr-filter-bar-row-gap: 2px; --lr-filter-bar-gap: 13px');
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    const controls = el.shadowRoot!.querySelector('[part="controls"]')!;
    expect(getComputedStyle(base).rowGap).to.equal('2px');
    expect(getComputedStyle(controls).gap).to.equal('13px');
    el.style.removeProperty('--lr-filter-bar-row-gap');
    const defaults = getComputedStyle(base).rowGap;
    el.style.setProperty('--lr-filter-bar-row-gap', 'var(--lr-space-s)');
    expect(getComputedStyle(base).rowGap).to.equal(defaults);
  });

  it('keeps each control on its own tier and an ancestor font token while unset', async () => {
    const el = await mount('--lr-input-font-size: 21px');
    const byId = (id: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part~="field-${id}"] [part="filter-control"]`)!;
    const plain = document.createElement('lr-input');
    plain.size = 'l';
    el.parentElement!.append(plain);
    await plain.updateComplete;
    expect(height(byId('text'))).to.equal(height(plain));
    plain.size = 'm';
    await plain.updateComplete;
    expect(height(byId('select'))).to.equal(height(plain));
    const input = el.shadowRoot!.querySelector('lr-input')!;
    expect(getComputedStyle(input.shadowRoot!.querySelector('[part="input"]')!).fontSize).to.equal('21px');
  });

  it('treats a height tier set on an ancestor as the same control does outside the bar', async () => {
    const el = await mount('--lr-form-control-height-m: 70px');
    for (const control of controls(el).filter((item) => !item.hasAttribute('size') || item.getAttribute('size') === 'm')) {
      const plain = document.createElement(control.localName);
      const box = document.createElement('div');
      box.style.setProperty('--lr-form-control-height-m', '70px');
      box.append(plain);
      el.parentElement!.append(box);
      await (plain as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
      expect(height(control), control.localName).to.equal(height(plain));
    }
  });

  it('themes active-filter chips and leading control adornments through public tokens', async () => {
    const iconFilters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'select', label: 'Select', type: 'select', options, icon: 'S' },
      { filterId: 'text', label: 'Text', type: 'text', icon: 'T' },
      { filterId: 'menu', label: 'Menu', type: 'checkbox-menu', options, icon: 'M' },
    ];
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar
        .filters=${iconFilters}
        .value=${{ select: 'a', text: 'hello' }}
        style="
          --lr-filter-bar-chip-gap: 11px;
          --lr-filter-bar-chip-font-size: 15px;
          --lr-filter-bar-chip-padding: 3px 9px;
          --lr-filter-bar-control-start-color: rgb(14, 52, 91);
        "
      ></lr-filter-bar>
    `);
    await waitUntil(
      () => el.shadowRoot!.querySelectorAll('[part="chip"]').length === 2 &&
        el.shadowRoot!.querySelector('.checkbox-menu lr-button') !== null,
      'chips and controls render',
    );
    await el.updateComplete;

    const activeRow = el.shadowRoot!.querySelector<HTMLElement>('[part="active-filters"]')!;
    const chips = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('[part="chips"]')!;
    await chips.updateComplete;
    const chip = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('[part="chip"]')!;
    await chip.updateComplete;
    const chipBase = chip.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const chipsBase = chips.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;

    expect(getComputedStyle(activeRow).gap).to.equal('11px');
    expect(getComputedStyle(chipsBase).gap).to.equal('11px');
    expect(getComputedStyle(chipBase).fontSize).to.equal('15px');
    expect(getComputedStyle(chipBase).paddingBlockStart).to.equal('3px');
    expect(getComputedStyle(chipBase).paddingInlineStart).to.equal('9px');

    const input = el.shadowRoot!.querySelector<HTMLElement>('lr-input')!;
    const select = el.shadowRoot!.querySelector<HTMLElement>('lr-select')!;
    const menuTrigger = el.shadowRoot!.querySelector<HTMLElement>('.checkbox-menu lr-button')!;
    expect(getComputedStyle(input.shadowRoot!.querySelector('[part="start"]')!).color).to.equal('rgb(14, 52, 91)');
    expect(getComputedStyle(select.shadowRoot!.querySelector('[part="start"]')!).color).to.equal('rgb(14, 52, 91)');
    expect(getComputedStyle(menuTrigger.shadowRoot!.querySelector('[part~="start"]')!).color).to.equal('rgb(14, 52, 91)');

    el.style.removeProperty('--lr-filter-bar-control-start-color');
    expect(getComputedStyle(input.shadowRoot!.querySelector('[part="start"]')!).color).to.not.equal('rgb(14, 52, 91)');
  });
});
