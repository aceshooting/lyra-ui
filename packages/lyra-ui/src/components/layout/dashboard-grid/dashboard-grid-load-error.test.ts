import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import '../../lr-dashboard-grid.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import type { LyraDashboardGrid } from './dashboard-grid.class.js';

// Its own file: the widgets register once per page and must be missing at first.
it('says that default cells could not be loaded, until they are', async () => {
  let online = false;
  const offline = () => Promise.reject(new Error('offline'));
  defineLazyChildren('dashboard-grid', {
    widget: () => online ? import('../../lr-widget.js') : offline(),
    'widget-renderer': () => online ? import('../../lr-widget-renderer.js') : offline(),
  });
  const layout = [{ cellId: 'a', x: 0, y: 0, w: 1, h: 1, label: 'Users', widget: { type: 'stat', props: { label: 'Users', value: '12' } } }];
  await captureDevWarnings(async () => {
    const el = await fixture<LyraDashboardGrid>(html`<lr-dashboard-grid .layout=${layout}></lr-dashboard-grid>`);
    const notice = () => el.shadowRoot!.querySelector('[part="load-error"]')?.textContent;
    await waitUntil(() => notice() !== undefined, 'the notice');
    await waitUntil(() => sinkTexts('assertive').includes(notice()!), 'the announcement');
    online = true;
    el.layout = [...layout];
    // The first settles both loads, the second the update that takes the notice away.
    await el.updateComplete;
    await el.updateComplete;
    expect(notice()).to.equal(undefined);
    for (const name of ['lr-widget', 'lr-widget-renderer']) expect(el.querySelector(name)!.matches(':defined'), name).to.equal(true);
  });
});
