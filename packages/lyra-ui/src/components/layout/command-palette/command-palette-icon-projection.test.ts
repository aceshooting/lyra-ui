import { expect, fixture, html } from '@open-wc/testing';
import { noChange, nothing } from 'lit';
import { classMap } from 'lit/directives/class-map.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import '../../lr-command-palette.js';
import type { LyraCommandPalette } from '../../lr-command-palette.js';

async function renderIcons(icons: Record<string, unknown>): Promise<Record<string, HTMLElement | null>> {
  const commands = Object.entries(icons).map(([commandId, icon]) => ({ commandId, label: commandId, icon }));
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette .commands=${commands}></lr-command-palette>`);
  el.openPalette();
  await el.updateComplete;
  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="command"]')];
  expect(rows.map(row => row.querySelector('[part="label"]')!.textContent)).to.deep.equal(Object.keys(icons));
  return Object.fromEntries(rows.map(row => [
    row.querySelector('[part="label"]')!.textContent!, row.querySelector<HTMLElement>('[part="icon"]'),
  ]));
}

const textOf = (icons: Record<string, HTMLElement | null>): Record<string, string | undefined> =>
  Object.fromEntries(Object.entries(icons).map(([id, icon]) => [id, icon?.textContent?.trim()]));

describe('command palette icon values', () => {
  it('renders lists, nested templates, directives, listeners and elements as leading icons', async () => {
    const holed: unknown[] = [];
    holed[1] = 'x';
    const element = document.createElement('em');
    element.textContent = 'element';
    let clicks = 0;
    const sparse = { ...(unsafeHTML('x') as unknown as Record<string, unknown>), values: new Array(1) };
    const icons = await renderIcons({
      sparse,
      number: 7,
      list: [html`<i>a</i>`, null, 3],
      nested: html`<b>${html`<i>${5}</i>`}${holed}</b>`,
      sentinel: html`<b>${nothing}S${noChange}</b>`,
      classes: html`<b class=${classMap({ on: true, off: false })}>C</b>`,
      raw: unsafeHTML('<u>raw</u>'),
      listener: html`<b @click=${() => { clicks += 1; }}>L</b>`,
      element,
    });
    expect(textOf(icons)).to.deep.equal({
      sparse: '', number: '7', list: 'a3', nested: '5x', sentinel: 'S', classes: 'C', raw: 'raw', listener: 'L', element: 'element',
    });
    expect(icons['classes']!.querySelector('b')!.className.trim()).to.equal('on');
    expect(icons['raw']!.querySelectorAll('u').length).to.equal(1);
    expect(icons['element']!.querySelectorAll('em').length).to.equal(1);
    icons['listener']!.querySelector('b')!.dispatchEvent(new MouseEvent('click'));
    expect(clicks).to.equal(1);
  });

  it('keeps the command but drops an icon that is malformed, oversized or cannot be read safely', async () => {
    let reads = 0;
    const withGetter = (): unknown[] => {
      const values: unknown[] = ['safe'];
      Object.defineProperty(values, 1, { enumerable: true, get: () => { reads += 1; return 'unsafe'; } });
      return values;
    };
    const unreadableLength = (): unknown[] => new Proxy([] as unknown[], {
      getOwnPropertyDescriptor: (target, key) => {
        if (key === 'length') throw new Error('unreadable length');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    let deep: unknown = 'deep';
    for (let depth = 0; depth < 12; depth += 1) deep = [deep];
    const directive = (unsafeHTML('x') as unknown as Record<string, unknown>)['_$litDirective$'];
    const directiveWith = (values: unknown): unknown => ({ ['_$litDirective$']: directive, values });
    const icons = await renderIcons({
      'not a number': Number.NaN,
      callback: () => 'text',
      'plain object': { text: 'x' },
      'symbol in a list': ['a', Symbol('inner')],
      'accessor in a list': withGetter(),
      'unreadable list': unreadableLength(),
      'long list': Array.from({ length: 300 }, () => 'x'),
      'deep list': deep,
      'unknown template type': { ['_$litType$']: 9, strings: [], values: [] },
      'forged template': { ['_$litType$']: 1, strings: ['<b></b>'], values: [] },
      'accessor in a template': html`<b>${withGetter()}</b>`,
      'forged directive': { ['_$litDirective$']: 'unsafeHTML', values: [] },
      'directive without values': { ['_$litDirective$']: directive },
      'accessor in a directive': directiveWith(withGetter()),
      'unreadable directive': directiveWith(unreadableLength()),
      'long directive': directiveWith(Array.from({ length: 300 }, () => 'x')),
    });
    for (const [id, icon] of Object.entries(icons)) expect(icon === null, id).to.equal(true);
    expect(reads).to.equal(0);
  });
});

it('ignores a navigation key pressed after the palette was closed in the same task', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette .commands=${[
    { commandId: 'save', label: 'Save' }, { commandId: 'open', label: 'Open' },
  ]}></lr-command-palette>`);
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('input')!;
  let selected = 0;
  el.addEventListener('lr-select', () => { selected += 1; });
  el.open = false;
  const key = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true });
  input.dispatchEvent(key);
  expect(key.defaultPrevented).to.equal(false);
  expect(selected).to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('[part="command"]').length).to.equal(0);
});

it('shows the number zero and leaves out booleans as a leading icon', async () => {
  expect(textOf(await renderIcons({ zero: 0, off: false, on: true, empty: '' })))
    .to.deep.equal({ zero: '0', off: undefined, on: undefined, empty: undefined });
});
