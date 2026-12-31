/** What the reader sees and hears between a question and the first words of its reply. */
import { elementUpdated, expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LiveWireEvent } from '@aceshooting/lyra-live/types.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { sinkTexts } from '../../../lyra-ui/test/announcements.js';
import { focusByKeyboard } from '../../../lyra-ui/test/wtr-focus.js';
import { enterForcedColors, setForcedColors, setReducedMotion } from '../../../lyra-ui/test/wtr-media.js';
import { doneEvent, fakeTransport, loadDeferredParts, settle, submit, transcript } from './fake-transport.js';

type Props = Partial<Pick<LyraLiveChatElement, 'activity' | 'activityRows' | 'activityReasoningLines' | 'activityAfter' | 'withoutActivityTime' | 'toolLabel'>>;

/** Replaces the load of the activity's module. */
interface LoadActivity { loadActivity(): Promise<unknown> }

/** A chat whose turn is running, and a way to send it one event after the other. */
async function ask(props: Props | LoadActivity = {}, width = '60rem', dir = 'ltr'): Promise<{ element: LyraLiveChatElement; send(...events: LiveWireEvent[]): Promise<void> }> {
  const queue: LiveWireEvent[] = [];
  let wake = (): void => undefined;
  const transport = fakeTransport({ turns: [] });
  transport.send = async function* (_request, signal) {
    signal.addEventListener('abort', () => wake(), { once: true });
    while (!signal.aborted) {
      const event = queue.shift();
      if (event) {
        yield event;
        if (event.type === 'done') return;
      } else await new Promise<void>(resolve => { wake = resolve; });
    }
  };
  const wrapper = await fixture<HTMLElement>(html`<div dir=${dir}><lr-live-chat mode="server" .transport=${transport}></lr-live-chat></div>`);
  wrapper.style.inlineSize = width;
  const element = wrapper.firstElementChild as LyraLiveChatElement;
  Object.assign(element, props);
  await elementUpdated(element);
  await submit(element, 'Q');
  await settle(3);
  return {
    element,
    async send(...events) {
      queue.push(...events);
      wake();
      await settle(4);
      // Reply text shows with the next frame.
      await frame();
      await elementUpdated(element);
    },
  };
}

const find = (element: LyraLiveChatElement, selector: string) => element.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;
const all = (element: LyraLiveChatElement, selector: string) => [...(element.shadowRoot?.querySelectorAll<HTMLElement>(selector) ?? [])];
const shown = (element: LyraLiveChatElement, selector: string): string | undefined => find(element, selector)?.textContent?.trim();
const tool = (id: string, state: 'running' | 'done' | 'error', name = id, ms?: number): LiveWireEvent => ({ type: 'tool', id, name, state, ...(ms === undefined ? {} : { ms }) });
const reasoning = (text: string): LiveWireEvent => ({ type: 'reasoning', text });
const rows = (element: LyraLiveChatElement): string[] => all(element, '[part~="activity-step"]').map(row => `${row.dataset['state']} ${row.textContent?.trim()}`);
const list = (element: LyraLiveChatElement): HTMLElement => find(element, '[part~="activity-steps"]')!;
const frame = (): Promise<unknown> => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const manySteps = (count: number, from = 0): LiveWireEvent[] => Array.from({ length: count }, (_, index) => [tool(`tool-${index + from}`, 'running'), tool(`tool-${index + from}`, 'done', `tool-${index + from}`, 20)]).flat();

/** Checks the element once everything that fades in is there. */
async function accessible(element: LyraLiveChatElement): Promise<void> {
  for (const animation of element.shadowRoot!.getAnimations()) if (animation.effect?.getComputedTiming().iterations !== Infinity) animation.finish();
  await expect(element).to.be.accessible();
}

/** Moves the clock of the page on, for the time shown. */
function clock(): { forward(ms: number): void; restore(): void } {
  const own = performance.now;
  let offset = 0;
  performance.now = () => own.call(performance) + offset;
  return {
    forward(ms) {
      offset += ms;
      document.dispatchEvent(new Event('visibilitychange'));
    },
    restore() { performance.now = own; },
  };
}

describe('lr-live-chat activity', () => {
  before(loadDeferredParts);
  afterEach(() => setReducedMotion('no-preference'));

  it('names what happens now and lists the steps with their result and time', async () => {
    const { element, send } = await ask({ toolLabel: name => ({ search: 'Search the web', mail: 'Mail' })[name] });
    await waitUntil(() => find(element, '[part~="activity-label"]') !== null, 'the waiting activity shows');
    expect(shown(element, '[part~="activity-label"]')).to.equal('Thinking…');
    const status = all(element, '[data-turn]')[1]!.shadowRoot!.querySelector<HTMLElement>('[part="status-text"]');
    expect(status?.getClientRects().length ?? 0).to.equal(0);
    expect([find(element, '.working'), find(element, '.status'), find(element, '[part~="activity-steps"]')].every(part => part === null)).to.equal(true);
    await send(tool('a', 'running', 'search'));
    expect(shown(element, '[part~="activity-label"]')).to.equal('Running Search the web…');
    await send(tool('b', 'running', 'mail'), tool('a', 'done', 'search', 2400));
    // The other tool still runs.
    expect(shown(element, '[part~="activity-label"]')).to.equal('Running Mail…');
    await send(tool('b', 'error', 'mail', 800));
    expect(shown(element, '[part~="activity-label"]')).to.equal('Thinking…');
    expect(rows(element)).to.deep.equal(['done Search the web2s', 'error MailFailed']);
    // The failed mark stands out by its color, and the word says it to everyone.
    const failed = find(element, '[part~="activity-mark-error"]')!;
    const danger = getComputedStyle(find(element, '.activity-failed')!).color;
    expect(danger).not.to.equal(getComputedStyle(find(element, '.activity-name')!).color);
    expect(getComputedStyle(failed).backgroundColor).to.equal(danger);
    expect(failed.getAttribute('aria-hidden') ?? failed.shadowRoot?.querySelector('[aria-hidden="true"]')?.getAttribute('aria-hidden')).to.equal('true');
    await accessible(element);
  });

  it('shares a line between equal calls in a row, but never between different results', async () => {
    const { element, send } = await ask();
    await send(tool('a', 'done', 'search', 10), tool('b', 'done', 'search', 10), tool('c', 'running', 'search'));
    expect(rows(element)).to.deep.equal(['running search×3']);
    await send(tool('c', 'error', 'search', 999), tool('d', 'done', 'search', 1000));
    expect(rows(element)).to.deep.equal(['done search×2', 'error searchFailed', 'done search1s']);
  });

  for (const detail of [undefined, tool('search', 'done'), reasoning('Reading the report.')]) {
    it(`measures the waiting block only for a fold target (${detail?.type ?? 'plain reply'})`, async () => {
      const { element, send } = await ask();
      await waitUntil(() => find(element, '[part~="activity"]') !== null, 'the waiting activity shows');
      if (detail) await send(detail);
      const block = find(element, '[part~="activity"]')!;
      const height = block.offsetHeight;
      let reads = 0;
      Object.defineProperty(block, 'offsetHeight', {
        configurable: true,
        get() { reads++; return height; },
      });
      try {
        await send({ type: 'text', text: 'Hello' }, doneEvent('Q', 'Hello'));
        expect(transcript(element)).to.deep.equal(['Q', 'Hello']);
        expect(find(element, '[part~="activity"]') === null).to.equal(true);
        expect(find(element, '.settled') !== null).to.equal(!!detail);
        expect(reads > 0).to.equal(!!detail);
      } finally {
        Reflect.deleteProperty(block, 'offsetHeight');
      }
    });
  }

  it('folds into the closed list once words arrive, without a jump, and the block is gone then', async () => {
    const { element, send } = await ask();
    await send(...manySteps(6));
    const message = all(element, '[data-turn]')[1]!;
    const height = find(element, '[part~="activity"]')!.offsetHeight;
    await send({ type: 'text', text: 'Hello' });
    expect(find(element, '[part~="activity"]') === null).to.equal(true);
    const steps = find(element, '[part~="steps"]') as HTMLElement & { open: boolean };
    const settled = steps.parentElement!;
    expect(steps.open).to.equal(false);
    await waitUntil(() => settled.style.blockSize === '', 'the fold ends');
    expect(settled.offsetHeight).to.be.greaterThan(0).and.lessThan(height);
    expect(message.isConnected).to.equal(true);
    await send(doneEvent('Q', 'Hello'));
    expect(transcript(element)).to.deep.equal(['Q', 'Hello']);
    await accessible(element);
  });

  for (const motion of ['no-preference', 'reduce'] as const) {
    it(`moves only when the reader allows it (${motion})`, async () => {
      await setReducedMotion(motion);
      const { element, send } = await ask();
      const names = (selector: string): string => getComputedStyle(find(element, selector)!).animationName;
      await send(...manySteps(6), tool('x', 'running'));
      const moves = motion === 'no-preference';
      expect(names('[part~="activity-label"]').includes('shimmer')).to.equal(moves);
      expect(names('[part~="activity-mark-running"]') !== 'none').to.equal(moves);
      expect(names('[part~="activity-step"]') !== 'none').to.equal(moves);
      const heights: number[] = [];
      const before = find(element, '[part~="activity"]')!.offsetHeight;
      const watch = new MutationObserver(() => {
        const settled = find(element, '.settled');
        if (settled?.style.blockSize) heights.push(settled.offsetHeight);
      });
      watch.observe(element.shadowRoot!, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] });
      await send({ type: 'text', text: 'Hello' });
      await waitUntil(() => find(element, '.settled')?.style.blockSize === '', 'the fold ends');
      watch.disconnect();
      if (moves) expect(heights[0]).to.be.closeTo(before, 12);
      else expect(find(element, '.settled')!.getAnimations().length).to.equal(0);
    });
  }

  it('shows the seconds from the third on, in their own text only, and rests in a hidden tab', async () => {
    const time = clock();
    let hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    try {
      const { element, send } = await ask();
      await send(tool('a', 'running'));
      expect(shown(element, '[part~="activity-time"]')).to.equal('');
      const changed = new Set<string>();
      const watch = new MutationObserver(records => {
        for (const { target } of records) changed.add((target instanceof Element ? target : target.parentElement!).className);
      });
      watch.observe(find(element, '[data-turn]')!.parentElement!, { subtree: true, childList: true, characterData: true });
      time.forward(5000);
      expect(shown(element, '[part~="activity-time"]')).to.match(/^[56]s$/u);
      const first = shown(element, '[part~="activity-time"]');
      await waitUntil(() => shown(element, '[part~="activity-time"]') !== first, 'the next second shows', { timeout: 2000 });
      watch.disconnect();
      expect([...changed]).to.deep.equal(['activity-time']);
      time.forward(70_000);
      expect(shown(element, '[part~="activity-time"]')).to.match(/^1m 1\ds$/u);

      const set = window.setTimeout;
      let started = 0;
      window.setTimeout = ((...args: Parameters<typeof set>) => { started += 1; return set(...args); }) as typeof set;
      hidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
      expect(started).to.equal(0);
      hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
      expect(started).to.equal(1);
      element.remove();
      await elementUpdated(element);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(started).to.equal(1);
      window.setTimeout = set;
    } finally {
      delete (document as { hidden?: boolean }).hidden;
      time.restore();
    }
  });

  it('says each phase once and politely, never the seconds or a phase that has already passed', async () => {
    const time = clock();
    try {
      const before = sinkTexts().length;
      const heard = (): string[] => sinkTexts().slice(before);
      const { send } = await ask();
      await waitUntil(() => heard().includes('Thinking…'), 'the wait is announced');
      time.forward(5000);
      await send(tool('a', 'running', 'mail'), tool('a', 'done', 'mail', 5), tool('b', 'running', 'maps'));
      await waitUntil(() => heard().includes('Running maps…'), 'the tool is announced');
      await send(tool('b', 'done', 'maps', 5), tool('c', 'running', 'maps'));
      // wait-reason: longer than the pause that joins quick phases
      await new Promise(resolve => setTimeout(resolve, 700));
      await send({ type: 'text', text: 'Hi' });
      expect(heard()).to.deep.equal(['Thinking…', 'Running maps…']);
    } finally {
      time.restore();
    }
  });

  it('shows the dots until the activity has loaded, which then takes exactly their place', async () => {
    let release = (): void => undefined;
    const held = new Promise<void>(resolve => { release = resolve; });
    const { element, send } = await ask({ loadActivity: async () => { await held; return import('../../src/live-chat-activity.js'); } });
    const message = all(element, '[data-turn]')[1]!;
    await send(tool('a', 'running', 'mail'));
    expect(['.working', '.status', '[part~="steps"]', '[part~="activity"]'].map(part => find(element, part) !== null)).to.deep.equal([true, false, false, false]);
    await send(tool('a', 'done', 'mail'));
    element.activity = 'line';
    await elementUpdated(element);
    const [height, width] = [message.offsetHeight, message.offsetWidth];
    release();
    await waitUntil(() => find(element, '[part~="activity"]') !== null, 'the activity shows');
    await elementUpdated(element);
    expect(find(element, '.working') === null).to.equal(true);
    expect(message.offsetHeight).to.be.closeTo(height, 1);
    expect(message.offsetWidth).to.be.closeTo(width, 1);
  });

  it('keeps the dots, the closed steps and the status line when the activity cannot load', async () => {
    const { element, send } = await ask({ loadActivity: async () => { throw new Error('offline'); } });
    await send(reasoning('First I look at the data.'), tool('a', 'done', 'mail'), tool('b', 'running', 'maps'));
    expect(['.working', '.status', '[part~="steps"]', '[part~="activity"]'].map(part => find(element, part) !== null)).to.deep.equal([true, true, true, false]);
    await send(tool('b', 'done', 'maps'), { type: 'text', text: 'Hi' }, doneEvent('Q', 'Hi'));
    expect(transcript(element)).to.deep.equal(['Q', 'Hi']);
    expect(find(element, '[part~="error"]') === null).to.equal(true);
    // The next question tries again.
    Object.assign(element, { loadActivity: () => import('../../src/live-chat-activity.js') });
    await submit(element, 'Q2');
    await waitUntil(() => find(element, '[part~="activity"]') !== null, 'the activity shows');
  });

  it('asks for approval instead of claiming that the tool runs', async () => {
    const { element, send } = await ask();
    await send(tool('a', 'running', 'publish'), { type: 'approval-request', callId: 'a', name: 'publish', args: {} });
    expect(shown(element, '[part~="activity-label"]')).to.equal('Allow publish to run?');
    expect(rows(element)).to.deep.equal(['asking publish']);
    await send({ type: 'approval-decision', callId: 'a', approved: true });
    expect(shown(element, '[part~="activity-label"]')).to.equal('Running publish…');
  });

  for (const first of ['a', 'b']) {
    it(`names the request that the approval bar shows while several wait (${first} is decided first)`, async () => {
      const { element, send } = await ask();
      const asks = (id: string): LiveWireEvent => ({ type: 'approval-request', callId: id, name: `tool-${id}`, args: {} });
      await send(tool('a', 'running', 'tool-a'), tool('b', 'running', 'tool-b'), asks('a'), asks('b'));
      expect(shown(element, '[part~="activity-label"]')).to.equal('Allow tool-a to run?');
      expect(rows(element)).to.deep.equal(['asking tool-a', 'asking tool-b']);
      const other = first === 'a' ? 'b' : 'a';
      await send({ type: 'approval-decision', callId: first, approved: false }, tool(first, 'error', `tool-${first}`, 5));
      expect(shown(element, '[part~="activity-label"]')).to.equal(`Allow tool-${other} to run?`);
      expect(rows(element)).to.have.members([`error tool-${first}Failed`, `asking tool-${other}`]);
      element.stop();
      await settle(4);
      expect(find(element, '[part~="activity"]') === null).to.equal(true);
      await submit(element, 'Q2');
      await waitUntil(() => shown(element, '[part~="activity-label"]') === 'Thinking…', 'the next question starts afresh');
    });
  }

  it('loads its module only once there is something to show, and a wait without it is heard all the same', async () => {
    let loads = 0;
    const loadActivity = async (): Promise<unknown> => { loads += 1; return import('../../src/live-chat-activity.js'); };
    const before = sinkTexts().length;
    for (const activity of ['none', 'dots'] as const) {
      loads = 0;
      const { element, send } = await ask({ activity, loadActivity });
      await send(tool('a', 'done', 'mail', 5));
      expect(loads, activity).to.equal(0);
      await send(reasoning('Look it up\n'), { type: 'text', text: 'Hi' });
      expect(loads, activity).to.equal(1);
      await waitUntil(() => shown(element, '[part~="reasoning"]') === 'Look it up', 'the reasoning shows');
      if (activity === 'none') expect(sinkTexts().slice(before)).to.deep.equal(['Working…']);
      element.remove();
    }
  });

  it('makes no display for an element that has left the page, and makes it when it is back', async () => {
    let release = (): void => undefined;
    const held = new Promise<void>(resolve => { release = resolve; });
    const { element } = await ask({ loadActivity: async () => { await held; return import('../../src/live-chat-activity.js'); } });
    const parent = element.parentElement!;
    const added: unknown[] = [];
    const add = element.addController.bind(element);
    element.addController = controller => { added.push(controller); add(controller); };
    element.remove();
    release();
    await settle(4);
    expect(added.length).to.equal(0);
    parent.append(element);
    await submit(element, 'Q2');
    await waitUntil(() => find(element, '[part~="activity"]') !== null, 'the activity shows');
    expect(added.length).to.be.greaterThan(0);
  });

  it('counts on, and leaves nothing behind, when its part of the page moves', async () => {
    const time = clock();
    const add = document.addEventListener;
    const remove = document.removeEventListener;
    let listening = 0;
    document.addEventListener = ((...args: Parameters<typeof add>) => { if (args[0] === 'visibilitychange') listening += 1; add.apply(document, args); }) as typeof add;
    document.removeEventListener = ((...args: Parameters<typeof remove>) => { if (args[0] === 'visibilitychange') listening -= 1; remove.apply(document, args); }) as typeof remove;
    try {
      const { element } = await ask();
      await waitUntil(() => find(element, '[part~="activity-time"]') !== null, 'the time has its place');
      const during = listening;
      time.forward(5000);
      const parent = element.parentElement!;
      element.remove();
      expect(listening).to.be.lessThan(during);
      // Back before the next render: the block is still there and counts.
      parent.append(element);
      expect(listening).to.equal(during);
      expect(shown(element, '[part~="activity-time"]')).to.match(/^[56]s$/u);
      element.remove();
      expect(listening).to.be.lessThan(during);
    } finally {
      document.addEventListener = add;
      document.removeEventListener = remove;
      time.restore();
    }
  });

  describe('the window of steps', () => {
    it('stops growing at its rows, and is a tab stop only while it scrolls', async () => {
      const { element, send } = await ask();
      await send(...manySteps(2));
      const two = list(element).offsetHeight;
      expect(list(element).hasAttribute('tabindex')).to.equal(false);
      await send(...manySteps(2, 2));
      const four = list(element).offsetHeight;
      expect(four).to.be.closeTo(two * 2, 1);
      await send(...manySteps(26, 4));
      expect(list(element).offsetHeight).to.be.closeTo(four, 1);
      expect(all(element, '[part~="activity-step"]').length).to.equal(30);
      expect(list(element).tabIndex).to.equal(0);
      expect([list(element).hasAttribute('data-above'), list(element).hasAttribute('data-below')]).to.deep.equal([true, false]);
      element.activityRows = 2;
      await elementUpdated(element);
      expect(list(element).offsetHeight).to.be.closeTo(two, 1);
      await accessible(element);
    });

    it('shows the newest step inside the window at once, readable from the first moment of its entry', async () => {
      const { element, send } = await ask();
      for (let index = 0; index < 12; index += 1) {
        await send(tool(`t${index}`, 'running'));
        const row = all(element, '[part~="activity-step"]').at(-1)!;
        expect(row.textContent?.trim()).to.equal(`t${index}`);
        const [inner, outer] = [row.getBoundingClientRect(), list(element).getBoundingClientRect()];
        expect(inner.top, `top of ${index}`).to.be.at.least(outer.top - 1);
        expect(inner.bottom, `bottom of ${index}`).to.be.at.most(outer.bottom + 1);
        for (const animation of row.getAnimations()) animation.currentTime = 0;
        expect(Number(getComputedStyle(row).opacity)).to.be.at.least(0.6);
      }
    });

    it('holds the place of a reader who scrolled up, also when the oldest steps leave, and follows again at the end', async () => {
      const { element, send } = await ask();
      await send(...manySteps(30));
      const steps = list(element);
      const atEnd = (): boolean => steps.scrollHeight - steps.scrollTop - steps.clientHeight <= 1;
      expect(atEnd()).to.equal(true);
      steps.scrollTop = steps.scrollHeight / 2;
      await frame();
      const row = all(element, '[part~="activity-step"]').find(item => item.offsetTop >= steps.scrollTop)!;
      const place = row.offsetTop - steps.scrollTop;
      await send(...manySteps(10, 30));
      await frame();
      expect(row.isConnected).to.equal(true);
      expect(row.offsetTop - steps.scrollTop).to.be.closeTo(place, 1);
      steps.scrollTop = steps.scrollHeight;
      await frame();
      await send(...manySteps(1, 40));
      expect(atEnd()).to.equal(true);
      await send({ type: 'text', text: 'Hi' });
      expect(shown(element, '[part~="steps"] [data-omitted]')).to.equal('+9');
    });

    for (const place of ['a second turn', 'reasoning above the list']) {
      it(`holds the row at the top for a reader near the end, with ${place}`, async () => {
        const { element, send } = await ask();
        if (place === 'a second turn') {
          await send(tool('first', 'done', 'mail', 5), { type: 'text', text: 'Hi' }, doneEvent('Q', 'Hi'));
          await submit(element, 'Q2');
        } else await send(reasoning('First I look at the data. '.repeat(20)));
        await send(...manySteps(32));
        const steps = list(element);
        steps.scrollTop = steps.scrollHeight - steps.clientHeight - 30;
        await frame();
        const top = (): number => steps.getBoundingClientRect().top;
        const row = all(element, '[part~="activity-step"]').find(item => item.getBoundingClientRect().bottom > top() + 1)!;
        const offset = row.getBoundingClientRect().top - top();
        await send(...manySteps(6, 32));
        await frame();
        expect(row.isConnected).to.equal(true);
        expect(row.getBoundingClientRect().top - top()).to.be.closeTo(offset, 1);
      });
    }

    it('passes the wheel on to the chat at its end', async () => {
      const { element, send } = await ask();
      await send(...manySteps(30));
      // Neither the list nor a listener on the way keeps the wheel from the chat.
      expect(getComputedStyle(list(element)).overscrollBehaviorY).to.equal('auto');
      const wheel = new WheelEvent('wheel', { deltaY: 200, cancelable: true, bubbles: true, composed: true });
      list(element).dispatchEvent(wheel);
      expect(wheel.defaultPrevented).to.equal(false);
    });

    it('hands keyboard focus to the closed list', async () => {
      const { element, send } = await ask();
      await send(...manySteps(10));
      list(element).focus();
      await send({ type: 'text', text: 'Hi' });
      await waitUntil(() => element.shadowRoot?.activeElement === find(element, '[part~="steps"]'), 'the closed list has focus');
    });

    for (const [from, ending, to] of [
      ['activity-steps', 'reply', 'steps'],
      ['activity-steps', 'stop', 'composer'],
      ['reasoning', 'reply', 'reasoning'],
      ['reasoning', 'hide', 'composer'],
      ['reasoning', 'stop', 'composer'],
    ] as const) {
      it(`leaves the focus of ${from} in its own turn: ${ending} leads to ${to}`, async () => {
        const { element, send } = await ask();
        await send(reasoning('Look. '.repeat(20)), tool('first', 'done', 'mail', 5), { type: 'text', text: 'Hi' }, doneEvent('Q', 'Hi'));
        await submit(element, 'Q2');
        await send(reasoning('Compare the years. '.repeat(60)), ...manySteps(10));
        const panel = find(element, '.activity [part~="reasoning"]')!;
        const body = panel.shadowRoot!.querySelector<HTMLElement>('[part~="body"]')!;
        await waitUntil(() => body.tabIndex === 0, 'the reasoning scrolls');
        await focusByKeyboard(from === 'reasoning' ? body : list(element));
        if (ending === 'hide') element.activityAfter = 'hide';
        if (ending === 'stop') element.stop();
        else await send({ type: 'text', text: 'Hi' });
        const own = to === 'composer' ? '[part~="composer"]' : `[data-turn="${all(element, '[data-turn]').at(-1)!.dataset['turn']}"] [part~="${to}"]`;
        await waitUntil(() => element.shadowRoot?.activeElement === find(element, own), `${to} has the focus`);
      });
    }

    it('keeps the focus on a list that no longer scrolls until it leaves', async () => {
      const { element, send } = await ask({ activityRows: 2 });
      await send(tool('a', 'done', 'mail', 5), tool('b', 'running', 'mail'), tool('c', 'running', 'maps'), { type: 'approval-request', callId: 'b', name: 'mail', args: {} });
      const steps = list(element);
      expect([steps.children.length, steps.tabIndex]).to.deep.equal([3, 0]);
      steps.focus();
      await send({ type: 'approval-decision', callId: 'b', approved: true });
      expect([steps.children.length, steps.getAttribute('tabindex')]).to.deep.equal([2, '-1']);
      expect(element.shadowRoot?.activeElement === steps).to.equal(true);
      steps.blur();
      expect(steps.hasAttribute('tabindex')).to.equal(false);
    });

    for (const dir of ['ltr', 'rtl']) {
      it(`keeps long names on one line in 320 pixels (${dir})`, async () => {
        const { element, send } = await ask({ toolLabel: () => 'An unusually long name of a tool that does not fit '.repeat(3) }, '320px', dir);
        await send(tool('a', 'done', 'a', 12_000), tool('b', 'running'));
        const block = find(element, '[part~="activity"]')!;
        expect(block.scrollWidth).to.be.at.most(block.clientWidth);
        const [first, second] = all(element, '[part~="activity-step"]');
        expect(first!.offsetHeight).to.equal(second!.offsetHeight);
        const time = first!.querySelector<HTMLElement>('.activity-ms')!.getBoundingClientRect();
        const line = first!.getBoundingClientRect();
        expect(dir === 'ltr' ? line.right - time.right : time.left - line.left).to.be.closeTo(0, 1);
      });

      it(`shows successful step summary as plain text without overflow in 320 pixels (${dir})`, async () => {
        const longSummary = '<b>24 rows</b> from analytics_warehouse_production_2026_q4_unbreakable_segment_0123456789';
        const { element, send } = await ask({ activityAfter: 'open', toolLabel: name => (name === 'query' ? 'SQL Query' : undefined) }, '320px', dir);
        await send(
          { type: 'tool', id: 'a', name: 'query', state: 'done', summary: longSummary, ms: 4000 },
          { type: 'tool', id: 'b', name: 'query', state: 'done', summary: 'second summary', ms: 1000 },
          { type: 'tool', id: 'c', name: 'plain', state: 'done', ms: 1000 },
          { type: 'tool', id: 'd', name: 'broken', state: 'error', summary: 'hidden error', ms: 1000 },
        );
        const block = find(element, '[part~="activity"]')!;
        expect(block.scrollWidth).to.be.at.most(block.clientWidth);
        const activityItems = all(element, '[part~="activity-step"]');
        expect(activityItems.length).to.equal(4);
        const firstActivitySummary = activityItems[0]!.querySelector<HTMLElement>('.activity-summary');
        expect(firstActivitySummary?.textContent).to.equal(longSummary);
        expect(firstActivitySummary?.querySelector('b')).to.equal(null);
        expect(activityItems[2]!.querySelector('.activity-summary')).to.equal(null);
        expect(activityItems[3]!.querySelector('.activity-summary')).to.equal(null);
        expect(activityItems[0]!.offsetHeight).to.equal(activityItems[2]!.offsetHeight);
        await accessible(element);

        await send({ type: 'text', text: 'Answer.' }, doneEvent('Q', 'Answer.'));
        const details = find(element, '[part~="steps"]')!;
        expect(details.scrollWidth).to.be.at.most(details.clientWidth + 1);
        const stepItems = all(element, '[part~="steps"] li');
        expect(stepItems.length).to.equal(4);
        const settledSummary = stepItems[0]!.querySelector<HTMLElement>('.step-summary');
        expect(settledSummary?.textContent).to.equal(longSummary);
        expect(settledSummary?.querySelector('b')).to.equal(null);
        expect(stepItems[2]!.querySelector('.step-summary')).to.equal(null);
        expect(stepItems[3]!.querySelector('.step-summary')).to.equal(null);
        await accessible(element);
      });
    }
  });

  describe('reasoning', () => {
    it('shows titles as the headline and the earlier ones below, as plain text', async () => {
      const { element, send } = await ask();
      await send(reasoning('Reading the <b>report</b>\n'));
      expect(shown(element, '[part~="activity-label"]')).to.equal('Reading the <b>report</b>');
      expect(find(element, '[part~="reasoning"]') === null).to.equal(true);
      await send(reasoning('Comparing the years\n'));
      expect(shown(element, '[part~="activity-label"]')).to.equal('Comparing the years');
      expect(shown(element, '[part~="reasoning"]')).to.equal('Reading the <b>report</b>');
      await send(tool('a', 'running', 'maps'));
      expect(shown(element, '[part~="activity-label"]')).to.equal('Running maps…');
    });

    it('keeps prose in its own few lines, bounded, and collapses it with the reply', async () => {
      const { element, send } = await ask();
      await send(reasoning('First I look '), reasoning(`at the data. ${'More words. '.repeat(400)}\n`));
      expect(shown(element, '[part~="activity-label"]')).to.equal('Thinking…');
      const panel = find(element, '[part~="reasoning"]') as HTMLElement & { expanded: boolean; updateComplete: Promise<unknown> };
      await panel.updateComplete;
      const line = Number.parseFloat(getComputedStyle(panel).lineHeight);
      expect(panel.offsetHeight).to.be.at.most(line * 3 + 2);
      element.activityReasoningLines = 1;
      await elementUpdated(element);
      expect(panel.offsetHeight).to.be.at.most(line + 2);
      await send(reasoning('x'.repeat(40_000)));
      expect(shown(element, '[part~="reasoning"]')!.length).to.be.at.most(32_768);
      await send({ type: 'text', text: 'Hi' });
      const kept = find(element, '[part~="reasoning"]') as typeof panel;
      await kept.updateComplete;
      expect(kept.expanded).to.equal(false);
      // The wait also held tools: no time stands beside it that could be read as all of it.
      expect(kept.shadowRoot!.querySelector('[part="duration"]') === null).to.equal(true);
      await accessible(element);
      element.activityReasoningLines = 0;
      await elementUpdated(element);
      expect(find(element, '[part~="reasoning"]') === null).to.equal(true);
    });
  });

  it('changes its look during a turn', async () => {
    const { element, send } = await ask();
    await send(tool('a', 'done', 'mail', 5), tool('b', 'running', 'maps'));
    const looks = (): (string | undefined)[] => ['[part~="activity-label"]', '[part~="activity-steps"]', '.status', '.working', '[part~="steps"]'].filter(selector => find(element, selector));
    const expected: Record<string, string[]> = {
      line: ['[part~="activity-label"]'],
      dots: ['.status', '.working', '[part~="steps"]'],
      none: [],
      steps: ['[part~="activity-label"]', '[part~="activity-steps"]'],
    };
    for (const [activity, parts] of Object.entries(expected)) {
      element.setAttribute('activity', activity);
      await elementUpdated(element);
      expect(looks(), activity).to.deep.equal(parts);
    }
    element.withoutActivityTime = true;
    element.toolLabel = name => (name === 'maps' ? null : undefined);
    await elementUpdated(element);
    expect(find(element, '[part~="activity-time"]') === null).to.equal(true);
    expect(rows(element)).to.deep.equal(['done mail']);
    // Something runs, but the host does not want it named.
    expect(shown(element, '[part~="activity-label"]')).to.equal('Working…');
    await send(tool('b', 'done', 'maps', 5), { type: 'text', text: 'Hi' });
    for (const [after, open] of [['open', true], ['hide', undefined], ['collapse', false]] as const) {
      element.activityAfter = after;
      await elementUpdated(element);
      const steps = find(element, '[part~="steps"]') as (HTMLElement & { open: boolean }) | null;
      expect(steps?.open, after).to.equal(open);
    }
    expect(all(element, '[part~="steps"] .step-name').map(name => name.textContent)).to.deep.equal(['mail']);
  });

  it('keeps the default for a blank, wrong or removed attribute and limits the rest', async () => {
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat activity="loud" activity-after="" activity-rows="" activity-reasoning-lines="x"></lr-live-chat>`);
    expect([element.activity, element.activityAfter, element.activityRows, element.activityReasoningLines]).to.deep.equal(['steps', 'collapse', 4, 3]);
    element.setAttribute('activity-rows', '7');
    element.setAttribute('activity-reasoning-lines', '0');
    expect([element.activityRows, element.activityReasoningLines]).to.deep.equal([7, 0]);
    element.removeAttribute('activity-rows');
    expect(element.activityRows).to.equal(4);
  });

  it('stays visible in forced colors', async function () {
    if (!(await enterForcedColors())) return this.skip();
    try {
      const { element, send } = await ask();
      await send(...manySteps(6), tool('x', 'running'));
      expect(getComputedStyle(find(element, '[part~="activity-label"]')!).maskImage).to.equal('none');
      expect(getComputedStyle(list(element)).maskImage).to.equal('none');
    } finally {
      await setForcedColors('none');
    }
  });
});
