import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-context-meter.js';
import type { LyraContextMeter, LyraContextMeterThreshold } from '../../lr-context-meter.js';

const THRESHOLDS: LyraContextMeterThreshold[] = [
  { at: 0, variant: 'success' },
  { at: 80, variant: 'danger' },
  { at: 50, variant: 'warning' },
];

const tones = (el: LyraContextMeter, part: string): (string | null)[] =>
  Array.from(el.shadowRoot!.querySelectorAll(`[part~="${part}"]`), node => node.getAttribute('data-tone'));

it('tones untoned segments from the used amount in capacity mode, keeping authored tones', async () => {
  const el = await fixture<LyraContextMeter>(html`<lr-context-meter total="100" with-legend
    .thresholds=${THRESHOLDS}
    .segments=${[{ label: 'History', value: 30 }, { label: 'Tools', value: 10, tone: 'brand' }]}></lr-context-meter>`);
  expect(tones(el, 'segment')).to.deep.equal(['success', 'brand']);

  el.segments = [{ label: 'History', value: 45 }, { label: 'Tools', value: 10, tone: 'brand' }];
  await el.updateComplete;
  expect(tones(el, 'segment')).to.deep.equal(['warning', 'brand']);
  expect(tones(el, 'legend-swatch')).to.deep.equal(['warning', 'brand']);

  // The used amount is clamped to the capacity before it is matched.
  el.segments = [{ label: 'History', value: 500 }];
  el.shape = 'ring';
  await el.updateComplete;
  expect(tones(el, 'segment')).to.deep.equal(['danger']);
});

it('leaves untoned segments neutral without a match, with hostile entries, and in proportion mode', async () => {
  const hostile = { get at(): number { throw new Error('hostile'); }, variant: 'danger' };
  const el = await fixture<LyraContextMeter>(html`<lr-context-meter total="100"
    .thresholds=${[{ at: 50, variant: 'warning' }, hostile, { at: Number.NaN, variant: 'danger' }, { at: 1, variant: 'loud' }]}
    .segments=${[{ label: 'History', value: 30 }]}></lr-context-meter>`);
  expect(tones(el, 'segment')).to.deep.equal(['neutral']);

  el.segments = [{ label: 'History', value: 60 }];
  await el.updateComplete;
  expect(tones(el, 'segment')).to.deep.equal(['warning']);

  el.mode = 'proportion';
  await el.updateComplete;
  expect(tones(el, 'segment')).to.deep.equal(['neutral']);
});
