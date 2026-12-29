import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { holdsActiveItem, requestActiveItemHold } from '../../../internal/active-item-hold.js';
import '../../lr-virtual-list.js';
import type { LyraVirtualList } from '../../lr-virtual-list.js';

interface Setup {
  el: LyraVirtualList;
  scroller: HTMLElement;
  /** Changes the rows: in place for a source, with a new array otherwise. */
  resize: (count: number) => Promise<void>;
  settle: () => Promise<void>;
  jump: () => void;
}

const heightOf = (index: number): number => (index % 2 ? 101 : 76);

for (const kind of ['indexed', 'array', 'external scroller'] as const) {
  const setup = async (): Promise<Setup> => {
    let count = 200;
    const items = Array.from({ length: count }, (_, index) => index);
    const source = { get count() { return count; }, itemAt: (index: number) => index, keyAt: (index: number) => index };
    const root = await fixture<HTMLElement>(html`<div style=${kind === 'external scroller' ? 'height:200px;overflow:auto' : ''}>
      <lr-virtual-list style="--lr-virtual-list-height:200px"
        .renderItem=${(item: unknown) => html`<div style="height:${heightOf(Number(item))}px">${item}</div>`}
        .keyFunction=${(item: unknown) => Number(item)}></lr-virtual-list></div>`);
    const el = root.querySelector<LyraVirtualList>('lr-virtual-list')!;
    if (kind === 'array') el.items = items;
    else el.source = source;
    if (kind === 'external scroller') el.scrollElement = root;
    const settle = async (): Promise<void> => {
      for (let index = 0; index < 8; index += 1) await nextFrame();
      await el.updateComplete;
    };
    await settle();
    return {
      el,
      settle,
      scroller: kind === 'external scroller' ? root : el.scrollContainer!,
      jump: () => el.scrollToIndex(199, { align: 'end', behavior: 'instant' }),
      resize: async (next) => {
        count = next;
        if (kind === 'array') el.items = items.slice(0, next);
        else el.requestUpdate();
        await settle();
      },
    };
  };
  const atEnd = (scroller: HTMLElement): boolean => scroller.scrollTop >= scroller.scrollHeight - scroller.clientHeight - 2;

  describe(`the end of a jump (${kind})`, () => {
    it('reaches its row through later measurements and a refresh', async () => {
      const { el, scroller, jump, settle } = await setup();
      jump();
      el.requestUpdate();
      await el.updateComplete;
      await settle();
      expect(atEnd(scroller)).to.equal(true);
    });

    for (const refresh of [false, true]) {
      it(`gives way to a newer position of the application${refresh ? ' after a refresh' : ''}`, async () => {
        const { el, scroller, jump, settle } = await setup();
        jump();
        if (refresh) el.requestUpdate();
        await el.updateComplete;
        scroller.scrollTop = 0;
        await settle();
        expect(scroller.scrollTop).to.equal(0);
        el.requestUpdate();
        await settle();
        expect(scroller.scrollTop).to.equal(0);
      });
    }

    it('gives way to a newer position when an update runs before its scroll event', async () => {
      const { el, scroller, jump, settle } = await setup();
      jump();
      await el.updateComplete;
      scroller.scrollTop = 0;
      el.requestUpdate();
      await el.updateComplete;
      await settle();
      expect(scroller.scrollTop).to.equal(0);
    });

    it('gives way to a newer jump', async () => {
      const { el, scroller, jump, settle } = await setup();
      jump();
      await el.updateComplete;
      el.scrollToIndex(0, { align: 'start', behavior: 'instant' });
      await settle();
      expect(scroller.scrollTop).to.be.lessThan(2);
    });

    it('does not come back after the list was empty', async () => {
      const { scroller, jump, resize } = await setup();
      jump();
      await resize(0);
      await resize(200);
      expect(scroller.scrollTop).to.be.lessThan(2);
    });

    it('does not come back after its row was gone', async () => {
      const { scroller, jump, resize } = await setup();
      jump();
      await resize(50);
      const shrunk = scroller.scrollTop;
      await resize(200);
      expect(atEnd(scroller)).to.equal(false);
      expect(scroller.scrollTop).to.be.closeTo(shrunk, 1);
    });

    it('does not come back after a reconnect', async () => {
      const { el, scroller, jump, settle } = await setup();
      jump();
      const parent = el.parentElement!;
      el.remove();
      parent.append(el);
      scroller.scrollTop = 0;
      await settle();
      el.requestUpdate();
      await settle();
      expect(scroller.scrollTop).to.be.lessThan(2);
    });

    it('starts again after an ended jump', async () => {
      const { scroller, jump, resize, settle } = await setup();
      jump();
      await resize(0);
      await resize(200);
      jump();
      await settle();
      expect(atEnd(scroller)).to.equal(true);
    });
  });
}

it('ends a smooth jump when the application scrolls away from its target', async () => {
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:200px"
    .source=${{ count: 200, itemAt: (index: number) => index }}
    .renderItem=${(item: unknown) => html`<div style="height:${heightOf(Number(item))}px">${item}</div>`}></lr-virtual-list>`);
  for (let index = 0; index < 4; index += 1) await nextFrame();
  const scroller = el.scrollContainer!;
  el.scrollToIndex(199, { align: 'end', behavior: 'smooth' });
  for (let index = 0; index < 120 && scroller.scrollTop < 50; index += 1) await nextFrame();
  expect(scroller.scrollTop).to.be.greaterThan(1);
  scroller.scrollTo({ top: 0, behavior: 'instant' });
  // wait-reason: the list judges a smooth jump 150 ms after the last scroll; it must not scroll again after that.
  await new Promise((resolve) => setTimeout(resolve, 500));
  await el.updateComplete;
  expect(scroller.scrollTop).to.equal(0);
});

/** The distance of every row in view from the top of the scroller. */
const rowTops = (el: LyraVirtualList, scroller: HTMLElement): Map<string, number> => {
  const view = scroller.getBoundingClientRect();
  return new Map(el.renderedRows.map((row) => [row.dataset['rowIndex']!, row.getBoundingClientRect()] as const)
    .filter(([, box]) => box.bottom > view.top && box.top < view.bottom)
    .sort(([, a], [, b]) => a.top - b.top).map(([index, box]) => [index, box.top - view.top]));
};

/** The row in the middle of the view, once the rows of 40 px there are measured and stand still for two frames. */
const middleRow = async (el: LyraVirtualList, scroller: HTMLElement): Promise<{ index: string; top: number }> => {
  let last = '';
  for (let still = 0, frame = 0; still < 2; frame += 1) {
    expect(frame, 'the rows come to rest').to.be.lessThan(60);
    await nextFrame();
    const tops = [...rowTops(el, scroller).values()];
    const covered = tops.length > 4 && tops[0]! <= 0 && tops.at(-1)! + 40 >= 200;
    const measured = covered && tops.every((top, i) => !i || Math.abs(top - tops[i - 1]! - 40) < 1);
    still = measured && last === String(tops) ? still + 1 : 0;
    last = String(tops);
  }
  const rows = [...rowTops(el, scroller)];
  const [index, top] = rows[rows.length >> 1]!;
  return { index, top };
};

for (const rowHeight of [40, 'auto'] as const) describe(`a smooth jump that the browser drops when it replaces another one (${rowHeight} rows)`, () => {
  const replaced = async (from = 0): Promise<{ el: LyraVirtualList; scroller: HTMLElement; drop: (step?: number) => void }> => {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:200px" .rowHeight=${rowHeight}
      .items=${Array.from({ length: 200 }, (_, index) => index)}
      .renderItem=${(item: unknown) => html`<div style="height:40px">${item}</div>`}></lr-virtual-list>`);
    for (let index = 0; index < 6; index += 1) await nextFrame();
    const scroller = el.scrollContainer!;
    // The next smooth scroll makes its first step and then stands still.
    const drop = (step = 2): void => {
      scroller.scrollTo = ((options: ScrollToOptions): void => {
        if (options.behavior !== 'smooth') {
          (Element.prototype.scrollTo as (options: ScrollToOptions) => void).call(scroller, options);
          return;
        }
        Reflect.deleteProperty(scroller, 'scrollTo');
        const direction = Math.sign((options.top ?? 0) - scroller.scrollTop);
        requestAnimationFrame(() => scroller.scrollTo({ top: scroller.scrollTop + direction * step, behavior: 'instant' }));
      }) as typeof scroller.scrollTo;
    };
    if (from) scroller.scrollTo({ top: from, behavior: 'instant' });
    for (let index = 0; from && index < 5; index += 1) await nextFrame();
    el.scrollToIndex(20, { align: 'start', behavior: 'smooth' });
    if (!from) await nextFrame();
    return { el, scroller, drop };
  };

  for (const [target, step] of [[150, 2], [4, 3], [1, 4]] as const) {
    it(`starts the jump to row ${target} again after a first step of ${step} px that nothing follows`, async () => {
      const { el, scroller, drop } = await replaced();
      drop(step);
      el.scrollToIndex(target, { align: 'start', behavior: 'smooth' });
      await waitUntil(() => {
        const row = el.renderedRows.find((candidate) => candidate.dataset['rowIndex'] === String(target));
        return row !== undefined && Math.abs(row.getBoundingClientRect().top - scroller.getBoundingClientRect().top) < 2;
      }, 'the jump has reached its row', { timeout: 4000 });
    });
  }

  for (const [move, frames] of [[300, 2], [-300, 0], [-41, 0], [rowHeight === 40 ? 40 : 60, 0]] as const) {
    it(`gives way to a scroll of the page by ${move} px ${frames ? 'after the first step' : 'in the same task'}`, async () => {
      const { el, scroller } = await replaced(1000);
      // Fixed rows make this a jump of 4000 px, where a scroll of the page starts at 1%.
      el.scrollToIndex((scroller.scrollTop + 4000) / 40, { align: 'start', behavior: 'smooth' });
      for (let index = 0; index < frames; index += 1) await nextFrame();
      const place = scroller.scrollTop + move;
      scroller.scrollTo({ top: place, behavior: 'instant' });
      const middle = rowHeight === 'auto' ? await middleRow(el, scroller) : undefined;
      // wait-reason: the list judges a smooth jump 150 ms after the last scroll; it must not scroll again after that.
      await new Promise((resolve) => setTimeout(resolve, 700));
      // Heights measured above the view may move the scroller, but never the rows in view.
      if (middle) expect(rowTops(el, scroller).get(middle.index), `row ${middle.index}`).to.be.closeTo(middle.top, 1);
      else expect(scroller.scrollTop).to.be.closeTo(place, 1);
    });
  }
});

for (const size of [100, 16]) {
  for (const replaces of [false, true]) {
    it(`reaches a row whose group label turns out ${size} px high ${replaces ? 'in a jump that replaces another one' : 'on the way'}`, async () => {
      const root = await fixture<HTMLElement>(html`<div><style>.sized::part(group) { height: ${size}px; box-sizing: border-box; }</style>
        <lr-virtual-list class="sized" style="--lr-virtual-list-height:200px" .rowHeight=${40}
          .items=${Array.from({ length: 200 }, (_, index) => index)}
          .groups=${[{ key: 'g', startIndex: 100, label: 'Group' }]}
          .renderItem=${(item: unknown) => html`<div style="height:40px">${item}</div>`}></lr-virtual-list></div>`);
      const el = root.querySelector<LyraVirtualList>('lr-virtual-list')!;
      for (let index = 0; index < 6; index += 1) await nextFrame();
      const scroller = el.scrollContainer!;
      if (replaces) {
        el.scrollToIndex(20, { align: 'start', behavior: 'smooth' });
        await nextFrame();
      }
      el.scrollToIndex(100, { align: 'start', behavior: 'smooth' });
      await waitUntil(() => Math.abs(scroller.scrollTop - 4000 - size) < 2, 'the row is below its measured label', { timeout: 4000 });
      // wait-reason: the jump can pass this place first; it then stops, is judged after a quiet moment, and is corrected.
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const row = el.renderedRows.find((candidate) => candidate.dataset['rowIndex'] === '100')!;
      expect(row.getBoundingClientRect().top - scroller.getBoundingClientRect().top).to.be.closeTo(0, 2);
    });
  }
}

describe('moves that replace another move', () => {
  const wait = (milliseconds: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, milliseconds));
  const mountRows = async (rowHeight: number | 'auto', count = 200): Promise<LyraVirtualList> => {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:200px" .rowHeight=${rowHeight}
      .items=${Array.from({ length: count }, (_, index) => index)}
      .renderItem=${(item: unknown) => html`<div style="height:${rowHeight === 'auto' ? 'var(--tall, 48px)' : '40px'}">${item}</div>`}></lr-virtual-list>`);
    for (let index = 0; index < 6; index += 1) await nextFrame();
    return el;
  };

  for (const rowHeight of [40, 'auto'] as const) {
    for (const delay of [0, 120]) {
      it(`stops a smooth scroll that a jump back replaces ${delay ? 'on its way' : 'in the same task'} (${rowHeight} rows)`, async () => {
        const el = await mountRows(rowHeight);
        const scroller = el.scrollContainer!;
        el.scrollToIndex(199);
        if (delay) await wait(delay);
        el.scrollToIndex(0);
        // wait-reason: a smooth scroll that was not stopped would still be moving, and no event reports that none is left.
        await wait(900);
        expect(scroller.scrollTop).to.be.lessThan(1);
      });
    }
  }

  // Rows above the view grow, and the browser caps the position that keeps the view in place. The
  // wanted position waits for the taller list, unless something else happens first.
  const armed = async (replace: (el: LyraVirtualList) => void): Promise<LyraVirtualList> => {
    const el = await mountRows('auto');
    const scroller = el.scrollContainer!;
    scroller.scrollTop = scroller.scrollHeight;
    for (let index = 0; index < 8; index += 1) await nextFrame();
    const native = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop')!;
    await new Promise<void>((resolve) => {
      Object.defineProperty(scroller, 'scrollTop', {
        configurable: true,
        get: () => native.get!.call(scroller) as number,
        set: (top: number) => {
          native.set!.call(scroller, top);
          delete (scroller as { scrollTop?: number }).scrollTop;
          // After the list has noted that the browser capped the position, before it renders.
          queueMicrotask(() => {
            replace(el);
            resolve();
          });
        },
      });
      el.style.setProperty('--tall', '180px');
    });
    return el;
  };
  const replacements: Record<string, (el: LyraVirtualList) => void> = {
    'new items': (el) => { el.items = Array.from({ length: 200 }, (_, index) => index + 1000); el.scrollContainer!.scrollTop = 0; },
    'the wheel': (el) => {
      el.scrollContainer!.dispatchEvent(new WheelEvent('wheel', { deltaY: -500 }));
      el.scrollContainer!.scrollTop = 0;
    },
    'another row height and a jump': (el) => {
      el.rowHeight = 48;
      el.scrollToIndex(0, { align: 'start', behavior: 'instant' });
    },
    'a reconnect': (el) => {
      const parent = el.parentElement!;
      el.remove();
      parent.append(el);
      el.scrollContainer!.scrollTop = 0;
    },
  };
  for (const [name, replace] of Object.entries(replacements)) {
    it(`drops the position kept for grown rows after ${name}`, async () => {
      const el = await armed(replace);
      for (let index = 0; index < 10; index += 1) await nextFrame();
      expect(el.scrollContainer!.scrollTop).to.be.lessThan(1);
    });
  }

  it('reaches the last row for an infinite index and the first for a negative or invalid one', async () => {
    const el = await mountRows(40);
    for (const [index, top] of [[Infinity, 7800], [-Infinity, 0], [100, 4000], [Number.NaN, 0]] as const) {
      el.scrollToIndex(index, { align: 'start', behavior: 'instant' });
      await nextFrame();
      expect(el.scrollContainer!.scrollTop, String(index)).to.be.closeTo(top, 1);
    }
  });

  for (const rowHeight of [40, 'auto'] as const) {
    for (const behavior of ['instant', 'smooth'] as const) {
      it(`carries out a ${behavior} jump of a hidden list once it is shown (${rowHeight} rows)`, async () => {
        const el = await mountRows(rowHeight);
        const parent = el.parentElement!;
        parent.style.display = 'none';
        for (let index = 0; index < 3; index += 1) await nextFrame();
        el.scrollToIndex(100, { align: 'start', behavior });
        // wait-reason: a smooth jump is judged after 150 ms, here while the list is still hidden.
        await wait(250);
        parent.style.display = '';
        for (let index = 0; index < 12; index += 1) await nextFrame();
        expect(el.renderedRows.some((row) => row.dataset['rowIndex'] === '100')).to.equal(true);
        expect(el.scrollContainer!.scrollTop).to.be.closeTo(el.offsetForIndex(100), 1);
      });
    }
  }

  const hiddenOrders: Record<string, { act: (el: LyraVirtualList) => void; row: number }> = {
    'a newer jump': { act: (el) => el.scrollToIndex(20, { align: 'start', behavior: 'instant' }), row: 20 },
    'data without that row': { act: (el) => { el.items = Array.from({ length: 50 }, (_, index) => index); }, row: 0 },
    'an empty list that is filled again': {
      act: (el) => {
        el.items = [];
        void el.updateComplete.then(() => { el.items = Array.from({ length: 200 }, (_, index) => index); });
      },
      row: 0,
    },
    'a reconnect': { act: (el) => { const parent = el.parentElement!; el.remove(); parent.append(el); }, row: 0 },
  };
  for (const rowHeight of [40, 'auto'] as const) {
    for (const [name, { act, row }] of Object.entries(hiddenOrders)) {
      it(`shows row ${row} when ${name} follows a jump of a hidden list (${rowHeight} rows)`, async () => {
        const el = await mountRows(rowHeight);
        const parent = el.parentElement!;
        parent.style.display = 'none';
        for (let index = 0; index < 3; index += 1) await nextFrame();
        el.scrollToIndex(100, { align: 'start', behavior: 'instant' });
        await el.updateComplete;
        act(el);
        for (let index = 0; index < 3; index += 1) await nextFrame();
        parent.style.display = '';
        for (let index = 0; index < 12; index += 1) await nextFrame();
        expect(el.scrollContainer!.scrollTop).to.be.closeTo(el.offsetForIndex(row), 1);
      });
    }
  }

  it('keeps its place when a list is hidden and shown again', async () => {
    const el = await mountRows('auto');
    const parent = el.parentElement!;
    parent.style.display = 'none';
    for (let index = 0; index < 6; index += 1) await nextFrame();
    parent.style.display = '';
    for (let index = 0; index < 10; index += 1) await nextFrame();
    expect(el.scrollContainer!.scrollTop).to.be.lessThan(1);
  });

  it('keeps holding its row while a row above it changes, until the application scrolls', async () => {
    const page = (item: unknown) => html`<div class="page" style="height:324px">${item}</div>`;
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:300px"
      .items=${Array.from({ length: 18 }, (_, index) => index)} .keyFunction=${(item: unknown) => Number(item)} .renderItem=${page}></lr-virtual-list>`);
    requestActiveItemHold(el);
    for (let index = 0; index < 8; index += 1) await nextFrame();
    el.activeItemId = 8;
    for (let index = 0; index < 60; index += 1) await nextFrame();
    const scroller = el.scrollContainer!;
    const rowOf = (index: number) => el.renderedRows.find((row) => row.dataset['rowIndex'] === String(index))!;
    const offset = (): number => rowOf(8).getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    expect(holdsActiveItem(el), 'held after the jump').to.equal(true);
    expect(offset()).to.be.closeTo(0, 1.5);
    for (const height of [186, 420]) {
      rowOf(7).querySelector<HTMLElement>('.page')!.style.height = `${height}px`;
      for (let index = 0; index < 8; index += 1) await nextFrame();
      expect(holdsActiveItem(el), `held at ${height}px`).to.equal(true);
      expect(offset()).to.be.closeTo(0, 1.5);
    }
    // A move of the application still ends it, also a short one.
    scroller.scrollTop -= 40;
    for (let index = 0; index < 8; index += 1) await nextFrame();
    expect(holdsActiveItem(el), 'released').to.equal(false);
  });

  // Chromium can add one more step of a smooth scroll after an instant move has replaced it, also to
  // a write of the application. The list leaves that alone: it cannot be told from somebody's scroll.
  const browserStep = 150;
  for (const kind of ['own', 'outer', 'window'] as const) {
    const interrupted = async () => {
      const list = html`<lr-virtual-list style="--lr-virtual-list-height:200px" .rowHeight=${40}
        .items=${Array.from({ length: 400 }, (_, index) => index)} .renderItem=${(item: unknown) => html`<div>${item}</div>`}></lr-virtual-list>`;
      const root = await fixture<HTMLElement>(kind === 'outer' ? html`<div style="height:200px;overflow:auto">${list}</div>` : html`<div>${list}</div>`);
      const el = root.querySelector<LyraVirtualList>('lr-virtual-list')!;
      if (kind !== 'own') el.scrollElement = kind === 'outer' ? root : window;
      for (let index = 0; index < 6; index += 1) await nextFrame();
      const read = (): number => kind === 'window' ? window.scrollY : (kind === 'outer' ? root : el.scrollContainer!).scrollTop;
      const write = (top: number): void => {
        if (kind === 'window') window.scrollTo({ top, behavior: 'instant' });
        else (kind === 'outer' ? root : el.scrollContainer!).scrollTop = top;
      };
      write(4000);
      for (let index = 0; index < 4; index += 1) await nextFrame();
      el.scrollToIndex(300, { align: 'start', behavior: 'smooth' });
      for (let index = 0; index < 60 && read() < 4100; index += 1) await nextFrame();
      expect(read(), 'the smooth scroll is on its way').to.be.within(4100, 11_900);
      return { el, read, write, target: kind === 'window' ? window : kind === 'outer' ? root : el.scrollContainer! };
    };
    const inputs: Record<string, () => Event> = {
      wheel: () => new WheelEvent('wheel', { deltaY: 10 }),
      pointerdown: () => new PointerEvent('pointerdown'),
      key: () => new KeyboardEvent('keydown', { key: 'PageDown' }),
    };
    const later: Record<string, (write: () => void) => void> = {
      'in the same task': (write) => write(),
      'in the next microtask': (write) => { void Promise.resolve().then(write); },
      'in the next frame': (write) => { requestAnimationFrame(write); },
    };
    after(() => window.scrollTo({ top: 0, behavior: 'instant' }));

    for (const [name, schedule] of Object.entries(later)) {
      for (const top of [1000, 5000, 9000]) {
        it(`keeps ${top}px that the application sets ${name} after an instant jump (${kind} scroller)`, async () => {
          const { el, read, write } = await interrupted();
          el.scrollToIndex(200, { align: 'start', behavior: 'instant' });
          schedule(() => write(top));
          for (let index = 0; index < 12; index += 1) await nextFrame();
          expect(read()).to.be.closeTo(top, browserStep);
        });
      }
    }

    for (const [name, input] of Object.entries(inputs)) {
      for (const [when, schedule] of Object.entries(later)) {
        for (const order of ['before', 'after'] as const) {
          it(`keeps a position set ${when} with a ${name} ${order} the instant jump (${kind} scroller)`, async () => {
            const { el, read, write, target } = await interrupted();
            if (order === 'before') {
              // Input alone, with no smooth scroll left.
              for (let last = -1, rest = 0; rest < 5; rest = read() === last ? rest + 1 : 0) {
                last = read();
                await wait(60);
              }
              target.dispatchEvent(input());
            }
            el.scrollToIndex(200, { align: 'start', behavior: 'instant' });
            if (order === 'after') target.dispatchEvent(input());
            schedule(() => write(1000));
            for (let index = 0; index < 12; index += 1) await nextFrame();
            expect(read()).to.be.closeTo(1000, browserStep);
          });
        }
      }
    }

    it(`stays at the last of two instant jumps after a smooth one (${kind} scroller)`, async () => {
      const { el, read } = await interrupted();
      el.scrollToIndex(200, { align: 'start', behavior: 'instant' });
      el.scrollToIndex(10, { align: 'start', behavior: 'instant' });
      const reached = read();
      // wait-reason: a leftover smooth scroll or a late correction would move the list within this time.
      await wait(300);
      expect(read()).to.be.closeTo(reached, browserStep);
    });

    it(`stays at the row of an instant jump that replaced a smooth one (${kind} scroller)`, async () => {
      const { el, read } = await interrupted();
      el.scrollToIndex(10, { align: 'start', behavior: 'instant' });
      const reached = read();
      // wait-reason: a leftover smooth scroll or a late correction would move the list within this time.
      await wait(300);
      expect(read()).to.be.closeTo(reached, browserStep);
    });
  }

  for (const jumps of [[120], [120, 60], [120, 60, 150]]) {
    it(`aligns row ${jumps.at(-1)} when ${jumps.length} instant jumps replace a smooth one and rows are measured`, async () => {
      const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:200px"
        .items=${Array.from({ length: 200 }, (_, index) => index)}
        .renderItem=${(item: unknown) => html`<div style="height:${heightOf(Number(item))}px">${item}</div>`}></lr-virtual-list>`);
      for (let index = 0; index < 6; index += 1) await nextFrame();
      const scroller = el.scrollContainer!;
      el.scrollToIndex(199, { align: 'start', behavior: 'smooth' });
      for (let index = 0; index < 60 && scroller.scrollTop < 200; index += 1) await nextFrame();
      for (const row of jumps) el.scrollToIndex(row, { align: 'start', behavior: 'instant' });
      for (let index = 0; index < 15; index += 1) await nextFrame();
      const row = el.renderedRows.find((candidate) => candidate.dataset['rowIndex'] === String(jumps.at(-1)));
      expect(row === undefined).to.equal(false);
      expect(row!.getBoundingClientRect().top - scroller.getBoundingClientRect().top).to.be.closeTo(0, 1.5);
    });
  }

  it('keeps a position that a listener sets while a jump still measures its rows', async () => {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:200px"
      .items=${Array.from({ length: 200 }, (_, index) => index)}
      .renderItem=${(item: unknown) => html`<div style="height:${heightOf(Number(item))}px">${item}</div>`}></lr-virtual-list>`);
    for (let index = 0; index < 6; index += 1) await nextFrame();
    const scroller = el.scrollContainer!;
    el.addEventListener('lr-visible-range-change', () => { scroller.scrollTop = 1000; }, { once: true });
    el.scrollToIndex(120, { align: 'start', behavior: 'instant' });
    for (let index = 0; index < 15; index += 1) await nextFrame();
    expect(scroller.scrollTop).to.be.closeTo(1000, 1.5);
  });

  it('reaches a row beyond the height that the list has when a smooth jump starts', async () => {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:200px"
      .items=${Array.from({ length: 200 }, (_, index) => index)}
      .renderItem=${(item: unknown) => html`<div style="height:${heightOf(Number(item))}px">${item}</div>`}></lr-virtual-list>`);
    for (let index = 0; index < 6; index += 1) await nextFrame();
    const scroller = el.scrollContainer!;
    el.scrollToIndex(197, { align: 'start', behavior: 'smooth' });
    await waitUntil(() => {
      const row = el.renderedRows.find((candidate) => candidate.dataset['rowIndex'] === '197');
      return row !== undefined && Math.abs(row.getBoundingClientRect().top - scroller.getBoundingClientRect().top) <= 1.5;
    }, 'row 197 is at the start', { timeout: 5000 });
  });

  it('keeps a small scroll back after an instant jump that replaced a smooth one, while rows are measured', async () => {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:200px"
      .items=${Array.from({ length: 400 }, (_, index) => index)}
      .renderItem=${(item: unknown) => html`<div style="height:${heightOf(Number(item))}px">${item}</div>`}></lr-virtual-list>`);
    for (let index = 0; index < 6; index += 1) await nextFrame();
    const scroller = el.scrollContainer!;
    el.scrollToIndex(300, { align: 'start', behavior: 'smooth' });
    await waitUntil(() => scroller.scrollTop > 200, 'the smooth jump is under way', { interval: 5 });
    el.scrollToIndex(120, { align: 'start', behavior: 'instant' });
    await nextFrame();
    scroller.scrollTop -= 100;
    for (let index = 0; index < 15; index += 1) await nextFrame();
    const row = el.renderedRows.find((candidate) => candidate.dataset['rowIndex'] === '120');
    const place = row && row.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    expect(place ?? 100, 'the row is not back at the start').to.be.greaterThan(40);
  });

  it('reaches the row of the last of several smooth jumps that follow each other at once', async () => {
    const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:200px"
      .items=${Array.from({ length: 200 }, (_, index) => index)}
      .renderItem=${(item: unknown) => html`<div style="height:${heightOf(Number(item))}px">${item}</div>`}></lr-virtual-list>`);
    for (let index = 0; index < 8; index += 1) await nextFrame();
    for (const row of [5, 100, 0, 100]) {
      el.scrollToIndex(row, { align: 'start', behavior: 'smooth' });
      await el.updateComplete;
    }
    const top = (): number => el.scrollContainer!.getBoundingClientRect().top;
    const rowTop = (): number | undefined =>
      el.renderedRows.find((row) => row.dataset['rowIndex'] === '100')?.getBoundingClientRect().top;
    await waitUntil(() => Math.abs((rowTop() ?? Infinity) - top()) <= 2, 'the row is at the start', { timeout: 4000 });
  });

  it('stops a smooth jump when a jump to a row in view replaces it after new items arrived', async () => {
    const el = await mountRows(40);
    const scroller = el.scrollContainer!;
    el.scrollToIndex(199, { align: 'end' });
    await waitUntil(() => scroller.scrollTop > 100, 'the smooth jump is under way', { interval: 5 });
    el.items = Array.from({ length: 201 }, (_, index) => index);
    await el.updateComplete;
    const at = scroller.scrollTop;
    el.scrollToIndex(Math.ceil(at / 40) + 1, { align: 'auto' });
    // wait-reason: a smooth scroll that was not stopped would still be moving, and no event reports that none is left.
    await wait(900);
    expect(scroller.scrollTop).to.be.closeTo(at, browserStep);
  });
});
