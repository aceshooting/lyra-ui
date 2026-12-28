import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraDiffOp } from './diff-line-diff.js';
import type { LyraDiffView } from '../../lr-diff-view.js';
import '../../lr-diff-view.js';

interface HighlightSeam {
  languages: unknown;
  loadHighlighterCore: (languages: unknown) => Promise<unknown>;
  highlightedOldLines: string[] | null;
  diffOps: LyraDiffOp[];
  scheduleAfterUpdate: (callback: () => void, key?: string) => void;
}

const seam = (el: LyraDiffView): HighlightSeam => el as unknown as HighlightSeam;

/** A shiki-shaped highlighter whose every line is one dual-theme token span. */
const dualThemeHighlighter = {
  codeToHtml: (text: string) =>
    `<pre class="shiki"><code>${text
      .split('\n')
      .map((line) => `<span class="line"><span style="color:#111111;--shiki-dark:#eeeeee">${line}</span></span>`)
      .join('\n')}</code></pre>`,
};

const nextFrames = async (count: number): Promise<void> => {
  for (let frame = 0; frame < count; frame++) await new Promise((resolve) => requestAnimationFrame(resolve));
};

const part = (el: LyraDiffView, selector: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(selector)!;

describe('lr-diff-view rendering', () => {
  it('paints the dark shiki token colors under a dark theme', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div data-lr-theme-scope style="--lr-theme-color-text-normal:#f2f2f2; --lr-theme-color-surface-default:#1a1a1a">
        <lr-diff-view language="text" .oldText=${'same'} .newText=${'same'}></lr-diff-view>
      </div>
    `);
    const el = wrapper.querySelector<LyraDiffView>('lr-diff-view')!;
    seam(el).loadHighlighterCore = () => Promise.resolve(dualThemeHighlighter);
    seam(el).languages = { text: {} };
    await waitUntil(() => seam(el).highlightedOldLines !== null, 'highlighter result applied');
    await el.updateComplete;
    expect(part(el, '[part="base"]').getAttribute('data-dark-theme')).to.equal('true');
    const token = part(el, '[part="line"] span[style]');
    expect(getComputedStyle(token).color).to.equal('rgb(238, 238, 238)');
  });

  it('keeps an empty split placeholder as tall as its partner line', async () => {
    const el = await fixture<LyraDiffView>(html`<lr-diff-view layout="split" .oldText=${'a\nb\nc'} .newText=${'x\nc'}></lr-diff-view>`);
    // content-visibility sizes a line from its intrinsic placeholder until it is found on screen.
    await nextFrames(2);
    const oldLines = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-side="old"] [part="line"]')];
    const newLines = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-side="new"] [part="line"]')];
    const empty = newLines.find((line) => line.dataset['type'] === 'empty')!;
    const partner = oldLines[newLines.indexOf(empty)]!;
    expect(Math.abs(empty.getBoundingClientRect().height - partner.getBoundingClientRect().height)).to.be.below(0.5);
    expect(Math.abs(oldLines.at(-1)!.getBoundingClientRect().top - newLines.at(-1)!.getBoundingClientRect().top)).to.be.below(0.5);
  });

  it('paints its copy and highlight actions from the shared icon-button resting tokens', async () => {
    const el = await fixture<LyraDiffView>(html`<lr-diff-view copyable
      style="--lr-icon-button-bg: rgb(1, 2, 3); --lr-icon-button-color: rgb(4, 5, 6); --lr-icon-button-border: 3px solid rgb(7, 8, 9); --lr-icon-button-radius: 7px"
      .oldText=${'a'} .newText=${'b'} .highlights=${[{ id: 'h', anchor: { kind: 'line-range', start: 0 } }]}></lr-diff-view>`);
    for (const selector of ['[part="copy-button"]', '[part="line-highlight-action"]']) {
      const style = getComputedStyle(part(el, selector));
      expect([style.backgroundColor, style.color, style.borderTopColor, style.borderTopWidth, style.borderTopLeftRadius])
        .to.deep.equal(['rgb(1, 2, 3)', 'rgb(4, 5, 6)', 'rgb(7, 8, 9)', '3px', '7px']);
    }
  });

  it('scrolls the capped base to a split-layout anchor whose side overflows inline', async () => {
    const lines = Array.from({ length: 30 }, (_, index) => (index === 3 ? 'x'.repeat(400) : `line-${index}`));
    const el = await fixture<LyraDiffView>(html`<lr-diff-view layout="split" max-height="60px"
      .oldText=${lines.join('\n')} .newText=${[...lines.slice(0, -1), 'changed'].join('\n')}></lr-diff-view>`);
    const last = seam(el).diffOps.length - 1;
    expect(await el.scrollToAnchor({ kind: 'line-range', start: last })).to.equal(true);
    const base = part(el, '[part="base"]');
    const target = part(el, `[data-op-index="${last}"]`);
    expect(base.scrollTop).to.be.greaterThan(0);
    expect(target.getBoundingClientRect().bottom).to.be.at.most(base.getBoundingClientRect().bottom + 1);
  });

  it('unfolds every run a multi-line highlight covers when navigated to', async () => {
    const run = (prefix: string) => Array.from({ length: 10 }, (_, index) => `${prefix}${index}`);
    const oldText = ['a', ...run('s'), 'b', ...run('t'), 'c'].join('\n');
    const newText = ['A', ...run('s'), 'B', ...run('t'), 'C'].join('\n');
    const el = await fixture<LyraDiffView>(html`<lr-diff-view .contextLines=${1} .oldText=${oldText} .newText=${newText}></lr-diff-view>`);
    const ops = seam(el).diffOps;
    const start = ops.findIndex((op) => op.text === 's4');
    const end = ops.findIndex((op) => op.text === 't4');
    el.highlights = [{ id: 'span', anchor: { kind: 'line-range', start, end } }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector(`[data-op-index="${end}"]`) === null).to.equal(true);
    expect(await el.scrollToAnchor('span')).to.equal(true);
    for (let index = start; index <= end; index++) {
      expect(el.shadowRoot!.querySelector(`[data-op-index="${index}"]`) !== null, `op ${index} rendered`).to.equal(true);
    }
  });

  it('renders one highlight action for an unchanged line in split layout', async () => {
    const el = await fixture<LyraDiffView>(html`<lr-diff-view layout="split" .oldText=${'same\nold'} .newText=${'same\nnew'}
      .highlights=${[{ id: 'h', anchor: { kind: 'line-range', start: 0 } }]}></lr-diff-view>`);
    expect(el.shadowRoot!.querySelectorAll('[part="line-highlight-action"]').length).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[data-highlight]').length).to.equal(2);
  });

  it('keeps split rows level whichever side owns a highlight action', async () => {
    // Rows: same, old/new, an old line without a partner, same.
    for (let start = 0; start < 5; start += 1) {
      const el = await fixture<LyraDiffView>(html`<lr-diff-view layout="split" .oldText=${'same\nold\nextra\nend'} .newText=${'same\nnew\nend'}
        .highlights=${[{ id: 'h', anchor: { kind: 'line-range', start } }]}></lr-diff-view>`);
      await nextFrames(2);
      const tops = ['old', 'new'].map((side) =>
        [...el.shadowRoot!.querySelectorAll(`[data-side="${side}"] [part="line"]`)].map((line) => line.getBoundingClientRect().top));
      expect(el.shadowRoot!.querySelectorAll('[part="line-highlight-action"]').length).to.equal(1);
      expect(tops[0]!.length).to.equal(4);
      tops[0]!.forEach((top, row) => expect(tops[1]![row], `highlight ${start}, row ${row}`).to.be.closeTo(top, 0.5));
    }
  });

  it('names the side of every cell in a windowed split diff', async () => {
    const text = Array.from({ length: 201 }, (_, index) => `line ${index}`).join('\n');
    const el = await fixture<LyraDiffView>(html`<lr-diff-view layout="split" max-height="20rem" .oldText=${text} .newText=${text}></lr-diff-view>`);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="side"]').length > 2, 'windowed cells are mounted');
    const sides = [...el.shadowRoot!.querySelectorAll('[part="side"]')].slice(0, 2);
    expect(sides.map((side) => [side.getAttribute('data-side'), side.getAttribute('role')])).to.deep.equal([['old', 'group'], ['new', 'group']]);
    const names = sides.map((side) => side.getAttribute('aria-label'));
    el.maxHeight = '';
    el.newText = 'short';
    el.oldText = 'short';
    await el.updateComplete;
    expect([...el.shadowRoot!.querySelectorAll('[part="side"]')].map((side) => side.getAttribute('aria-label'))).to.deep.equal(names);
  });

  it('stops reading oversized text at its limits', async () => {
    const el = await fixture<LyraDiffView>(html`<lr-diff-view></lr-diff-view>`);
    const original = String.prototype.charCodeAt;
    let reads = 0;
    String.prototype.charCodeAt = function (index) {
      if (this.length >= 20_000) reads += 1;
      return original.call(this, index);
    };
    try {
      for (const [lines, maxLines, limit] of [[1_000_001, 5000, 0], [20_000, 5000, 5001], [20_000, Infinity, 10_001]] as const) {
        reads = 0;
        el.maxLines = maxLines;
        el.oldText = '\n'.repeat(lines);
        await el.updateComplete;
        expect(reads, `${lines} lines, maxLines ${maxLines}`).to.be.at.most(limit);
        expect(el.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(1);
      }
    } finally {
      String.prototype.charCodeAt = original;
    }
  });

  it('re-measures its scroll region when a render changes only inline overflow', async () => {
    // Without a scrollbar gutter nothing resizes, so only the post-render re-measure can see it.
    const wrapper = await fixture<HTMLElement>(html`<div style="inline-size:240px">
      <style>lr-diff-view::part(base) { scrollbar-width: none; }</style>
      <lr-diff-view max-height="200px" .oldText=${'a\nb'} .newText=${'a\nc'}></lr-diff-view>
    </div>`);
    const el = wrapper.querySelector<LyraDiffView>('lr-diff-view')!;
    const base = part(el, '[part="base"]');
    expect(base.hasAttribute('tabindex')).to.equal(false);
    el.newText = `a\n${'x'.repeat(500)}`;
    await el.updateComplete;
    await waitUntil(() => base.getAttribute('tabindex') === '0', 'inline overflow makes the base a tab stop');
  });

  it('keeps one grammar snapshot while only the selected language changes', async () => {
    const el = await fixture<LyraDiffView>(html`<lr-diff-view .oldText=${'a'} .newText=${'b'}></lr-diff-view>`);
    const received: unknown[] = [];
    seam(el).loadHighlighterCore = (languages) => {
      received.push(languages);
      return Promise.resolve(null);
    };
    seam(el).languages = { one: {}, two: {} };
    el.language = 'one';
    await el.updateComplete;
    el.language = 'two';
    await el.updateComplete;
    expect(received.length).to.equal(2);
    expect(received[0] === received[1]).to.equal(true);
  });

  it('does not re-run a superseded locale-driven search after the query was cleared', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div lang="en"><lr-diff-view
      .strings=${{ viewerSearchNoMatches: 'No matching lines', diffViewLabel: 'Changes' }}
      .oldText=${'alpha\nbeta'} .newText=${'alpha\ngamma'}></lr-diff-view></div>`);
    const el = wrapper.querySelector<LyraDiffView>('lr-diff-view')!;
    await el.search('alpha');
    const schedule = seam(el).scheduleAfterUpdate;
    seam(el).scheduleAfterUpdate = (callback, key) => schedule.call(el, key === 'search' ? () => { el.clearSearch(); callback(); } : callback, key);
    const queries: string[] = [];
    el.addEventListener('lr-search-change', (event) => queries.push((event as CustomEvent<{ query: string }>).detail.query));
    wrapper.lang = 'tr';
    await waitUntil(() => queries.length > 0, 'clearing the search reports once');
    await el.updateComplete;
    expect(queries).to.deep.equal(['']);
  });

  it('shrinks inside a narrow flex row and draws a tokenized ring on a focused scroll region', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="display:flex;inline-size:200px">
      <lr-diff-view max-height="40px" .oldText=${'a\nb\nc\nd'} .newText=${`a\n${'x'.repeat(300)}\nc\nd`}></lr-diff-view>
    </div>`);
    const el = wrapper.querySelector<LyraDiffView>('lr-diff-view')!;
    expect(el.getBoundingClientRect().width).to.be.at.most(200.5);
    const base = part(el, '[part="base"]');
    await waitUntil(() => base.getAttribute('tabindex') === '0', 'overflowing base is focusable');
    await focusByKeyboard(base);
    const style = getComputedStyle(base);
    expect(style.outlineStyle).to.equal('solid');
    expect(parseFloat(style.outlineOffset)).to.be.below(0);
  });
});
