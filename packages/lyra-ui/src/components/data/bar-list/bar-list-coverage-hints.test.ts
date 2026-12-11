import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusAfterPointer, focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import type { LyraBarList, LyraBarListItem } from './bar-list.class.js';
import '../../lr-bar-list.js';

const rows: readonly LyraBarListItem[] = [
  { key: 'a', label: 'Alpha', value: 10, hint: 'Collected yesterday' },
  { key: 'b', label: 'Beta', value: 8, hint: 'Collected today' },
  { key: 'c', label: 'Gamma', value: 6 },
];

const tooltips = (el: LyraBarList): HTMLElement[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tooltip"]')];
const labels = (el: LyraBarList): HTMLElement[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="label"]')];
const shownHints = (el: LyraBarList): string[] =>
  tooltips(el).filter((tip) => !tip.hidden).map((tip) => tip.textContent ?? '');

describe('bar-list tooltip hints after the hint module has loaded', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('follows the pointer from row to row and keeps the hovered hint current across item updates', async () => {
    const el = await fixture<LyraBarList>(html`<lr-bar-list hint-mode="tooltip" sort="none" .items=${rows}></lr-bar-list>`);
    await el.updateComplete;
    await hoverUntilMatched(labels(el)[0]!, 'hovered the first label');
    await waitUntil(() => shownHints(el).join() === 'Collected yesterday', 'the hovered row shows its hint');
    el.items = [{ ...rows[0]!, hint: 'Collected last week' }, rows[1]!, rows[2]!];
    await el.updateComplete;
    expect(shownHints(el)).to.deep.equal(['Collected last week']);
    await hoverUntilMatched(labels(el)[1]!, 'hovered the second label');
    await waitUntil(() => shownHints(el).join() === 'Collected today', 'the hint follows the pointer');
    await resetMouse();
    await waitUntil(() => shownHints(el).length === 0, 'leaving the row hides its hint');
  });

  it('ignores touch pointer entry but opens on a mouse pointer entry', async () => {
    const el = await fixture<LyraBarList>(html`<lr-bar-list hint-mode="tooltip" .items=${rows}></lr-bar-list>`);
    await el.updateComplete;
    const anchor = el.shadowRoot!.querySelector<HTMLElement>('.hint-anchor')!;
    anchor.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }));
    await settlePointer();
    expect(shownHints(el)).to.deep.equal([]);
    anchor.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    await waitUntil(() => shownHints(el).length === 1, 'a mouse entry opens the hint');
    anchor.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    await waitUntil(() => shownHints(el).length === 0, 'the pointer leaving closes the hint');
  });

  it('opens on keyboard focus only, and keeps a keyboard-opened hint through an item update', async () => {
    const el = await fixture<LyraBarList>(html`<lr-bar-list hint-mode="tooltip" .items=${rows}></lr-bar-list>`);
    await el.updateComplete;
    await focusAfterPointer(labels(el)[0]!);
    await settlePointer();
    expect(shownHints(el)).to.deep.equal([]);
    await focusByKeyboard(labels(el)[1]!);
    await waitUntil(() => shownHints(el).join() === 'Collected today', 'keyboard focus opens the hint');
    el.items = [rows[0]!, { ...rows[1]!, hint: 'Collected an hour ago' }, rows[2]!];
    await el.updateComplete;
    expect(shownHints(el)).to.deep.equal(['Collected an hour ago']);
    labels(el)[1]!.blur();
    await waitUntil(() => shownHints(el).length === 0, 'blur closes the hint');
  });

  it('refreshes the description of a focused slotted label control when its hint changes', async () => {
    const el = await fixture<LyraBarList>(html`<lr-bar-list hint-mode="tooltip" .items=${rows}>
      <button slot="label-a">First category</button></lr-bar-list>`);
    await el.updateComplete;
    const control = el.querySelector('button')!;
    await focusByKeyboard(control);
    await waitUntil(() => shownHints(el).length === 1, 'keyboard focus opens the hint');
    const described = (): string => (control.ariaDescribedByElements ?? []).map((element) => element.textContent).join(' ');
    expect(described()).to.equal('Collected yesterday');
    el.items = [{ ...rows[0]!, hint: 'Revised this morning' }, rows[1]!, rows[2]!];
    await el.updateComplete;
    expect(described()).to.equal('Revised this morning');
    control.blur();
    await waitUntil(() => el.querySelectorAll(':scope > span[hidden]').length === 0, 'blur releases the description proxy');
  });

  it('tears down an open keyboard hint and its description when tooltip mode is turned off', async () => {
    const el = await fixture<LyraBarList>(html`<lr-bar-list hint-mode="tooltip" .items=${rows}>
      <button slot="label-b">Second category</button></lr-bar-list>`);
    await el.updateComplete;
    const control = el.querySelector('button')!;
    await focusByKeyboard(control);
    await waitUntil(() => shownHints(el).join() === 'Collected today', 'the focused control shows its hint');
    expect(el.querySelectorAll(':scope > span[hidden]')).to.have.length(1);
    el.hintMode = 'disclosure';
    await el.updateComplete;
    expect(tooltips(el)).to.have.length(0);
    expect(el.shadowRoot!.querySelectorAll('details[part="hint"]')).to.have.length(2);
    await waitUntil(() => el.querySelectorAll(':scope > span[hidden]').length === 0, 'the description proxy is released');
    expect((control.ariaDescribedByElements ?? []).length).to.equal(0);
  });

  it('leaves a hint-less row untouched when its slotted label changes', async () => {
    const el = await fixture<LyraBarList>(html`<lr-bar-list hint-mode="tooltip" .items=${rows}>
      <em slot="label-c">Third</em></lr-bar-list>`);
    await el.updateComplete;
    const label = labels(el).find((candidate) => candidate.querySelector('slot[name="label-c"]'))!;
    const replacement = document.createElement('strong');
    replacement.slot = 'label-c';
    replacement.textContent = 'Third, revised';
    el.querySelector('em')!.replaceWith(replacement);
    await settlePointer();
    expect(label.hasAttribute('tabindex')).to.equal(false);
    expect(label.hasAttribute('data-tooltip')).to.equal(false);
    expect(shownHints(el)).to.deep.equal([]);
  });
});

describe('bar-list ordering and secondary text', () => {
  it('keeps ties and missing values in source order for both sort directions', async () => {
    const items: readonly LyraBarListItem[] = [
      { label: 'First missing', value: Number.NaN },
      { label: 'Tie one', value: 5 },
      { label: 'Big', value: 9 },
      { label: 'Second missing', value: Number.POSITIVE_INFINITY },
      { label: 'Tie two', value: 5 },
    ];
    const el = await fixture<LyraBarList>(html`<lr-bar-list .items=${items}></lr-bar-list>`);
    const order = (): string[] => labels(el).map((label) => label.textContent?.trim() ?? '');
    expect(order()).to.deep.equal(['Big', 'Tie one', 'Tie two', 'First missing', 'Second missing']);
    el.sort = 'ascending';
    await el.updateComplete;
    expect(order()).to.deep.equal(['Tie one', 'Tie two', 'Big', 'First missing', 'Second missing']);
  });

  it('renders the secondary text of an unkeyed row as plain text', async () => {
    const el = await fixture<LyraBarList>(html`<lr-bar-list .items=${[{ label: 'Plain', value: 3, secondary: 'Estimated' }]}></lr-bar-list>`);
    const secondary = el.shadowRoot!.querySelector<HTMLElement>('[part="secondary"]');
    expect(secondary?.textContent?.trim()).to.equal('Estimated');
    expect(secondary?.querySelectorAll('slot')).to.have.length(0);
    await expect(el).shadowDom.to.be.accessible();
  });
});
