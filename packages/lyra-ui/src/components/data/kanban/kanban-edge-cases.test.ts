import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { twoFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { cellKey, columnCount, type KanbanModel, type LyraKanbanCard, type LyraKanbanColumn, type LyraKanbanLane } from './kanban-model.js';
import type { LyraKanban } from './kanban.class.js';
import '../../lr-kanban.js';

const COLUMNS: LyraKanbanColumn[] = [
  { id: 'todo', label: 'To do', limit: 3 },
  { id: 'doing', label: 'Doing', limit: 1 },
  { id: 'done', label: 'Done' },
];

const LANES: LyraKanbanLane[] = [
  { id: 'urgent', label: 'Urgent' },
  { id: 'normal', label: 'Normal' },
];

const manyCards = (count: number, column = 'todo'): LyraKanbanCard[] =>
  Array.from({ length: count }, (_, index) => ({ id: `${column}-${index}`, column, label: `Card ${index}` }));

const card = (el: LyraKanban, id: string): HTMLElement | undefined =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-card-id]')].find((node) => node.dataset['cardId'] === id);

const pointer = (x: number, y: number, extra: PointerEventInit = {}): PointerEventInit => ({
  bubbles: true,
  composed: true,
  pointerId: 21,
  isPrimary: true,
  button: 0,
  buttons: 1,
  clientX: x,
  clientY: y,
  ...extra,
});

describe('lr-kanban edge cases', () => {
  it('re-observes windowed stride when renderCard changes before and after measurement and handles cell height resize', async () => {
    const el = await fixture<LyraKanban>(html`
      <lr-kanban virtualize-threshold="20" .columns=${COLUMNS} .cards=${[...manyCards(80, 'todo'), { id: 'other', column: 'done', label: 'Other' }]}></lr-kanban>
    `);
    el.style.setProperty('--lr-kanban-cell-max-block-size', '200px');

    // Replace renderCard before ResizeObserver delivers the initial stride measurement.
    el.renderCard = (item) => html`<span>${item.label}</span>`;
    await el.updateComplete;
    await twoFrames();

    // After stride has been measured, replace renderCard again to trigger observeFirstStrideCard().
    el.renderCard = (item) => html`<div class="tall">${item.label}<br />Detail line</div>`;
    await el.updateComplete;
    await twoFrames();

    const list = el.shadowRoot!.querySelector<HTMLElement>('[part~="cards"].windowed')!;
    expect(list !== null).to.equal(true);

    // Small scroll that does not shift the window slice is a clean no-op.
    list.scrollTop = 1;
    list.dispatchEvent(new Event('scroll'));
    await el.updateComplete;

    // Resizing the windowed cell max block size updates cell height and recomputes the viewport window.
    el.style.setProperty('--lr-kanban-cell-max-block-size', '420px');
    await waitUntil(() => list.querySelectorAll('[data-card-id]').length > 4, 'window expanded after cell resize');
    await el.updateComplete;

    // Changing only inline size keeps cell height unchanged; a 2px block-size nudge keeps the same window slice;
    // hiding the board reports 0 block-size without crashing.
    el.style.inlineSize = '520px';
    await twoFrames();
    el.style.setProperty('--lr-kanban-cell-max-block-size', '422px');
    await twoFrames();
    el.style.display = 'none';
    await twoFrames();
    el.style.display = '';
    await twoFrames();
    await el.updateComplete;

    // Grab a card in a non-windowed column while todo is windowed (keeps windowed rendering clean with grab outside).
    await focusByKeyboard(card(el, 'other')!);
    await sendKeys({ press: 'Space' });
    await el.updateComplete;
    expect(card(el, 'other')?.hasAttribute('data-grabbed')).to.equal(true);
    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
  });

  it('handles emptied boards during move-request, non-card shadow focusin, focus switch cancellation, and synchronous invalidation', async () => {
    const el = await fixture<LyraKanban>(html`
      <lr-kanban .columns=${COLUMNS} .cards=${[
        { id: 'a', column: 'todo', label: 'Alpha' },
        { id: 'b', column: 'todo', label: 'Beta' },
        { id: 'c', column: 'doing', label: 'Gamma' },
      ]}></lr-kanban>
    `);
    await el.updateComplete;

    // Non-composed focusin on a non-card element inside the shadow root is ignored cleanly.
    const header = el.shadowRoot!.querySelector<HTMLElement>('[part="column-header"]')!;
    header.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: false }));

    // Focusing another card while a keyboard grab is active cancels the grab and returns the card.
    await focusByKeyboard(card(el, 'a')!);
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(card(el, 'a')?.hasAttribute('data-grabbed')).to.equal(true);
    card(el, 'b')!.focus();
    await el.updateComplete;
    expect(card(el, 'a')?.hasAttribute('data-grabbed')).to.equal(false);

    // Host disables board synchronously after keyboard grab before the next key press.
    await focusByKeyboard(card(el, 'a')!);
    await sendKeys({ press: 'Space' });
    await el.updateComplete;
    el.disabled = true;
    const arrow = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true, composed: true });
    card(el, 'a')!.dispatchEvent(arrow);
    expect(arrow.defaultPrevented).to.equal(false);
    await el.updateComplete;

    // Repeat with an Escape press after synchronous invalidation (must preventDefault).
    el.disabled = false;
    await el.updateComplete;
    await focusByKeyboard(card(el, 'a')!);
    await sendKeys({ press: 'Space' });
    await el.updateComplete;
    el.disabled = true;
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true });
    card(el, 'a')!.dispatchEvent(esc);
    expect(esc.defaultPrevented).to.equal(true);
    await el.updateComplete;

    // Host clears all cards inside lr-card-move-request -> pendingFocusId target disappears cleanly.
    el.disabled = false;
    await el.updateComplete;
    el.addEventListener('lr-card-move-request', (event) => {
      event.preventDefault();
      el.cards = [];
    }, { once: true });
    await focusByKeyboard(card(el, 'a')!);
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'Space' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[data-card-id]').length).to.equal(0);
  });

  it('supports pointer drags across swimlanes and cancels enforced-limit pointer drops', async () => {
    const el = await fixture<LyraKanban>(html`
      <lr-kanban enforce-limits .columns=${COLUMNS} .lanes=${LANES} .cards=${[
        { id: 'u1', column: 'todo', lane: 'urgent', label: 'Hotfix' },
        { id: 'n1', column: 'doing', lane: 'normal', label: 'In flight' },
      ]}></lr-kanban>
    `);
    await el.updateComplete;

    const u1 = card(el, 'u1')!;
    const u1Rect = u1.getBoundingClientRect();
    const targetDoneNormal = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-cell]')].find(
      (cell) => cell.dataset['column'] === 'done' && cell.dataset['lane'] === 'normal',
    )!;
    const doneRect = targetDoneNormal.getBoundingClientRect();

    // Pointer drag u1 from todo/urgent into done/normal.
    u1.dispatchEvent(new PointerEvent('pointerdown', pointer(u1Rect.left + 8, u1Rect.top + 8)));
    el.dispatchEvent(new PointerEvent('pointermove', pointer(doneRect.left + 12, doneRect.top + 12)));
    await el.updateComplete;
    el.dispatchEvent(new PointerEvent('pointerup', pointer(doneRect.left + 12, doneRect.top + 12, { buttons: 0 })));
    await waitUntil(() => el.cards.find((item) => item.id === 'u1')?.column === 'done', 'card moved across lanes');
    expect(el.cards.find((item) => item.id === 'u1')?.lane).to.equal('normal');

    // Pointer drag u1 into doing (at limit 1) with enforce-limits -> cancelled without moving.
    const moved = card(el, 'u1')!;
    const movedRect = moved.getBoundingClientRect();
    const targetDoingUrgent = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-cell]')].find(
      (cell) => cell.dataset['column'] === 'doing' && cell.dataset['lane'] === 'urgent',
    )!;
    const doingRect = targetDoingUrgent.getBoundingClientRect();

    moved.dispatchEvent(new PointerEvent('pointerdown', pointer(movedRect.left + 8, movedRect.top + 8, { pointerId: 22 })));
    el.dispatchEvent(new PointerEvent('pointermove', pointer(doingRect.left + 12, doingRect.top + 12, { pointerId: 22 })));
    await el.updateComplete;
    el.dispatchEvent(new PointerEvent('pointerup', pointer(doingRect.left + 12, doingRect.top + 12, { pointerId: 22, buttons: 0 })));
    await el.updateComplete;
    expect(el.cards.find((item) => item.id === 'u1')?.column).to.equal('done');
    expect(el.shadowRoot!.querySelectorAll('[data-grabbed]').length).to.equal(0);

    // Pointer drag over an empty cell that synchronously gained a card before render, then disable before pointerup.
    const emptyTodoNormal = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-cell]')].find(
      (cell) => cell.dataset['column'] === 'todo' && cell.dataset['lane'] === 'normal',
    )!;
    const emptyRect = emptyTodoNormal.getBoundingClientRect();
    const startCard = card(el, 'u1')!;
    const startRect = startCard.getBoundingClientRect();
    startCard.dispatchEvent(new PointerEvent('pointerdown', pointer(startRect.left + 8, startRect.top + 8, { pointerId: 23 })));
    el.dispatchEvent(new PointerEvent('pointermove', pointer(startRect.left + 20, startRect.top + 8, { pointerId: 23 })));
    // Synchronously add a card to todo/normal without awaiting render yet, then move pointer over that cell.
    el.cards = [...el.cards, { id: 'sync-added', column: 'todo', lane: 'normal', label: 'Sync' }];
    el.dispatchEvent(new PointerEvent('pointermove', pointer(emptyRect.left + 12, emptyRect.top + 12, { pointerId: 23 })));
    // Synchronously disable the board right before pointerup so drop() reconciles away the active grab cleanly.
    el.disabled = true;
    el.dispatchEvent(new PointerEvent('pointerup', pointer(emptyRect.left + 12, emptyRect.top + 12, { pointerId: 23, buttons: 0 })));
    await el.updateComplete;
    expect(el.cards.find((item) => item.id === 'u1')?.column).to.equal('done');
  });

  it('tolerates throwing label getters in kanban-model and computes uncached columnCount directly', async () => {
    const throwingCol = Object.defineProperty({ id: 'c1' }, 'label', {
      enumerable: true,
      get() {
        throw new Error('label failed');
      },
    }) as unknown as LyraKanbanColumn;
    const throwingCard = Object.defineProperty({ id: 'k1', column: 'c1' }, 'label', {
      enumerable: true,
      get() {
        throw new Error('card label failed');
      },
    }) as unknown as LyraKanbanCard;

    const el = await fixture<LyraKanban>(html`<lr-kanban .columns=${[throwingCol]} .cards=${[throwingCard]}></lr-kanban>`);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="column-label"]')?.textContent).to.equal('c1');
    expect(el.shadowRoot!.querySelector('[part="card-label"]')?.textContent).to.equal('k1');

    // Exercise uncached fallback path of columnCount on a hand-assembled KanbanModel.
    const manualModel: KanbanModel = {
      columns: [{ id: 'c1', label: 'Col', limit: null }],
      lanes: [{ id: null, label: '' }],
      hasLanes: false,
      cells: new Map([[cellKey('c1', null), [{ id: 'x', column: 'c1', label: 'X' }]]]),
      placements: new Map(),
    };
    expect(columnCount(manualModel, 'c1')).to.equal(1);
    expect(columnCount(manualModel, 'missing')).to.equal(0);
  });
});

describe('lr-kanban unlabeled columns, lanes and limits', () => {
  it('names moves by id when labels are missing and keeps a refused card held', async () => {
    const el = await fixture<LyraKanban>(html`<lr-kanban enforce-limits
      .columns=${[{ id: 'todo' }, { id: 'full', limit: 0 }, { id: 'open' }]}
      .lanes=${[{ id: 'urgent' }, { id: 'normal' }]}
      .cards=${[{ id: 'a', column: 'todo', lane: 'urgent', label: 'A' }, { id: 'b', column: 'todo', lane: 'normal', label: 'B' }]}></lr-kanban>`);
    let moves = 0;
    el.addEventListener('lr-card-move', () => moves++);
    await focusByKeyboard(card(el, 'a')!);
    for (const key of ['Home', 'End', 'ArrowRight', 'ArrowLeft']) await sendKeys({ press: key });
    await focusByKeyboard(card(el, 'a')!);
    for (const key of ['Space', 'ArrowRight', 'Space']) {
      await sendKeys({ press: key });
      await el.updateComplete;
    }
    expect(moves, 'the limit refuses the drop').to.equal(0);
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
    for (const key of ['Space', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'Space']) {
      await sendKeys({ press: key });
      await el.updateComplete;
    }
    expect(el.cards.find((entry) => entry.id === 'a')!.column).to.equal('open');
  });
});

describe('lr-kanban windowed cell observation', () => {
  const observed = (el: LyraKanban) => [...(el as unknown as { observedCells: Set<HTMLElement> }).observedCells];

  it('follows its new container after a move and forgets lists that left the board or its window', async () => {
    const parents = await fixture<HTMLDivElement>(html`<div><div><lr-kanban virtualize-threshold="20" .columns=${COLUMNS}
      .cards=${[...manyCards(200, 'todo'), ...manyCards(200, 'done')]} style="--lr-kanban-cell-max-block-size: 200px"></lr-kanban></div><div></div></div>`);
    const el = parents.querySelector<LyraKanban>('lr-kanban')!;
    await el.updateComplete;
    await twoFrames();
    expect(observed(el).length).to.equal(2);
    parents.lastElementChild!.append(el);
    await twoFrames();
    await el.updateComplete;
    expect(observed(el).length, 'observed again after the move').to.equal(2);
    el.cards = [...manyCards(200, 'todo'), ...manyCards(5, 'done')];
    await el.updateComplete;
    expect(observed(el).map((list) => list.dataset['key']!.startsWith('todo')), 'a cell below the threshold').to.deep.equal([true]);
    el.columns = COLUMNS.filter((column) => column.id !== 'todo');
    await el.updateComplete;
    expect(observed(el).length, 'a removed column').to.equal(0);
  });
});
