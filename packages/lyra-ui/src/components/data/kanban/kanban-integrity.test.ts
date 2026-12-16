import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { applyKanbanMove, buildKanbanModel } from './kanban-model.js';
import type { LyraKanban, LyraKanbanCard, LyraKanbanMoveDetail, LyraKanbanPlacement } from './kanban.class.js';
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
const focusedId = (el: LyraKanban): string | undefined =>
  (root(el).activeElement as HTMLElement | null)?.dataset['cardId'];
const grabbedIds = (el: LyraKanban): string[] =>
  [...root(el).querySelectorAll<HTMLElement>('[data-grabbed]')].map((node) => node.dataset['cardId']!);
const keydown = (target: HTMLElement, key: string): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
};

interface HitTestSeam {
  hitTest(x: number, y: number): LyraKanbanPlacement | null;
}

async function board(template = html`<lr-kanban .columns=${columns} .cards=${baseCards()}></lr-kanban>`): Promise<LyraKanban> {
  const el = await fixture<LyraKanban>(template);
  await el.updateComplete;
  return el;
}

async function pickUp(el: LyraKanban, id: string): Promise<void> {
  await focusByKeyboard(card(el, id)!);
  await sendKeys({ press: 'Space' });
  await el.updateComplete;
}

describe('lr-kanban integrity', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('does not paint the hover fill on a disabled card', async () => {
    const el = await board(html`<lr-kanban style="--lr-transition-interactive: none; --lr-kanban-card-bg: rgb(0, 0, 255);
      --lr-kanban-card-hover-bg: rgb(255, 0, 0)" .columns=${columns} .cards=${baseCards()}></lr-kanban>`);
    const enabled = card(el, 'a')!;
    await hoverUntilMatched(enabled, 'the enabled card never became hovered');
    await waitUntil(() => getComputedStyle(enabled).backgroundColor === 'rgb(255, 0, 0)');
    const disabled = card(el, 'd')!;
    await hoverUntilMatched(disabled, 'the disabled card never became hovered');
    expect(getComputedStyle(disabled).backgroundColor).to.equal('rgb(0, 0, 255)');
    el.disabled = true;
    await el.updateComplete;
    await hoverUntilMatched(card(el, 'a')!, 'the card never became hovered on a disabled board');
    expect(getComputedStyle(card(el, 'a')!).backgroundColor).to.equal('rgb(0, 0, 255)');
  });

  it('keeps the grabbed fill under the pointer and the focus ring beside it', async () => {
    const el = await board(html`<lr-kanban style="--lr-transition-interactive: none; --lr-kanban-card-bg: rgb(0, 0, 255);
      --lr-kanban-card-hover-bg: rgb(255, 0, 0); --lr-kanban-card-grabbed-bg: rgb(0, 128, 0)"
      .columns=${columns} .cards=${baseCards()}></lr-kanban>`);
    await hoverUntilMatched(card(el, 'a')!, 'the card never became hovered');
    await waitUntil(() => getComputedStyle(card(el, 'a')!).backgroundColor === 'rgb(255, 0, 0)');
    await pickUp(el, 'a');
    const grabbed = card(el, 'a')!;
    expect(grabbed.hasAttribute('data-grabbed')).to.equal(true);
    await hoverUntilMatched(grabbed, 'the grabbed card never became hovered');
    const style = getComputedStyle(grabbed);
    expect(style.backgroundColor).to.equal('rgb(0, 128, 0)');
    expect(style.outlineStyle).to.equal('solid');
    expect(style.cursor).to.equal('grabbing');
    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
    await hoverUntilMatched(card(el, 'a')!, 'the returned card never became hovered');
    await waitUntil(() => getComputedStyle(card(el, 'a')!).backgroundColor === 'rgb(255, 0, 0)', 'hover did not return with the card');
  });

  it('never resolves a negative drop index from a card the data no longer has', async () => {
    const el = await board();
    await pickUp(el, 'a');
    const stale = card(el, 'b')!.getBoundingClientRect();
    // The host removes a rendered card; the DOM still shows it until the next render.
    el.cards = el.cards.filter((entry) => entry.id !== 'b');
    const to = (el as unknown as HitTestSeam).hitTest(stale.left + 4, stale.top + 2);
    expect(to?.column).to.equal('todo');
    expect(to?.index).to.equal(0);
  });

  it('leaves focus the user moved into the page when the board sits in another shadow root', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><button id="outside">Outside</button><div></div></div>`);
    const shell = wrapper.lastElementChild!.attachShadow({ mode: 'open' });
    const el = document.createElement('lr-kanban') as LyraKanban;
    el.columns = columns;
    el.cards = baseCards();
    shell.append(el);
    await el.updateComplete;
    await focusByKeyboard(card(el, 'a')!);
    // A navigation key queues focus for the next render; focus moves to the page before it runs.
    keydown(card(el, 'a')!, 'ArrowDown');
    const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
    outside.focus();
    await el.updateComplete;
    expect(document.activeElement?.id).to.equal('outside');
    expect(shell.activeElement === null).to.equal(true);
  });

  it('hands focus on to a neighbour when a card is removed while a control inside it is focused', async () => {
    const renderCard = (entry: LyraKanbanCard): unknown => html`<button data-edit=${entry.id}>Edit ${entry.label}</button>`;
    const el = await board(html`<lr-kanban .columns=${columns} .cards=${baseCards()} .renderCard=${renderCard}></lr-kanban>`);
    const button = root(el).querySelector<HTMLButtonElement>('[data-edit="a"]')!;
    await focusByKeyboard(button);
    expect((root(el).activeElement as HTMLElement | null)?.dataset['edit']).to.equal('a');
    el.cards = el.cards.filter((entry) => entry.id !== 'a');
    await el.updateComplete;
    await waitUntil(() => focusedId(el) === 'b', 'focus did not move to the neighbouring card');
  });

  it('keeps focus on a control inside a card across a data change', async () => {
    const renderCard = (entry: LyraKanbanCard): unknown => html`<button data-edit=${entry.id}>Edit ${entry.label}</button>`;
    const el = await board(html`<lr-kanban .columns=${columns} .cards=${baseCards()} .renderCard=${renderCard}></lr-kanban>`);
    await focusByKeyboard(root(el).querySelector<HTMLButtonElement>('[data-edit="b"]')!);
    el.cards = [...el.cards];
    await el.updateComplete;
    expect((root(el).activeElement as HTMLElement | null)?.dataset['edit']).to.equal('b');
  });

  it('returns a held card that becomes disabled', async () => {
    const el = await board();
    await pickUp(el, 'a');
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(grabbedIds(el)).to.deep.equal(['a']);
    el.cards = el.cards.map((entry) => (entry.id === 'a' ? { ...entry, disabled: true } : entry));
    await el.updateComplete;
    expect(grabbedIds(el)).to.deep.equal([]);
    expect(card(el, 'a')!.closest('[data-cell]')!.getAttribute('data-column')).to.equal('todo');
  });

  it('returns a held card when the cards become truncated', async () => {
    expectDevWarning(collectionTruncationWarningKey('lr-kanban', 'cards'));
    const el = await board(html`<lr-kanban virtualize-threshold="50" .columns=${columns} .cards=${baseCards()}></lr-kanban>`);
    let requested = false;
    el.addEventListener('lr-card-move-request', () => { requested = true; });
    await pickUp(el, 'a');
    el.cards = [...baseCards(), ...many(10_005)];
    await el.updateComplete;
    expect(grabbedIds(el)).to.deep.equal([]);
    await sendKeys({ press: 'Space' });
    await el.updateComplete;
    expect(requested).to.equal(false);
  });

  it('clamps the preview index when the target cell shrinks', async () => {
    const el = await board();
    await pickUp(el, 'a');
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    el.cards = el.cards.filter((entry) => entry.id !== 'c');
    await el.updateComplete;
    const request = oneEvent(el, 'lr-card-move-request');
    await sendKeys({ press: 'Space' });
    const detail = (await request).detail as LyraKanbanMoveDetail;
    expect(detail.to).to.deep.equal({ column: 'doing', lane: null, index: 0 });
  });

  it('commits nothing when the target column is removed before the drop key is handled', async () => {
    for (const enforce of [false, true]) {
      const el = await board(html`<lr-kanban ?enforce-limits=${enforce} .columns=${columns} .cards=${baseCards()}></lr-kanban>`);
      let moved = 0;
      el.addEventListener('lr-card-move', () => { moved += 1; });
      await pickUp(el, 'a');
      await sendKeys({ press: 'ArrowRight' });
      await el.updateComplete;
      const before = el.cards;
      el.columns = columns.filter((entry) => entry.id !== 'doing');
      // The drop key arrives before the board has rendered the change.
      expect(() => keydown(card(el, 'a')!, ' ')).not.to.throw();
      await el.updateComplete;
      expect(moved).to.equal(0);
      expect(el.cards).to.equal(before);
      expect(grabbedIds(el)).to.deep.equal([]);
      expect(card(el, 'a') !== undefined).to.equal(true);
    }
  });

  // The button is created by the other document, so it belongs to another realm's constructors.
  it('moves a card by keyboard, and keeps the move while focus enters the card, in another document', async () => {
    const el = await board();
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Board" width="800" height="600"></iframe>`);
    const destination = frame.contentDocument!;
    const inner = destination.createElement('button');
    inner.textContent = 'Edit';
    destination.body.append(destination.adoptNode(el));
    el.renderCard = (entry: LyraKanbanCard): unknown => (entry.id === 'a' ? html`${inner}` : entry.label);
    await el.updateComplete;
    await focusByKeyboard(card(el, 'a')!, destination.body);
    keydown(card(el, 'a')!, ' ');
    await el.updateComplete;
    expect(grabbedIds(el)).to.deep.equal(['a']);
    inner.focus();
    await el.updateComplete;
    expect(root(el).activeElement === inner, 'the inner control has focus').to.equal(true);
    expect(grabbedIds(el), 'focus inside the board keeps the move').to.deep.equal(['a']);
    const outside = destination.createElement('button');
    destination.body.append(outside);
    outside.focus();
    await el.updateComplete;
    expect(grabbedIds(el), 'focus leaving the board returns the card').to.deep.equal([]);
  });
});

describe('applyKanbanMove duplicates', () => {
  const model = (cards: readonly unknown[]) => buildKanbanModel(columns, [], cards);

  it('keeps a repeated reference to the moved object', () => {
    const repeated = { id: 'a', column: 'todo', label: 'A' };
    const other = { id: 'b', column: 'todo', label: 'B' };
    const source = [repeated, other, repeated];
    const result = applyKanbanMove(source, model(source), 'a', { column: 'done', lane: null, index: 0 });
    expect(result.length).to.equal(3);
    expect(result.filter((entry) => entry === repeated).length).to.equal(1);
    const after = model(result).placements.get('a')!;
    expect(after.column).to.equal('done');
    expect(after.card === repeated).to.equal(false);
  });

  it('keeps the moved card admitted ahead of a skipped record with its id', () => {
    const first = { id: 'a', column: 'todo', label: 'First' };
    const other = { id: 'b', column: 'todo', label: 'B' };
    const skipped = { id: 'a', column: 'done', label: 'Skipped' };
    const source = [first, other, skipped];
    const result = applyKanbanMove(source, model(source), 'a', { column: 'done', lane: null, index: 0 });
    expect(result.length).to.equal(3);
    expect(result.includes(skipped)).to.equal(true);
    const after = model(result).placements.get('a')!;
    expect((after.card as { label: string }).label).to.equal('First');
    expect(after.column).to.equal('done');
    // Every admitted entry keeps its relative order.
    expect(result.indexOf(other)).to.be.lessThan(result.indexOf(after.card));
  });
});
