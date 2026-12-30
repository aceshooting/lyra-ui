import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { ReleasedScroll, rowInView } from './released-scroll.js';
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
  it('keeps the rows of a virtual list in place while follow is off, and a message that a jump aims at', async () => {
    for (const jump of [false, true]) {
      const { el, list, view } = await virtual();
      const top = (id: string): number => {
        const row = [...list.shadowRoot!.querySelectorAll('b')].find(node => node.textContent === id);
        return row ? row.getBoundingClientRect().top - view.getBoundingClientRect().top : NaN;
      };
      el.scrollToTop({ behavior: 'instant' });
      await nextFrame();
      if (jump) el.scrollToMessage('m100', { behavior: 'smooth' });
      const before = top('m0');
      list.items = [...Array.from({ length: 5 }, (_, index) => ({ id: `new${index}` })), ...list.items];
      await waitUntil(() => Math.abs(top(jump ? 'm100' : 'm0') - (jump ? 0 : before)) <= 1.5, jump ? 'reaches the message' : 'stays');
      expect([el.follow, view.scrollTop]).to.deep.equal([false, jump ? 4200 : 200]);
      el.remove();
    }
  });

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

  const block = (height: number): HTMLElement => {
    const row = document.createElement('div');
    row.style.cssText = `block-size:${height}px;flex:none`;
    return row;
  };
  const wheel = (view: HTMLElement): boolean =>
    view.dispatchEvent(new WheelEvent('wheel', { deltaY: 10, bubbles: true, composed: true }));

  it('stays released for every way in which content above a view near the end is made up for', async () => {
    for (const change of ['a gesture first', 'more below in the same task'] as const) {
      const el = await slotted();
      const view = scroller(el);
      el.scrollToMessage('m19', { behavior: 'instant' });
      await nextFrame();
      if (change === 'a gesture first') wheel(view);
      else el.append(block(15));
      el.prepend(block(60));
      await nextFrame();
      await nextFrame();
      expect(el.follow, change).to.equal(false);
      view.scrollTop = view.scrollHeight;
      if (change === 'a gesture first') el.append(block(30));
      await nextFrame();
      view.scrollTop = view.scrollHeight;
      await waitUntil(() => el.follow, `${change}: the reader arrives`);
      el.remove();
    }
  });

  for (const [change, gesture, late, keys] of [
    ['a gesture first', true, false, true], ['a frame later', false, true, true],
    ['no keys, a gesture first', true, false, false], ['no keys, a frame later', false, true, false],
  ] as const) {
    it(`stays released when a virtual list gets older rows: ${change}`, async () => {
      const { el, list, view } = await virtual();
      if (!keys) list.keyFunction = undefined;
      await list.updateComplete;
      expect(el.scrollToMessage(199, { behavior: 'instant' })).to.equal(true);
      // wait-reason: the jump of the list counts as finished after a rest of 500 ms.
      await new Promise(resolve => setTimeout(resolve, 700));
      if (gesture) wheel(view);
      const before = view.scrollTop;
      // More rows than the list renders.
      list.items = [...Array.from({ length: 50 }, (_, index) => ({ id: `older${index}` })), ...(list.items as readonly unknown[])];
      await list.updateComplete;
      if (late) for (let frame = 0; frame < 2; frame++) await nextFrame();
      view.scrollTop = before + 2000;
      await nextFrame();
      await nextFrame();
      expect([el.follow, Math.round(view.scrollTop - before)], change).to.deep.equal([false, 2000]);
      list.items = [...(list.items as readonly unknown[]), { id: 'new1' }, { id: 'new2' }];
      await list.updateComplete;
      await nextFrame();
      expect(el.follow, 'more below').to.equal(false);
      view.scrollTop = view.scrollHeight;
      await waitUntil(() => el.follow, 'the reader arrives');
    });
  }

  /** A transcript whose last message fills the view alone, or whose first visible row starts above it. */
  const growing = async (mode: 'slotted' | 'virtual', last: number) => {
    const heights = [...Array<number>(19).fill(45), last];
    const message = (height: number, index: number) => html`<div id=${`m${index}`} style="flex:none">
      <div style="block-size:10px"></div><div style=${`block-size:${height - 20}px`}></div><div style="block-size:10px"></div></div>`;
    const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport style="block-size:120px;--lr-chat-viewport-padding:10px">${mode === 'slotted'
      ? heights.map(message)
      : html`<lr-virtual-list row-height="auto" .items=${heights} .keyFunction=${(_: unknown, index: number) => `m${index}`}
          .renderItem=${(height: unknown, index: number) => message(height as number, index)}></lr-virtual-list>`}</lr-chat-viewport>`);
    const list = el.querySelector('lr-virtual-list');
    await waitUntil(() => el.follow && (list ? list.scrollContainer : scroller(el))!.scrollTop > 700, `${mode} opens at the end`);
    const view = (list ? list.scrollContainer : scroller(el))!;
    el.scrollToMessage('m19', { block: 'end', behavior: 'instant' });
    // wait-reason: the jump of the list counts as finished after a rest of 500 ms.
    await new Promise(resolve => setTimeout(resolve, 700));
    expect([el.follow, view.scrollHeight - view.clientHeight - view.scrollTop <= 11], mode).to.deep.equal([false, true]);
    const inside = (id: string): HTMLElement => (list?.shadowRoot ?? el).querySelector<HTMLElement>(`#${id}`)!;
    const height = list?.offsetForIndex(20);
    const measured = async (): Promise<void> => {
      for (let frame = 0; list?.offsetForIndex(20) === height && list && frame < 60; frame++) await nextFrame();
    };
    return { el, view, inside, measured };
  };

  for (const [mode, change, last] of [
    ['slotted', 'a gesture first', 45], ['slotted', 'more below', 45], ['slotted', 'a gesture first', 400],
    ['slotted', 'more below', 400], ['virtual', 'a gesture first', 45], ['virtual', 'a frame later', 45],
  ] as const) {
    it(`stays released when the row at the top of the view grows above it: ${mode}, ${change}, last message ${last}`, async () => {
      const { el, view, inside, measured } = await growing(mode, last);
      const before = view.scrollTop;
      if (change === 'a gesture first') wheel(view);
      (inside(last === 45 ? 'm17' : 'm19').firstElementChild as HTMLElement).style.blockSize = '70px';
      if (change === 'more below') inside('m19').append(block(10));
      await measured();
      if (change === 'a frame later') await nextFrame();
      if (mode === 'virtual') view.scrollTop = before + 60;
      await nextFrame();
      expect(Math.round(view.scrollTop - before)).to.equal(60);
      expect(view.scrollHeight - view.clientHeight - view.scrollTop).to.be.at.most(24);
      expect(el.follow).to.equal(false);
      wheel(view);
      view.scrollTop -= 5;
      await nextFrame();
      view.scrollTop = view.scrollHeight;
      await waitUntil(() => el.follow, 'the reader arrives');
    });
  }

  for (const [mode, last, gesture] of [
    ['slotted', 45, false], ['slotted', 400, false], ['slotted', 400, true], ['virtual', 400, true],
  ] as const) {
    it(`follows again at the end of a message still being written: ${mode}, ${last}, gesture ${gesture}`, async () => {
      const { el, view, inside, measured } = await growing(mode, last);
      if (gesture) wheel(view);
      inside('m19').append(block(30));
      await measured();
      await nextFrame();
      expect(el.follow).to.equal(false);
      view.scrollTop = view.scrollHeight;
      await waitUntil(() => el.follow);
    });
  }

  it('follows again when the view goes to a new end in the task that adds it', async () => {
    const el = await slotted();
    const view = scroller(el);
    el.scrollToMessage('m19', { behavior: 'instant' });
    await nextFrame();
    el.append(block(30));
    view.scrollTop = view.scrollHeight;
    await waitUntil(() => el.follow);
  });

  it('follows again after one pixel down to the end, also in a scaled page', async () => {
    for (const scale of [1, 0.9, 0.7, 0.5]) {
      const el = await slotted();
      const view = scroller(el);
      el.scrollToMessage('m19', { behavior: 'instant' });
      el.style.transform = `scale(${scale})`;
      await nextFrame();
      const end = view.scrollTop;
      for (const by of [-1, 1]) {
        view.dispatchEvent(new WheelEvent('wheel', { deltaY: by, bubbles: true, composed: true }));
        view.scrollTop += by;
        await nextFrame();
        if (by < 0) expect([el.follow, view.scrollTop], `up at scale ${scale}`).to.deep.equal([false, end - 1]);
      }
      expect([el.follow, view.scrollTop], `down at scale ${scale}`).to.deep.equal([true, end]);
      el.remove();
    }
  });

  describe('with an indexed source whose keys are numbers', () => {
    const sourceOf = (first: number, count: number) => {
      const rows = new Map<string | number, number>(Array.from({ length: count }, (_, index) => [first + index, index]));
      return {
        count, itemAt: (index: number) => ({ id: `m${first + index}` }), keyAt: (index: number) => first + index,
        // Answers a key it cannot have, too.
        indexOfKey: (key: string | number) => typeof key === 'number' && !Number.isFinite(key) ? 0 : rows.get(key) ?? -1,
      };
    };
    const indexed = async () => {
      const made = await virtual();
      made.list.keyFunction = undefined;
      made.list.source = sourceOf(1000, 200);
      await made.list.updateComplete;
      return made;
    };

    it('stays released when older rows are added in front', async () => {
      const { el, list, view } = await indexed();
      el.scrollToMessage(199, { behavior: 'instant' });
      // wait-reason: the jump of the list counts as finished after a rest of 500 ms.
      await new Promise(resolve => setTimeout(resolve, 700));
      const before = view.scrollTop;
      list.source = sourceOf(950, 250);
      await list.updateComplete;
      for (let frame = 0; frame < 2; frame++) await nextFrame();
      view.scrollTop = before + 2000;
      await nextFrame();
      await nextFrame();
      expect([el.follow, Math.round(view.scrollTop - before)]).to.deep.equal([false, 2000]);
    });

    it('finds a row by the text of its key', async () => {
      const { el, view } = await indexed();
      expect(el.scrollToMessage('1100', auto)).to.equal(true);
      await waitUntil(() => Math.abs(view.scrollTop - 4000) <= 1);
      for (const target of ['01100', '1100.0', '', '1200', 'NaN', 'Infinity']) expect(el.scrollToMessage(target), target).to.equal(false);
    });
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

  it('keeps following when a message index is stale or unavailable', async () => {
    const { el, list, view } = await virtual();
    list.keyFunction = undefined;
    list.source = {
      count: 200,
      itemAt: (index: number) => ({ id: `m${index}` }),
      keyAt: (index: number) => `m${index}`,
      indexOfKey(key) {
        if (key === 'unavailable') throw new Error('Index unavailable');
        return 50;
      },
    };
    await list.updateComplete;
    const before = view.scrollTop;
    for (const id of ['removed', 'unavailable']) {
      expect(el.scrollToMessage(id, auto), id).to.equal(false);
      expect([el.follow, view.scrollTop]).to.deep.equal([true, before]);
    }
    expect(el.scrollToMessage('m50', auto)).to.equal(true);
    await waitUntil(() => Math.abs(view.scrollTop - 2000) <= 1);
  });

  it('searches once for a removed reading row per resize', async () => {
    const { el, list, view } = await virtual();
    let calls = 0;
    list.keyFunction = (item) => {
      calls++;
      return (item as { id: string }).id;
    };
    await list.updateComplete;
    const released = new ReleasedScroll(el, scroller => rowInView(list, scroller, []));
    released.hold(view);
    list.items = list.items.map((_, index) => ({ id: `replacement${index}` }));
    calls = 0;
    released.resized(view);
    // One check at the previous index and one pass over the replacement.
    expect(calls).to.be.within(1, list.items.length + 1);
  });

  it('checks array keys at most once for a missing numeric message id', async () => {
    const { el, list } = await virtual();
    let calls = 0;
    list.keyFunction = (_, index) => {
      calls++;
      return index;
    };
    await list.updateComplete;
    calls = 0;
    expect(el.scrollToMessage('999')).to.equal(false);
    expect(calls).to.be.at.most(list.items.length);
    expect(el.scrollToMessage('50', auto)).to.equal(true);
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
