import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-dashboard-grid.js';
import type { LyraDashboardGrid } from '../../lr-dashboard-grid.js';
import type { LyraDashboardCell } from './layout.js';

const layout = (...ids: string[]): LyraDashboardCell[] => ids.map((cellId, index) => ({ cellId, x: index * 2, y: 0, w: 2, h: 1 }));
const cells = (grid: LyraDashboardGrid): HTMLElement[] => [...grid.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')];
const focusedCell = (grid: LyraDashboardGrid): string | null => grid.shadowRoot!.activeElement?.getAttribute('data-cell-id') ?? null;

async function mount(): Promise<{ grid: LyraDashboardGrid; button: HTMLButtonElement }> {
  const root = await fixture<HTMLElement>(html`<div><button>Outside</button><lr-dashboard-grid cells-draggable .layout=${layout('a', 'b', 'c')}></lr-dashboard-grid></div>`);
  const grid = root.querySelector<LyraDashboardGrid>('lr-dashboard-grid')!;
  await grid.updateComplete;
  return { grid, button: root.querySelector('button')! };
}

function press(target: HTMLElement, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

describe('lr-dashboard-grid cells that went stale', () => {
  it('ignores navigation and movement keys from a cell the new layout no longer holds', async () => {
    const { grid } = await mount();
    const moves: string[] = [];
    grid.addEventListener('lr-cell-move', event => { moves.push(event.detail.cellId); });
    const removed = cells(grid)[1]!;
    removed.focus();
    grid.layout = layout('a', 'c');
    expect(press(removed, 'ArrowRight').defaultPrevented).to.equal(false);
    expect(press(removed, 'ArrowDown', { ctrlKey: true }).defaultPrevented).to.equal(false);
    expect(moves).to.deep.equal([]);
    await grid.updateComplete;
    const kept = cells(grid)[0]!;
    kept.focus();
    expect(press(kept, 'ArrowDown', { ctrlKey: true }).defaultPrevented).to.equal(true);
    expect(moves).to.deep.equal(['a']);
  });

  it('does not take focus back from where it went before a cell move settled', async () => {
    const { grid, button } = await mount();
    const [first, , third] = cells(grid);
    first!.focus();
    press(first!, 'ArrowRight');
    button.focus();
    await grid.updateComplete;
    expect(document.activeElement === button).to.equal(true);

    first!.focus();
    await grid.updateComplete;
    press(first!, 'End');
    await grid.updateComplete;
    expect(focusedCell(grid)).to.equal(third!.getAttribute('data-cell-id'));
  });

  it('keeps one default widget per cell when a default widget was relabelled as another cell', async () => {
    const { grid } = await mount();
    const defaults = (): (string | null)[] => [...grid.children].map(child => child.getAttribute('slot'));
    expect(defaults()).to.deep.equal(['cell-a', 'cell-b', 'cell-c']);
    grid.children[1]!.setAttribute('data-cell-id', 'a');
    grid.layout = layout('a', 'b', 'c').reverse();
    await grid.updateComplete;
    expect(defaults().sort()).to.deep.equal(['cell-a', 'cell-b', 'cell-c']);
  });

  it('leaves focus inside a cell the new layout keeps', async () => {
    const grid = await fixture<LyraDashboardGrid>(html`<lr-dashboard-grid .layout=${layout('a', 'b')}>
      <button cell-id="a">Inside a</button><button cell-id="b">Inside b</button></lr-dashboard-grid>`);
    const [inside, other] = [...grid.querySelectorAll<HTMLButtonElement>('button')];
    inside!.focus();
    other!.remove();
    grid.layout = layout('a');
    await grid.updateComplete;
    expect(document.activeElement === inside).to.equal(true);
  });

  it('leaves focus on a control that is not in a cell when the layout changes', async () => {
    const { grid } = await mount();
    grid.layout = [];
    await grid.updateComplete;
    grid.tabIndex = -1;
    grid.focus();
    grid.layout = layout('a', 'b');
    await grid.updateComplete;
    expect(document.activeElement === grid).to.equal(true);
    expect(cells(grid).length).to.equal(2);
  });
});
