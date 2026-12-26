import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LitElement } from 'lit';
import { ANNOUNCEMENT_SINK_ATTRIBUTE, AnnouncementSinkController } from './announcer.js';
import { LazyPartFailures } from './lazy-part-failures.js';
import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';
import { tag } from './prefix.js';

const childName = `lazy-part-${Math.random().toString(36).slice(2)}`;
let attempts = 0;
const loaders = {
  [childName]: () => {
    attempts += 1;
    if (attempts <= 2) return Promise.reject(new Error('chunk failed'));
    customElements.define(tag(childName), class extends HTMLElement {});
    return Promise.resolve();
  },
};

class LazyPartHost extends LitElement {
  readonly #announcements = new AnnouncementSinkController(this);
  readonly failures = new LazyPartFailures(this, () => this.#announcements, () => 'Part missing');
  override render() { return html`<div id="child"></div>${this.failures.render()}`; }
  protected override updated(): void {
    const slot = this.renderRoot.querySelector('#child')!;
    if (!slot.firstChild) slot.append(document.createElement(tag(childName)));
    this.failures.children(loaders);
  }
}
customElements.define('lazy-part-failures-host', LazyPartHost);

const region = (): Element | null => document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`);
const error = (host: LazyPartHost): string | undefined => host.shadowRoot!.querySelector('[part="error"]')?.textContent ?? undefined;

describe('LazyPartFailures', () => {
  it('shows and announces a failure once, does not loop, and clears it when a later update succeeds', async () => {
    let host!: LazyPartHost;
    await captureConsoleWarnings(async () => {
      host = await fixture<LazyPartHost>(html`<lazy-part-failures-host></lazy-part-failures-host>`);
      await waitUntil(() => attempts === 2 && error(host) !== undefined, 'the failure is shown');
    });
    expect(error(host)).to.equal('Part missing');
    expect(region()!.textContent, 'the region exists before its text').to.equal('');
    await waitUntil(() => region()!.textContent !== '', 'the failure is announced');
    expect(region()!.textContent).to.equal('Part missing');
    expect(attempts, 'a failure does not schedule attempts of its own').to.equal(2);

    host.requestUpdate();
    await waitUntil(() => error(host) === undefined, 'the next update loads the part');
    expect(attempts).to.equal(3);
  });

  it('announces a repeated failure only for a requested attempt, and nothing once it is resolved', async () => {
    const spoken: string[] = [];
    const host = await fixture<LazyPartHost>(html`<lazy-part-failures-host></lazy-part-failures-host>`);
    const failures = new LazyPartFailures(host, () => ({
      current: () => undefined,
      announceAssertive: (text) => { spoken.push(text); return true; },
    }), () => 'Gone');
    failures.settle('a', false);
    failures.settle('a', false);
    failures.settle('a', false, true);
    failures.settle('b', false);
    failures.settle('b', true);
    await waitUntil(() => spoken.length >= 2);
    expect(spoken).to.deep.equal(['Gone', 'Gone']);
  });
});
