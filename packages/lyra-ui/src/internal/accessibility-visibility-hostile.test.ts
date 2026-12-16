import { expect, fixture, html } from '@open-wc/testing';
import { composedAccessibilityText, isHostLayoutRendered } from './accessibility-visibility.js';

describe('accessibility text from hostile input', () => {
  it('treats a host whose rendering cannot be checked as rendered', async () => {
    const host = await fixture<HTMLElement>(html`<div hidden></div>`);
    expect(isHostLayoutRendered(host)).to.equal(false);
    Object.defineProperty(host, 'checkVisibility', { configurable: true, value: () => { throw new Error('unavailable'); } });
    expect(isHostLayoutRendered(host)).to.equal(true);
    Object.defineProperty(host, 'checkVisibility', { configurable: true, value: undefined });
    expect(isHostLayoutRendered(host)).to.equal(true);
  });

  it('skips list entries that are not nodes', async () => {
    const text = await fixture<HTMLElement>(html`<span>Readable</span>`);
    const unreadable = new Proxy({}, { get() { throw new Error('opaque'); } });
    expect(composedAccessibilityText([null, 7, 'text', {}, unreadable, text] as unknown as Node[])).to.equal('Readable');
  });
});
