import { expect, waitUntil } from '@open-wc/testing';
import jsonGrammar from 'shiki/langs/json.mjs';
import '../../lr-code-block.js';
import type { LyraCodeBlock } from '../../lr-code-block.js';
import { loadShikiHighlighter } from './code-loader.js';
import { registerCodeGrammar, unregisterCodeGrammar } from './code-grammar-registry.js';

const highlighted = (el: Element) => el.shadowRoot!.querySelector('.shiki') !== null;
const SLOW = { timeout: 15000 };

// Load the shared highlighter once so the test times only the element's own behavior.
before(async function () {
  this.timeout(120_000);
  await loadShikiHighlighter();
});

describe('lr-code-block registry grammar removal', function () {
  this.timeout(40_000);
  afterEach(() => unregisterCodeGrammar('zz-registry-only'));

  it('drops registry highlighting at once when a block that only ever used the registry loses it', async () => {
    registerCodeGrammar('zz-registry-only', jsonGrammar);
    const el = document.createElement('lr-code-block') as LyraCodeBlock;
    el.setAttribute('language', 'zz-registry-only');
    el.code = '{"a": 1}';
    document.body.append(el);
    try {
      await waitUntil(() => highlighted(el), 'registered grammar highlights', SLOW);
      unregisterCodeGrammar('zz-registry-only');
      await el.updateComplete;
      expect(highlighted(el)).to.equal(false);
      const code = el.shadowRoot!.querySelector('[part="code"]');
      expect(code?.textContent ?? '').to.contain('"a"');
      // The default highlighter loaded afterwards has no such language either.
      await new Promise((resolve) => setTimeout(resolve, 50));
      await el.updateComplete;
      expect(highlighted(el)).to.equal(false);
    } finally {
      el.remove();
    }
  });
});
