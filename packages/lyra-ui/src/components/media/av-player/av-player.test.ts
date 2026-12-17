import { aTimeout, fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-av-player.js';
import '../../lr-virtual-list.js';
import type { LyraAvPlayer, LyraAvCue } from '../../lr-av-player.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import { invalidateLyraTheme } from '../../../internal/theme-watcher.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { MP3_SRC, hoverAndAwaitPaint, enableWaveformPainting, CUES, mediaEl, cueRows } from '../../../../test/av-player-fixtures.js';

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

it('redraws a token-colored waveform after an out-of-band theme invalidation', async () => {
  const el = (await fixture(
    html`<lr-av-player .peaks=${[0.25, 0.75]}></lr-av-player>`,
  )) as LyraAvPlayer;
  await el.updateComplete;
  enableWaveformPainting(el);
  let redraws = 0;
  const internals = el as unknown as { drawWaveform: () => void };
  const originalDraw = internals.drawWaveform;
  internals.drawWaveform = () => {
    redraws += 1;
  };
  try {
    invalidateLyraTheme(el);
    await aTimeout(0);
    expect(redraws).to.equal(1);
  } finally {
    internals.drawWaveform = originalDraw;
  }
});

it('canonicalizes invalid closed kind and preload values without rejecting updateComplete', async () => {
  const el = (await fixture(html`<lr-av-player></lr-av-player>`)) as LyraAvPlayer;
  el.kind = 'movie' as typeof el.kind;
  el.preload = 'eager' as typeof el.preload;
  await el.updateComplete;
  expect(el.kind).to.be.undefined;
  expect(el.preload).to.equal('metadata');
  expect(mediaEl(el).preload).to.equal('metadata');
});

it('forwards both non-default preload modes without widening their closed vocabulary', async () => {
  const el = await fixture<LyraAvPlayer>(html`<lr-av-player preload="none"></lr-av-player>`);
  expect(el.preload).to.equal('none');
  expect(mediaEl(el).preload).to.equal('none');

  el.preload = 'auto';
  await el.updateComplete;
  expect(el.preload).to.equal('auto');
  expect(mediaEl(el).preload).to.equal('auto');
});

it('clone-owns bounded AV collections and retains valid entries around hostile records', async () => {
  const el = (await fixture(html`<lr-av-player></lr-av-player>`)) as LyraAvPlayer;
  const hostileCue = new Proxy({}, {
    get() {
      throw new Error('hostile cue getter');
    },
  });
  const cues = [
    { cueId: 'valid', start: 1, text: 'Valid' },
    { cueId: 'implicit-start', text: 'Starts at zero' },
    { cueId: 'missing-text', start: 2 },
    hostileCue,
    null,
    { cueId: '', start: 2, text: 'Missing identity' },
  ];
  el.cues = cues as unknown as readonly LyraAvCue[];
  el.rates = [1, 1, Number.NaN, 2];
  el.peaks = [0.25, Number.NaN, 2];
  el.tracks = [
    { src: 'captions.vtt', kind: 'captions', srclang: 'en', label: 'English' },
    null,
    { src: 'bad.vtt', kind: 'bogus', srclang: 'en', label: 'Bad' },
  ] as unknown as typeof el.tracks;

  // Admission is synchronous: no caller-owned collection is observable between assignment and
  // the next Lit update.
  expect(el.cues.map((cue) => cue.cueId)).to.deep.equal(['valid', 'implicit-start']);
  expect(el.cues[1]!.start).to.equal(0);
  expect(el.rates).to.deep.equal([1, 2]);
  expect(el.peaks).to.deep.equal([0.25, 0, 1]);
  expect(el.tracks).to.have.length(1);
  for (const value of [el.cues, el.rates, el.peaks, el.tracks]) {
    expect(Object.isFrozen(value)).to.be.true;
  }
  expect(el.cues).not.to.equal(cues);
  await el.updateComplete;
});

it('fails closed when hostile collection containers hide their length or an admitted entry', async () => {
  const el = (await fixture(html`<lr-av-player></lr-av-player>`)) as LyraAvPlayer;
  const unreadableLength = new Proxy([], {
    get(target, key, receiver) {
      if (key === 'length') throw new Error('unreadable collection length');
      return Reflect.get(target, key, receiver);
    },
  });
  const unreadableEntry = new Proxy([0.5], {
    get(target, key, receiver) {
      if (key === '0') throw new Error('unreadable collection entry');
      return Reflect.get(target, key, receiver);
    },
  });

  expect(() => {
    el.cues = unreadableLength as unknown as readonly LyraAvCue[];
    el.rates = unreadableLength as unknown as readonly number[];
    el.peaks = unreadableEntry;
    el.tracks = null as unknown as typeof el.tracks;
  }).to.not.throw();
  expect(el.cues).to.deep.equal([]);
  expect(el.rates).to.deep.equal([]);
  expect(el.peaks).to.deep.equal([]);
  expect(el.tracks).to.deep.equal([]);
});

it('skips renormalization when an already-owned normalized collection is reassigned to itself', async () => {
  const el = (await fixture(html`<lr-av-player></lr-av-player>`)) as LyraAvPlayer;
  el.rates = [1, 1, Number.NaN, 2];
  const normalizedRates = el.rates;
  el.rates = normalizedRates;
  expect(el.rates).to.equal(normalizedRates);

  el.peaks = [0.25, Number.NaN, 2];
  const normalizedPeaks = el.peaks;
  el.peaks = normalizedPeaks;
  expect(el.peaks).to.equal(normalizedPeaks);
});

it('shows cue times rounded down like the other players', async () => {
  const el = (await fixture(html`
    <lr-av-player src=${MP3_SRC} .cues=${[{ cueId: 'a', start: 59.6, text: 'Late' }]}></lr-av-player>
  `)) as LyraAvPlayer;
  await waitUntil(() => cueRows(el).length === 1);
  expect(cueRows(el)[0]!.querySelector('[part="cue-time"]')!.textContent).to.equal('0:59');
});

it('keeps its snapshots and requests no update when a parent re-assigns the same collections', async () => {
  const el = (await fixture(html`<lr-av-player></lr-av-player>`)) as LyraAvPlayer;
  const cues = [{ cueId: 'a', start: 0, text: 'Hello' }];
  const peaks = [0.25, 0.5];
  const rates = [1, 2];
  const tracks = [{ src: 'https://example.test/en.vtt', kind: 'captions' as const, srclang: 'en', label: 'English' }];
  const assign = (): void => {
    el.cues = cues;
    el.peaks = peaks;
    el.rates = rates;
    el.tracks = tracks;
  };
  assign();
  await el.updateComplete;
  const snapshots = [el.cues, el.peaks, el.rates, el.tracks];
  assign();
  expect(el.isUpdatePending).to.equal(false);
  expect([el.cues === snapshots[0], el.peaks === snapshots[1], el.rates === snapshots[2], el.tracks === snapshots[3]])
    .to.deep.equal([true, true, true, true]);
});

it('renders marker actions as siblings of the slider and passes populated accessibility checks', async () => {
  const el = (await fixture(html`
    <lr-av-player
      src=${MP3_SRC}
      .highlights=${[{ id: 'marker', label: 'Chapter', anchor: { kind: 'time-range', start: 5 } }]}
    ></lr-av-player>
  `)) as LyraAvPlayer;
  const media = mediaEl(el);
  Object.defineProperty(media, 'duration', { value: 60, configurable: true });
  media.dispatchEvent(new Event('loadedmetadata'));
  await el.updateComplete;
  const slider = el.shadowRoot!.querySelector('[part="timeline"]')!;
  const marker = el.shadowRoot!.querySelector('[part="timeline-marker"]')!;
  expect(slider.contains(marker)).to.be.false;
  expect(marker.closest('[role="slider"]') === null).to.be.true;
  expect(slider.parentElement!.contains(marker)).to.be.true;
  await expect(el).to.be.accessible();
});

it('removes an inactive zero-duration timeline from sequential focus and ignores shortcuts', async () => {
  const el = (await fixture(html`<lr-av-player></lr-av-player>`)) as LyraAvPlayer;
  const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
  expect(timeline.getAttribute('aria-disabled')).to.equal('true');
  expect(timeline.tabIndex).to.equal(-1);
  const key = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
  timeline.dispatchEvent(key);
  expect(key.defaultPrevented).to.be.false;

  const media = mediaEl(el);
  Object.defineProperty(media, 'duration', { value: 30, configurable: true });
  media.dispatchEvent(new Event('loadedmetadata'));
  await el.updateComplete;
  expect(timeline.getAttribute('aria-disabled')).to.equal('false');
  expect(timeline.tabIndex).to.equal(0);
});

it('contains unbroken transcript text inside a 320px allocation', async () => {
  const wrapper = (await fixture(html`
    <div style="inline-size: 320px">
      <lr-av-player
        src=${MP3_SRC}
        .cues=${[{ cueId: 'long', start: 0, text: 'Transcript'.repeat(250) }]}
      ></lr-av-player>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector('lr-av-player') as LyraAvPlayer;
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & {
    updateComplete: Promise<boolean>;
  };
  await list.updateComplete;
  expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
});

for (const dir of ['ltr', 'rtl'] as const) {
  it(`contains AV chrome and actions in a 320px ${dir} allocation`, async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${dir} style="inline-size:320px; max-inline-size:320px; overflow:auto">
        <lr-av-player
          style="max-inline-size:100%"
          src=${MP3_SRC}
          .strings=${{ avPlayerRateOption: `Extremely long localized playback rate {rate}` }}
          .highlights=${[
            { id: 'first', anchor: { kind: 'time-range', start: 5 } },
            { id: 'second', anchor: { kind: 'time-range', start: 20 } },
          ]}
        ></lr-av-player>
      </div>
    `);
    const el = wrapper.querySelector('lr-av-player') as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
    const bounds = wrapper.getBoundingClientRect();
    for (const control of el.shadowRoot!.querySelectorAll<HTMLElement>('select, [part="timeline"], [part="timeline-marker"]')) {
      const rect = control.getBoundingClientRect();
      expect(rect.left).to.be.at.least(bounds.left - 0.5);
      expect(rect.right).to.be.at.most(bounds.right + 0.5);
    }
  });
}

it('honors inherited and direct-host AV theme hooks', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div data-lr-theme-scope style="--lr-transition-fast:0ms linear; --lr-av-player-marker-bg:rgb(1, 2, 3); --lr-av-player-transcript-height:123px">
      <lr-av-player
        src=${MP3_SRC}
        .cues=${CUES}
        .highlights=${[{ id: 'h1', anchor: { kind: 'time-range', start: 5 } }]}
      ></lr-av-player>
    </div>
  `);
  const el = wrapper.querySelector('lr-av-player') as LyraAvPlayer;
  const media = mediaEl(el);
  Object.defineProperty(media, 'duration', { value: 60, configurable: true });
  media.dispatchEvent(new Event('loadedmetadata'));
  await el.updateComplete;
  const marker = el.shadowRoot!.querySelector('[part="timeline-marker"]') as HTMLElement;
  const transcript = el.shadowRoot!.querySelector('[part="transcript"]') as HTMLElement;
  expect(getComputedStyle(marker).backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(transcript).getPropertyValue('--lr-virtual-list-height').trim()).to.equal('123px');

  el.style.setProperty('--lr-av-player-marker-bg', 'rgb(4, 5, 6)');
  await waitUntil(() => getComputedStyle(marker).backgroundColor === 'rgb(4, 5, 6)');
});

it('keeps every marker category distinguishable in forced colors', async () => {
  await setForcedColors('active');
  try {
    const el = (await fixture(html`
      <lr-av-player
        src=${MP3_SRC}
        .highlights=${[
          { id: 'accent', anchor: { kind: 'time-range', start: 1 } },
          { id: 'success', tone: 'success', anchor: { kind: 'time-range', start: 2 } },
          { id: 'warning', tone: 'warning', anchor: { kind: 'time-range', start: 3 } },
          { id: 'danger', tone: 'danger', anchor: { kind: 'time-range', start: 4 } },
          { id: 'neutral', tone: 'neutral', anchor: { kind: 'time-range', start: 5 } },
        ]}
      ></lr-av-player>
    `)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const markers = [...el.shadowRoot!.querySelectorAll('[part="timeline-marker"]')] as HTMLElement[];
    expect(markers.map((marker) => getComputedStyle(marker).borderStyle)).to.deep.equal([
      'solid', 'double', 'dashed', 'dotted', 'solid',
    ]);
    expect(getComputedStyle(markers[4]!).outlineStyle).to.equal('dashed');
  } finally {
    await setForcedColors('none');
  }
});

it('keeps rate hover visible in forced colors', async function () {
  this.timeout(20000);
  await setForcedColors('active');
  try {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector('[part="rate-select"]') as HTMLSelectElement;
    // A native media error can insert a banner between pointer commands and move this control.
    await hoverAndAwaitPaint(
      select,
      'the playback-rate select never registered :hover',
      () => getComputedStyle(select).outlineStyle === 'solid',
      'the playback-rate select never painted its forced-colors outline',
    );
    expect(select.matches(':hover')).to.equal(true);
    expect(getComputedStyle(select).outlineStyle).to.equal('solid');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

// -- Document-renderer registry entry ---------------------------------------

it('registers one shared audio/video renderer across every AV MIME type', async () => {
  const {
    adaptDocumentRenderer,
    getDefaultDocumentRendererRegistry,
    loadDocumentRenderer,
    snapshotLyraDocumentRendererPayload,
  } = await import('../../viewers/document-viewer/registry.js');
  const registry = getDefaultDocumentRendererRegistry();
  const def = registry.get('audio/mpeg');
  expect(def, 'importing lr-av-player.js registers the renderer').to.exist;
  expect(registry.get('audio/wav'), 'audio MIME types share one definition').to.equal(def);
  const resolvedDefinition = await loadDocumentRenderer(def!);

  expect(def!.matches!({ name: 'talk.MP3', mimeType: 'audio/mpeg', src: MP3_SRC })).to.be.true;
  expect(def!.matches!({ name: 'no-extension', mimeType: 'video/webm', src: MP3_SRC })).to.be.true;
  expect(def!.matches!({ name: 'notes.txt', mimeType: 'text/plain', src: MP3_SRC })).to.be.false;

  const file = { name: 'talk.mp3', mimeType: 'audio/mpeg', src: MP3_SRC };
  const legacyInvocation = adaptDocumentRenderer(resolvedDefinition, file);
  expect(legacyInvocation.capabilities).to.deep.equal({ anchors: ['time-range'], search: false });
  const legacyHost = (await fixture(html`<div>${legacyInvocation.render()}</div>`)) as HTMLElement;
  const legacyPlayer = legacyHost.querySelector('lr-av-player') as LyraAvPlayer;
  expect(legacyPlayer).to.exist;
  expect(legacyPlayer.name).to.equal('talk.mp3');
  expect(legacyPlayer.cues.length).to.equal(0);
  expect(await legacyPlayer.search('unreachable document transcript')).to.equal(0);

  const richPayload = snapshotLyraDocumentRendererPayload({
    kind: 'av',
    file,
    cues: [{ cueId: 'cue-1', start: 0, text: 'Reachable document transcript' }],
    tracks: [{
      src: 'https://example.test/en.vtt',
      kind: 'captions',
      srclang: 'en',
      label: 'English',
    }],
  });
  const richInvocation = adaptDocumentRenderer(resolvedDefinition, file, richPayload);
  expect(richInvocation.capabilities).to.deep.equal({ anchors: ['time-range'], search: true });
  const richHost = (await fixture(html`<div>${richInvocation.render()}</div>`)) as HTMLElement;
  const richPlayer = richHost.querySelector('lr-av-player') as LyraAvPlayer;
  await richPlayer.updateComplete;
  expect(richPlayer.cues.map((cue) => cue.cueId)).to.deep.equal(['cue-1']);
  expect(richPlayer.tracks.map((track) => track.label)).to.deep.equal(['English']);
  expect(await richPlayer.search('reachable')).to.equal(1);

  const truncatedPayload = snapshotLyraDocumentRendererPayload({
    kind: 'av',
    file,
    cues: [
      ...Array.from({ length: 10_000 }, (_unused, index) => ({
        cueId: `empty-${index}`,
        start: index,
        text: '',
      })),
      { cueId: 'omitted-searchable', start: 10_000, text: 'Only omitted content is searchable' },
    ],
    tracks: [],
  });
  expect(adaptDocumentRenderer(resolvedDefinition, file, truncatedPayload).capabilities)
    .to.deep.equal({ anchors: ['time-range'], search: false });
});

it('searchNext/searchPrevious resolve a boolean, matching the shared viewer search contract', async () => {
  // `internal/text-viewer-target.ts`'s `LyraTextViewerTarget` declares both as
  // `Promise<boolean>`. These returned `void`, so a host driving several viewers through that one
  // typed surface -- `if (await viewer.searchNext())` -- got `undefined` here and took the
  // "nothing to move to" branch on every press, while every other viewer returned a real boolean.
  const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
  await el.updateComplete;

  expect(await el.search('HOST')).to.be.greaterThan(0);
  expect(await el.searchNext(), 'moved to the next match').to.be.true;
  expect(await el.searchPrevious(), 'moved to the previous match').to.be.true;

  expect(await el.search('__definitely_absent__')).to.equal(0);
  expect(await el.searchNext(), 'no matches to move to').to.be.false;
  expect(await el.searchPrevious(), 'no matches to move to').to.be.false;
});

it('forwards host focus()/blur()/click() to the native media element and re-dispatches its focus/blur with no prefixed alias', async () => {
  const wrapper = await fixture<HTMLElement>(
    html`<div><lr-av-player src=${MP3_SRC}></lr-av-player></div>`,
  );
  const el = wrapper.querySelector('lr-av-player') as LyraAvPlayer;
  await el.updateComplete;
  const media = el.shadowRoot!.querySelector('[part="media"]') as HTMLMediaElement;
  const nativeEvents: FocusEvent[] = [];
  const aliases: string[] = [];
  const sequence: string[] = [];
  wrapper.addEventListener('focus', (event) => {
    nativeEvents.push(event as FocusEvent);
    sequence.push('focus');
  });
  wrapper.addEventListener('blur', (event) => {
    nativeEvents.push(event as FocusEvent);
    sequence.push('blur');
  });
  wrapper.addEventListener('lr-focus', () => {
    aliases.push('lr-focus');
  });
  wrapper.addEventListener('lr-blur', () => {
    aliases.push('lr-blur');
  });

  el.focus();
  expect(el.shadowRoot!.activeElement === media).to.equal(true);

  let clicks = 0;
  media.addEventListener('click', () => {
    clicks += 1;
  });
  el.click();
  expect(clicks).to.equal(1);

  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  expect(nativeEvents.map((event) => event.type)).to.deep.equal(['focus', 'blur']);
  expect(nativeEvents.every((event) => event instanceof FocusEvent)).to.be.true;
  expect(nativeEvents.every((event) => event.target === el && event.bubbles && event.composed)).to.be.true;
  expect(sequence).to.deep.equal(['focus', 'blur']);
  expect(aliases, 'lr-focus/lr-blur compatibility aliases must not fire').to.deep.equal([]);
});

it('does not name the player region with a whitespace-only name', async () => {
  const el = (await fixture(html`<lr-av-player name="   " src="https://example.com/a.mp3"></lr-av-player>`)) as LyraAvPlayer;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.getAttribute('aria-label')?.trim() ?? 'none').to.not.equal('');
});

it('renders timeline markers and the playhead without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraAvPlayer;
  const writes = await recordInlineStyleWrites(async () => {
    el = (await fixture(
      html`<lr-av-player
        src=${MP3_SRC}
        .highlights=${[{ id: 'h1', anchor: { kind: 'time-range', start: 10, end: 30 } }]}
      ></lr-av-player>`,
    )) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const marker = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline-marker"]')!;
  expect(marker.style.getPropertyValue('--_lr-av-player-marker-start')).to.equal('10%');
  expect(marker.style.getPropertyValue('--_lr-av-player-marker-width')).to.equal('20%');
  const playhead = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline-playhead"]')!;
  expect(playhead.style.getPropertyValue('--_lr-playhead-position')).to.equal('0%');
});
