import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-media-card.js';
import '../../lr-chat-message.js';
import type { LyraMediaCard } from '../../lr-media-card.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import * as mediaCardExports from '../../lr-media-card.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { DATA_URI } from '../../../../test/media-card-fixtures.js';

// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('ar', ['avPlayerFailedToLoad', 'imageViewerFailedToLoad', 'mediaCardOpenName', 'promptStudioRoleAssistant']);

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-media-card', 'appearance');

it('keeps sink validators internal to the component entry', () => {
  expect(Object.hasOwn(mediaCardExports, 'safeMediaSrc')).to.be.false;
  expect(Object.hasOwn(mediaCardExports, 'safeLinkHref')).to.be.false;
});

it('validates maxHeight before assigning the base custom property', async () => {
  const el = await fixture<LyraMediaCard>(html`<lr-media-card kind="file"></lr-media-card>`);
  el.maxHeight = '12rem;position:fixed';
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.style.position).to.equal('');
  expect(base.style.getPropertyValue('--lr-media-card-max-height')).to.equal('');
  el.maxHeight = 'calc(12rem + 2px)';
  await el.updateComplete;
  expect(base.style.getPropertyValue('--lr-media-card-max-height')).to.equal('calc(12rem + 2px)');
});

describe('internal media-card URL validation', () => {
  it('allows http:/https:/blob: for the download sink', async () => {
    for (const url of ['http://example.test/a.png', 'https://example.test/a.png', 'blob:https://example.test/uuid']) {
      const file = await fixture<LyraMediaCard>(html`
        <lr-media-card kind="file" .src=${url}></lr-media-card>
      `);
      expect(file.shadowRoot!.querySelector('[part="base"]')?.tagName).to.equal('A');
      expect(file.shadowRoot!.querySelector('a')?.getAttribute('href')).to.equal(url);
    }
  });

  it('allows data: as a media src but renders no link for the same file URL', async () => {
    const image = await fixture<LyraMediaCard>(html`
      <lr-media-card kind="image" .src=${DATA_URI}></lr-media-card>
    `);
    expect(image.shadowRoot!.querySelector('img')?.getAttribute('src')).to.equal(DATA_URI);

    const file = await fixture<LyraMediaCard>(html`
      <lr-media-card kind="file" .src=${DATA_URI}></lr-media-card>
    `);
    expect(file.shadowRoot!.querySelector('[part="base"]')?.tagName).to.equal('SPAN');
    expect(file.shadowRoot!.querySelectorAll('a')).to.have.length(0);
  });

  it('rejects javascript:/vbscript:/mailto:/tel: from both rendered sink kinds', async () => {
    for (const url of ['javascript:alert(1)', 'vbscript:msgbox(1)', 'mailto:a@b.test', 'tel:+15551234567']) {
      const image = await fixture<LyraMediaCard>(html`
        <lr-media-card kind="image" .src=${url}></lr-media-card>
      `);
      expect(image.shadowRoot!.querySelector('[part="base"]')?.tagName, url).to.equal('SPAN');
      expect(image.shadowRoot!.querySelectorAll('img, video, a'), url).to.have.length(0);

      const file = await fixture<LyraMediaCard>(html`
        <lr-media-card kind="file" .src=${url}></lr-media-card>
      `);
      expect(file.shadowRoot!.querySelector('[part="base"]')?.tagName, url).to.equal('SPAN');
      expect(file.shadowRoot!.querySelectorAll('a'), url).to.have.length(0);
    }
  });

  it('is case-insensitive on the scheme', async () => {
    const unsafe = await fixture<LyraMediaCard>(html`
      <lr-media-card kind="image" src="JavaScript:alert(1)"></lr-media-card>
    `);
    expect(unsafe.shadowRoot!.querySelectorAll('img, video, a')).to.have.length(0);

    const safe = await fixture<LyraMediaCard>(html`
      <lr-media-card kind="file" src="HTTPS://example.test/a.png"></lr-media-card>
    `);
    expect(safe.shadowRoot!.querySelector('a')?.getAttribute('href')).to.equal(
      'HTTPS://example.test/a.png',
    );
  });

  it('allows relative and scheme-relative URLs', async () => {
    for (const url of ['/foo/bar.png', 'foo/bar.png', '//example.test/foo.png', '?x=1', '#frag']) {
      const file = await fixture<LyraMediaCard>(html`
        <lr-media-card kind="file" .src=${url}></lr-media-card>
      `);
      expect(file.shadowRoot!.querySelector('a')?.getAttribute('href'), url).to.equal(url);
    }
  });

  it('treats an empty or whitespace-only string as an absent sink', async () => {
    for (const url of ['', '   ']) {
      const image = await fixture<LyraMediaCard>(html`
        <lr-media-card kind="image" .src=${url}></lr-media-card>
      `);
      expect(image.shadowRoot!.querySelector('[part="base"]')?.tagName).to.equal('SPAN');
      expect(image.shadowRoot!.querySelectorAll('img, video, a')).to.have.length(0);
    }
  });

  it('trims surrounding whitespace from an otherwise-safe URL', async () => {
    const file = await fixture<LyraMediaCard>(html`
      <lr-media-card kind="file" src="  https://example.test/a.png  "></lr-media-card>
    `);
    expect(file.shadowRoot!.querySelector('a')?.getAttribute('href')).to.equal(
      'https://example.test/a.png',
    );
  });

  it('is not fooled by an embedded tab used to defeat a naive scheme regex', async () => {
    // "java\tscript:alert(1)" fails a naive /^[a-z]+:/ match (so a
    // hand-rolled regex would wrongly call this "relative, therefore safe")
    // while a browser attribute sink still normalizes it down to a working
    // javascript: URL -- this is exactly the class of bypass `new URL()`
    // based checking closes, since the platform parser applies the same
    // tab-stripping normalization the browser itself uses.
    const image = await fixture<LyraMediaCard>(html`
      <lr-media-card kind="image" src=${'java\tscript:alert(1)'}></lr-media-card>
    `);
    expect(image.shadowRoot!.querySelectorAll('img, video, a')).to.have.length(0);
  });
});

describe('defaults', () => {
  it('starts with every prop empty/unset', async () => {
    const el = (await fixture(html`<lr-media-card></lr-media-card>`)) as LyraMediaCard;
    expect(el.src).to.equal('');
    expect(el.kind).to.be.undefined;
    expect(el.mimeType).to.equal('');
    expect(el.filename).to.equal('');
    expect(el.alt).to.equal(undefined);
    expect(el.accessibleLabel).to.equal(null);
  });

  it('renders the inert file-chip fallback with "Untitled file" when nothing is set', async () => {
    const el = (await fixture(html`<lr-media-card></lr-media-card>`)) as LyraMediaCard;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const icon = el.shadowRoot!.querySelector('[part="file-icon"]') as HTMLElement;
    expect(base.tagName).to.equal('SPAN');
    expect(icon.getAttribute('aria-hidden')).to.equal('true');
    expect(icon.inert).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="filename"]')!.textContent).to.equal('Untitled file');
  });

  it('fails closed when the src attribute is removed at runtime', async () => {
    const el = (await fixture(html`
      <lr-media-card
        src="https://example.test/report.pdf"
        kind="file"
        filename="report.pdf"
      ></lr-media-card>
    `)) as LyraMediaCard;
    el.removeAttribute('src');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')?.tagName).to.equal('SPAN');
  });
});

it('forwards host focus(), blur(), and click() to the resolved primary action', async () => {
  const el = (await fixture(html`
    <lr-media-card src="https://example.test/a.mp4" kind="video"></lr-media-card>
  `)) as LyraMediaCard;
  const button = el.shadowRoot!.querySelector('[part="open-button"]') as HTMLButtonElement;
  let opens = 0;
  el.addEventListener('lr-media-open', () => opens++);
  el.focus();
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('open-button');
  el.blur();
  expect((el.shadowRoot!.activeElement) === (null)).to.equal(true);
  el.click();
  expect(opens).to.equal(1);
  expect(button.disabled).to.be.false;
});

it('relays one bubbling composed native focus/blur pair from every primary action', async () => {
  const cases = [
    {
      markup: html`<lr-media-card src="https://example.test/a.png" kind="image"></lr-media-card>`,
      part: 'base',
    },
    {
      markup: html`<lr-media-card src="https://example.test/a.mp4" kind="video"></lr-media-card>`,
      part: 'open-button',
    },
    {
      markup: html`<lr-media-card src="https://example.test/a.pdf" kind="file"></lr-media-card>`,
      part: 'base',
    },
  ] as const;

  for (const { markup, part } of cases) {
    const el = (await fixture(markup)) as LyraMediaCard;
    const events: FocusEvent[] = [];
    el.addEventListener('focus', (event) => events.push(event));
    el.addEventListener('blur', (event) => events.push(event));

    el.focus({ preventScroll: true });
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal(part);
    el.blur();

    expect(events.map((event) => event.type)).to.deep.equal(['focus', 'blur']);
    expect(events.every((event) => event instanceof FocusEvent)).to.be.true;
    expect(
      events.every(
        (event) =>
          event.target === el && event.bubbles && event.composed,
      ),
    ).to.be.true;
  }
});

describe('max-height', () => {
  it('sets the --lr-media-card-max-height custom property on [part="base"] when given (file-chip span)', async () => {
    const el = (await fixture(
      html`<lr-media-card kind="file" filename="report.pdf" max-height="12rem"></lr-media-card>`,
    )) as LyraMediaCard;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.style.getPropertyValue('--lr-media-card-max-height').trim()).to.equal('12rem');
  });

  it('sets the --lr-media-card-max-height custom property on [part="base"] when given (image button)', async () => {
    const el = (await fixture(
      html`<lr-media-card
        src="https://example.test/a.png"
        kind="image"
        max-height="18rem"
      ></lr-media-card>`,
    )) as LyraMediaCard;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.style.getPropertyValue('--lr-media-card-max-height').trim()).to.equal('18rem');
  });

  it('leaves no inline custom property when max-height is unset', async () => {
    const el = (await fixture(
      html`<lr-media-card src="https://example.test/a.png" kind="image"></lr-media-card>`,
    )) as LyraMediaCard;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.style.getPropertyValue('--lr-media-card-max-height')).to.equal('');
  });
});

describe('string localization', () => {
  it('defaults every built-in fallback string to English', async () => {
    const el = (await fixture(html`<lr-media-card></lr-media-card>`)) as LyraMediaCard;
    expect(el.shadowRoot!.querySelector('[part="filename"]')!.textContent).to.equal('Untitled file');

    // The generic "Open {kind} attachment" branch of accessibleLabel only
    // renders as an aria-label on an interactive element -- the plain inert
    // <span> fallback (no safe href, no name) has no accessible action at
    // all -- so exercise it via the <a> case (a safe href, no filename/alt).
    const genericOpen = (await fixture(
      html`<lr-media-card src="https://example.test/report.pdf" kind="file"></lr-media-card>`,
    )) as LyraMediaCard;
    expect(genericOpen.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal(
      'Untitled file Open file attachment',
    );

    const image = (await fixture(
      html`<lr-media-card src="https://example.test/a.png" kind="image"></lr-media-card>`,
    )) as LyraMediaCard;
    expect((image.shadowRoot!.querySelector('img') as HTMLImageElement).alt).to.equal('Image attachment');
    expect(image.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal(
      'Open image attachment',
    );

    const video = (await fixture(
      html`<lr-media-card src="https://example.test/a.mp4" kind="video"></lr-media-card>`,
    )) as LyraMediaCard;
    expect(video.shadowRoot!.querySelector('video')!.getAttribute('aria-label')).to.equal('Video attachment');
    expect(video.shadowRoot!.querySelector('[part="open-button"]')!.getAttribute('aria-label')).to.equal(
      'Open video attachment',
    );

    const named = (await fixture(
      html`<lr-media-card src="https://example.test/a.png" kind="image" filename="a.png"></lr-media-card>`,
    )) as LyraMediaCard;
    expect(named.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Open a.png');
  });

  it('honors a strings override for every mediaCard* key', async () => {
    const overrides = {
      mediaCardUntitledFile: 'Fichier sans titre',
      mediaCardOpenName: 'Ouvrir {name}',
      mediaCardOpenFileAttachment: 'Ouvrir la pièce jointe fichier',
      mediaCardOpenImageAttachment: "Ouvrir la pièce jointe d'image",
      mediaCardOpenVideoAttachment: 'Ouvrir la pièce jointe vidéo',
      mediaCardImageAttachment: 'Pièce jointe image',
      mediaCardVideoAttachment: 'Pièce jointe vidéo',
    };

    const untitled = (await fixture(
      html`<lr-media-card kind="file" .strings=${overrides}></lr-media-card>`,
    )) as LyraMediaCard;
    expect(untitled.shadowRoot!.querySelector('[part="filename"]')!.textContent).to.equal('Fichier sans titre');

    const openFallback = (await fixture(
      html`<lr-media-card src="https://example.test/report.pdf" kind="file" .strings=${overrides}></lr-media-card>`,
    )) as LyraMediaCard;
    expect(openFallback.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal(
      'Fichier sans titre Ouvrir la pièce jointe fichier',
    );

    const openNamed = (await fixture(
      html`<lr-media-card src="https://example.test/a.png" kind="image" filename="a.png" .strings=${overrides}></lr-media-card>`,
    )) as LyraMediaCard;
    expect(openNamed.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal(
      'Ouvrir a.png',
    );

    const image = (await fixture(
      html`<lr-media-card src="https://example.test/a.png" kind="image" .strings=${overrides}></lr-media-card>`,
    )) as LyraMediaCard;
    expect((image.shadowRoot!.querySelector('img') as HTMLImageElement).alt).to.equal('Pièce jointe image');
    expect(image.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal(
      "Ouvrir la pièce jointe d'image",
    );

    const video = (await fixture(
      html`<lr-media-card src="https://example.test/a.mp4" kind="video" .strings=${overrides}></lr-media-card>`,
    )) as LyraMediaCard;
    expect(video.shadowRoot!.querySelector('video')!.getAttribute('aria-label')).to.equal('Pièce jointe vidéo');
    expect(video.shadowRoot!.querySelector('[part="open-button"]')!.getAttribute('aria-label')).to.equal(
      'Ouvrir la pièce jointe vidéo',
    );
  });
});

describe('accessibility', () => {
  it('keeps a host label on the host and gives each nested action a purpose-specific name', async () => {
    const image = (await fixture(html`
      <lr-media-card
        aria-label="Open image in lightbox"
        src="https://example.test/a.png"
        kind="image"
        filename="a.png"
      ></lr-media-card>
    `)) as LyraMediaCard;
    expect(image.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal(
      'Open a.png',
    );

    const video = (await fixture(html`
      <lr-media-card
        aria-label="Open video in dialog"
        src="https://example.test/a.mp4"
        kind="video"
        filename="a.mp4"
      ></lr-media-card>
    `)) as LyraMediaCard;
    const openButton = video.shadowRoot!.querySelector('[part="open-button"]') as HTMLButtonElement;
    expect(openButton.getAttribute('aria-label')).to.equal('Open a.mp4');

    const file = (await fixture(html`
      <lr-media-card
        aria-label="Download quarterly report"
        src="https://example.test/report.pdf"
        kind="file"
        filename="report.pdf"
      ></lr-media-card>
    `)) as LyraMediaCard;
    const link = file.shadowRoot!.querySelector('[part="base"]') as HTMLAnchorElement;
    expect(link.getAttribute('aria-label')).to.equal('Open report.pdf');

    file.accessibleLabel = 'Save quarterly report';
    await file.updateComplete;
    expect(link.getAttribute('aria-label')).to.equal('report.pdf Save quarterly report');

    file.accessibleLabel = '';
    await file.updateComplete;
    expect(link.getAttribute('aria-label')).to.equal('Open report.pdf');

    // An explicit null -- the property's default -- renders identically to the
    // explicit empty string above: both fall through to the generated
    // purpose-specific name rather than naming the action with an empty string.
    file.accessibleLabel = null;
    await file.updateComplete;
    expect(link.getAttribute('aria-label')).to.equal('Open report.pdf');
  });

  it('preserves an explicit empty host label without leaving nested actions unnamed or duplicating later host names', async () => {
    const cases = [
      {
        kind: 'image',
        src: 'https://example.test/image.png',
        filename: 'image.png',
        selector: '[part="base"]',
      },
      {
        kind: 'video',
        src: 'https://example.test/clip.mp4',
        filename: 'clip.mp4',
        selector: '[part="open-button"]',
      },
      {
        kind: 'file',
        src: 'https://example.test/report.pdf',
        filename: 'report.pdf',
        selector: '[part="base"]',
      },
    ] as const;

    for (const { kind, src, filename, selector } of cases) {
      const el = (await fixture(html`
        <lr-media-card
          aria-label=""
          kind=${kind}
          src=${src}
          filename=${filename}
        ></lr-media-card>
      `)) as LyraMediaCard;
      const action = () => el.shadowRoot?.querySelector<HTMLElement>(selector);

      expect(action()?.getAttribute('aria-label')).to.equal(`Open ${filename}`);

      el.setAttribute('aria-label', `Live ${kind} action`);
      await el.updateComplete;
      expect(action()?.getAttribute('aria-label')).to.equal(`Open ${filename}`);

      el.removeAttribute('aria-label');
      await el.updateComplete;
      expect(action()?.getAttribute('aria-label')).to.equal(`Open ${filename}`);
    }
  });

  it('is accessible in the default (empty) state', async () => {
    const el = (await fixture(html`<lr-media-card></lr-media-card>`)) as LyraMediaCard;
    await expect(el).to.be.accessible();
  });

  it('is accessible with a populated image card', async () => {
    const el = (await fixture(html`
      <lr-media-card src="https://example.test/a.png" kind="image" filename="a.png" alt="A red square"></lr-media-card>
    `)) as LyraMediaCard;
    await expect(el).to.be.accessible();
  });

  it('is accessible with a populated video card', async () => {
    const el = (await fixture(html`
      <lr-media-card src="https://example.test/a.mp4" kind="video" filename="clip.mp4"></lr-media-card>
    `)) as LyraMediaCard;
    await expect(el).to.be.accessible();
  });

  it('is accessible with a populated file chip (safe link)', async () => {
    const el = (await fixture(html`
      <lr-media-card src="https://example.test/report.pdf" kind="file" filename="report.pdf"></lr-media-card>
    `)) as LyraMediaCard;
    await expect(el).to.be.accessible();
  });

  it('is accessible in the unsafe-URL inert fallback state', async () => {
    const el = (await fixture(html`
      <lr-media-card src="javascript:alert(1)" kind="image" filename="payload.jpg"></lr-media-card>
    `)) as LyraMediaCard;
    await expect(el).to.be.accessible();
  });
});

// Regression coverage for the card-chrome-missing-compact-escape-hatch defect class -- a
// consumer rendering many <lr-media-card> attachment previews inside a dense chat transcript
// (the component's own documented primary use case) needs a way to suppress the per-card
// bordered chrome, matching the `frame="plain"` convention the library uses for every container
// that can dissolve into its surroundings.
describe('frame', () => {
  const baseChrome = (el: LyraMediaCard) => {
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const s = getComputedStyle(base);
    return {
      borderTopWidth: s.borderTopWidth,
      borderTopLeftRadius: s.borderTopLeftRadius,
      backgroundColor: s.backgroundColor,
      paddingTop: s.paddingTop,
      paddingLeft: s.paddingLeft,
    };
  };

  it('defaults to "card" (bordered chrome)', async () => {
    const el = (await fixture(html`<lr-media-card kind="file" filename="a.txt"></lr-media-card>`)) as LyraMediaCard;
    expect(el.frame).to.equal('card');
    expect(el.hasAttribute('frame')).to.be.true;
    const chrome = baseChrome(el);
    expect(chrome.borderTopWidth).to.not.equal('0px');
    expect(chrome.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
  });

  it('drops border, background, padding and radius under frame="plain" for the file-chip fallback', async () => {
    const el = (await fixture(
      html`<lr-media-card frame="plain" kind="file" filename="a.txt"></lr-media-card>`,
    )) as LyraMediaCard;
    expect(el.getAttribute('frame')).to.equal('plain');
    const chrome = baseChrome(el);
    expect(chrome.borderTopWidth).to.equal('0px');
    expect(chrome.borderTopLeftRadius).to.equal('0px');
    expect(chrome.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    expect(chrome.paddingTop).to.equal('0px');
    expect(chrome.paddingLeft).to.equal('0px');
  });

  it('drops border and background under frame="plain" for the image kind too', async () => {
    const el = (await fixture(
      html`<lr-media-card frame="plain" src="https://example.test/a.png" kind="image"></lr-media-card>`,
    )) as LyraMediaCard;
    const chrome = baseChrome(el);
    expect(chrome.borderTopWidth).to.equal('0px');
    expect(chrome.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  });

  it('is accessible in the plain frame state', async () => {
    const el = (await fixture(
      html`<lr-media-card frame="plain" kind="file" filename="a.txt"></lr-media-card>`,
    )) as LyraMediaCard;
    await expect(el).to.be.accessible();
  });

  it('exposes no `appearance` property, and a stale appearance="plain" keeps the card chrome', async () => {
    const el = (await fixture(
      html`<lr-media-card appearance="plain" kind="file" filename="a.txt"></lr-media-card>`,
    )) as LyraMediaCard;
    expect('appearance' in el, 'appearance is gone from the instance').to.be.false;
    const chrome = baseChrome(el);
    expect(chrome.borderTopWidth, 'the card border is still drawn').to.not.equal('0px');
    expect(chrome.backgroundColor, 'the card background is still drawn').to.not.equal('rgba(0, 0, 0, 0)');
  });
});

describe('narrow chat-message attachment compositions', () => {
  const longLtrFilename = 'quarterly-rooftop-installation-verification-and-compliance-summary-final-revision.pdf';
  const longRtlFilename = 'ملخص-التحقق-والامتثال-لتركيب-الألواح-الشمسية-النهائي-للمراجعة.pdf';

  it('keeps long file names and video open actions inside a 320px LTR and Arabic RTL chat allocation', async () => {
    const cases = [
      {
        dir: 'ltr',
        lang: 'en',
        body: 'Here is the complete installation report and the walkthrough recording for the rooftop team.',
        filename: longLtrFilename,
      },
      {
        dir: 'rtl',
        lang: 'ar',
        body: 'إليك تقرير التركيب الكامل وتسجيل الجولة لفريق السطح.',
        filename: longRtlFilename,
      },
    ] as const;

    for (const { dir, lang, body, filename } of cases) {
      const allocation = await fixture<HTMLElement>(html`
        <div dir=${dir} lang=${lang} style="inline-size: 320px; max-inline-size: 100%;">
          <lr-chat-message message-role="assistant">
            ${body}
            <lr-media-card
              slot="attachments"
              src="https://example.test/${filename}"
              kind="file"
              filename=${filename}
            ></lr-media-card>
            <lr-media-card
              slot="attachments"
              src="data:video/mp4;base64,AAAA"
              kind="video"
              filename="${lang === 'ar' ? 'جولة-السطح.mp4' : 'rooftop-walkthrough.mp4'}"
            ></lr-media-card>
          </lr-chat-message>
        </div>
      `);
      const message = allocation.querySelector('lr-chat-message') as HTMLElement & {
        updateComplete: Promise<unknown>;
      };
      await message.updateComplete;
      const bubble = message.shadowRoot!.querySelector('[part="bubble"]') as HTMLElement;
      const [fileCard, videoCard] = [...message.querySelectorAll<LyraMediaCard>('lr-media-card')];
      const fileBase = fileCard!.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      const filenamePart = fileCard!.shadowRoot!.querySelector('[part="filename"]') as HTMLElement;
      const videoBase = videoCard!.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      const openButton = videoCard!.shadowRoot!.querySelector('[part="open-button"]') as HTMLElement;
      const allocationRect = allocation.getBoundingClientRect();
      const bubbleRect = bubble.getBoundingClientRect();
      const fileRect = fileBase.getBoundingClientRect();
      const filenameRect = filenamePart.getBoundingClientRect();
      const videoRect = videoBase.getBoundingClientRect();
      const openRect = openButton.getBoundingClientRect();

      expect(bubbleRect.left, `${dir} bubble stays inside the allocation`).to.be.at.least(allocationRect.left - 0.5);
      expect(bubbleRect.right, `${dir} bubble stays inside the allocation`).to.be.at.most(allocationRect.right + 0.5);
      expect(fileRect.left, `${dir} file card stays inside the bubble`).to.be.at.least(bubbleRect.left - 0.5);
      expect(fileRect.right, `${dir} file card stays inside the bubble`).to.be.at.most(bubbleRect.right + 0.5);
      expect(filenameRect.left, `${dir} filename stays inside its chip`).to.be.at.least(fileRect.left - 0.5);
      expect(filenameRect.right, `${dir} filename stays inside its chip`).to.be.at.most(fileRect.right + 0.5);
      expect(getComputedStyle(filenamePart).textOverflow, `${dir} filename can ellipsize`).to.equal('ellipsis');
      expect(filenamePart.scrollWidth, `${dir} filename actually has an ellipsis boundary`).to.be.greaterThan(
        filenamePart.clientWidth,
      );
      expect(videoRect.left, `${dir} video card stays inside the bubble`).to.be.at.least(bubbleRect.left - 0.5);
      expect(videoRect.right, `${dir} video card stays inside the bubble`).to.be.at.most(bubbleRect.right + 0.5);
      expect(openRect.left, `${dir} video open action stays inside the video card`).to.be.at.least(videoRect.left - 0.5);
      expect(openRect.right, `${dir} video open action stays inside the video card`).to.be.at.most(videoRect.right + 0.5);
      expect(openRect.top, `${dir} video open action stays inside the video card`).to.be.at.least(videoRect.top - 0.5);
      expect(openRect.bottom, `${dir} video open action stays inside the video card`).to.be.at.most(videoRect.bottom + 0.5);
      expect(getComputedStyle(openButton).minInlineSize, `${dir} video open action keeps its hit floor`).to.equal('36px');
      expect(getComputedStyle(openButton).minBlockSize, `${dir} video open action keeps its hit floor`).to.equal('36px');
    }
  });
});

describe('an explicitly empty alt', () => {
  it('marks the image decorative instead of substituting a generated description', async () => {
    const el = (await fixture(
      html`<lr-media-card src="https://example.test/divider.png" kind="image" filename="divider.png" alt=""></lr-media-card>`,
    )) as LyraMediaCard;
    expect(el.alt).to.equal('');
    expect(el.shadowRoot!.querySelector('img')!.getAttribute('alt')).to.equal('');
  });

  it('still names the video control, which has no decorative state to opt into', async () => {
    const el = (await fixture(
      html`<lr-media-card src="https://example.test/a.mp4" kind="video" filename="clip.mp4" alt=""></lr-media-card>`,
    )) as LyraMediaCard;
    expect(el.shadowRoot!.querySelector('video')!.getAttribute('aria-label')).to.equal('clip.mp4');

    const bare = (await fixture(
      html`<lr-media-card src="https://example.test/a.mp4" kind="video" alt=""></lr-media-card>`,
    )) as LyraMediaCard;
    expect(bare.shadowRoot!.querySelector('video')!.getAttribute('aria-label')).to.equal('Video attachment');
  });

  it('leaves the omitted-alt fallback chain exactly as it was', async () => {
    const withFilename = (await fixture(
      html`<lr-media-card src="https://example.test/a.png" kind="image" filename="a.png"></lr-media-card>`,
    )) as LyraMediaCard;
    expect(withFilename.alt).to.equal(undefined);
    expect(withFilename.shadowRoot!.querySelector('img')!.getAttribute('alt')).to.equal('a.png');

    const withNeither = (await fixture(
      html`<lr-media-card src="https://example.test/a.png" kind="image"></lr-media-card>`,
    )) as LyraMediaCard;
    expect(withNeither.shadowRoot!.querySelector('img')!.getAttribute('alt')).to.equal('Image attachment');
  });
});

it('falls back past a whitespace-only alt and filename to the localized image name', async () => {
  const el = (await fixture(
    html`<lr-media-card kind="image" src="https://example.com/a.png" alt="   " filename="  "></lr-media-card>`,
  )) as LyraMediaCard;
  const img = el.shadowRoot!.querySelector('img[part="media"]')!;
  expect(img.getAttribute('alt')).to.equal('Image attachment');
  el.alt = '';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('img[part="media"]')!.getAttribute('alt')).to.equal('');
});

it('applies max-height on every base shape without inline style attribute writes (style-src CSP)', async () => {
  const kinds = [['image', 'https://example.test/a.png'], ['video', 'https://example.test/a.mp4'], ['file', 'https://example.test/a.pdf']] as const;
  const values: string[] = [];
  const writes = await recordInlineStyleWrites(async () => {
    for (const [kind, src] of kinds) {
      const el = await fixture<LyraMediaCard>(html`<lr-media-card kind=${kind} src=${src} filename="a" max-height="12rem"></lr-media-card>`);
      await el.updateComplete;
      values.push(el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!.style.getPropertyValue('--lr-media-card-max-height'));
    }
    const plain = await fixture<LyraMediaCard>(html`<lr-media-card kind="file" filename="a.bin" max-height="8rem"></lr-media-card>`);
    await plain.updateComplete;
    values.push(plain.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!.style.getPropertyValue('--lr-media-card-max-height'));
  });
  expect(writes).to.deep.equal([]);
  expect(values).to.deep.equal(['12rem', '12rem', '12rem', '8rem']);
});
