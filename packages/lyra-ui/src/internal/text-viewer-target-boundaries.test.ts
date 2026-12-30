import { aTimeout, expect, fixture, waitUntil } from '@open-wc/testing';
import { html, type PropertyValues } from 'lit';
import { expectDevWarning } from '../../test/expected-dev-warnings.js';
import { LyraElement } from './lyra-element.js';
import { defineElement, tag } from './prefix.js';
import { TextViewerTarget, type LyraTextViewerTargetEventMap } from './text-viewer-target.js';

class BoundaryTextBase extends LyraElement<LyraTextViewerTargetEventMap> {}
class BoundaryTextViewer extends TextViewerTarget(BoundaryTextBase) {
  text = 'Two fox';
  renders = 0;
  override render() {
    // A viewer that never settles would hang the page, so it leaves instead.
    if (++this.renders > 200) this.remove();
    return html`<div part="body"><p>One fox</p><p>${this.text}</p></div>`;
  }
}
defineElement('text-viewer-boundary', BoundaryTextViewer);
const create = (): BoundaryTextViewer => document.createElement(tag('text-viewer-boundary')) as BoundaryTextViewer;

describe('TextViewerTarget boundaries', () => {
  it('reports no matches when scrolling to the first one removes the viewer', async () => {
    const el = await fixture<BoundaryTextViewer>(create());
    let scrolls = 0;
    for (const paragraph of el.shadowRoot!.querySelectorAll('p')) paragraph.scrollIntoView = () => { scrolls++; el.remove(); };
    el.shadowRoot!.querySelector('[part="body"]')!.scrollIntoView = () => { scrolls++; el.remove(); };
    const count = await el.search('fox');
    expect([count, el.isConnected, scrolls]).to.deep.equal([0, false, 1]);
  });

  it('settles a search and follows rendered changes and document moves without MutationObserver', async () => {
    const frames = [await fixture<HTMLIFrameElement>(html`<iframe></iframe>`), await fixture<HTMLIFrameElement>(html`<iframe></iframe>`)];
    for (const frame of frames) Object.defineProperty(frame.contentWindow!, 'MutationObserver', { configurable: true, value: undefined });
    const el = create();
    const counts: number[] = [];
    el.addEventListener('lr-search-change', event => counts.push(event.detail.matchCount));
    const settled = async (): Promise<void> => {
      for (let turn = 0; turn < 10; turn++) await new Promise<void>(resolve => { setTimeout(resolve); });
      expect(el.renders).to.be.lessThan(30);
    };
    frames[0]!.contentDocument!.body.append(el);
    try {
      await el.updateComplete;
      expect(await el.search('fox')).to.equal(2);
      await settled();
      el.text = 'A fox and a fox';
      el.requestUpdate();
      await waitUntil(() => counts.at(-1) === 3, 'the replaced text is searched again');
      await settled();
      frames[1]!.contentDocument!.body.append(el);
      await settled();
      expect(await el.searchNext()).to.equal(true);
      expect(counts.at(-1)).to.equal(3);
    } finally {
      el.remove();
    }
  });

  it('does not repaint a search cleared while the viewer is detached', async () => {
    const el = await fixture<BoundaryTextViewer>(create());
    const parent = el.parentNode!;
    expect(await el.search('fox')).to.equal(2);
    el.remove();
    const reported: number[] = [];
    el.addEventListener('lr-search-change', event => reported.push(event.detail.matchCount));
    el.clearSearch();
    parent.append(el);
    await el.updateComplete;
    expect(reported).to.deep.equal([0]);
    expect(await el.searchNext()).to.equal(false);
  });

  it('settles a search in a viewer that always asks for another update, and lets a newer one win', async () => {
    expectDevWarning('change-in-update');
    class RestlessTextViewer extends BoundaryTextViewer {
      restless = true;
      protected override async scheduleUpdate(): Promise<void> {
        await new Promise(requestAnimationFrame);
        await super.scheduleUpdate();
      }
      protected override updated(changed: PropertyValues): void {
        super.updated(changed);
        if (this.restless) this.requestUpdate();
      }
    }
    defineElement('text-viewer-restless', RestlessTextViewer);
    const el = document.createElement(tag('text-viewer-restless')) as RestlessTextViewer;
    (await fixture(html`<div></div>`)).append(el);
    await el.updateComplete;
    const queries: string[] = [];
    el.addEventListener('lr-search-change', event => queries.push(event.detail.query));
    // wait-reason: only the upper limit that turns a search without an end into a failure
    const within = (work: Promise<number>): Promise<number | 'waits'> =>
      Promise.race([work, aTimeout(1000).then(() => 'waits' as const)]);
    try {
      const older = within(el.search('one'));
      expect([await within(el.search('fox')), await older]).to.deep.equal([2, 0]);
      expect(queries).to.deep.equal(['fox']);
    } finally {
      el.restless = false;
    }
  });
});
