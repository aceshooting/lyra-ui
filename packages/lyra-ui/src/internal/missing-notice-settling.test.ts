import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LitElement } from 'lit';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from './announcer.js';
import { ensureLazyChildren, hasMissingLazyChildren } from './lazy-children.js';
import { announceLoadNotice } from './load-notice.js';
import { tag } from './prefix.js';
import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';
import { sinkTexts } from '../../test/announcements.js';

const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });
const regions = (): number => document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`).length;
const spoken = (): number => sinkTexts('assertive').filter((text) => text === 'Part missing').length;

describe('a missing part between its failure and the message', () => {
  // First: a message that was said keeps the region for its own lifetime.
  it('leaves no empty region behind when the part is not missing any more', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    let missing = true;
    void announceLoadNotice(host, () => 'Gone', () => missing);
    await waitUntil(() => regions() === 1, 'the region');
    missing = false;
    await waitUntil(() => regions() === 0, 'the region goes', { timeout: 1000 });
    expect(sinkTexts('assertive')).to.deep.equal([]);
  });

  for (const notice of [true, false]) {
    it(`says it once when details open before it, ${notice ? 'with' : 'without'} a notice of the host`, async () => {
      const offline = (): Promise<never> => Promise.reject(new Error('offline'));
      const names = ['first', 'second'].map((name) => `settling-${name}-${notice}`) as [string, string];
      const loaders = { [names[0]]: offline, [names[1]]: offline };
      class Host extends LitElement {
        localize(): string { return 'Part missing'; }
        override render() {
          return html`<details><summary>More</summary><div id="first"></div></details><div id="second"></div>
            ${hasMissingLazyChildren(this) ? html`<p part="error">Part missing</p>` : null}`;
        }
        protected override firstUpdated(): void {
          this.renderRoot.querySelector('#first')!.append(document.createElement(tag(names[0])));
          this.renderRoot.querySelector('#second')!.append(document.createElement(tag(names[1])));
        }
        protected override updated(): void { ensureLazyChildren(this, loaders, notice); }
      }
      customElements.define(`settling-host-${notice}`, Host);
      const before = spoken();
      await captureConsoleWarnings(async () => {
        const host = document.createElement(`settling-host-${notice}`) as Host;
        (await fixture<HTMLDivElement>(html`<div></div>`)).append(host);
        await host.updateComplete;
        await pause(40);
        host.renderRoot.querySelector('details')!.open = true;
        expect(spoken(), 'not said yet').to.equal(before);
        await waitUntil(() => spoken() > before, 'the message');
        // wait-reason: a second message would come after another settling time.
        await pause(300);
        expect(spoken() - before).to.equal(1);
      });
    });
  }

  it('waits once for a child that is replaced again and again, and then says it once', async () => {
    const name = 'settling-replaced', message = 'Replaced part missing';
    const loaders = { [name]: (): Promise<never> => Promise.reject(new Error('offline')) };
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    Object.assign(host, { localize: () => message, requestUpdate: () => { /* Not needed here. */ } });
    const said = (): number => sinkTexts('assertive').filter((text) => text === message).length;
    const { setTimeout: original } = window;
    let waiting = 0, most = 0;
    window.setTimeout = ((run: () => void, delay?: number, ...args: unknown[]) => {
      if (delay !== 100) return original(run, delay, ...args);
      most = Math.max(most, ++waiting);
      return original(() => { waiting -= 1; run(); }, delay);
    }) as typeof window.setTimeout;
    try {
      await captureConsoleWarnings(async () => {
        for (let index = 0; index < 40; index += 1) {
          host.replaceChildren(document.createElement(tag(name)));
          ensureLazyChildren(host, loaders, false, host);
          await new Promise((resolve) => { original(resolve, 10); });
        }
        await waitUntil(() => said() === 1, 'the message');
        // wait-reason: a second message would come after another settling time.
        await new Promise((resolve) => { original(resolve, 300); });
      });
    } finally {
      window.setTimeout = original;
    }
    expect(most, 'announcements that wait at the same time').to.equal(1);
    expect(waiting, 'none is left').to.equal(0);
    expect(said()).to.equal(1);
  });
});
