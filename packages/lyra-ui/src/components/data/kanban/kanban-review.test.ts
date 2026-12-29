import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import { sendKeys } from '@web/test-runner-commands';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import type { LyraKanban, LyraKanbanCard, LyraKanbanMoveDetail } from './kanban.class.js';
import '../../lr-kanban.js';

const columns = [
  { id: 'todo', label: 'To do', limit: 3 },
  { id: 'doing', label: 'Doing', limit: 1 },
  { id: 'done', label: 'Done' },
];
const baseCards = (): LyraKanbanCard[] => [
  { id: 'a', column: 'todo', label: 'Write spec' },
  { id: 'b', column: 'todo', label: 'Plan tasks' },
  { id: 'c', column: 'doing', label: 'Build board' },
  { id: 'd', column: 'done', label: 'Kickoff', disabled: true },
];
const many = (count: number): LyraKanbanCard[] =>
  Array.from({ length: count }, (_, i) => ({ id: `n${i}`, column: 'todo', label: `Card ${i}` }));

const root = (el: LyraKanban): ShadowRoot => el.shadowRoot!;
const card = (el: LyraKanban, id: string): HTMLElement | undefined =>
  [...root(el).querySelectorAll<HTMLElement>('[data-card-id]')].find((node) => node.dataset['cardId'] === id);
const cellIds = (el: LyraKanban, column: string): string[] => {
  const cell = [...root(el).querySelectorAll<HTMLElement>('[data-cell]')].find((node) => node.dataset['column'] === column)!;
  return [...cell.querySelectorAll<HTMLElement>('[data-card-id]')].map((node) => node.dataset['cardId']!);
};
const focusedId = (el: LyraKanban): string | undefined => (root(el).activeElement as HTMLElement | null)?.dataset['cardId'];
const lastAnnouncement = (): string =>
  document.querySelector('[data-lr-live-region="polite"]')?.lastElementChild?.textContent ?? '';
const pointer = (x: number, y: number, extra: PointerEventInit = {}): PointerEventInit => ({
  bubbles: true, composed: true, pointerId: 11, isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: y, ...extra,
});

async function board(template = html`<lr-kanban .columns=${columns} .cards=${baseCards()}></lr-kanban>`): Promise<LyraKanban> {
  const el = await fixture<LyraKanban>(template);
  await el.updateComplete;
  return el;
}

async function grabAndMoveRight(el: LyraKanban, id: string): Promise<void> {
  await focusByKeyboard(card(el, id)!);
  await sendKeys({ press: 'Space' });
  await sendKeys({ press: 'ArrowRight' });
  await el.updateComplete;
}

describe('lr-kanban review regressions', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('keeps the scrolled viewport rendered while the focused card is elsewhere', async () => {
    const el = await board(html`<lr-kanban virtualize-threshold="50" .columns=${columns} .cards=${many(300)}></lr-kanban>`);
    await focusByKeyboard(card(el, 'n0')!);
    const list = card(el, 'n0')!.parentElement!;
    list.scrollTop = list.scrollHeight / 2;
    list.dispatchEvent(new Event('scroll'));
    await el.updateComplete;
    await el.updateComplete;
    const box = list.getBoundingClientRect();
    const visible = [...list.querySelectorAll<HTMLElement>('[data-card-id]')].filter((node) => {
      const rect = node.getBoundingClientRect();
      return rect.bottom > box.top && rect.top < box.bottom;
    });
    expect(visible.length).to.be.greaterThan(3);
    expect(card(el, 'n0') !== undefined).to.equal(true);
    expect(focusedId(el)).to.equal('n0');
    const [, first, second] = [...list.querySelectorAll<HTMLElement>('[data-card-id]')];
    expect(getComputedStyle(first!).marginBlockStart, 'the gap after the kept card counts')
      .to.equal(getComputedStyle(second!).marginBlockStart);
  });

  it('keeps a tab stop rendered after an unfocused windowed cell scrolls', async () => {
    const el = await board(html`<lr-kanban virtualize-threshold="50" .columns=${columns} .cards=${many(300)}></lr-kanban>`);
    const list = card(el, 'n0')!.parentElement!;
    list.scrollTop = list.scrollHeight / 2;
    list.dispatchEvent(new Event('scroll'));
    await el.updateComplete;
    await el.updateComplete;
    expect(root(el).querySelectorAll('[data-card-id][tabindex="0"]').length).to.equal(1);
  });

  it('renders the clamped end of a scrolled list on the first update after filtering', async () => {
    const el = await board(html`<lr-kanban .columns=${columns} .cards=${many(300)}></lr-kanban>`);
    const list = card(el, 'n0')!.parentElement!;
    list.scrollTop = list.scrollHeight;
    list.dispatchEvent(new Event('scroll'));
    await el.updateComplete;
    expect(card(el, 'n299') !== undefined).to.equal(true);
    for (const count of [50, 200, 110]) {
      el.cards = many(count);
      await el.updateComplete;
      expect(card(el, `n${count - 1}`) !== undefined, `last of ${count}`).to.equal(true);
    }
  });

  it('ends a press released outside the board before it became a drag', async () => {
    const el = await board();
    const source = card(el, 'a')!;
    const rect = source.getBoundingClientRect();
    source.dispatchEvent(new PointerEvent('pointerdown', pointer(rect.left + 5, rect.top + 5)));
    // The release happened outside: the next move arrives with no button held.
    el.dispatchEvent(new PointerEvent('pointermove', pointer(rect.left + 60, rect.top + 5, { buttons: 0 })));
    await el.updateComplete;
    expect(root(el).querySelectorAll('[data-grabbed]').length).to.equal(0);
    // A new press is accepted.
    const other = card(el, 'b')!;
    const otherRect = other.getBoundingClientRect();
    other.dispatchEvent(new PointerEvent('pointerdown', pointer(otherRect.left + 5, otherRect.top + 5, { pointerId: 12 })));
    el.dispatchEvent(new PointerEvent('pointermove', pointer(otherRect.left + 30, otherRect.top + 5, { pointerId: 12 })));
    await el.updateComplete;
    expect(card(el, 'b')!.hasAttribute('data-grabbed')).to.equal(true);
    el.dispatchEvent(new PointerEvent('lostpointercapture', pointer(otherRect.left + 30, otherRect.top + 5, { pointerId: 12 })));
    await el.updateComplete;
    expect(root(el).querySelectorAll('[data-grabbed]').length).to.equal(0);
  });

  it('never counts a same-column reorder against the limit', async () => {
    const el = await board(html`<lr-kanban enforce-limits .columns=${columns}
      .cards=${[...baseCards(), { id: 'e', column: 'doing', label: 'Review' }]}></lr-kanban>`);
    const requests: LyraKanbanMoveDetail[] = [];
    el.addEventListener('lr-card-move-request', (event) => requests.push((event as CustomEvent<LyraKanbanMoveDetail>).detail));
    await focusByKeyboard(card(el, 'c')!);
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => lastAnnouncement() === 'Doing, position 2 of 2');
    await sendKeys({ press: 'Space' });
    await el.updateComplete;
    expect(requests.length).to.equal(1);
    expect(requests[0]!.overLimit).to.equal(false);
    expect(cellIds(el, 'doing')).to.deep.equal(['e', 'c']);
  });

  it('commits nothing when a listener removes the target column', async () => {
    const el = await board();
    let moved = 0;
    el.addEventListener('lr-card-move', () => { moved += 1; });
    el.addEventListener('lr-card-move-request', () => { el.columns = columns.filter((entry) => entry.id !== 'doing'); });
    const before = el.cards;
    await grabAndMoveRight(el, 'a');
    await sendKeys({ press: 'Space' });
    await el.updateComplete;
    expect(moved).to.equal(0);
    expect(el.cards).to.equal(before);
    expect(card(el, 'a') !== undefined).to.equal(true);
  });

  it('commits nothing when a listener disables, disconnects or replaces the data', async () => {
    for (const action of ['disable', 'replace', 'disconnect'] as const) {
      const el = await board();
      let moved = 0;
      el.addEventListener('lr-card-move', () => { moved += 1; });
      el.addEventListener('lr-card-move-request', () => {
        if (action === 'disable') el.disabled = true;
        else if (action === 'replace') el.cards = baseCards();
        else el.remove();
      });
      await grabAndMoveRight(el, 'a');
      await sendKeys({ press: 'Space' });
      await el.updateComplete;
      expect(moved, action).to.equal(0);
      expect(el.cards.find((entry) => entry.id === 'a')?.column, action).to.equal('todo');
    }
  });

  it('fires lr-card-move exactly once and allows an over-limit move without enforce-limits', async () => {
    const el = await board();
    const details: LyraKanbanMoveDetail[] = [];
    el.addEventListener('lr-card-move', (event) => details.push((event as CustomEvent<LyraKanbanMoveDetail>).detail));
    await grabAndMoveRight(el, 'a');
    await sendKeys({ press: 'Space' });
    await el.updateComplete;
    expect(details.length).to.equal(1);
    expect(details[0]!.overLimit).to.equal(true);
    expect(cellIds(el, 'doing')).to.deep.equal(['a', 'c']);
  });

  it('keeps focus on a focused card the host moves to another column', async () => {
    const el = await board();
    await focusByKeyboard(card(el, 'a')!);
    el.cards = el.cards.map((entry) => (entry.id === 'a' ? { ...entry, column: 'done' } : entry));
    await el.updateComplete;
    await el.updateComplete;
    expect(focusedId(el)).to.equal('a');
    expect(cellIds(el, 'done')).to.include('a');
  });

  it('cancels a keyboard pick-up on Escape from another card, or when focus leaves for the page', async () => {
    const el = await board();
    await grabAndMoveRight(el, 'a');
    await focusByKeyboard(card(el, 'b')!);
    await el.updateComplete;
    expect(root(el).querySelectorAll('[data-grabbed]').length).to.equal(0);
    expect(cellIds(el, 'todo')).to.deep.equal(['a', 'b']);

    await grabAndMoveRight(el, 'a');
    (root(el).activeElement as HTMLElement).blur();
    await el.updateComplete;
    await el.updateComplete;
    expect(root(el).querySelectorAll('[data-grabbed]').length).to.equal(0);
    expect(cellIds(el, 'todo')).to.deep.equal(['a', 'b']);

    const outside = document.createElement('button');
    outside.textContent = 'Outside';
    el.after(outside);
    try {
      await grabAndMoveRight(el, 'a');
      await focusByKeyboard(outside);
      await el.updateComplete;
      expect(root(el).querySelectorAll('[data-grabbed]').length).to.equal(0);
    } finally {
      outside.remove();
    }
  });

  it('moves a picked-up card to the cell ends with Home and End', async () => {
    const el = await board(html`<lr-kanban .columns=${columns} .cards=${[
      { id: 'a', column: 'todo', label: 'A' }, { id: 'b', column: 'todo', label: 'B' }, { id: 'c', column: 'todo', label: 'C' },
    ]}></lr-kanban>`);
    await focusByKeyboard(card(el, 'a')!);
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'End' });
    await el.updateComplete;
    expect(cellIds(el, 'todo')).to.deep.equal(['b', 'c', 'a']);
    await sendKeys({ press: 'Home' });
    await el.updateComplete;
    expect(cellIds(el, 'todo')).to.deep.equal(['a', 'b', 'c']);
    await sendKeys({ press: 'Escape' });
  });

  it('announces that a disabled card or board cannot be moved, and drops a pick-up when the board is disabled', async () => {
    const el = await board();
    await focusByKeyboard(card(el, 'd')!);
    await sendKeys({ press: 'Space' });
    await waitUntil(() => lastAnnouncement() === 'Kickoff cannot be moved.');
    await grabAndMoveRight(el, 'a');
    el.disabled = true;
    await el.updateComplete;
    expect(root(el).querySelectorAll('[data-grabbed]').length).to.equal(0);
    await waitUntil(() => lastAnnouncement() === 'Write spec returned to To do, position 1 of 2.');
    await focusByKeyboard(card(el, 'b')!);
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => lastAnnouncement() === 'Plan tasks cannot be moved.');
  });

  it('suppresses the click a finished drag synthesizes, and only that one', async () => {
    const el = await board();
    let clicks = 0;
    el.addEventListener('click', () => { clicks += 1; });
    const from = card(el, 'a')!.getBoundingClientRect();
    const target = root(el).querySelectorAll<HTMLElement>('[data-cell]')[2]!.getBoundingClientRect();
    await sendMouse({ type: 'move', position: [Math.round(from.left + 10), Math.round(from.top + 10)] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [Math.round(from.left + 40), Math.round(from.top + 20)] });
    await sendMouse({ type: 'move', position: [Math.round(target.left + 10), Math.round(target.bottom - 2)] });
    await sendMouse({ type: 'up' });
    await el.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(clicks).to.equal(0);
    const rect = card(el, 'b')!.getBoundingClientRect();
    await sendMouse({ type: 'click', position: [Math.round(rect.left + 5), Math.round(rect.top + 5)] });
    expect(clicks).to.equal(1);
  });

  it('marks the truncation notice as a note', async () => {
    expectDevWarning(collectionTruncationWarningKey('lr-kanban', 'cards'));
    const el = await board(html`<lr-kanban virtualize-threshold="50" .columns=${columns} .cards=${many(10_005)}></lr-kanban>`);
    const notice = root(el).querySelector('[part="limit"]')!;
    expect(notice.getAttribute('role')).to.equal('note');
    // A truncated board refuses moves rather than dropping the entries past the cap on commit.
    let requested = false;
    el.addEventListener('lr-card-move-request', () => { requested = true; });
    await focusByKeyboard(card(el, 'n0')!);
    await sendKeys({ press: 'Space' });
    await el.updateComplete;
    expect(requested).to.equal(false);
    expect(card(el, 'n0')!.hasAttribute('data-grabbed')).to.equal(false);
  });

  for (const property of ['columns', 'lanes'] as const) {
    it(`discloses truncated ${property} and prevents moves until the full board returns`, async () => {
      const first = { id: 'todo', label: 'To do' };
      const el = await board(html`<lr-kanban .columns=${[first]} .lanes=${[first]}
        .cards=${[{ id: 'a', column: 'todo', lane: 'todo', label: 'A' }]}></lr-kanban>`);
      // Repeated ids keep the rendered board small while the final distinct entry falls past the limit.
      expectDevWarning(collectionTruncationWarningKey('lr-kanban', property));
      el[property] = [...Array.from({ length: 10_000 }, () => first), { id: 'later', label: 'Later' }];
      await el.updateComplete;
      expect(root(el).querySelector('[part="limit"][role="note"]')?.textContent).to.equal('Only the first 10,000 items are shown.');
      await focusByKeyboard(card(el, 'a')!);
      await sendKeys({ press: 'Space' });
      await el.updateComplete;
      expect(card(el, 'a')!.hasAttribute('data-grabbed')).to.equal(false);
      el[property] = [first];
      await el.updateComplete;
      expect(root(el).querySelectorAll('[part="limit"]').length).to.equal(0);
      await sendKeys({ press: 'Space' });
      await el.updateComplete;
      expect(card(el, 'a')!.hasAttribute('data-grabbed')).to.equal(true);
    });
  }

  it('refreshes the origin when the cards change during a pick-up', async () => {
    const el = await board();
    await focusByKeyboard(card(el, 'b')!);
    await sendKeys({ press: 'Space' });
    el.cards = el.cards.filter((entry) => entry.id !== 'a');
    await el.updateComplete;
    const request = oneEvent(el, 'lr-card-move-request');
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'Space' });
    expect((await request).detail.from).to.deep.equal({ column: 'todo', lane: null, index: 0 });
  });

  it('sizes the unrendered cards by the rendered ones and tags large non-windowed columns', async () => {
    const el = await board(html`<lr-kanban virtualize-threshold="50" .columns=${columns} .cards=${many(200)}></lr-kanban>`);
    /** The cards after the window are as high as the rendered ones, gaps included. */
    const expectSpacer = (message: string) => waitUntil(() => {
      const cards = [...root(el).querySelectorAll<HTMLElement>('.windowed > [data-card-id]')];
      const spacer = root(el).querySelector<HTMLElement>('.windowed > .spacer:last-child')!;
      const stride = cards[1]!.offsetTop - cards[0]!.offsetTop;
      return Math.abs(spacer.offsetHeight - (200 - cards.length) * stride) <= stride;
    }, message);
    await expectSpacer('the first height');
    el.renderCard = (item) => html`<div style="min-height: 96px">${item.label}</div>`;
    await el.updateComplete;
    await expectSpacer('the height of the new content');

    // Grabbing and moving a card inside a windowed column keeps its tab stop pinned via O(1) lookup.
    await focusByKeyboard(card(el, 'n0')!);
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    expect(card(el, 'n0')!.hasAttribute('data-grabbed')).to.equal(true);
    await sendKeys({ press: 'Escape' });
    await el.updateComplete;

    // A non-windowed column with >24 cards gets the `.large` content-visibility class.
    const medium = await board(html`<lr-kanban virtualize-threshold="100" .columns=${columns} .cards=${many(30)}></lr-kanban>`);
    const todoList = root(medium).querySelector<HTMLElement>('[data-column="todo"] [part="cards"]')!;
    const doneList = root(medium).querySelector<HTMLElement>('[data-column="done"] [part="cards"]')!;
    expect(todoList.classList.contains('large')).to.equal(true);
    expect(doneList.classList.contains('large')).to.equal(false);
  });
});

it('comes to rest when an application card has another height in every render', async () => {
  let renders = 0;
  await board(html`<lr-kanban virtualize-threshold="50" style="--lr-kanban-cell-max-block-size: 300px"
    .columns=${columns} .cards=${many(200)}
    .renderCard=${(item: LyraKanbanCard) => {
      if (item.id === 'n0') renders += 1;
      return html`<div style="min-height: ${renders % 2 ? 60 : 120}px">${item.label}</div>`;
    }}></lr-kanban>`);
  for (let frame = 0; frame < 40; frame += 1) await twoFrames();
  const settled = renders;
  for (let frame = 0; frame < 5; frame += 1) await twoFrames();
  expect(renders).to.equal(settled);
});

it('forgets the row positions of a windowed column that is removed', async () => {
  const el = await board(html`<lr-kanban virtualize-threshold="50" .columns=${columns} .cards=${many(200)}></lr-kanban>`);
  const kept = (el as unknown as { cellRows: ReadonlyMap<string, unknown> }).cellRows;
  expect(kept.size).to.equal(1);
  el.columns = columns.slice(1);
  await el.updateComplete;
  expect(kept.size).to.equal(0);
});

it('shows the lanes that fit into 10,000 cells with a notice, and moves no card', async () => {
  // Not displayed: the cell count is under test, not its layout.
  const el = await board(html`<lr-kanban style="display: none" .columns=${columns}
    .lanes=${Array.from({ length: 4000 }, (_, index) => ({ id: `l${index}`, label: `Lane ${index}` }))}
    .cards=${[{ id: 'a', column: 'todo', lane: 'l0', label: 'Shown' }, { id: 'z', column: 'todo', lane: 'l3999', label: 'Left out' }]}></lr-kanban>`);
  expect(root(el).querySelectorAll('[data-cell]').length).to.equal(9999);
  expect(root(el).querySelector('[part="limit"]')?.textContent).to.equal('Only the first 3,333 items are shown.');
  card(el, 'a')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
  await el.updateComplete;
  expect(card(el, 'a')!.hasAttribute('data-grabbed')).to.equal(false);
  expect(el.cards.length).to.equal(2);
}).timeout(20_000);
