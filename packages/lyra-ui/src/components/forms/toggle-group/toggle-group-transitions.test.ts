import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraToggleGroup } from './toggle-group.class.js';
import type { LyraToggle } from '../toggle/toggle.class.js';
import '../../lr-toggle.js';
import '../../lr-toggle-group.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const control = (toggle: LyraToggle): HTMLButtonElement => toggle.shadowRoot!.querySelector<HTMLButtonElement>('[part~="button"]')!;
const togglesOf = (group: LyraToggleGroup): LyraToggle[] => [...group.querySelectorAll<LyraToggle>('lr-toggle')];
const stops = (group: LyraToggleGroup): (string | null)[] => togglesOf(group).map(toggle => control(toggle).getAttribute('tabindex'));

async function mount(mode: 'single' | 'multiple' = 'multiple'): Promise<LyraToggleGroup> {
  const group = await fixture<LyraToggleGroup>(html`<lr-toggle-group label="Formatting" selection-mode=${mode}>
    <lr-toggle value="a">A</lr-toggle><lr-toggle value="b">B</lr-toggle><lr-toggle value="c">C</lr-toggle>
  </lr-toggle-group>`);
  await group.updateComplete;
  await Promise.all(togglesOf(group).map(toggle => toggle.updateComplete));
  return group;
}

describe('lr-toggle-group transitions', () => {
  it('keeps the user\'s press when pressed toggles join a single group, and the first one without it', async () => {
    const pressedToggle = (value: string): LyraToggle => {
      const toggle = document.createElement('lr-toggle') as LyraToggle;
      toggle.value = value;
      toggle.textContent = value;
      toggle.pressed = true;
      return toggle;
    };
    const group = await mount('single');
    const second = togglesOf(group)[1]!;
    control(second).click();
    await waitUntil(() => second.pressed);
    const joined = pressedToggle('joined');
    group.prepend(joined);
    await waitUntil(() => !joined.pressed);
    expect([...group.value]).to.deep.equal(['b']);

    control(second).click();
    await waitUntil(() => !second.pressed);
    group.append(pressedToggle('x'), pressedToggle('y'));
    await waitUntil(() => group.value.length === 1);
    expect([...group.value]).to.deep.equal(['x']);
  });

  it('commits only the new choice when a rendered toggle moves in and is clicked before reconciliation', async () => {
    const group = await mount('single');
    group.value = ['a'];
    const moved = await fixture<LyraToggle>(html`<lr-toggle value="d">D</lr-toggle>`);
    const changes: string[][] = [];
    group.addEventListener('lr-change', event => changes.push([...event.detail.value]));
    group.append(moved);
    moved.click();
    expect(changes).to.deep.equal([['d']]);
    await moved.updateComplete;
    expect([...group.value]).to.deep.equal(['d']);
  });

  it('honours a pressed write immediately after insertion and drops the older pending value', async () => {
    const group = await mount('single');
    group.value = ['late'];
    const added = document.createElement('lr-toggle') as LyraToggle;
    added.value = 'd';
    added.textContent = 'D';
    group.append(added);
    added.pressed = true;
    togglesOf(group)[0]!.value = 'late';
    await added.updateComplete;
    expect([...group.value]).to.deep.equal(['d']);
  });

  it('restores group ownership after a toggle moves out and back before reconciliation', async () => {
    const group = await mount();
    const moved = togglesOf(group)[0]!;
    group.after(moved);
    expect(moved.getToolbarActions().length).to.equal(1);
    group.append(moved);
    await moved.updateComplete;
    expect(moved.getToolbarActions().length).to.equal(0);
    group.value = ['late'];
    moved.value = 'late';
    await waitUntil(() => moved.pressed, 'the group sees the returned toggle’s value write');
  });

  it('drops a pending value sync when the group is removed in the same task', async () => {
    const group = await mount();
    const parent = group.parentElement!;
    group.value = ['b'];
    await group.updateComplete;
    togglesOf(group)[1]!.value = 'renamed';
    group.remove();
    await Promise.resolve();
    expect(togglesOf(group)[1]!.pressed).to.equal(true);
    parent.append(group);
    await group.updateComplete;
    expect([...group.value]).to.deep.equal(['renamed']);
    group.value = ['late'];
    togglesOf(group)[2]!.value = 'late';
    await waitUntil(() => togglesOf(group)[2]!.pressed, 'a connected group applies the value once a toggle takes it');
    expect([...group.value]).to.deep.equal(['late']);
  });

  it('leaves arrow keys from other content and from a nested group to their owners', async () => {
    const outer = await mount();
    const button = document.createElement('button');
    const inner = document.createElement('lr-toggle-group') as LyraToggleGroup;
    inner.label = 'Nested';
    inner.innerHTML = '<lr-toggle value="x">X</lr-toggle><lr-toggle value="y">Y</lr-toggle>';
    outer.append(button, inner);
    await inner.updateComplete;
    await waitUntil(() => inner.querySelectorAll<LyraToggle>('lr-toggle')[1]!.hasUpdated);
    const before = togglesOf(outer).slice(0, 3).map(toggle => control(toggle).getAttribute('tabindex'));
    await focusByKeyboard(button);
    const fromButton = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true });
    button.dispatchEvent(fromButton);
    expect(fromButton.defaultPrevented).to.equal(false);
    expect(document.activeElement === button).to.equal(true);
    await focusByKeyboard(control(togglesOf(inner)[0]!));
    const fromNested = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true });
    control(togglesOf(inner)[0]!).dispatchEvent(fromNested);
    await waitUntil(() => stops(inner)[1] === '0');
    expect(stops(inner)).to.deep.equal(['-1', '0']);
    expect(togglesOf(outer).slice(0, 3).map(toggle => control(toggle).getAttribute('tabindex'))).to.deep.equal(before);
  });

  it('gives up a focus repair when the group leaves before the replacement toggle renders', async () => {
    const group = await mount();
    const parent = group.parentElement!;
    const [first, ...rest] = togglesOf(group);
    await focusByKeyboard(control(first!));
    const replacement = document.createElement('lr-toggle') as LyraToggle;
    replacement.value = 'z';
    replacement.textContent = 'Z';
    for (const toggle of rest) toggle.remove();
    first!.replaceWith(replacement);
    await waitUntil(() => !replacement.isUpdatePending || !first!.isConnected);
    group.remove();
    await replacement.updateComplete;
    expect(document.activeElement === document.body).to.equal(true);
    parent.append(group);
    await group.updateComplete;
    await replacement.updateComplete;
    expect(document.activeElement === document.body, 'a reconnect does not pull focus').to.equal(true);
    expect(control(replacement).getAttribute('tabindex')).to.equal('0');
  });

  it('keeps tracking a toggle when its own focus moves back before the focus loss settles', async () => {
    const group = await mount();
    const [first, second] = togglesOf(group);
    await focusByKeyboard(control(first!));
    control(first!).blur();
    control(first!).focus();
    await Promise.resolve();
    first!.remove();
    await waitUntil(() => document.activeElement === second, 'focus moves to the next toggle');
    expect(stops(group)).to.deep.equal(['0', '-1']);
  });

  it('bounds sparse hostile value arrays without hanging or throwing', async () => {
    const group = await mount();
    const sparse: string[] = [];
    sparse[1e7] = 'a';
    group.value = sparse;
    await group.updateComplete;
    expect(Array.isArray(group.value)).to.equal(true);
    expect(group.value.length).to.equal(0);
  });
});
