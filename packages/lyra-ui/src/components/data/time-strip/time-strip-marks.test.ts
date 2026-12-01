import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-time-strip.js';
import type { LyraTimeStrip } from './time-strip.class.js';

const marks = [{ value: 75 }, { value: 25, label: 'Shift change' }];

function parts(strip: LyraTimeStrip, name: string) {
  return Array.from(strip.shadowRoot!.querySelectorAll<HTMLElement>(`[part~="${name}"]`));
}

it('opts into accessible text above or below the plot and formats unnamed marks', async () => {
  const strip = await fixture<LyraTimeStrip>(html`
    <lr-time-strip .marks=${marks} .positionFormatter=${(value: number) => `T${value}`}></lr-time-strip>
  `);
  expect(parts(strip, 'mark-label').length).to.equal(0);
  expect(parts(strip, 'mark').map(mark => mark.getAttribute('aria-label'))).to.deep.equal(['Shift change: T25']);
  strip.setAttribute('mark-label-placement', 'top');
  await strip.updateComplete;
  const labels = parts(strip, 'mark-label');
  const track = parts(strip, 'track')[0]!.getBoundingClientRect();
  const lane = parts(strip, 'mark-label-lane')[0]!;
  expect(labels.map(label => label.textContent)).to.deep.equal(['Shift change', 'T75']);
  expect(lane.getAttribute('aria-hidden')).to.equal('true');
  expect(lane.getBoundingClientRect().bottom).to.be.at.most(track.top);
  expect(parts(strip, 'mark').map(mark => mark.getAttribute('aria-label'))).to.deep.equal(['T75', 'Shift change: T25']);
  expect(parts(strip, 'table')[0]!.textContent).to.contain('T75');
  await expect(strip).to.be.accessible();

  strip.markLabelPlacement = 'bottom';
  strip.positionFormatter = () => ' ';
  await strip.updateComplete;
  const bottomLane = parts(strip, 'mark-label-lane')[0]!.getBoundingClientRect();
  expect(bottomLane.top).to.be.at.least(parts(strip, 'track')[0]!.getBoundingClientRect().bottom);
  expect(parts(strip, 'mark-label')[1]!.textContent).to.equal('75');

  strip.markLabelPlacement = 'none';
  await strip.updateComplete;
  expect(parts(strip, 'mark-label-lane').length).to.equal(0);
  expect(parts(strip, 'mark').length).to.equal(1);
});

for (const dir of ['ltr', 'rtl']) {
  it(`stays within a narrow ${dir} plot and staggers nearby mark labels without collisions`, async () => {
    const strip = await fixture<LyraTimeStrip>(html`
      <lr-time-strip dir=${dir} style="inline-size: 320px" mark-label-placement="top"
        .marks=${[
          { value: 100, label: 'End' },
          { value: 40, label: 'A very long first label for a threshold' },
          { value: 42, label: 'A very long second label for a threshold' },
          { value: 44, label: 'A very long third label for a threshold' },
          { value: 40, label: 'Duplicate' },
          { value: 0, label: 'Start' },
        ]}></lr-time-strip>
    `);
    const labels = parts(strip, 'mark-label');
    expect(labels.map(label => label.title)).to.deep.equal([
      'Start', 'A very long second label for a threshold', 'End',
      'A very long first label for a threshold', 'A very long third label for a threshold',
    ]);
    const plot = parts(strip, 'track')[0]!.getBoundingClientRect();
    const [start, second, end, first, third] = labels.map(label => label.getBoundingClientRect());
    expect(first!.top).to.equal(third!.top);
    expect(second!.bottom).to.be.at.most(first!.top);
    expect(dir === 'ltr' ? first!.right : third!.right).to.be.at.most((dir === 'ltr' ? third!.left : first!.left) + 1);
    expect(dir === 'ltr' ? start!.left : start!.right).to.be.closeTo(dir === 'ltr' ? plot.left : plot.right, 1);
    expect(dir === 'ltr' ? end!.right : end!.left).to.be.closeTo(dir === 'ltr' ? plot.right : plot.left, 1);
    expect(labels[3]!.scrollWidth).to.be.greaterThan(labels[3]!.clientWidth);
    expect(getComputedStyle(labels[3]!).textOverflow).to.equal('ellipsis');
    expect(parts(strip, 'mark').length).to.equal(6);
    expect(parts(strip, 'table')[0]!.textContent).to.contain('Duplicate');
  });
}
