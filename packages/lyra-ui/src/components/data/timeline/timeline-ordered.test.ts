import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-timeline.js';
import '../../lr-timeline-item.js';
import type { LyraTimeline } from '../../lr-timeline.js';
import type { LyraTimelineItem } from '../../lr-timeline-item.js';

expectLocaleFallback('ar-u-nu-arab', ['timeline']);

async function settle(el: LyraTimeline): Promise<void> {
  await el.updateComplete;
  for (const item of el.querySelectorAll<LyraTimelineItem>('lr-timeline-item')) await item.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  for (const item of el.querySelectorAll<LyraTimelineItem>('lr-timeline-item')) await item.updateComplete;
}

function numbers(el: LyraTimeline): string[] {
  return [...el.querySelectorAll<LyraTimelineItem>('lr-timeline-item')].map(
    (item) => item.shadowRoot!.querySelector('[part="marker-number"]')?.textContent?.trim() ?? ''
  );
}

function marker(item: LyraTimelineItem): HTMLElement {
  return item.shadowRoot!.querySelector<HTMLElement>('[part~="marker"]')!;
}

async function ordered(markup = 'ordered'): Promise<LyraTimeline> {
  const el = await fixture<LyraTimeline>(html`
    <lr-timeline aria-label="Application steps" ?ordered=${markup.includes('ordered')} start=${markup.includes('start') ? '5' : '1'}>
      <lr-timeline-item>Submit the form<span slot="timestamp">by 3 March</span></lr-timeline-item>
      <lr-timeline-item>Pay the fee<span slot="description">Within 10 working days.</span></lr-timeline-item>
      <lr-timeline-item>Collect the permit</lr-timeline-item>
    </lr-timeline>
  `);
  await settle(el);
  return el;
}

describe('lr-timeline ordered', () => {
  it('ends the rail halves of a centered marker outside a large marker', async () => {
    const el = await ordered();
    el.setAttribute('marker-alignment', 'center');
    el.setAttribute('style', '--lr-timeline-ordered-marker-size: 64px; --lr-timeline-connector-gap: 4px');
    for (const item of el.querySelectorAll('lr-timeline-item')) item.insertAdjacentHTML('beforeend', '<div style="block-size: 100px"></div>');
    await settle(el);
    const item = el.querySelectorAll<LyraTimelineItem>('lr-timeline-item')[1]!;
    const rail = item.shadowRoot!.querySelector('[part~="rail"]')!.getBoundingClientRect();
    const ring = marker(item).getBoundingClientRect();
    const half = (name: string) => Number.parseFloat(getComputedStyle(item.shadowRoot!.querySelector('[part~="rail"]')!, name).blockSize);
    expect(ring.height).to.be.closeTo(64, 0.5);
    expect(ring.top - (rail.top + half('::before'))).to.be.closeTo(4, 1);
    expect(rail.bottom - half('::after') - ring.bottom).to.be.closeTo(4, 1);
  });

  it('renders an ordered list with numbered, readable markers', async () => {
    const el = await ordered();
    expect(el.ordered).to.equal(true);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(base.localName).to.equal('ol');
    expect(base.getAttribute('role')).to.equal('list');
    expect(base.getAttribute('aria-label')).to.equal('Application steps');
    expect(numbers(el)).to.deep.equal(['1', '2', '3']);
    const first = el.querySelector<LyraTimelineItem>('lr-timeline-item')!;
    expect(first.getAttribute('role')).to.equal('listitem');
    // The number is real text in the accessibility tree, not a decorative glyph.
    expect(marker(first).hasAttribute('aria-hidden')).to.equal(false);
    expect(marker(first).querySelector('slot[name="marker-icon"]') === null).to.equal(true);
    await expect(el).to.be.accessible();
  });

  it('stays an unordered role="list" with decorative dots by default', async () => {
    const el = await ordered('');
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(base.localName).to.equal('div');
    expect(numbers(el)).to.deep.equal(['', '', '']);
    const first = el.querySelector<LyraTimelineItem>('lr-timeline-item')!;
    expect(marker(first).getAttribute('aria-hidden')).to.equal('true');
  });

  it('numbers from start, and falls back to 1 for a non-finite start', async () => {
    const el = await ordered('ordered start');
    expect(numbers(el)).to.deep.equal(['5', '6', '7']);
    el.start = Number.NaN;
    await settle(el);
    expect(numbers(el)).to.deep.equal(['1', '2', '3']);
    el.start = Number.POSITIVE_INFINITY;
    await settle(el);
    expect(numbers(el)).to.deep.equal(['1', '2', '3']);
    el.setAttribute('start', '0');
    await settle(el);
    expect(numbers(el)).to.deep.equal(['0', '1', '2']);
  });

  it('renumbers when items are added, removed or reordered, and clears a removed item', async () => {
    const el = await ordered();
    const [first, second, third] = [...el.querySelectorAll<LyraTimelineItem>('lr-timeline-item')];
    el.insertBefore(third!, first!);
    await settle(el);
    expect(numbers(el)).to.deep.equal(['1', '2', '3']);
    expect(third!.shadowRoot!.querySelector('[part="marker-number"]')!.textContent!.trim()).to.equal('1');
    const added = document.createElement('lr-timeline-item') as LyraTimelineItem;
    added.textContent = 'Archive the receipt';
    el.append(added);
    await settle(el);
    expect(numbers(el)).to.deep.equal(['1', '2', '3', '4']);
    second!.remove();
    document.body.append(second!);
    await settle(el);
    await second!.updateComplete;
    expect(numbers(el)).to.deep.equal(['1', '2', '3']);
    expect(second!.shadowRoot!.querySelector('[part="marker-number"]') === null).to.equal(true);
    second!.remove();
  });

  it('restores the dot marker and the unordered base when ordered is turned off', async () => {
    const el = await ordered();
    el.ordered = false;
    await settle(el);
    expect(el.shadowRoot!.querySelector('[part~="base"]')!.localName).to.equal('div');
    expect(numbers(el)).to.deep.equal(['', '', '']);
    const first = el.querySelector<LyraTimelineItem>('lr-timeline-item')!;
    expect(marker(first).getAttribute('aria-hidden')).to.equal('true');
    expect(marker(first).querySelector('slot[name="marker-icon"]') !== null).to.equal(true);
  });

  it('formats the step number for the effective locale', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div lang="ar-u-nu-arab">
        <lr-timeline ordered aria-label="Steps">
          <lr-timeline-item>One</lr-timeline-item>
          <lr-timeline-item>Two</lr-timeline-item>
        </lr-timeline>
      </div>
    `);
    const el = wrapper.querySelector<LyraTimeline>('lr-timeline')!;
    await settle(el);
    expect(numbers(el)).to.deep.equal(['١', '٢']);
  });

  it('paints the ordered marker as a ring around the number, at least as large as the token size', async () => {
    const el = await ordered();
    const first = el.querySelector<LyraTimelineItem>('lr-timeline-item')!;
    const style = getComputedStyle(marker(first));
    expect(parseFloat(style.borderTopWidth)).to.be.above(0);
    expect(style.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    first.style.setProperty('--lr-timeline-marker-size', '40px');
    const rect = marker(first).getBoundingClientRect();
    expect(rect.height).to.be.closeTo(40, 0.5);
    expect(rect.width).to.be.at.least(39.5);
  });

  it('clears the ordinal on disconnect and re-syncs immediately when moved to another timeline', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <lr-timeline id="first" ordered start="5" aria-label="First">
          <lr-timeline-item id="moved">Step A</lr-timeline-item>
          <lr-timeline-item>Step B</lr-timeline-item>
        </lr-timeline>
        <lr-timeline id="second" ordered start="20" aria-label="Second">
          <lr-timeline-item>Step C</lr-timeline-item>
        </lr-timeline>
        <lr-timeline id="plain" aria-label="Plain"></lr-timeline>
      </div>
    `);
    const first = wrapper.querySelector<LyraTimeline>('#first')!;
    const second = wrapper.querySelector<LyraTimeline>('#second')!;
    const plain = wrapper.querySelector<LyraTimeline>('#plain')!;
    const moved = wrapper.querySelector<LyraTimelineItem>('#moved')!;
    await settle(first);
    await settle(second);
    expect(moved.shadowRoot!.querySelector('[part="marker-number"]')?.textContent?.trim()).to.equal('5');

    // Moving directly into a different ordered timeline immediately syncs the new ordinal.
    second.append(moved);
    await moved.updateComplete;
    expect(moved.shadowRoot!.querySelector('[part="marker-number"]')?.textContent?.trim()).to.equal('21');

    // Moving into an unordered timeline clears the ordinal without leaving a stale badge.
    plain.append(moved);
    await moved.updateComplete;
    expect(moved.shadowRoot!.querySelector('[part="marker-number"]') === null).to.equal(true);
  });
});

describe('items moving between timelines', () => {
  it('keeps the number a later timeline\'s stale slot change would otherwise clear', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-timeline id="first" ordered><lr-timeline-item>A1</lr-timeline-item></lr-timeline>
      <lr-timeline id="second" ordered><lr-timeline-item>B1</lr-timeline-item><lr-timeline-item id="moved">B2</lr-timeline-item></lr-timeline>
    </div>`);
    const first = wrapper.querySelector<LyraTimeline>('#first')!;
    const second = wrapper.querySelector<LyraTimeline>('#second')!;
    await settle(first);
    await settle(second);
    const added = document.createElement('lr-timeline-item');
    added.textContent = 'A2';
    // The first timeline's slot change is signalled before the second's removal.
    first.append(added);
    first.append(wrapper.querySelector('#moved')!);
    await settle(first);
    await settle(second);
    expect(numbers(first)).to.deep.equal(['1', '2', '3']);
    expect(numbers(second)).to.deep.equal(['1']);
  });

  it('keeps the time-scale offset a later timeline\'s stale slot change would otherwise clear', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-timeline id="first" scale="time"><lr-timeline-item .timestamp=${0}>A1</lr-timeline-item></lr-timeline>
      <lr-timeline id="second" scale="time"
        ><lr-timeline-item .timestamp=${0}>B1</lr-timeline-item
        ><lr-timeline-item id="moved" .timestamp=${1000}>B2</lr-timeline-item></lr-timeline
      >
    </div>`);
    const first = wrapper.querySelector<LyraTimeline>('#first')!;
    const second = wrapper.querySelector<LyraTimeline>('#second')!;
    await settle(first);
    await settle(second);
    const added = document.createElement('lr-timeline-item') as LyraTimelineItem;
    added.timestamp = 500;
    first.append(added);
    const moved = wrapper.querySelector<HTMLElement>('#moved')!;
    first.append(moved);
    await settle(first);
    await settle(second);
    expect(moved.style.getPropertyValue('--_lr-timeline-item-offset')).to.equal('100%');
  });

  it('keeps an item clustered when it joins a cluster of an earlier timeline', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-timeline id="first" scale="time" collision="cluster" .rangeStart=${0} .rangeEnd=${1000}
        ><lr-timeline-item .timestamp=${500}>A1</lr-timeline-item></lr-timeline>
      <lr-timeline id="second" scale="time" collision="cluster" .rangeStart=${0} .rangeEnd=${1000}
        ><lr-timeline-item .timestamp=${500}>B1</lr-timeline-item
        ><lr-timeline-item id="moved" .timestamp=${500}>B2</lr-timeline-item></lr-timeline
      >
    </div>`);
    const first = wrapper.querySelector<LyraTimeline>('#first')!;
    const second = wrapper.querySelector<LyraTimeline>('#second')!;
    const moved = wrapper.querySelector<LyraTimelineItem>('#moved')!;
    const hidden = () => getComputedStyle(moved).visibility === 'hidden' || getComputedStyle(moved).display === 'none';
    await settle(first);
    await settle(second);
    expect(hidden(), 'clustered in the second timeline').to.equal(true);
    const added = document.createElement('lr-timeline-item') as LyraTimelineItem;
    added.timestamp = 500;
    // Old values of the marker: null means it was missing for a while and had to be put back.
    const before: (string | null)[] = [];
    const observer = new MutationObserver((records) => { before.push(...records.map((record) => record.oldValue)); });
    observer.observe(moved, { attributes: true, attributeOldValue: true, attributeFilter: ['data-lr-timeline-cluster-hidden'] });
    // The first timeline's slot change is signalled before the second's removal.
    first.append(added);
    first.append(moved);
    await settle(first);
    await settle(second);
    observer.disconnect();
    expect(before.includes(null), 'uncovered by the timeline it left').to.equal(false);
    expect(hidden(), 'clustered in the first timeline').to.equal(true);
    moved.timestamp = 0;
    await settle(first);
    await settle(first);
    expect(hidden(), 'released once it no longer collides').to.equal(false);
  });
});
