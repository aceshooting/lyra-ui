import { expect, fixture, waitUntil } from '@open-wc/testing';
import jsonGrammar from 'shiki/langs/json.mjs';
import '../../lr-code-block.js';
import '../../lr-code-block-core.js';
import type { LyraCodeBlock } from '../../lr-code-block.js';
import { loadShikiHighlighterCore } from '../../../internal/shiki/core.js';

// The grammar-map engine is a large optional-peer module graph whose first load alone can outlast
// a test's budget on a saturated runner. Load it once up front so each test times only the
// element's own behavior; every element still builds its own highlighter for its own map.
before(async function () {
  this.timeout(120_000);
  await loadShikiHighlighterCore({ json: jsonGrammar });
});

for (const name of ['lr-code-block', 'lr-code-block-core']) {
  it(`${name} jumps to the current light DOM immediately after switching or editing source`, async () => {
    const el = await fixture<LyraCodeBlock>(`<${name} code="override">one\ntwo</${name}>`);
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const targets: string[] = [];
    body.scrollTo = () => { targets.push(body.querySelector('.line:last-child .line-source')?.textContent ?? ''); };

    el.code = '';
    expect(await el.scrollToAnchor({ kind: 'line-range', start: 2 })).to.equal(true);
    el.highlights = [{ id: 'target', anchor: { kind: 'line-range', start: 3 } }];
    await el.updateComplete;
    el.textContent = 'one\ntwo\nthree';
    expect(await el.scrollToAnchor('target')).to.equal(true);
    el.textContent = 'one';
    expect(await el.scrollToAnchor('target')).to.equal(false);
    expect(targets).to.deep.equal(['two', 'three']);
  });

  for (const syntax of [false, true]) {
    it(`${name} describes highlighted and active lines with syntax highlighting ${syntax}`, async () => {
      const el = await fixture<LyraCodeBlock>(`<${name} line-numbers activatable-lines></${name}>`);
      el.code = '1\n2\n3';
      if (syntax) {
        el.languages = { json: jsonGrammar };
        el.language = 'json';
      }
      el.highlightLines = '1';
      el.highlights = [{ id: 'target', anchor: { kind: 'line-range', start: 2 } }];
      el.activeHighlightId = 'target';
      await el.updateComplete;
      if (syntax) await waitUntil(() => Boolean(el.shadowRoot!.querySelector('pre.shiki')), 'syntax highlighting', { timeout: 10000 });
      const lines = el.shadowRoot!.querySelectorAll<HTMLElement>('.line');
      expect(lines[0]!.getAttribute('role')).to.equal('mark');
      expect(lines[0]!.getAttribute('aria-roledescription')).to.equal('Highlighted line');
      expect(lines[1]!.querySelector('button')!.getAttribute('aria-description')).to.equal('Active highlighted line');
      expect(lines[2]!.hasAttribute('role')).to.equal(false);
      expect(getComputedStyle(lines[0]!, '::before').borderInlineStartStyle).to.equal('solid');
      el.strings = { codeBlockActiveLine: 'Current annotation' };
      await el.updateComplete;
      expect(lines[1]!.getAttribute('aria-roledescription')).to.equal('Current annotation');
      el.activeHighlightId = null;
      el.highlights = [];
      await el.updateComplete;
      expect(lines[1]!.querySelector('button')!.hasAttribute('aria-description')).to.equal(false);
      expect(lines[1]!.getAttribute('role')).to.equal(null);
    });
  }

  it(`${name} leaves browser shortcuts and IME keys alone and activates once per press`, async () => {
    const el = await fixture<LyraCodeBlock>(`<${name} line-numbers activatable-lines></${name}>`);
    el.code = '1\n2';
    await el.updateComplete;
    const button = el.shadowRoot!.querySelector('button.line-gutter')!;
    let activations = 0;
    el.addEventListener('lr-line-activate', () => activations++);
    for (const init of [{ key: 'End', ctrlKey: true }, { key: 'ArrowDown', altKey: true },
      { key: 'Enter', isComposing: true }, { key: ' ', metaKey: true }]) {
      const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
      button.dispatchEvent(event);
      expect(event.defaultPrevented, init.key).to.equal(false);
    }
    const consumed = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    consumed.preventDefault();
    button.dispatchEvent(consumed);
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true }));
    expect(activations).to.equal(0);
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(activations).to.equal(1);
  });
}

for (const name of ['lr-code-block', 'lr-code-block-core']) {
  it(`${name} numbers mixed line endings including an empty trailing line`, async () => {
    const el = await fixture<LyraCodeBlock>(`<${name} line-numbers activatable-lines></${name}>`);
    el.code = 'one\r\ntwo\rthree\n';
    await el.updateComplete;
    const rows = el.shadowRoot!.querySelectorAll<HTMLElement>('.line');
    expect(Array.from(rows, row => row.querySelector('.line-source')?.textContent)).to.deep.equal(['one', 'two', 'three', '']);
    expect(rows[3]!.querySelector('button')?.getAttribute('aria-label')).to.equal('Line 4');
  });
}

it('marks and unmarks more than 200 highlighted lines at once', async () => {
  const el = await fixture<LyraCodeBlock>('<lr-code-block line-numbers></lr-code-block>');
  el.code = Array.from({ length: 260 }, (_, index) => `line ${index + 1}`).join('\n');
  await el.updateComplete;
  const marked = () => el.shadowRoot!.querySelectorAll('.line[role="mark"]').length;
  el.highlightLines = '1-250';
  await el.updateComplete;
  expect(marked()).to.equal(250);
  el.highlightLines = '260';
  await el.updateComplete;
  expect(marked()).to.equal(1);
});
