import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraKanban, LyraKanbanCard, LyraKanbanLane, LyraKanbanMoveDetail } from './kanban.class.js';
import '../../lr-kanban.js';

const columns = [
  { id: 'todo', label: 'To do' },
  { id: 'doing', label: 'Doing' },
];
const baseCards = (): LyraKanbanCard[] => [
  { id: 'a', column: 'todo', label: 'Write spec' },
  { id: 'b', column: 'todo', label: 'Plan tasks' },
  { id: 'c', column: 'doing', label: 'Build board' },
];

const root = (el: LyraKanban): ShadowRoot => el.shadowRoot!;
const card = (el: LyraKanban, id: string): HTMLElement =>
  [...root(el).querySelectorAll<HTMLElement>('[data-card-id]')].find((node) => node.dataset['cardId'] === id)!;
const grabbed = (el: LyraKanban): string[] =>
  [...root(el).querySelectorAll<HTMLElement>('[data-grabbed]')].map((node) => node.dataset['cardId']!);
const focusedId = (el: LyraKanban): string | undefined => (root(el).activeElement as HTMLElement | null)?.dataset['cardId'];
const lastAnnouncement = (): string =>
  document.querySelector('[data-lr-live-region="polite"]')?.lastElementChild?.textContent ?? '';
const keydown = (target: HTMLElement, key: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};

async function board(lanes: readonly LyraKanbanLane[] = [], cards = baseCards()): Promise<LyraKanban> {
  const el = await fixture<LyraKanban>(html`<lr-kanban .columns=${columns} .lanes=${lanes} .cards=${cards}></lr-kanban>`);
  await el.updateComplete;
  return el;
}

async function pickUp(el: LyraKanban, id: string): Promise<void> {
  await focusByKeyboard(card(el, id));
  await sendKeys({ press: 'Space' });
  await el.updateComplete;
  expect(grabbed(el)).to.deep.equal([id]);
}

const point = (target: Element, dx = 5, dy = 5): { x: number; y: number } => {
  const rect = target.getBoundingClientRect();
  return { x: rect.left + dx, y: rect.top + dy };
};
function pointer(target: EventTarget, type: string, at: { x: number; y: number }, extra: PointerEventInit = {}): void {
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true, composed: true, cancelable: true, pointerId: 11, isPrimary: true, button: 0, buttons: 1,
    clientX: at.x, clientY: at.y, ...extra,
  }));
}

async function dragStart(el: LyraKanban, id: string): Promise<{ x: number; y: number }> {
  const start = point(card(el, id));
  pointer(card(el, id), 'pointerdown', start);
  pointer(el, 'pointermove', { x: start.x + 20, y: start.y });
  await el.updateComplete;
  expect(grabbed(el)).to.deep.equal([id]);
  return start;
}

describe('lr-kanban input that arrives after the data changed', () => {
  it('ignores keys on a card the host removed in the same task', async () => {
    const el = await board();
    const gone = card(el, 'a');
    await focusByKeyboard(gone);
    el.cards = el.cards.filter((entry) => entry.id !== 'a');
    expect(keydown(gone, 'ArrowDown').defaultPrevented).to.equal(false);
    keydown(gone, ' ');
    await el.updateComplete;
    expect(grabbed(el)).to.deep.equal([]);
    expect(lastAnnouncement()).to.contain('a');
    expect(focusedId(el)).to.equal('b');
  });

  it('spends the drop key on a pick-up whose card just left, without proposing a move', async () => {
    const el = await board();
    await pickUp(el, 'a');
    const requests: string[] = [];
    el.addEventListener('lr-card-move-request', (event) => requests.push(event.detail.card));
    const held = card(el, 'a');
    el.cards = el.cards.filter((entry) => entry.id !== 'a');
    expect(keydown(held, 'Enter').defaultPrevented).to.equal(true);
    await el.updateComplete;
    expect(requests).to.deep.equal([]);
    expect(grabbed(el)).to.deep.equal([]);
  });

  it('reports a move as not applied when its request listener deletes the card', async () => {
    const el = await board();
    await pickUp(el, 'a');
    await sendKeys({ press: 'ArrowRight' });
    const moves: string[] = [];
    el.addEventListener('lr-card-move', (event) => moves.push(event.detail.card));
    el.addEventListener('lr-card-move-request', () => {
      el.cards = el.cards.filter((entry) => entry.id !== 'a');
    });
    await sendKeys({ press: 'Space' });
    await el.updateComplete;
    expect(moves).to.deep.equal([]);
    expect(el.cards.map((entry) => entry.id)).to.deep.equal(['b', 'c']);
    expect(root(el).querySelectorAll('[data-card-id="a"]').length).to.equal(0);
  });

  it('proposes the move from where the held card now is when the host inserts a card before it', async () => {
    const el = await board();
    await pickUp(el, 'b');
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    let detail: LyraKanbanMoveDetail | undefined;
    el.addEventListener('lr-card-move', (event) => { detail = event.detail; });
    el.cards = [{ id: 'new', column: 'todo', label: 'New first' }, ...el.cards];
    await el.updateComplete;
    await sendKeys({ press: 'Space' });
    expect(detail?.from).to.deep.equal({ column: 'todo', lane: null, index: 2 });
    expect(detail?.to).to.deep.equal({ column: 'doing', lane: null, index: 1 });
  });

  it('keeps no tab stop on an emptied board and restores one when cards return', async () => {
    const el = await board();
    await focusByKeyboard(card(el, 'a'));
    el.cards = [];
    await el.updateComplete;
    expect(root(el).querySelectorAll('[data-card-id]').length).to.equal(0);
    el.cards = baseCards();
    await el.updateComplete;
    expect([...root(el).querySelectorAll<HTMLElement>('[data-card-id]')].filter((node) => node.tabIndex === 0)
      .map((node) => node.dataset['cardId'])).to.deep.equal(['a']);
  });
});

describe('lr-kanban input that is not for the card', () => {
  it('does nothing for a repeated pick-up key or a press on a column header', async () => {
    const el = await board();
    keydown(card(el, 'a'), ' ', { repeat: true });
    await el.updateComplete;
    expect(grabbed(el)).to.deep.equal([]);
    const header = root(el).querySelector('[part="column-header"]')!;
    const at = point(header);
    pointer(header, 'pointerdown', at);
    pointer(el, 'pointermove', { x: at.x + 40, y: at.y + 60 });
    keydown(header as HTMLElement, ' ');
    await el.updateComplete;
    expect(grabbed(el)).to.deep.equal([]);
  });

  it('leaves a held card where it is for keys on another card', async () => {
    const el = await board();
    await pickUp(el, 'a');
    expect(keydown(card(el, 'c'), 'ArrowLeft').defaultPrevented).to.equal(false);
    await el.updateComplete;
    expect(grabbed(el)).to.deep.equal(['a']);
    expect(card(el, 'a').closest<HTMLElement>('[data-cell]')!.dataset['column']).to.equal('todo');
    await sendKeys({ press: 'Escape' });
  });

  it('ignores other pointers and keys during a drag, then returns the card once the button is up', async () => {
    const el = await board();
    const requests: string[] = [];
    el.addEventListener('lr-card-move-request', (event) => requests.push(event.detail.card));
    const start = await dragStart(el, 'a');
    const target = point(card(el, 'c'), 10, 2);
    pointer(el, 'pointermove', target, { pointerId: 99 });
    pointer(el, 'pointerup', target, { pointerId: 99, buttons: 0 });
    pointer(el, 'pointercancel', target, { pointerId: 99, buttons: 0 });
    pointer(card(el, 'b'), 'pointerdown', start, { pointerId: 99 });
    keydown(card(el, 'a'), 'ArrowRight');
    await el.updateComplete;
    expect(grabbed(el)).to.deep.equal(['a']);
    expect(card(el, 'a').closest<HTMLElement>('[data-cell]')!.dataset['column']).to.equal('todo');
    pointer(el, 'pointermove', target, { buttons: 0 });
    await el.updateComplete;
    expect(grabbed(el)).to.deep.equal([]);
    expect(requests).to.deep.equal([]);
    expect(lastAnnouncement()).to.contain('Write spec');
  });

  it('returns a dragged card on Escape', async () => {
    const el = await board();
    await dragStart(el, 'a');
    expect(keydown(card(el, 'a'), 'Escape').defaultPrevented).to.equal(true);
    await el.updateComplete;
    expect(grabbed(el)).to.deep.equal([]);
    expect(el.cards.map((entry) => entry.column)).to.deep.equal(['todo', 'todo', 'doing']);
  });

  it('keeps the last preview over the gap outside every cell and over a column that just left', async () => {
    const el = await board([{ id: 'l1', label: 'One' }, { id: 'l2', label: 'Two' }],
      baseCards().map((entry) => ({ ...entry, lane: 'l1' })));
    await dragStart(el, 'a');
    const cellOf = (): string => {
      const cell = card(el, 'a').closest<HTMLElement>('[data-cell]')!;
      return `${cell.dataset['column']}/${cell.dataset['lane']}`;
    };
    const cell = (column: string, lane: string): HTMLElement =>
      root(el).querySelector<HTMLElement>(`[data-cell][data-column="${column}"][data-lane="${lane}"]`)!;
    pointer(el, 'pointermove', point(cell('todo', 'l2'), 20, 20));
    await el.updateComplete;
    expect(cellOf()).to.equal('todo/l2');
    pointer(el, 'pointermove', point(root(el).querySelector('[part="column-header"]')!));
    const leaving = point(cell('doing', 'l1'), 20, 20);
    el.columns = columns.slice(0, 1);
    pointer(el, 'pointermove', leaving);
    await el.updateComplete;
    expect(cellOf()).to.equal('todo/l2');
    // The dragged card itself leaves: the drag ends without a move.
    el.cards = el.cards.filter((entry) => entry.id !== 'a');
    pointer(el, 'pointermove', leaving);
    await el.updateComplete;
    expect(grabbed(el)).to.deep.equal([]);
  });

  it('names the old place when focus ends a keyboard move after the columns or lanes changed', async () => {
    const el = await board();
    await pickUp(el, 'a');
    el.columns = [columns[1]!];
    await focusByKeyboard(card(el, 'c'));
    expect(lastAnnouncement()).to.contain('todo').and.to.contain('1 of 1');
    await el.updateComplete;
    expect(grabbed(el)).to.deep.equal([]);

    const plain = await board();
    await pickUp(plain, 'a');
    plain.lanes = [{ id: 'east', label: 'East' }];
    await focusByKeyboard(card(plain, 'c'));
    expect(lastAnnouncement()).to.contain('To do');
    expect(grabbed(plain).length).to.be.lessThan(2);

    const laned = await board(
      [{ id: 'east', label: 'East' }],
      baseCards().map((entry) => ({ ...entry, lane: 'east' })),
    );
    await pickUp(laned, 'a');
    laned.lanes = [{ id: 'west', label: 'West' }];
    await focusByKeyboard(card(laned, 'c'));
    expect(lastAnnouncement()).to.contain('east');
  });

  it('announces a committed move whose listener removed the target column', async () => {
    const el = await board();
    await pickUp(el, 'a');
    keydown(card(el, 'a'), 'ArrowRight');
    await el.updateComplete;
    el.addEventListener('lr-card-move', () => { el.columns = [columns[0]!]; });
    keydown(card(el, 'a'), 'Enter');
    expect(lastAnnouncement()).to.contain('doing').and.to.contain('of 1');
  });

  it('finds no drop spot in cells rendered before the lanes arrived', async () => {
    const el = await board();
    el.lanes = [{ id: 'east', label: 'East' }];
    el.cards = baseCards().map((entry) => ({ ...entry, lane: 'east' }));
    const start = point(card(el, 'a'));
    pointer(card(el, 'a'), 'pointerdown', start);
    const over = point(card(el, 'c'));
    pointer(el, 'pointermove', over);
    await el.updateComplete;
    expect(card(el, 'a').closest<HTMLElement>('[data-cell]')!.dataset['column']).to.equal('todo');
    pointer(el, 'pointercancel', over);
  });

  it('keeps windowing after a windowed column is emptied, removed or scrolled while stale', async () => {
    const many = ['todo', 'doing'].flatMap((column) =>
      Array.from({ length: 120 }, (_, index) => ({ id: `${column}-${index}`, column, label: `${column} ${index}` })));
    const el = await board([], many);
    const lists = () => [...root(el).querySelectorAll<HTMLElement>('ul.windowed')];
    const stale = lists()[0]!;
    el.columns = [columns[1]!];
    stale.dispatchEvent(new Event('scroll'));
    await el.updateComplete;
    expect(lists().length).to.equal(1);
    el.renderCard = (entry) => html`<b>${entry.label}</b>`;
    await el.updateComplete;
    expect(lists()[0]!.querySelectorAll('b').length).to.be.greaterThan(0);

    // With every windowed column gone or emptied, a new renderer has no card to measure.
    el.renderCard = undefined;
    el.cards = [];
    await el.updateComplete;
    expect(lists().length).to.equal(0);
    expect(root(el).querySelectorAll('[part="empty"]').length).to.equal(1);

    const emptied = await board([], many);
    emptied.cards = many.filter((entry) => entry.column === 'doing');
    emptied.renderCard = (entry) => html`<i>${entry.label}</i>`;
    await emptied.updateComplete;
    expect(root(emptied).querySelectorAll('ul.windowed').length).to.equal(1);
    expect(root(emptied).querySelectorAll('i').length).to.be.greaterThan(0);
  });

  it('windows a long cell without ResizeObserver, or with one that reports only contentRect', async () => {
    const many = Array.from({ length: 150 }, (_, index) => ({ id: `n${index}`, column: 'todo', label: `Card ${index}` }));
    const native = window.ResizeObserver;
    const rendered = (el: LyraKanban) => root(el).querySelectorAll('[data-card-id]').length;
    const targets: Element[] = [];
    let deliver = (_height: number): void => {};
    class RectOnlyObserver implements ResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        deliver = (height) => callback(targets.map((target) => (
          { target, contentRect: new DOMRect(0, 0, 100, height) } as unknown as ResizeObserverEntry)), this);
      }
      observe(target: Element): void { targets.push(target); }
      unobserve(target: Element): void { targets.splice(targets.indexOf(target), 1); }
      disconnect(): void { targets.length = 0; }
    }
    try {
      Reflect.set(window, 'ResizeObserver', undefined);
      const plain = await board([], many);
      expect(rendered(plain)).to.be.greaterThan(0).and.to.be.lessThan(150);
      plain.remove();
      window.ResizeObserver = RectOnlyObserver;
      const el = await board([], many);
      const before = rendered(el);
      deliver(20);
      deliver(2000);
      await waitUntil(() => rendered(el) > before, 'the taller viewport renders more cards');
      // A measurement of a column the host just removed is harmless.
      el.columns = [columns[1]!];
      deliver(3000);
      await el.updateComplete;
      expect(rendered(el)).to.equal(0);
      el.remove();
    } finally {
      window.ResizeObserver = native;
    }
  });
});
