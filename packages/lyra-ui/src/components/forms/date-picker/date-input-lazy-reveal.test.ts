import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-date-input.js';
import type { LyraDateInput } from './date-input.class.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { oncePerPage } from '../../../../test/once-per-page.js';

// Its own file: lr-date-picker registers once per page, and here it must be missing at first.
describe('lr-date-input deferred calendar reveal', () => {
  it('waits to reveal the calendar popup until lr-date-picker is defined, and cancels if closed or disconnected first', async function () {
    oncePerPage(this);
    let release!: () => void;
    let requests = 0;
    const held = new Promise<void>((resolve) => { release = resolve; });
    defineLazyChildren('date-input', {
      'date-picker': () => {
        requests += 1;
        return held.then(() => import('../../lr-date-picker.js'));
      },
    });
    expect(customElements.get('lr-date-picker') === undefined, 'lr-date-picker starts undefined').to.equal(true);

    const el = await fixture<LyraDateInput>(html`<lr-date-input label="Start" value="2026-03-02"></lr-date-input>`);
    const popup = (): HTMLElement | null => el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]');
    const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="expand-button"]')!;

    let afterShows = 0;
    el.addEventListener('lr-after-show', () => { afterShows += 1; });

    // Cancel path: opening while pending keeps the popup concealed; hiding before the chunk arrives prevents reveal.
    trigger.click();
    await waitUntil(() => requests === 1, 'calendar import requested');
    // wait-reason: confirm the popup does not become visible on a subsequent frame while the chunk is still pending.
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(popup()!.hidden, 'popup remains hidden while lr-date-picker is pending').to.equal(true);
    expect(getComputedStyle(popup()!).visibility, 'popup stays invisible while pending').to.not.equal('visible');
    expect(el.shadowRoot!.querySelector('lr-date-picker:not(:defined)') === null, 'no undefined calendar mounted in popup').to.equal(true);
    expect(afterShows, 'lr-after-show waits for lr-date-picker').to.equal(0);

    await el.hide();

    // Disconnect while pending: removing and re-attaching cancels the in-flight open cleanly.
    const parent = el.parentElement!;
    void el.show();
    el.remove();
    expect(el.open, 'disconnect closes pending open').to.equal(false);
    parent.append(el);
    await el.updateComplete;

    // Fresh open request while the same import is still in flight.
    const opening = el.show();
    // wait-reason: confirm the popup stays hidden until the deferred import resolves.
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(popup()!.hidden, 'popup stays hidden until lr-date-picker resolves').to.equal(true);
    expect(afterShows, 'lr-after-show still waits while pending').to.equal(0);

    release();
    await opening;
    await el.updateComplete;
    expect(el.open, 'opens once lr-date-picker is defined').to.equal(true);
    expect(popup()!.hidden, 'popup unhides once lr-date-picker is defined').to.equal(false);
    expect(afterShows, 'lr-after-show fires once calendar is ready and positioned').to.equal(1);
    const picker = el.shadowRoot!.querySelector<HTMLElement>('[part="date-picker"]')!;
    expect(picker !== null && picker.matches(':defined'), 'mounted lr-date-picker is already defined').to.equal(true);
    await waitUntil(() => getComputedStyle(popup()!).visibility === 'visible', 'popup becomes visible');
  });
});
