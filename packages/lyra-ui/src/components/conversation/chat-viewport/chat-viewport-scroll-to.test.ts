import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames as nextFrame } from '../../../../test/frames.js';
import '../../lr-chat-viewport.js';
import '../../lr-virtual-list.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import type { ChatViewportMessageTarget, ChatViewportScrollBlock, LyraChatViewport } from './chat-viewport.class.js';

const auto = { behavior: 'auto' } as const;
const scroller = (el: LyraChatViewport): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;

const slotted = async (count = 20): Promise<LyraChatViewport> => {
  const el = await fixture<LyraChatViewport>(html`
    <lr-chat-viewport style="block-size:120px;--lr-chat-viewport-padding:10px">
      ${Array.from({ length: count }, (_, index) => html`<div id=${`m${index}`} style="block-size:40px;flex:none">
        <span id=${`inner${index}`}>${index}</span></div>`)}
    </lr-chat-viewport>`);
  await nextFrame();
  return el;
};

const virtual = async (): Promise<{ el: LyraChatViewport; list: LyraVirtualList; view: HTMLElement }> => {
  const el = await fixture<LyraChatViewport>(html`
    <lr-chat-viewport style="block-size:120px">
      <lr-virtual-list row-height="40"
        .items=${Array.from({ length: 200 }, (_, index) => ({ id: `m${index}` }))}
        .keyFunction=${(item: unknown) => (item as { id: string }).id}
        .renderItem=${(item: unknown) => html`<b>${(item as { id: string }).id}</b>`}
      ></lr-virtual-list>
    </lr-chat-viewport>`);
  const list = el.querySelector('lr-virtual-list') as LyraVirtualList;
  await waitUntil(() => (list.scrollContainer?.scrollTop ?? 0) > 7000, 'opens at the end');
  return { el, list, view: list.scrollContainer! };
};

describe('chat viewport: scrolling to a place', () => {
  it('scrolls to the top without an event and stays there while the transcript grows', async () => {
    const el = await slotted();
    const events: Event[] = [];
    el.addEventListener('lr-follow-change', event => events.push(event));
    expect(scroller(el).scrollTop).to.be.greaterThan(600);
    el.scrollToTop(auto);
    expect(el.follow).to.equal(false);
    el.append(document.createElement('p'));
    await nextFrame();
    expect([scroller(el).scrollTop, el.follow, events.length]).to.deep.equal([0, false, 0]);
    // The reader comes back to the end.
    scroller(el).scrollTop = 10_000;
    await waitUntil(() => el.follow);
    expect(events.length).to.equal(1);
  });

  it('keeps following released by a smooth scroll that starts at the end, and by a transcript that fits', async () => {
    const el = await slotted();
    el.scrollToTop();
    await waitUntil(() => scroller(el).scrollTop === 0, 'reaches the top');
    expect(el.follow).to.equal(false);

    const short = await slotted(1);
    short.scrollToTop(auto);
    short.insertAdjacentHTML('beforeend', '<div style="block-size:400px;flex:none"></div>');
    await nextFrame();
    expect([scroller(short).scrollTop, short.follow]).to.deep.equal([0, false]);
  });

  it('stays released where its own scroll ends near the end, until the reader moves down again', async function () {
    this.timeout(20_000);
    const settled = async (view: HTMLElement): Promise<void> => {
      for (let last = -1, rest = 0; rest < 10; last = view.scrollTop) {
        await nextFrame();
        rest = view.scrollTop === last ? rest + 1 : 0;
      }
    };
    const modes: [string, () => Promise<{ el: LyraChatViewport; view: HTMLElement }>, string][] = [
      ['slotted', async () => { const el = await slotted(); return { el, view: scroller(el) }; }, 'm19'],
      // 10 + 3 * 40 + 10 in a view of 120.
      ['short', async () => { const el = await slotted(3); return { el, view: scroller(el) }; }, 'm2'],
      ['virtual', virtual, 'm199'],
    ];
    for (const [mode, make, last] of modes) {
      for (const behavior of ['instant', 'auto', 'smooth'] as const) {
        const name = `${mode} ${behavior}`;
        const { el, view } = await make();
        el.scrollToTop({ behavior: 'instant' });
        await settled(view);
        let changes = 0;
        el.addEventListener('lr-follow-change', () => { changes += 1; });
        expect(el.scrollToMessage(last, { behavior }), name).to.equal(true);
        await waitUntil(() => view.scrollHeight - view.scrollTop - view.clientHeight <= 24 && view.scrollTop > 0, name, { timeout: 5000 });
        await settled(view);
        expect([el.follow, changes], name).to.deep.equal([false, 0]);

        view.dispatchEvent(new WheelEvent('wheel', { deltaY: -10, bubbles: true, composed: true }));
        view.scrollTop = 0;
        await settled(view);
        expect(el.follow, name).to.equal(false);
        view.dispatchEvent(new WheelEvent('wheel', { deltaY: 10, bubbles: true, composed: true }));
        view.scrollTop = view.scrollHeight;
        await waitUntil(() => el.follow, `${name}: the reader returns`);
        expect(changes, name).to.equal(1);
        // The next one has the same ids.
        el.remove();
      }
    }
  });

  it('stays released when content is added above a view near the end', async () => {
    const older = (): HTMLElement => {
      const row = document.createElement('div');
      row.style.cssText = 'block-size:60px;flex:none';
      return row;
    };
    for (const sameTask of [true, false]) {
      const el = await slotted();
      const view = scroller(el);
      const last = el.querySelector('#m19')!;
      let changes = 0;
      el.addEventListener('lr-follow-change', () => { changes += 1; });
      for (const round of [1, 2]) {
        const name = `slotted, same task ${sameTask}, round ${round}`;
        el.scrollToMessage(last, { behavior: 'instant' });
        if (!sameTask) await nextFrame();
        el.prepend(older());
        await nextFrame();
        await nextFrame();
        expect([el.follow, changes], name).to.deep.equal([false, 0]);
        expect(last.getBoundingClientRect().bottom, name).to.be.at.most(view.getBoundingClientRect().bottom + 1);
      }
      // Something new below, then the reader goes to it.
      el.append(older());
      await nextFrame();
      expect(el.follow).to.equal(false);
      view.scrollTop = view.scrollHeight;
      await waitUntil(() => el.follow, 'the reader arrives');
      el.remove();
    }

    const { el, list, view } = await virtual();
    el.scrollToMessage('m199', { behavior: 'instant' });
    // wait-reason: the jump of the list counts as finished after a rest of 500 ms.
    await new Promise(resolve => setTimeout(resolve, 700));
    const before = view.scrollTop;
    list.items = [{ id: 'older1' }, { id: 'older2' }, ...(list.items as readonly unknown[])];
    await list.updateComplete;
    // The page keeps the place in a virtual list.
    view.scrollTop = before + 80;
    expect(view.scrollTop).to.be.closeTo(before + 80, 1);
    await nextFrame();
    await nextFrame();
    expect(el.follow, 'virtual').to.equal(false);
  });

  it('jumps at once with "instant" where a style asks for smooth scrolling', async () => {
    const el = await slotted();
    const view = scroller(el);
    view.style.scrollBehavior = 'smooth';
    el.scrollToTop({ behavior: 'instant' });
    expect(view.scrollTop).to.equal(0);
    el.scrollToMessage(5, { behavior: 'instant' });
    expect(view.scrollTop).to.be.closeTo(210, 1);
    el.unreadStartIndex = 10;
    await el.updateComplete;
    el.scrollToUnread({ behavior: 'instant' });
    expect(view.scrollTop).to.be.greaterThan(380);
    el.scrollToBottom({ behavior: 'instant' });
    await el.updateComplete;
    expect(view.scrollHeight - view.scrollTop - view.clientHeight).to.be.at.most(1);
  });

  it('finds a message by element, id and index and places it in its own scroll container only', async () => {
    const el = await slotted();
    const pageTop = window.scrollY;
    const view = scroller(el);
    const cases: [ChatViewportMessageTarget, ChatViewportScrollBlock | undefined, from: number, to: number][] = [
      ['m5', undefined, 0, 210],
      [5, 'start', 0, 210],
      [el.querySelector('#inner5')!, 'start', 0, 210],
      ['m5', 'end', 0, 130],
      ['m5', 'nearest', 0, 130],
      ['m5', 'nearest', 400, 210],
      ['m5', 'nearest', 170, 170],
    ];
    for (const [target, block, from, to] of cases) {
      view.scrollTop = from;
      await nextFrame();
      expect(el.scrollToMessage(target, { ...auto, block })).to.equal(true);
      const name = `${String(target)} ${block} from ${from}`;
      // The line box of the inner element does not start exactly at the row's edge.
      expect(view.scrollTop, name).to.be.closeTo(to, typeof target === 'object' ? 24 : 1);
      expect(el.follow, name).to.equal(false);
    }
    expect(window.scrollY).to.equal(pageTop);

    view.scrollTop = 0;
    el.follow = true;
    await el.updateComplete;
    const outside = document.createElement('div');
    for (const target of ['missing', -1, 20, 1.5, Number.NaN, outside]) expect(el.scrollToMessage(target)).to.equal(false);
    expect(el.follow).to.equal(true);
  });

  it('keeps the reader at the message that was first when older ones are put in front of it in a wrapper', async () => {
    const message = (name: string) => html`<div class="message" id=${name} style="block-size:40px;flex:none"><p><b>${name}</b></p></div>`;
    const outer = await fixture<HTMLElement>(html`
      <div style="block-size:200px;overflow:auto">
        <div style="block-size:150px"></div>
        <lr-chat-viewport style="block-size:120px;--lr-chat-viewport-padding:10px">
          <div class="list">${Array.from({ length: 20 }, (_, index) => message(`n${index}`))}</div>
        </lr-chat-viewport>
        <div style="block-size:600px"></div>
      </div>`);
    const el = outer.querySelector('lr-chat-viewport') as LyraChatViewport;
    const list = el.querySelector('.list')!;
    const pageTop = window.scrollY;
    const edgeOf = (target: Element): number => target.getBoundingClientRect().top - scroller(el).getBoundingClientRect().top;
    outer.scrollTop = 60;
    await nextFrame();
    const first = list.firstElementChild!;
    const older = document.createDocumentFragment();
    for (let index = 0; index < 50; index++) {
      const each = first.cloneNode(true) as HTMLElement;
      each.id = `o${index}`;
      older.append(each);
    }
    list.prepend(older);
    el.follow = false;
    await el.updateComplete;
    expect(el.scrollToMessage(first, { block: 'start', behavior: 'auto' })).to.equal(true);
    expect(edgeOf(first)).to.be.closeTo(0, 1);
    await nextFrame();
    await nextFrame();
    expect(edgeOf(first), 'after the layout has settled').to.be.closeTo(0, 1);
    expect([outer.scrollTop, window.scrollY, el.follow]).to.deep.equal([60, pageTop, false]);

    // Deep inside a message, and inside a custom element of the light tree.
    const host = document.createElement('x-message');
    host.innerHTML = '<section><i style="display:block;block-size:20px">deep</i></section>';
    host.style.display = 'block';
    list.children[30]!.after(host);
    for (const target of [list.children[10]!.querySelector('b')!, host.querySelector('i')!]) {
      expect(el.scrollToMessage(target, auto)).to.equal(true);
      expect(edgeOf(target)).to.be.closeTo(0, 1);
    }
    expect(el.scrollToMessage('n3', auto), 'by id').to.equal(true);
    expect(edgeOf(list.querySelector('#n3')!)).to.be.closeTo(0, 1);
    const top = scroller(el).scrollTop;
    expect(el.scrollToMessage(outer, auto)).to.equal(false);
    expect([scroller(el).scrollTop, outer.scrollTop]).to.deep.equal([top, 60]);
  });

  it('waits for the layout of a message, unless a newer request or the reader comes first', async () => {
    const make = (): LyraChatViewport => {
      const el = document.createElement('lr-chat-viewport') as LyraChatViewport;
      el.style.blockSize = '120px';
      el.innerHTML = Array.from({ length: 20 }, () => '<div style="block-size:40px;flex:none"></div>').join('');
      return el;
    };
    // The scroll area has its default padding here.
    const near = (top: number, offset: number): boolean => top >= offset && top <= offset + 24;
    const after: [string, (el: LyraChatViewport) => void, (top: number) => boolean][] = [
      ['alone', () => {}, top => near(top, 200)],
      ['then the top', el => el.scrollToTop(auto), top => top === 0],
      ['then the end', el => el.scrollToBottom(auto), top => top > 600],
      ['then following', el => { el.follow = true; }, top => top > 600],
      ['then another message', el => el.scrollToMessage(8, auto), top => near(top, 320)],
    ];
    for (const [name, then, reached] of after) {
      const parent = await fixture<HTMLElement>(html`<div></div>`);
      const el = make();
      parent.append(el);
      expect(el.scrollToMessage(5, auto), name).to.equal(true);
      then(el);
      await nextFrame();
      await nextFrame();
      expect(reached(scroller(el).scrollTop), `${name}: ${scroller(el).scrollTop}`).to.equal(true);
    }

    const el = await slotted();
    const late = document.createElement('div');
    late.style.flex = 'none';
    el.append(late);
    expect(el.scrollToMessage(late, auto)).to.equal(true);
    scroller(el).dispatchEvent(new WheelEvent('wheel', { deltaY: -10 }));
    scroller(el).scrollTop = 100;
    await nextFrame();
    late.style.blockSize = '40px';
    await nextFrame();
    expect(scroller(el).scrollTop).to.equal(100);
  });

  it('does not wait for ever for a message that is removed or stays hidden', async function () {
    this.timeout(8000);
    const el = await slotted();
    const [removed, hidden] = [document.createElement('div'), document.createElement('div')];
    removed.style.cssText = hidden.style.cssText = 'block-size:40px;flex:none';
    for (const late of [removed, hidden]) {
      late.style.display = 'none';
      el.append(late);
      expect(el.scrollToMessage(late, auto)).to.equal(true);
      if (late === removed) late.remove();
      scroller(el).scrollTop = 100;
      // wait-reason: the request ends after two seconds.
      await new Promise(resolve => setTimeout(resolve, 2100));
      late.style.display = 'block';
      if (late === removed) el.append(late);
      await nextFrame();
      await nextFrame();
      expect(scroller(el).scrollTop).to.equal(100);
    }

    // Older messages arriving in the meantime do not move the reader.
    const pending = document.createElement('div');
    el.append(pending);
    el.scrollToMessage(pending, auto);
    scroller(el).scrollTop = 200;
    await nextFrame();
    const read = el.querySelector('#m6')!;
    const before = read.getBoundingClientRect().top;
    for (let index = 0; index < 3; index++) {
      el.insertAdjacentHTML('afterbegin', '<div style="block-size:40px;flex:none"></div>');
      await nextFrame();
    }
    expect(read.getBoundingClientRect().top).to.be.closeTo(before, 1);

    // Dragging the scrollbar and leaving the page end the request.
    const view = scroller(el);
    const ends: [string, () => void][] = [
      ['drag', () => {
        Object.defineProperty(view, 'offsetWidth', { configurable: true, value: view.clientWidth + 20 });
        const { right, top } = view.getBoundingClientRect();
        view.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: right - 1, clientY: top + 5, bubbles: true, composed: true }));
        Reflect.deleteProperty(view, 'offsetWidth');
        window.dispatchEvent(new PointerEvent('pointerup'));
      }],
      ['disconnect', () => { const parent = el.parentElement!; el.remove(); parent.append(el); }],
    ];
    for (const [name, end] of ends) {
      const late = document.createElement('div');
      el.append(late);
      el.scrollToMessage(late, auto);
      end();
      view.scrollTop = 100;
      await nextFrame();
      late.style.cssText = 'block-size:40px;flex:none';
      await nextFrame();
      expect(view.scrollTop, name).to.equal(100);
    }

    // Following again in the meantime wins, too.
    const waiting = document.createElement('div');
    el.append(waiting);
    el.scrollToMessage(waiting, auto);
    el.follow = true;
    await el.updateComplete;
    waiting.style.cssText = 'block-size:40px;flex:none';
    await nextFrame();
    expect(el.follow).to.equal(true);
  });

  it('works on the rows of a virtual list, rendered or not', async () => {
    const { el, list, view } = await virtual();
    el.scrollToTop(auto);
    await waitUntil(() => view.scrollTop === 0);
    expect(el.follow).to.equal(false);
    await nextFrame();
    // The list replaces its rows while it scrolls, so a rendered element is looked up when it is used.
    const cases: [string | number | (() => Element), ChatViewportScrollBlock | undefined, number][] = [
      ['m100', undefined, 4000],
      [50, 'start', 2000],
      ['m100', 'end', 100 * 40 + 40 - view.clientHeight],
      ['m0', 'nearest', 0],
      [() => list.renderedRows[2]!.querySelector('b')!, 'start', 80],
    ];
    for (const [target, block, top] of cases) {
      const name = `${typeof target === 'function' ? 'element' : target} ${block}`;
      expect(el.scrollToMessage(typeof target === 'function' ? target() : target, { ...auto, block }), name).to.equal(true);
      await waitUntil(() => Math.abs(view.scrollTop - top) <= 1, `${name}: ${view.scrollTop}`);
      expect(el.follow, name).to.equal(false);
      await nextFrame();
    }
    for (const target of ['missing', 200, document.createElement('i')]) expect(el.scrollToMessage(target)).to.equal(false);

    // An indexed source is asked for the row and never searched.
    list.keyFunction = undefined;
    const source = { count: 200, itemAt: (index: number) => ({ id: `m${index}` }), keyAt: (index: number) => `k${index}` };
    list.source = source;
    await list.updateComplete;
    expect(el.scrollToMessage('k100')).to.equal(false);
    list.source = { ...source, indexOfKey: (key: string | number) => Number(String(key).slice(1)) };
    await list.updateComplete;
    expect(el.scrollToMessage('k100', auto)).to.equal(true);
    await waitUntil(() => Math.abs(view.scrollTop - 4000) <= 1, 'by source key');
    expect(el.scrollToMessage('k900')).to.equal(false);
  });
});
