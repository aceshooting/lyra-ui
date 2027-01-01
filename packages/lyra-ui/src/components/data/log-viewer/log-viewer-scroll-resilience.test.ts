import { elementUpdated, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { holdFrames, nextFrame, twoFrames } from '../../../../test/frames.js';
import type { LyraLogEntry, LyraLogViewer } from './log-viewer.class.js';
import '../../lr-log-viewer.js';

const wrappedEntries = (count: number, from = 0): LyraLogEntry[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `w-${from + index}`,
    message: `Entry ${from + index} ${'word '.repeat((from + index) % 3 === 0 ? 60 : 1)}`,
  }));

const fixedEntries = (count: number, from = 0, prefix = 'Entry'): LyraLogEntry[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `${prefix}-${from + index}`,
    message: `${prefix} ${from + index} line`,
  }));

async function settled(el: LyraLogViewer): Promise<void> {
  await elementUpdated(el);
  await twoFrames();
  await twoFrames();
}

async function waitForScrollIdle(viewport: HTMLElement, idleFrames = 6, maxFrames = 180): Promise<void> {
  let lastTop = viewport.scrollTop;
  let idle = 0;
  for (let frame = 0; frame < maxFrames; frame += 1) {
    await nextFrame();
    const top = viewport.scrollTop;
    idle = Math.abs(top - lastTop) < 1 ? idle + 1 : 0;
    lastTop = top;
    if (idle >= idleFrames) return;
  }
}

async function startSmoothMidFlight(
  el: LyraLogViewer,
  minTop: number,
  label: string,
): Promise<HTMLElement> {
  const viewport = viewportOf(el);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await pauseAtTop(el);
    el.shadowRoot!.querySelector<HTMLElement>('[part="jump-to-latest"]')!.click();
    for (let frame = 0; frame < 120; frame += 1) {
      if (viewport.scrollTop > minTop && tailDistance(el) > 5_000) return viewport;
      if (tailDistance(el) <= 5_000) break;
      await nextFrame();
    }
  }
  throw new Error(`Timed out waiting for smooth scroll mid-flight: ${label}`);
}

const viewportOf = (el: LyraLogViewer): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;

const tailDistance = (el: LyraLogViewer): number => {
  const viewport = viewportOf(el);
  return viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
};

const rowOf = (el: LyraLogViewer, text: string): HTMLElement | undefined =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="entry"]')].find((row) =>
    row.querySelector('[part="message"]')!.textContent!.startsWith(`${text} `));

const numberOf = (entry: string): number => Number(/\d+/.exec(entry)![0]);

const topOf = (el: LyraLogViewer, text: string): number =>
  rowOf(el, text)!.getBoundingClientRect().top - viewportOf(el).getBoundingClientRect().top;

const isShown = (el: LyraLogViewer, text: string): boolean => {
  const row = rowOf(el, text);
  if (!row) return false;
  const box = row.getBoundingClientRect();
  const view = viewportOf(el).getBoundingClientRect();
  return box.top >= view.top - 1 && box.bottom <= view.bottom + 1;
};

const firstShown = (el: LyraLogViewer): string => {
  const view = viewportOf(el).getBoundingClientRect();
  const row = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="entry"]')].find(
    (entry) => entry.getBoundingClientRect().bottom > view.top + 1,
  )!;
  return /^Entry \d+/.exec(row.querySelector('[part="message"]')!.textContent!)![0];
};

async function mountViewer(
  list: LyraLogEntry[],
  options: { readonly wrap?: boolean; readonly follow?: boolean; readonly query?: string } = {},
): Promise<{ readonly wrapper: HTMLElement; readonly el: LyraLogViewer }> {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="inline-size: 400px">
      <lr-log-viewer
        ?wrap=${options.wrap ?? false}
        ?follow=${options.follow ?? false}
        .query=${options.query ?? ''}
        .entries=${list}
      ></lr-log-viewer>
    </div>
  `);
  const el = wrapper.querySelector<LyraLogViewer>('lr-log-viewer')!;
  await settled(el);
  return { wrapper, el };
}

async function pauseAtTop(el: LyraLogViewer): Promise<HTMLElement> {
  const viewport = viewportOf(el);
  viewport.scrollTop = 0;
  viewport.dispatchEvent(new Event('scroll'));
  await waitUntil(() => !el.follow && el.shadowRoot!.querySelector('[part="jump-to-latest"]') !== null, 'follow paused at top');
  await settled(el);
  return viewport;
}

describe('<lr-log-viewer> scroll resilience', () => {
  let loopErrors = 0;
  const countLoops = (event: ErrorEvent): void => {
    if (event.message.includes('ResizeObserver loop')) loopErrors += 1;
  };
  before(() => window.addEventListener('error', countLoops));
  after(() => window.removeEventListener('error', countLoops));
  afterEach(() => {
    expect(loopErrors, 'ResizeObserver loop errors').to.equal(0);
  });

  it('cancels a smooth jump-to-latest scroll on keyboard Home and PageUp without yanking back to the tail', async () => {
    const { el } = await mountViewer(wrappedEntries(2_500), { wrap: true, follow: true });

    const entryNumber = (): number => numberOf(firstShown(el));
    for (const [key, minTop] of [['Home', 200], ['PageUp', 600]] as const) {
      const viewport = await pauseAtTop(el);
      // Limit the jump speed so an outstanding compositor frame cannot dwarf PageUp.
      viewport.scrollTop = viewport.scrollHeight - viewport.clientHeight - 14_000;
      await settled(el);
      const start = viewport.scrollTop;
      // The compositor can take several frames to start. Keep the idle fallback from
      // finishing the jump during setup, then restore normal frames before the key.
      const release = holdFrames();
      try {
        el.shadowRoot!.querySelector<HTMLElement>('[part="jump-to-latest"]')!.click();
        await waitUntil(() => viewport.scrollTop > start + minTop && tailDistance(el) > 5_000, `smooth jump before ${key}`);
      } finally {
        release();
      }
      // A busy page handles the key later, when the jump has come further.
      let entryAtKey = -1;
      viewport.addEventListener('keydown', () => {
        void el.updateComplete.then(() => { entryAtKey = entryNumber(); });
      }, { once: true });
      await sendKeys({ press: key });
      await waitForScrollIdle(viewport);
      await settled(el);
      const rested = viewport.scrollTop;
      await twoFrames();
      await twoFrames();

      expect(el.follow, `${key} pauses follow`).to.equal(false);
      expect(entryNumber(), `${key} shows older entries than at the key`).to.be.lessThan(entryAtKey);
      expect(viewport.scrollTop, `${key} stays settled without drifting toward tail`).to.be.closeTo(rested, 2);
      expect(el.shadowRoot!.querySelector('[part="jump-to-latest"]') !== null, `jump button returns after ${key}`).to.equal(true);
    }
  });

  const readerInputs: Record<string, () => Event> = {
    Home: () => new KeyboardEvent('keydown', { key: 'Home', bubbles: true }),
    PageUp: () => new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true }),
    'the wheel': () => new WheelEvent('wheel', { bubbles: true }),
    'a click': () => new PointerEvent('pointerdown', { bubbles: true }),
    'a touch': () => new Event('touchstart', { bubbles: true }),
  };
  for (const [name, input] of Object.entries(readerInputs)) {
    it(`ends a smooth jump and the following at once with ${name}`, async () => {
      const { el } = await mountViewer(fixedEntries(2_500), { follow: true });
      const viewport = await startSmoothMidFlight(el, 200, name);
      viewport.dispatchEvent(input());
      const top = viewport.scrollTop;
      expect(el.follow).to.equal(false);
      el.append(fixedEntries(1, 2_500));
      await waitForScrollIdle(viewport);
      await settled(el);
      expect(viewport.scrollTop).to.be.closeTo(top, 2);
      expect(el.shadowRoot!.querySelector('[part="jump-to-latest"]') !== null).to.equal(true);
    });
  }

  const key = (name: string, init: KeyboardEventInit = {}): KeyboardEvent =>
    new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init });
  const wheel = (deltaY: number, init: WheelEventInit = {}): WheelEvent =>
    new WheelEvent('wheel', { deltaY, bubbles: true, ...init });
  it('pins a new entry after an input that scrolls nothing', async () => {
    const { el } = await mountViewer(fixedEntries(500), { follow: true });
    const viewport = viewportOf(el);
    for (const input of [key('End'), key('ArrowDown'), key(' '), wheel(120)]) {
      viewport.dispatchEvent(input);
      await settled(el);
      viewport.scrollTop -= 10;
      await nextFrame();
      el.append(fixedEntries(1, 500));
      await waitUntil(() => tailDistance(el) < 2, 'the new entry is shown');
    }
  });

  it('starts no jump that an input could end when there is no distance to go', async () => {
    for (const count of [3, 500]) {
      const { el } = await mountViewer(fixedEntries(count), { follow: true });
      const viewport = viewportOf(el);
      el.shadowRoot!.querySelector<HTMLElement>('[part~="follow-toggle"]')!.click();
      await settled(el);
      expect(el.follow).to.equal(false);
      el.shadowRoot!.querySelector<HTMLElement>('[part="jump-to-latest"]')!.click();
      viewport.dispatchEvent(readerInputs['a click']!());
      await settled(el);
      expect(el.follow, `${count} entries`).to.equal(true);
    }
  });

  it('keeps an explicit return to the end made while an input ends the jump', async () => {
    const { el } = await mountViewer(fixedEntries(2_500), { follow: true });
    const viewport = await startSmoothMidFlight(el, 200, 'before the input');
    viewport.dispatchEvent(readerInputs['Home']!());
    el.scrollToLatest();
    // The scroll event of the ended jump can come before the viewer has rendered.
    viewport.dispatchEvent(new Event('scroll'));
    await settled(el);
    expect(el.follow).to.equal(true);
    expect(tailDistance(el)).to.be.lessThan(2);
  });

  it('keeps its place when an input ends the jump of a hidden viewer', async () => {
    const { wrapper, el } = await mountViewer(fixedEntries(2_500), { follow: true });
    const viewport = await startSmoothMidFlight(el, 2_000, 'before hiding');
    wrapper.style.display = 'none';
    viewport.dispatchEvent(readerInputs['Home']!());
    await el.updateComplete;
    expect(rowOf(el, 'Entry 5') === undefined, 'the first rows are not mounted').to.equal(true);
    wrapper.style.display = '';
    await settled(el);
    expect(viewport.scrollTop).to.be.greaterThan(1_000);
    expect(el.follow).to.equal(false);
  });

  const streamInto = async (el: LyraLogViewer, from: number, during: () => Promise<void>): Promise<void> => {
    let next = from;
    const stream = setInterval(() => el.append(fixedEntries(1, next++)), 16);
    try {
      await during();
    } finally {
      clearInterval(stream);
    }
  };

  for (const press of ['Home', 'PageUp']) {
    it(`lets ${press} leave the end of a fast stream`, async () => {
      const { el } = await mountViewer(fixedEntries(2_500), { follow: true });
      const viewport = viewportOf(el);
      viewport.focus({ preventScroll: true });
      await streamInto(el, 2_500, async () => {
        await sendKeys({ press });
        await waitUntil(() => !el.follow, 'following ends', { timeout: 5_000 });
        await waitForScrollIdle(viewport);
      });
      expect(numberOf(firstShown(el))).to.be.lessThan(press === 'Home' ? 1 : 2_490);
    });
  }

  it('keeps following a fast stream through inputs that do not move the log', async () => {
    const { el } = await mountViewer(fixedEntries(500), { follow: true });
    const viewport = viewportOf(el);
    let followed = 0;
    await streamInto(el, 500, async () => {
      for (let turn = 0; turn < 50; turn += 1) {
        viewport.dispatchEvent(turn % 2 ? wheel(0) : key('Home'));
        await nextFrame();
        await nextFrame();
        if (tailDistance(el) < 2) followed += 1;
      }
    });
    expect(followed, 'inputs without end do not hold the end for good').to.be.greaterThan(0);
    await waitUntil(() => tailDistance(el) < 2, 'the end is shown again');
    expect(el.follow).to.equal(true);
  });

  const whileHeld: Record<string, (el: LyraLogViewer, wrapper: HTMLElement) => void | Promise<void>> = {
    'taller entries are trimmed': () => {},
    'a filter shortens the log': async (el) => {
      el.query = 'line';
      await elementUpdated(el);
    },
    'the viewer is hidden and shown': async (_el, wrapper) => {
      wrapper.hidden = true;
      await twoFrames();
      wrapper.hidden = false;
    },
    'the viewer moves in the document': (el, wrapper) => wrapper.append(el),
    'the viewport becomes smaller': (el) => {
      viewportOf(el).style.blockSize = '180px';
      viewportOf(el).scrollTop += 5;
    },
    'the reader scrolls up after the viewer was hidden': async (el, wrapper) => {
      wrapper.hidden = true;
      el.append(fixedEntries(1, 700));
      await elementUpdated(el);
      wrapper.hidden = false;
      viewportOf(el).scrollTop -= 240;
    },
  };
  for (const [name, change] of Object.entries(whileHeld)) {
    const leaves = name.startsWith('the reader scrolls up');
    it(`${leaves ? 'ends' : 'keeps'} following when, right after an input, ${name}`, async () => {
      const { wrapper, el } = await mountViewer([...wrappedEntries(24).filter((_, index) => index % 3 === 0), ...fixedEntries(12, 600)], {
        wrap: true,
        follow: true,
      });
      // Every row is mounted, so the trimmed ones have their measured height.
      el.maxEntries = 20;
      await settled(el);
      const viewport = viewportOf(el);
      viewport.dispatchEvent(key('End'));
      for (let from = 612; from < 620; from += 1) {
        el.append(fixedEntries(1, from));
        if (from === 614) await change(el, wrapper);
        await nextFrame();
      }
      expect(el.follow).to.equal(!leaves);
      if (leaves) return;
      await waitUntil(() => tailDistance(el) < 2 && isShown(el, 'Entry 619'), 'the newest entry is shown');
      expect(el.follow).to.equal(true);
    });
  }

  it('waits with the end after an input, and not after an explicit return to it', async () => {
    const { el } = await mountViewer(fixedEntries(500), { follow: true });
    const viewport = viewportOf(el);
    viewport.dispatchEvent(key('End'));
    el.append(fixedEntries(5, 500));
    await elementUpdated(el);
    expect(tailDistance(el)).to.be.greaterThan(100);
    // Towards the newer entries, and up again by less than what ends the following.
    viewport.scrollTop += 5;
    await nextFrame();
    viewport.scrollTop -= 15;
    await nextFrame();
    expect(el.follow).to.equal(true);
    await waitUntil(() => tailDistance(el) < 2, 'the end is shown again');

    viewport.dispatchEvent(key('End'));
    el.append(fixedEntries(5, 505));
    await elementUpdated(el);
    el.scrollToLatest();
    await elementUpdated(el);
    expect(tailDistance(el)).to.be.lessThan(2);
  });

  it('leaves the jump and the following alone for shortcuts of the browser', async () => {
    const { el } = await mountViewer(fixedEntries(2_500), { follow: true });
    const shortcuts = [
      key('PageUp', { ctrlKey: true }), key('Home', { metaKey: true }), key('Home', { altKey: true }), wheel(0, { ctrlKey: true }),
    ];
    const viewport = await startSmoothMidFlight(el, 200, 'shortcuts');
    for (const shortcut of shortcuts) viewport.dispatchEvent(shortcut);
    expect(el.follow).to.equal(true);
    await waitUntil(() => tailDistance(el) < 2, 'the jump arrives', { timeout: 5_000 });
    for (const shortcut of shortcuts) viewport.dispatchEvent(shortcut);
    expect(el.follow).to.equal(true);
  });

  it('lets Home during a jump reach the first entry while entries arrive, however late the browser starts', async () => {
    const { el } = await mountViewer(fixedEntries(2_500), { follow: true });
    for (const lateFrames of [0, 8]) {
      const viewport = await startSmoothMidFlight(el, 20_000, 'before Home');
      viewport.dispatchEvent(key('Home'));
      const top = viewport.scrollTop;
      el.append(fixedEntries(1, 2_500));
      for (let frame = 0; frame < lateFrames; frame += 1) await nextFrame();
      expect(viewport.scrollTop).to.be.closeTo(top, 2);
      viewport.scrollTo({ top: 0, behavior: 'smooth' });
      await waitUntil(() => viewport.scrollTop < top - 1, 'the scroll started');
      el.append(fixedEntries(1, 2_501));
      await waitForScrollIdle(viewport);
      await settled(el);
      expect(viewport.scrollTop).to.be.lessThan(2);
      expect(el.follow).to.equal(false);
    }
  });

  it('cancels a smooth jump-to-latest scroll when programmatic scrollTo reverses or stops short', async () => {
    const { el } = await mountViewer(wrappedEntries(2_500), { wrap: true, follow: true });

    // Reverse mid-flight via programmatic instant scrollTo.
    const viewport = await startSmoothMidFlight(el, 2_000, 'past 2000px');
    viewport.scrollTo({ top: 1_200, behavior: 'instant' });
    await waitForScrollIdle(viewport);
    await settled(el);

    expect(el.follow, 'programmatic reversal pauses follow').to.equal(false);
    expect(tailDistance(el), 'programmatic reversal stays away from tail').to.be.greaterThan(5_000);
    expect(viewport.scrollTop, 'programmatic reversal stays near target').to.be.lessThan(4_000);
    expect(el.shadowRoot!.querySelector('[part="jump-to-latest"]') !== null).to.equal(true);

    // Stop short forward before smooth scroll passes the target offset.
    await pauseAtTop(el);
    el.shadowRoot!.querySelector<HTMLElement>('[part="jump-to-latest"]')!.click();
    viewport.scrollTo({ top: 1_200, behavior: 'instant' });
    await waitForScrollIdle(viewport);
    await settled(el);

    expect(el.follow, 'programmatic short-stop pauses follow').to.equal(false);
    expect(tailDistance(el), 'programmatic short-stop stays away from tail').to.be.greaterThan(5_000);
    expect(viewport.scrollTop, 'programmatic short-stop stays near target').to.be.lessThan(4_000);
  });

  it('ends a smooth jump that a frame callback of the page reverses before the scroll event', async () => {
    const { el } = await mountViewer(wrappedEntries(2_500), { wrap: true, follow: true });
    const viewport = await pauseAtTop(el);
    let reversed = false;
    let scrolled = false;
    const left: { following: boolean; afterScrollEvent: boolean }[] = [];
    viewport.addEventListener('scroll', () => { scrolled ||= reversed; }, { capture: true });
    el.addEventListener('lr-follow-change', (event) => {
      if (reversed) left.push({ following: event.detail.following, afterScrollEvent: scrolled });
    });
    let frame = 0;
    // Registered before the jump, so in every frame it runs before the viewer looks at the position.
    const reverse = (): void => {
      if (viewport.scrollTop > 2_000) {
        reversed = true;
        viewport.scrollTo({ top: 1_200, behavior: 'instant' });
      } else frame = requestAnimationFrame(reverse);
    };
    frame = requestAnimationFrame(reverse);
    try {
      el.shadowRoot!.querySelector<HTMLElement>('[part="jump-to-latest"]')!.click();
      await waitUntil(() => reversed, 'the page reverses the jump');
      await waitForScrollIdle(viewport);
      await settled(el);
    } finally { cancelAnimationFrame(frame); }
    expect(left, 'follow ends in the frame of the reversal').to.deep.equal([{ following: false, afterScrollEvent: false }]);
    expect(el.follow).to.equal(false);
    expect(viewport.scrollTop).to.be.lessThan(4_000);
    expect(el.shadowRoot!.querySelector('[part="jump-to-latest"]') !== null).to.equal(true);
  });

  it('recovers tail pinning across same-task and multi-frame detach during smooth jump and stops native smooth when follow turns off', async () => {
    const { wrapper, el } = await mountViewer(wrappedEntries(2_500), { wrap: true, follow: true });

    // Same-task disconnect and reconnect while follow remains true.
    const viewport = await startSmoothMidFlight(el, 200, 'before same-task detach');
    el.remove();
    wrapper.append(el);
    await waitUntil(() => tailDistance(el) < 2 && isShown(el, 'Entry 2499'), 'same-task reconnect reaches tail', { timeout: 5_000 });
    await settled(el);
    expect(el.follow, 'same-task reconnect keeps follow enabled').to.equal(true);
    expect(tailDistance(el)).to.be.lessThan(2);

    // Multi-frame disconnect and reconnect while follow remains true.
    await startSmoothMidFlight(el, 200, 'before multi-frame detach');
    el.remove();
    await twoFrames();
    await twoFrames();
    wrapper.append(el);
    await waitUntil(() => tailDistance(el) < 2 && isShown(el, 'Entry 2499'), 'multi-frame reconnect reaches tail', { timeout: 5_000 });
    await settled(el);
    expect(el.follow, 'multi-frame reconnect keeps follow enabled').to.equal(true);
    expect(tailDistance(el)).to.be.lessThan(2);

    // Same-task disconnect, disable follow, and reconnect cancels native smooth scrolling.
    await startSmoothMidFlight(el, 200, 'before follow-off detach');
    el.remove();
    el.follow = false;
    wrapper.append(el);
    await waitForScrollIdle(viewport);
    await settled(el);
    expect(el.follow, 'follow stays false after reconnect').to.equal(false);
    expect(viewport.scrollTop, 'native smooth scroll stops at top when follow turned off').to.be.lessThan(2);
    expect(el.shadowRoot!.querySelector('[part="jump-to-latest"]') !== null).to.equal(true);
  });

  it('keeps non-overflowing disconnect and reconnect clean without scroll drift', async () => {
    const { wrapper, el } = await mountViewer(fixedEntries(3), { follow: false });
    const viewport = viewportOf(el);
    expect(viewport.scrollHeight).to.equal(viewport.clientHeight);
    el.scrollToLatest();
    el.remove();
    wrapper.append(el);
    await settled(el);
    expect(viewport.scrollTop).to.equal(0);
    expect(el.follow).to.equal(true);
  });

  it('preserves pending match reveal while hidden and across disconnect/reconnect on calibrated rows', async () => {
    const { wrapper, el } = await mountViewer(fixedEntries(2_500), { query: 'Entry' });
    const viewport = viewportOf(el);
    expect(viewport.scrollTop).to.equal(0);

    // Reveal while hidden via the hidden attribute.
    wrapper.hidden = true;
    await nextFrame();
    el.shadowRoot!.querySelector<HTMLElement>('[part="prev-match"]')!.click();
    await twoFrames();
    await twoFrames();
    wrapper.hidden = false;
    await waitUntil(() => isShown(el, 'Entry 2499'), 'row 2499 shown after removing hidden', { timeout: 5_000 });
    await settled(el);
    expect(viewport.scrollTop).to.be.greaterThan(10_000);

    // Reveal while hidden via display: none.
    el.shadowRoot!.querySelector<HTMLElement>('[part="next-match"]')!.click();
    await waitUntil(() => isShown(el, 'Entry 0'), 'back to row 0', { timeout: 5_000 });
    await settled(el);
    wrapper.style.display = 'none';
    await nextFrame();
    el.shadowRoot!.querySelector<HTMLElement>('[part="prev-match"]')!.click();
    await twoFrames();
    await twoFrames();
    wrapper.style.display = '';
    await waitUntil(() => isShown(el, 'Entry 2499'), 'row 2499 shown after restoring display', { timeout: 5_000 });
    await settled(el);
    expect(viewport.scrollTop).to.be.greaterThan(10_000);

    // Reveal interrupted by disconnect and reconnect on calibrated rows.
    el.shadowRoot!.querySelector<HTMLElement>('[part="next-match"]')!.click();
    await waitUntil(() => isShown(el, 'Entry 0'), 'reset to row 0 before detach', { timeout: 5_000 });
    await settled(el);
    el.shadowRoot!.querySelector<HTMLElement>('[part="prev-match"]')!.click();
    el.remove();
    await twoFrames();
    wrapper.append(el);
    await waitUntil(() => isShown(el, 'Entry 2499'), 'row 2499 shown after detach/reconnect', { timeout: 5_000 });
    await settled(el);
    expect(viewport.scrollTop).to.be.greaterThan(10_000);
  });

  it('honors data-lr-motion="reduce" across shadow-host ancestors and nested data-lr-motion="system" opt-outs', async () => {
    // Shadow-host ancestor carrying data-lr-motion="reduce" disables smooth scroll.
    const host = await fixture<HTMLElement>(html`<div data-lr-motion="reduce" style="inline-size: 400px"></div>`);
    const root = host.attachShadow({ mode: 'open' });
    const shadowViewer = document.createElement('lr-log-viewer') as LyraLogViewer;
    shadowViewer.follow = true;
    shadowViewer.entries = fixedEntries(200);
    root.append(shadowViewer);
    await settled(shadowViewer);
    const shadowViewport = await pauseAtTop(shadowViewer);

    let shadowSmoothCalls = 0;
    const origShadowScrollTo = shadowViewport.scrollTo.bind(shadowViewport);
    shadowViewport.scrollTo = ((arg1?: ScrollToOptions | number, arg2?: number) => {
      if (typeof arg1 === 'object' && arg1 !== null && arg1.behavior === 'smooth') shadowSmoothCalls += 1;
      if (typeof arg1 === 'number') origShadowScrollTo(arg1, arg2 ?? 0);
      else if (arg1) origShadowScrollTo(arg1);
    }) as HTMLElement['scrollTo'];
    try {
      shadowViewer.shadowRoot!.querySelector<HTMLElement>('[part="jump-to-latest"]')!.click();
      await settled(shadowViewer);
      expect(shadowSmoothCalls, 'shadow-host reduce skips smooth scroll').to.equal(0);
      expect(shadowViewer.follow).to.equal(true);
      expect(tailDistance(shadowViewer)).to.be.lessThan(2);
    } finally {
      shadowViewport.scrollTo = origShadowScrollTo;
    }

    // Nested data-lr-motion="system" opts back into smooth scrolling when OS motion is not reduced.
    const nested = await fixture<HTMLElement>(html`
      <div data-lr-motion="reduce" style="inline-size: 400px">
        <div data-lr-motion="system">
          <lr-log-viewer follow .entries=${fixedEntries(200)}></lr-log-viewer>
        </div>
      </div>
    `);
    const nestedViewer = nested.querySelector<LyraLogViewer>('lr-log-viewer')!;
    await settled(nestedViewer);
    const nestedViewport = await pauseAtTop(nestedViewer);

    let nestedSmoothCalls = 0;
    const origNestedScrollTo = nestedViewport.scrollTo.bind(nestedViewport);
    nestedViewport.scrollTo = ((arg1?: ScrollToOptions | number, arg2?: number) => {
      if (typeof arg1 === 'object' && arg1 !== null && arg1.behavior === 'smooth') nestedSmoothCalls += 1;
      if (typeof arg1 === 'number') origNestedScrollTo(arg1, arg2 ?? 0);
      else if (arg1) origNestedScrollTo(arg1);
    }) as HTMLElement['scrollTo'];
    try {
      nestedViewer.shadowRoot!.querySelector<HTMLElement>('[part="jump-to-latest"]')!.click();
      await waitUntil(() => tailDistance(nestedViewer) < 2, 'nested system scope reaches tail', { timeout: 5_000 });
      await settled(nestedViewer);
      expect(nestedSmoothCalls, 'nested system scope restores smooth scroll').to.equal(1);
      expect(nestedViewer.follow).to.equal(true);
    } finally {
      nestedViewport.scrollTo = origNestedScrollTo;
    }
  });

  it('resets scrollTop to 0 on unrelated entries replacement while preserving anchor on grown or shifted arrays', async () => {
    const { el } = await mountViewer(fixedEntries(2_500), { follow: false });
    const viewport = viewportOf(el);
    viewport.scrollTop = 50_000;
    await settled(el);
    expect(viewport.scrollTop).to.be.greaterThan(40_000);

    // Appending without eviction while paused keeps the reader's scroll offset anchored.
    const anchored = firstShown(el);
    const beforeTop = topOf(el, anchored);
    el.append(fixedEntries(10, 2_500));
    await settled(el);
    expect(topOf(el, anchored)).to.be.closeTo(beforeTop, 2);
    expect(viewport.scrollTop).to.be.greaterThan(40_000);

    // Grown/shifted replacement keeps the first visible entry anchored.
    el.entries = [...el.entries.slice(10), ...fixedEntries(10, 2_510)];
    await settled(el);
    expect(topOf(el, anchored)).to.be.closeTo(beforeTop, 2);
    expect(viewport.scrollTop).to.be.greaterThan(40_000);

    // Unrelated replacement resets scrollTop cleanly to 0 when not following.
    el.entries = fixedEntries(2_500, 0, 'Unrelated');
    await settled(el);
    expect(viewport.scrollTop, 'unrelated fixed replacement resets to top').to.equal(0);

    // Verify wrapped rows reset to 0 on unrelated replacement as well.
    el.wrap = true;
    el.entries = wrappedEntries(2_500);
    await settled(el);
    viewport.scrollTop = 60_000;
    await settled(el);
    expect(viewport.scrollTop).to.be.greaterThan(50_000);
    el.entries = fixedEntries(2_500, 0, 'Fresh');
    await settled(el);
    expect(viewport.scrollTop, 'unrelated wrapped replacement resets to top').to.equal(0);
  });

  for (const wrap of [false, true]) {
    const make = wrap ? wrappedEntries : fixedEntries;
    const kind = wrap ? 'wrapped' : 'fixed';

    for (const mode of ['hide', 'remove'] as const) {
      const state = mode === 'hide' ? 'hidden' : 'detached';

      it(`drops pending tail pinning when follow turns off while ${state} (${kind})`, async () => {
        const { wrapper, el } = await mountViewer(make(1_600), { follow: true, wrap });
        try {
          const viewport = await startSmoothMidFlight(el, 450, `${kind} ${mode}-off`);
          if (mode === 'hide') wrapper.hidden = true;
          else el.remove();
          await twoFrames();
          await twoFrames();
          el.append(make(23, 1_600));
          await el.updateComplete;
          el.follow = false;
          await el.updateComplete;
          if (mode === 'hide') wrapper.hidden = false;
          else wrapper.append(el);
          await settled(el);
          await waitForScrollIdle(viewport);
          await settled(el);

          expect(el.follow, `${kind} ${mode}-off stays unfollowed`).to.equal(false);
          expect(tailDistance(el), `${kind} ${mode}-off does not jump to tail`).to.be.greaterThan(120);
          expect(el.shadowRoot!.querySelector('[part="jump-to-latest"]') !== null).to.equal(true);
        } finally {
          wrapper.remove();
        }
      });

      // Contrast: keeping follow enabled while hidden or detached still reaches the newly appended tail.
      it(`reaches the newly appended tail when follow stays enabled while ${state} (${kind})`, async () => {
        const { wrapper, el } = await mountViewer(make(1_600), { follow: true, wrap });
        try {
          const viewport = await startSmoothMidFlight(el, 450, `${kind} ${mode}-append`);
          if (mode === 'hide') wrapper.hidden = true;
          else el.remove();
          await twoFrames();
          await twoFrames();
          el.append(make(23, 1_600));
          await el.updateComplete;
          if (mode === 'hide') wrapper.hidden = false;
          else wrapper.append(el);
          await settled(el);
          await waitForScrollIdle(viewport);
          await settled(el);

          expect(el.follow, `${kind} ${mode}-append stays following`).to.equal(true);
          expect(tailDistance(el), `${kind} ${mode}-append reaches tail`).to.be.lessThan(2);
          expect(isShown(el, 'Entry 1622'), `${kind} ${mode}-append shows latest`).to.equal(true);
        } finally {
          wrapper.remove();
        }
      });
    }
  }

  it('keeps a pending numeric match reveal queued while hidden when follow turns off before showing', async () => {
    const { wrapper, el } = await mountViewer(fixedEntries(2_500), { follow: true, query: 'Entry' });
    const viewport = viewportOf(el);
    await waitUntil(() => tailDistance(el) < 2, 'initially at tail');
    wrapper.hidden = true;
    await nextFrame();
    el.shadowRoot!.querySelector<HTMLElement>('[part="next-match"]')!.click();
    await el.updateComplete;
    el.follow = false;
    await el.updateComplete;
    wrapper.hidden = false;
    await waitUntil(() => isShown(el, 'Entry 1'), 'match reveal survives follow=false while hidden', { timeout: 5_000 });
    await settled(el);
    expect(el.follow).to.equal(false);
    expect(viewport.scrollTop).to.be.lessThan(200);
  });

  for (const wrap of [false, true]) {
    const make = wrap ? wrappedEntries : fixedEntries;
    const kind = wrap ? 'wrapped' : 'fixed';

    for (const scenario of ['smooth-scroll', 'smooth-wheel', 'tail-scroll', 'tail-wheel'] as const) {
      it(`pauses follow instead of yanking to tail on same-task upward ${scenario} and append (${kind})`, async () => {
        const { wrapper, el } = await mountViewer(make(1_600), { follow: true, wrap });
        try {
          const viewport = viewportOf(el);
          const followEvents: boolean[] = [];
          el.addEventListener('lr-follow-change', (event) => {
            followEvents.push((event as CustomEvent<{ readonly following: boolean }>).detail.following);
          });

          if (scenario.startsWith('tail-')) {
            await waitUntil(() => tailDistance(el) < 2, `${kind} ${scenario} initial tail`);
          } else {
            await startSmoothMidFlight(el, 450, `${kind} ${scenario}`);
          }
          const before = viewport.scrollTop;
          followEvents.length = 0;

          if (scenario.endsWith('-wheel')) {
            viewport.dispatchEvent(new WheelEvent('wheel', { deltaY: -240, bubbles: true }));
          }
          viewport.scrollTo({ top: Math.max(0, before - 240), behavior: 'instant' });
          el.append(make(23, 1_600));

          await settled(el);
          await waitForScrollIdle(viewport);
          await settled(el);

          const label = `${kind} ${scenario}`;
          expect(el.follow, `${label} pauses follow`).to.equal(false);
          expect(followEvents, `${label} emits a single follow pause`).to.deep.equal([false]);
          expect(tailDistance(el), `${label} stays away from tail`).to.be.greaterThan(120);
          if (!wrap || scenario.startsWith('tail-')) {
            expect(viewport.scrollTop, `${label} keeps reader scroll position`).to.be.lessThan(before - 50);
          }
        } finally {
          wrapper.remove();
        }
      });
    }

    it(`pauses follow instead of yanking to tail on same-task upward scroll and entries reassignment (${kind})`, async () => {
      const { wrapper: reassignWrapper, el: reassignViewer } = await mountViewer(make(1_600), { follow: true, wrap });
      try {
        const reassignViewport = viewportOf(reassignViewer);
        await waitUntil(() => tailDistance(reassignViewer) < 2, `${kind} reassign initial tail`);
        const beforeReassign = reassignViewport.scrollTop;
        reassignViewport.scrollTo({ top: Math.max(0, beforeReassign - 240), behavior: 'instant' });
        reassignViewer.entries = [...reassignViewer.entries, ...make(23, 1_600)];
        await settled(reassignViewer);
        expect(reassignViewer.follow, `${kind} reassign pauses follow`).to.equal(false);
        expect(tailDistance(reassignViewer), `${kind} reassign stays away from tail`).to.be.greaterThan(120);
        expect(reassignViewport.scrollTop).to.be.lessThan(beforeReassign - 50);
      } finally {
        reassignWrapper.remove();
      }
    });

    it(`reaches the tail on consecutive same-task appends during smooth flight (${kind})`, async () => {
      const { wrapper: streamWrapper, el: streamViewer } = await mountViewer(make(1_600), { follow: true, wrap });
      try {
        const streamViewport = await startSmoothMidFlight(streamViewer, 450, `${kind} double-append`);
        streamViewer.append(make(12, 1_600));
        streamViewer.append(make(11, 1_612));
        await settled(streamViewer);
        await waitForScrollIdle(streamViewport);
        await settled(streamViewer);
        expect(streamViewer.follow, `${kind} double-append stays following`).to.equal(true);
        expect(tailDistance(streamViewer), `${kind} double-append reaches tail`).to.be.lessThan(2);
        expect(isShown(streamViewer, 'Entry 1622')).to.equal(true);
      } finally {
        streamWrapper.remove();
      }
    });
  }

  it('jumps to tail on explicit scrollToLatest() and follow = true right after scrolling up', async () => {
    const { el } = await mountViewer(fixedEntries(1_600), { follow: false });
    const viewport = viewportOf(el);
    viewport.scrollTo({ top: 10_000, behavior: 'instant' });
    await settled(el);
    viewport.scrollTo({ top: 9_000, behavior: 'instant' });
    el.scrollToLatest();
    el.append(fixedEntries(10, 1_600));
    await settled(el);
    expect(el.follow, 'explicit scrollToLatest stays following').to.equal(true);
    expect(tailDistance(el), 'explicit scrollToLatest reaches tail').to.be.lessThan(2);
    expect(isShown(el, 'Entry 1609')).to.equal(true);

    viewport.scrollTo({ top: 8_000, behavior: 'instant' });
    await waitUntil(() => !el.follow, 'paused after scroll up');
    viewport.scrollTo({ top: 7_000, behavior: 'instant' });
    el.follow = true;
    await settled(el);
    expect(el.follow, 'explicit follow = true stays following').to.equal(true);
    expect(tailDistance(el), 'explicit follow = true reaches tail').to.be.lessThan(2);
  });
});
