import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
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

describe('active-state cssprops', () => {
  type ActivePaint = Readonly<{ borderTopColor: string; backgroundColor: string }>;

  function centerOf(target: HTMLElement): [number, number] {
    const rect = target.getBoundingClientRect();
    expect(rect.width, 'the press target has real geometry').to.be.greaterThan(0);
    expect(rect.height, 'the press target has real geometry').to.be.greaterThan(0);
    return [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)];
  }

  async function pressedPaint(target: HTMLElement): Promise<ActivePaint> {
    try {
      // Polled, not asserted once: WebKit does not always have :active applied by the time the
      // synthetic mousedown promise resolves (observed failing exactly here on the safari lane while
      // passing on Chromium and Firefox in the same run). Same treatment slider.test.ts's thumb and
      // time-range.test.ts's handle paint assertions already carry. open-wc's waitUntil() default
      // timeout (1000ms) has since been observed too tight -- widened first to 15000ms, then to
      // 25000ms, both since observed insufficient on a loaded full-engine-suite WebKit shard; this
      // reproduces 0/3 locally under repeated runs (unlike three other WebKit-shard failures
      // diagnosed the same day -- image-viewer, poll-status, map -- all genuine JS-level ordering
      // races once investigated), consistent with an occasional dropped/lost synthetic pointer
      // event at the OS/compositor level rather than a bug a longer wait alone can fix. Retry the
      // whole move+down sequence, not just the wait, up to 3 times: a fresh mousedown after
      // resetMouse() gives the input pipeline a clean attempt instead of continuing to wait on one
      // that may never arrive. Each call site below raises its own mocha this.timeout() for the
      // full retry budget.
      let lastError: unknown;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt > 0) await resetMouse();
        await sendMouse({ type: 'move', position: centerOf(target) });
        await sendMouse({ type: 'down' });
        try {
          await waitUntil(
            () => target.matches(':active'),
            'the physical pointer puts the card action in its active state',
            { timeout: 8000 },
          );
          lastError = undefined;
          break;
        } catch (error) {
          lastError = error;
          await sendMouse({ type: 'up' });
        }
      }
      if (lastError) throw lastError;
      const style = getComputedStyle(target);
      return { borderTopColor: style.borderTopColor, backgroundColor: style.backgroundColor };
    } finally {
      await resetMouse();
    }
  }

  function fallbackPaint(card: LyraMediaCard): ActivePaint {
    const probe = document.createElement('span');
    probe.style.setProperty(
      'border-top-color',
      'color-mix(in oklab, var(--lr-color-brand), var(--lr-color-mix-partner) var(--lr-color-mix-active))',
    );
    probe.style.setProperty(
      'background-color',
      'color-mix(in oklab, var(--lr-color-surface), var(--lr-color-mix-partner) var(--lr-color-mix-active))',
    );
    card.shadowRoot!.append(probe);
    const style = getComputedStyle(probe);
    const paint = { borderTopColor: style.borderTopColor, backgroundColor: style.backgroundColor };
    probe.remove();
    return paint;
  }

  it('keeps the prior token-derived active paint when no component property is supplied', async function () {
    // pressedPaint() can now run up to 3 retry attempts at 8000ms each; mocha's own
    // suite-wide 6000ms default (see web-test-runner.config.js) would otherwise cut it off first.
    this.timeout(35000);
    const card = (await fixture(html`
      <lr-media-card data-lr-theme-scope
        style="--lr-transition-fast: 0ms"
        src="https://example.test/roof-photo.png"
        kind="image"
        filename="roof-photo.png"
      ></lr-media-card>
    `)) as LyraMediaCard;
    const target = card.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

    expect(await pressedPaint(target)).to.deep.equal(fallbackPaint(card));
  });

  it('inherits pressed border and background properties from an ancestor for image and file actions', async function () {
    // Two cards each call pressedPaint() in the loop below, each now up to 3 retry attempts at
    // 8000ms; mocha's own suite-wide 6000ms default (see web-test-runner.config.js) would
    // otherwise cut this off long before either could finish.
    this.timeout(70000);
    const wrapper = await fixture<HTMLElement>(html`
      <div style="
        --lr-media-card-active-border-color: rgb(10, 20, 30);
        --lr-media-card-active-bg: rgb(40, 50, 60);
      ">
        <lr-media-card data-lr-theme-scope
          style="--lr-transition-fast: 0ms"
          src="https://example.test/roof-photo.png"
          kind="image"
          filename="roof-photo.png"
        ></lr-media-card>
        <lr-media-card data-lr-theme-scope
          style="--lr-transition-fast: 0ms"
          src="https://example.test/quarterly-report.pdf"
          kind="file"
          filename="quarterly-report.pdf"
        ></lr-media-card>
      </div>
    `);
    const cards = [...wrapper.querySelectorAll<LyraMediaCard>('lr-media-card')];
    expect(cards.length).to.equal(2);

    for (const card of cards) {
      const target = card.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      expect(getComputedStyle(card).getPropertyValue('--lr-media-card-active-border-color').trim()).to.equal(
        'rgb(10, 20, 30)',
      );
      expect(getComputedStyle(card).getPropertyValue('--lr-media-card-active-bg').trim()).to.equal('rgb(40, 50, 60)');
      expect(getComputedStyle(target).getPropertyValue('--lr-media-card-active-border-color').trim()).to.equal(
        'rgb(10, 20, 30)',
      );
      expect(getComputedStyle(target).getPropertyValue('--lr-media-card-active-bg').trim()).to.equal('rgb(40, 50, 60)');
      if (target instanceof HTMLAnchorElement) {
        // resetMouse() releases the physical pointer after the assertion. Keep that real click
        // from navigating away while preserving the browser's actual :active state.
        target.addEventListener('click', (event) => event.preventDefault());
      }
      expect(await pressedPaint(target), `${card.kind} action receives the inherited pressed paint`).to.deep.equal({
        borderTopColor: 'rgb(10, 20, 30)',
        backgroundColor: 'rgb(40, 50, 60)',
      });
    }
  });
});

describe('lr-media-card parity pass: resting background token, disabled, pressed/current forwarding', () => {
  const partOf = (el: LyraMediaCard, selector: string): HTMLElement =>
    el.shadowRoot!.querySelector(selector) as HTMLElement;

  it('retints the resting card frame through --lr-media-card-bg', async () => {
    const el = await fixture<LyraMediaCard>(
      html`<lr-media-card kind="file" filename="notes.txt" style="--lr-media-card-bg: rgb(1, 2, 3)"></lr-media-card>`
    );
    expect(getComputedStyle(partOf(el, '[part="base"]')).backgroundColor).to.equal('rgb(1, 2, 3)');
  });

  it('leaves the resting frame on the shared surface token when --lr-media-card-bg is unset', async () => {
    const el = await fixture<LyraMediaCard>(
      html`<lr-media-card data-lr-theme-scope kind="file" filename="notes.txt" style="--lr-color-surface: rgb(4, 5, 6)"></lr-media-card>`
    );
    expect(getComputedStyle(partOf(el, '[part="base"]')).backgroundColor).to.equal('rgb(4, 5, 6)');
  });

  it('defaults disabled to false and leaves the image action operable', async () => {
    const el = await fixture<LyraMediaCard>(
      html`<lr-media-card kind="image" src=${DATA_URI} alt="Chart"></lr-media-card>`
    );
    expect(el.disabled).to.equal(false);
    expect(el.hasAttribute('disabled')).to.equal(false);
    expect((partOf(el, 'button[part="base"]') as HTMLButtonElement).disabled).to.equal(false);
  });

  it('disables the image action, dims it, and stops lr-media-open', async () => {
    const el = await fixture<LyraMediaCard>(
      html`<lr-media-card
        kind="image"
        src=${DATA_URI}
        alt="Chart"
        disabled
        style="--lr-opacity-disabled: 0.42"
      ></lr-media-card>`
    );
    const button = partOf(el, 'button[part="base"]') as HTMLButtonElement;
    expect(el.hasAttribute('disabled')).to.equal(true);
    expect(button.disabled).to.equal(true);
    expect(getComputedStyle(button).opacity).to.equal('0.42');
    expect(getComputedStyle(button).cursor).to.equal('not-allowed');

    let opens = 0;
    el.addEventListener('lr-media-open', () => (opens += 1));
    button.click();
    el.click();
    expect(opens).to.equal(0);
  });

  // The disabled paint is keyed off state the rendered element already carries natively, not off a
  // second invented attribute: only a pseudo-class may follow ::part(), so ::part(base):disabled is
  // a selector a consumer can actually write, while ::part(base)[data-disabled] never parses.
  it('lets an outside rule reach the disabled image action through ::part(base):disabled', async () => {
    const el = await fixture<LyraMediaCard>(
      html`<lr-media-card kind="image" src=${DATA_URI} alt="Chart" disabled></lr-media-card>`
    );
    const sheet = document.createElement('style');
    sheet.textContent = 'lr-media-card::part(base):disabled { outline-color: rgb(9, 9, 9); }';
    document.head.append(sheet);
    try {
      expect(getComputedStyle(partOf(el, 'button[part="base"]')).outlineColor).to.equal('rgb(9, 9, 9)');
    } finally {
      sheet.remove();
    }
  });

  it('leaves an enabled image action untouched by that same ::part(base):disabled rule', async () => {
    const el = await fixture<LyraMediaCard>(
      html`<lr-media-card kind="image" src=${DATA_URI} alt="Chart"></lr-media-card>`
    );
    const sheet = document.createElement('style');
    sheet.textContent = 'lr-media-card::part(base):disabled { outline-color: rgb(9, 9, 9); }';
    document.head.append(sheet);
    try {
      expect(getComputedStyle(partOf(el, 'button[part="base"]')).outlineColor).to.not.equal('rgb(9, 9, 9)');
    } finally {
      sheet.remove();
    }
  });

  it('lets an outside rule reach the disabled file anchor through the reflected host attribute', async () => {
    const el = await fixture<LyraMediaCard>(
      html`<lr-media-card kind="file" src="https://example.com/a.pdf" filename="a.pdf" disabled></lr-media-card>`
    );
    const sheet = document.createElement('style');
    // An anchor has no :disabled pseudo-class, so the host attribute (reflected) is the route --
    // the selector sits BEFORE ::part(), which is valid.
    sheet.textContent = 'lr-media-card[disabled]::part(base) { outline-color: rgb(9, 9, 9); }';
    document.head.append(sheet);
    try {
      expect(getComputedStyle(partOf(el, 'a[part="base"]')).outlineColor).to.equal('rgb(9, 9, 9)');
    } finally {
      sheet.remove();
    }
  });

  it('dims and blocks the pointer on a disabled file anchor without an invented attribute', async () => {
    const el = await fixture<LyraMediaCard>(
      html`<lr-media-card
        kind="file"
        src="https://example.com/a.pdf"
        filename="a.pdf"
        disabled
        style="--lr-opacity-disabled: 0.42"
      ></lr-media-card>`
    );
    const link = partOf(el, 'a[part="base"]');
    expect(link.hasAttribute('data-disabled'), 'aria-disabled already carries this state').to.equal(false);
    expect(getComputedStyle(link).opacity).to.equal('0.42');
    expect(getComputedStyle(link).cursor).to.equal('not-allowed');
  });

  it('disables the video open-button without touching the embedded player', async () => {
    const el = await fixture<LyraMediaCard>(
      html`<lr-media-card kind="video" src="https://example.com/clip.mp4" filename="clip.mp4" disabled></lr-media-card>`
    );
    const open = partOf(el, '[part="open-button"]') as HTMLButtonElement;
    expect(open.disabled).to.equal(true);
    const video = partOf(el, 'video[part="media"]') as HTMLVideoElement;
    expect(video.hasAttribute('controls'), 'the player keeps its own native controls').to.equal(true);
  });

  it('strips href from a disabled file anchor and marks it aria-disabled', async () => {
    const el = await fixture<LyraMediaCard>(
      html`<lr-media-card kind="file" src="https://example.com/a.pdf" filename="a.pdf" disabled></lr-media-card>`
    );
    const link = partOf(el, 'a[part="base"]') as HTMLAnchorElement;
    expect(link.hasAttribute('href'), 'a disabled file card cannot download').to.equal(false);
    expect(link.getAttribute('aria-disabled')).to.equal('true');
    expect(link.getAttribute('tabindex')).to.equal('-1');
    expect(
      link.getAttribute('role'),
      'the dropped href must be replaced by an explicit role, or aria-label is prohibited',
    ).to.equal('link');
  });

  it('renders aria-disabled="false" and keeps the href on an enabled file anchor', async () => {
    const el = await fixture<LyraMediaCard>(
      html`<lr-media-card kind="file" src="https://example.com/a.pdf" filename="a.pdf"></lr-media-card>`
    );
    const link = partOf(el, 'a[part="base"]') as HTMLAnchorElement;
    expect(link.getAttribute('href')).to.equal('https://example.com/a.pdf');
    expect(link.getAttribute('aria-disabled')).to.equal('false');
    expect(link.hasAttribute('tabindex')).to.equal(false);
  });

  it('forwards host aria-pressed and aria-current onto the image action reactively', async () => {
    const el = await fixture<LyraMediaCard>(
      html`<lr-media-card kind="image" src=${DATA_URI} alt="Chart" aria-pressed="true" aria-current="true"></lr-media-card>`
    );
    const button = () => partOf(el, 'button[part="base"]');
    expect(button().getAttribute('aria-pressed')).to.equal('true');
    expect(button().getAttribute('aria-current')).to.equal('true');

    el.setAttribute('aria-pressed', 'false');
    await el.updateComplete;
    expect(button().getAttribute('aria-pressed')).to.equal('false');

    el.removeAttribute('aria-pressed');
    el.removeAttribute('aria-current');
    await el.updateComplete;
    expect(button().hasAttribute('aria-pressed')).to.equal(false);
    expect(button().hasAttribute('aria-current')).to.equal(false);
  });

  it('forwards aria-current but never aria-pressed onto the file anchor, and both onto the video open-button', async () => {
    const file = await fixture<LyraMediaCard>(
      html`<lr-media-card
        kind="file"
        src="https://example.com/a.pdf"
        filename="a.pdf"
        aria-pressed="mixed"
        aria-current="page"
      ></lr-media-card>`
    );
    expect(partOf(file, 'a[part="base"]').getAttribute('aria-current')).to.equal('page');
    expect(
      partOf(file, 'a[part="base"]').hasAttribute('aria-pressed'),
      'a link is not a toggle -- aria-pressed is not in role=link\'s supported set',
    ).to.equal(false);
    await expect(file).to.be.accessible();

    const video = await fixture<LyraMediaCard>(
      html`<lr-media-card
        kind="video"
        src="https://example.com/clip.mp4"
        filename="clip.mp4"
        aria-pressed="true"
      ></lr-media-card>`
    );
    expect(partOf(video, '[part="open-button"]').getAttribute('aria-pressed')).to.equal('true');
  });

  it('ignores values outside the aria-pressed/aria-current vocabularies', async () => {
    const el = await fixture<LyraMediaCard>(
      html`<lr-media-card kind="image" src=${DATA_URI} alt="Chart" aria-pressed="yes" aria-current="maybe"></lr-media-card>`
    );
    expect(partOf(el, 'button[part="base"]').hasAttribute('aria-pressed')).to.equal(false);
    expect(partOf(el, 'button[part="base"]').hasAttribute('aria-current')).to.equal(false);
  });

  it('stays accessible as a disabled, pressed, right-to-left file card', async () => {
    const el = await fixture<LyraMediaCard>(
      html`<lr-media-card
        dir="rtl"
        kind="file"
        src="https://example.com/a.pdf"
        filename="تقرير.pdf"
        disabled
        aria-current="page"
      ></lr-media-card>`
    );
    // color-contrast is excluded, not ignored: the chip paints at --lr-opacity-disabled, and WCAG
    // 1.4.3 exempts text that is part of an inactive user interface component -- an exemption axe
    // cannot see, because the opacity sits on the anchor rather than on a native disabled control.
    await expect(el).to.be.accessible({ ignoredRules: ['color-contrast'] });
  });
});
