import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraPivotTable } from '../../lr-pivot-table.js';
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
