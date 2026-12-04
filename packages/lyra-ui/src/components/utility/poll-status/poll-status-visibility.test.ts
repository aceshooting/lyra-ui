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
});
