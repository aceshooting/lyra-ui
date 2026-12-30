import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-realtime-session.js';

it('projects the host description onto the region and follows text edits', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><p id="help">Description</p>
    <lr-realtime-session aria-describedby="help"></lr-realtime-session></div>`);
  const el = wrapper.querySelector('lr-realtime-session')!;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const description = wrapper.querySelector('p')!;
  const text = () => (base.ariaDescribedByElements ?? (base.getAttribute('aria-describedby') ?? '').split(/\s+/)
    .map(id => el.shadowRoot!.getElementById(id))).map(node => node?.textContent).join('');
  await waitUntil(() => text() === 'Description');
  description.textContent = 'Changed';
  await waitUntil(() => text() === 'Changed');
});

it('falls back to a localized name for whitespace-only overrides', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-realtime-session']>(html`<lr-realtime-session
    aria-label="  " label="   " .strings=${{ realtimeSessionLabel: 'Localized name' }}></lr-realtime-session>`);
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Localized name');
  el.setAttribute('aria-label', '  Named control  ');
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')?.trim()).to.equal('Named control');
});

it('configures recording and transcript controls and restores their defaults', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-realtime-session']>(html`<lr-realtime-session></lr-realtime-session>`);
  const capture = el.shadowRoot!.querySelector('lr-push-to-talk')!;
  const feed = el.shadowRoot!.querySelector('lr-transcript-feed')!;
  const values = () => [capture.mode, capture.deviceId, capture.mimeType, capture.timesliceMs, capture.streamOnly,
    capture.levelEvents, capture.maxDurationMs, capture.withoutTimer, capture.audioConstraints, feed.follow,
    feed.withTimestamps, feed.formatTimestamp, feed.maxRenderedEntries];
  const defaults = ['hold', '', '', 0, false, true, 0, false, undefined, true, false, undefined, 500];
  expect(values()).to.deep.equal(defaults);
  const formatTimestamp = () => 'Now';
  const audioConstraints = { echoCancellation: true };
  el.captureOptions = { mode: 'toggle', deviceId: 'chosen', mimeType: 'audio/webm', timesliceMs: 500, streamOnly: true,
    levelEvents: false, maxDurationMs: 10000, withoutTimer: true, audioConstraints };
  el.transcriptOptions = { follow: false, withTimestamps: true, formatTimestamp, maxRenderedEntries: 20 };
  await el.updateComplete;
  expect(values()).to.deep.equal(['toggle','chosen','audio/webm',500,true,false,10000,true,audioConstraints,false,true,formatTimestamp,20]);
  el.captureOptions = undefined;
  el.transcriptOptions = undefined;
  await el.updateComplete;
  expect(values()).to.deep.equal(defaults);
});

it('reapplies follow on a new transcript options object while preserving scrolling across session updates', async () => {
  const entries = Array.from({ length: 30 }, (_, index) => ({ id: String(index), text: `Line ${index}` }));
  const el = await fixture<HTMLElementTagNameMap['lr-realtime-session']>(html`
    <lr-realtime-session .transcriptOptions=${{ follow: true }}></lr-realtime-session>
  `);
  const feed = el.shadowRoot!.querySelector('lr-transcript-feed')!;
  feed.style.blockSize = '160px';
  // Populate after sizing so the feed pins to the tail of an overflowing scrollport.
  el.entries = entries;
  await el.updateComplete;
  await feed.updateComplete;
  const scrollport = feed.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const distanceFromTail = () => scrollport.scrollHeight - scrollport.scrollTop - scrollport.clientHeight;
  expect(scrollport.scrollTop, 'starts at a scrollable tail').to.be.greaterThan(100);
  expect(distanceFromTail()).to.be.lessThan(2);

  scrollport.scrollTop = 0;
  await waitUntil(() => !feed.follow, 'a native scroll event releases following');
  await feed.updateComplete;
  expect(distanceFromTail()).to.be.greaterThan(100);

  el.level = 0.5;
  await el.updateComplete;
  await feed.updateComplete;
  expect(feed.follow, 'a level update preserves manual scrolling').to.equal(false);
  expect(scrollport.scrollTop).to.equal(0);

  el.transcriptOptions = { follow: true };
  await el.updateComplete;
  await feed.updateComplete;
  expect(feed.follow, 'an explicit options replacement restores following').to.equal(true);
  expect(distanceFromTail()).to.be.lessThan(2);
});

it('disables all built-in session actions in every connection state', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-realtime-session']>(html`<lr-realtime-session>
    <button slot="controls">Help</button></lr-realtime-session>`);
  const actions: string[] = [];
  for (const name of ['lr-connect', 'lr-disconnect', 'lr-mute-change', 'lr-interrupt']) {
    el.addEventListener(name, () => actions.push(name));
  }
  const capture = el.shadowRoot!.querySelector('lr-push-to-talk')!;
  for (const state of ['disconnected', 'connected'] as const) {
    el.state = state;
    el.setAttribute('disabled','');
    await el.updateComplete;
    const buttons = Array.from(el.shadowRoot!.querySelectorAll('button'));
    expect(buttons.length).to.equal(state === 'connected' ? 3 : 1);
    expect(buttons.every(button => button.disabled)).to.equal(true);
    for (const button of buttons) button.click();
    expect(capture.disabled).to.equal(true);
    el.removeAttribute('disabled');
    await el.updateComplete;
    expect(buttons.every(button => !button.disabled)).to.equal(true);
    expect(capture.disabled).to.equal(state !== 'connected');
  }
  expect(actions).to.deep.equal([]);
  expect(el.querySelector('button')!.disabled).to.equal(false);
});

it('projects authored label references onto the inner region through reconnect', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><p id="region-name">Region name</p>
    <lr-realtime-session aria-labelledby="region-name"></lr-realtime-session></div>`);
  const el = wrapper.querySelector('lr-realtime-session')!;
  await el.updateComplete;
  const region = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const name = () => (region.ariaLabelledByElements ?? (region.getAttribute('aria-labelledby') ?? '').split(/\s+/)
    .map(id => el.shadowRoot!.getElementById(id))).map(node => node?.textContent).join('');
  expect(name()).to.equal('Region name');
  el.remove();
  expect(name()).to.equal('');
  wrapper.append(el);
  await waitUntil(() => name() === 'Region name');
  el.removeAttribute('aria-labelledby');
  await waitUntil(() => name() === '');
});

it('clears pending action focus transfer when disconnected during an update', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><lr-realtime-session state="disconnected"></lr-realtime-session></div>`);
  const el = wrapper.querySelector('lr-realtime-session')!;
  await el.updateComplete;
  let reparentOnRender = true;
  const origRender = el.render.bind(el);
  el.render = () => {
    if (reparentOnRender) {
      reparentOnRender = false;
      el.remove();
      wrapper.append(el);
    }
    return origRender();
  };
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="connect"]')!.focus();
  el.state = 'connecting';
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === null).to.equal(true);

  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="disconnect"]')!.focus();
  el.state = 'error';
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('connect');
});

it('forwards only plain named audio constraints and drops a record it cannot list', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-realtime-session']>(html`<lr-realtime-session></lr-realtime-session>`);
  const capture = el.shadowRoot!.querySelector('lr-push-to-talk')!;
  let reads = 0;
  const mixed = Object.defineProperties({ echoCancellation: true, deviceId: 'other', [Symbol('hidden')]: 1 }, {
    noiseSuppression: { enumerable: true, get: () => { reads += 1; return true; } },
    autoGainControl: { enumerable: false, value: true },
  });
  el.captureOptions = { audioConstraints: mixed as never };
  await el.updateComplete;
  expect(capture.audioConstraints).to.deep.equal({ echoCancellation: true });
  expect(reads).to.equal(0);
  el.captureOptions = { audioConstraints: new Proxy({}, { ownKeys() { throw new Error('denied'); } }) };
  await el.updateComplete;
  expect(capture.audioConstraints).to.equal(undefined);
});

it('drops controls retired during click capture, including a superseded mute request', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-realtime-session']>(html`<lr-realtime-session></lr-realtime-session>`);
  const actions: string[] = [];
  for (const name of ['lr-connect', 'lr-disconnect', 'lr-mute-change', 'lr-interrupt']) {
    el.addEventListener(name, () => actions.push(name));
  }
  for (const part of ['connect', 'disconnect', 'mute', 'interrupt']) {
    el.state = part === 'connect' ? 'disconnected' : 'connected';
    await el.updateComplete;
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${part}"]`)!;
    el.addEventListener('click', () => { el.disabled = true; }, { capture: true, once: true });
    button.click();
    el.disabled = false;
    el.addEventListener('click', () => {
      if (part === 'mute') el.muted = true;
      else el.state = part === 'connect' ? 'connected' : 'disconnected';
    }, { capture: true, once: true });
    button.click();
    expect(actions, part).to.deep.equal([]);
  }
});
