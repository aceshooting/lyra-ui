import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { render, type TemplateResult } from 'lit';
import type { LyraDiffView } from '../../utility/diff-view/diff-view.class.js';
import jsGrammar from 'shiki/langs/javascript.mjs';
import '../../lr-document-compare.js';
import type { LyraDocumentCompare } from '../../lr-document-compare.js';
import type { LyraDocumentPreview } from '../document-preview/document-preview.class.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { stubClipboard } from '../../../../test/clipboard.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-document-compare', 'sync-scroll');

describe('lr-document-compare', () => {
  it('normalizes unsupported view and diff-layout attributes and untyped property writes', async () => {
    const el = (await fixture(html`
      <lr-document-compare view="columns" diff-layout="columns"></lr-document-compare>
    `)) as LyraDocumentCompare;
    expect(el.view).to.equal('diff');
    expect(el.getAttribute('view')).to.equal('diff');
    expect(el.diffLayout).to.equal('unified');
    expect(el.getAttribute('diff-layout')).to.equal('unified');

    el.view = 'side-by-side';
    el.diffLayout = 'split';
    await el.updateComplete;
    const foreign = el as unknown as Record<string, unknown>;
    foreign['view'] = 'columns';
    foreign['diffLayout'] = 'columns';
    await el.updateComplete;
    expect(el.view).to.equal('diff');
    expect(el.getAttribute('view')).to.equal('diff');
    expect(el.diffLayout).to.equal('unified');
    expect(el.getAttribute('diff-layout')).to.equal('unified');
    expect(el.shadowRoot!.querySelector('lr-diff-view')).to.not.equal(null);
  });

  it('makes a nonempty host aria-label the sole semantic owner and restores the shadow group dynamically', async () => {
    const el = (await fixture(html`
      <lr-document-compare aria-label="Release comparison"></lr-document-compare>
    `)) as LyraDocumentCompare;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(el.getAttribute('aria-label')).to.equal('Release comparison');
    expect(base.hasAttribute('role')).to.be.false;
    expect(base.hasAttribute('aria-label')).to.be.false;

    el.setAttribute('aria-label', '');
    await el.updateComplete;
    expect(base.getAttribute('role')).to.equal('group');
    expect(base.getAttribute('aria-label')).to.equal('');

    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(base.getAttribute('role')).to.equal('group');
    expect(base.getAttribute('aria-label')).to.equal('Document comparison');
  });

  it('projects document versions through own data descriptors before identity, labels, and child props read them', async () => {
    let getterCalls = 0;
    const hostileVersion = Object.defineProperties(
      { id: 'unsafe', name: 'Unsafe' },
      {
        text: {
          enumerable: true,
          get() {
            getterCalls += 1;
            throw new Error('document text accessor must not run');
          },
        },
      },
    );
    const el = await fixture<LyraDocumentCompare>(html`<lr-document-compare></lr-document-compare>`);
    (el as unknown as { oldVersion: unknown }).oldVersion = hostileVersion;
    el.newVersion = { id: 'safe', name: 'Safe', text: 'retained text' };
    await el.updateComplete;

    const diff = el.shadowRoot!.querySelector('lr-diff-view') as HTMLElement & {
      oldText: string;
      newText: string;
    };
    expect(diff.oldText).to.equal('');
    expect(diff.newText).to.equal('retained text');
    expect(getterCalls).to.equal(0);
  });

  it('copies document fields once so a later source mutation cannot change a rendered diff', async () => {
    const version = { id: 'old', name: 'Old', text: 'before mutation' };
    const el = await fixture<LyraDocumentCompare>(html`<lr-document-compare></lr-document-compare>`);
    el.oldVersion = version;
    await el.updateComplete;

    version.text = 'after mutation';
    el.copyable = true;
    await el.updateComplete;

    const diff = el.shadowRoot!.querySelector('lr-diff-view') as HTMLElement & { oldText: string };
    expect(diff.oldText).to.equal('before mutation');
  });

  for (const side of ['oldVersion', 'newVersion'] as const) {
    it(`clears an invalid ${side} without changing the other document and accepts a later replacement`, async () => {
      let accessorReads = 0;
      const revoked = Proxy.revocable({ id: 'revoked', name: 'Revoked' }, {});
      revoked.revoke();
      const invalid: unknown[] = [
        null, [], 3, 'document', {},
        { id: 'missing-name' }, { name: 'Missing id' },
        { id: 1, name: 'Numeric id' }, { id: 'numeric-name', name: 2 },
        Object.create({ id: 'inherited', name: 'Inherited' }),
        Object.defineProperty({ name: 'Accessor' }, 'id', {
          get: () => { accessorReads++; throw new Error('id must not be evaluated'); },
        }),
        new Proxy({}, { getOwnPropertyDescriptor: () => { throw new Error('unreadable document'); } }),
        revoked.proxy,
      ];
      const el = await fixture<LyraDocumentCompare>(html`<lr-document-compare
        .oldVersion=${{ id: 'old', name: 'Old', text: 'previous text' }}
        .newVersion=${{ id: 'new', name: 'New', text: 'current text' }}
      ></lr-document-compare>`);
      const otherSide = side === 'oldVersion' ? 'newVersion' : 'oldVersion';
      const otherVersion = el[otherSide];
      const textKey = side === 'oldVersion' ? 'oldText' : 'newText';
      const otherTextKey = side === 'oldVersion' ? 'newText' : 'oldText';
      for (const candidate of invalid) {
        el[side] = { id: 'valid', name: 'Valid', text: 'text to remove' };
        await el.updateComplete;
        Reflect.set(el, side, candidate);
        await el.updateComplete;
        const diff = el.shadowRoot!.querySelector<LyraDiffView>('lr-diff-view')!;
        expect(el[side]).to.equal(undefined);
        expect(diff[textKey]).to.equal('');
        expect(el[otherSide] === otherVersion).to.equal(true);
        expect(diff[otherTextKey]).to.equal(side === 'oldVersion' ? 'current text' : 'previous text');
      }
      expect(accessorReads).to.equal(0);
      el[side] = { id: 'replacement', name: 'Replacement', text: 'replacement text' };
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector<LyraDiffView>('lr-diff-view')![textKey]).to.equal('replacement text');
    });
  }

  describe('view="diff" (default)', () => {
    it('renders an internal lr-diff-view forwarding oldVersion.text/newVersion.text', async () => {
      const el = (await fixture(html`
        <lr-document-compare
          .oldVersion=${{ id: 'v1', name: 'v1', text: 'a\nb' }}
          .newVersion=${{ id: 'v2', name: 'v2', text: 'a\nc' }}
        ></lr-document-compare>
      `)) as LyraDocumentCompare;
      expect(el.view).to.equal('diff');
      const diff = el.shadowRoot!.querySelector('lr-diff-view') as HTMLElement & { oldText: string; newText: string };
      expect((diff) != null).to.equal(true);
      expect(diff.oldText).to.equal('a\nb');
      expect(diff.newText).to.equal('a\nc');
      expect((el.shadowRoot!.querySelector('[part="panes"]')) == null).to.be.true;
    });

    it('treats a missing oldVersion/newVersion as empty diff text rather than throwing', async () => {
      const el = (await fixture(html`<lr-document-compare></lr-document-compare>`)) as LyraDocumentCompare;
      const diff = el.shadowRoot!.querySelector('lr-diff-view') as HTMLElement & { oldText: string; newText: string };
      expect(diff.oldText).to.equal('');
      expect(diff.newText).to.equal('');
    });

    it('forwards anchor, scrollToAnchor() and search to the diff view', async () => {
      const el = await fixture<LyraDocumentCompare>(html`
        <lr-document-compare
          .oldVersion=${{ id: 'v1', name: 'v1', text: 'alpha\nbeta' }}
          .newVersion=${{ id: 'v2', name: 'v2', text: 'alpha\ngamma' }}
        ></lr-document-compare>
      `);
      const diff = el.shadowRoot!.querySelector('lr-diff-view') as LyraDiffView;
      const anchors: unknown[] = [];
      diff.scrollToAnchor = async (anchor) => {
        anchors.push(anchor);
        return true;
      };
      el.anchor = { kind: 'line-range', start: 2 };
      await el.updateComplete;
      await diff.updateComplete;
      expect(await el.scrollToAnchor('again')).to.equal(true);
      expect(anchors).to.deep.equal([{ kind: 'line-range', start: 2 }, 'again']);
      const searched = oneEvent(el, 'lr-search-change');
      expect(await el.search('gamma')).to.equal(1);
      expect((await searched).detail.matchCount).to.equal(1);
      expect(await el.searchNext()).to.equal(true);
      expect(await el.searchPrevious()).to.equal(true);
      el.clearSearch();
      const retired = el.search('gamma');
      el.clearSearch();
      expect(await retired).to.equal(0);

      const target = diff;
      let finish!: (count: number) => void;
      let begin!: () => void;
      const started = new Promise<void>(resolve => { begin = resolve; });
      target.search = () => new Promise<number>(resolve => { finish = resolve; begin(); });
      const pending = el.search('pending');
      await started;
      el.clearSearch();
      finish(5);
      expect(await pending).to.equal(0);
      expect(await el.searchNext()).to.equal(false);
      el.view = 'side-by-side';
      await el.updateComplete;
      expect(await el.search('gamma')).to.equal(0);
      expect(await el.searchNext()).to.equal(false);
      expect(await el.searchPrevious()).to.equal(false);
    });

    it('preserves an explicitly empty host aria-label on the comparison group', async () => {
      const el = (await fixture(html`<lr-document-compare aria-label=""></lr-document-compare>`)) as LyraDocumentCompare;
      const base = el.shadowRoot!.querySelector('[part="base"]')!;
      expect(base.hasAttribute('aria-label')).to.be.true;
      expect(base.getAttribute('aria-label')).to.equal('');
    });

  it('forwards diff-layout, copyable, language, and languages to the internal lr-diff-view', async () => {
      const el = (await fixture(html`
        <lr-document-compare
          diff-layout="split"
          copyable
          language="js"
          .languages=${{ js: jsGrammar }}
          .oldVersion=${{ id: 'v1', name: 'v1', text: 'a' }}
          .newVersion=${{ id: 'v2', name: 'v2', text: 'b' }}
        ></lr-document-compare>
      `)) as LyraDocumentCompare;
      const diff = el.shadowRoot!.querySelector('lr-diff-view') as HTMLElement & {
        layout: string;
        copyable: boolean;
        language: string;
        languages: unknown;
      };
      expect(diff.layout).to.equal('split');
      expect(diff.copyable).to.be.true;
      expect(diff.language).to.equal('js');
      expect(diff.languages).to.deep.equal({ js: jsGrammar });
    });

    it('contains malformed runtime language values before the diff view can coerce or load them', async () => {
      let conversionCalls = 0;
      const malformedLanguage = {
        toString() {
          conversionCalls += 1;
          throw new Error('language coercion must not run');
        },
      };
      const el = await fixture<LyraDocumentCompare>(html`<lr-document-compare></lr-document-compare>`);
      (el as unknown as Record<string, unknown>)['language'] = malformedLanguage;
      await el.updateComplete;

      const diff = el.shadowRoot!.querySelector('lr-diff-view') as HTMLElement & { language: string };
      expect(el.language).to.equal('');
      expect(diff.language).to.equal('');
      expect(conversionCalls).to.equal(0);
    });

    it('bubbles lr-copy unchanged from the internal lr-diff-view', async () => {
      const restoreClipboard = stubClipboard(navigator, { writeText: () => Promise.resolve() });
      try {
        const el = (await fixture(html`
          <lr-document-compare
            copyable
            .oldVersion=${{ id: 'v1', name: 'v1', text: 'a' }}
            .newVersion=${{ id: 'v2', name: 'v2', text: 'b' }}
          ></lr-document-compare>
        `)) as LyraDocumentCompare;
        await el.updateComplete;
        const diff = el.shadowRoot!.querySelector('lr-diff-view') as HTMLElement & {
          updateComplete: Promise<unknown>;
        };
        await diff.updateComplete;
        const copied = oneEvent(el, 'lr-copy');
        (diff.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement).click();
        const event = await copied;
        expect(event.detail).to.deep.equal({ ok: true, text: '- a\n+ b' });
        expect(Object.isFrozen(event.detail)).to.equal(true);
      } finally {
        restoreClipboard();
      }
    });
  });

  describe('view="side-by-side"', () => {
    it('renders pane-old/pane-new, each wrapping an lr-document-preview fed from oldVersion/newVersion', async () => {
      const el = (await fixture(html`
        <lr-document-compare
          view="side-by-side"
          .oldVersion=${{ id: 'v1', name: 'Draft', mimeType: 'image/png', uri: 'https://example.test/a.png' }}
          .newVersion=${{ id: 'v2', name: 'Final', mimeType: 'image/png', uri: 'https://example.test/b.png' }}
        ></lr-document-compare>
      `)) as LyraDocumentCompare;
      await el.updateComplete;
      const paneOld = el.shadowRoot!.querySelector('[part="pane-old"]')!;
      const paneNew = el.shadowRoot!.querySelector('[part="pane-new"]')!;
      const previewOld = paneOld.querySelector('lr-document-preview') as LyraDocumentPreview;
      const previewNew = paneNew.querySelector('lr-document-preview') as LyraDocumentPreview;
      expect(previewOld.filename).to.equal('Draft');
      expect(previewOld.mimeType).to.equal('image/png');
      expect(previewOld.src).to.equal('https://example.test/a.png');
      expect(previewNew.filename).to.equal('Final');
      expect(previewNew.src).to.equal('https://example.test/b.png');
      expect((el.shadowRoot!.querySelector('lr-diff-view')) == null).to.be.true;
    });

    it('labels each pane from version.name, falling back to version.version, then a localized default', async () => {
      const el = (await fixture(html`
        <lr-document-compare
          view="side-by-side"
          .oldVersion=${{ id: 'v1', name: '', version: 'rev-3' }}
        ></lr-document-compare>
      `)) as LyraDocumentCompare;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="pane-old"]')!.getAttribute('aria-label')).to.equal('rev-3');
      expect(el.shadowRoot!.querySelector('[part="pane-new"]')!.getAttribute('aria-label')).to.equal('New version');
    });

    it('renders a placeholder pane when oldVersion/newVersion is unset, instead of an empty lr-document-preview', async () => {
      const el = (await fixture(html`<lr-document-compare view="side-by-side"></lr-document-compare>`)) as LyraDocumentCompare;
      await el.updateComplete;
      const paneOld = el.shadowRoot!.querySelector('[part="pane-old"]')!;
      expect((paneOld.querySelector('lr-document-preview')) == null).to.be.true;
      expect(paneOld.querySelector('[part="pane-empty"]')).to.exist;
    });

    it('falls back to the built-in English pane labels and honors a strings override', async () => {
      const el = (await fixture(html`<lr-document-compare view="side-by-side"></lr-document-compare>`)) as LyraDocumentCompare;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="pane-old"]')!.getAttribute('aria-label')).to.equal('Old version');
      expect(el.shadowRoot!.querySelector('[part="pane-new"]')!.getAttribute('aria-label')).to.equal('New version');
      el.strings = { documentCompareOldVersion: 'Version précédente' };
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="pane-old"]')!.getAttribute('aria-label')).to.equal('Version précédente');
    });

    it('keeps stacked panes at their natural content height instead of the stale row-mode flex-basis at a narrow allocation', async () => {
      const el = (await fixture(html`
        <lr-document-compare view="side-by-side" style="inline-size: 300px;"></lr-document-compare>
      `)) as LyraDocumentCompare;
      await el.updateComplete;
      const panes = el.shadowRoot!.querySelector('[part="panes"]') as HTMLElement;
      expect(getComputedStyle(panes).flexDirection).to.equal('column');
      const paneOld = el.shadowRoot!.querySelector('[part="pane-old"]') as HTMLElement;
      const paneNew = el.shadowRoot!.querySelector('[part="pane-new"]') as HTMLElement;
      expect(paneOld.clientHeight, 'pane-old fits its placeholder text without clipping').to.be.at.least(paneOld.scrollHeight - 1);
      expect(paneNew.clientHeight, 'pane-new fits its placeholder text without clipping').to.be.at.least(paneNew.scrollHeight - 1);
    });
  });

  describe('scroll sync', () => {
    /** `aliasSyncScroll` authors the deprecated `sync-scroll` attribute instead; the caller owns
     *  capturing the deprecation warning that writing it issues. */
    async function sideBySideFixture(
      withoutSyncScroll = false,
      aliasSyncScroll?: 'true' | 'false',
    ): Promise<LyraDocumentCompare> {
      const el = (await fixture(html`
        <lr-document-compare
          view="side-by-side"
          ?without-sync-scroll=${withoutSyncScroll}
          sync-scroll=${ifDefined(aliasSyncScroll)}
          .oldVersion=${{ id: 'v1', name: 'Old', mimeType: 'application/octet-stream' }}
          .newVersion=${{ id: 'v2', name: 'New', mimeType: 'application/octet-stream' }}
        ></lr-document-compare>
      `)) as LyraDocumentCompare;
      await el.updateComplete;
      const paneOld = el.shadowRoot!.querySelector('[part="pane-old"]') as HTMLElement;
      const paneNew = el.shadowRoot!.querySelector('[part="pane-new"]') as HTMLElement;
      const previewOld = paneOld.querySelector('lr-document-preview') as HTMLElement;
      const previewNew = paneNew.querySelector('lr-document-preview') as HTMLElement;
      paneOld.style.maxBlockSize = '100px';
      paneNew.style.maxBlockSize = '100px';
      previewOld.style.minBlockSize = '600px';
      previewNew.style.minBlockSize = '300px';
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return el;
    }

    it('defaults without-sync-scroll to false (unset regression)', async () => {
      const el = (await fixture(html`<lr-document-compare></lr-document-compare>`)) as LyraDocumentCompare;
      expect(el.withoutSyncScroll).to.be.false;
    });

    it('ignores the retired sync-scroll attribute and property while preserving canonical scroll controls', async () => {
      const legacy = await sideBySideFixture(false, 'false');
      Reflect.set(legacy, 'syncScroll', false);
      await legacy.updateComplete;
      expect(legacy.withoutSyncScroll).to.be.false;
      const oldPane = legacy.shadowRoot!.querySelector('[part="pane-old"]') as HTMLElement;
      const newPane = legacy.shadowRoot!.querySelector('[part="pane-new"]') as HTMLElement;
      oldPane.scrollTop = oldPane.scrollHeight - oldPane.clientHeight;
      oldPane.dispatchEvent(new Event('scroll'));
      expect(newPane.scrollTop).to.be.closeTo(newPane.scrollHeight - newPane.clientHeight, 1);

      const canonical = await sideBySideFixture(true);
      expect(canonical.withoutSyncScroll).to.be.true;
      const canonicalOld = canonical.shadowRoot!.querySelector('[part="pane-old"]') as HTMLElement;
      const canonicalNew = canonical.shadowRoot!.querySelector('[part="pane-new"]') as HTMLElement;
      canonicalOld.scrollTop = canonicalOld.scrollHeight - canonicalOld.clientHeight;
      canonicalOld.dispatchEvent(new Event('scroll'));
      expect(canonicalNew.scrollTop).to.equal(0);
    });

    it('proportionally mirrors scroll position from pane-old to pane-new by default', async () => {
      const el = await sideBySideFixture();
      const paneOld = el.shadowRoot!.querySelector('[part="pane-old"]') as HTMLElement;
      const paneNew = el.shadowRoot!.querySelector('[part="pane-new"]') as HTMLElement;
      const oldMax = paneOld.scrollHeight - paneOld.clientHeight;
      const newMax = paneNew.scrollHeight - paneNew.clientHeight;
      expect(oldMax).to.be.greaterThan(0);
      expect(newMax).to.be.greaterThan(0);

      paneOld.scrollTop = oldMax; // scroll old pane fully to the end (fraction = 1)
      paneOld.dispatchEvent(new Event('scroll'));
      expect(paneNew.scrollTop).to.be.closeTo(newMax, 1);
    });

    it('mirrors scroll position from pane-new to pane-old too', async () => {
      const el = await sideBySideFixture();
      const paneOld = el.shadowRoot!.querySelector('[part="pane-old"]') as HTMLElement;
      const paneNew = el.shadowRoot!.querySelector('[part="pane-new"]') as HTMLElement;
      const oldMax = paneOld.scrollHeight - paneOld.clientHeight;
      const newMax = paneNew.scrollHeight - paneNew.clientHeight;

      paneNew.scrollTop = newMax * 0.5;
      paneNew.dispatchEvent(new Event('scroll'));
      expect(paneOld.scrollTop).to.be.closeTo(oldMax * 0.5, 2);
    });

    it('does not mirror scroll position with without-sync-scroll', async () => {
      const el = await sideBySideFixture(true);
      expect(el.withoutSyncScroll).to.be.true;
      const paneOld = el.shadowRoot!.querySelector('[part="pane-old"]') as HTMLElement;
      const paneNew = el.shadowRoot!.querySelector('[part="pane-new"]') as HTMLElement;
      const oldMax = paneOld.scrollHeight - paneOld.clientHeight;

      paneOld.scrollTop = oldMax;
      paneOld.dispatchEvent(new Event('scroll'));
      expect(paneNew.scrollTop).to.equal(0);
    });

    it('resets both panes when one source identity changes while scroll sync is enabled', async () => {
      const el = await sideBySideFixture();
      const paneOld = el.shadowRoot!.querySelector('[part="pane-old"]') as HTMLElement;
      const paneNew = el.shadowRoot!.querySelector('[part="pane-new"]') as HTMLElement;
      paneOld.scrollTop = 60;
      paneNew.scrollTop = 40;
      el.oldVersion = { id: 'replacement', name: 'Replacement', mimeType: 'application/octet-stream' };
      await el.updateComplete;
      expect(paneOld.scrollTop).to.equal(0);
      expect(paneNew.scrollTop).to.equal(0);
    });

    it('resets only the replaced pane when scroll sync is disabled', async () => {
      const el = await sideBySideFixture(true);
      const paneOld = el.shadowRoot!.querySelector('[part="pane-old"]') as HTMLElement;
      const paneNew = el.shadowRoot!.querySelector('[part="pane-new"]') as HTMLElement;
      paneOld.scrollTop = 60;
      paneNew.scrollTop = 40;
      el.oldVersion = { id: 'replacement', name: 'Replacement', mimeType: 'application/octet-stream' };
      await el.updateComplete;
      expect(paneOld.scrollTop).to.equal(0);
      expect(paneNew.scrollTop).to.equal(40);
    });

    it('preserves reading position across a same-identity model refresh', async () => {
      const el = await sideBySideFixture(true);
      const paneOld = el.shadowRoot!.querySelector('[part="pane-old"]') as HTMLElement;
      const paneNew = el.shadowRoot!.querySelector('[part="pane-new"]') as HTMLElement;
      paneOld.scrollTop = 60;
      paneNew.scrollTop = 40;
      el.oldVersion = {
        id: 'v1',
        name: 'Old',
        mimeType: 'application/octet-stream',
        highlights: [{ id: 'fresh', anchor: { kind: 'region', rect: { x: 1, y: 1, width: 1, height: 1 } } }],
      };
      await el.updateComplete;
      expect(paneOld.scrollTop).to.equal(60);
      expect(paneNew.scrollTop).to.equal(40);
    });

    it('lets an active shared anchor win over source-replacement scroll reset', async () => {
      const el = await sideBySideFixture();
      const paneOld = el.shadowRoot!.querySelector('[part="pane-old"]') as HTMLElement;
      const paneNew = el.shadowRoot!.querySelector('[part="pane-new"]') as HTMLElement;
      const previewOld = paneOld.querySelector('lr-document-preview') as LyraDocumentPreview;
      const previewNew = paneNew.querySelector('lr-document-preview') as LyraDocumentPreview;
      paneOld.scrollTop = 60;
      paneNew.scrollTop = 40;
      let jumps = 0;
      previewOld.scrollToAnchor = async () => { jumps++; return true; };
      previewNew.scrollToAnchor = async () => { jumps++; return true; };
      el.anchor = 'target';
      el.oldVersion = { id: 'replacement', name: 'Replacement', mimeType: 'application/octet-stream' };
      await el.updateComplete;
      expect(jumps).to.equal(2);
      expect(paneOld.scrollTop).to.equal(60);
      expect(paneNew.scrollTop).to.equal(40);
    });

    it('suppresses the immediate echo so mirroring pane-old -> pane-new does not bounce back to pane-old', async () => {
      const el = await sideBySideFixture();
      const paneOld = el.shadowRoot!.querySelector('[part="pane-old"]') as HTMLElement;
      const paneNew = el.shadowRoot!.querySelector('[part="pane-new"]') as HTMLElement;
      const oldMax = paneOld.scrollHeight - paneOld.clientHeight;

      paneOld.scrollTop = oldMax;
      paneOld.dispatchEvent(new Event('scroll'));
      // The programmatic scrollTop assignment above synchronously fires pane-new's own 'scroll'
      // listener too (real browser behavior) -- without a suppression guard that would bounce a
      // second, fraction-based write back onto pane-old and drift it away from `oldMax`.
      paneNew.dispatchEvent(new Event('scroll'));
      expect(paneOld.scrollTop).to.equal(oldMax);
    });

    it('cancels a pending scroll-sync frame through its scheduling window when adopted', async () => {
      const el = await sideBySideFixture();
      const paneOld = el.shadowRoot!.querySelector('[part="pane-old"]') as HTMLElement;
      const paneNew = el.shadowRoot!.querySelector('[part="pane-new"]') as HTMLElement;
      Object.defineProperties(paneOld, {
        scrollHeight: { configurable: true, value: 600 },
        clientHeight: { configurable: true, value: 100 },
      });
      Object.defineProperties(paneNew, {
        scrollHeight: { configurable: true, value: 300 },
        clientHeight: { configurable: true, value: 100 },
      });
      const oldMax = paneOld.scrollHeight - paneOld.clientHeight;
      const iframe = document.createElement('iframe');
      document.body.append(iframe);
      const frameDocument = iframe.contentDocument!;
      const frameWindow = iframe.contentWindow!;
      const originalRequest = window.requestAnimationFrame;
      const originalCancel = window.cancelAnimationFrame;
      const originalFrameRequest = frameWindow.requestAnimationFrame;
      const originalFrameCancel = frameWindow.cancelAnimationFrame;
      const cancelled: number[] = [];
      let nextHandle = 500;
      let frameRequests = 0;
      window.requestAnimationFrame = (() => ++nextHandle) as typeof window.requestAnimationFrame;
      window.cancelAnimationFrame = ((handle: number) => { cancelled.push(handle); }) as typeof window.cancelAnimationFrame;
      frameWindow.requestAnimationFrame = (() => {
        frameRequests++;
        return ++nextHandle;
      }) as typeof frameWindow.requestAnimationFrame;
      frameWindow.cancelAnimationFrame = (() => undefined) as typeof frameWindow.cancelAnimationFrame;
      try {
        paneOld.scrollTop = oldMax;
        paneOld.dispatchEvent(new Event('scroll'));
        const oldOwnerHandle = nextHandle;

        frameDocument.body.append(el);
        expect(cancelled).to.include(oldOwnerHandle);

        // Adoption must also clear the suppression guard so a scroll in the new document can
        // schedule against that document's animation clock.
        const frameRequestsBeforeScroll = frameRequests;
        paneOld.scrollTop = oldMax * 0.5;
        paneOld.dispatchEvent(new frameWindow.Event('scroll'));
        expect(frameRequests).to.equal(frameRequestsBeforeScroll + 1);
      } finally {
        el.remove();
        window.requestAnimationFrame = originalRequest;
        window.cancelAnimationFrame = originalCancel;
        frameWindow.requestAnimationFrame = originalFrameRequest;
        frameWindow.cancelAnimationFrame = originalFrameCancel;
        iframe.remove();
      }
    });
  });

  describe('synchronized highlight anchors (side-by-side)', () => {
    const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

    function highlightsFixture(): Promise<LyraDocumentCompare> {
      return fixture(html`
        <lr-document-compare
          view="side-by-side"
          .oldVersion=${{
            id: 'v1',
            name: 'Old',
            mimeType: 'image/png',
            uri: PIXEL,
            highlights: [{ id: 'h1', anchor: { kind: 'region', rect: { x: 10, y: 10, width: 20, height: 20 } } }],
          }}
          .newVersion=${{
            id: 'v2',
            name: 'New',
            mimeType: 'image/png',
            uri: PIXEL,
            highlights: [{ id: 'h1', anchor: { kind: 'region', rect: { x: 40, y: 40, width: 20, height: 20 } } }],
          }}
        ></lr-document-compare>
      `);
    }

    it('scrolls the matching highlight on the other pane when a highlight is activated', async () => {
      const el = await highlightsFixture();
      await el.updateComplete;
      const previewOld = el.shadowRoot!.querySelector('[part="pane-old"] lr-document-preview') as LyraDocumentPreview;
      const previewNew = el.shadowRoot!.querySelector('[part="pane-new"] lr-document-preview') as LyraDocumentPreview;
      let calledWith: unknown;
      previewNew.scrollToAnchor = async (target: unknown) => {
        calledWith = target;
        return true;
      };
      const target = previewOld.shadowRoot!.querySelector('[part="region-highlight-target"]') as HTMLButtonElement;
      target.click();
      expect(calledWith).to.equal('h1');
    });

    it('matches the other pane through its normalized first-wins highlight identities', async () => {
      const el = await highlightsFixture();
      if (el.newVersion === undefined) throw new Error('Expected a new document version');
      el.newVersion = {
        ...el.newVersion,
        highlights: [
          { id: ' h1 ', label: 'First', anchor: { kind: 'region', rect: { x: 40, y: 40, width: 20, height: 20 } } },
          { id: '\th1\t', label: 'Later duplicate', anchor: { kind: 'region', rect: { x: 60, y: 60, width: 20, height: 20 } } },
        ],
      };
      await el.updateComplete;
      const previewOld = el.shadowRoot!.querySelector('[part="pane-old"] lr-document-preview') as LyraDocumentPreview;
      const previewNew = el.shadowRoot!.querySelector('[part="pane-new"] lr-document-preview') as LyraDocumentPreview;
      await previewNew.updateComplete;
      expect(previewNew.highlights.map((highlight) => highlight.id)).to.deep.equal(['h1']);
      let calledWith: unknown;
      previewNew.scrollToAnchor = async (target: unknown) => {
        calledWith = target;
        return true;
      };

      const target = previewOld.shadowRoot!.querySelector('[part="region-highlight-target"]') as HTMLButtonElement;
      target.click();
      expect(calledWith).to.equal('h1');
    });

    it('scrolls the old pane when a highlight on the new pane is activated', async () => {
      const el = (await fixture(html`
        <lr-document-compare
          view="side-by-side"
          .oldVersion=${{ id: 'v1', name: 'Old', mimeType: 'image/png', uri: PIXEL,
            highlights: [{ id: 'h1', anchor: { kind: 'region', rect: { x: 10, y: 10, width: 20, height: 20 } } }] }}
          .newVersion=${{ id: 'v2', name: 'New', mimeType: 'image/png', uri: PIXEL,
            highlights: [{ id: 'h1', anchor: { kind: 'region', rect: { x: 40, y: 40, width: 20, height: 20 } } }] }}
        ></lr-document-compare>
      `)) as LyraDocumentCompare;
      await el.updateComplete;
      const previewOld = el.shadowRoot!.querySelector('[part="pane-old"] lr-document-preview') as LyraDocumentPreview;
      const previewNew = el.shadowRoot!.querySelector('[part="pane-new"] lr-document-preview') as LyraDocumentPreview;
      await previewNew.updateComplete;
      let calledWith: unknown;
      previewOld.scrollToAnchor = async (target: unknown) => {
        calledWith = target;
        return true;
      };
      const target = previewNew.shadowRoot!.querySelector('[part="region-highlight-target"]') as HTMLButtonElement;
      target.click();
      expect(calledWith).to.equal('h1');
    });

    it('does nothing on the other pane when no highlight with the same id exists there', async () => {
      const el = await highlightsFixture();
      await el.updateComplete;
      // Mutate the source-of-truth `newVersion` prop itself (not the child element directly) --
      // document-compare's own id-match check reads `this.newVersion.highlights`, and a render
      // cascades the new value down to the child, so this is the realistic way a host would
      // change which highlights are matchable.
      if (el.newVersion === undefined) throw new Error('Expected a new document version');
      el.newVersion = {
        ...el.newVersion,
        highlights: [{ id: 'other-id', anchor: { kind: 'region', rect: { x: 0, y: 0, width: 5, height: 5 } } }],
      };
      await el.updateComplete;
      const previewOld = el.shadowRoot!.querySelector('[part="pane-old"] lr-document-preview') as LyraDocumentPreview;
      const previewNew = el.shadowRoot!.querySelector('[part="pane-new"] lr-document-preview') as LyraDocumentPreview;
      let called = false;
      previewNew.scrollToAnchor = async () => {
        called = true;
        return true;
      };
      const target = previewOld.shadowRoot!.querySelector('[part="region-highlight-target"]') as HTMLButtonElement;
      target.click();
      expect(called).to.be.false;
    });

    it('bubbles lr-highlight-activate unchanged (detail: {highlightId}) up through lr-document-compare', async () => {
      const el = await highlightsFixture();
      await el.updateComplete;
      const previewOld = el.shadowRoot!.querySelector('[part="pane-old"] lr-document-preview') as LyraDocumentPreview;
      const target = previewOld.shadowRoot!.querySelector('[part="region-highlight-target"]') as HTMLButtonElement;
      setTimeout(() => target.click());
      const ev = await oneEvent(el, 'lr-highlight-activate');
      expect(ev.detail).to.deep.equal({ highlightId: 'h1' });
    });
  });

  describe('anchor property', () => {
    it('forwards a shared anchor to both panes scrollToAnchor() in side-by-side view', async () => {
      const el = (await fixture(html`
        <lr-document-compare
          view="side-by-side"
          .oldVersion=${{ id: 'v1', name: 'Old', mimeType: 'image/png', uri: 'https://example.test/a.png' }}
          .newVersion=${{ id: 'v2', name: 'New', mimeType: 'image/png', uri: 'https://example.test/b.png' }}
        ></lr-document-compare>
      `)) as LyraDocumentCompare;
      await el.updateComplete;
      const previewOld = el.shadowRoot!.querySelector('[part="pane-old"] lr-document-preview') as LyraDocumentPreview;
      const previewNew = el.shadowRoot!.querySelector('[part="pane-new"] lr-document-preview') as LyraDocumentPreview;
      const calls: unknown[] = [];
      previewOld.scrollToAnchor = async (t: unknown) => {
        calls.push(['old', t]);
        return true;
      };
      previewNew.scrollToAnchor = async (t: unknown) => {
        calls.push(['new', t]);
        return true;
      };
      el.anchor = 'shared-id';
      await el.updateComplete;
      expect(calls).to.deep.equal([
        ['old', 'shared-id'],
        ['new', 'shared-id'],
      ]);
    });

    it('jumps to an identical anchor again only through scrollToAnchor()', async () => {
      const el = (await fixture(html`
        <lr-document-compare
          view="side-by-side"
          .oldVersion=${{ id: 'v1', name: 'Old' }}
          .newVersion=${{ id: 'v2', name: 'New' }}
        ></lr-document-compare>
      `)) as LyraDocumentCompare;
      await el.updateComplete;
      const previewOld = el.shadowRoot!.querySelector('[part="pane-old"] lr-document-preview') as LyraDocumentPreview;
      let calls = 0;
      previewOld.scrollToAnchor = async () => {
        calls++;
        return true;
      };
      el.anchor = 'same-id';
      await el.updateComplete;
      expect(calls).to.equal(1);
      el.anchor = 'same-id';
      await el.updateComplete;
      expect(calls).to.equal(1);
      expect(await el.scrollToAnchor('same-id')).to.equal(true);
      expect(calls).to.equal(2);
    });

    it('does not re-jump when a host re-renders the same versions and anchor', async () => {
      const oldVersion = { id: 'v1', name: 'Old' };
      const newVersion = { id: 'v2', name: 'New' };
      const host = await fixture<HTMLDivElement>(html`<div></div>`);
      const view = (): TemplateResult => html`<lr-document-compare
        view="side-by-side"
        .oldVersion=${oldVersion}
        .newVersion=${newVersion}
        .anchor=${'h1'}
      ></lr-document-compare>`;
      render(view(), host);
      const el = host.querySelector('lr-document-compare') as LyraDocumentCompare;
      await el.updateComplete;
      let jumps = 0;
      for (const preview of el.shadowRoot!.querySelectorAll('lr-document-preview')) {
        (preview as LyraDocumentPreview).scrollToAnchor = async () => {
          jumps++;
          return true;
        };
      }
      render(view(), host);
      await el.updateComplete;
      expect(jumps).to.equal(0);
    });

    it('applies an existing anchor when a version arrives or is replaced later', async () => {
      const el = (await fixture(html`
        <lr-document-compare
          view="side-by-side"
          .oldVersion=${{ id: 'v1', name: 'Old' }}
        ></lr-document-compare>
      `)) as LyraDocumentCompare;
      await el.updateComplete;
      const preview = el.shadowRoot!.querySelector('lr-document-preview') as LyraDocumentPreview;
      const prototype = Object.getPrototypeOf(preview) as {
        scrollToAnchor(target: unknown): Promise<boolean>;
      };
      const original = prototype.scrollToAnchor;
      const calls: string[] = [];
      prototype.scrollToAnchor = async function (this: LyraDocumentPreview): Promise<boolean> {
        calls.push(this.filename);
        return true;
      };
      try {
        el.anchor = 'shared-id';
        await el.updateComplete;
        calls.length = 0;

        el.newVersion = { id: 'v2', name: 'New' };
        await el.updateComplete;
        expect(calls).to.include('New');

        calls.length = 0;
        el.oldVersion = { id: 'v3', name: 'Replacement' };
        await el.updateComplete;
        expect(calls).to.include('Replacement');
      } finally {
        prototype.scrollToAnchor = original;
      }
    });
  });

  describe('responsive and RTL', () => {
    for (const mode of ['light', 'dark']) {
      it(`paints a rendered hover treatment on each keyboard-focusable pane in ${mode} mode`, async () => {
        const el = await fixture<LyraDocumentCompare>(html`
          <lr-document-compare
            data-lr-theme=${mode}
            view="side-by-side"
            .oldVersion=${{ id: 'old', name: 'Old', text: 'before' }}
            .newVersion=${{ id: 'new', name: 'New', text: 'after' }}
          ></lr-document-compare>
        `);
        for (const part of ['pane-old', 'pane-new']) {
          const pane = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
          const before = getComputedStyle(pane).borderColor;
          try {
            await hoverUntilMatched(pane, 'document-compare pane never registered :hover');
            await waitUntil(
              () => getComputedStyle(pane).borderColor !== before,
              'document-compare pane hover treatment never painted',
            );
          } finally {
            await resetMouse();
          }
        }
      });
    }

    it('keeps each keyboard-focusable pane on the control border, not the subtle tier', async () => {
      // The pane is a scroll region (a tab stop while it overflows) with no fill of its own, so its
      // border is the only resting boundary of a focusable widget (WCAG 2.2 SC 1.4.11) and must not
      // read the decorative --lr-color-border-subtle tier a theme may lighten.
      const el = (await fixture(html`
        <lr-document-compare data-lr-theme-scope
          view="side-by-side"
          style="--lr-theme-color-surface-border: rgb(4, 5, 6); --lr-theme-color-surface-border-subtle: rgb(1, 2, 3)"
          .oldVersion=${{ id: 'old', name: 'Old', text: 'before' }}
          .newVersion=${{ id: 'new', name: 'New', text: 'after' }}
        ></lr-document-compare>
      `)) as LyraDocumentCompare;
      for (const part of ['pane-old', 'pane-new']) {
        const pane = el.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLElement;
        expect(pane.hasAttribute('tabindex'), `${part} fits, so it adds no tab stop`).to.equal(false);
        expect(getComputedStyle(pane).borderTopColor, part).to.equal('rgb(4, 5, 6)');
      }
    });

    it('uses live narrow and wide pane geometry with logical LTR/RTL order', async () => {
      for (const direction of ['ltr', 'rtl']) {
        const narrowWrap = await fixture<HTMLElement>(html`
          <div dir=${direction} style="inline-size: 320px">
            <lr-document-compare
              view="side-by-side"
              .oldVersion=${{ id: 'v1', name: 'Old', text: 'a' }}
              .newVersion=${{ id: 'v2', name: 'New', text: 'b' }}
            ></lr-document-compare>
          </div>
        `);
        const narrow = narrowWrap.querySelector('lr-document-compare') as LyraDocumentCompare;
        await narrow.updateComplete;
        const narrowPanes = narrow.shadowRoot!.querySelector<HTMLElement>('[part="panes"]')!;
        const narrowOld = narrow.shadowRoot!.querySelector<HTMLElement>('[part="pane-old"]')!;
        const narrowNew = narrow.shadowRoot!.querySelector<HTMLElement>('[part="pane-new"]')!;
        const narrowBounds = narrowWrap.getBoundingClientRect();
        expect(getComputedStyle(narrowPanes).flexDirection, `${direction} narrow layout`).to.equal('column');
        expect(narrowOld.getBoundingClientRect().left, `${direction} narrow old containment`).to.be.at.least(narrowBounds.left - 1);
        expect(narrowNew.getBoundingClientRect().right, `${direction} narrow new containment`).to.be.at.most(narrowBounds.right + 1);

        const wideWrap = await fixture<HTMLElement>(html`
          <div dir=${direction} style="inline-size: 800px">
            <lr-document-compare
              view="side-by-side"
              .oldVersion=${{ id: 'v1', name: 'Old', text: 'a' }}
              .newVersion=${{ id: 'v2', name: 'New', text: 'b' }}
            ></lr-document-compare>
          </div>
        `);
        const wide = wideWrap.querySelector('lr-document-compare') as LyraDocumentCompare;
        await wide.updateComplete;
        const widePanes = wide.shadowRoot!.querySelector<HTMLElement>('[part="panes"]')!;
        const oldRect = wide.shadowRoot!.querySelector<HTMLElement>('[part="pane-old"]')!.getBoundingClientRect();
        const newRect = wide.shadowRoot!.querySelector<HTMLElement>('[part="pane-new"]')!.getBoundingClientRect();
        expect(getComputedStyle(widePanes).flexDirection, `${direction} wide layout`).to.equal('row');
        if (direction === 'ltr') expect(oldRect.left).to.be.at.most(newRect.left);
        else expect(oldRect.right).to.be.at.least(newRect.right);
      }
    });
  });

  describe('accessibility', () => {
    it('is accessible in diff view', async () => {
      const el = await fixture<LyraDocumentCompare>(html`
        <lr-document-compare
          .oldVersion=${{ id: 'v1', name: 'v1', text: 'a\nb' }}
          .newVersion=${{ id: 'v2', name: 'v2', text: 'a\nc' }}
        ></lr-document-compare>
      `);
      await expect(el).to.be.accessible();
    });

    it('is accessible in populated side-by-side view, including region highlights', async () => {
      const el = await fixture<LyraDocumentCompare>(html`
        <lr-document-compare
          view="side-by-side"
          .oldVersion=${{
            id: 'v1',
            name: 'Old',
            mimeType: 'image/png',
            uri: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
            highlights: [{ id: 'h1', label: 'Changed', anchor: { kind: 'region', rect: { x: 10, y: 10, width: 20, height: 20 } } }],
          }}
          .newVersion=${{ id: 'v2', name: 'New', mimeType: 'text/plain' }}
        ></lr-document-compare>
      `);
      await el.updateComplete;
      await expect(el).to.be.accessible();
    });
  });

  // Parity with <lr-notebook-viewer>/<lr-pdf-viewer>/<lr-svg-viewer>/<lr-xml-viewer>, which all
  // expose a `max-height` attribute as a declarative alternative to setting their own sizing CSS
  // custom property inline -- <lr-document-compare> only ever offered
  // --lr-document-compare-pane-max-height as an inline style/ancestor rule, with no HTML-attribute
  // equivalent.
  describe('maxHeight', () => {
    it('defaults to unset, leaving --lr-document-compare-pane-max-height at its stylesheet default', async () => {
      const el = (await fixture(html`<lr-document-compare></lr-document-compare>`)) as LyraDocumentCompare;
      expect(el.maxHeight).to.equal('');
      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      expect(base.style.getPropertyValue('--_lr-document-compare-pane-max-height-attr')).to.equal('');
    });

    it('reflects the max-height attribute onto the pane max-height, without writing the public token', async () => {
      const el = (await fixture(html`<lr-document-compare max-height="10rem"></lr-document-compare>`)) as LyraDocumentCompare;
      expect(el.maxHeight).to.equal('10rem');
      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      expect(base.style.getPropertyValue('--_lr-document-compare-pane-max-height-attr').trim()).to.equal('10rem');
    });

    it('updates --lr-document-compare-pane-max-height live when the maxHeight property changes after first render', async () => {
      const el = (await fixture(html`<lr-document-compare></lr-document-compare>`)) as LyraDocumentCompare;
      el.maxHeight = '12rem';
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      expect(base.style.getPropertyValue('--_lr-document-compare-pane-max-height-attr').trim()).to.equal('12rem');
    });

    it('validates maxHeight before assigning the base custom property', async () => {
      const el = (await fixture(html`<lr-document-compare></lr-document-compare>`)) as LyraDocumentCompare;
      el.maxHeight = '10rem;position:fixed';
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      expect(base.style.position).to.equal('');
      expect(base.style.getPropertyValue('--_lr-document-compare-pane-max-height-attr')).to.equal('');
      el.maxHeight = 'calc(10rem + 2px)';
      await el.updateComplete;
      expect(base.style.getPropertyValue('--_lr-document-compare-pane-max-height-attr')).to.equal('calc(10rem + 2px)');
    });

    it('lets the max-height property win over a consumer-set public custom property', async () => {
      // The documented contract is that `max-height` "overrides
      // --lr-document-compare-pane-max-height declaratively". It reaches the pane on a private
      // channel precisely so the component never writes the public token itself -- doing that
      // inline would beat a consumer's own host rule for the same token and invert the cascade
      // they expect. This asserts the rendered result, not the declaration text.
      const el = (await fixture(
        html`<lr-document-compare
          view="side-by-side"
          style="--lr-document-compare-pane-max-height: 30rem"
        ></lr-document-compare>`,
      )) as LyraDocumentCompare;
      await el.updateComplete;
      const pane = el.shadowRoot!.querySelector('[part="pane-old"]') as HTMLElement | null;
      if (!pane) return; // side-by-side panes only render with versions present
      const tokenOnly = getComputedStyle(pane).maxBlockSize;

      el.maxHeight = '10rem';
      await el.updateComplete;
      const withProperty = getComputedStyle(pane).maxBlockSize;
      expect(withProperty === tokenOnly).to.be.false;
    });
  });

  it('reflects copyable and forwards it to the internal diff view', async () => {
    const el = await fixture<LyraDocumentCompare>(html`
      <lr-document-compare
        .oldVersion=${{ id: 'v1', name: 'Old', text: 'before' }}
        .newVersion=${{ id: 'v2', name: 'New', text: 'after' }}
      ></lr-document-compare>
    `);
    await el.updateComplete;
    expect(el.copyable).to.equal(false);
    expect(el.hasAttribute('copyable')).to.equal(false);

    el.copyable = true;
    await el.updateComplete;
    const diff = el.shadowRoot!.querySelector<HTMLElement & { copyable: boolean; updateComplete: Promise<boolean> }>('lr-diff-view')!;
    await diff.updateComplete;
    expect(el.hasAttribute('copyable')).to.equal(true);
    expect(diff.copyable).to.equal(true);
    expect(diff.hasAttribute('copyable')).to.equal(true);

    el.copyable = false;
    await el.updateComplete;
    await diff.updateComplete;
    expect(el.hasAttribute('copyable')).to.equal(false);
    expect(diff.copyable).to.equal(false);
    expect(diff.hasAttribute('copyable')).to.equal(false);
  });
});

it('makes the version panes tab stops only while their content overflows', async () => {
  const el = (await fixture(html`
    <lr-document-compare view="side-by-side" style="--lr-document-compare-pane-max-height: 4rem"
      .oldVersion=${{ id: 'old', name: 'Old', text: 'before' }}
      .newVersion=${{ id: 'new', name: 'New', text: 'after' }}
    ></lr-document-compare>
  `)) as LyraDocumentCompare;
  const stops = () => ['pane-old', 'pane-new'].map((part) => el.shadowRoot!.querySelector(`[part="${part}"]`)!.getAttribute('tabindex'));
  await waitUntil(() => stops().every((stop) => stop === '0'), 'capped panes take a tab stop');
  await expect(el).to.be.accessible();
  el.style.setProperty('--lr-document-compare-pane-max-height', '80rem');
  await waitUntil(() => stops().every((stop) => stop === null), 'panes that fit drop the stop');
});

it('contains revoked and throwing proxies assigned to languages without failing updates', async () => {
  const revoked = Proxy.revocable({ javascript: jsGrammar }, {});
  revoked.revoke();
  const throwingKeys = new Proxy({}, {
    ownKeys() { throw new Error('hostile languages ownKeys'); },
  });
  const throwingDescriptor = new Proxy({ javascript: jsGrammar }, {
    get() { throw new Error('hostile languages read'); },
    getOwnPropertyDescriptor() { throw new Error('hostile languages descriptor'); },
  });
  const el = await fixture<LyraDocumentCompare>(html`
    <lr-document-compare
      .oldVersion=${{ id: 'old', name: 'Old', text: 'const x = 1;' }}
      .newVersion=${{ id: 'new', name: 'New', text: 'const x = 2;' }}
    ></lr-document-compare>
  `);
  const foreign = el as unknown as { languages: unknown };
  foreign.languages = revoked.proxy;
  await el.updateComplete;
  expect(el.languages).to.equal(undefined);

  for (const languages of [5, null, [jsGrammar]]) {
    foreign.languages = languages;
    await el.updateComplete;
    expect(el.languages).to.equal(undefined);
  }

  foreign.languages = throwingKeys;
  await el.updateComplete;
  expect(el.languages).to.equal(undefined);

  foreign.languages = throwingDescriptor;
  await el.updateComplete;
  expect(Object.keys(el.languages ?? {})).to.deep.equal([]);

  el.languages = { javascript: jsGrammar };
  await el.updateComplete;
  expect(Object.keys(el.languages ?? {})).to.deep.equal(['javascript']);
});
