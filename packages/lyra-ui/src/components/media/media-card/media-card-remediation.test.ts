import { toRgba } from '../../../../test/color-contrast.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-media-card.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import type { LyraMediaCard } from '../../lr-media-card.js';

it('treats removed mime-type as absent without changing null readback and recovers auto detection', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-media-card']>(html`<lr-media-card src="about:blank" mime-type="image/png"></lr-media-card>`);
  // A safe downloadable relative URL also exercises the file fallback's real anchor.
  el.src = '/file';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="media"]')?.localName).to.equal('img');
  el.removeAttribute('mime-type');
  await el.updateComplete;
  expect(el.mimeType).to.equal(null);
  expect(el.shadowRoot!.querySelector('[part="base"]')!.localName).to.equal('a');
  el.setAttribute('mime-type', '');
  await el.updateComplete;
  expect(el.mimeType).to.equal('');
  expect(el.shadowRoot!.querySelector('[part="base"]')!.localName).to.equal('a');
  el.setAttribute('mime-type', 'image/png');
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="media"]')?.localName).to.equal('img');
});

it('names the real file anchor through a reactive property-only label while retaining split host ownership', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-media-card']>(html`<lr-media-card src="/file" .strings=${{ mediaCardOpenFileAttachment: 'Open attachment' }}></lr-media-card>`);
  const action = el.shadowRoot!.querySelector('a')!;
  el.accessibleLabel = 'Download report';
  await el.updateComplete;
  expect(el.hasAttribute('aria-label')).to.equal(false);
  expect(action.getAttribute('aria-label')).to.equal('Untitled file Download report');
  el.accessibleLabel = 'Updated action';
  await el.updateComplete;
  expect(action.getAttribute('aria-label')).to.equal('Untitled file Updated action');
  el.accessibleLabel = '';
  await el.updateComplete;
  expect(action.getAttribute('aria-label')).to.equal('Untitled file Open attachment');
  el.setAttribute('aria-label', 'Host label');
  await el.updateComplete;
  expect(action.getAttribute('aria-label')).to.equal('Untitled file Open attachment');
  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(action.getAttribute('aria-label')).to.equal('Untitled file Open attachment');
  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(action.getAttribute('aria-label')).to.equal('Untitled file Open attachment');
});

const broken = 'data:image/png;base64,AAAA';

it('replaces a failed image with localized text inside the action button and reports lr-render-error', async () => {
  let errors = 0;
  const el = await fixture<LyraMediaCard>(html`<lr-media-card kind="image" filename="photo.png" src=${broken} @lr-render-error=${() => { errors++; }}></lr-media-card>`);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="media-error"]') !== null, 'failure text');
  expect(errors).to.equal(1);
  expect(el.shadowRoot!.querySelector('img') === null).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="media-error"]')!.textContent).to.equal('The image failed to load.');
  expect(el.shadowRoot!.querySelector('button[part="base"]') !== null).to.equal(true);
});

it('retries the media after src changes', async () => {
  const el = await fixture<LyraMediaCard>(html`<lr-media-card kind="image" src=${broken}></lr-media-card>`);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="media-error"]') !== null);
  el.src = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="8" height="8"%3E%3C/svg%3E';
  await waitUntil(() => el.shadowRoot!.querySelector('img') !== null);
});

it('does not paint the pressed fill under frame="plain"', async () => {
  const src = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="8" height="8"%3E%3C/svg%3E';
  const el = await fixture<LyraMediaCard>(html`<lr-media-card data-lr-theme-scope kind="image" frame="plain" style="--lr-media-card-active-bg: red; --lr-transition-fast: 0s" src=${src}></lr-media-card>`);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  await resetMouse();
  try {
    await hoverUntilMatched(base, 'card receives hover');
    await sendMouse({ type: 'down' });
    await waitUntil(() => base.matches(':active'), 'pressed state');
    expect(toRgba(getComputedStyle(base).backgroundColor)[3]).to.equal(0);
    expect(getComputedStyle(base).borderTopStyle).to.equal('none');
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

it('draws a visible hover and pressed outline under frame="plain"', async () => {
  const src = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="8" height="8"%3E%3C/svg%3E';
  const el = await fixture<LyraMediaCard>(html`<lr-media-card data-lr-theme-scope kind="image" frame="plain" style="--lr-media-card-hover-border-color: rgb(1, 2, 3); --lr-media-card-active-border-color: rgb(4, 5, 6); --lr-transition-fast: 0s" src=${src}></lr-media-card>`);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  expect(getComputedStyle(base).outlineStyle).to.equal('none');
  await resetMouse();
  try {
    await hoverUntilMatched(base, 'card receives hover');
    await waitUntil(() => getComputedStyle(base).outlineStyle === 'solid', 'hover outline');
    expect(getComputedStyle(base).outlineColor).to.equal('rgb(1, 2, 3)');
    await sendMouse({ type: 'down' });
    await waitUntil(() => base.matches(':active'), 'pressed state');
    expect(getComputedStyle(base).outlineColor).to.equal('rgb(4, 5, 6)');
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

it('ignores a whitespace-only accessible label and filename when naming the action', async () => {
  const src = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="8" height="8"%3E%3C/svg%3E';
  const el = await fixture<LyraMediaCard>(html`<lr-media-card kind="image" .accessibleLabel=${'   '} filename="   " src=${src}></lr-media-card>`);
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Open image attachment');
});

it('describes a failed video and ignores errors from a replaced video', async () => {
  const src = new URL('./fixtures/sample.mp4', import.meta.url).href;
  const el = await fixture<LyraMediaCard>(html`<lr-media-card kind="video" src=${src} .strings=${{
    avPlayerFailedToLoad: 'Video unavailable',
  }}></lr-media-card>`);
  const oldVideo = el.shadowRoot!.querySelector('video')!;
  el.src = src + '?version=2';
  await el.updateComplete;
  const current = el.shadowRoot!.querySelector('video')!;
  oldVideo.dispatchEvent(new Event('error'));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="media-error"]') === null).to.equal(true);
  current.dispatchEvent(new Event('error'));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="media-error"]')?.textContent).to.equal('Video unavailable');
});

it('keeps announcing after moving to another document', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const el = await fixture<LyraMediaCard>(html`<lr-media-card></lr-media-card>`);
    frame.contentDocument!.adoptNode(el);
    frame.contentDocument!.body.append(el);
    await el.updateComplete;
    expect(el.ownerDocument === frame.contentDocument).to.equal(true);
  } finally {
    frame.remove();
  }
});

it('paints the hovered border from its public token', async () => {
  const el = await fixture<LyraMediaCard>(html`<lr-media-card data-lr-theme-scope src="/file" style="--lr-transition-fast: 0s; --lr-media-card-hover-border-color: rgb(1, 2, 3)"></lr-media-card>`);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  await resetMouse();
  try {
    await hoverUntilMatched(base, 'card receives hover');
    expect(getComputedStyle(base).borderTopColor).to.equal('rgb(1, 2, 3)');
  } finally {
    await resetMouse();
  }
});

it('keeps the focus ring on a hovered keyboard-focused plain card', async () => {
  const src = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="64" height="64"%3E%3C/svg%3E';
  const el = await fixture<LyraMediaCard>(html`<lr-media-card data-lr-theme-scope kind="image" frame="plain" style="--lr-media-card-hover-border-color: rgb(1, 2, 3); --lr-transition-fast: 0s" src=${src}></lr-media-card>`);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  await resetMouse();
  try {
    await focusByKeyboard(base);
    expect(base.matches(':focus-visible')).to.equal(true);
    const ring = [getComputedStyle(base).outlineColor, getComputedStyle(base).outlineWidth];
    await hoverUntilMatched(base, 'focused card receives hover');
    expect([getComputedStyle(base).outlineColor, getComputedStyle(base).outlineWidth]).to.deep.equal(ring);
    expect(ring[0]).to.not.equal('rgb(1, 2, 3)');
  } finally {
    await resetMouse();
    base.blur();
  }
});

it('keeps a failed video message clear of the open button', async () => {
  const src = new URL('./fixtures/sample.mp4', import.meta.url).href;
  const el = await fixture<LyraMediaCard>(html`<lr-media-card kind="video" src=${src}></lr-media-card>`);
  el.shadowRoot!.querySelector('video')!.dispatchEvent(new Event('error'));
  await el.updateComplete;
  const message = el.shadowRoot!.querySelector<HTMLElement>('[part="media-error"]')!;
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="open-button"]')!.getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(message);
  const overlaps = [...range.getClientRects()].some(text => text.right > button.left && text.left < button.right &&
    text.bottom > button.top && text.top < button.bottom);
  expect(overlaps).to.equal(false);
  expect(message.getBoundingClientRect().bottom >= button.bottom).to.equal(true);
});

it('does not move focus onto a disabled file link', async () => {
  const el = await fixture<LyraMediaCard>(html`<lr-media-card src="/file" filename="report.pdf" disabled></lr-media-card>`);
  el.focus();
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  el.disabled = false;
  await el.updateComplete;
  el.focus();
  expect(el.shadowRoot!.activeElement?.localName).to.equal('a');
});

it('gives the video open button a forced-colors edge and hover paint', async () => {
  const src = new URL('./fixtures/sample.mp4', import.meta.url).href;
  const el = await fixture<LyraMediaCard>(html`<lr-media-card data-lr-theme-scope kind="video" style="--lr-transition-fast: 0s" src=${src}></lr-media-card>`);
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="open-button"]')!;
  await resetMouse();
  await setForcedColors('active');
  try {
    expect(getComputedStyle(button).borderTopStyle).to.equal('solid');
    const rest = getComputedStyle(button).borderTopColor;
    await hoverUntilMatched(button, 'open button receives hover');
    await waitUntil(() => getComputedStyle(button).borderTopColor !== rest, 'forced-colors hover edge');
  } finally {
    await setForcedColors('none');
    await resetMouse();
  }
});

it('reports an empty src instead of throwing when src is cleared before activation', async () => {
  const src = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="8" height="8"%3E%3C/svg%3E';
  const opened: string[] = [];
  const el = await fixture<LyraMediaCard>(html`<lr-media-card kind="image" src=${src} @lr-media-open=${(event: CustomEvent<{ src: string }>) => { opened.push(event.detail.src); }}></lr-media-card>`);
  const base = el.shadowRoot!.querySelector<HTMLButtonElement>('button[part="base"]')!;
  el.src = null as unknown as string;
  base.click();
  expect(opened).to.deep.equal(['']);
});

it('auto-detects an empty kind from mime-type and normalizes an unknown frame', async () => {
  const src = new URL('./fixtures/sample.mp4', import.meta.url).href;
  const el = await fixture<LyraMediaCard>(html`<lr-media-card kind="" frame="bogus" mime-type="video/mp4" src=${src}></lr-media-card>`);
  expect(el.shadowRoot!.querySelector('[part="media"]')?.localName).to.equal('video');
  expect(el.frame).to.equal('card');
  el.setAttribute('kind', 'image');
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="media"]')?.localName).to.equal('img');
});

const GIF = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';

it('keeps kind and frame readback and attributes on their closed sets', async () => {
  const el = await fixture<LyraMediaCard>(html`<lr-media-card src=${GIF} mime-type="image/gif" kind="image" frame="plain"></lr-media-card>`);
  el.setAttribute('kind', 'bogus');
  el.setAttribute('frame', 'bogus');
  await el.updateComplete;
  expect([el.kind, el.getAttribute('kind'), el.frame, el.getAttribute('frame')]).to.deep.equal([undefined, null, 'card', 'card']);
  el.kind = 'pdf' as never;
  el.frame = 'glass' as never;
  await el.updateComplete;
  expect([el.kind, el.getAttribute('kind'), el.frame, el.getAttribute('frame')]).to.deep.equal([undefined, null, 'card', 'card']);
  el.kind = 'video';
  el.frame = 'plain';
  await el.updateComplete;
  expect([el.kind, el.getAttribute('kind'), el.frame, el.getAttribute('frame')]).to.deep.equal(['video', 'video', 'plain', 'plain']);
});

it('consumes a removed filename as empty in readback and event details', async () => {
  const el = await fixture<LyraMediaCard>(html`<lr-media-card src=${GIF} mime-type="image/gif" filename="a.gif"></lr-media-card>`);
  el.removeAttribute('filename');
  await el.updateComplete;
  expect(el.filename).to.equal('');
  const details: unknown[] = [];
  el.addEventListener('lr-media-open', (event) => details.push((event as CustomEvent<{ filename: unknown }>).detail.filename));
  el.click();
  expect(details).to.deep.equal(['']);
});

it('treats a non-string mime type as absent instead of throwing from render', async () => {
  const el = await fixture<LyraMediaCard>(html`<lr-media-card src="/file" filename="report.bin"></lr-media-card>`);
  el.mimeType = 42 as never;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="base"]')!.localName).to.equal('a');
  el.mimeType = { trim: () => { throw new Error('hostile'); } } as never;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="base"]')!.localName).to.equal('a');
});

it('keeps the visible failure text in a failed image action name', async () => {
  const el = await fixture<LyraMediaCard>(html`<lr-media-card src=${GIF} mime-type="image/gif" filename="cat.gif"></lr-media-card>`);
  el.shadowRoot!.querySelector('img')!.dispatchEvent(new Event('error'));
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('button[part="base"]')!;
  const visible = el.shadowRoot!.querySelector('[part="media-error"]')!.textContent!.trim();
  expect(visible.length > 0).to.equal(true);
  expect(base.getAttribute('aria-label')!.startsWith(visible)).to.equal(true);
  expect(base.getAttribute('aria-label')!.includes('cat.gif')).to.equal(true);
});

it('paints a system-colour pressed cue on the whole-card action under forced colors', async function () {
  this.timeout(30000);
  const el = await fixture<LyraMediaCard>(html`<lr-media-card src="/file" filename="report.bin"></lr-media-card>`);
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const base = el.shadowRoot!.querySelector('a[part="base"]') as HTMLElement;
    const resting = getComputedStyle(base).borderTopColor;
    await hoverUntilMatched(base, 'the pointer reaches the file chip');
    await waitUntil(() => getComputedStyle(base).borderTopColor !== resting, 'the hovered chip repaints its edge', { timeout: 4000 });
    const hovered = getComputedStyle(base).borderTopColor;
    await sendMouse({ type: 'down' });
    await waitUntil(() => base.matches(':active'), 'the chip is pressed', { timeout: 8000 });
    await waitUntil(() => {
      const pressed = getComputedStyle(base).borderTopColor;
      return pressed !== resting && pressed !== hovered;
    }, 'the pressed chip paints its own system-colour edge', { timeout: 4000 });
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

it('applies --lr-media-card-cursor to enabled actions while preserving default pointer and disabled cursor', async () => {
  const defaultCard = await fixture<LyraMediaCard>(html`<lr-media-card src="/file" filename="a.bin"></lr-media-card>`);
  expect(getComputedStyle(defaultCard.shadowRoot!.querySelector('[part="base"]')!).cursor).to.equal('pointer');

  const styledCard = await fixture<LyraMediaCard>(
    html`<lr-media-card src="/file" filename="a.bin" style="--lr-media-card-cursor: zoom-in;"></lr-media-card>`,
  );
  expect(getComputedStyle(styledCard.shadowRoot!.querySelector('[part="base"]')!).cursor).to.equal('zoom-in');

  styledCard.disabled = true;
  await styledCard.updateComplete;
  expect(getComputedStyle(styledCard.shadowRoot!.querySelector('[part="base"]')!).cursor).to.equal('not-allowed');
});

it('reports an unnamed image and downloads under no name when the file name is not text', async () => {
  const el = await fixture<LyraMediaCard>(html`<lr-media-card src="/file" .filename=${7 as never}></lr-media-card>`);
  const anchor = el.shadowRoot!.querySelector('a')!;
  expect(anchor.getAttribute('download')).to.equal('');
  const details: unknown[] = [];
  el.addEventListener('lr-media-download-request', (event) => { event.preventDefault(); details.push(event.detail.filename); });
  anchor.click();
  expect(details).to.deep.equal(['']);
});

it('reports the source as assigned when an image is opened before the change renders', async () => {
  const el = await fixture<LyraMediaCard>(html`<lr-media-card src="/file" mime-type="image/png" filename="a.png"></lr-media-card>`);
  const details: unknown[] = [];
  el.addEventListener('lr-media-open', (event) => { details.push(event.detail.src); });
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('button')!;
  for (const src of [null, ' javascript:void 0 ']) {
    el.src = src as string;
    button.click();
  }
  expect(details).to.deep.equal(['', 'javascript:void 0']);
});

it('suppresses spurious host blur and focus events when moving focus between media card controls', async () => {
  // Stays loading without a network. An address that cannot be reached fails at any moment, and the
  // card then shows its message instead of the player.
  const src = URL.createObjectURL(new MediaSource());
  const wrap = await fixture<HTMLDivElement>(html`
    <div>
      <lr-media-card src=${src} mime-type="video/mp4" filename="clip.mp4"></lr-media-card>
      <button id="outside" type="button">Outside</button>
    </div>
  `);
  const el = wrap.querySelector<LyraMediaCard>('lr-media-card')!;
  const outside = wrap.querySelector<HTMLButtonElement>('#outside')!;
  await el.updateComplete;

  let hostFocus = 0;
  let hostBlur = 0;
  el.addEventListener('focus', () => { hostFocus += 1; });
  el.addEventListener('blur', () => { hostBlur += 1; });

  const media = el.shadowRoot!.querySelector<HTMLElement>('[part="media"]')!;
  const openBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="open-button"]')!;

  openBtn.focus();
  expect(hostFocus).to.equal(1);
  expect(hostBlur).to.equal(0);

  // Moving between internal video and open-button surfaces emits no duplicate host blur or focus.
  openBtn.dispatchEvent(new FocusEvent('blur', { relatedTarget: media }));
  media.dispatchEvent(new FocusEvent('focus', { relatedTarget: openBtn }));
  expect(hostFocus).to.equal(1);
  expect(hostBlur).to.equal(0);

  outside.focus();
  expect(hostBlur).to.equal(1);
  URL.revokeObjectURL(src);
});
