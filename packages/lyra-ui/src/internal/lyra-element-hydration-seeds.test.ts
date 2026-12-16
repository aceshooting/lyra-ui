import { expect, waitUntil } from '@open-wc/testing';
import { html, type PropertyValues } from 'lit';
import { LyraElement } from './lyra-element.js';
import { defineElement, tag } from './prefix.js';

class HydrationSeedProbe extends LyraElement {
  ran: string[] = [];
  seeds: ReadonlyArray<readonly [string, (() => void)?]> = [['only']];
  onRender?: () => void;
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    for (const [name, run] of this.seeds) this.seedFirstRenderState(() => { this.ran.push(name); run?.(); });
  }
  override render() { this.onRender?.(); return html`<span>${this.renderSlotPresence(false) ? 'server' : 'browser'}</span>`; }
}
defineElement('hydration-seed-probe', HydrationSeedProbe);

/** A shadow root that exists before the first connection is what a server-rendered element has. */
function serverRendered(): HydrationSeedProbe {
  const el = document.createElement(tag('hydration-seed-probe')) as HydrationSeedProbe;
  el.attachShadow({ mode: 'open' });
  return el;
}
const text = (el: HydrationSeedProbe): string => el.shadowRoot!.querySelector('span')!.textContent!;

describe('seeds deferred past a hydrating first render', () => {
  it('reports a throwing seed and still runs the next one and the corrective render', async () => {
    const original = window.reportError;
    const reported: unknown[] = [];
    window.reportError = error => { reported.push(error); };
    const failure = new Error('seed failure');
    const el = serverRendered();
    try {
      el.seeds = [['first', () => { throw failure; }], ['second']];
      document.body.append(el);
      await waitUntil(() => el.ran.length === 2);
      await waitUntil(() => text(el) === 'browser');
      expect(el.ran).to.deep.equal(['first', 'second']);
      expect(reported.length === 1 && reported[0] === failure).to.equal(true);
    } finally {
      el.remove();
      window.reportError = original;
    }
  });

  it('holds the seeds of an element removed before its first render until it returns', async () => {
    const el = serverRendered();
    document.body.append(el);
    el.remove();
    await el.updateComplete;
    await new Promise<void>(resolve => { setTimeout(resolve); });
    expect(el.ran).to.deep.equal([]);
    document.body.append(el);
    try {
      await waitUntil(() => el.ran.length === 1, 'the seed runs after the reconnect');
      await waitUntil(() => text(el) === 'browser');
    } finally {
      el.remove();
    }
  });

  it('corrects an element that hydrates in a document without a window', async () => {
    const el = serverRendered();
    const inert = document.implementation.createHTMLDocument('inert');
    inert.body.append(el);
    try {
      await waitUntil(() => el.ran.length === 1);
      await waitUntil(() => text(el) === 'browser');
    } finally {
      el.remove();
    }
  });

  it('rejects its first update without running seeds when rendering removes the element and fails', async () => {
    const el = serverRendered();
    el.onRender = () => { el.remove(); throw new Error('render failure'); };
    const outcome = el.updateComplete.then(() => 'resolved', (error: Error) => error.message);
    document.body.append(el);
    expect(await outcome).to.equal('render failure');
    await new Promise<void>(resolve => { setTimeout(resolve); });
    expect([el.ran.length, el.isConnected]).to.deep.equal([0, false]);
  });
});
