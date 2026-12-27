/** What the helpers answer in a server process: safe empty values, never a missing global. */
export function assertServerHelperFixtures(assertIsolatedNodeImport) {
  assertIsolatedNodeImport(
    'public page helpers answer without a document',
    `
      import assert from 'node:assert/strict';
      import {
        getLyraStyle, getLyraStyleFallbacks, retryLyraStyle, selectLyraLook, selectLyraStyle, setLyraStyle,
      } from '@aceshooting/lyra-ui/theme.js';
      import { getLyraPreferences } from '@aceshooting/lyra-ui/theme/preferences.js';
      import { waitForLyraElement } from '@aceshooting/lyra-ui/testing';
      import { adoptLyraTokens } from '@aceshooting/lyra-ui/utilities/tokens.js';
      import { allDefined } from '@aceshooting/lyra-ui/utilities/defined.js';
      import { deepElementFromPoint } from '@aceshooting/lyra-ui/utilities/element-from-point.js';
      import { findUnscopedThemeInputs } from '@aceshooting/lyra-ui/utilities/theme-scopes.js';

      assert.deepEqual(getLyraStyleFallbacks(), []);
      assert.deepEqual(await retryLyraStyle(), []);
      const previous = getLyraStyle().density;
      assert.equal(setLyraStyle({ density: 'compact' }, { storageKey: 'request' }).density, 'compact');
      assert.equal(getLyraStyle().density, previous, 'a choice made for one request stays with it');
      assert.equal((await selectLyraLook('terminal')).look, 'terminal');
      assert.equal((await selectLyraStyle({ density: 'compact' })).density, 'compact');

      assert.deepEqual(getLyraPreferences(), {
        contrast: 'system', motion: 'system', increasedContrast: false, reducedMotion: false,
      });
      assert.equal(deepElementFromPoint(1, 1), null);
      assert.deepEqual(findUnscopedThemeInputs(), []);
      assert.equal(adoptLyraTokens(undefined), undefined);
      assert.equal(await allDefined({ additionalElements: ['lr-button'], timeout: 1000 }), undefined);

      // A test page of another DOM library, which offers no custom elements.
      class MutationObserver { observe() {} disconnect() {} }
      const page = { nodeType: 9, defaultView: { MutationObserver }, querySelectorAll: () => [{ localName: 'lr-button' }] };
      await assert.rejects(waitForLyraElement('lr-button', { root: page, timeoutMs: 1 }), /lr-button/);
      assert.equal(typeof document, 'undefined');
    `
  );
  assertIsolatedNodeImport(
    'the first-paint test helper reads the default key and ignores values without a JSON form',
    `
      import assert from 'node:assert/strict';
      import { runLyraThemeBootstrap } from '@aceshooting/lyra-ui/testing';
      const cookie = { storage: { type: 'cookie' }, systemDark: true };
      assert.equal(runLyraThemeBootstrap({ ...cookie, stored: { version: 2, mode: 'light' } })['data-lr-mode'], 'light');
      assert.equal(runLyraThemeBootstrap({ ...cookie, stored: () => 'light' })['data-lr-theme'], 'dark');
    `
  );
  // The process must also end by itself: an idle yield channel may not keep a server alive.
  assertIsolatedNodeImport(
    'large data is prepared in slices and lets the process end',
    `
      import assert from 'node:assert/strict';
      import { prepareLyraSeriesData } from '@aceshooting/lyra-ui/utilities/data-preparation.js';
      const count = 200_000;
      let turns = 0;
      const timer = setInterval(() => { turns += 1; }, 1);
      const prepared = await prepareLyraSeriesData([{
        id: 'load', label: 'Load', input: {
          revision: 1, count,
          read: (start, size) => Array.from({ length: size }, (_, offset) => ({ x: start + offset, y: offset % 7 })),
        },
      }], { maxPointsPerSeries: 100 });
      clearInterval(timer);
      assert.equal(prepared.series[0].id, 'load');
      assert.ok(turns > 0, 'other work ran between the slices');
    `
  );
  assertIsolatedNodeImport(
    'shared rendering helpers answer without a document',
    `
      import assert from 'node:assert/strict';
      import { html } from 'lit';
      import { render } from '@lit-labs/ssr';
      import { collectResult } from '@lit-labs/ssr/lib/render-result.js';
      import { safeDeepActiveElement } from './dist/internal/active-element.js';
      import { getScratchCtx } from './dist/internal/canvas.js';
      import { nextHostUpdateOpportunity } from './dist/internal/focus-navigation.js';
      import { prefersReducedMotion } from './dist/internal/motion.js';
      import { safeMediaSrc } from './dist/internal/safe-url.js';
      import { supportsCustomHighlights } from './dist/internal/text-highlights.js';
      import { progressiveMarkdownBlocks } from './dist/components/conversation/markdown/markdown-live-blocks.js';
      import { loadPdfJsDeps } from './dist/components/viewers/pdf-viewer/pdf-loader.js';

      assert.equal(safeDeepActiveElement({ activeElement: { nodeType: 1 } }), null);
      assert.equal(getScratchCtx(), null);
      assert.equal(prefersReducedMotion(), false);
      assert.equal(supportsCustomHighlights(), false);
      assert.equal(await nextHostUpdateOpportunity(), undefined);
      assert.equal(safeMediaSrc('app://host/clip.mp4'), null, 'no page vouches for a custom scheme');
      const blocks = [{ html: '<p>One</p>' }, { html: '<p>Two</p>' }];
      const markup = await collectResult(render(html\`<div>\${progressiveMarkdownBlocks(blocks, 1, 0)}</div>\`));
      assert.match(markup, /<p>One<\\/p>.*<p>Two<\\/p>/s);

      const worker = async (src) => {
        const pdf = { GlobalWorkerOptions: { workerSrc: '' }, getDocument() {} };
        await loadPdfJsDeps(async () => pdf, () => null, src);
        return pdf.GlobalWorkerOptions.workerSrc;
      };
      assert.equal(await worker('https://example.test/pdf.worker.mjs'), 'https://example.test/pdf.worker.mjs');
      assert.equal(await worker('/assets/pdf.worker.mjs'), '', 'a relative address has no page to resolve against');
    `
  );
}
