// Never import the hydration entry here: this is a page whose bundle upgrades server-rendered
// declarative shadow DOM without Lit's hydrate support.
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';

const DAY_MS = 86_400_000;
const dayNumber = (iso: string) => Date.parse(iso) / DAY_MS;

it('replaces the days a server rendered with the browser’s own period', async () => {
  const container = await fixture<HTMLDivElement>(html`<div></div>`);
  // One server week that contains the server's today, and one that does not.
  const markup = (today: boolean) => `<lr-scheduler time-zone="UTC" first-day-of-week="mon"><template shadowrootmode="open">${
    Array.from({ length: 7 }, (_, index) => {
      const day = dayNumber('2020-03-09') + index;
      return `<button part="day-header${today && index === 2 ? ' day-header-today' : ''}" data-day="${day}"></button>`;
    }).join('')}</template></lr-scheduler>`;
  container.setHTMLUnsafe(markup(true) + markup(false));
  const schedulers = [...container.querySelectorAll('lr-scheduler')];
  expect(schedulers.map(el => el.shadowRoot!.querySelectorAll('[data-day]').length)).to.deep.equal([7, 7]);
  await captureDevWarnings(async () => {
    await import('../../lr-scheduler.js');
    await Promise.all(schedulers.map(el => el.updateComplete));
  }, ['lyra-hydration:']);
  for (const el of schedulers) {
    const headers = () => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="day-header"]')];
    const today = () => headers().find(header => header.getAttribute('aria-current') === 'date')?.dataset['day'];
    await waitUntil(() => Math.abs(Number(today() ?? 0) - Date.now() / DAY_MS) < 2, 'the browser’s today replaces the server’s');
    expect(headers()).to.have.length(7);
  }
});
