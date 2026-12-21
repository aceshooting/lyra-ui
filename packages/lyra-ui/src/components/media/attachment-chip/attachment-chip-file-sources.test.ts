import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-attachment-chip.js';
import type { LyraAttachmentChip } from '../../lr-attachment-chip.js';
import { makeFile } from '../../../../test/attachment-chip-fixtures.js';

expectLocaleFallback('ar-EG', ['attachmentRetryWithContext', 'attachmentUntitledFile', 'attachmentUploadFailed', 'attachmentUploadingProgress', 'attachmentUploadingWithContext', 'removeWithContext']);

describe('the file property', () => {
  it('derives name, byte count and mime type from file, taking precedence over the independent props', async () => {
    const file = makeFile('photo.png', 'image/png', 2048);
    const el = (await fixture(
      html`<lr-attachment-chip name="ignored.txt" bytes="1" mime-type="text/plain" .file=${file}></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    expect(el.shadowRoot!.querySelector('[part="name"]')!.textContent).to.equal('photo.png');
    expect(el.shadowRoot!.querySelector('[part="size"]')!.textContent).to.equal('2 kB');
  });

  it('renders an <img> object-URL thumbnail for an image file, created lazily', async () => {
    const file = makeFile('photo.png', 'image/png');
    const el = (await fixture(html`<lr-attachment-chip .file=${file}></lr-attachment-chip>`)) as LyraAttachmentChip;
    const img = el.shadowRoot!.querySelector('[part="thumbnail"] img') as HTMLImageElement;
    expect((img) != null).to.equal(true);
    expect(img.getAttribute('src')).to.match(/^blob:/);
  });

  it('renders the generic file glyph (no object URL) for a non-image file', async () => {
    const file = makeFile('report.pdf', 'application/pdf');
    const el = (await fixture(html`<lr-attachment-chip .file=${file}></lr-attachment-chip>`)) as LyraAttachmentChip;
    const thumb = el.shadowRoot!.querySelector('[part="thumbnail"]') as HTMLElement;
    expect((thumb.querySelector('img')) == null).to.equal(true);
    expect((thumb.querySelector('svg')) != null).to.equal(true);
  });

  it('lets a host-supplied thumbnail-src win over the file-derived blob thumbnail', async () => {
    const file = makeFile('photo.png', 'image/png', 2048);
    const thumb = 'data:image/png;base64,iVBORw0KGgo=';
    const el = (await fixture(
      html`<lr-attachment-chip thumbnail-src=${thumb} .file=${file}></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const img = el.shadowRoot!.querySelector('[part="thumbnail"] img') as HTMLImageElement;
    expect(img.getAttribute('src')).to.equal(thumb);
    // name, size and type still derive from the File.
    expect(el.shadowRoot!.querySelector('[part="name"]')!.textContent).to.equal('photo.png');
    expect(el.shadowRoot!.querySelector('[part="size"]')!.textContent).to.equal('2 kB');
  });

  it('creates no blob: URL at all once thumbnail-src and preview-src cover a file', async () => {
    const created: string[] = [];
    const original = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (obj: Blob | MediaSource) => {
      const url = original(obj);
      created.push(url);
      return url;
    };
    try {
      const file = makeFile('photo.jpg', 'image/jpeg');
      const el = (await fixture(html`
        <lr-attachment-chip
          thumbnail-src="data:image/png;base64,iVBORw0KGgo="
          preview-src="https://example.test/photo.jpg"
          .file=${file}
        ></lr-attachment-chip>
      `)) as LyraAttachmentChip;
      expect(created).to.deep.equal([]);
      const request = oneEvent(el, 'lr-preview-request');
      (el.shadowRoot!.querySelector('[part="preview-button"]') as HTMLButtonElement).click();
      const detail = (await request).detail;
      expect(detail.src).to.equal('https://example.test/photo.jpg');
      expect(detail.mimeType).to.equal('image/jpeg');
      expect(detail.name).to.equal('photo.jpg');

      // thumbnail-src with previews disabled is just as blob-free.
      const quiet = (await fixture(html`
        <lr-attachment-chip without-preview thumbnail-src="data:image/png;base64,iVBORw0KGgo=" .file=${file}></lr-attachment-chip>
      `)) as LyraAttachmentChip;
      expect(quiet.shadowRoot!.querySelector('[part="thumbnail"] img')!.getAttribute('src')).to.match(/^data:/);
      expect(created).to.deep.equal([]);
      await expect(quiet).to.be.accessible();
    } finally {
      URL.createObjectURL = original;
    }
  });

  it('keeps the blob preview when only thumbnail-src is supplied, and vice versa', async () => {
    const file = makeFile('photo.png', 'image/png');
    const el = (await fixture(html`
      <lr-attachment-chip thumbnail-src="https://example.test/thumb.png" .file=${file}></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    const request = oneEvent(el, 'lr-preview-request');
    (el.shadowRoot!.querySelector('[part="preview-button"]') as HTMLButtonElement).click();
    expect((await request).detail.src).to.match(/^blob:/);

    const previewOnly = (await fixture(html`
      <lr-attachment-chip preview-src="https://example.test/full.png" .file=${file}></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    expect(previewOnly.shadowRoot!.querySelector('[part="thumbnail"] img')!.getAttribute('src')).to.match(/^blob:/);
  });

  it('falls back to the file-derived thumbnail when thumbnail-src is unsafe or later cleared', async () => {
    const file = makeFile('photo.png', 'image/png');
    const el = (await fixture(html`
      <lr-attachment-chip thumbnail-src="javascript:alert(1)" .file=${file}></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    expect(el.shadowRoot!.querySelector('[part="thumbnail"] img')!.getAttribute('src')).to.match(/^blob:/);
    el.thumbnailSrc = 'https://example.test/thumb.png';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="thumbnail"] img')!.getAttribute('src')).to.equal('https://example.test/thumb.png');
    el.thumbnailSrc = '';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="thumbnail"] img')!.getAttribute('src')).to.match(/^blob:/);
  });

  it('revokes the cached blob URL once host sources make it unnecessary', async () => {
    const file = makeFile('a.png', 'image/png');
    const el = (await fixture(html`<lr-attachment-chip .file=${file}></lr-attachment-chip>`)) as LyraAttachmentChip;
    const blobSrc = el.shadowRoot!.querySelector('[part="thumbnail"] img')!.getAttribute('src')!;
    let revoked = '';
    const original = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url: string) => {
      revoked = url;
      original(url);
    };
    try {
      el.thumbnailSrc = 'https://example.test/thumb.png';
      el.previewSrc = 'https://example.test/full.png';
      await el.updateComplete;
      expect(revoked).to.equal(blobSrc);
    } finally {
      URL.revokeObjectURL = original;
    }
  });

  it('revokes the object URL when file is reassigned to a different file', async () => {
    const file1 = makeFile('a.png', 'image/png');
    const el = (await fixture(html`<lr-attachment-chip .file=${file1}></lr-attachment-chip>`)) as LyraAttachmentChip;
    const firstSrc = (el.shadowRoot!.querySelector('[part="thumbnail"] img') as HTMLImageElement).getAttribute('src')!;

    let revoked = '';
    const original = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url: string) => {
      revoked = url;
      original(url);
    };
    try {
      const file2 = makeFile('b.png', 'image/png');
      el.file = file2;
      await el.updateComplete;
      expect(revoked).to.equal(firstSrc);
      const secondSrc = (el.shadowRoot!.querySelector('[part="thumbnail"] img') as HTMLImageElement).getAttribute('src')!;
      expect(secondSrc).to.not.equal(firstSrc);
    } finally {
      URL.revokeObjectURL = original;
    }
  });

  it('revokes the object URL when file is cleared to undefined, falling back to the generic glyph', async () => {
    const file = makeFile('a.png', 'image/png');
    const el = (await fixture(html`<lr-attachment-chip .file=${file}></lr-attachment-chip>`)) as LyraAttachmentChip;
    const firstSrc = (el.shadowRoot!.querySelector('[part="thumbnail"] img') as HTMLImageElement).getAttribute('src')!;

    let revoked = '';
    const original = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url: string) => {
      revoked = url;
      original(url);
    };
    try {
      el.file = undefined;
      await el.updateComplete;
      expect(revoked).to.equal(firstSrc);
      const thumb = el.shadowRoot!.querySelector('[part="thumbnail"]') as HTMLElement;
      expect((thumb.querySelector('img')) == null).to.equal(true);
      expect((thumb.querySelector('svg')) != null).to.equal(true);
    } finally {
      URL.revokeObjectURL = original;
    }
  });

  it('revokes the object URL on disconnect', async () => {
    const file = makeFile('a.png', 'image/png');
    const el = (await fixture(html`<lr-attachment-chip .file=${file}></lr-attachment-chip>`)) as LyraAttachmentChip;
    const src = (el.shadowRoot!.querySelector('[part="thumbnail"] img') as HTMLImageElement).getAttribute('src')!;

    let revoked = '';
    const original = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url: string) => {
      revoked = url;
      original(url);
    };
    try {
      el.remove();
      expect(revoked).to.equal(src);
    } finally {
      URL.revokeObjectURL = original;
    }
  });

  it('creates a fresh object URL after disconnect and reconnect', async () => {
    const file = makeFile('a.png', 'image/png');
    const el = (await fixture(html`<lr-attachment-chip .file=${file}></lr-attachment-chip>`)) as LyraAttachmentChip;
    const parent = el.parentElement!;
    const firstSrc = (el.shadowRoot!.querySelector('[part="thumbnail"] img') as HTMLImageElement).src;

    el.remove();
    parent.append(el);
    await el.updateComplete;

    const secondSrc = (el.shadowRoot!.querySelector('[part="thumbnail"] img') as HTMLImageElement).src;
    expect(secondSrc).to.match(/^blob:/);
    expect(secondSrc).to.not.equal(firstSrc);
  });

});

describe('attachment identity resolution', () => {
  it('derives a stable attachmentId from file name+size+lastModified when no attachment-id is set', async () => {
    const file = makeFile('a.png', 'image/png', 10);
    const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip .file=${file}></lr-attachment-chip>`);
    const pending = oneEvent(el, 'lr-remove');
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!.click();
    expect((await pending).detail.attachmentId).to.equal(`a.png:10:${file.lastModified}`);
  });

  it('gives chips that show the same File distinct ids once attachment-id is set', async () => {
    const file = makeFile('a.png', 'image/png', 10);
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-attachment-chip .file=${file}></lr-attachment-chip>
      <lr-attachment-chip attachment-id="second" .file=${file}></lr-attachment-chip>
    </div>`);
    const ids: string[] = [];
    for (const chip of wrapper.querySelectorAll('lr-attachment-chip')) {
      await chip.updateComplete;
      chip.addEventListener('lr-remove', event => ids.push(event.detail.attachmentId));
      chip.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!.click();
    }
    expect(ids).to.deep.equal([`a.png:10:${file.lastModified}`, 'second']);
  });

  it('uses the same generated id for whitespace-only and omitted attachment-id', async () => {
    const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip attachment-id="   " .file=${makeFile('a.png', 'image/png', 10)}></lr-attachment-chip>`);
    const ids: string[] = [];
    el.addEventListener('lr-remove', event => ids.push(event.detail.attachmentId));
    const remove = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!;
    remove.click();
    el.removeAttribute('attachment-id');
    remove.click();
    expect(ids).to.have.length(2);
    expect(ids[0]!.trim().length).to.be.greaterThan(0);
    expect(ids[0]).to.equal(ids[1]);
  });

  it('falls back to a generated attachmentId when neither attachment-id nor file is set', async () => {
    const el = (await fixture(html`<lr-attachment-chip name="a.txt"></lr-attachment-chip>`)) as LyraAttachmentChip;
    const btn = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLButtonElement;
    setTimeout(() => btn.click());
    const ev = await oneEvent(el, 'lr-remove');
    expect(ev.detail.attachmentId).to.be.a('string');
    expect(ev.detail.attachmentId.length).to.be.greaterThan(0);
  });

  it('prefers attachment-id and leaves platform id independent', async () => {
    const file = makeFile('a.png', 'image/png', 10);
    const el = (await fixture(
      html`<lr-attachment-chip id="dom-id" attachment-id="attachment-42" .file=${file}></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const btn = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLButtonElement;
    setTimeout(() => btn.click());
    const ev = await oneEvent(el, 'lr-remove');
    expect(ev.detail.attachmentId).to.equal('attachment-42');
    expect(el.id).to.equal('dom-id');
  });
});

expectStaleAttribute('lr-attachment-chip', 'previewable');
