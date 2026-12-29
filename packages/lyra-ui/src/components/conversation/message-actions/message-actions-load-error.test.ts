import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import '../../lr-message-actions.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import type { LyraMessageActions } from './message-actions.class.js';

// Its own file: the actions register once per page and must be missing at first.
it('says that an action could not be loaded, until it is', async () => {
  let online = false;
  defineLazyChildren('message-actions', {
    'copy-button': () => online ? import('../../lr-copy-button.js') : Promise.reject(new Error('offline')),
  });
  await captureDevWarnings(async () => {
    const el = await fixture<LyraMessageActions>(html`<lr-message-actions .controls=${['copy']} copy-text="Answer"></lr-message-actions>`);
    const notice = () => el.shadowRoot!.querySelector('[part="load-error"]')?.textContent;
    await waitUntil(() => notice() !== undefined, 'the notice');
    await waitUntil(() => sinkTexts('assertive').includes(notice()!), 'the announcement');
    online = true;
    el.requestUpdate();
    // The first settles the load, the second the update that takes the notice away.
    await el.updateComplete;
    await el.updateComplete;
    expect(notice()).to.equal(undefined);
    expect(el.shadowRoot!.querySelector('lr-copy-button')!.matches(':defined')).to.equal(true);
  });
});
