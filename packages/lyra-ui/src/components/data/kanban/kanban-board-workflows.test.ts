import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-kanban.js';
import type { LyraKanban, LyraKanbanMoveDetail } from './kanban.class.js';

const columns = [
  { id: 'todo', label: 'Backlog' }, { id: 'hold', label: 'On hold' },
  { id: 'review', label: 'Review', limit: 1 }, { id: 'done', label: 'Done' },
];
const lanes = [{ id: 'web', label: 'Web' }, { id: 'api', label: 'API' }];
const cards = [
  { id: 'design', label: 'Design', column: 'todo', lane: 'web' },
  { id: 'build', label: 'Build', column: 'todo', lane: 'web' },
  { id: 'types', label: 'Types', column: 'todo', lane: 'api' },
  { id: 'audit', label: 'Audit', column: 'review', lane: 'api' },
  { id: 'release', label: 'Release', column: 'done', lane: 'web' },
];

async function mount(rtl = false) {
  return fixture<LyraKanban>(html`<lr-kanban enforce-limits dir=${rtl ? 'rtl' : 'ltr'}
    .columns=${columns} .lanes=${lanes} .cards=${cards}></lr-kanban>`);
}
const card = (board: LyraKanban, id: string) => board.shadowRoot!.querySelector<HTMLElement>(`[data-card-id="${id}"]`)!;
const cell = (board: LyraKanban, column: string, lane: string) =>
  board.shadowRoot!.querySelector<HTMLElement>(`[data-cell][data-column="${column}"][data-lane="${lane}"]`)!;
const sequence = (board: LyraKanban, column: string, lane: string) =>
  [...cell(board, column, lane).querySelectorAll<HTMLElement>('[data-card-id]')].map(entry => entry.dataset['cardId']);
const press = (key: string) => sendKeys({ press: key });

afterEach(() => resetMouse());

it('navigates uneven swimlanes across an empty column in visual RTL order', async () => {
  const board = await mount(true);
  await focusByKeyboard(card(board, 'design'));
  const check = async (key: string, id: string) => {
    await press(key);
    expect(board.shadowRoot!.activeElement === card(board, id)).to.equal(true);
    const stops = [...board.shadowRoot!.querySelectorAll<HTMLElement>('[data-card-id][tabindex="0"]')];
    expect(stops.map(stop => stop.dataset['cardId'])).to.deep.equal([id]);
  };
  await check('End', 'build');
  await check('ArrowDown', 'types');
  await check('ArrowUp', 'build');
  await check('ArrowLeft', 'audit');
  await check('ArrowLeft', 'release');
  await check('ArrowLeft', 'release');
  await check('ArrowRight', 'audit');
  await check('ArrowRight', 'types');
  await check('Home', 'types');
});

it('can return a card without moving it, then place it at the end of the preceding swimlane', async () => {
  const board = await mount();
  const original = board.cards;
  const proposals: LyraKanbanMoveDetail[] = [];
  board.addEventListener('lr-card-move-request', event => proposals.push(event.detail));
  await focusByKeyboard(card(board, 'types'));
  await press('Space');
  await press('Home');
  await press('Enter');
  expect(proposals).to.have.length(0);
  expect(board.cards === original).to.equal(true);
  expect(card(board, 'types').hasAttribute('data-grabbed')).to.equal(false);
  await press('Space');
  await press('ArrowUp');
  expect(sequence(board, 'todo', 'web')).to.deep.equal(['design', 'build', 'types']);
  await press('Home');
  expect(sequence(board, 'todo', 'web')).to.deep.equal(['types', 'design', 'build']);
  await press('ArrowUp');
  await press('End');
  await press('Enter');
  expect(proposals.map(({ from, to }) => [from, to])).to.deep.equal([
    [{ column: 'todo', lane: 'api', index: 0 }, { column: 'todo', lane: 'web', index: 2 }],
  ]);
  expect(sequence(board, 'todo', 'api')).to.deep.equal([]);
  expect(board.cards.find(entry => entry.id === 'types')?.lane).to.equal('web');
});

it('retains a keyboard pickup after a full-column drop and commits the alternative destination', async () => {
  const board = await mount();
  const settled: LyraKanbanMoveDetail[] = [];
  board.addEventListener('lr-card-move', event => settled.push(event.detail));
  await focusByKeyboard(card(board, 'build'));
  await press('Space');
  await press('ArrowRight');
  await press('ArrowRight');
  await press('Enter');
  expect(card(board, 'build').hasAttribute('data-grabbed')).to.equal(true);
  expect(board.cards.find(entry => entry.id === 'build')?.column).to.equal('todo');
  expect(settled).to.have.length(0);
  await press('ArrowRight');
  await press('Enter');
  expect(settled.map(detail => detail.to)).to.deep.equal([{ column: 'done', lane: 'web', index: 0 }]);
  expect(sequence(board, 'done', 'web')).to.deep.equal(['build', 'release']);
  expect(board.shadowRoot!.activeElement === card(board, 'build')).to.equal(true);
});

it('returns a pointer-dropped card to its own lane when another lane fills the destination column', async () => {
  const board = await mount();
  const original = board.cards;
  const requests: LyraKanbanMoveDetail[] = [];
  board.addEventListener('lr-card-move-request', event => requests.push(event.detail));
  const from = card(board, 'build').getBoundingClientRect();
  const to = cell(board, 'review', 'web').getBoundingClientRect();
  await sendMouse({ type: 'move', position: [Math.round(from.left + 8), Math.round(from.top + 8)] });
  await sendMouse({ type: 'down' });
  await sendMouse({ type: 'move', position: [Math.round(to.left + 12), Math.round(to.bottom - 3)] });
  await waitUntil(() => cell(board, 'review', 'web').contains(card(board, 'build')));
  await sendMouse({ type: 'up' });
  await waitUntil(() => !card(board, 'build').hasAttribute('data-grabbed'));
  expect(sequence(board, 'todo', 'web')).to.deep.equal(['design', 'build']);
  expect(sequence(board, 'review', 'web')).to.deep.equal([]);
  expect(requests).to.have.length(0);
  expect(board.cards === original).to.equal(true);
});

it('abandons a preview when its destination lane is removed and accepts another move', async () => {
  const board = await mount();
  const requests: LyraKanbanMoveDetail[] = [];
  board.addEventListener('lr-card-move-request', event => requests.push(event.detail));
  await focusByKeyboard(card(board, 'build'));
  await press('Space');
  await press('ArrowDown');
  expect(sequence(board, 'todo', 'api')).to.deep.equal(['build', 'types']);
  board.lanes = [lanes[0]!];
  await board.updateComplete;
  expect(card(board, 'build').hasAttribute('data-grabbed')).to.equal(false);
  expect(sequence(board, 'todo', 'web')).to.deep.equal(['design', 'build']);
  expect(requests).to.have.length(0);
  await focusByKeyboard(card(board, 'build'));
  await press('Space');
  await press('ArrowRight');
  await press('Enter');
  expect(requests.map(detail => detail.to)).to.deep.equal([{ column: 'hold', lane: 'web', index: 0 }]);
  expect(sequence(board, 'hold', 'web')).to.deep.equal(['build']);
  expect(board.cards.find(entry => entry.id === 'build')?.column).to.equal('hold');
});

it('restores focus first within the column and then on another column when live updates empty each one', async () => {
  const board = await mount();
  await focusByKeyboard(card(board, 'types'));
  board.cards = board.cards.filter(entry => entry.id !== 'types');
  await waitUntil(() => board.shadowRoot!.activeElement === card(board, 'design'));
  board.cards = board.cards.filter(entry => entry.column !== 'todo');
  await waitUntil(() => board.shadowRoot!.activeElement === card(board, 'audit'));
  await press('Space');
  expect(card(board, 'audit').hasAttribute('data-grabbed')).to.equal(true);
  await press('Escape');
  expect(card(board, 'audit').hasAttribute('data-grabbed')).to.equal(false);
});

it('cancels a held pointer press if the card becomes locked before dragging begins', async () => {
  const board = await mount();
  const requests: LyraKanbanMoveDetail[] = [];
  board.addEventListener('lr-card-move-request', event => requests.push(event.detail));
  const from = card(board, 'build').getBoundingClientRect();
  const to = cell(board, 'hold', 'web').getBoundingClientRect();
  const start: [number, number] = [Math.round(from.left + 8), Math.round(from.top + 8)];
  const destination: [number, number] = [Math.round(to.left + 12), Math.round(to.bottom - 3)];
  let presses = 0;
  card(board, 'build').addEventListener('pointerdown', () => presses++);
  await sendMouse({ type: 'move', position: start });
  await sendMouse({ type: 'down' });
  expect(presses).to.equal(1);
  await sendMouse({ type: 'move', position: [start[0] + 1, start[1] + 1] });
  expect(card(board, 'build').hasAttribute('data-grabbed')).to.equal(false);
  board.cards = board.cards.map(entry => entry.id === 'build' ? { ...entry, disabled: true } : entry);
  await board.updateComplete;
  await sendMouse({ type: 'move', position: destination });
  await sendMouse({ type: 'up' });
  expect(requests).to.have.length(0);
  expect(sequence(board, 'todo', 'web')).to.deep.equal(['design', 'build']);
  expect(card(board, 'build').hasAttribute('data-grabbed')).to.equal(false);
  board.cards = cards;
  await board.updateComplete;
  await sendMouse({ type: 'move', position: start });
  await sendMouse({ type: 'down' });
  await sendMouse({ type: 'move', position: destination });
  await waitUntil(() => cell(board, 'hold', 'web').contains(card(board, 'build')));
  await sendMouse({ type: 'up' });
  expect(requests.map(detail => detail.card)).to.deep.equal(['build']);
  expect(sequence(board, 'hold', 'web')).to.deep.equal(['build']);
});

describe('lr-kanban long columns that change places', () => {
  const ids = ['one', 'two', 'three'];
  const records = (list: readonly string[]) => list.map(id => ({ id, label: id }));
  const visibleCards = (list: HTMLElement): number => {
    const box = list.getBoundingClientRect();
    return [...list.querySelectorAll('[data-card-id]')].filter(node => {
      const rect = node.getBoundingClientRect();
      return rect.bottom > box.top && rect.top < box.bottom;
    }).length;
  };
  for (const kind of ['columns', 'lanes'] as const) {
    it(`shows cards after ${kind} are hidden, moved and inserted`, async () => {
      const cards = ids.flatMap(id => Array.from({ length: 300 }, (_, i) => ({
        id: `${id}-${i}`, label: `Card ${i}`, column: kind === 'columns' ? id : 'only', ...(kind === 'lanes' ? { lane: id } : {}),
      })));
      const el = await fixture<LyraKanban>(html`<lr-kanban style="inline-size: 60rem"
        .columns=${records(kind === 'columns' ? ids : ['only'])} .lanes=${kind === 'lanes' ? records(ids) : []} .cards=${cards}></lr-kanban>`);
      const list = (id: string): HTMLElement => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-card-id]')]
        .find(node => node.dataset['cardId']!.startsWith(`${id}-`))!.closest<HTMLElement>('[part="cards"]')!;
      const settle = async (): Promise<void> => {
        for (let i = 0; i < 4; i += 1) await new Promise(resolve => requestAnimationFrame(resolve));
        await el.updateComplete;
      };
      await settle();
      list('two').scrollTop = 6000;
      await settle();
      const position = list('two').scrollTop;
      expect(position).to.be.greaterThan(5000);
      for (const order of [['two', 'three'], ['three', 'two'], ['one', 'three', 'two'], ['one', 'three'], ['two', 'one', 'three']]) {
        el[kind] = records(order);
        await settle();
        for (const id of order) {
          expect(visibleCards(list(id)), `${id} of ${order.join()}`).to.be.greaterThan(3);
          expect(list(id).scrollTop, `position of ${id} of ${order.join()}`).to.be.closeTo(id === 'two' ? position : 0, 2);
        }
      }
      // A scrolled cell becomes short, on screen or while its column or lane is hidden, and grows again.
      const short = cards.filter(card => !card.id.startsWith('two-') || card.id === 'two-0' || card.id === 'two-1');
      for (const hide of [false, true]) {
        list('two').scrollTop = 6000;
        await settle();
        expect(list('two').scrollTop).to.be.greaterThan(5000);
        if (hide) {
          el[kind] = records(['one', 'three']);
          await settle();
        }
        el.cards = short;
        if (hide) el[kind] = records(ids);
        await settle();
        expect(visibleCards(list('two'))).to.equal(2);
        el.cards = cards;
        await settle();
        expect(visibleCards(list('two')), `grown again, hidden before: ${hide}`).to.be.greaterThan(3);
      }
    });
  }
});
