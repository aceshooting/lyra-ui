import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-poll-status.js';
import type { LyraPollStatus } from '../../lr-poll-status.js';

let state: 'visible' | 'hidden' = 'visible';
let original: PropertyDescriptor | undefined;

function setVisibility(next: 'visible' | 'hidden'): void {
  state = next;
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  state = 'visible';
  original = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
});
afterEach(() => {
  delete (document as unknown as Record<string, unknown>)['visibilityState'];
  if (original) Object.defineProperty(Document.prototype, 'visibilityState', original);
});

const countdown = (el: LyraPollStatus): string => el.shadowRoot!.querySelector('[part="countdown"]')!.textContent!.trim();

describe('lr-poll-status pause-when-hidden', () => {
  it('does not fire while the document is hidden, then polls immediately on return when overdue', async () => {
    const el = await fixture<LyraPollStatus>(html`<lr-poll-status pause-when-hidden></lr-poll-status>`);
    let due = 0;
    el.addEventListener('lr-poll-due', () => due++);
    setVisibility('hidden');
    el.nextInMs = 60;
    // wait-reason: asserting no lr-poll-due fires past the 60 ms deadline while the document is hidden
    await aTimeout(200);
    expect(due, 'no poll while hidden').to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('data-visibility-paused')).to.equal(true);
    expect(countdown(el)).to.equal('Paused');
    setVisibility('visible');
    await waitUntil(() => due === 1, 'overdue poll fires on return');
    expect(due).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('data-visibility-paused')).to.equal(false);
  });

  it('resumes the same deadline on return when it is not yet due', async () => {
    const el = await fixture<LyraPollStatus>(html`<lr-poll-status pause-when-hidden next-in-ms="600"></lr-poll-status>`);
    let due = 0;
    el.addEventListener('lr-poll-due', () => due++);
    setVisibility('hidden');
    await aTimeout(50);
    setVisibility('visible');
    expect(due).to.equal(0);
    await waitUntil(() => due === 1, 'resumed countdown still fires', { timeout: 2000 });
  });

  it('is inert without the attribute: polls while hidden as before', async () => {
    const el = await fixture<LyraPollStatus>(html`<lr-poll-status></lr-poll-status>`);
    let due = 0;
    el.addEventListener('lr-poll-due', () => due++);
    setVisibility('hidden');
    el.nextInMs = 40;
    await waitUntil(() => due === 1, 'polls while hidden');
    expect(el.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('data-visibility-paused')).to.equal(false);
  });

  it('leaves the user pause independent and stops listening once disconnected or disabled', async () => {
    const el = await fixture<LyraPollStatus>(html`<lr-poll-status pause-when-hidden next-in-ms="5000"></lr-poll-status>`);
    setVisibility('hidden');
    await el.updateComplete;
    expect(el.paused, 'hiding never flips the user pause').to.equal(false);
    el.pauseWhenHidden = false;
    await waitUntil(() => !el.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('data-visibility-paused'));
    expect(el.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('data-visibility-paused')).to.equal(false);
    el.remove();
    setVisibility('visible');
  });

  // Hydration can hold the first update back past a timer turn, before any deadline exists.
  for (const trigger of ['the tab becomes visible', 'the element moves to another document'] as const) {
    it(`does not poll before its first update when ${trigger}`, async () => {
      const moves = trigger !== 'the tab becomes visible';
      const host = await fixture<HTMLElement>(html`<div><iframe></iframe></div>`);
      if (!moves) setVisibility('hidden');
      const el = document.createElement('lr-poll-status') as LyraPollStatus;
      const updating = el as unknown as { scheduleUpdate(): unknown };
      const scheduleUpdate = updating.scheduleUpdate.bind(el);
      let release!: () => void;
      const held = new Promise<void>((resolve) => { release = resolve; });
      updating.scheduleUpdate = async () => { await held; await scheduleUpdate(); };
      let due = 0;
      el.addEventListener('lr-poll-due', () => due++);
      el.pauseWhenHidden = true;
      el.nextInMs = 60_000;
      host.append(el);
      if (moves) host.querySelector('iframe')!.contentDocument!.body.append(el);
      else setVisibility('visible');
      // wait-reason: asserting no overdue timer fires while the first update is held back
      await aTimeout(60);
      expect(due).to.equal(0);
      release();
      await el.updateComplete;
      expect(due).to.equal(0);
      await waitUntil(() => /^(1:00|0:59)$/.test(countdown(el)), 'the countdown starts with the first update');
      el.remove();
    });
  }
});

it('keeps counting down after a move that happens while another change is still rendering', async () => {
  const el = await fixture<LyraPollStatus>(html`<lr-poll-status next-in-ms="150"></lr-poll-status>`);
  const parent = el.parentElement!;
  let due = 0;
  el.addEventListener('lr-poll-due', () => due++);
  el.requestUpdate();
  el.remove();
  parent.append(el);
  await waitUntil(() => due === 1, 'the moved countdown never became due');
});
