import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-timeline.js';
import '../../lr-timeline-item.js';
import type { LyraTimeline } from '../../lr-timeline.js';
import type { LyraTimelineItem } from '../../lr-timeline-item.js';

const offsetOf = (item: Element): string => (item as HTMLElement).style.getPropertyValue('--_lr-timeline-item-offset');
const items = (el: LyraTimeline): LyraTimelineItem[] => [...el.querySelectorAll('lr-timeline-item')];

describe('lr-timeline measurement boundaries', () => {
  it('keeps a column while an automatic orientation has no usable width or font size', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="inline-size: 900px; font-size: 0">
      <lr-timeline orientation="auto"><lr-timeline-item>Queued</lr-timeline-item></lr-timeline></div>`);
    const el = wrapper.querySelector('lr-timeline')!;
    await el.updateComplete;
    expect(el.effectiveOrientation).to.equal('vertical');

    const hidden = await fixture<HTMLElement>(html`<div style="display: none; font-size: 16px">
      <lr-timeline orientation="auto"><lr-timeline-item>Queued</lr-timeline-item></lr-timeline></div>`);
    const collapsed = hidden.querySelector('lr-timeline')!;
    await collapsed.updateComplete;
    expect(collapsed.effectiveOrientation).to.equal('vertical');
    hidden.style.display = 'block';
    hidden.style.inlineSize = '900px';
    await waitUntil(() => collapsed.effectiveOrientation === 'horizontal', 'the revealed timeline did not use its room');
  });
});

describe('lr-timeline time scale boundaries', () => {
  it('ignores an unreadable range start and spreads an item without a timestamp evenly', async () => {
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    const el = await fixture<LyraTimeline>(html`<lr-timeline scale="time">
      <lr-timeline-item .timestamp=${'2024-01-01'}></lr-timeline-item>
      <lr-timeline-item></lr-timeline-item>
      <lr-timeline-item .timestamp=${'2024-01-11'}></lr-timeline-item>
    </lr-timeline>`);
    el.rangeEnd = '2024-01-21';
    el.rangeStart = revoked.proxy as unknown as Date;
    await el.updateComplete;
    await nextFrame();
    expect(items(el).map(offsetOf)).to.deep.equal(['0%', '50%', '100%']);
  });

  it('places an item by the timestamp it received while the timeline was detached', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-timeline scale="time">
      <lr-timeline-item .timestamp=${'2024-01-01'}></lr-timeline-item>
      <lr-timeline-item .timestamp=${'2024-01-06'}></lr-timeline-item>
      <lr-timeline-item .timestamp=${'2024-01-11'}></lr-timeline-item>
    </lr-timeline></div>`);
    const el = wrapper.querySelector('lr-timeline')!;
    await el.updateComplete;
    expect(items(el).map(offsetOf)).to.deep.equal(['0%', '50%', '100%']);
    el.remove();
    items(el)[1]!.timestamp = '2024-01-03';
    await items(el)[1]!.updateComplete;
    wrapper.append(el);
    await waitUntil(() => offsetOf(items(el)[1]!) === '20%', 'the detached timestamp was not applied');
    for (const [timestamp, offset] of [['2024-01-04', '30%'], ['2024-01-05', '40%']] as const) {
      items(el)[1]!.timestamp = timestamp;
      await waitUntil(() => offsetOf(items(el)[1]!) === offset, 'the connected timestamp was not applied');
    }
  });

  it('does not number a step nested inside other content', async () => {
    const el = await fixture<LyraTimeline>(html`<lr-timeline ordered>
      <lr-timeline-item>First</lr-timeline-item>
      <div><lr-timeline-item>Nested</lr-timeline-item></div>
      <lr-timeline-item>Second</lr-timeline-item>
    </lr-timeline>`);
    await el.updateComplete;
    await nextFrame();
    const marks = items(el).map(entry => entry.shadowRoot!.textContent!.match(/\d+/)?.[0]);
    expect(marks).to.deep.equal(['1', undefined, '2']);
  });
});

it('does not pull focus back when it is removed while a focused cluster dissolves', async () => {
  const el = await fixture<LyraTimeline>(html`<lr-timeline scale="time" collision="cluster">
    <lr-timeline-item .timestamp=${'2000-01-01'}><a href="#a">A</a></lr-timeline-item>
    <lr-timeline-item .timestamp=${'2000-01-02'}>B</lr-timeline-item>
    <lr-timeline-item .timestamp=${'2100-01-01'}>C</lr-timeline-item>
  </lr-timeline>`);
  const cluster = (): HTMLElement | null => items(el)[0]!.shadowRoot!.querySelector<HTMLElement>('[part="cluster"]');
  await waitUntil(() => cluster() !== null, 'the coincident items did not cluster');
  cluster()!.focus();
  const wrapper = el.parentElement!;
  el.addEventListener('focusout', () => el.remove(), { once: true });
  el.collision = 'overlap';
  await el.updateComplete;
  el.remove();
  await nextFrame();
  expect(document.activeElement === document.body).to.equal(true);
  wrapper.append(el);
  await waitUntil(() => cluster() === null, 'the cluster survived its mode change');
  expect(document.activeElement === document.body).to.equal(true);
});
