import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-document-compare.js';
import type { LyraDocumentCompare } from '../../lr-document-compare.js';
import type { LyraDocumentPreview } from '../document-preview/document-preview.class.js';

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('lr-document-compare remediation', () => {
  it('lets a listener tell which pane a bubbling pane event came from', async () => {
    const el = await fixture<LyraDocumentCompare>(html`
      <lr-document-compare view="side-by-side" .oldVersion=${{ id: 'a', name: 'a.png' }} .newVersion=${{ id: 'b', name: 'b.png' }}></lr-document-compare>
    `);
    let side: string | null = null;
    el.addEventListener('lr-highlight-activate', (event) => {
      const pane = event.composedPath().find((node) => node instanceof Element && /^pane-(old|new)$/.test(node.getAttribute('part') ?? ''));
      side = pane instanceof Element ? pane.getAttribute('part') : null;
    });
    const panes = el.shadowRoot!.querySelectorAll<LyraDocumentPreview>('lr-document-preview');
    panes[1]!.dispatchEvent(new CustomEvent('lr-highlight-activate', { bubbles: true, composed: true, detail: { highlightId: 'x' } }));
    expect(side).to.equal('pane-new');
  });

  it('caps the diff view block size with max-height in view="diff"', async () => {
    const lines = Array.from({ length: 200 }, (_, i) => `line ${i}`).join('\n');
    const el = await fixture<LyraDocumentCompare>(html`
      <lr-document-compare max-height="120px" .oldVersion=${{ id: 'a', name: 'old.txt', text: lines }} .newVersion=${{ id: 'b', name: 'new.txt', text: `${lines}\nmore` }}></lr-document-compare>
    `);
    const diff = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('[part="diff"]')!;
    await diff.updateComplete;
    const base = diff.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(getComputedStyle(base).maxHeight).to.equal('120px');
    expect(base.clientHeight).to.be.within(115, 120);
    expect(base.scrollHeight).to.be.greaterThan(base.clientHeight);
    base.scrollTop = 60;
    expect(base.scrollTop).to.equal(60);
    expect(diff.scrollTop).to.equal(0);

    const style = document.createElement('style');
    style.textContent = 'lr-document-compare::part(diff-base) { max-block-size: 80px; }';
    el.before(style);
    try {
      expect(base.clientHeight).to.be.within(75, 80);
      expect(base.scrollTop).to.equal(60);
    } finally {
      style.remove();
    }
  });

  it('forwards contextLines and languageLoaders to the diff view', async () => {
    const loaders = { demo: () => Promise.resolve([]) };
    const el = await fixture<LyraDocumentCompare>(html`
      <lr-document-compare context-lines="2" .languageLoaders=${loaders} .oldVersion=${{ id: 'a', text: 'x' }} .newVersion=${{ id: 'b', text: 'y' }}></lr-document-compare>
    `);
    const diff = el.shadowRoot!.querySelector('[part="diff"]') as unknown as { contextLines?: number; languageLoaders?: unknown };
    expect(diff.contextLines).to.equal(2);
    expect(diff.languageLoaders === loaders).to.equal(true);
  });

  it('marks the active highlight in both side-by-side panes', async () => {
    const el = await fixture<LyraDocumentCompare>(html`
      <lr-document-compare view="side-by-side" active-highlight-id="h1" .oldVersion=${{ id: 'a', name: 'a.png' }} .newVersion=${{ id: 'b', name: 'b.png' }}></lr-document-compare>
    `);
    const panes = [...el.shadowRoot!.querySelectorAll<LyraDocumentPreview>('lr-document-preview')];
    expect(panes.map((pane) => pane.activeHighlightId)).to.deep.equal(['h1', 'h1']);
    el.activeHighlightId = null;
    await el.updateComplete;
    expect(panes.map((pane) => pane.activeHighlightId)).to.deep.equal([null, null]);
  });

  it('names the two panes apart when both versions share one name', async () => {
    const el = await fixture<LyraDocumentCompare>(html`
      <lr-document-compare
        view="side-by-side"
        .oldVersion=${{ id: 'a', name: 'report.pdf' }}
        .newVersion=${{ id: 'b', name: 'report.pdf' }}
      ></lr-document-compare>
    `);
    const oldName = el.shadowRoot!.querySelector('[part="pane-old"]')!.getAttribute('aria-label');
    const newName = el.shadowRoot!.querySelector('[part="pane-new"]')!.getAttribute('aria-label');
    expect(oldName).to.not.equal(newName);
  });

  it('treats a whitespace-only version name as absent', async () => {
    const el = await fixture<LyraDocumentCompare>(html`
      <lr-document-compare view="side-by-side" .oldVersion=${{ id: 'a', name: '   ', version: 'rev-2' }}></lr-document-compare>
    `);
    expect(el.shadowRoot!.querySelector('[part="pane-old"]')!.getAttribute('aria-label')).to.equal('rev-2');
  });

  it('passes a stable highlights value to a pane without highlights across renders', async () => {
    const el = await fixture<LyraDocumentCompare>(html`
      <lr-document-compare view="side-by-side" .oldVersion=${{ id: 'a', name: 'A' }} .newVersion=${{ id: 'b', name: 'B' }}></lr-document-compare>
    `);
    const preview = el.shadowRoot!.querySelector<LyraDocumentPreview>('[part="pane-old"] lr-document-preview')!;
    const seen: unknown[] = [];
    const prototypeDescriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(preview), 'highlights')!;
    Object.defineProperty(preview, 'highlights', {
      configurable: true,
      get: () => prototypeDescriptor.get!.call(preview),
      set: (value: unknown) => {
        seen.push(value);
        prototypeDescriptor.set!.call(preview, value);
      },
    });
    el.oldVersion = { id: 'a', name: 'A2' };
    await el.updateComplete;
    el.oldVersion = { id: 'a', name: 'A3' };
    await el.updateComplete;
    expect(new Set(seen).size).to.be.at.most(1);
  });

  it('emits one anchor result for a side-by-side jump', async () => {
    const el = await fixture<LyraDocumentCompare>(html`
      <lr-document-compare
        view="side-by-side"
        .oldVersion=${{ id: 'a', name: 'Old', mimeType: 'image/png', uri: PIXEL, highlights: [{ id: 'h1', anchor: { kind: 'region', rect: { x: 10, y: 10, width: 20, height: 20 } } }] }}
        .newVersion=${{ id: 'b', name: 'New', mimeType: 'image/png', uri: PIXEL, highlights: [{ id: 'h1', anchor: { kind: 'region', rect: { x: 40, y: 40, width: 20, height: 20 } } }] }}
      ></lr-document-compare>
    `);
    const results: Array<{ found: boolean }> = [];
    el.addEventListener('lr-anchor-result', (event) => results.push((event as CustomEvent<{ found: boolean }>).detail));
    el.anchor = 'h1';
    await el.updateComplete;
    await aTimeout(100);
    expect(results).to.have.length(1);
    expect(results[0]!.found).to.equal(true);
  });
});

describe('lr-document-compare programmatic pane jumps', () => {
  const frames = (count: number): Promise<void> => new Promise((resolve) => {
    const step = (left: number): void => { if (left === 0) resolve(); else requestAnimationFrame(() => step(left - 1)); };
    step(count);
  });
  const highlight = [{ id: 'h1', anchor: { kind: 'region' as const, rect: { x: 1, y: 1, width: 2, height: 2 } } }];
  async function panes() {
    const el = await fixture<LyraDocumentCompare>(html`<lr-document-compare view="side-by-side"
      .oldVersion=${{ id: 'a', name: 'Old', mimeType: 'application/octet-stream', highlights: highlight }}
      .newVersion=${{ id: 'b', name: 'New', mimeType: 'application/octet-stream', highlights: highlight }}></lr-document-compare>`);
    await el.updateComplete;
    const old = el.shadowRoot!.querySelector<HTMLElement>('[part="pane-old"]')!;
    const next = el.shadowRoot!.querySelector<HTMLElement>('[part="pane-new"]')!;
    const previews = [old, next].map((pane) => pane.querySelector<LyraDocumentPreview>('lr-document-preview')!);
    for (const pane of [old, next]) pane.style.maxBlockSize = '100px';
    previews[0]!.style.minBlockSize = '600px';
    previews[1]!.style.minBlockSize = '300px';
    await frames(2);
    return { el, old, next, previews };
  }

  it('keeps the activating pane in place while the other pane jumps to the shared highlight', async () => {
    const { old, next, previews } = await panes();
    previews[1]!.scrollToAnchor = async () => { next.scrollTop = next.scrollHeight - next.clientHeight; return true; };
    previews[0]!.dispatchEvent(new CustomEvent('lr-highlight-activate', { bubbles: true, composed: true, detail: { highlightId: 'h1' } }));
    await frames(4);
    expect([next.scrollTop > 0, old.scrollTop]).to.deep.equal([true, 0]);
  });

  it('lands each pane on its own anchor position without mirroring either jump', async () => {
    const { el, old, next, previews } = await panes();
    previews[0]!.scrollToAnchor = async () => { old.scrollTop = 50; return true; };
    previews[1]!.scrollToAnchor = async () => { next.scrollTop = next.scrollHeight - next.clientHeight; return true; };
    el.anchor = 'shared';
    await el.updateComplete;
    await frames(4);
    expect([old.scrollTop, next.scrollTop]).to.deep.equal([50, next.scrollHeight - next.clientHeight]);
  });

  it('reports nothing for a pane jump retired by clearing the anchor', async () => {
    const { el, previews } = await panes();
    const releases: (() => void)[] = [];
    for (const preview of previews) preview.scrollToAnchor = () => new Promise<boolean>((resolve) => { releases.push(() => resolve(true)); });
    const results: unknown[] = [];
    el.addEventListener('lr-anchor-result', (event) => results.push(event));
    el.anchor = 'shared';
    await el.updateComplete;
    await waitUntil(() => releases.length === 2);
    el.anchor = null;
    await el.updateComplete;
    for (const release of releases) release();
    await frames(2);
    expect(results.length).to.equal(0);
  });

  it('isolates and wraps caller-supplied pane labels', async () => {
    const name = `${'x'.repeat(120)}.pdf`;
    const el = await fixture<LyraDocumentCompare>(html`<lr-document-compare view="side-by-side" style="inline-size: 320px"
      .oldVersion=${{ id: 'a', name }} .newVersion=${{ id: 'b', name: 'تقرير.pdf' }}></lr-document-compare>`);
    const headers = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="pane-header"]')];
    expect(headers.map((header) => header.querySelector('bdi')?.getAttribute('dir'))).to.deep.equal(['auto', 'auto']);
    expect(getComputedStyle(headers[0]!).overflowWrap).to.equal('anywhere');
    expect(headers[0]!.scrollWidth).to.be.at.most(headers[0]!.clientWidth + 1);
  });

  it('forwards rapid same-pane scrolls within one frame while still suppressing sibling echoes', async () => {
    const { old, next } = await panes();
    const oldMax = old.scrollHeight - old.clientHeight;
    const nextMax = next.scrollHeight - next.clientHeight;
    old.scrollTop = oldMax * 0.25;
    old.dispatchEvent(new Event('scroll'));
    expect(next.scrollTop).to.be.closeTo(nextMax * 0.25, 2);

    // Echo from the mirrored sibling is suppressed and cannot pull old back.
    next.scrollTop = 0;
    next.dispatchEvent(new Event('scroll'));
    expect(old.scrollTop).to.be.closeTo(oldMax * 0.25, 2);

    // A second scroll on the same source pane within the same frame still mirrors.
    old.scrollTop = oldMax * 0.75;
    old.dispatchEvent(new Event('scroll'));
    expect(next.scrollTop).to.be.closeTo(nextMax * 0.75, 2);
  });

  it('drops an in-flight side-by-side pane jump if view leaves side-by-side before completion', async () => {
    const { el, previews } = await panes();
    const releases: (() => void)[] = [];
    for (const preview of previews) {
      preview.scrollToAnchor = () => new Promise<boolean>((resolve) => {
        releases.push(() => resolve(true));
      });
    }
    const results: unknown[] = [];
    el.addEventListener('lr-anchor-result', (event) => results.push(event));
    const pending = el.scrollToAnchor('shared');
    await waitUntil(() => releases.length === 2);
    el.view = 'diff';
    for (const release of releases) release();
    expect(await pending).to.equal(false);
    await frames(2);
    expect(results.length).to.equal(0);
  });
});
