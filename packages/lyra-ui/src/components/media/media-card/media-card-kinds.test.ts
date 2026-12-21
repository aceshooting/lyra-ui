import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-media-card.js';
import '../../lr-chat-message.js';
import type { LyraMediaCard } from '../../lr-media-card.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { DATA_URI } from '../../../../test/media-card-fixtures.js';

// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('ar', ['avPlayerFailedToLoad', 'imageViewerFailedToLoad', 'mediaCardOpenName', 'promptStudioRoleAssistant']);

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-media-card', 'appearance');

describe('kind resolution', () => {
  it('reflects kind onto the host attribute when explicitly set', async () => {
    const el = (await fixture(html`<lr-media-card kind="video"></lr-media-card>`)) as LyraMediaCard;
    expect(el.getAttribute('kind')).to.equal('video');
  });

  it('leaves the kind attribute unset when relying on auto-detection', async () => {
    const el = (await fixture(html`<lr-media-card mime-type="image/png"></lr-media-card>`)) as LyraMediaCard;
    expect(el.hasAttribute('kind')).to.be.false;
    expect(el.kind).to.be.undefined;
  });

  it('auto-detects image from an image/* mime-type', async () => {
    const el = (await fixture(
      html`<lr-media-card src="https://example.test/a.png" mime-type="image/png"></lr-media-card>`,
    )) as LyraMediaCard;
    expect(el.shadowRoot!.querySelector('img[part="media"]')).to.exist;
  });

  it('auto-detects video from a video/* mime-type', async () => {
    const el = (await fixture(
      html`<lr-media-card src="https://example.test/a.mp4" mime-type="video/mp4"></lr-media-card>`,
    )) as LyraMediaCard;
    expect(el.shadowRoot!.querySelector('video[part="media"]')).to.exist;
  });

  it('falls back to the file chip for a mime-type matching neither image/* nor video/*', async () => {
    const el = (await fixture(
      html`<lr-media-card src="https://example.test/a.zip" mime-type="application/zip"></lr-media-card>`,
    )) as LyraMediaCard;
    expect(el.shadowRoot!.querySelector('[part="file-icon"]')).to.exist;
    expect((el.shadowRoot!.querySelector('img[part="media"]')) == null).to.be.true;
    expect((el.shadowRoot!.querySelector('video[part="media"]')) == null).to.be.true;
  });

  it('an explicit kind wins over mime-type detection', async () => {
    const el = (await fixture(
      html`<lr-media-card src="https://example.test/a.png" mime-type="image/png" kind="file"></lr-media-card>`,
    )) as LyraMediaCard;
    expect(el.shadowRoot!.querySelector('[part="file-icon"]')).to.exist;
    expect((el.shadowRoot!.querySelector('img[part="media"]')) == null).to.be.true;
  });
});

describe('kind="image"', () => {
  it('renders a button > img with the given (safe) src', async () => {
    const el = (await fixture(
      html`<lr-media-card src="https://example.test/a.png" kind="image"></lr-media-card>`,
    )) as LyraMediaCard;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.tagName).to.equal('BUTTON');
    const img = el.shadowRoot!.querySelector('img[part="media"]') as HTMLImageElement;
    expect(img.getAttribute('src')).to.equal('https://example.test/a.png');
  });

  it('alt falls back from alt -> filename -> generic description', async () => {
    const withAlt = (await fixture(
      html`<lr-media-card src="https://example.test/a.png" kind="image" filename="a.png" alt="A red square"></lr-media-card>`,
    )) as LyraMediaCard;
    expect((withAlt.shadowRoot!.querySelector('img') as HTMLImageElement).alt).to.equal('A red square');

    const withFilenameOnly = (await fixture(
      html`<lr-media-card src="https://example.test/a.png" kind="image" filename="a.png"></lr-media-card>`,
    )) as LyraMediaCard;
    expect((withFilenameOnly.shadowRoot!.querySelector('img') as HTMLImageElement).alt).to.equal('a.png');

    const withNeither = (await fixture(
      html`<lr-media-card src="https://example.test/a.png" kind="image"></lr-media-card>`,
    )) as LyraMediaCard;
    expect((withNeither.shadowRoot!.querySelector('img') as HTMLImageElement).alt).to.equal('Image attachment');
  });

  it('the button aria-label is "Open {filename}", falling back to "Open {alt}" then a generic description', async () => {
    const withFilename = (await fixture(
      html`<lr-media-card src="https://example.test/a.png" kind="image" filename="a.png" alt="ignored"></lr-media-card>`,
    )) as LyraMediaCard;
    expect(withFilename.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Open a.png');

    const withAltOnly = (await fixture(
      html`<lr-media-card src="https://example.test/a.png" kind="image" alt="A red square"></lr-media-card>`,
    )) as LyraMediaCard;
    expect(withAltOnly.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal(
      'Open A red square',
    );

    const withNeither = (await fixture(
      html`<lr-media-card src="https://example.test/a.png" kind="image"></lr-media-card>`,
    )) as LyraMediaCard;
    expect(withNeither.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal(
      'Open image attachment',
    );
  });

  it('emits a noncancelable lr-media-open notification when the image card is clicked', async () => {
    const el = (await fixture(
      html`<lr-media-card src="https://example.test/a.png" kind="image" filename="a.png"></lr-media-card>`,
    )) as LyraMediaCard;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    setTimeout(() => base.click());
    const ev = await oneEvent(el, 'lr-media-open');
    expect(ev.detail).to.deep.equal({ src: 'https://example.test/a.png', filename: 'a.png' });
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
    expect(ev.cancelable).to.be.false;
  });

  it('trims a whitespace-padded src in the emitted lr-media-open detail to match rendering', async () => {
    const el = (await fixture(
      html`<lr-media-card src="  https://example.test/a.png  " kind="image" filename="a.png"></lr-media-card>`,
    )) as LyraMediaCard;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    setTimeout(() => base.click());
    const ev = await oneEvent(el, 'lr-media-open');
    expect(ev.detail).to.deep.equal({ src: 'https://example.test/a.png', filename: 'a.png' });
  });

  it('falls back to the inert file chip, always a plain SPAN never an A, for a src whose scheme fails the media-src check', async () => {
    for (const src of ['ftp://example.test/a.png', 'about:blank', 'mailto:a@b.test']) {
      const el = (await fixture(
        html`<lr-media-card src=${src} kind="image" filename="a.png"></lr-media-card>`,
      )) as LyraMediaCard;
      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      // The href allowlist is a strict subset of the media-src allowlist, so
      // a src that already failed the wider media-src check necessarily
      // fails the narrower href check too -- see the class doc.
      expect(base.tagName, src).to.equal('SPAN');
    }
  });

  it('falls back to the inert file chip when src fails the safe-URL check', async () => {
    const el = (await fixture(
      html`<lr-media-card src="javascript:alert(1)" kind="image" filename="payload.jpg"></lr-media-card>`,
    )) as LyraMediaCard;
    expect((el.shadowRoot!.querySelector('img[part="media"]')) == null).to.be.true;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    // javascript: fails both the media-src and href allowlists, so there is
    // nothing safe to link to either -- a plain, unclickable span.
    expect(base.tagName).to.equal('SPAN');
    expect(el.shadowRoot!.querySelector('[part="filename"]')!.textContent).to.equal('payload.jpg');
  });

  it('renders a real <img> for a data: URI src (allowed for media, unlike link href)', async () => {
    const el = (await fixture(
      html`<lr-media-card src=${DATA_URI} kind="image" filename="pixel.png"></lr-media-card>`,
    )) as LyraMediaCard;
    const img = el.shadowRoot!.querySelector('img[part="media"]') as HTMLImageElement;
    expect((img) != null).to.equal(true);
    expect(img.getAttribute('src')).to.equal(DATA_URI);
  });

  it('gives the whole-card action a WCAG 2.5.8 minimum tap target even when the image itself renders far smaller than that', async () => {
    const el = (await fixture(
      html`<lr-media-card src=${DATA_URI} kind="image" filename="pixel.png"></lr-media-card>`,
    )) as LyraMediaCard;
    const img = el.shadowRoot!.querySelector('img[part="media"]') as HTMLImageElement;
    if (!img.complete) await oneEvent(img, 'load');
    // Sanity check: the fixture image is genuinely tiny, so a passing assertion below is
    // evidence of a real floor, not an accident of a large source image.
    expect(img.naturalWidth, 'fixture image must actually be sub-24px').to.be.at.most(4);
    expect(img.naturalHeight, 'fixture image must actually be sub-24px').to.be.at.most(4);

    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const rect = base.getBoundingClientRect();
    expect(rect.width, 'whole-card action meets the WCAG 2.5.8 24px floor').to.be.at.least(24);
    expect(rect.height, 'whole-card action meets the WCAG 2.5.8 24px floor').to.be.at.least(24);
    expect(getComputedStyle(base).minInlineSize).to.equal('24px');
    expect(getComputedStyle(base).minBlockSize).to.equal('24px');
  });
});

describe('kind="video"', () => {
  it('renders a non-interactive base div containing video[controls] and a separate open-button', async () => {
    const el = (await fixture(
      html`<lr-media-card src="https://example.test/a.mp4" kind="video"></lr-media-card>`,
    )) as LyraMediaCard;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.tagName).to.equal('DIV');
    const video = el.shadowRoot!.querySelector('video[part="media"]') as HTMLVideoElement;
    expect((video) != null).to.equal(true);
    expect(video.hasAttribute('controls')).to.be.true;
    expect(video.getAttribute('src')).to.equal('https://example.test/a.mp4');
    expect(el.shadowRoot!.querySelector('[part="open-button"]')).to.exist;
  });

  it('gives the open-button the shared minimum hit area', async () => {
    const el = (await fixture(
      html`<lr-media-card src="https://example.test/a.mp4" kind="video"></lr-media-card>`,
    )) as LyraMediaCard;
    const openButton = el.shadowRoot!.querySelector('[part="open-button"]') as HTMLElement;
    expect(getComputedStyle(openButton).minInlineSize).to.equal('36px');
    expect(getComputedStyle(openButton).minBlockSize).to.equal('36px');
  });

  it('the video aria-label falls back from alt -> filename -> generic description', async () => {
    const el = (await fixture(
      html`<lr-media-card src="https://example.test/a.mp4" kind="video" filename="clip.mp4"></lr-media-card>`,
    )) as LyraMediaCard;
    expect(el.shadowRoot!.querySelector('video')!.getAttribute('aria-label')).to.equal('clip.mp4');
  });

  it('the open-button aria-label is "Open {filename}", falling back to "Open {alt}" then a generic description', async () => {
    const withFilename = (await fixture(
      html`<lr-media-card src="https://example.test/a.mp4" kind="video" filename="clip.mp4" alt="ignored"></lr-media-card>`,
    )) as LyraMediaCard;
    expect(withFilename.shadowRoot!.querySelector('[part="open-button"]')!.getAttribute('aria-label')).to.equal(
      'Open clip.mp4',
    );

    const withAltOnly = (await fixture(
      html`<lr-media-card src="https://example.test/a.mp4" kind="video" alt="a walkthrough clip"></lr-media-card>`,
    )) as LyraMediaCard;
    expect(withAltOnly.shadowRoot!.querySelector('[part="open-button"]')!.getAttribute('aria-label')).to.equal(
      'Open a walkthrough clip',
    );

    const withNeither = (await fixture(
      html`<lr-media-card src="https://example.test/a.mp4" kind="video"></lr-media-card>`,
    )) as LyraMediaCard;
    expect(withNeither.shadowRoot!.querySelector('[part="open-button"]')!.getAttribute('aria-label')).to.equal(
      'Open video attachment',
    );
  });

  it('emits noncancelable lr-media-open when the video open-button is clicked', async () => {
    const el = (await fixture(
      html`<lr-media-card src="https://example.test/a.mp4" kind="video" filename="clip.mp4"></lr-media-card>`,
    )) as LyraMediaCard;
    const openButton = el.shadowRoot!.querySelector('[part="open-button"]') as HTMLButtonElement;
    setTimeout(() => openButton.click());
    const ev = await oneEvent(el, 'lr-media-open');
    expect(ev.detail).to.deep.equal({ src: 'https://example.test/a.mp4', filename: 'clip.mp4' });
    expect(ev.cancelable).to.be.false;
  });

  it('falls back to the file chip when src fails the safe-URL check', async () => {
    const el = (await fixture(
      html`<lr-media-card src="vbscript:msgbox(1)" kind="video" filename="clip.mp4"></lr-media-card>`,
    )) as LyraMediaCard;
    expect((el.shadowRoot!.querySelector('video[part="media"]')) == null).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="file-icon"]')).to.exist;
  });

  it('falls back to the inert file chip, always a plain SPAN never an A, for a src whose scheme fails the media-src check', async () => {
    for (const src of ['ftp://example.test/a.mp4', 'about:blank', 'mailto:a@b.test']) {
      const el = (await fixture(
        html`<lr-media-card src=${src} kind="video" filename="clip.mp4"></lr-media-card>`,
      )) as LyraMediaCard;
      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      // The href allowlist is a strict subset of the media-src allowlist, so
      // a src that already failed the wider media-src check necessarily
      // fails the narrower href check too -- see the class doc.
      expect(base.tagName, src).to.equal('SPAN');
    }
  });

  it('renders a real <video> for a data: URI src', async () => {
    const el = (await fixture(
      html`<lr-media-card src="data:video/mp4;base64,AAAA" kind="video" filename="clip.mp4"></lr-media-card>`,
    )) as LyraMediaCard;
    expect(el.shadowRoot!.querySelector('video[part="media"]')).to.exist;
  });
});

describe('kind="file" (generic chip)', () => {
  it('renders an <a href download> when src passes the (stricter) href safety check', async () => {
    const el = (await fixture(
      html`<lr-media-card
        src="https://example.test/report.pdf"
        kind="file"
        filename="report.pdf"
      ></lr-media-card>`,
    )) as LyraMediaCard;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLAnchorElement;
    expect(base.tagName).to.equal('A');
    expect(base.getAttribute('href')).to.equal('https://example.test/report.pdf');
    expect(base.getAttribute('download')).to.equal('report.pdf');
    expect(base.getAttribute('aria-label')).to.equal('Open report.pdf');
  });

  it('renders an inert <span> (no href) for a data: URI src, since data: is excluded from link hrefs', async () => {
    const el = (await fixture(
      html`<lr-media-card src=${DATA_URI} kind="file" filename="pixel.png"></lr-media-card>`,
    )) as LyraMediaCard;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.tagName).to.equal('SPAN');
    expect(el.shadowRoot!.querySelector('[part="filename"]')!.textContent).to.equal('pixel.png');
  });

  it('renders an inert <span> when src is unset', async () => {
    const el = (await fixture(html`<lr-media-card kind="file" filename="report.pdf"></lr-media-card>`)) as LyraMediaCard;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.tagName).to.equal('SPAN');
  });

  it('sets the filename as both the visible text and a title tooltip', async () => {
    const el = (await fixture(
      html`<lr-media-card kind="file" filename="a-very-long-quarterly-report.pdf"></lr-media-card>`,
    )) as LyraMediaCard;
    const filenamePart = el.shadowRoot!.querySelector('[part="filename"]') as HTMLElement;
    expect(filenamePart.textContent).to.equal('a-very-long-quarterly-report.pdf');
    expect(filenamePart.getAttribute('title')).to.equal('a-very-long-quarterly-report.pdf');
  });

  it('emits cancelable lr-media-download-request when the safe file link is activated', async () => {
    const el = (await fixture(
      html`<lr-media-card
        src="https://example.test/report.pdf"
        kind="file"
        filename="report.pdf"
      ></lr-media-card>`,
    )) as LyraMediaCard;
    const link = el.shadowRoot!.querySelector('[part="base"]') as HTMLAnchorElement;
    // Prevent the actual navigation/download inside the test runner while
    // still exercising the real click -> handler -> emit path (same pattern
    // as <lr-document-preview>'s identical download-link test).
    link.addEventListener('click', (e) => e.preventDefault());
    setTimeout(() => link.click());
    const ev = await oneEvent(el, 'lr-media-download-request');
    expect(ev.detail).to.deep.equal({ src: 'https://example.test/report.pdf', filename: 'report.pdf' });
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
    expect(ev.cancelable).to.be.true;
  });

  it('propagates lr-media-download-request prevention to the native file-link click', async () => {
    const el = (await fixture(
      html`<lr-media-card
        src="https://example.test/report.pdf"
        kind="file"
        filename="report.pdf"
      ></lr-media-card>`,
    )) as LyraMediaCard;
    el.addEventListener('lr-media-download-request', (e) => e.preventDefault());
    const link = el.shadowRoot!.querySelector('[part="base"]') as HTMLAnchorElement;
    // A synthetic dispatchEvent() (unlike a real `.click()`) never invokes
    // the anchor's own built-in navigation behavior, so this safely
    // exercises the real @click-bound handler with zero risk of the test
    // page actually navigating away, while still observing whether that
    // handler forwards the before-download cancellation onto the native event --
    // the exact thing under test here.
    const clickEvent = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(clickEvent);
    expect(clickEvent.defaultPrevented).to.be.true;
  });

  it('does not prevent the native click when lr-media-download-request is left uncancelled', async () => {
    const el = (await fixture(
      html`<lr-media-card src="https://example.test/report.pdf" kind="file" filename="report.pdf"></lr-media-card>`,
    )) as LyraMediaCard;
    const link = el.shadowRoot!.querySelector('[part="base"]') as HTMLAnchorElement;
    // Strip href/download right before dispatching -- an anchor with no
    // href has no activation behavior at all (nothing to navigate to or
    // download), which removes any risk of a real navigation/download side
    // effect while leaving the @click-bound handler under test completely
    // untouched (Lit's binding lives on the node itself, independent of its
    // attributes), so `defaultPrevented` still faithfully reflects only
    // what that handler chose to do.
    link.removeAttribute('href');
    link.removeAttribute('download');
    const clickEvent = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(clickEvent);
    expect(clickEvent.defaultPrevented).to.be.false;
  });
});

describe('lr-media-download-request retirement contract', () => {

  async function fileCard(disabled = false): Promise<{ el: LyraMediaCard; activate: () => boolean }> {
    const el = (await fixture(
      html`<lr-media-card
        src="https://example.test/report.pdf"
        kind="file"
        filename="report.pdf"
        ?disabled=${disabled}
      ></lr-media-card>`,
    )) as LyraMediaCard;
    const link = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    // Clicks the file anchor and reports whether the component's own click handler (bound on the
    // anchor, so it runs first) cancelled the native default. The host-level guard then always
    // cancels it, so an undecided click can never navigate the test page to the download.
    const activate = (): boolean => {
      let handlerPrevented = false;
      const guard = (event: Event) => {
        handlerPrevented = event.defaultPrevented;
        event.preventDefault();
      };
      el.addEventListener('click', guard);
      try {
        link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }));
      } finally {
        el.removeEventListener('click', guard);
      }
      return handlerPrevented;
    };
    return { el, activate };
  }

  it('emits one canonical request and ignores retired download vetoes', async () => {
    const { el, activate } = await fileCard();
    const seen: string[] = [];
    el.addEventListener('lr-media-download-request', (event) => {
      seen.push(event.type);
      expect(event.detail).to.deep.equal({ src: 'https://example.test/report.pdf', filename: 'report.pdf' });
      expect([event.cancelable, event.bubbles, event.composed]).to.deep.equal([true, true, true]);
    });
    el.addEventListener('lr-before-media-download', (event) => { seen.push(event.type); event.preventDefault(); });
    expect(activate()).to.equal(false);
    expect(seen).to.deep.equal(['lr-media-download-request']);
  });

  it('emits no download request when a disabled card is synthetically activated', async () => {
    const { el, activate } = await fileCard(true);
    const events: string[] = [];
    el.addEventListener('lr-media-download-request', (event) => events.push(event.type));
    el.addEventListener('lr-before-media-download', (event) => events.push(event.type));
    expect(activate()).to.equal(true);
    expect(events).to.deep.equal([]);
  });

  it('suppresses native download when the canonical request is vetoed', async () => {
    const { el, activate } = await fileCard();
    el.addEventListener('lr-media-download-request', (event) => event.preventDefault());
    expect(activate()).to.equal(true);
  });

  it('keeps the activated detail when a request listener changes the card', async () => {
    const { el, activate } = await fileCard();
    const details: unknown[] = [];
    el.addEventListener('lr-media-download-request', (event) => {
      el.src = 'https://example.test/next.pdf';
      el.filename = 'next.pdf';
      details.push(event.detail);
    });
    expect(activate()).to.equal(false);
    expect(details).to.deep.equal([{ src: 'https://example.test/report.pdf', filename: 'report.pdf' }]);
    await el.updateComplete;
    expect(el.filename).to.equal('next.pdf');
  });

});
