import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { createSimulationClock } from '../../../simulation-clock.js';
import { createTimeIndex } from '../../../time-index.js';
import { bindSequencePlayback } from '../../../sequence-time-binding.js';
import '../../lr-sequence-playback.js';
import type { LyraSequencePlayback } from './sequence-playback.class.js';

function control(player: LyraSequencePlayback, action: string): HTMLButtonElement {
  const button = player.shadowRoot!.querySelector<HTMLButtonElement>(`[part~="${action}-button"]`);
  if (!button) throw new Error(`Missing ${action} button`);
  return button;
}

it('keeps only the primary button and range by default and adds four named frame controls on opt-in', async () => {
  const player = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`);
  expect(player.shadowRoot!.querySelectorAll('button').length).to.equal(1);
  expect(player.shadowRoot!.querySelectorAll('input[type="range"]').length).to.equal(1);
  player.withTransport = true;
  await player.updateComplete;
  const actions = ['first', 'previous', 'next', 'last'];
  expect(actions.map(action => control(player, action).getAttribute('aria-label'))).to.deep.equal([
    'First item', 'Previous', 'Next', 'Last item',
  ]);
  expect(actions.map(action => control(player, action).getAttribute('aria-disabled'))).to.deep.equal([
    'true', 'true', 'false', 'false',
  ]);
  player.strings = { playbackFirst: 'Opening frame', previous: 'Back one', next: 'Forward one', playbackLast: 'Closing frame' };
  await player.updateComplete;
  expect(actions.map(action => control(player, action).getAttribute('aria-label'))).to.deep.equal([
    'Opening frame', 'Back one', 'Forward one', 'Closing frame',
  ]);
  await expect(player).to.be.accessible();
});

it('pauses and seeks once per button activation, retaining keyboard focus at the boundary and through count changes', async () => {
  const player = await fixture<LyraSequencePlayback>(html`
    <lr-sequence-playback with-transport item-count="3" current-index="1" interval-ms="60000"></lr-sequence-playback>
  `);
  const steps: number[] = [];
  player.addEventListener('lr-sequence-step', event => steps.push(event.detail.currentIndex));
  player.play();
  const next = control(player, 'next');
  await focusByKeyboard(next);
  await sendKeys({ press: 'Enter' });
  await player.updateComplete;
  expect(player.playing).to.equal(false);
  expect(steps).to.deep.equal([2]);
  expect(next.getAttribute('aria-disabled')).to.equal('true');
  expect(next.tabIndex).to.equal(-1);
  expect(player.shadowRoot!.activeElement === next).to.equal(true);
  await sendKeys({ press: 'Enter' });
  next.click();
  expect(steps).to.deep.equal([2]);
  player.itemCount = 5;
  await player.updateComplete;
  expect(next.getAttribute('aria-disabled')).to.equal('false');
  await sendKeys({ press: 'Space' });
  control(player, 'last').click();
  control(player, 'previous').click();
  control(player, 'first').click();
  expect(steps).to.deep.equal([2, 3, 4, 3, 0]);
  player.itemCount = 1;
  await player.updateComplete;
  expect(player.shadowRoot!.activeElement === next).to.equal(true);
  for (const action of ['first', 'previous', 'next', 'last']) {
    const button = control(player, action);
    expect(button.getAttribute('aria-disabled')).to.equal('true');
    button.click();
  }
  expect(steps).to.deep.equal([2, 3, 4, 3, 0]);
});

it('enters item zero from an overview with First or Next and reads the live index on successive presses', async () => {
  const player = await fixture<LyraSequencePlayback>(html`
    <lr-sequence-playback with-transport before-first item-count="4"></lr-sequence-playback>
  `);
  const steps: number[] = [];
  player.addEventListener('lr-sequence-step', event => {
    steps.push(event.detail.currentIndex);
    player.currentIndex = event.detail.currentIndex;
  });
  const first = control(player, 'first');
  const next = control(player, 'next');
  expect(first.getAttribute('aria-disabled')).to.equal('false');
  expect(control(player, 'previous').getAttribute('aria-disabled')).to.equal('true');
  next.click();
  next.click();
  expect(steps).to.deep.equal([0, 1]);
  expect(player.beforeFirst).to.equal(false);
  player.currentIndex = 0;
  player.beforeFirst = true;
  await player.updateComplete;
  first.click();
  first.click();
  expect(steps).to.deep.equal([0, 1, 0]);
  player.beforeFirst = true;
  player.play();
  expect(player.beforeFirst).to.equal(false);
  player.pause();
});

it('mirrors transport glyphs in RTL and keeps the command order and slider layout', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div style="width: 320px" dir="rtl">
    <lr-sequence-playback with-transport with-value full-width item-count="5" current-index="1"></lr-sequence-playback>
  </div>`);
  const player = wrapper.querySelector<LyraSequencePlayback>('lr-sequence-playback')!;
  const previous = control(player, 'previous');
  const next = control(player, 'next');
  const first = control(player, 'first');
  expect(first.getBoundingClientRect().left).to.be.greaterThan(next.getBoundingClientRect().left);
  const direction = (button: HTMLElement) => {
    const transform = getComputedStyle(button.querySelector('span')!).transform;
    return transform === 'none' ? 1 : new DOMMatrixReadOnly(transform).a;
  };
  expect(direction(previous)).to.equal(1);
  expect(direction(next)).to.equal(-1);
  expect(wrapper.scrollWidth).to.be.at.most(320);
  await focusByKeyboard(next);
  await sendKeys({ press: 'Enter' });
  expect(player.currentIndex).to.equal(2);
  wrapper.dir = 'ltr';
  expect(direction(previous)).to.equal(-1);
  expect(direction(next)).to.equal(1);
});

it('delegates an explicit frame seek to a bound clock and preserves programmatic stepping semantics', async () => {
  const player = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback with-transport></lr-sequence-playback>`);
  const times = createTimeIndex([100, 200, 300]);
  const clock = createSimulationClock({ range: [100, 300], instant: 100 });
  const release = bindSequencePlayback(player, clock, times);
  try {
    await player.updateComplete;
    player.play();
    player.next();
    expect(clock.snapshot.playing).to.equal(true);
    control(player, 'last').click();
    expect(clock.snapshot.instant).to.equal(300);
    expect(clock.snapshot.playing).to.equal(false);
  } finally {
    release();
    clock.dispose();
  }
});

it('reports the first item when Play leaves the overview, in index and in time mode', async () => {
  for (const duration of [0, 60_000]) {
    const player = await fixture<LyraSequencePlayback>(html`
      <lr-sequence-playback before-first item-count="4" interval-ms="60000" duration-ms=${duration}></lr-sequence-playback>
    `);
    const events: string[] = [];
    for (const name of ['lr-play', 'lr-sequence-step']) player.addEventListener(name, () => events.push(`${name}:${player.currentIndex}`));
    player.play();
    player.pause();
    player.play();
    player.pause();
    expect(events, `duration ${duration}`).to.deep.equal(['lr-play:0', 'lr-sequence-step:0', 'lr-play:0']);
  }
});

it('reports the first step on leaving the overview also when a play listener changes the number of steps', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback before-first item-count="4" interval-ms="60000"></lr-sequence-playback>`);
  const steps: number[] = [];
  el.addEventListener('lr-sequence-step', (event) => { steps.push((event as CustomEvent<{ currentIndex: number }>).detail.currentIndex); });
  el.addEventListener('lr-play', () => { el.itemCount = 6; }, { once: true });
  el.play();
  expect(steps).to.deep.equal([0]);
  el.pause();
});

it('asks for the text of a step only where it is shown', async () => {
  let calls = 0;
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="4" duration-ms="4000"
    .valueFormatter=${(index: number) => { calls += 1; return `Step ${index}`; }}></lr-sequence-playback>`);
  el.seek(1500);
  await el.updateComplete;
  expect(calls).to.equal(0);
  el.withValue = true;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="value"]')!.textContent).to.match(/^Step \d$/);
});
