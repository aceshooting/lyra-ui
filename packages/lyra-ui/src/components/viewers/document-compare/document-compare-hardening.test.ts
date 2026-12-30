import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-document-compare.js';
import type { LyraDocumentCompare } from '../../lr-document-compare.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';

type Pane = { scrollTop: number; scrollHeight: number; clientHeight: number };
type Seam = {
  withoutScrollSync<T>(jump: () => Promise<T>): Promise<T>;
  mirrorPaneScroll(source: 'old' | 'new'): void;
};

describe('lr-document-compare hardening', () => {
  it('keeps scroll sync suspended until every overlapping programmatic jump settles', async () => {
    const el = await fixture<LyraDocumentCompare>(html`<lr-document-compare view="side-by-side"></lr-document-compare>`);
    const oldPane: Pane = { scrollTop: 0, scrollHeight: 1000, clientHeight: 100 };
    const newPane: Pane = { scrollTop: 0, scrollHeight: 1000, clientHeight: 100 };
    Object.defineProperty(el, 'paneOldEl', { configurable: true, get: () => oldPane });
    Object.defineProperty(el, 'paneNewEl', { configurable: true, get: () => newPane });
    const seam = el as unknown as Seam;
    let finishFirst!: () => void;
    let finishSecond!: () => void;
    const first = seam.withoutScrollSync(() => new Promise<void>((resolve) => { finishFirst = resolve; }));
    const second = seam.withoutScrollSync(() => new Promise<void>((resolve) => { finishSecond = resolve; }));
    finishFirst();
    await first;
    // wait-reason: let the first jump's settle-release frames run while the second is still in flight.
    await aTimeout(100);
    oldPane.scrollTop = 450;
    seam.mirrorPaneScroll('old');
    expect(newPane.scrollTop).to.equal(0);
    finishSecond();
    await second;
    // wait-reason: the second jump's release frames must run before sync resumes; nothing to poll.
    await aTimeout(100);
    seam.mirrorPaneScroll('old');
    expect(newPane.scrollTop).to.equal(450);
  });

  it('does not throw when the other pane preview has not upgraded', async () => {
    const el = await fixture<LyraDocumentCompare>(html`<lr-document-compare view="side-by-side"
      .oldVersion=${{ id: 'a', name: 'Old', highlights: [{ id: 'h', anchor: { kind: 'region', rect: { x: 1, y: 1, width: 2, height: 2 } } }] }}
      .newVersion=${{ id: 'b', name: 'New' }}></lr-document-compare>`);
    await el.updateComplete;
    const unupgraded = document.createElement('lr-document-preview-not-defined');
    Object.defineProperty(el, 'previewNewEl', { configurable: true, get: () => unupgraded });
    const errors: unknown[] = [];
    const onError = (event: ErrorEvent): void => { errors.push(event.error); event.preventDefault(); };
    window.addEventListener('error', onError);
    try {
      const oldPreview = el.shadowRoot!.querySelector('[part="pane-old"] lr-document-preview')!;
      oldPreview.dispatchEvent(new CustomEvent('lr-highlight-activate', { detail: { highlightId: 'h' }, bubbles: true, composed: true }));
      const found = await el.scrollToAnchor('h');
      expect(typeof found).to.equal('boolean');
    } finally {
      window.removeEventListener('error', onError);
    }
    expect(errors).to.deep.equal([]);
  });

  it('forwards strings overrides to the diff view and both preview panes', async () => {
    const strings = { anchorNotFound: 'Nowhere' };
    const el = await fixture<LyraDocumentCompare>(html`<lr-document-compare .strings=${strings}
      .oldVersion=${{ id: 'a', name: 'Old', text: 'a' }} .newVersion=${{ id: 'b', name: 'New', text: 'b' }}></lr-document-compare>`);
    const diff = el.shadowRoot!.querySelector('lr-diff-view') as HTMLElement & { strings: Record<string, unknown> };
    expect(diff.strings['anchorNotFound']).to.equal('Nowhere');
    el.view = 'side-by-side';
    await el.updateComplete;
    const previews = [...el.shadowRoot!.querySelectorAll('lr-document-preview')] as Array<HTMLElement & { strings: Record<string, unknown> }>;
    expect(previews.length).to.equal(2);
    expect(previews.map((preview) => preview.strings['anchorNotFound'])).to.deep.equal(['Nowhere', 'Nowhere']);
  });

  it('does not forward a queued search to a replacement diff', async () => {
    const el = await fixture<LyraDocumentCompare>(html`<lr-document-compare view="side-by-side"
      .newVersion=${{ id: 'a', name: 'A', text: 'first' }}></lr-document-compare>`);
    const queries: string[] = [];
    el.addEventListener('lr-search-change', event => queries.push(event.detail.query));
    const panes = el.search('first');
    el.view = 'diff';
    expect(await panes).to.equal(0);
    const previous = el.search('second');
    el.newVersion = { id: 'b', name: 'B', text: 'second' };
    expect(await previous).to.equal(0);
    expect(queries).to.deep.equal([]);
    el.oldVersion = { id: 'c', name: 'C', text: 'third' };
    expect(await el.search('third')).to.equal(1);
    expect(queries).to.deep.equal(['third']);
  });

  it('treats a non-string search query as an empty search', async () => {
    const el = await fixture<LyraDocumentCompare>(html`<lr-document-compare
      .oldVersion=${{ id: 'a', name: 'Old', text: '42\nalpha' }} .newVersion=${{ id: 'b', name: 'New', text: '42\nbeta' }}></lr-document-compare>`);
    const changed = oneEvent(el, 'lr-search-change');
    expect(await el.search(42 as unknown as string)).to.equal(0);
    expect(((await changed) as CustomEvent<LyraSearchChangeDetail>).detail.query).to.equal('');
  });

  it('reports nothing for a pane jump in flight across a disconnect and reconnect', async () => {
    const el = await fixture<LyraDocumentCompare>(html`<lr-document-compare view="side-by-side"
      .oldVersion=${{ id: 'a', name: 'Old' }} .newVersion=${{ id: 'b', name: 'New' }}></lr-document-compare>`);
    await el.updateComplete;
    let finish!: (found: boolean) => void;
    let jumps = 0;
    const preview = { scrollToAnchor: () => { jumps++; return new Promise<boolean>((resolve) => { finish = resolve; }); } };
    Object.defineProperty(el, 'previewOldEl', { configurable: true, get: () => preview });
    Object.defineProperty(el, 'previewNewEl', { configurable: true, get: () => undefined });
    const results: boolean[] = [];
    el.addEventListener('lr-anchor-result', (event) => results.push((event as CustomEvent<{ found: boolean }>).detail.found));
    const jump = el.scrollToAnchor('h');
    await aTimeout(20);
    expect(jumps).to.equal(1);
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    finish(true);
    expect(await jump).to.equal(false);
    expect(results).to.deep.equal([]);
  });

  it('steps, clears and jumps safely while the diff view has not upgraded', async () => {
    const el = await fixture<LyraDocumentCompare>(html`<lr-document-compare
      .oldVersion=${{ id: 'a', name: 'Old', text: 'alpha' }} .newVersion=${{ id: 'b', name: 'New', text: 'beta' }}></lr-document-compare>`);
    Object.defineProperty(el, 'diffEl', { configurable: true, get: () => document.createElement('lr-diff-view-not-defined') });
    expect(await el.search('alpha')).to.equal(0);
    expect(await el.searchNext()).to.equal(false);
    expect(await el.searchPrevious()).to.equal(false);
    expect(await el.scrollToAnchor({ kind: 'line-range', start: 1, end: 1 } as never)).to.equal(false);
    expect(() => { el.clearSearch(); }).to.not.throw();
  });

  it('does not step the diff view once removed, and steps a search requested in the same task', async () => {
    const el = await fixture<LyraDocumentCompare>(html`<lr-document-compare
      .oldVersion=${{ id: 'a', name: 'Old', text: 'alpha\nalpha two' }} .newVersion=${{ id: 'b', name: 'New', text: 'alpha\nalpha three' }}></lr-document-compare>`);
    const active: number[] = [];
    el.addEventListener('lr-search-change', (event) => active.push((event as CustomEvent<LyraSearchChangeDetail>).detail.activeIndex));
    expect(await el.search('alpha')).to.be.greaterThan(1);
    expect(await el.searchNext()).to.equal(true);
    expect(active).to.deep.equal([0, 1]);
    el.remove();
    expect(await el.searchNext()).to.equal(false);
    expect(await el.searchPrevious()).to.equal(false);
    expect(active).to.deep.equal([0, 1]);
  });

  describe('a jump right after a change', () => {
    async function compare(anchor: string | null): Promise<{ el: LyraDocumentCompare; jumps: unknown[]; results: boolean[] }> {
      const el = await fixture<LyraDocumentCompare>(html`<lr-document-compare view="side-by-side" .anchor=${anchor}
        .oldVersion=${{ id: 'a', name: 'Old', text: 'a' }} .newVersion=${{ id: 'b', name: 'New', text: 'b' }}></lr-document-compare>`);
      await aTimeout(20); // wait-reason: the jump to the first anchor is over
      const jumps: unknown[] = [];
      const results: boolean[] = [];
      const preview = { scrollToAnchor: async (target: unknown) => { jumps.push(target); return true; } };
      Object.defineProperty(el, 'previewOldEl', { configurable: true, get: () => preview });
      Object.defineProperty(el, 'previewNewEl', { configurable: true, get: () => undefined });
      el.addEventListener('lr-anchor-result', (event) => results.push((event as CustomEvent<{ found: boolean }>).detail.found));
      return { el, jumps, results };
    }
    const changes: Record<string, (el: LyraDocumentCompare) => void> = {
      'the anchor was cleared': (el) => { el.anchor = null; },
      'another anchor was set': (el) => { el.anchor = 'other'; },
      'a version was replaced': (el) => { el.newVersion = { id: 'c', name: 'Newer', text: 'c' }; },
    };
    for (const [name, change] of Object.entries(changes)) {
      it(`runs once and alone after ${name}`, async () => {
        const { el, jumps, results } = await compare('former');
        change(el);
        expect(await el.scrollToAnchor('latest')).to.equal(true);
        await aTimeout(20); // wait-reason: a second jump would follow at once
        expect(jumps).to.deep.equal(['latest']);
        expect(results).to.deep.equal([true]);
      });
    }

    it('runs in the diff view after a change of the view', async () => {
      const { el } = await compare(null);
      el.view = 'diff';
      expect(await el.scrollToAnchor({ kind: 'line-range', start: 1 })).to.equal(true);
    });

    for (const [name, change] of [
      ['the same anchor is set again', (el) => { el.anchor = null; el.anchor = 'former'; }],
      ['the view changes and comes back', (el) => { el.view = 'diff'; el.view = 'side-by-side'; }],
    ] as [string, (el: LyraDocumentCompare) => void][]) {
      it(`gives way to the anchor when ${name}`, async () => {
        const { el, jumps, results } = await compare('former');
        change(el);
        await waitUntil(() => results.length === 1, 'the anchor');
        expect(await el.scrollToAnchor('latest')).to.equal(true);
        change(el);
        await waitUntil(() => results.length === 3, 'the anchor again');
        expect(jumps).to.deep.equal(['former', 'latest', 'former']);
      });
    }

    const farLine = { kind: 'line-range', start: 15 } as const;
    const rest = Array.from({ length: 20 }, (_, index) => `line ${index}`).join('\n');
    for (const [name, change] of [
      ['the same anchor is set again', (el) => { el.anchor = null; el.anchor = farLine; }],
      ['the view changes and comes back', (el) => { el.view = 'side-by-side'; el.view = 'diff'; }],
    ] as [string, (el: LyraDocumentCompare) => void][]) {
      it(`gives way to the anchor in the diff view when ${name}`, async () => {
        const el = await fixture<LyraDocumentCompare>(html`<lr-document-compare .anchor=${farLine}
          .oldVersion=${{ id: 'a', name: 'Old', text: `a\n${rest}` }} .newVersion=${{ id: 'b', name: 'New', text: `b\n${rest}` }}></lr-document-compare>`);
        await aTimeout(20); // wait-reason: the jump to the first anchor is over
        const results: boolean[] = [];
        el.addEventListener('lr-anchor-result', (event) => results.push((event as CustomEvent<{ found: boolean }>).detail.found));
        const near = { kind: 'line-range', start: 1 } as const;
        expect(await el.scrollToAnchor(near)).to.equal(true);
        change(el);
        await waitUntil(() => results.length === 2, 'the anchor again');
        const running = el.scrollToAnchor(near);
        change(el);
        expect(await running).to.equal(false);
        await waitUntil(() => results.length === 3, 'the anchor after a running jump');
        await aTimeout(20); // wait-reason: a second jump would follow at once
        expect(results).to.deep.equal([true, true, true]);
      });
    }

    for (const [name, change] of [
      ['another anchor', (el) => { el.anchor = 'other'; el.anchor = null; }],
      ['the diff view', (el) => { el.view = 'diff'; el.view = 'side-by-side'; }],
    ] as [string, (el: LyraDocumentCompare) => void][]) {
      it(`ends when ${name} is set after the call, even for a moment`, async () => {
        const { el, jumps, results } = await compare(null);
        const jump = el.scrollToAnchor('earlier');
        change(el);
        expect(await jump).to.equal(false);
        expect(jumps).to.deep.equal([]);
        expect(results).to.deep.equal([]);
      });
    }

    for (const [name, before, change] of [
      ['an anchor in folded lines was set', {}, { anchor: farLine }],
      ['the view changed', { view: 'side-by-side', anchor: farLine }, { view: 'diff' }],
    ] as [string, Partial<LyraDocumentCompare>, Partial<LyraDocumentCompare>][]) {
      it(`runs alone in the diff view, while the panes are still loading, after ${name}`, async () => {
        const el = await fixture<LyraDocumentCompare>(html`<lr-document-compare view=${before.view ?? 'diff'} .contextLines=${1} .anchor=${before.anchor ?? null}
          .oldVersion=${{ id: 'a', name: 'Old', text: `a\n${rest}` }} .newVersion=${{ id: 'b', name: 'New', text: `b\n${rest}` }}></lr-document-compare>`);
        await aTimeout(20); // wait-reason: the jump to the first anchor is over
        const results: boolean[] = [];
        el.addEventListener('lr-anchor-result', (event) => results.push((event as CustomEvent<{ found: boolean }>).detail.found));
        Object.assign(el, change, { childRegistration: aTimeout(20) });
        expect(await el.scrollToAnchor({ kind: 'line-range', start: 1 })).to.equal(true);
        el.copyable = true;
        await el.updateComplete;
        await aTimeout(20); // wait-reason: a second jump would follow at once
        expect(results).to.deep.equal([true]);
        expect(el.shadowRoot!.querySelector('lr-diff-view')!.shadowRoot!.querySelectorAll('[data-type="fold"]').length).to.equal(1);
      });
    }

    it('gives way to an anchor that is set after the call', async () => {
      const { el, jumps, results } = await compare('former');
      const jump = el.scrollToAnchor('earlier');
      el.anchor = 'latest';
      expect(await jump).to.equal(false);
      await aTimeout(20); // wait-reason: a second jump would follow at once
      expect(jumps).to.deep.equal(['latest']);
      expect(results).to.deep.equal([true]);
    });
  });
});
