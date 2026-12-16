import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { expectDevWarning } from '../../../test/expected-dev-warnings.js';
import { expectLocaleFallback } from '../../../test/expected-locale-fallbacks.js';
import type { LyraDiffView } from './diff-view/diff-view.class.js';
import type { LyraKnownDate } from './known-date/known-date.class.js';
import { registerLyraLocale } from '../../internal/localization-runtime.js';
import { LYRA_DEFAULT_STRINGS } from '../../internal/localization.js';
import '../lr-copy-button.js';
import '../lr-diff-view.js';
import '../lr-format-date.js';
import '../lr-known-date.js';
import '../lr-relative-time.js';

describe('hydrating time text', () => {
  for (const name of ['lr-format-date', 'lr-relative-time']) {
    it(`${name} repeats the server text first, then shows its own`, async () => {
      expectDevWarning('lyra-hydration:unpatched');
      const wrap = await fixture<HTMLDivElement>(html`<div></div>`);
      const seen: string[] = [];
      let observer: MutationObserver | undefined;
      try {
        wrap.setHTMLUnsafe(`<${name} date="2001-02-03T04:05:06Z"><template shadowrootmode="open"><time datetime="1999-01-01T00:00:00.000Z"><bdi dir="auto">server text</bdi></time></template></${name}>`);
        const el = wrap.firstElementChild!;
        // Recorded synchronously, before the element's first update, so every rendered state is seen.
        const record = () => {
          const time = el.shadowRoot!.querySelector('time');
          const entry = time ? `${time.getAttribute('datetime')} ${time.textContent}` : '';
          if (entry && seen.at(-1) !== entry) seen.push(entry);
        };
        observer = new MutationObserver(record);
        observer.observe(el.shadowRoot!, { subtree: true, childList: true, characterData: true, attributes: true });
        await waitUntil(() => seen.some((entry) => entry.startsWith('2001-02-03T04:05:06.000Z')),
          `the time showed only ${JSON.stringify(seen)}`);
      } finally {
        observer?.disconnect();
      }
      expect(seen[0]).to.equal('1999-01-01T00:00:00.000Z server text');
    });
  }
});

// The German catalog has no names for the three known-date fields yet.
expectLocaleFallback('de-DE', ['dateInputInvalid', 'dateInputMinMessage', 'knownDateDay', 'knownDateMonth', 'knownDateYear']);

describe('lr-known-date bounds', () => {
  it('names min and max as localized dates', async () => {
    const el = await fixture<LyraKnownDate>(html`<lr-known-date locale="de-DE" min="2020-01-01"></lr-known-date>`);
    el.value = '2019-06-01';
    expect(el.validationMessage).to.contain('1.1.2020');
    expect(el.validationMessage).to.not.contain('2020-01-01');
  });
});

describe('lr-diff-view catalog changes', () => {
  it('relabels rendered lines when a catalog for a private tag registers later', async () => {
    // A complete English catalog first, so the only later change is the two relabelled lines.
    registerLyraLocale('x-diff', LYRA_DEFAULT_STRINGS);
    const el = await fixture<LyraDiffView>(html`<lr-diff-view locale="x-diff" layout="split" .oldText=${'a'} .newText=${'b'}></lr-diff-view>`);
    const before = el.shadowRoot!.innerHTML;
    registerLyraLocale('x-diff', { ...LYRA_DEFAULT_STRINGS, diffViewOldLabel: 'Vorher', diffViewNewLabel: 'Nachher' });
    await waitUntil(() => el.shadowRoot!.innerHTML !== before, 'the diff did not re-render for the new catalog');
  });
});

describe('lr-copy-button busy state', () => {
  it('states aria-busy as false at rest', async () => {
    const el = await fixture(html`<lr-copy-button value="x"></lr-copy-button>`);
    await (el as unknown as { updateComplete: Promise<boolean> }).updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-busy')).to.equal('false');
  });
});
