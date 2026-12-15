import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-attachment-chip.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import type { LyraAttachmentChip } from '../../lr-attachment-chip.js';

it('keeps a detached failure silent on immediate reconnect and announces later connected failures once', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-attachment-chip']>(html`<lr-attachment-chip status="uploading" .strings=${{ attachmentUploadFailed: 'Failed upload' }}></lr-attachment-chip>`);
  const parent = el.parentElement!;
  const messages = (): string[] => Array.from(document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)?.children ?? []).map((child) => child.textContent ?? '');
  el.remove();
  el.status = 'error';
  parent.append(el);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('Failed upload');
  expect(messages()).to.deep.equal([]);
  el.remove();
  parent.append(el);
  await el.updateComplete;
  expect(messages()).to.deep.equal([]);
  el.status = 'uploading';
  await el.updateComplete;
  el.status = 'error';
  await el.updateComplete;
  expect(messages()).to.deep.equal(['Failed upload']);
  el.remove();
  el.status = 'uploading';
  parent.append(el);
  // A failure written after reconnection is new, even before the first reconnect update.
  el.status = 'error';
  await el.updateComplete;
  expect(messages()).to.deep.equal(['Failed upload']);
});

it('announces one new connected failure when a retry coalesces uploading and error in one update', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-attachment-chip']>(html`<lr-attachment-chip status="uploading" .strings=${{ attachmentUploadFailed: 'Retry failed' }}></lr-attachment-chip>`);
  const parent = el.parentElement!;
  const messages = (): string[] => Array.from(document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)?.children ?? []).map((child) => child.textContent ?? '');
  el.status = 'error';
  await el.updateComplete;
  expect(messages()).to.deep.equal(['Retry failed']);
  el.status = 'uploading';
  el.status = 'error';
  await el.updateComplete;
  expect(messages()).to.deep.equal(['Retry failed', 'Retry failed']);
  el.remove();
  parent.append(el);
  // A coalesced retry remains new when it occurs before the first reconnect update.
  el.status = 'uploading';
  el.status = 'error';
  await el.updateComplete;
  expect(messages()).to.deep.equal(['Retry failed']);
  el.remove();
  el.status = 'uploading';
  el.status = 'error';
  parent.append(el);
  await el.updateComplete;
  expect(messages()).to.deep.equal([]);
});

it('falls back to the localized remove name when remove-label is whitespace only', async () => {
  const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip name="report.pdf" remove-label="   "></lr-attachment-chip>`);
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="remove-button"]')!;
  const inner = button.shadowRoot?.querySelector('button') ?? button;
  const name = button.getAttribute('aria-label') ?? inner.getAttribute('aria-label');
  expect(name).to.equal('Remove report.pdf');
});

it('paints action hover and press and sizes the thumbnail from public tokens', async () => {
  const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip name="a.txt" style="--lr-transition-interactive: none; --lr-attachment-chip-action-hover-bg: rgb(1, 2, 3); --lr-attachment-chip-action-active-bg: rgb(4, 5, 6); --lr-attachment-chip-thumbnail-size: 31px; --lr-attachment-chip-thumbnail-radius: 3px"></lr-attachment-chip>`);
  const thumbnail = el.shadowRoot!.querySelector<HTMLElement>('[part="thumbnail"]')!;
  expect(getComputedStyle(thumbnail).inlineSize).to.equal('31px');
  expect(getComputedStyle(thumbnail).borderTopLeftRadius).to.equal('3px');
  const remove = el.shadowRoot!.querySelector<HTMLElement>('[part="remove-button"]')!;
  await resetMouse();
  try {
    await hoverUntilMatched(remove, 'remove hover');
    await waitUntil(() => getComputedStyle(remove).backgroundColor === 'rgb(1, 2, 3)', 'hover token');
    await sendMouse({ type: 'down' });
    await waitUntil(() => remove.matches(':active'), 'pressed state');
    expect(getComputedStyle(remove).backgroundColor).to.equal('rgb(4, 5, 6)');
  } finally {
    await sendMouse({ type: 'move', position: [0, 0] });
    await resetMouse();
  }
});

it('creates and revokes a thumbnail object URL through its owner document realm', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const view = frame.contentWindow!;
  const calls: string[] = [];
  const realm = view.URL;
  const create = realm.createObjectURL, revoke = realm.revokeObjectURL;
  realm.createObjectURL = (blob: Blob | MediaSource) => { calls.push('create'); return create.call(realm, blob); };
  realm.revokeObjectURL = (url: string) => { calls.push('revoke'); revoke.call(realm, url); };
  try {
    const el = document.createElement('lr-attachment-chip') as LyraAttachmentChip;
    el.file = new File(['x'], 'photo.png', { type: 'image/png' });
    view.document.body.append(el);
    await waitUntil(() => calls.includes('create'), 'the preview URL is created in the owner realm');
    el.file = undefined;
    await el.updateComplete;
    el.remove();
    await waitUntil(() => calls.includes('revoke'), 'the preview URL is revoked in the owner realm');
  } finally {
    realm.createObjectURL = create;
    realm.revokeObjectURL = revoke;
  }
});

const previewButton = (el: LyraAttachmentChip): HTMLButtonElement | null =>
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="preview-button"]');

async function previewDetail(el: LyraAttachmentChip): Promise<{ name: string; src: string }> {
  const event = oneEvent(el, 'lr-preview-request');
  previewButton(el)!.click();
  const { name, src } = (await event).detail;
  return { name, src };
}

it('validates preview-src like thumbnail-src before rendering or emitting it', async () => {
  const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip name="a.pdf" preview-src="javascript:alert(1)"></lr-attachment-chip>`);
  expect(previewButton(el) === null, 'an unsafe preview-src offers no preview').to.equal(true);
  el.previewSrc = '   ';
  el.file = new File(['x'], 'a.txt', { type: 'text/plain' });
  await el.updateComplete;
  expect((await previewDetail(el)).src, 'a blank preview-src keeps the File blob fallback').to.match(/^blob:/);
  el.previewSrc = ' https://example.test/a.pdf ';
  await el.updateComplete;
  expect((await previewDetail(el)).src).to.equal('https://example.test/a.pdf');
});

it('restores string defaults when name, thumbnail-src and preview-src are removed', async () => {
  const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip name="a.pdf" thumbnail-src="https://example.test/t.png" preview-src="https://example.test/a.pdf"></lr-attachment-chip>`);
  el.removeAttribute('name');
  el.removeAttribute('thumbnail-src');
  await el.updateComplete;
  expect([el.name, el.thumbnailSrc]).to.deep.equal(['', '']);
  expect((await previewDetail(el)).name).to.equal('');
  el.removeAttribute('preview-src');
  await el.updateComplete;
  expect(el.previewSrc).to.equal('');
  expect(previewButton(el) === null).to.equal(true);
});

it('treats the MIME type case-insensitively for the thumbnail-only density', async () => {
  const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip size="s" thumbnail-only mime-type=" IMAGE/PNG" name="a.png"></lr-attachment-chip>`);
  expect(el.shadowRoot!.querySelector<HTMLElement>('[part="meta"]')!.hidden).to.equal(true);
});

it('keeps the upload status in the accessibility tree while thumbnail-only hides the meta row', async () => {
  const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip size="s" thumbnail-only mime-type="image/png" name="a.png" status="uploading" .strings=${{ attachmentUploadingIndeterminate: 'Sending' }} upload-failed-label="Broken"></lr-attachment-chip>`);
  const renderedText = (): string[] => Array.from(el.shadowRoot!.querySelectorAll('span'))
    .filter((span) => span.getClientRects().length > 0)
    .map((span) => span.textContent?.trim() ?? '');
  expect(el.shadowRoot!.querySelector<HTMLElement>('[part="meta"]')!.hidden).to.equal(true);
  expect(renderedText()).to.include('Sending');
  el.status = 'error';
  await el.updateComplete;
  expect(renderedText()).to.include('Broken');
  el.status = 'success';
  await el.updateComplete;
  expect(renderedText().filter((text) => text === 'Sending' || text === 'Broken')).to.deep.equal([]);
});

it('keeps compact chip edges thin and the spinner arc distinct under forced colors', async () => {
  await setForcedColors('active');
  try {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-attachment-chip size="s" status="pending"></lr-attachment-chip>
      <lr-attachment-chip size="s" status="uploading"></lr-attachment-chip>
    </div>`);
    const [pending, uploading] = Array.from(wrapper.querySelectorAll<LyraAttachmentChip>('lr-attachment-chip'));
    const pendingBase = getComputedStyle(pending!.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!);
    const uploadingBase = getComputedStyle(uploading!.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!);
    expect([pendingBase.borderTopStyle, pendingBase.borderTopWidth]).to.deep.equal(['solid', '1px']);
    expect([uploadingBase.borderTopStyle, uploadingBase.borderTopWidth]).to.deep.equal(['dashed', '1px']);
    const spinner = getComputedStyle(uploading!.shadowRoot!.querySelector<HTMLElement>('[part="spinner"]')!);
    expect(spinner.borderTopColor).not.to.equal(spinner.borderRightColor);
  } finally {
    await setForcedColors('none');
  }
});

it('paints [part="remove-button"] with full-strength text color on tinted statuses', async () => {
  for (const status of ['uploading', 'error', 'success'] as const) {
    const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip name="report.pdf" status=${status}></lr-attachment-chip>`);
    const name = el.shadowRoot!.querySelector<HTMLElement>('[part="name"]')!;
    const remove = el.shadowRoot!.querySelector<HTMLElement>('[part="remove-button"]')!;
    expect(getComputedStyle(remove).color, `status=${status} uses full-strength text color`)
      .to.equal(getComputedStyle(name).color);
  }
});

it('derives default action hover fill from the theme hover-mix knob', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <div id="probe" style="background: color-mix(in srgb, rgb(100, 0, 0) 50%, transparent)"></div>
    <lr-attachment-chip data-lr-theme-scope name="a.txt"
      style="--lr-transition-interactive: none; --lr-color-text: rgb(100, 0, 0); --lr-color-mix-hover: 50%"></lr-attachment-chip>
  </div>`);
  const expected = getComputedStyle(wrapper.querySelector<HTMLElement>('#probe')!).backgroundColor;
  const el = wrapper.querySelector<LyraAttachmentChip>('lr-attachment-chip')!;
  const remove = el.shadowRoot!.querySelector<HTMLElement>('[part="remove-button"]')!;
  await resetMouse();
  try {
    await hoverUntilMatched(remove, 'remove default hover');
    await waitUntil(() => getComputedStyle(remove).backgroundColor === expected, 'default hover uses --lr-color-mix-hover');
  } finally {
    await sendMouse({ type: 'move', position: [0, 0] });
    await resetMouse();
  }
});

describe('hostile file values and URL realms', () => {
  it('renders a plain file-like image object without creating an object URL', async () => {
    const calls: string[] = [];
    const create = URL.createObjectURL;
    URL.createObjectURL = (blob: Blob | MediaSource) => { calls.push('create'); return create.call(URL, blob); };
    try {
      const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip></lr-attachment-chip>`);
      el.file = { name: 'shape.png', type: 'image/png', size: 4, lastModified: 1 } as unknown as File;
      await el.updateComplete;
      expect(calls).to.deep.equal([]);
      expect(el.shadowRoot!.querySelector('[part="name"]')!.textContent).to.equal('shape.png');
      expect(el.shadowRoot!.querySelector('[part="thumbnail"] img') === null).to.equal(true);
    } finally {
      URL.createObjectURL = create;
    }
  });

  it('survives a revoked proxy file through render, events, and disconnect', async () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip></lr-attachment-chip>`);
    el.file = proxy as unknown as File;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="name"]')!.textContent).to.equal('Untitled file');
    const removed = oneEvent(el, 'lr-remove');
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!.click();
    expect(typeof (await removed).detail.attachmentId).to.equal('string');
    el.remove();
  });

  it('keeps the file glyph and disconnects cleanly when the owner URL realm lacks object URLs', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const view = frame.contentWindow!;
    const realm = view.URL as unknown as Record<string, unknown>;
    const create = Object.getOwnPropertyDescriptor(realm, 'createObjectURL');
    const revoke = Object.getOwnPropertyDescriptor(realm, 'revokeObjectURL');
    let made = 0;
    Object.defineProperty(realm, 'createObjectURL', { configurable: true, value: () => { made += 1; return `blob:${view.location.origin}/x`; } });
    Object.defineProperty(realm, 'revokeObjectURL', { configurable: true, value: undefined });
    try {
      const el = document.createElement('lr-attachment-chip') as LyraAttachmentChip;
      el.file = new File(['x'], 'photo.png', { type: 'image/png' });
      view.document.body.append(el);
      await el.updateComplete;
      expect(made).to.equal(1);
      Object.defineProperty(realm, 'createObjectURL', { configurable: true, value: () => { throw new Error('denied'); } });
      el.file = new File(['y'], 'other.png', { type: 'image/png' });
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="thumbnail"] img') === null).to.equal(true);
      expect(() => el.remove()).to.not.throw();
    } finally {
      if (create) Object.defineProperty(realm, 'createObjectURL', create);
      if (revoke) Object.defineProperty(realm, 'revokeObjectURL', revoke);
    }
  });

  it('normalizes status synchronously on property writes and attribute changes', async () => {
    const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip></lr-attachment-chip>`);
    el.status = 'bogus' as LyraAttachmentChip['status'];
    expect(el.status).to.equal('pending');
    el.setAttribute('status', 'uploading');
    expect(el.status).to.equal('uploading');
    el.setAttribute('status', 'nope');
    expect(el.status).to.equal('pending');
    expect(el.getAttribute('status')).to.equal('pending');
    el.status = 'error';
    el.removeAttribute('status');
    expect(el.status).to.equal('pending');
    el.status = null as unknown as LyraAttachmentChip['status'];
    expect(el.status).to.equal('pending');
  });

  it('renders no template whitespace and keeps progress fill inside its track under white-space: pre', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre"><lr-attachment-chip
      name="a.txt" status="error"></lr-attachment-chip></div>`);
    const el = wrapper.querySelector('lr-attachment-chip')!;
    await el.updateComplete;
    expect(renderedTemplateWhitespace(el)).to.deep.equal([]);
    el.status = 'uploading';
    el.progress = 50;
    await el.updateComplete;
    expect(renderedTemplateWhitespace(el)).to.deep.equal([]);
    const track = el.shadowRoot!.querySelector('[part="progress"]')!.getBoundingClientRect();
    const fill = el.shadowRoot!.querySelector('[part="progress-fill"]')!.getBoundingClientRect();
    expect(Math.round(fill.top - track.top)).to.equal(0);
  });
});
