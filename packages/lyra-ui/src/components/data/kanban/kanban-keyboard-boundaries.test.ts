import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraKanban, LyraKanbanCard, LyraKanbanMoveDetail } from './kanban.class.js';
import '../../lr-kanban.js';

const columns = [
  { id: 'todo', label: 'To do' },
  { id: 'doing', label: 'Doing' },
];
const lanes = [
  { id: 'web', label: 'Web' },
  { id: 'app', label: 'App' },
];
const cards = (): LyraKanbanCard[] => [
  { id: 'a', column: 'todo', lane: 'web', label: 'Alpha' },
  { id: 'b', column: 'todo', lane: 'app', label: 'Bravo' },
  { id: 'c', column: 'doing', lane: 'app', label: 'Charlie' },
];

const root = (el: LyraKanban): ShadowRoot => el.shadowRoot!;
const card = (el: LyraKanban, id: string): HTMLElement =>
  [...root(el).querySelectorAll<HTMLElement>('[data-card-id]')].find((node) => node.dataset['cardId'] === id)!;
const cellIds = (el: LyraKanban, column: string, lane: string): string[] => {
  const cell = [...root(el).querySelectorAll<HTMLElement>('[data-cell]')].find((node) =>
    node.dataset['column'] === column && node.dataset['lane'] === lane)!;
  return [...cell.querySelectorAll<HTMLElement>('[data-card-id]')].map((node) => node.dataset['cardId']!);
};
const focusedId = (el: LyraKanban): string | undefined => (root(el).activeElement as HTMLElement | null)?.dataset['cardId'];

async function board(): Promise<LyraKanban> {
  const el = await fixture<LyraKanban>(html`<lr-kanban label="Sprint" .columns=${columns} .lanes=${lanes} .cards=${cards()}></lr-kanban>`);
  await el.updateComplete;
  return el;
}

describe('lr-kanban keyboard boundaries', () => {
  it('stays on the edge card when navigation runs out of cards, columns or meaning', async () => {
    const el = await board();
    await focusByKeyboard(card(el, 'a'));
    // Before the first card, past the last column and keys with no direction keep focus put.
    for (const key of ['ArrowUp', 'ArrowLeft', 'PageDown', 'Control+ArrowDown']) {
      await sendKeys({ press: key });
      await el.updateComplete;
      expect(focusedId(el)).to.equal('a');
    }
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => focusedId(el) === 'b');
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    expect(focusedId(el)).to.equal('b');
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => focusedId(el) === 'c');
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(focusedId(el)).to.equal('c');
  });

  it('holds a picked-up card at the board edges and ignores keys that do not move it', async () => {
    const el = await board();
    let moves = 0;
    el.addEventListener('lr-card-move', () => { moves += 1; });
    await focusByKeyboard(card(el, 'b'));
    await sendKeys({ press: 'Space' });
    await waitUntil(() => card(el, 'b').hasAttribute('data-grabbed'));
    // Already last in the last lane: Down, End and a key with no direction change nothing.
    for (const key of ['ArrowDown', 'End', 'PageDown', 'a']) {
      await sendKeys({ press: key });
      await el.updateComplete;
      expect(cellIds(el, 'todo', 'app')).to.deep.equal(['b']);
    }
    // Up crosses into the previous lane's end; Home there is already the start of the cell.
    await sendKeys({ press: 'ArrowUp' });
    await waitUntil(() => cellIds(el, 'todo', 'web').join() === 'a,b');
    await sendKeys({ press: 'ArrowUp' });
    await waitUntil(() => cellIds(el, 'todo', 'web').join() === 'b,a');
    await sendKeys({ press: 'Home' });
    await el.updateComplete;
    expect(cellIds(el, 'todo', 'web')).to.deep.equal(['b', 'a']);
    // Left of the first column goes nowhere; Right reaches the last column.
    await sendKeys({ press: 'ArrowLeft' });
    await el.updateComplete;
    expect(cellIds(el, 'todo', 'web')).to.deep.equal(['b', 'a']);
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => cellIds(el, 'doing', 'web').join() === 'b');
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(cellIds(el, 'doing', 'web')).to.deep.equal(['b']);
    expect(moves).to.equal(0);

    const moved = oneEvent(el, 'lr-card-move');
    await sendKeys({ press: 'Enter' });
    const { detail } = (await moved) as CustomEvent<LyraKanbanMoveDetail>;
    expect([detail.card, detail.to.column, detail.to.lane, detail.to.index]).to.deep.equal(['b', 'doing', 'web', 0]);
  });
});
