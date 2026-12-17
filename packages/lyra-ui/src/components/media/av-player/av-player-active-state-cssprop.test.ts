import { aTimeout, fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-av-player.js';
import '../../lr-virtual-list.js';
import type { LyraAvPlayer } from '../../lr-av-player.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { MP3_SRC, MP4_SRC, waitForStableLayout, hoverAndAwaitPaint, assertiveAnnouncements, CUES, mediaEl, cueRows } from '../../../../test/av-player-fixtures.js';

expectLocaleFallback('ar-EG', [
  'avPlayerFailedToLoad',
  'avPlayerLabel',
  'avPlayerPlaybackRate',
  'avPlayerPosition',
  'avPlayerRateOption',
  'avPlayerTimeline',
  'avPlayerTranscript',
]);

expectLocaleFallback('tr', [
  'avPlayerFailedToLoad',
  'avPlayerLabel',
  'avPlayerPlaybackRate',
  'avPlayerPosition',
  'avPlayerRateOption',
  'avPlayerTimeline',
  'avPlayerTranscript',
]);

/**
 * Presses `target` and polls `predicate` for the transitioned pressed/active paint it is expected
 * to produce. Same re-landing tolerance as `hoverAndAwaitPaint`, extended to the pressed state:
 * waits for layout to settle, lands the hover, presses, and if the poll ever observes `:active`
 * lost (the same late layout shift `waitForStableLayout` documents can strand an already-landed
 * pointer, or a stray release) releases and re-lands both the hover and the press rather than
 * letting the predicate race a target that moved out from under an already-pressed pointer.
 */
async function pressAndAwaitPaint(
  target: Element,
  hoverMessage: string,
  predicate: () => boolean,
  paintMessage: string,
  options: { timeout?: number; point?: (rect: DOMRect) => [number, number] } = {},
): Promise<void> {
  const { timeout = 2000, point } = options;
  const land = async (): Promise<void> => {
    await waitForStableLayout(target);
    await hoverUntilMatched(target, hoverMessage, point);
    await sendMouse({ type: 'down' });
  };
  await land();
  await waitUntil(
    async () => {
      if (!target.matches(':active')) {
        await land();
      }
      return predicate();
    },
    paintMessage,
    { timeout },
  );
}

describe('i18n', () => {
  for (const locale of ['tr', 'ar-EG']) {
    it(`uses the declared ${locale} fallback for native media failures`, async () => {
      const el = (await fixture(html`<lr-av-player lang=${locale}></lr-av-player>`)) as LyraAvPlayer;
      const error = oneEvent(el, 'lr-render-error');
      mediaEl(el).dispatchEvent(new Event('error'));
      await error;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('The media failed to load.');
      expect(assertiveAnnouncements()).to.deep.equal(['The media failed to load.']);
    });
  }

  it('routes every localized string through a .strings override, reaching the rendered DOM', async () => {
    const el = (await fixture(html`
      <lr-av-player
        src=${MP3_SRC}
        .cues=${CUES}
        .highlights=${[{ id: 'h1', anchor: { kind: 'time-range', start: 5 } }]}
        .strings=${{
          avPlayerLabel: 'Lecteur audio/vidéo',
          avPlayerFailedToLoad: 'Échec du chargement du média.',
          avPlayerPlaybackRate: 'Vitesse de lecture',
          avPlayerTimeline: 'Chercher',
          avPlayerPosition: '{current} sur {duration}',
          avPlayerTranscript: 'Transcription',
          viewerHighlightLabel: 'Surligner',
        }}
      ></lr-av-player>
    `)) as LyraAvPlayer;
    await el.updateComplete;

    const media = mediaEl(el);
    expect(media.getAttribute('aria-label')).to.equal('Lecteur audio/vidéo');

    const rateSelect = el.shadowRoot!.querySelector('[part="rate-select"]') as HTMLSelectElement;
    expect(rateSelect.getAttribute('aria-label')).to.equal('Vitesse de lecture');

    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    expect(timeline.getAttribute('aria-label')).to.equal('Chercher');
    expect(timeline.getAttribute('aria-valuetext')).to.equal('0:00 sur 0:00');

    const transcript = el.shadowRoot!.querySelector('[part="transcript"]') as HTMLElement;
    expect(transcript.getAttribute('aria-label')).to.equal('Transcription');

    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const marker = el.shadowRoot!.querySelector('[part="timeline-marker"]') as HTMLElement;
    expect(marker.getAttribute('aria-label')).to.equal('Surligner at 0:05');

    const errorPromise = oneEvent(el, 'lr-render-error');
    media.dispatchEvent(new Event('error'));
    await errorPromise;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Échec du chargement du média.');
  });
});

describe('render error', () => {
  it('fires one lr-render-error and announcement for duplicate native failures in one generation', async () => {
    const el = (await fixture(html`<lr-av-player></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    let count = 0;
    el.addEventListener('lr-render-error', () => count++);
    media.dispatchEvent(new Event('error'));
    media.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(count).to.equal(1);
    expect(assertiveAnnouncements()).to.deep.equal(['The media failed to load.']);
    const error = el.shadowRoot!.querySelector('[part="error"]')!;
    expect(error.getAttribute('role')).to.equal(null);
    expect(el.shadowRoot!.querySelectorAll('[role="alert"], [role="status"], [aria-live]').length).to.equal(0);
  });

  it('preserves native MediaError identity and emits again only for a replacement error', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    const first = { code: 3, message: 'Decode failed' } as MediaError;
    const second = { code: 4, message: 'Unsupported source' } as MediaError;
    const reported: unknown[] = [];
    el.addEventListener('lr-render-error', (event) => reported.push(event.detail.error));
    Object.defineProperty(media, 'error', { value: first, configurable: true });
    media.dispatchEvent(new Event('error'));
    media.dispatchEvent(new Event('error'));
    Object.defineProperty(media, 'error', { value: second, configurable: true });
    media.dispatchEvent(new Event('error'));
    expect(reported).to.deep.equal([first, second]);
  });
});

describe('render branches', () => {
  it('renders an error region instead of a media element when src is unsafe', async () => {
    const el = (await fixture(html`
      <lr-av-player src="javascript:alert(1)" aria-label="Episode controls"></lr-av-player>
    `)) as LyraAvPlayer;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(el.shadowRoot!.querySelectorAll('audio, video').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(1);
    expect(base.hasAttribute('role')).to.be.false;
    expect(base.hasAttribute('aria-label')).to.be.false;
    expect(el.getAttribute('aria-label')).to.equal('Episode controls');
    expect(el.shadowRoot!.querySelector('[part="error"]')!.getAttribute('role')).to.equal(null);
    expect(assertiveAnnouncements(), 'an already-invalid mount is not a live transition').to.deep.equal([]);
    await expect(el).to.be.accessible();
  });

  it('drops unsafe video poster URLs while retaining safe media schemes', async () => {
    const blobPoster = URL.createObjectURL(
      new Blob(['<svg xmlns="http://www.w3.org/2000/svg"/>'], { type: 'image/svg+xml' }),
    );
    try {
      const el = (await fixture(html`<lr-av-player src=${MP4_SRC}></lr-av-player>`)) as LyraAvPlayer;
      for (const poster of [
        '#poster',
        'http://example.test/cover.jpg',
        blobPoster,
        'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==',
      ]) {
        el.poster = poster;
        await el.updateComplete;
        expect(mediaEl(el).getAttribute('poster'), poster).to.equal(poster);
      }

      for (const poster of ['javascript:alert(1)', 'java\tscript:alert(1)']) {
        el.poster = poster;
        await el.updateComplete;
        expect(mediaEl(el).hasAttribute('poster'), poster).to.be.false;
      }
    } finally {
      URL.revokeObjectURL(blobPoster);
    }
  });

  it('announces a post-mount transition to an unsafe source without losing the named region', async () => {
    const el = (await fixture(html`<lr-av-player aria-label="Episode controls"></lr-av-player>`)) as LyraAvPlayer;
    const rejection = oneEvent(el, 'lr-render-error');
    el.src = 'javascript:alert(1)';
    await el.updateComplete;
    expect((await rejection).detail.error).to.be.instanceOf(TypeError);
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.hasAttribute('role')).to.be.false;
    expect(base.hasAttribute('aria-label')).to.be.false;
    expect(el.getAttribute('aria-label')).to.equal('Episode controls');
    expect(assertiveAnnouncements()).to.deep.equal(['The media failed to load.']);
  });

  it('treats detached and first-reconnect unsafe source writes as state, not observable transitions', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const parent = el.parentElement!;
    let failures = 0;
    el.addEventListener('lr-render-error', () => failures++);

    el.remove();
    el.src = 'javascript:detached()';
    await el.updateComplete;
    expect(failures).to.equal(0);
    parent.append(el);
    await el.updateComplete;
    expect(failures).to.equal(0);
    expect(assertiveAnnouncements()).to.deep.equal([]);

    el.src = MP3_SRC;
    await el.updateComplete;
    el.remove();
    el.src = 'javascript:queued-before-reconnect()';
    parent.append(el);
    await el.updateComplete;
    expect(failures).to.equal(0);
    expect(assertiveAnnouncements()).to.deep.equal([]);
  });

  it('does not report source absence as an unsafe-source failure', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    let failures = 0;
    el.addEventListener('lr-render-error', () => failures++);
    el.src = '';
    await el.updateComplete;
    expect(failures).to.equal(0);
  });

  it('omits the src attribute entirely when kind is forced to audio with no src set', async () => {
    const el = (await fixture(html`<lr-av-player kind="audio"></lr-av-player>`)) as LyraAvPlayer;
    await el.updateComplete;
    const audio = el.shadowRoot!.querySelector('audio');
    // A present-but-empty src makes the element resolve the page URL as media and fire `error`
    // (MediaError.code 4), which would paint a role="alert" failure state for a component the
    // consumer has not configured yet.
    expect(audio!.hasAttribute('src'), 'src must be absent, not empty').to.be.false;
    expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);
  });
});

describe('active-state cssprop escape hatches', () => {
  function resolvedIn(root: DocumentFragment | ShadowRoot, declaration: string, property: string): string {
    const probe = document.createElement('span');
    probe.setAttribute('style', declaration);
    (root as ShadowRoot).appendChild(probe);
    const value = getComputedStyle(probe).getPropertyValue(property);
    probe.remove();
    return value;
  }
  const cueRoot = (el: LyraAvPlayer): ShadowRoot => el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!;
  // Every cue-current end value used below is fully opaque (a literal rgb() override, or the
  // opaque --lr-color-brand-quiet fallback), so mid-transition frames are the only ones that ever
  // report a fractional alpha -- polling for full opacity is a generic "the transition settled"
  // signal that works regardless of which color it settles on. Opacity alone is not enough, though:
  // Gecko's final interpolated frame carries an alpha a hair under 1 that serializes as
  // `rgba(r, g, b, 1)`, so the caller also waits for the element's running transitions to finish.
  function isFullyOpaqueColor(color: string): boolean {
    const match = /^rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)$/.exec(color);
    return match === null || Number(match[1]) === 1;
  }

  async function withMarker(style = ''): Promise<{ el: LyraAvPlayer; marker: HTMLElement }> {
    const wrapper = (await fixture(html`<div style=${style}>
      <lr-av-player
        src=${MP3_SRC}
        .highlights=${[{ id: 'h1', anchor: { kind: 'time-range', start: 10, end: 20 } }]}
        active-highlight-id="h1"
      ></lr-av-player>
    </div>`)) as HTMLElement;
    const el = wrapper.querySelector('lr-av-player') as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const marker = el.shadowRoot!.querySelector('[part="timeline-marker"][data-active]') as HTMLElement;
    return { el, marker };
  }

  // `renderCue`'s rows are committed into `<lr-virtual-list>`'s own shadow root, so this component's
  // stylesheet reaches them through `lr-virtual-list::part(...)` rather than a bare `[part='cue']`
  // selector, and the state variants ride a part list (`cue cue-current`) since Shadow Parts forbids
  // an attribute selector after `::part()`. Every assertion below is on the real cue button in the
  // real state -- a stylesheet-text or probe-element assertion cannot tell a matching selector apart
  // from an inert one. `[part='timeline-marker']` renders directly in av-player's own shadow root.
  async function withCues(style = ''): Promise<LyraAvPlayer> {
    const wrapper = (await fixture(html`<div style=${style}><lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player></div>`)) as HTMLElement;
    const el = wrapper.querySelector('lr-av-player') as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'currentTime', { value: 12, writable: true, configurable: true });
    media.dispatchEvent(new Event('timeupdate')); // 12s lands inside cue c2 -> aria-current
    await el.search('host'); // matches c1/c2, activeIndex 0 -> c1 carries data-active-match
    await el.updateComplete;
    expect(cueRoot(el).querySelector('[part~="cue"][aria-current="true"]'), 'a cue is current').to.exist;
    expect(cueRoot(el).querySelector('[part~="cue"][data-active-match]'), 'a cue is the active match').to.exist;
    // The cue-current part list is added well after the initial paint (this timeupdate), so its
    // background-color change is a real transition from the base ::part(cue) `transparent` --
    // poll until the interpolation reaches its fully-opaque end value rather than reading
    // synchronously (which would sample a starting or mid-interpolation, partially transparent
    // value) or merely checking it moved off transparent (still mid-interpolation).
    const current = cueRoot(el).querySelector('[part~="cue-current"]') as HTMLElement;
    await waitUntil(
      () => current.getAnimations().length === 0 && isFullyOpaqueColor(getComputedStyle(current).backgroundColor),
      'the current cue background-color transition never settled',
    );
    return el;
  }

  const currentCue = (el: LyraAvPlayer): HTMLElement => cueRoot(el).querySelector('[part~="cue-current"]') as HTMLElement;
  const activeMatchCue = (el: LyraAvPlayer): HTMLElement => cueRoot(el).querySelector('[part~="cue-active-match"]') as HTMLElement;

  it('renders a cue with the component chrome rather than the raw UA button appearance', async () => {
    const el = await withCues();
    const cue = cueRows(el)[2]!; // neither current nor a search match: the plain `cue` treatment
    const style = getComputedStyle(cue);
    // A raw UA button computes to padding 1px 6px, a grey background and a visible border here.
    expect(style.padding).to.not.equal('1px 6px');
    expect(style.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    expect(style.borderStyle).to.equal('none');
    expect(style.display).to.equal('block');
    expect(style.textAlign).to.equal('start');
    expect(style.cursor).to.equal('pointer');
    expect(style.color).to.equal(resolvedIn(cueRoot(el), 'color: var(--lr-color-text)', 'color'));
  });

  it('styles a cue time and speaker label', async () => {
    const el = await withCues();
    const time = cueRoot(el).querySelector('[part="cue-time"]') as HTMLElement;
    expect(getComputedStyle(time).color).to.equal(resolvedIn(cueRoot(el), 'color: var(--lr-color-text)', 'color'));
    const speaker = cueRoot(el).querySelector('[part="cue-speaker"]') as HTMLElement;
    expect(getComputedStyle(speaker).fontWeight).to.equal(
      getComputedStyle(speaker).getPropertyValue('--lr-font-weight-semibold').trim(),
    );
  });

  it('outlines every search match, and the active match with the heavier solid treatment', async () => {
    const el = await withCues();
    const match = activeMatchCue(el);
    expect(getComputedStyle(match).outlineStyle).to.equal('solid');
    const plainMatch = cueRows(el).find((row) => row.hasAttribute('data-match') && !row.hasAttribute('data-active-match'))!;
    expect(getComputedStyle(plainMatch).outlineStyle).to.equal('dashed');
    const warning = resolvedIn(cueRoot(el), 'outline: 1px solid var(--lr-color-warning)', 'outline-color');
    expect(getComputedStyle(plainMatch).outlineColor).to.equal(warning);
  });

  it('--lr-av-player-marker-active-color recolors the active timeline-marker outline', async () => {
    const { marker } = await withMarker('--lr-av-player-marker-active-color: rgb(0, 51, 102)');
    expect(getComputedStyle(marker).outlineColor).to.equal('rgb(0, 51, 102)');
  });

  it('--lr-av-player-marker-bg / --lr-av-player-marker-<tone>-bg retint each timeline-marker tone independently of the shared success/warning/danger tokens', async () => {
    const wrapper = (await fixture(html`<div style="--lr-av-player-marker-bg: rgb(10, 20, 30); --lr-av-player-marker-success-bg: rgb(40, 50, 60)">
      <lr-av-player
        src=${MP3_SRC}
        .highlights=${[
          { id: 'h1', anchor: { kind: 'time-range', start: 5 } },
          { id: 'h2', anchor: { kind: 'time-range', start: 20 }, tone: 'success' },
        ]}
      ></lr-av-player>
    </div>`)) as HTMLElement;
    const el = wrapper.querySelector('lr-av-player') as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const markers = [...el.shadowRoot!.querySelectorAll('[part="timeline-marker"]')] as HTMLElement[];
    expect(markers.length).to.equal(2);
    expect(getComputedStyle(markers[0]!).backgroundColor, 'the untoned marker reads --lr-av-player-marker-bg').to.equal('rgb(10, 20, 30)');
    expect(getComputedStyle(markers[1]!).backgroundColor, 'the success-toned marker reads --lr-av-player-marker-success-bg').to.equal('rgb(40, 50, 60)');
  });

  it('mixes a timeline marker hover and pressed fill from its own tone, and makes pressed the stronger step', async () => {
    // The interaction states used to be a brightness filter, which needed no knowledge of the fill
    // and so could not be got wrong per tone. A colour mix can be: written against the untoned
    // default it would flatten every toned marker to brand the moment the pointer arrived. Hence
    // the two halves below -- each marker mixes from ITS OWN resting fill, and pressed is a further
    // step rather than a repeat of hover.
    const wrapper = (await fixture(html`<div data-lr-theme-scope style="--lr-transition-fast: 0ms linear">
      <lr-av-player
        kind="audio"
        .highlights=${[
          { id: 'h1', anchor: { kind: 'time-range', start: 5 } },
          { id: 'h2', anchor: { kind: 'time-range', start: 60 }, tone: 'danger' },
        ]}
      ></lr-av-player>
    </div>`)) as HTMLElement;
    const el = wrapper.querySelector('lr-av-player') as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const markers = [...el.shadowRoot!.querySelectorAll('[part="timeline-marker"]')] as HTMLElement[];
    expect(markers.length).to.equal(2);

    const plainFill = getComputedStyle(markers[0]!).backgroundColor;
    const dangerFill = getComputedStyle(markers[1]!).backgroundColor;
    expect(plainFill, 'the untoned fill is not empty').to.not.equal('');
    expect(dangerFill, 'the danger tone supplies its own fill for the mixes to read').to.not.equal(plainFill);

    const target = markers[1]!;
    target.scrollIntoView({ block: 'center', inline: 'center' });
    await aTimeout(0);
    const rect = target.getBoundingClientRect();
    expect(rect.width, 'the marker has real geometry to point at').to.be.greaterThan(0);
    const resting = getComputedStyle(target).backgroundColor;
    try {
      await hoverAndAwaitPaint(
        target,
        'the native pointer never reached the marker',
        () => getComputedStyle(target).backgroundColor !== resting,
        'hover moves the marker off its resting fill',
      );
      const hovered = getComputedStyle(target).backgroundColor;

      await pressAndAwaitPaint(
        target,
        'the native pointer never reached the marker',
        () => getComputedStyle(target).backgroundColor !== hovered,
        'pressed is a further step, not a repeat of hover',
      );
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
  });

  it('--lr-av-player-cue-current-bg retints the current transcript cue', async () => {
    const el = await withCues('--lr-av-player-cue-current-bg: rgb(0, 51, 102)');
    expect(getComputedStyle(currentCue(el)).backgroundColor).to.equal('rgb(0, 51, 102)');
  });

  it('--lr-av-player-cue-hover-bg retints transcript cue row hover feedback, and the press mix reuses the same hook, independently of the shared --lr-color-brand-quiet token', async () => {
    const el = await withCues(
      '--lr-transition-fast: 0ms linear; --lr-av-player-cue-hover-bg: rgb(7, 8, 9); --lr-color-brand-quiet: rgb(4, 5, 6); --lr-color-mix-partner: rgb(255, 255, 255); --lr-color-mix-active: 75%',
    );
    const cue = cueRows(el)[2]!; // plain cue: neither current nor a search match
    try {
      await hoverAndAwaitPaint(
        cue,
        'the transcript cue row never registered :hover',
        () => getComputedStyle(cue).backgroundColor === 'rgb(7, 8, 9)',
        'cue hover never read --lr-av-player-cue-hover-bg over the shared --lr-color-brand-quiet token',
      );

      await pressAndAwaitPaint(
        cue,
        'the transcript cue row never registered :hover',
        () => getComputedStyle(cue).backgroundColor !== 'rgb(7, 8, 9)',
        'pressed mixes further from --lr-av-player-cue-hover-bg rather than repeating hover',
      );
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
  });

  it('--lr-av-player-cue-match-color recolors the other search-match cue outlines', async () => {
    const el = await withCues('--lr-av-player-cue-match-color: rgb(0, 102, 51)');
    const other = [...cueRoot(el).querySelectorAll<HTMLElement>('[part~="cue-match"]')]
      .find((cue) => !cue.part.contains('cue-active-match'));
    expect(other !== undefined).to.be.true;
    expect(getComputedStyle(other!).outlineColor).to.equal('rgb(0, 102, 51)');
    expect(getComputedStyle(activeMatchCue(el)).outlineColor).to.not.equal('rgb(0, 102, 51)');
  });

  it('--lr-av-player-rate-select-hover-bg paints the hovered rate select', async () => {
    const el = (await fixture(html`
      <lr-av-player data-lr-theme-scope src=${MP4_SRC} style="--lr-transition-fast: 0ms linear; --lr-av-player-rate-select-hover-bg: rgb(4, 5, 6)"></lr-av-player>
    `)) as LyraAvPlayer;
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector('[part="rate-select"]') as HTMLSelectElement;
    try {
      await hoverAndAwaitPaint(
        select,
        'the rate-select never registered :hover',
        () => getComputedStyle(select).backgroundColor === 'rgb(4, 5, 6)',
        'the rate-select hover token never painted',
      );
    } finally {
      await resetMouse();
    }
  });

  it('--lr-av-player-cue-active-match-color recolors the active search-match cue outline', async () => {
    const el = await withCues('--lr-av-player-cue-active-match-color: rgb(0, 51, 102)');
    expect(getComputedStyle(activeMatchCue(el)).outlineColor).to.equal('rgb(0, 51, 102)');
  });

  it('renders byte-identical to the pre-hatch tokens when unset', async () => {
    const { el: elM, marker } = await withMarker();
    expect(getComputedStyle(marker).outlineColor).to.equal(
      resolvedIn(elM.shadowRoot!, 'outline: 1px solid var(--lr-color-brand)', 'outline-color'),
    );
    expect(getComputedStyle(marker).backgroundColor).to.equal(
      resolvedIn(elM.shadowRoot!, 'background: color-mix(in srgb, var(--lr-color-brand) 35%, transparent)', 'background-color'),
    );
    const el = await withCues();
    expect(getComputedStyle(currentCue(el)).backgroundColor).to.equal(
      resolvedIn(cueRoot(el), 'background: var(--lr-color-brand-quiet)', 'background-color'),
    );
    expect(getComputedStyle(activeMatchCue(el)).outlineColor).to.equal(
      resolvedIn(cueRoot(el), 'outline: 1px solid var(--lr-color-warning)', 'outline-color'),
    );
  });

  it('exposes the cue parts to a consumer through exportparts', async () => {
    const style = document.createElement('style');
    style.textContent = `
      lr-av-player::part(cue) { letter-spacing: 3px; }
      lr-av-player::part(cue-current) { background: rgb(1, 2, 3); }
      lr-av-player::part(cue-active-match) { outline-color: rgb(4, 5, 6); }
      lr-av-player::part(cue-time) { color: rgb(7, 8, 9); }
      lr-av-player::part(cue-text) { color: rgb(10, 11, 12); }
    `;
    document.head.append(style);
    try {
      const el = await withCues();
      expect(getComputedStyle(cueRows(el)[0]!).letterSpacing).to.equal('3px');
      expect(getComputedStyle(currentCue(el)).backgroundColor).to.equal('rgb(1, 2, 3)');
      expect(getComputedStyle(activeMatchCue(el)).outlineColor).to.equal('rgb(4, 5, 6)');
      expect(getComputedStyle(cueRoot(el).querySelector('[part="cue-time"]') as HTMLElement).color).to.equal('rgb(7, 8, 9)');
      expect(getComputedStyle(cueRoot(el).querySelector('[part="cue-text"]') as HTMLElement).color).to.equal('rgb(10, 11, 12)');
    } finally {
      style.remove();
    }
  });

  // Light themed values: the cue rules now genuinely paint, so a dark background would put the
  // cue's own quiet-toned timestamp below the contrast threshold.
  it('is accessible with every active-state prop themed', async () => {
    const el = await withCues(
      '--lr-av-player-marker-active-color: rgb(0, 51, 102); --lr-av-player-cue-current-bg: rgb(255, 255, 240); --lr-av-player-cue-active-match-color: rgb(0, 34, 68)',
    );
    expect(getComputedStyle(currentCue(el)).backgroundColor).to.equal('rgb(255, 255, 240)');
    await expect(el).to.be.accessible();
  });
});

describe('lr-av-player remediation', () => {
  it('toggles playback once while Space is held on the timeline', async () => {
    const el = (await fixture(html`<lr-av-player kind="audio"></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    let plays = 0;
    Object.defineProperty(media, 'play', { value: () => { plays += 1; return Promise.resolve(); }, configurable: true });
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    for (const repeat of [false, true, true]) {
      timeline.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', repeat, bubbles: true, cancelable: true }));
    }
    expect(plays).to.equal(1);
  });

  async function withDuration(html_: ReturnType<typeof html>, duration = 100): Promise<LyraAvPlayer> {
    const el = (await fixture(html_)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: duration, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    return el;
  }

  it('seeks with ArrowUp/ArrowDown and PageUp/PageDown on the timeline slider', async () => {
    const el = await withDuration(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`);
    const media = mediaEl(el);
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    el.currentTime = 50;
    const press = (key: string) => {
      const event = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true });
      timeline.dispatchEvent(event);
      return event;
    };
    expect(press('ArrowUp').defaultPrevented).to.equal(true);
    expect(media.currentTime).to.equal(55);
    press('ArrowDown');
    expect(media.currentTime).to.equal(50);
    press('PageUp');
    expect(media.currentTime).to.equal(65);
    press('PageDown');
    expect(media.currentTime).to.equal(50);
  });

  it('shows the playback position on the timeline with a playhead', async () => {
    const el = await withDuration(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`);
    const media = mediaEl(el);
    Object.defineProperty(media, 'currentTime', { value: 25, writable: true, configurable: true });
    media.dispatchEvent(new Event('timeupdate'));
    await el.updateComplete;
    const playhead = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline-playhead"]')!;
    const positioner = el.shadowRoot!.querySelector<HTMLElement>('.timeline-positioner')!;
    const centre = playhead.getBoundingClientRect().left + playhead.getBoundingClientRect().width / 2;
    const expected = positioner.getBoundingClientRect().left + positioner.getBoundingClientRect().width * 0.25;
    expect(Math.abs(centre - expected) < 2).to.equal(true);
  });

  it('names each highlight marker with its time range', async () => {
    const el = await withDuration(html`<lr-av-player src=${MP3_SRC} .highlights=${[
      { id: 'a', label: 'Intro', anchor: { kind: 'time-range', start: 5, end: 10 } },
      { id: 'b', label: 'Point', anchor: { kind: 'time-range', start: 20 } },
    ]}></lr-av-player>`);
    const markers = [...el.shadowRoot!.querySelectorAll('[part="timeline-marker"]')];
    expect(markers.map((marker) => marker.getAttribute('aria-label'))).to.deep.equal([
      'Intro 0:05 to 0:10',
      'Point at 0:20',
    ]);
  });

  it('matches transcript search regardless of accents', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${[
      { cueId: 'x', start: 0, end: 5, text: 'Un café noir', speaker: 'Élodie' },
    ]}></lr-av-player>`)) as LyraAvPlayer;
    expect(await el.search('CAFE')).to.equal(1);
    expect(await el.search('elodie')).to.equal(1);
  });

  it('keeps the current transcript cue visibly distinct under forced colors', async () => {
    await setForcedColors('active');
    try {
      const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
      const media = mediaEl(el);
      Object.defineProperty(media, 'currentTime', { value: 12, writable: true, configurable: true });
      media.dispatchEvent(new Event('timeupdate'));
      await el.updateComplete;
      await waitUntil(() => cueRows(el).some((row) => row.getAttribute('aria-current') === 'true'), 'no current cue');
      const current = cueRows(el).find((row) => row.getAttribute('aria-current') === 'true')!;
      const plain = cueRows(el).find((row) => row.getAttribute('aria-current') === 'false')!;
      const a = getComputedStyle(current);
      const b = getComputedStyle(plain);
      expect(a.outlineStyle).to.not.equal('none');
      expect(b.outlineStyle).to.equal('none');
    } finally {
      await setForcedColors('none');
    }
  });

  it('isolates caller cue text and speaker direction', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    await waitUntil(() => cueRows(el).length > 0, 'no cues');
    const row = cueRows(el)[0]!;
    expect(row.querySelector('[part="cue-text"]')!.getAttribute('dir')).to.equal('auto');
    expect(row.querySelector('[part="cue-speaker"]')!.getAttribute('dir')).to.equal('auto');
  });
});
