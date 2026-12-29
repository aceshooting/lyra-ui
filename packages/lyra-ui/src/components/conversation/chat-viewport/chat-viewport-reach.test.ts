import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import '../../lr-chat-viewport.js';
import '../../lr-virtual-list.js';
import type { LyraChatViewport } from '../../lr-chat-viewport.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import { twoFrames } from '../../../../test/frames.js';
import { row } from '../../../../test/chat-viewport-fixtures.js';

function recordReach(el: LyraChatViewport): string[] {
  const seen: string[] = [];
  for (const name of ['lr-reach-start', 'lr-reach-end'] as const) {
    el.addEventListener(name, (event) => {
      const { detail, bubbles, composed, cancelable } = event as CustomEvent<unknown>;
      seen.push(`${name}:${String(detail)}:${bubbles}:${composed}:${cancelable}`);
    });
  }
  return seen;
}

const START = 'lr-reach-start:null:true:true:false';
const END = 'lr-reach-end:null:true:true:false';

async function scrollTo(scroll: HTMLElement, top: number): Promise<void> {
  scroll.scrollTop = top;
  await twoFrames();
  await twoFrames();
}

describe('reach events', () => {
  it('fires once per arrival at either edge of a slotted transcript, not again for prepended history', async () => {
    const el = await fixture<LyraChatViewport>(html`
      <lr-chat-viewport style="block-size:120px">${Array.from({ length: 20 }, (_, i) => row(`m${i}`))}</lr-chat-viewport>
    `);
    const scroll = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
    await waitUntil(() => scroll.scrollTop > 0);
    await twoFrames();
    const seen = recordReach(el);
    el.follow = false;

    await scrollTo(scroll, 0);
    expect(seen).to.deep.equal([START]);

    // Older history arriving while the reader stays at the start does not re-request it.
    const older = document.createElement('div');
    render(Array.from({ length: 10 }, (_, i) => row(`old${i}`)), older);
    el.prepend(...older.children);
    await twoFrames();
    await twoFrames();
    expect(seen).to.deep.equal([START]);

    await scrollTo(scroll, 200);
    await scrollTo(scroll, 0);
    expect(seen).to.deep.equal([START, START]);

    await scrollTo(scroll, scroll.scrollHeight);
    expect(seen).to.deep.equal([START, START, END]);
  });

  it('reports the slotted virtual list reaching its start and end', async () => {
    const el = await fixture<LyraChatViewport>(html`
      <lr-chat-viewport style="block-size:120px">
        <lr-virtual-list style="--lr-virtual-list-height:120px" row-height="40"
          .items=${Array.from({ length: 60 }, (_, i) => i)}
          .renderItem=${(item: unknown) => html`row ${item}`}
          .keyFunction=${(item: unknown) => item as number}></lr-virtual-list>
      </lr-chat-viewport>
    `);
    const list = el.querySelector('lr-virtual-list') as LyraVirtualList;
    await list.updateComplete;
    const scroll = list.scrollContainer!;
    await waitUntil(() => scroll.scrollTop > 1000);
    await twoFrames();
    const seen = recordReach(el);
    el.follow = false;

    await scrollTo(scroll, 0);
    await waitUntil(() => seen.length === 1);
    expect(seen).to.deep.equal([START]);
    await scrollTo(scroll, scroll.scrollHeight);
    await waitUntil(() => seen.length === 2);
    expect(seen).to.deep.equal([START, END]);
  });

  it('reports the start again after the list has kept the reading position', async () => {
    const items = Array.from({ length: 60 }, (_, i) => i);
    const el = await fixture<LyraChatViewport>(html`
      <lr-chat-viewport style="block-size:120px">
        <lr-virtual-list style="--lr-virtual-list-height:120px" row-height="40" .items=${items}
          .renderItem=${(item: unknown) => html`row ${item}`} .keyFunction=${(item: unknown) => item as number}></lr-virtual-list>
      </lr-chat-viewport>
    `);
    const list = el.querySelector('lr-virtual-list') as LyraVirtualList;
    await list.updateComplete;
    const scroll = list.scrollContainer!;
    await waitUntil(() => scroll.scrollTop > 1000);
    await twoFrames();
    const seen = recordReach(el);
    el.follow = false;
    await scrollTo(scroll, 0);
    await waitUntil(() => seen.length === 1);

    list.items = [-5, -4, -3, -2, -1, ...items];
    await waitUntil(() => scroll.scrollTop === 200);
    await twoFrames();
    await twoFrames();
    expect(seen, 'the correction itself').to.deep.equal([START]);
    expect(el.follow).to.equal(false);

    await scrollTo(scroll, 0);
    await waitUntil(() => seen.length === 2);
    expect(seen).to.deep.equal([START, START]);
  });
});
