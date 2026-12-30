import { expect, fixture, html } from '@open-wc/testing';
import type { LyraTimeline } from './timeline.class.js';
import '../../lr-timeline.js';
import '../../lr-timeline-item.js';

it('does not compare each coincident item with every lane', async () => {
  const count = 64;
  const el = await fixture<LyraTimeline>(html`<lr-timeline scale="time" collision="stack" .rangeStart=${0} .rangeEnd=${4000}>
    ${Array.from({ length: count }, (_, index) => html`<lr-timeline-item .timestamp=${index}>${index}</lr-timeline-item>`)}
  </lr-timeline>`);
  await el.updateComplete;
  const native = Array.prototype.findIndex;
  let tests = 0;
  Array.prototype.findIndex = function (this: unknown[], test: (value: unknown, index: number, all: unknown[]) => unknown, self?: unknown) {
    return native.call(this, (value, index, all) => {
      if (typeof value === 'number') tests += 1;
      return test.call(self, value, index, all);
    });
  };
  try {
    el.rangeStart = 2000;
    await el.updateComplete;
  } finally {
    Array.prototype.findIndex = native;
  }
  const lanes = [...el.querySelectorAll<HTMLElement>('lr-timeline-item')].map((item) => item.style.getPropertyValue('--_lr-timeline-item-lane'));
  expect(lanes, 'all of them meet at the start of the axis').to.deep.equal(Array.from({ length: count }, (_, index) => String(index)));
  expect(tests).to.be.at.most(count * 2);
});
