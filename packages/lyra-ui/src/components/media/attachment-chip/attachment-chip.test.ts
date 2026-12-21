import { sinkTexts } from '../../../../test/announcements.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-attachment-chip.js';
import type { LyraAttachmentChip } from '../../lr-attachment-chip.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { makeFile } from '../../../../test/attachment-chip-fixtures.js';

expectLocaleFallback('ar-EG', ['attachmentRetryWithContext', 'attachmentUntitledFile', 'attachmentUploadFailed', 'attachmentUploadingProgress', 'attachmentUploadingWithContext', 'removeWithContext']);

it('defaults to status="pending", a remove button, and empty independent props', async () => {
  const el = (await fixture(html`<lr-attachment-chip></lr-attachment-chip>`)) as LyraAttachmentChip;
  expect(el.status).to.equal('pending');
  expect(el.getAttribute('status')).to.equal('pending');
  expect(el.withoutRemoveButton).to.be.false;
  expect(el.size).to.be.undefined;
  expect(el.hasAttribute('size')).to.be.false;
  expect(el.name).to.equal('');
  expect(el.bytes).to.be.undefined;
  expect(el.mimeType).to.equal('');
  expect(el.thumbnailSrc).to.equal('');
  expect(el.previewSrc).to.equal('');
  expect(el.withoutPreview).to.be.false;
  expect(el.progress).to.equal(0);
  expect(el.file).to.be.undefined;
});

it('restores the default remove ID after removing attachment-id', async () => {
  const el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip></lr-attachment-chip>`);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!;
  const ids: string[] = [];
  el.addEventListener('lr-remove', event => ids.push(event.detail.attachmentId));
  button.click();
  el.setAttribute('attachment-id', 'authored-id');
  button.click();
  el.removeAttribute('attachment-id');
  button.click();
  expect(el.attachmentId).to.equal('');
  expect(ids[0]).to.be.a('string').and.not.equal('');
  expect(ids).to.deep.equal([ids[0], 'authored-id', ids[0]]);
});

it('restores thumbnail metadata on removal of mime-type', async () => {
  const el = await fixture<LyraAttachmentChip>(html`
    <lr-attachment-chip size="s" thumbnail-only mime-type="image/png" name="Photo"></lr-attachment-chip>
  `);
  const meta = el.shadowRoot!.querySelector<HTMLElement>('[part="meta"]')!;
  expect(meta.hidden).to.be.true;
  el.removeAttribute('mime-type');
  await el.updateComplete;
  expect(el.mimeType).to.equal('');
  expect(meta.hidden).to.be.false;
});

it('keeps the granular chip registration free of viewer registrations', async () => {
  await fixture(html`<lr-attachment-chip></lr-attachment-chip>`);
  expect(customElements.get('lr-document-viewer')).to.equal(undefined);
});

describe('event-owned preview requests', () => {
  it('emits a plain, non-cancelable notification with the File MIME type and blob source without rendering a viewer', async () => {
    const file = makeFile('notes.txt', 'text/plain', 12);
    const el = (await fixture(html`<lr-attachment-chip attachment-id="attachment-1" .file=${file}></lr-attachment-chip>`)) as LyraAttachmentChip;
    const preview = el.shadowRoot!.querySelector('[part="preview-button"]') as HTMLButtonElement;
    expect((preview) != null).to.equal(true);

    const eventPromise = oneEvent(el, 'lr-preview-request');
    preview.click();
    const event = await eventPromise;
    expect(event.cancelable).to.be.false;
    expect(event.detail.attachmentId).to.equal('attachment-1');
    expect(event.detail.name).to.equal('notes.txt');
    expect(event.detail.mimeType).to.equal('text/plain');
    expect(event.detail.src).to.match(/^blob:/);
    expect(el.shadowRoot!.querySelectorAll('lr-document-viewer').length).to.equal(0);
  });

  it('uses preview-src with the existing mime-type for persisted attachments', async () => {
    const el = (await fixture(html`
      <lr-attachment-chip
        name="report.pdf"
        mime-type="application/pdf"
        preview-src="https://example.test/report.pdf"
      ></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    const eventPromise = oneEvent(el, 'lr-preview-request');
    (el.shadowRoot!.querySelector('[part="preview-button"]') as HTMLButtonElement).click();
    const event = await eventPromise;
    expect(event.detail.mimeType).to.equal('application/pdf');
    expect(event.detail.src).to.equal('https://example.test/report.pdf');
  });

  it('localizes the preview action name', async () => {
    const el = (await fixture(html`
      <lr-attachment-chip
        .file=${makeFile('notes.txt', 'text/plain')}
        .strings=${{ attachmentPreviewName: 'Aperçu de {name}' }}
      ></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    expect(el.shadowRoot!.querySelector('[part="preview-button"]')!.getAttribute('aria-label')).to.equal(
      'Aperçu de notes.txt',
    );
  });

  it('is not cancelable, so calling preventDefault() on it is byte-for-byte a no-op', async () => {
    const el = (await fixture(html`
      <lr-attachment-chip preview-src="https://example.test/report.pdf"></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    el.addEventListener('lr-preview-request', (event) => event.preventDefault());
    const requested = oneEvent(el, 'lr-preview-request');
    (el.shadowRoot!.querySelector('[part="preview-button"]') as HTMLButtonElement).click();
    const event = await requested;
    // Per spec, `preventDefault()` on a non-cancelable event does nothing --
    // `defaultPrevented` stays `false` even though a listener called it. This is the
    // behavioral proof that the flag carries no meaning here: there is nothing local
    // for the chip to gate (see the class doc), so the event is a plain notification.
    expect(event.cancelable).to.be.false;
    expect(event.defaultPrevented).to.be.false;
    expect(el.shadowRoot!.querySelectorAll('lr-document-viewer').length).to.equal(0);
  });
});

describe('withoutPreview and the retired previewable attribute', () => {
  const previewButtons = (el: LyraAttachmentChip): number =>
    el.shadowRoot!.querySelectorAll('[part="preview-button"]').length;

  it('renders the preview button by default when a preview src is available', async () => {
    const el = (await fixture(html`
      <lr-attachment-chip
        name="report.pdf"
        mime-type="application/pdf"
        preview-src="https://example.test/report.pdf"
      ></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    expect(el.withoutPreview).to.be.false;
    expect(previewButtons(el)).to.equal(1);
  });

  it('without-preview hides the preview button even with a preview src available', async () => {
    const el = (await fixture(html`
      <lr-attachment-chip
        name="report.pdf"
        mime-type="application/pdf"
        preview-src="https://example.test/report.pdf"
        without-preview
      ></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    expect(el.withoutPreview).to.be.true;
    expect(previewButtons(el)).to.equal(0);
  });

  it('keeps without-preview authoritative with the retired attribute present', async () => {
    const el = (await fixture(html`
      <lr-attachment-chip
        name="report.pdf"
        preview-src="https://example.test/report.pdf"
        previewable
        without-preview
      ></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    expect(el.withoutPreview).to.be.true;
    expect(previewButtons(el)).to.equal(0);
  });
});

it('reflects status changes onto the host attribute', async () => {
  const el = (await fixture(html`<lr-attachment-chip></lr-attachment-chip>`)) as LyraAttachmentChip;
  el.status = 'error';
  await el.updateComplete;
  expect(el.getAttribute('status')).to.equal('error');
});

it('normalizes hostile status values to the canonical pending state', async () => {
  const el = (await fixture(html`<lr-attachment-chip></lr-attachment-chip>`)) as LyraAttachmentChip;
  el.status = 'finished' as typeof el.status;
  await el.updateComplete;
  expect(el.status).to.equal('pending');
  expect(el.getAttribute('status')).to.equal('pending');
});

describe('independent name/bytes/mime-type props', () => {
  it('renders the given name, falling back to "Untitled file" when unset', async () => {
    const withName = (await fixture(
      html`<lr-attachment-chip name="report.pdf"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    expect(withName.shadowRoot!.querySelector('[part="name"]')!.textContent).to.equal('report.pdf');

    const withoutName = (await fixture(html`<lr-attachment-chip></lr-attachment-chip>`)) as LyraAttachmentChip;
    expect(withoutName.shadowRoot!.querySelector('[part="name"]')!.textContent).to.equal('Untitled file');
  });

  it('sets the full filename as a title tooltip, independent of visual truncation', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip name="a-very-long-quarterly-financial-summary-2026.pdf"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const name = el.shadowRoot!.querySelector('[part="name"]') as HTMLElement;
    expect(name.getAttribute('title')).to.equal('a-very-long-quarterly-financial-summary-2026.pdf');
  });

  it('formats bytes, renders a known zero-byte value, and hides only an absent byte count', async () => {
    const noSize = (await fixture(html`<lr-attachment-chip name="a.txt"></lr-attachment-chip>`)) as LyraAttachmentChip;
    const sizePart = noSize.shadowRoot!.querySelector('[part="size"]') as HTMLElement;
    expect(sizePart.hidden).to.be.true;

    const withSize = (await fixture(
      html`<lr-attachment-chip name="a.txt" bytes="2415919"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const sizePart2 = withSize.shadowRoot!.querySelector('[part="size"]') as HTMLElement;
    expect(sizePart2.hidden).to.be.false;
    expect(sizePart2.textContent).to.equal('2.3 MB');

    const empty = (await fixture(
      html`<lr-attachment-chip name="empty.txt" bytes="0"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const emptySize = empty.shadowRoot!.querySelector('[part="size"]') as HTMLElement;
    expect(emptySize.hidden).to.be.false;
    expect(emptySize.textContent).to.equal('0 B');
  });

  it('treats a negative, NaN, or infinite bytes value as unknown', async () => {
    const negative = (await fixture(
      html`<lr-attachment-chip name="a.txt" .bytes=${-5}></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    expect((negative.shadowRoot!.querySelector('[part="size"]') as HTMLElement).hidden).to.be.true;

    const nan = (await fixture(
      html`<lr-attachment-chip name="a.txt" .bytes=${NaN}></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    expect((nan.shadowRoot!.querySelector('[part="size"]') as HTMLElement).hidden).to.be.true;

    const infinite = (await fixture(
      html`<lr-attachment-chip name="a.txt" .bytes=${Infinity}></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    expect(infinite.bytes).to.equal(undefined);
    expect((infinite.shadowRoot!.querySelector('[part="size"]') as HTMLElement).hidden).to.be.true;
  });

  it('renders thumbnail-src as the thumbnail image when file is unset', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip name="pic.png" thumbnail-src="https://example.test/thumb.png"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const img = el.shadowRoot!.querySelector('[part="thumbnail"] img') as HTMLImageElement;
    expect((img) != null).to.equal(true);
    expect(img.getAttribute('src')).to.equal('https://example.test/thumb.png');
  });

  it('does not render a thumbnail for an unsafe thumbnail-src URL', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip name="pic.png" thumbnail-src="javascript:alert(1)"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const thumb = el.shadowRoot!.querySelector('[part="thumbnail"]') as HTMLElement;
    expect((thumb.querySelector('img')) == null).to.equal(true);
    expect((thumb.querySelector('svg')) != null).to.equal(true);
  });

  it('renders a generic file glyph (no img) when neither file nor thumbnail-src is set', async () => {
    const el = (await fixture(html`<lr-attachment-chip name="a.txt"></lr-attachment-chip>`)) as LyraAttachmentChip;
    const thumb = el.shadowRoot!.querySelector('[part="thumbnail"]') as HTMLElement;
    expect((thumb.querySelector('img')) == null).to.equal(true);
    expect((thumb.querySelector('svg')) != null).to.equal(true);
  });
});

describe('retry affordance', () => {
  it('only renders while status="error"', async () => {
    const pending = (await fixture(html`<lr-attachment-chip status="pending"></lr-attachment-chip>`)) as LyraAttachmentChip;
    expect((pending.shadowRoot!.querySelector('[part="retry-button"]')) == null).to.be.true;

    const error = (await fixture(html`<lr-attachment-chip status="error"></lr-attachment-chip>`)) as LyraAttachmentChip;
    expect(error.shadowRoot!.querySelector('[part="retry-button"]')).to.exist;
  });

  it('has an aria-label of "Retry {filename}"', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip name="invoice.pdf" status="error"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const btn = el.shadowRoot!.querySelector('[part="retry-button"]') as HTMLElement;
    expect(btn.getAttribute('aria-label')).to.equal('Retry invoice.pdf');
  });

  it('emits lr-retry with { attachmentId } on click', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip attachment-id="att-1" name="invoice.pdf" status="error"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const btn = el.shadowRoot!.querySelector('[part="retry-button"]') as HTMLButtonElement;
    setTimeout(() => btn.click());
    const ev = await oneEvent(el, 'lr-retry');
    expect(ev.detail).to.deep.equal({ attachmentId: 'att-1' });
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
  });
});

describe('remove affordance', () => {
  const removeButtons = (el: LyraAttachmentChip): number =>
    el.shadowRoot!.querySelectorAll('[part="remove-button"]').length;

  it('renders by default', async () => {
    const el = (await fixture(html`<lr-attachment-chip name="a.txt"></lr-attachment-chip>`)) as LyraAttachmentChip;
    expect(el.shadowRoot!.querySelector('[part="remove-button"]')).to.exist;
  });

  it('does not render with without-remove-button, as attribute or property', async () => {
    const attribute = (await fixture(
      html`<lr-attachment-chip name="a.txt" without-remove-button></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    expect(attribute.withoutRemoveButton).to.be.true;
    expect(removeButtons(attribute)).to.equal(0);

    const property = (await fixture(
      html`<lr-attachment-chip name="a.txt" .withoutRemoveButton=${true}></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    expect(removeButtons(property)).to.equal(0);
    expect(property.hasAttribute('without-remove-button')).to.be.true;
  });

  it('tints the remove button on hover and deepens it while pressed', async () => {
    // The pressed mix is written from the button's own `transparent` fill, which is the one
    // color-mix() shape that can silently resolve to nothing at all. Read the rendered colour,
    // with the transition disabled so each read observes the state's target rather than WebKit's
    // still-transparent first transition frame.
    const el = (await fixture(
      html`<lr-attachment-chip data-lr-theme-scope name="a.txt" style="--lr-transition-fast: 0s"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const btn = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement;
    const resting = getComputedStyle(btn).backgroundColor;
    const rect = btn.getBoundingClientRect();
    expect(rect.width, 'the remove button has real geometry to point at').to.be.greaterThan(0);
    try {
      await hoverUntilMatched(btn, 'the remove button never reported :hover');
      await waitUntil(
        () => getComputedStyle(btn).backgroundColor !== resting,
        'hover tints the transparent button',
      );
      const hovered = getComputedStyle(btn).backgroundColor;

      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(btn).backgroundColor !== hovered,
        'pressed is a further step, not a repeat of hover',
      );
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
  });

  it('has an aria-label of "Remove {filename}"', async () => {
    const el = (await fixture(html`<lr-attachment-chip name="invoice.pdf"></lr-attachment-chip>`)) as LyraAttachmentChip;
    const btn = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement;
    expect(btn.getAttribute('aria-label')).to.equal('Remove invoice.pdf');
  });

  it('emits lr-remove with { attachmentId } on click', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip attachment-id="att-2" name="invoice.pdf"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const btn = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLButtonElement;
    setTimeout(() => btn.click());
    const ev = await oneEvent(el, 'lr-remove');
    expect(ev.detail).to.deep.equal({ attachmentId: 'att-2' });
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
  });
});

describe('hit area', () => {
  it('gives retry-button, preview-button, and remove-button the shared minimum tappable size', async () => {
    const el = (await fixture(html`
      <lr-attachment-chip
        name="invoice.pdf"
        status="error"
        .file=${makeFile('invoice.pdf', 'text/plain')}
      ></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    for (const part of ['retry-button', 'preview-button', 'remove-button']) {
      const btn = el.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLElement;
      expect((btn) != null, `[part="${part}"] should render`).to.equal(true);
      expect(getComputedStyle(btn).minInlineSize, `${part} minInlineSize`).to.equal('36px');
      expect(getComputedStyle(btn).minBlockSize, `${part} minBlockSize`).to.equal('36px');
    }
  });

  it('keeps compact-density retry-button/preview-button/remove-button at the shared icon-button floor', async () => {
    const el = (await fixture(html`
      <lr-attachment-chip
        size="s"
        name="invoice.pdf"
        status="error"
        .file=${makeFile('invoice.pdf', 'text/plain')}
      ></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    for (const part of ['retry-button', 'preview-button', 'remove-button']) {
      const btn = el.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLElement;
      // The size="s" thumbnail is smaller, but every interactive action still keeps the shared
      // --lr-icon-button-size hit-area floor.
      expect(getComputedStyle(btn).minInlineSize, `${part} minInlineSize`).to.equal('36px');
      expect(getComputedStyle(btn).minBlockSize, `${part} minBlockSize`).to.equal('36px');
    }
  });
});

it('honors inherited and direct public theme hooks', async () => {
  const wrapper = await fixture(html`
    <div data-lr-theme-scope style="--lr-transition-fast: 0ms linear; --lr-attachment-chip-bg: rgb(1, 2, 3); --lr-attachment-chip-accent: rgb(4, 5, 6)">
      <lr-attachment-chip status="uploading" name="report.pdf"></lr-attachment-chip>
    </div>
  `);
  const el = wrapper.querySelector('lr-attachment-chip') as LyraAttachmentChip;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const status = el.shadowRoot!.querySelector('[part="status-text"]') as HTMLElement;
  expect(getComputedStyle(base).backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(status).color).to.equal('rgb(4, 5, 6)');

  el.style.setProperty('--lr-attachment-chip-bg', 'rgb(7, 8, 9)');
  await waitUntil(() => getComputedStyle(base).backgroundColor === 'rgb(7, 8, 9)');
});

it('keeps every status distinguishable without color in forced-colors mode', async () => {
  await setForcedColors('active');
  try {
    const wrapper = await fixture(html`
      <div>
        <lr-attachment-chip status="pending"></lr-attachment-chip>
        <lr-attachment-chip status="uploading"></lr-attachment-chip>
        <lr-attachment-chip status="error"></lr-attachment-chip>
        <lr-attachment-chip status="success"></lr-attachment-chip>
      </div>
    `);
    const stylesByStatus = new Map(
      Array.from(wrapper.querySelectorAll('lr-attachment-chip')).map((chip) => [
        chip.getAttribute('status'),
        getComputedStyle(chip.shadowRoot!.querySelector('[part="base"]') as HTMLElement),
      ]),
    );
    expect(stylesByStatus.get('pending')!.borderStyle).to.equal('solid');
    expect(stylesByStatus.get('uploading')!.borderStyle).to.equal('dashed');
    expect(stylesByStatus.get('error')!.borderStyle).to.equal('double');
    expect(stylesByStatus.get('success')!.outlineStyle).to.equal('double');
    const uploading = wrapper.querySelector('lr-attachment-chip[status="uploading"]')! as HTMLElement & { progress: number; updateComplete: Promise<unknown> };
    uploading.progress = 40;
    await uploading.updateComplete;
    const track = uploading.shadowRoot!.querySelector<HTMLElement>('[part="progress"]');
    const fill = uploading.shadowRoot!.querySelector<HTMLElement>('[part="progress-fill"]');
    expect(track !== null && fill !== null, 'an uploading chip with progress renders its bar').to.equal(true);
    expect(getComputedStyle(track!).outlineStyle).to.equal('solid');
    expect(getComputedStyle(fill!).backgroundColor).not.to.equal(getComputedStyle(track!).backgroundColor);
  } finally {
    await setForcedColors('none');
  }
});

for (const dir of ['ltr', 'rtl'] as const) {
  it(`contains long attachment content and all actions in a 320px ${dir} allocation`, async () => {
    const wrapper = await fixture(html`
      <div dir=${dir} style="inline-size: 320px; max-inline-size: 320px; overflow: auto">
        <lr-attachment-chip
          style="max-inline-size: 100%"
          status="error"
          name=${'a'.repeat(500)}
          preview-src="https://example.test/report.pdf"
        ></lr-attachment-chip>
      </div>
    `);
    const el = wrapper.querySelector('lr-attachment-chip') as LyraAttachmentChip;
    const hostRect = el.getBoundingClientRect();
    const wrapperRect = wrapper.getBoundingClientRect();
    expect(hostRect.width).to.be.at.most(wrapperRect.width + 0.5);
    for (const action of el.shadowRoot!.querySelectorAll<HTMLElement>('button')) {
      const rect = action.getBoundingClientRect();
      expect(rect.left).to.be.at.least(wrapperRect.left - 0.5);
      expect(rect.right).to.be.at.most(wrapperRect.right + 0.5);
    }
  });
}

it('is accessible in the default (empty) state', async () => {
  const el = (await fixture(html`<lr-attachment-chip></lr-attachment-chip>`)) as LyraAttachmentChip;
  await expect(el).to.be.accessible();
});

it('is accessible in a populated uploading state with numeric progress', async () => {
  const el = (await fixture(html`
    <lr-attachment-chip
      id="att-3"
      name="dataset.csv"
      bytes="9830400"
      mime-type="text/csv"
      status="uploading"
      progress="58"
    ></lr-attachment-chip>
  `)) as LyraAttachmentChip;
  await expect(el).to.be.accessible();
});

it('is accessible in a populated error state with a retry button', async () => {
  const el = (await fixture(html`
    <lr-attachment-chip id="att-4" name="invoice.pdf" bytes="102400" mime-type="application/pdf" status="error"></lr-attachment-chip>
  `)) as LyraAttachmentChip;
  await expect(el).to.be.accessible();
});

describe('attachment-chip defensive edges', () => {
  it('treats a File-like object with a non-finite or negative size as unknown rather than showing a bogus value', async () => {
    // without-preview with a non-image mime type keeps willUpdate() from ever calling
    // URL.createObjectURL() on this deliberately non-Blob fake -- effectiveSize's own finite/
    // non-negative guard is what's under test here, not object-URL creation.
    const el = (await fixture(
      html`<lr-attachment-chip without-preview></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const infiniteSizeFile = {
      name: 'weird.bin',
      type: 'application/octet-stream',
      size: Number.POSITIVE_INFINITY,
      lastModified: 0,
    } as unknown as File;
    el.file = infiniteSizeFile;
    await el.updateComplete;
    let size = el.shadowRoot!.querySelector('[part="size"]') as HTMLElement;
    expect(size.hasAttribute('hidden')).to.be.true;

    const negativeSizeFile = {
      name: 'weird2.bin',
      type: 'application/octet-stream',
      size: -5,
      lastModified: 0,
    } as unknown as File;
    el.file = negativeSizeFile;
    await el.updateComplete;
    size = el.shadowRoot!.querySelector('[part="size"]') as HTMLElement;
    expect(size.hasAttribute('hidden')).to.be.true;
  });

  it('reuses the same object URL across re-renders when file stays the same reference', async () => {
    const file = makeFile('photo.png', 'image/png');
    const el = (await fixture(html`<lr-attachment-chip></lr-attachment-chip>`)) as LyraAttachmentChip;
    el.file = file;
    await el.updateComplete;
    const firstSrc = (el.shadowRoot!.querySelector('[part="thumbnail"] img') as HTMLImageElement).src;

    el.size = 's';
    await el.updateComplete;
    const secondSrc = (el.shadowRoot!.querySelector('[part="thumbnail"] img') as HTMLImageElement).src;

    expect(secondSrc).to.equal(firstSrc);
  });

  it('does not reacquire an active announcement sink on a redundant connectedCallback for the same document', async () => {
    const el = document.createElement('lr-attachment-chip') as LyraAttachmentChip;
    document.body.append(el);
    try {
      await el.updateComplete;
      el.status = 'error';
      await el.updateComplete;
      expect(sinkTexts('assertive')).to.include('Upload failed');
      const announcements = (el as unknown as {
        announcements: { current(politeness: 'assertive'): unknown };
      }).announcements;
      const sinkBefore = announcements.current('assertive');
      expect(sinkBefore).to.not.equal(undefined);
      (el as unknown as { connectedCallback(): void }).connectedCallback();
      const sinkAfter = announcements.current('assertive');
      expect(sinkAfter === sinkBefore, 'a same-document redundant connect must not replace the existing sink').to.equal(
        true,
      );
    } finally {
      el.remove();
    }
  });

  it('does nothing when preview is requested with no resolvable preview source (defensive guard)', async () => {
    const el = (await fixture(html`<lr-attachment-chip name="report.pdf"></lr-attachment-chip>`)) as LyraAttachmentChip;
    let previews = 0;
    el.addEventListener('lr-preview-request', () => previews++);
    (el as unknown as { onPreviewClick(): void }).onPreviewClick();
    expect(previews).to.equal(0);
  });
});

it('draws the resting chip edge in the subtle border tier while the progress track stays control-grade', async () => {
  const wrapper = (await fixture(html`
    <div data-lr-theme-scope style="--lr-theme-color-surface-border-subtle: rgb(1, 2, 3); --lr-theme-color-surface-border: rgb(7, 8, 9)">
      <lr-attachment-chip name="a.zip"></lr-attachment-chip>
      <lr-attachment-chip name="b.zip" status="uploading" progress="42"></lr-attachment-chip>
    </div>
  `)) as HTMLElement;
  const [pending, uploading] = [...wrapper.querySelectorAll<LyraAttachmentChip>('lr-attachment-chip')];
  await pending!.updateComplete;
  await uploading!.updateComplete;
  const base = pending!.shadowRoot!.querySelector<HTMLElement>('[part="base"]');
  const track = uploading!.shadowRoot!.querySelector<HTMLElement>('[part="progress"]');
  expect(base === null || track === null, 'base or progress part missing').to.be.false;
  expect(getComputedStyle(base!).borderTopColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(track!).backgroundColor).to.equal('rgb(7, 8, 9)');
});

expectStaleAttribute('lr-attachment-chip', 'previewable');

it('renders upload progress without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraAttachmentChip;
  const writes = await recordInlineStyleWrites(async () => {
    el = await fixture<LyraAttachmentChip>(html`<lr-attachment-chip name="a.zip" status="uploading" progress="42"></lr-attachment-chip>`);
    await el.updateComplete;
    el.progress = 64;
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const fill = el.shadowRoot!.querySelector<HTMLElement>('[part="progress-fill"]')!;
  expect(fill.style.getPropertyValue('inline-size')).to.equal('64%');
});
