import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraKanban, LyraKanbanCard, LyraKanbanMoveDetail } from './kanban.class.js';
import '../../lr-kanban.js';

const columns = [
  { id: 'todo', label: 'To do', limit: 3 },
  { id: 'doing', label: 'Doing', limit: 1 },
  { id: 'done', label: 'Done' },
];
const baseCards = (): LyraKanbanCard[] => [
  { id: 'a', column: 'todo', label: 'Write spec', description: 'Goals and non-goals' },
  { id: 'b', column: 'todo', label: 'Plan tasks' },
  { id: 'c', column: 'doing', label: 'Build board' },
  { id: 'd', column: 'done', label: 'Kickoff', disabled: true },
];

const root = (el: LyraKanban): ShadowRoot => el.shadowRoot!;
const card = (el: LyraKanban, id: string): HTMLElement =>
  [...root(el).querySelectorAll<HTMLElement>('[data-card-id]')].find((node) => node.dataset['cardId'] === id)!;
const cellIds = (el: LyraKanban, column: string, lane?: string): string[] => {
  const cell = [...root(el).querySelectorAll<HTMLElement>('[data-cell]')].find((node) =>
    node.dataset['column'] === column && (lane === undefined || node.dataset['lane'] === lane))!;
  return [...cell.querySelectorAll<HTMLElement>('[data-card-id]')].map((node) => node.dataset['cardId']!);
};
const focusedId = (el: LyraKanban): string | undefined => (root(el).activeElement as HTMLElement | null)?.dataset['cardId'];
const lastAnnouncement = (): string =>
  document.querySelector('[data-lr-live-region="polite"]')?.lastElementChild?.textContent ?? '';
const frames = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

async function board(template = html`<lr-kanban label="Sprint" .columns=${columns} .cards=${baseCards()}></lr-kanban>`): Promise<LyraKanban> {
  const el = await fixture<LyraKanban>(template);
  await el.updateComplete;
  return el;
}

describe('lr-kanban', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('renders columns, counts, limits and cards in English with no locale registered, and is accessible', async () => {
    const el = await board(html`<lr-kanban label="Sprint" .columns=${columns}
      .cards=${[...baseCards(), { id: 'e', column: 'doing', label: 'Review' }]}></lr-kanban>`);
    const base = root(el).querySelector<HTMLElement>('[part="base"]')!;
    expect(base.getAttribute('role')).to.equal('group');
    expect(base.getAttribute('aria-label')).to.equal('Sprint');
    const headers = [...root(el).querySelectorAll('[part="column-label"]')].map((node) => node.textContent);
    expect(headers).to.deep.equal(['To do', 'Doing', 'Done']);
    const counts = [...root(el).querySelectorAll('[part="column-count"]')].map((node) => node.textContent?.trim());
    expect(counts).to.deep.equal(['2 of 3', '2 of 1', '1']);
    const over = root(el).querySelectorAll('[part~="column-over-limit"]');
    expect(over.length).to.equal(1);
    expect(over[0]!.querySelector('[part="limit-status"]')?.textContent).to.equal('Over limit');
    expect(over[0]!.hasAttribute('data-over-limit')).to.equal(true);
    expect(cellIds(el, 'todo')).to.deep.equal(['a', 'b']);
    expect(card(el, 'a').querySelector('[part="card-description"]')?.textContent).to.equal('Goals and non-goals');
    expect(root(el).querySelector('#help')?.textContent).to.include('Press Space or Enter to pick up a card');
    // One tab stop: the first card.
    expect([...root(el).querySelectorAll('[tabindex="0"]')].map((node) => (node as HTMLElement).dataset['cardId'])).to.deep.equal(['a']);
    expect(card(el, 'a').getAttribute('aria-setsize')).to.equal('2');
    expect(card(el, 'b').getAttribute('aria-posinset')).to.equal('2');
    const list = card(el, 'a').parentElement!;
    expect(list.getAttribute('aria-labelledby')).to.equal('column-0-label');
    expect(getComputedStyle(over[0]!).outlineColor).to.not.equal(getComputedStyle(root(el).querySelector('[part="column"]')!).outlineColor);
    await expect(el).to.be.accessible();
  });

  it('routes a .strings override to the DOM', async () => {
    const el = await board(html`<lr-kanban .columns=${[{ id: 'x', label: 'X', limit: 0 }, { id: 'y', label: 'Y' }]}
      .cards=${[{ id: 'a', column: 'x', label: 'A' }]}
      .strings=${{ kanbanOverLimit: 'Trop', kanbanColumnCountLimit: '{count}/{limit}', kanbanEmptyCell: 'Vide' }}></lr-kanban>`);
    expect(root(el).querySelector('[part="limit-status"]')?.textContent).to.equal('Trop');
    expect(root(el).querySelector('[part="column-count"]')?.textContent?.trim()).to.equal('1/0');
    expect(root(el).querySelector('[part="empty"]')?.textContent).to.equal('Vide');
    expect(root(el).querySelector('[part="base"]')?.hasAttribute('role')).to.equal(false);
  });

  it('skips invalid, duplicate and dangling records without dropping valid neighbours', async () => {
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    const el = await board(html`<lr-kanban .columns=${[null, { id: 'todo', label: ' ' }, { id: 'todo', label: 'Dup' }, { id: '' }]}
      .cards=${[null, revoked.proxy, { id: 'a', column: 'todo', label: 'A' }, { id: 'a', column: 'todo', label: 'A2' },
        { id: 'z', column: 'missing', label: 'Z' }, { id: 'b', column: 'todo', label: '' }]}></lr-kanban>`);
    expect(root(el).querySelector('[part="column-label"]')?.textContent).to.equal('todo');
    expect(cellIds(el, 'todo')).to.deep.equal(['a', 'b']);
    expect(card(el, 'b').querySelector('[part="card-label"]')?.textContent).to.equal('b');
  });

  it('navigates with arrow keys, Home and End, swapping left and right under RTL', async () => {
    const el = await board();
    await focusByKeyboard(card(el, 'a'));
    await sendKeys({ press: 'ArrowDown' });
    expect(focusedId(el)).to.equal('b');
    await sendKeys({ press: 'ArrowRight' });
    expect(focusedId(el)).to.equal('c');
    await sendKeys({ press: 'ArrowRight' });
    expect(focusedId(el)).to.equal('d');
    await sendKeys({ press: 'ArrowLeft' });
    expect(focusedId(el)).to.equal('c');
    await sendKeys({ press: 'ArrowLeft' });
    await sendKeys({ press: 'End' });
    expect(focusedId(el)).to.equal('b');
    await sendKeys({ press: 'Home' });
    expect(focusedId(el)).to.equal('a');
    expect([...root(el).querySelectorAll('[tabindex="0"]')].length).to.equal(1);

    el.setAttribute('dir', 'rtl');
    await el.updateComplete;
    await sendKeys({ press: 'ArrowLeft' });
    expect(focusedId(el)).to.equal('c');
    await sendKeys({ press: 'ArrowRight' });
    expect(focusedId(el)).to.equal('a');
  });

  it('moves a card by keyboard through a cancelable request, then assigns a new cards array', async () => {
    const source = baseCards();
    Object.freeze(source);
    const el = await board(html`<lr-kanban .columns=${columns} .cards=${source}></lr-kanban>`);
    const requests: LyraKanbanMoveDetail[] = [];
    el.addEventListener('lr-card-move-request', (event) => requests.push((event as CustomEvent<LyraKanbanMoveDetail>).detail));
    await focusByKeyboard(card(el, 'b'));
    await sendKeys({ press: 'Space' });
    await waitUntil(() => lastAnnouncement().includes('Plan tasks picked up at To do, position 2 of 2'));
    expect(card(el, 'b').getAttribute('part')).to.equal('card card-grabbed');
    await expect(el).to.be.accessible();
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(cellIds(el, 'doing')).to.deep.equal(['c', 'b']);
    expect(focusedId(el)).to.equal('b');
    await waitUntil(() => lastAnnouncement() === 'Doing, position 2 of 2. Exceeds the limit of 1.');
    await sendKeys({ press: 'ArrowUp' });
    await el.updateComplete;
    expect(cellIds(el, 'doing')).to.deep.equal(['b', 'c']);
    expect(requests.length).to.equal(0);
    const moved = oneEvent(el, 'lr-card-move');
    await sendKeys({ press: 'Enter' });
    const done = await moved;
    expect(done.detail).to.deep.equal({
      card: 'b',
      from: { column: 'todo', lane: null, index: 1 },
      to: { column: 'doing', lane: null, index: 0 },
      overLimit: true,
    });
    expect(Object.isFrozen(done.detail)).to.equal(true);
    expect(requests).to.deep.equal([done.detail]);
    expect(el.cards.map((entry) => `${entry.id}:${entry.column}`)).to.deep.equal(['a:todo', 'b:doing', 'c:doing', 'd:done']);
    expect(el.cards[0]).to.equal(source[0]);
    expect(el.cards[1] === source[1]).to.equal(false);
    expect(source[1]!.column).to.equal('todo');
    await el.updateComplete;
    expect(focusedId(el)).to.equal('b');
    await waitUntil(() => lastAnnouncement() === 'Plan tasks moved to Doing, position 1 of 2.');
  });

  it('moves left in RTL to the next column', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div dir="rtl"><lr-kanban .columns=${columns} .cards=${baseCards()}></lr-kanban></div>`);
    const host = wrapper.querySelector<LyraKanban>('lr-kanban')!;
    await host.updateComplete;
    await focusByKeyboard(card(host, 'a'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowLeft' });
    await host.updateComplete;
    expect(cellIds(host, 'doing')).to.deep.equal(['a', 'c']);
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'ArrowRight' });
    await host.updateComplete;
    expect(cellIds(host, 'todo')).to.deep.equal(['a', 'b']);
  });

  it('cancels with Escape and leaves the data untouched', async () => {
    const el = await board();
    const before = el.cards;
    let requested = false;
    el.addEventListener('lr-card-move-request', () => { requested = true; });
    await focusByKeyboard(card(el, 'a'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
    expect(cellIds(el, 'todo')).to.deep.equal(['a', 'b']);
    expect(el.cards).to.equal(before);
    expect(requested).to.equal(false);
    expect(focusedId(el)).to.equal('a');
    await waitUntil(() => lastAnnouncement() === 'Write spec returned to To do, position 1 of 2.');
    // A disabled card cannot be picked up.
    await focusByKeyboard(card(el, 'd'));
    await sendKeys({ press: 'Space' });
    await el.updateComplete;
    expect(card(el, 'd').hasAttribute('data-grabbed')).to.equal(false);
    expect(card(el, 'd').getAttribute('part')).to.equal('card card-disabled');
  });

  it('honours a veto, and announces a move the host applied itself', async () => {
    const el = await board();
    const before = el.cards;
    const veto = (event: Event): void => event.preventDefault();
    el.addEventListener('lr-card-move-request', veto);
    let settled = false;
    el.addEventListener('lr-card-move', () => { settled = true; });
    await focusByKeyboard(card(el, 'a'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'Space' });
    await el.updateComplete;
    expect(el.cards).to.equal(before);
    expect(settled).to.equal(false);
    expect(cellIds(el, 'todo')).to.deep.equal(['a', 'b']);
    await waitUntil(() => lastAnnouncement() === 'The move of Write spec was not applied.');
    el.removeEventListener('lr-card-move-request', veto);

    el.addEventListener('lr-card-move-request', (event) => {
      event.preventDefault();
      const detail = (event as CustomEvent<LyraKanbanMoveDetail>).detail;
      el.cards = [
        { ...el.cards[1]! },
        { ...el.cards[0]!, column: detail.to.column },
        { ...el.cards[2]! },
        { ...el.cards[3]! },
      ];
    });
    await focusByKeyboard(card(el, 'a'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'Space' });
    await el.updateComplete;
    expect(cellIds(el, 'doing')).to.deep.equal(['a', 'c']);
    expect(settled).to.equal(false);
    await waitUntil(() => lastAnnouncement() === 'Write spec moved to Doing, position 1 of 2.');
  });

  it('refuses a move past a limit while enforce-limits is set', async () => {
    const el = await board(html`<lr-kanban enforce-limits .columns=${columns} .cards=${baseCards()}></lr-kanban>`);
    let requested = false;
    el.addEventListener('lr-card-move-request', () => { requested = true; });
    await focusByKeyboard(card(el, 'a'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'Space' });
    await waitUntil(() => lastAnnouncement() === 'Doing is at its limit of 1.');
    expect(requested).to.equal(false);
    expect(card(el, 'a').hasAttribute('data-grabbed')).to.equal(true);
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'Space' });
    await el.updateComplete;
    expect(requested).to.equal(true);
    expect(cellIds(el, 'done')).to.deep.equal(['a', 'd']);
  });

  it('crosses swimlanes and reports lanes in the detail and announcements', async () => {
    const lanes = [{ id: 'web', label: 'Web' }, { id: 'api', label: 'API' }];
    const el = await board(html`<lr-kanban .columns=${columns} .lanes=${lanes} .cards=${[
      { id: 'a', column: 'todo', lane: 'web', label: 'A' },
      { id: 'b', column: 'todo', lane: 'api', label: 'B' },
      { id: 'x', column: 'todo', label: 'No lane' },
    ]}></lr-kanban>`);
    expect(cellIds(el, 'todo', 'web')).to.deep.equal(['a']);
    expect(cellIds(el, 'todo', 'api')).to.deep.equal(['b']);
    expect(root(el).querySelectorAll('[part="lane-label"]').length).to.equal(6);
    expect(card(el, 'a').parentElement!.getAttribute('aria-labelledby')).to.equal('column-0-label lane-0-0');
    await focusByKeyboard(card(el, 'a'));
    await sendKeys({ press: 'ArrowDown' });
    expect(focusedId(el)).to.equal('b');
    await sendKeys({ press: 'ArrowUp' });
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    expect(cellIds(el, 'todo', 'api')).to.deep.equal(['a', 'b']);
    await waitUntil(() => lastAnnouncement() === 'To do, API, position 1 of 2');
    await expect(el).to.be.accessible();
    const moved = oneEvent(el, 'lr-card-move');
    await sendKeys({ press: 'Space' });
    expect((await moved).detail.to).to.deep.equal({ column: 'todo', lane: 'api', index: 0 });
    expect(el.cards.find((entry) => entry.id === 'a')?.lane).to.equal('api');
  });

  it('drags a card with the pointer and drops it on another column', async () => {
    const el = await board();
    const from = card(el, 'a').getBoundingClientRect();
    const target = root(el).querySelectorAll<HTMLElement>('[data-cell]')[2]!.getBoundingClientRect();
    const moved = oneEvent(el, 'lr-card-move');
    await sendMouse({ type: 'move', position: [Math.round(from.left + 10), Math.round(from.top + 10)] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [Math.round(from.left + 30), Math.round(from.top + 20)] });
    await sendMouse({ type: 'move', position: [Math.round(target.left + 10), Math.round(target.bottom - 2)] });
    await waitUntil(() => card(el, 'a')?.closest('[data-cell]')?.getAttribute('data-column') === 'done');
    await sendMouse({ type: 'up' });
    const detail = (await moved).detail;
    expect(detail.to).to.deep.equal({ column: 'done', lane: null, index: 1 });
    expect(cellIds(el, 'done')).to.deep.equal(['d', 'a']);
  });

  it('returns a dragged card on pointercancel without emitting anything', async () => {
    const el = await board();
    let requested = false;
    el.addEventListener('lr-card-move-request', () => { requested = true; });
    const source = card(el, 'a');
    const rect = source.getBoundingClientRect();
    const target = root(el).querySelectorAll<HTMLElement>('[data-cell]')[1]!.getBoundingClientRect();
    const init = (x: number, y: number): PointerEventInit => ({
      bubbles: true, composed: true, pointerId: 7, isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: y,
    });
    source.dispatchEvent(new PointerEvent('pointerdown', init(rect.left + 5, rect.top + 5)));
    el.dispatchEvent(new PointerEvent('pointermove', init(target.left + 10, target.bottom - 2)));
    await el.updateComplete;
    expect(cellIds(el, 'doing')).to.deep.equal(['c', 'a']);
    el.dispatchEvent(new PointerEvent('pointercancel', init(target.left + 10, target.bottom - 2)));
    await el.updateComplete;
    expect(cellIds(el, 'todo')).to.deep.equal(['a', 'b']);
    expect(root(el).querySelectorAll('[data-grabbed]').length).to.equal(0);
    expect(requested).to.equal(false);
    // A later move is unaffected by the interrupted gesture.
    el.dispatchEvent(new PointerEvent('pointermove', init(target.left + 10, target.bottom - 2)));
    await el.updateComplete;
    expect(cellIds(el, 'todo')).to.deep.equal(['a', 'b']);
  });

  it('ignores presses and keys on controls a card renders itself', async () => {
    const el = await board(html`<lr-kanban .columns=${columns} .cards=${baseCards()}
      .renderCard=${(entry: LyraKanbanCard, context: { index: number; total: number }) =>
        html`<span>${entry.label} ${context.index + 1}/${context.total}</span><button type="button">Open</button>`}></lr-kanban>`);
    expect(card(el, 'a').querySelector('[part="content"]')?.textContent).to.include('Write spec 1/2');
    const button = card(el, 'a').querySelector('button')!;
    await focusByKeyboard(button);
    await sendKeys({ press: 'Space' });
    await el.updateComplete;
    expect(card(el, 'a').hasAttribute('data-grabbed')).to.equal(false);
    const rect = button.getBoundingClientRect();
    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 3, isPrimary: true, button: 0, clientX: rect.left + 2, clientY: rect.top + 2 }));
    el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 3, isPrimary: true, buttons: 1, clientX: rect.left + 200, clientY: rect.top + 2 }));
    await el.updateComplete;
    expect(root(el).querySelectorAll('[data-grabbed]').length).to.equal(0);
  });

  it('stacks columns in a 320px allocation without overflowing', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="inline-size: 320px">
      <lr-kanban .columns=${columns} .cards=${[...baseCards(), { id: 'long', column: 'todo', label: 'A'.repeat(120) }]}></lr-kanban></div>`);
    const el = wrapper.querySelector<LyraKanban>('lr-kanban')!;
    await el.updateComplete;
    const columnRects = [...root(el).querySelectorAll('[part~="column"]')].map((node) => node.getBoundingClientRect());
    expect(columnRects[1]!.top).to.be.greaterThan(columnRects[0]!.bottom - 1);
    expect(el.scrollWidth).to.be.at.most(320);
    expect(root(el).querySelector<HTMLElement>('[part="board"]')!.scrollWidth).to.be.at.most(321);
    await expect(el).to.be.accessible();
  });

  it('stays content-sized in a shrink-to-fit parent', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="display: grid; place-items: center; inline-size: 900px">
      <lr-kanban .columns=${columns} .cards=${baseCards()}></lr-kanban></div>`);
    const el = wrapper.querySelector<LyraKanban>('lr-kanban')!;
    await el.updateComplete;
    expect(el.getBoundingClientRect().width).to.be.greaterThan(200);
  });

  it('flattens card transitions under reduced motion', async () => {
    await setReducedMotion('no-preference');
    try {
      const el = await board();
      expect(getComputedStyle(card(el, 'a')).transitionProperty).to.include('background-color');
      expect(Number.parseFloat(getComputedStyle(card(el, 'a')).transitionDuration)).to.be.greaterThan(0);
      await setReducedMotion('reduce');
      await frames();
      expect(getComputedStyle(card(el, 'a')).transitionDuration.split(',').every((value) => Number.parseFloat(value) <= 0.00001)).to.equal(true);
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('drops a pick-up on disconnect and starts clean after reconnect', async () => {
    const el = await board();
    await focusByKeyboard(card(el, 'a'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;
    expect(root(el).querySelectorAll('[data-grabbed]').length).to.equal(0);
    expect(cellIds(el, 'todo')).to.deep.equal(['a', 'b']);
    expect(root(el).querySelectorAll('[tabindex="0"]').length).to.equal(1);
  });

  it('hands focus to the nearest card when the focused card is removed', async () => {
    const el = await board();
    await focusByKeyboard(card(el, 'b'));
    el.cards = el.cards.filter((entry) => entry.id !== 'b');
    await el.updateComplete;
    await el.updateComplete;
    expect(focusedId(el)).to.equal('a');
  });

  it('restores focus to a neighboring card after adoption into another document', async () => {
    const el = await board();
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Board"></iframe>`);
    const destination = frame.contentDocument!;
    destination.body.append(destination.adoptNode(el));
    await el.updateComplete;
    await focusByKeyboard(card(el, 'b'), destination.body);
    expect(focusedId(el)).to.equal('b');
    el.cards = el.cards.filter((entry) => entry.id !== 'b');
    await el.updateComplete;
    await el.updateComplete;
    expect(focusedId(el)).to.equal('a');
  });

  it('windows a long cell and keeps the focused card rendered', async () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ id: `n${i}`, column: 'todo', label: `Card ${i}` }));
    const el = await board(html`<lr-kanban virtualize-threshold="50" .columns=${columns} .cards=${many}></lr-kanban>`);
    await el.updateComplete;
    const rendered = () => root(el).querySelectorAll('[data-cell] [data-card-id]').length;
    expect(rendered()).to.be.lessThan(100);
    expect(card(el, 'n0').getAttribute('aria-setsize')).to.equal('300');
    await focusByKeyboard(card(el, 'n0'));
    await sendKeys({ press: 'End' });
    await el.updateComplete;
    await waitUntil(() => focusedId(el) === 'n299');
    expect(card(el, 'n299').getAttribute('aria-posinset')).to.equal('300');
    expect(rendered()).to.be.lessThan(100);
    const list = card(el, 'n299').parentElement!;
    expect(list.scrollTop).to.be.greaterThan(0);
    await expect(el).to.be.accessible();
    const unwindowed = await board(html`<lr-kanban virtualize-threshold="0" .columns=${columns} .cards=${many}></lr-kanban>`);
    expect(root(unwindowed).querySelectorAll('[data-card-id]').length).to.equal(300);
  });

  it('treats non-array collections as an empty board and admits only well-formed lanes', async () => {
    const el = await board(html`<lr-kanban label="Sprint" .columns=${'todo'} .lanes=${7} .cards=${{ id: 'a' }}></lr-kanban>`);
    expect(root(el).querySelectorAll('[part="column"]').length).to.equal(0);
    // A lane without an id is skipped, and a blank lane label falls back to the id.
    el.columns = [{ id: 'todo', label: 'To do' }, { id: 'done', label: 'Done' }];
    el.lanes = [{ id: '', label: 'No id' }, { id: 'x', label: ' ' }, { id: 'y', label: 'Lane Y' }];
    el.cards = 'cards' as unknown as LyraKanbanCard[];
    await el.updateComplete;
    expect([...root(el).querySelectorAll('[part="column-count"]')].map((node) => node.textContent?.trim())).to.deep.equal(['0', '0']);
    expect([...new Set([...root(el).querySelectorAll('[part="lane-label"]')].map((node) => node.textContent))]).to.deep.equal(['x', 'Lane Y']);
    expect(root(el).querySelectorAll('[tabindex="0"]').length).to.equal(0);
    el.cards = [{ id: 'a', column: 'todo', lane: 'x', label: 'A' }, { id: 'b', column: 'done', lane: 'y', label: 'B' }];
    await el.updateComplete;
    expect(cellIds(el, 'todo', 'x')).to.deep.equal(['a']);
    expect(cellIds(el, 'done', 'y')).to.deep.equal(['b']);
  });

  it('marks disabled cards aria-disabled, omits grab help, and preserves disabled/hover forced-colors cues', async () => {
    const el = await board();
    const disabledCard = card(el, 'd');
    const enabledCard = card(el, 'a');
    expect(disabledCard.getAttribute('aria-disabled')).to.equal('true');
    expect(disabledCard.hasAttribute('aria-describedby')).to.equal(false);
    expect(enabledCard.hasAttribute('aria-disabled')).to.equal(false);
    expect(enabledCard.getAttribute('aria-describedby')).to.equal('help');
    expect(parseFloat(getComputedStyle(disabledCard).opacity)).to.be.lessThan(1);

    await setForcedColors('active');
    try {
      expect(getComputedStyle(disabledCard).opacity).to.equal('1');
      await hoverUntilMatched(enabledCard, 'pointer reaches enabled kanban card');
      await waitUntil(
        () => getComputedStyle(enabledCard).outlineStyle === 'solid',
        'forced-colors hover outline applies to enabled card',
      );
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
