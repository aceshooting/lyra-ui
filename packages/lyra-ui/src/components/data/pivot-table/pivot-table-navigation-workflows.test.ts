import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraPivotTable } from '../../lr-pivot-table.js';
import '../../../translations/ar.js';
import '../../lr-pivot-table.js';

const fields = ['region', 'city', 'store', 'channel'].map(id => ({ id, label: id }));
const data = [
  { region: 'North', city: 'Oslo', store: 'Depot', channel: 'Retail' },
  { region: 'North', city: 'Oslo', store: 'Market', channel: 'Retail' },
  { region: 'South', city: 'Lima', store: 'Shop', channel: 'Online' },
];

async function mount(direction: 'ltr' | 'rtl') {
  return fixture<LyraPivotTable>(html`<lr-pivot-table with-builder dir=${direction}
    .fields=${fields} .data=${data} .rows=${['region', 'city', 'store']}></lr-pivot-table>`);
}

for (const direction of ['ltr', 'rtl'] as const) {
  it(`returns keyboard focus from a collapsed nested group to its parent in ${direction}`, async () => {
    const pivot = await mount(direction);
    const root = pivot.shadowRoot!;
    const toggle = (label: string) => [...root.querySelectorAll<HTMLButtonElement>('[part~="toggle"]')]
      .find(button => button.textContent?.trim() === label)!;
    const collapsed: string[][] = [];
    pivot.addEventListener('lr-pivot-toggle', event => { collapsed.push(event.detail.path.map(String)); });
    const towardParent = direction === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    const awayFromParent = direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    await focusByKeyboard(toggle('Oslo'));
    await sendKeys({ press: towardParent });
    await pivot.updateComplete;
    expect(toggle('Oslo').getAttribute('aria-expanded')).to.equal('false');
    await sendKeys({ press: towardParent });
    await pivot.updateComplete;
    expect(root.activeElement === toggle('North')).to.equal(true);
    expect(root.querySelectorAll('[part~="toggle"][tabindex="0"]').length).to.equal(1);
    expect(collapsed).to.deep.equal([['North', 'Oslo']]);

    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ press: awayFromParent });
    await pivot.updateComplete;
    expect(toggle('Oslo').getAttribute('aria-expanded')).to.equal('true');
    await sendKeys({ press: 'ArrowUp' });
    expect(root.activeElement === toggle('North')).to.equal(true);
    expect(collapsed).to.deep.equal([['North', 'Oslo'], ['North', 'Oslo']]);
  });
}

it('keeps a field drag active while another control owns Escape, then cancels on plain Escape', async () => {
  const pivot = await mount('ltr');
  const root = pivot.shadowRoot!;
  const chip = root.querySelector<HTMLElement>('[data-chip="f:channel"]')!;
  const bounds = chip.getBoundingClientRect();
  const x = Math.round(bounds.left + bounds.width / 2);
  const y = Math.round(bounds.top + bounds.height / 2);
  let commits = 0;
  pivot.addEventListener('lr-pivot-config-change', () => { commits += 1; });
  await focusByKeyboard(chip);
  await sendMouse({ type: 'move', position: [x, y] });
  await sendMouse({ type: 'down' });
  try {
    await sendMouse({ type: 'move', position: [x + 14, y] });
    await waitUntil(() => chip.part.contains('chip-dragging'), 'drag has started');
    chip.addEventListener('keydown', event => event.preventDefault(), { once: true });
    await sendKeys({ press: 'Escape' });
    await pivot.updateComplete;
    expect(chip.part.contains('chip-dragging'), 'a consumed Escape leaves the drag active').to.equal(true);
    for (const init of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { shiftKey: true }, { isComposing: true }]) {
      const ownedKey = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init });
      chip.dispatchEvent(ownedKey);
      expect(ownedKey.defaultPrevented).to.equal(false);
    }
    await pivot.updateComplete;
    expect(chip.part.contains('chip-dragging')).to.equal(true);
    await sendKeys({ press: 'Escape' });
    await pivot.updateComplete;
    expect(chip.part.contains('chip-dragging')).to.equal(false);
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
  expect(pivot.rows).to.deep.equal(['region', 'city', 'store']);
  expect(commits).to.equal(0);
});

it('keeps the values during a focus move and renews them with every other change', async () => {
  let suffix = '';
  const labelled = fields.map(field => field.id === 'city' ? { ...field, format: (value: unknown) => `${String(value)}${suffix}` } : field);
  const pivot = await fixture<LyraPivotTable>(html`<lr-pivot-table with-builder .fields=${labelled} .data=${data}
    .rows=${['region', 'city']} .columns=${['channel']}></lr-pivot-table>`);
  const root = pivot.shadowRoot!;
  const body = () => root.querySelector('tbody')!;
  const markup = () => body().innerHTML.replace(/<!--.*?-->/g, '');
  let reads = 0;
  const gridFor = pivot['gridFor'].bind(pivot);
  // One stand-in per grid, so that it is the same object as long as the grid is.
  const counted = new WeakMap<object, ReturnType<typeof gridFor>>();
  pivot['gridFor'] = model => {
    const grid = gridFor(model);
    if (!counted.has(grid)) {
      counted.set(grid, new Proxy(grid, {
        get: (target, key) => {
          if (key === 'value') reads += 1;
          return Reflect.get(target, key) as unknown;
        },
      }));
    }
    return counted.get(grid)!;
  };
  const read = async () => { await pivot.updateComplete; const count = reads; reads = 0; return count; };
  pivot.requestUpdate();
  await read();

  await focusByKeyboard(root.querySelector<HTMLElement>('[data-chip="r:region"]')!);
  suffix = '!';
  await sendKeys({ press: 'ArrowDown' });
  expect(await read()).to.equal(0);
  expect(root.querySelector('[part~="chip"][tabindex="0"]')!.getAttribute('data-chip')).to.equal('c:channel');
  expect(body().textContent, 'the format function of the caller runs with every render').to.include('Oslo!');
  await focusByKeyboard(root.querySelectorAll<HTMLElement>('[part~="toggle"]')[1]!);
  expect(await read()).to.equal(0);
  expect(root.querySelectorAll('[part~="toggle"][tabindex="0"]').length).to.equal(1);
  const partial = markup();
  pivot['gridMemo'] = undefined;
  pivot.requestUpdate();
  expect(await read()).to.be.greaterThan(0);
  expect(markup()).to.equal(partial);

  for (const [name, change, text] of [
    ['data', () => { pivot.data = [...data, { region: 'East', city: 'Kyoto', store: 'Hall', channel: 'Online' }]; }, 'Kyoto!'],
    ['texts', () => { pivot.strings = { pivotTableGrandTotal: 'Everything' }; }, 'Everything'],
    ['language', () => { pivot.locale = 'ar-EG'; }, new Intl.NumberFormat('ar-EG').format(2)],
  ] as const) {
    pivot['activeChip'] = null;
    change();
    expect(await read(), name).to.be.greaterThan(0);
    expect(body().textContent, name).to.include(text);
  }
});
