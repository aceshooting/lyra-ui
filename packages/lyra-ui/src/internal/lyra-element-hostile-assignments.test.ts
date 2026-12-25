import { expect, fixture, html } from '@open-wc/testing';
import '../components/lr-spinner.js';
import type { LyraSpinner } from '../components/lr-spinner.js';

describe('LyraElement host assignments', () => {
  it('treats a class that only contains a scheme name as an ordinary class', async () => {
    const spinner = await fixture<LyraSpinner>(html`<lr-spinner></lr-spinner>`);
    const accent = (): string => getComputedStyle(spinner).getPropertyValue('--lr-color-surface');
    const before = accent();
    spinner.className = 'highlight darkroom';
    expect(accent()).to.equal(before);
    expect(spinner.className).to.equal('highlight darkroom');
  });

  it('falls back to the default messages when the assigned record cannot be read', async () => {
    const spinner = await fixture<LyraSpinner>(html`<lr-spinner .strings=${{ loading: 'Working' }}></lr-spinner>`);
    const hostile = new Proxy({}, {
      ownKeys() { throw new Error('unreadable'); },
      getPrototypeOf() { throw new Error('unreadable'); },
    });
    spinner.strings = hostile;
    expect(Object.keys(spinner.strings)).to.deep.equal([]);
    await spinner.updateComplete;
    expect(spinner.shadowRoot!.textContent).to.not.include('Working');
  });
});
