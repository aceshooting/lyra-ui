import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-time-strip.js';
import type { LyraTimeStrip } from './time-strip.class.js';

const intervals = [
  { start: 5, end: 9, kind: 'middle' },
  { start: 14, end: 21, kind: 'late' },
  { start: 4, end: 14, kind: 'inner' },
  { start: -2, end: 20, kind: 'outer' },
];

function parts(strip: LyraTimeStrip, name: string) {
  return Array.from(strip.shadowRoot!.querySelectorAll<HTMLElement>(`[part="${name}"]`));
}

it('packs clipped nested intervals and reuses a lane at an adjacent boundary', async () => {
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip dir="rtl" max="20" lane-mode="pack" .segments=${intervals}></lr-time-strip>
  `);
  const nodes = parts(strip, 'segment');
  const [outer, inner, middle, late] = nodes.map(node => node.getBoundingClientRect());
  expect(inner!.top).to.be.closeTo(outer!.bottom, 1);
  expect(middle!.top).to.be.closeTo(inner!.bottom, 1);
  expect(late!.top).to.equal(inner!.top);
  expect(late!.right).to.be.closeTo(inner!.left, 1);
  expect(parts(strip, 'track')[0]!.offsetHeight).to.equal(3 * nodes[0]!.offsetHeight);
  await focusByKeyboard(nodes[0]!);
  await sendKeys({ press: 'ArrowDown' });
  expect(strip.shadowRoot!.activeElement === nodes[1]).to.equal(true);
  await sendKeys({ press: 'ArrowDown' });
  expect(strip.shadowRoot!.activeElement === nodes[2]).to.equal(true);
  await sendKeys({ press: 'ArrowUp' });
  expect(strip.shadowRoot!.activeElement === nodes[1]).to.equal(true);
  await sendKeys({ press: 'Home' });
  await sendKeys({ press: 'ArrowLeft' });
  expect(strip.shadowRoot!.activeElement === nodes[1]).to.equal(true);
  await sendKeys({ press: 'End' });
  expect(strip.shadowRoot!.activeElement === nodes[3]).to.equal(true);
  expect(strip.shadowRoot!.querySelectorAll('tbody tr').length).to.equal(4);
  strip.removeAttribute('lane-mode');
  await strip.updateComplete;
  expect(new Set(nodes.map(node => node.offsetTop)).size).to.equal(1);
});

it('centers one clipped annotation across adjacent segments and exposes its range in the table', async () => {
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip dir="rtl" max="20" .segments=${[
      { start: 0, end: 4, kind: 'first' }, { start: 4, end: 12, kind: 'second' },
    ]} .annotations=${[
      { start: -1, end: 12, label: '12 minutes' }, { start: 30, end: 40, label: 'Later' },
    ]}></lr-time-strip>
  `);
  strip.style.inlineSize = '320px';
  const labels = parts(strip, 'annotation');
  expect(labels.length).to.equal(1);
  const label = labels[0]!;
  const track = parts(strip, 'track')[0]!.getBoundingClientRect();
  const box = label.getBoundingClientRect();
  expect(box.right).to.be.closeTo(track.right, 1);
  expect(box.width).to.be.closeTo(track.width * 0.6, 1);
  const range = document.createRange();
  range.selectNodeContents(label.firstElementChild!);
  const text = range.getBoundingClientRect();
  expect(text.left + text.width / 2).to.be.closeTo(box.left + box.width / 2, 1);
  expect(getComputedStyle(label).pointerEvents).to.equal('none');
  expect(Array.from(strip.shadowRoot!.querySelectorAll('tbody tr:last-child > *'), cell => cell.textContent))
    .to.deep.equal(['12 minutes', '', '0', '12']);
});

it('renders an independently assigned annotation on an otherwise empty axis', async () => {
  const strip = await fixture<LyraTimeStrip>(html`<lr-time-strip></lr-time-strip>`);
  expect(parts(strip, 'annotation').length).to.equal(0);
  strip.annotations = [{ start: 10, end: 18, label: 'Active window' }];
  await strip.updateComplete;
  expect(parts(strip, 'annotation').length).to.equal(1);
});

it('keeps an explicitly empty axis labeled and free of inspectable intervals', async () => {
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip min="0" max="24" label="Daily activity" summary="No activity recorded"
      .ticks=${[{ value: 0, label: 'Midnight' }, { value: 12, label: 'Noon' }]}></lr-time-strip>
  `);
  expect(parts(strip, 'track').length).to.equal(0);
  strip.setAttribute('with-empty-axis', '');
  await strip.updateComplete;
  expect(parts(strip, 'track').length).to.equal(1);
  expect(parts(strip, 'tick').map(node => node.textContent)).to.deep.equal(['Midnight', 'Noon']);
  expect(parts(strip, 'base')[0]!.getAttribute('aria-label')).to.equal('Daily activity');
  expect(parts(strip, 'summary')[0]!.textContent).to.equal('No activity recorded');
  expect(strip.shadowRoot!.querySelectorAll('[role="listitem"], tbody tr').length).to.equal(0);
  expect(parts(strip, 'legend').length).to.equal(0);
  await expect(strip).to.be.accessible();
  strip.max = 0;
  await strip.updateComplete;
  expect(parts(strip, 'track').length).to.equal(0);
});
