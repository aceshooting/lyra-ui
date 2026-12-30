import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { holdsActiveItem, requestActiveItemHold } from '../../../internal/active-item-hold.js';
import '../../lr-virtual-list.js';
import type { LyraVirtualList } from '../../lr-virtual-list.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';

expectDevWarning('virtual-list-scroll-scaling');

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
  /** Waits until the scroller has stood still for some frames. */
  const still = async (scroller: Element): Promise<void> => {
    let last = NaN;
    for (let frames = 0; frames < 15; frames += 1) {
      if (scroller.scrollTop !== last) frames = 0;
      last = scroller.scrollTop;
      await nextFrame();
    }
  };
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

  for (const [keep, loading, rowHeight] of [[false, false, 'auto'], [true, false, 'auto'], [false, true, 30], [true, true, 30]] as const) {
    it(`goes on to the active item when an indexed source gets rows in front of it${keep ? ', with keep-position' : ''}${loading ? ', while the rows load' : ''}`, async () => {
      const ids = Array.from({ length: 200 }, (_, index) => `r${index}`);
      const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:200px" ?keep-position=${keep} .rowHeight=${rowHeight}
        .renderItem=${(item: unknown) => html`<div style="height:30px">${item}</div>`}
        .source=${{
          get count() { return ids.length; }, itemAt: (index: number) => ids[index], keyAt: (index: number) => loading ? index : ids[index]!,
          indexOfKey: (key: string | number) => ids.indexOf(String(key)),
        }}></lr-virtual-list>`);
      await waitUntil(() => el.renderedRows.length > 0);
      el.activeItemId = 'r120';
      await el.updateComplete;
      ids.unshift('n0', 'n1', 'n2', 'n3', 'n4');
      el.requestUpdate();
      const view = el.scrollContainer!.getBoundingClientRect();
      const inView = (): boolean => el.renderedRows.some((row) => row.textContent?.trim() === 'r120' &&
        row.getBoundingClientRect().top >= view.top - 2 && row.getBoundingClientRect().bottom <= view.bottom + 2);
      await waitUntil(inView, 'the active item is in view', { timeout: 4000 });
      // wait-reason: the list judges a smooth jump 150 ms after the last scroll, and could still move then.
      await wait(400);
      expect(inView()).to.equal(true);
    });
  }

  it('ends the jump to an active item that goes, and not one to a row that gets its data', async () => {
    for (const goes of [true, false]) {
      const ids = Array.from({ length: 200 }, (_, index) => `r${index}`);
      let loaded = false;
      const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:200px" .rowHeight=${40}
        .renderItem=${(item: unknown) => html`${item}`}
        .source=${{
          get count() { return ids.length; }, itemAt: (index: number) => ids[index], keyAt: (index: number) => loaded ? ids[index]! : index,
          indexOfKey: (key: string | number) => ids.indexOf(String(key)),
        }}></lr-virtual-list>`);
      await waitUntil(() => el.renderedRows.length > 0);
      const scroller = el.scrollContainer!;
      if (goes) el.activeItemId = 'r120';
      else el.scrollToIndex(120, { align: 'start', behavior: 'smooth' });
      await waitUntil(() => scroller.scrollTop > 100, 'the smooth jump is under way', { interval: 5 });
      if (goes) ids.splice(120, 1);
      else loaded = true;
      el.requestUpdate();
      await el.updateComplete;
      const at = scroller.scrollTop;
      await still(scroller);
      expect(scroller.scrollTop, goes ? 'gone' : 'loaded').to.be.closeTo(goes ? at : 4800, goes ? browserStep : 2);
    }
  });

  for (const [name, change, stays, rowHeight] of [
    ['rowHeight', (el) => { el.rowHeight = 80; }, false],
    ['groups', (el) => { el.groups = [{ key: 'a', label: 'A', startIndex: 0 }, { key: 'b', label: 'B', startIndex: 50 }]; }, false],
    ['keyFunction', (el) => { el.keyFunction = (item) => `other-${item}`; }, true],
    ['keyFunction of measured rows', (el) => { el.keyFunction = (item) => `other-${item}`; }, true, 'auto'],
  ] as [string, (el: LyraVirtualList) => void, boolean, 'auto'?][]) {
    it(`goes on to its row when only ${name} changes during a smooth jump`, async () => {
      const el = await mountRows(rowHeight ?? 40);
      const scroller = el.scrollContainer!;
      el.scrollToIndex(120, { align: 'start', behavior: 'smooth' });
      await waitUntil(() => scroller.scrollTop > 100, 'the smooth jump is under way', { interval: 5 });
      change(el);
      await el.updateComplete;
      if (stays) expect(scroller.scrollTop, 'still a smooth jump').to.be.lessThan(4500);
      // wait-reason: a smooth scroll that was not replaced would still be moving, and no event reports that none is left.
      await wait(900);
      await waitUntil(() => {
        const row = el.renderedRows.find((candidate) => candidate.dataset['rowIndex'] === '120');
        return !!row && Math.abs(row.getBoundingClientRect().top - scroller.getBoundingClientRect().top) <= 2;
      }, 'the row is at the start');
    });
  }

  it('ends with the last line of its row in view when the heights change during a smooth jump', async () => {
    const list = (rowHeight: number) => html`<lr-virtual-list style="--lr-virtual-list-height:200px" .rowHeight=${rowHeight}
      .items=${Array.from({ length: 200 }, (_, index) => index)} .renderItem=${(item: unknown) => html`${item}`}></lr-virtual-list>`;
    for (const [name, align, row, before, change, top] of [
      ['taller rows, end', 'end', 0, 400, (el) => { el.rowHeight = 800; }, 600],
      ['taller rows, auto', 'auto', 0, 100, (el) => { el.rowHeight = 180; }, 3980],
      ['taller view', 'end', 120, 40, (el) => { el.style.setProperty('--lr-virtual-list-height', '300px'); }, 4540],
    ] as [string, 'end' | 'auto', number, number, (el: LyraVirtualList) => void, number][]) {
      const outer = align === 'auto';
      const root = await fixture<HTMLElement>(html`<div style=${outer ? 'height:200px;overflow:auto;overflow-anchor:none' : ''}>
        <div style="height:${outer ? 4000 : 0}px"></div>${list(before)}</div>`);
      const el = root.querySelector<LyraVirtualList>('lr-virtual-list')!;
      if (outer) el.scrollElement = root;
      for (let index = 0; index < 6; index += 1) await nextFrame();
      const scroller = outer ? root : el.scrollContainer!;
      if (align === 'end' && row === 0) {
        scroller.scrollTop = 12_000;
        for (let index = 0; index < 6; index += 1) await nextFrame();
      }
      const from = scroller.scrollTop;
      el.scrollToIndex(row, { align, behavior: 'smooth' });
      await waitUntil(() => Math.abs(scroller.scrollTop - from) > 100, `${name}: under way`, { interval: 5 });
      change(el);
      await el.updateComplete;
      // wait-reason: a smooth scroll that was not replaced would still be moving, and no event reports that none is left.
      await wait(900);
      expect(scroller.scrollTop, name).to.be.closeTo(top, 2);
    }
  });

  it('ends a smooth jump at its row when only the height of the view changes', async () => {
    // So few rows that every one stays drawn and nothing else asks for a render.
    const el = await mountRows(400, 7);
    const scroller = el.scrollContainer!;
    for (const [height, top] of [[350, 50], [100, 300]] as const) {
      el.style.setProperty('--lr-virtual-list-height', '200px');
      scroller.scrollTo({ top: 2600, behavior: 'instant' });
      for (let index = 0; index < 6; index += 1) await nextFrame();
      el.scrollToIndex(0, { align: 'end', behavior: 'smooth' });
      await waitUntil(() => scroller.scrollTop < 2500, 'the smooth jump is under way', { interval: 5 });
      el.style.setProperty('--lr-virtual-list-height', `${height}px`);
      // wait-reason: a smooth scroll that was not replaced would still be moving, and no event reports that none is left.
      await wait(900);
      expect(scroller.scrollTop, `${height}px`).to.be.closeTo(top, 2);
    }
  });

  it('leaves a jump that a new active item replaced', async () => {
    for (const rowHeight of ['auto', 40] as const) {
      const el = await mountRows(rowHeight);
      const scroller = el.scrollContainer!;
      el.scrollToIndex(120, { align: 'start', behavior: 'smooth' });
      if (rowHeight === 'auto') {
        // The new active row is in view, so the list stops there.
        el.activeItemId = 2;
        await el.updateComplete;
        el.style.setProperty('--tall', '60px');
      } else {
        await waitUntil(() => scroller.scrollTop > 100, 'the smooth jump is under way', { interval: 5 });
        el.activeItemId = 'nobody';
        el.rowHeight = 80;
        await el.updateComplete;
      }
      const at = scroller.scrollTop;
      // wait-reason: the end of the replaced jump would come later, and no event reports that there is none.
      await wait(900);
      expect(scroller.scrollTop, String(rowHeight)).to.be.closeTo(at, browserStep);
    }
  });

  it('goes on to the same index in a list without keys, and stops when that is gone', async () => {
    for (const [count, stays] of [[200, true], [100, false]] as const) {
      const el = await mountRows(40);
      const scroller = el.scrollContainer!;
      el.scrollToIndex(150, { align: 'start', behavior: 'smooth' });
      await waitUntil(() => scroller.scrollTop > 100, 'the smooth jump is under way', { interval: 5 });
      el.items = Array.from({ length: count }, (_, index) => index + 1000);
      await el.updateComplete;
      const at = scroller.scrollTop;
      await still(scroller);
      expect(scroller.scrollTop, `${count} rows`).to.be.closeTo(stays ? 6000 : at, stays ? 2 : browserStep);
    }
  });

  for (const [name, count, footer, change, top] of [
    ['with content after it', 3, 2000, (el) => { el.rowHeight = 60; }, 4120],
    ['with nothing after it', 3, 0, (el) => { el.rowHeight = 60; }, 3980],
    ['that gets more rows', 30, 0, (el) => { el.items = Array.from({ length: 60 }, (_, index) => index); }, 5160],
  ] as [string, number, number, (el: LyraVirtualList) => void, number][]) {
    it(`ends at the last row, or as near as it gets, in an outer scroller ${name}`, async () => {
      const outer = await fixture<HTMLElement>(html`<div style="height:200px;overflow:auto;overflow-anchor:none"><div style="height:4000px"></div>
        <lr-virtual-list .rowHeight=${40} .items=${Array.from({ length: count }, (_, index) => index)}
          .renderItem=${(item: unknown) => html`${item}`}></lr-virtual-list><div style="height:${footer}px"></div></div>`);
      const el = outer.querySelector<LyraVirtualList>('lr-virtual-list')!;
      el.scrollElement = outer;
      for (let index = 0; index < 6; index += 1) await nextFrame();
      el.scrollToIndex(count - 1, { align: 'start', behavior: 'smooth' });
      await waitUntil(() => outer.scrollTop > 100, 'the smooth jump is under way', { interval: 5 });
      change(el);
      // wait-reason: a smooth scroll that was not replaced would still be moving, and no event reports that none is left.
      await wait(900);
      expect(outer.scrollTop).to.be.closeTo(top, 2);
    });
  }

  it('ends at its row when so many rows are added that the scrollbar stands for more of them', async () => {
    const source = (count: number) => ({ count, itemAt: (index: number) => index });
    const el = await mountRows(40);
    el.source = source(400_000);
    for (let index = 0; index < 6; index += 1) await nextFrame();
    const scroller = el.scrollContainer!;
    el.scrollToIndex(100_000, { align: 'start', behavior: 'smooth' });
    await waitUntil(() => scroller.scrollTop > 100, 'the smooth jump is under way', { interval: 5 });
    el.source = source(600_000);
    // wait-reason: a smooth scroll that was not replaced would still be moving, and no event reports that none is left.
    await wait(900);
    const row = el.renderedRows.find((candidate) => candidate.dataset['rowIndex'] === '100000');
    expect((row?.getBoundingClientRect().top ?? Infinity) - scroller.getBoundingClientRect().top).to.be.closeTo(0, 2);
  });
  for (const turned of [false, true]) {
    it(`${turned ? 'leaves the reader where the wheel goes' : 'stays at its row'} in the frame after an instant jump that replaced a smooth one`, async () => {
      for (const [row, align, top] of [[180, 'start', 7200], [1, 'start', 40], [3, 'auto', undefined]] as const) {
        const el = await mountRows(40);
        const scroller = el.scrollContainer!;
        el.scrollToIndex(150, { align: 'start', behavior: 'smooth' });
        await waitUntil(() => scroller.scrollTop > (row === 3 ? 20 : 100), 'the smooth jump is under way', { interval: 5 });
        el.scrollToIndex(row, { align, behavior: 'instant' });
        const at = scroller.scrollTop;
        if (turned) {
          scroller.dispatchEvent(new WheelEvent('wheel', { deltaY: 60 }));
          scroller.scrollTop = at + 60;
        }
        await still(scroller);
        if (turned) expect(scroller.scrollTop, `row ${row}`).to.be.at.least(at + 58);
        else expect(scroller.scrollTop, `row ${row}`).to.be.closeTo(top ?? at, 2);
      }
    });
  }

  for (const [name, act, shift] of [
    ['a new focus shows another element', (outer) => { outer.querySelector('button')!.focus(); }, undefined],
    ['content in front of the list grows and the scroller moves along', (outer) => {
      outer.querySelector<HTMLElement>('.before')!.style.height = '140px';
      outer.scrollTop += 40;
    }, 40],
  ] as [string, (outer: HTMLElement) => void, number?][]) for (const rendered of [false, true]) {
    it(`does not go back in an outer scroller when ${name} ${rendered ? 'after' : 'before'} the render of an instant jump`, async () => {
      const outer = await fixture<HTMLElement>(html`<div style="position:relative;height:200px;overflow:auto;overflow-anchor:none">
        <div class="before" style="height:100px"></div>
        <lr-virtual-list .rowHeight=${40} .items=${Array.from({ length: 200 }, (_, index) => index)}
          .renderItem=${(item: unknown) => html`${item}`}></lr-virtual-list>
        <button style="position:absolute;top:4320px;left:0;height:20px;padding:0">Outside</button></div>`);
      const el = outer.querySelector<LyraVirtualList>('lr-virtual-list')!;
      el.scrollElement = outer;
      for (let index = 0; index < 6; index += 1) await nextFrame();
      el.scrollToIndex(150, { align: 'start', behavior: 'smooth' });
      await waitUntil(() => outer.scrollTop > 100, 'the smooth jump is under way', { interval: 5 });
      el.scrollToIndex(100, { align: 'start', behavior: 'instant' });
      const drawn = (): boolean => el.renderedRows.some((row) => row.dataset['rowIndex'] === '100');
      // In microtasks, so still before the next frame.
      for (let turn = 0; turn < 100 && rendered && !drawn(); turn += 1) await Promise.resolve();
      expect(drawn(), 'drawn').to.equal(rendered);
      const at = outer.scrollTop;
      act(outer);
      await still(outer);
      if (shift) expect(outer.scrollTop).to.be.closeTo(at + shift, 2);
      else {
        const [button, view] = [outer.querySelector('button')!, outer].map((element) => element.getBoundingClientRect()) as [DOMRect, DOMRect];
        expect(button.top, 'the start of the button').to.be.at.least(view.top - 1);
        expect(button.bottom, 'the end of the button').to.be.at.most(view.bottom + 1);
      }
    });
  }

  /** A list below a button, both in an outer scroller, and row 100 as seen from there. */
  const mountBelow = async (rowHeight: number | 'auto'): Promise<{ outer: HTMLElement; button: HTMLElement; el: LyraVirtualList; row: () => HTMLElement | undefined; off: () => number }> => {
    const outer = await fixture<HTMLElement>(html`<div style="height:200px;overflow:auto;overflow-anchor:none">
      <button style="display:block;height:100px">Before</button>
      <lr-virtual-list .rowHeight=${rowHeight} .items=${Array.from({ length: 200 }, (_, index) => index)}
        .renderItem=${(item: unknown) => html`<div style="height:${rowHeight === 'auto' ? 57 : 40}px">${item}</div>`}></lr-virtual-list></div>`);
    const [button, el] = outer.children as unknown as [HTMLElement, LyraVirtualList];
    el.scrollElement = outer;
    for (let index = 0; index < 6; index += 1) await nextFrame();
    const row = (): HTMLElement | undefined => el.renderedRows.find(({ dataset }) => dataset['rowIndex'] === '100');
    return { outer, button, el, row, off: () => row()!.getBoundingClientRect().top - outer.getBoundingClientRect().top };
  };

  for (const [name, step, rowHeight] of [
    ['content in front of the list grows, the scroller moves along and the browser adds a step', -30, 'auto'],
    ['the focus moved before a second instant jump and the browser adds a step', 60, 40],
  ] as [string, number, number | 'auto'][]) {
    it(`ends an instant jump that replaced a smooth one at its row when ${name}`, async () => {
      const { outer, button, el, row, off } = await mountBelow(rowHeight);
      const up = step < 0;
      if (up) el.scrollToIndex(199, { align: 'start', behavior: 'instant' });
      await still(outer);
      const from = outer.scrollTop;
      el.scrollToIndex(up ? 0 : 199, { align: 'start', behavior: 'smooth' });
      await waitUntil(() => Math.abs(outer.scrollTop - from) > 100, 'the smooth jump is under way', { interval: 5 });
      if (!up) {
        el.scrollToIndex(120, { align: 'start', behavior: 'instant' });
        button.focus({ preventScroll: true });
      }
      // The step that Chromium can add in the next frame, before the list looks again.
      requestAnimationFrame(() => { outer.scrollTop += step; });
      el.scrollToIndex(100, { align: 'start', behavior: 'instant' });
      for (let turn = 0; turn < 100 && !row(); turn += 1) await Promise.resolve();
      if (up) {
        button.style.height = '140px';
        outer.scrollTop += 40;
      }
      await still(outer);
      expect(off()).to.be.closeTo(0, 2);
    });
  }

  for (const rowHeight of [40, 'auto'] as const) {
    it(`ends an instant jump that replaced a smooth one at its row when the list renders right after the step of the browser (${rowHeight})`, async () => {
      const { outer, el, row, off } = await mountBelow(rowHeight);
      el.scrollToIndex(199, { align: 'start', behavior: 'smooth' });
      await waitUntil(() => outer.scrollTop > 100, 'the smooth jump is under way', { interval: 5 });
      let at = 0;
      requestAnimationFrame(() => {
        // Only Chromium has added its step by now.
        if (Math.abs(outer.scrollTop - at) < 1) outer.scrollTop += 60;
        el.requestUpdate();
      });
      el.scrollToIndex(100, { align: 'start', behavior: 'instant' });
      for (let turn = 0; turn < 100 && !row(); turn += 1) await Promise.resolve();
      at = outer.scrollTop;
      await still(outer);
      expect(off()).to.be.closeTo(0, 2);
    });
  }

  it('goes on to a moved row when estimated heights become fixed at the same time', async () => {
    const rows = Array.from({ length: 200 }, (_, index) => index);
    const el = await mountRows('auto');
    el.keyFunction = (item) => Number(item);
    for (let index = 0; index < 6; index += 1) await nextFrame();
    const scroller = el.scrollContainer!;
    el.scrollToIndex(150, { align: 'start', behavior: 'smooth' });
    await waitUntil(() => scroller.scrollTop > 100, 'the smooth jump is under way', { interval: 5 });
    el.items = [900, 901, 902, ...rows];
    el.rowHeight = 40;
    // wait-reason: a smooth scroll that was not replaced would still be moving, and no event reports that none is left.
    await wait(900);
    await waitUntil(() => Math.abs(scroller.scrollTop - 153 * 40) <= 2, 'the row is at the start');
  });

  for (const [name, next, goesOn] of [
    ['none', () => [], false],
    ['a few', () => Array.from({ length: 8 }, (_, index) => `n${index}`), false],
    ['other rows', () => Array.from({ length: 200 }, (_, index) => `n${index}`), false],
    ['more rows at the end', (rows: string[]) => [...rows, 'n0', 'n1'], true],
    ['more rows in front', (rows: string[]) => ['n0', 'n1', 'n2', ...rows], true],
  ] as [string, (rows: string[]) => string[], boolean][]) {
    for (const indexed of [false, true]) {
      it(`${goesOn ? 'goes on with' : 'ends'} a smooth jump when its rows are replaced by ${name} (${indexed ? 'indexed' : 'array'})`, async () => {
        const rows = Array.from({ length: 200 }, (_, index) => `r${index}`);
        const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:200px"
          .renderItem=${(item: unknown) => html`<div style="height:48px">${item}</div>`}
          .keyFunction=${indexed ? undefined : (item: unknown) => item as string}></lr-virtual-list>`);
        const show = (all: string[]): void => {
          if (indexed) el.source = { count: all.length, itemAt: (index) => all[index], keyAt: (index) => all[index]!, indexOfKey: (key) => all.indexOf(String(key)) };
          else el.items = all;
        };
        show(rows);
        await waitUntil(() => el.renderedRows.length > 0);
        const scroller = el.scrollContainer!;
        el.scrollToIndex(190, { align: 'start', behavior: 'smooth' });
        await waitUntil(() => scroller.scrollTop > 100, 'the smooth jump is under way', { interval: 5 });
        // Two changes in a row: the second one finds no jump of the list, but the browser still scrolls.
        show(goesOn ? [...rows] : rows.slice(0, 195));
        await el.updateComplete;
        const all = next(rows);
        show(all);
        await el.updateComplete;
        const at = scroller.scrollTop;
        const height = Math.max(200, all.length * 48);
        if (!goesOn) expect(scroller.scrollHeight, 'the height right away').to.be.closeTo(height, 1);
        // wait-reason: a smooth scroll that was not stopped would still be moving, and no event reports that none is left.
        await wait(900);
        await el.updateComplete;
        if (goesOn) await waitUntil(() => Math.abs(scroller.scrollTop - all.indexOf('r190') * 48) <= 2, 'the row is at the start', { timeout: 4000 });
        else expect(scroller.scrollTop).to.be.closeTo(at, browserStep);
        await waitUntil(() => Math.abs(scroller.scrollHeight - height) <= 1, 'the height of the new rows');
      });
    }
  }

  const mountKeyed = async (): Promise<{ el: LyraVirtualList; scroller: HTMLElement; moveRows: () => void }> => {
    const el = await mountRows(40);
    el.keyFunction = (item) => Number(item);
    for (let index = 0; index < 6; index += 1) await nextFrame();
    return { el, scroller: el.scrollContainer!, moveRows: () => { el.items = [900, 901, 902, ...Array.from({ length: 200 }, (_, index) => index)]; } };
  };

  it('knows its own smooth jump by a clock too coarse for the first step', async () => {
    const { el, scroller, moveRows } = await mountKeyed();
    const now = performance.now();
    performance.now = () => now;
    // The browser's first step, right after the call.
    scroller.scrollTo = () => { queueMicrotask(() => { scroller.scrollTop = 8; }); };
    try {
      el.scrollToIndex(190, { align: 'start', behavior: 'smooth' });
      await waitUntil(() => scroller.scrollTop > 2, 'the first step', { interval: 1 });
      await nextFrame();
    } finally {
      delete (performance as { now?: () => number }).now;
      delete (scroller as { scrollTo?: unknown }).scrollTo;
    }
    moveRows();
    await waitUntil(() => Math.abs(scroller.scrollTop - 193 * 40) <= 2, 'the row is at the start', { timeout: 4000 });
  });

  for (const [name, input, top] of [
    ['the wheel', () => new WheelEvent('wheel', { deltaY: 100 }), 3000],
    ['a finger', () => new Event('touchstart'), 3000],
    ['the scrollbar, back', undefined, 40],
    ['the scrollbar, forward', undefined, 5000],
  ] as [string, (() => Event) | undefined, number][]) {
    it(`leaves the view to ${name} during a smooth jump on a busy page`, async () => {
      const { el, scroller, moveRows } = await mountKeyed();
      const block = (): void => { for (const end = performance.now() + 80; performance.now() < end;); };
      el.scrollToIndex(190, { align: 'start', behavior: 'smooth' });
      await waitUntil(() => scroller.scrollTop > 100, 'the smooth jump is under way', { interval: 5 });
      block();
      const scrollTo = scroller.scrollTo.bind(scroller);
      let corrections = 0;
      if (input) scroller.dispatchEvent(input());
      else scroller.scrollTo = new Proxy(scroller.scrollTo, {
        apply(target, receiver, args) {
          corrections++;
          return Reflect.apply(target, receiver, args);
        },
      });
      try {
        scrollTo({ top, behavior: 'instant' });
        block();
        if (!input) {
          // A held thumb keeps its position across frames. Chromium can add a late step
          // after the first write, even on a plain scroller with no list.
          await nextFrame();
          scrollTo({ top, behavior: 'instant' });
          await still(scroller);
        }
        const stopped = scroller.scrollTop;
        moveRows();
        // wait-reason: a jump that went on would still move, and no event reports that there is none.
        await wait(600);
        expect(scroller.scrollTop).to.be.closeTo(top, 700);
        if (!input) {
          expect(corrections, 'the list left the scrollbar alone').to.equal(0);
          expect(scroller.scrollTop, 'prepending rows kept the stopped position').to.be.closeTo(stopped, 1.5);
        }
      } finally {
        if (!input) Reflect.deleteProperty(scroller, 'scrollTo');
      }
    });
  }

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
