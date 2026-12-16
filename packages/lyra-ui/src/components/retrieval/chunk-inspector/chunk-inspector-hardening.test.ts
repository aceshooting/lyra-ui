import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-chunk-inspector.js';
import type { LyraChunk, LyraChunkInspector } from '../../lr-chunk-inspector.js';

const chunks: LyraChunk[] = [
  { id: 'c1', text: 'First chunk text.', score: 0.9, sourceId: 's1', title: 'one.pdf' },
  { id: 'c2', text: 'Second chunk text.', score: 0.6, sourceId: 's1', title: 'two.pdf' },
  { id: 'c3', text: 'Third chunk text.', score: 0.2, sourceId: 's2', title: 'three.pdf' },
];

const toggles = (el: LyraChunkInspector): HTMLButtonElement[] =>
  Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="toggle"]'));
const openButtons = (el: LyraChunkInspector): HTMLButtonElement[] =>
  Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="open-button"]'));
/** The focused part and its row index, as strings so a failing assertion never carries a node. */
const focused = (el: LyraChunkInspector): string => {
  const active = el.shadowRoot!.activeElement;
  if (!active) return 'none';
  const row = active.closest('[data-chunk-index]');
  return `${active.getAttribute('part')}@${row?.getAttribute('data-chunk-index') ?? '-'}`;
};

describe('lr-chunk-inspector hardening', () => {
  it('treats a non-array expandedChunkIds as nothing expanded and still toggles', async () => {
    const el = await fixture<LyraChunkInspector>(html`<lr-chunk-inspector .chunks=${chunks}></lr-chunk-inspector>`);
    for (const value of [null, undefined, 'c1', 7]) {
      el.expandedChunkIds = value as unknown as string[];
      await el.updateComplete;
      expect(toggles(el).map((toggle) => toggle.getAttribute('aria-expanded'))).to.deep.equal(['false', 'false', 'false']);
    }
    el.expandedChunkIds = [1, 'c2'] as unknown as string[];
    await el.updateComplete;
    toggles(el)[0]!.click();
    await el.updateComplete;
    expect([...el.expandedChunkIds]).to.deep.equal(['c2', 'c1']);
  });

  it('names a chunk with a non-string or blank title as an untitled source', async () => {
    const odd = [
      { ...chunks[0]!, title: 42 as unknown as string },
      { ...chunks[1]!, title: '   ' },
    ];
    const el = await fixture<LyraChunkInspector>(html`<lr-chunk-inspector .chunks=${odd}></lr-chunk-inspector>`);
    const titles = Array.from(el.shadowRoot!.querySelectorAll('[part="title"]'), (title) => title.textContent?.trim());
    expect(titles).to.deep.equal(['Untitled source', 'Untitled source']);
    expect(openButtons(el)[0]!.getAttribute('aria-label')).to.include('Untitled source');
  });

  it('renders with default tiers when thresholds is a revoked proxy or has a throwing getter', async () => {
    const { proxy, revoke } = Proxy.revocable({ high: 0.5, medium: 0.1 }, {});
    revoke();
    // Assigned directly: the static test html tag itself reads each bound value.
    const el = await fixture<LyraChunkInspector>(html`<lr-chunk-inspector .chunks=${chunks}></lr-chunk-inspector>`);
    el.thresholds = proxy as { high: number; medium: number };
    await el.updateComplete;
    const tones = (): (string | null)[] =>
      Array.from(el.shadowRoot!.querySelectorAll('[part~="score-fill"]'), (fill) => fill.getAttribute('data-tone'));
    expect(tones()).to.deep.equal(['success', 'warning', 'danger']);
    el.thresholds = Object.defineProperty({ medium: 0.1 }, 'high', {
      get(): number { throw new Error('hostile'); },
    }) as { high: number; medium: number };
    await el.updateComplete;
    expect(tones()).to.deep.equal(['success', 'warning', 'warning']);
  });

  it('moves focus from an unmounted toggle to the same chunk, the nearest row, then the group', async () => {
    const el = await fixture<LyraChunkInspector>(html`<lr-chunk-inspector .chunks=${chunks}></lr-chunk-inspector>`);
    await focusByKeyboard(toggles(el)[1]!);
    expect(focused(el)).to.equal('toggle@1');

    el.size = 's';
    await waitUntil(() => focused(el) === 'open-button@1', `focus repaired to open-button@1, got ${focused(el)}`);

    el.chunks = [chunks[0]!, chunks[2]!];
    await waitUntil(() => focused(el) === 'open-button@1', `focus repaired to open-button@1, got ${focused(el)}`);

    el.chunks = [];
    await waitUntil(() => focused(el) === 'base@-', `focus repaired to base@-, got ${focused(el)}`);
  });

  it('leaves focus that moved outside the inspector alone', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-chunk-inspector .chunks=${chunks}></lr-chunk-inspector><button id="outside">Outside</button></div>`);
    const el = wrapper.querySelector<LyraChunkInspector>('lr-chunk-inspector')!;
    await focusByKeyboard(toggles(el)[0]!);
    await focusByKeyboard(wrapper.querySelector<HTMLButtonElement>('#outside')!);
    el.size = 's';
    await el.updateComplete;
    await el.updateComplete;
    expect(document.activeElement?.id).to.equal('outside');
  });

  it('renders rows, text and toggles without template whitespace under pre-wrap', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-chunk-inspector .chunks=${chunks}></lr-chunk-inspector></div>`);
    wrapper.style.whiteSpace = 'pre-wrap';
    const el = wrapper.querySelector<LyraChunkInspector>('lr-chunk-inspector')!;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part~="text"]').length).to.equal(3);
    const own = (text: Text): boolean => text.getRootNode() !== el.shadowRoot;
    expect(renderedTemplateWhitespace(el.shadowRoot!, { allow: own })).to.deep.equal([]);
  });
});
