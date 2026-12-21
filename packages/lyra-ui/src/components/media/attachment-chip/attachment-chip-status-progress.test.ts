import { sinkTexts } from '../../../../test/announcements.js';

import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { aTimeout, fixture, expect, html } from '@open-wc/testing';
import '../../lr-attachment-chip.js';
import type { LyraAttachmentChip } from '../../lr-attachment-chip.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';

function sinkElement(politeness: 'polite' | 'assertive'): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="${politeness}"]`);
}

expectLocaleFallback('ar-EG', ['attachmentRetryWithContext', 'attachmentUntitledFile', 'attachmentUploadFailed', 'attachmentUploadingProgress', 'attachmentUploadingWithContext', 'removeWithContext']);

describe('status accents and progress', () => {
  it('shows nothing in the progress/spinner slot while not uploading', async () => {
    const el = (await fixture(html`<lr-attachment-chip status="pending"></lr-attachment-chip>`)) as LyraAttachmentChip;
    expect((el.shadowRoot!.querySelector('[part="progress"]')) == null).to.be.true;
    expect((el.shadowRoot!.querySelector('[part="spinner"]')) == null).to.be.true;
  });

  it('renders an indeterminate spinner while uploading with no meaningful progress', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip name="a.zip" status="uploading"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const spinner = el.shadowRoot!.querySelector('[part="spinner"]') as HTMLElement;
    expect((spinner) != null).to.equal(true);
    expect(spinner.getAttribute('role')).to.equal(null);
    expect(spinner.getAttribute('aria-hidden')).to.equal('true');
    expect((el.shadowRoot!.querySelector('[part="progress"]')) == null).to.be.true;
  });

  it('exposes a themeable spinner duration and stops the ambient loop for reduced motion', async () => {
    await setReducedMotion('no-preference');
    try {
      const el = (await fixture(html`
        <lr-attachment-chip
          status="uploading"
          style="--lr-attachment-chip-spinner-duration: 240ms"
        ></lr-attachment-chip>
      `)) as LyraAttachmentChip;
      const spinner = el.shadowRoot!.querySelector('[part="spinner"]') as HTMLElement;
      expect(getComputedStyle(spinner).animationDuration).to.equal('0.24s');
      expect(getComputedStyle(spinner).animationName).to.equal('lr-attachment-chip-spin');

      await setReducedMotion('reduce');
      await aTimeout(0);
      expect(getComputedStyle(spinner).animationName).to.equal('none');
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('renders a real progressbar with aria-valuenow/min/max once progress is a meaningful number', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip name="a.zip" status="uploading" progress="42"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const bar = el.shadowRoot!.querySelector('[part="progress"]') as HTMLElement;
    expect((bar) != null).to.equal(true);
    expect(bar.getAttribute('role')).to.equal('progressbar');
    expect(bar.getAttribute('aria-valuenow')).to.equal('42');
    expect(bar.getAttribute('aria-valuemin')).to.equal('0');
    expect(bar.getAttribute('aria-valuemax')).to.equal('100');
    expect((el.shadowRoot!.querySelector('[part="spinner"]')) == null).to.be.true;
  });

  it('clamps an out-of-range progress value into [0, 100]', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip name="a.zip" status="uploading" progress="150"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const bar = el.shadowRoot!.querySelector('[part="progress"]') as HTMLElement;
    expect(bar.getAttribute('aria-valuenow')).to.equal('100');
  });

  it('falls back to the indeterminate spinner for a negative or NaN progress, instead of a broken/negative progressbar', async () => {
    const negative = (await fixture(
      html`<lr-attachment-chip name="a.zip" status="uploading" .progress=${-10}></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    expect((negative.shadowRoot!.querySelector('[part="progress"]')) == null).to.be.true;
    expect(negative.shadowRoot!.querySelector('[part="spinner"]')).to.exist;

    const nan = (await fixture(
      html`<lr-attachment-chip name="a.zip" status="uploading" .progress=${NaN}></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    expect((nan.shadowRoot!.querySelector('[part="progress"]')) == null).to.be.true;
    expect(nan.shadowRoot!.querySelector('[part="spinner"]')).to.exist;
    const spinner = nan.shadowRoot!.querySelector('[part="spinner"]')!;
    expect(spinner.getAttribute('role')).to.equal(null);
    expect(spinner.getAttribute('aria-hidden')).to.equal('true');
  });

  it('keeps high-frequency upload ticks out of every live region', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip name="a.zip" status="uploading" progress="1"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    for (const progress of [2, 3, 4, 5]) {
      el.progress = progress;
      await el.updateComplete;
    }
    expect(sinkTexts('assertive')).to.deep.equal([]);
    expect(sinkTexts('polite')).to.deep.equal([]);
  });

  it('shows the same clamped number in status-text as the progressbar aria-valuenow, for an out-of-range progress', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip name="a.zip" status="uploading" progress="150"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const bar = el.shadowRoot!.querySelector('[part="progress"]') as HTMLElement;
    const text = el.shadowRoot!.querySelector('[part="status-text"]') as HTMLElement;
    expect(text.textContent).to.equal(`Uploading ${bar.getAttribute('aria-valuenow')}%`);
  });

  it('shows visible status-text for uploading and error, none for pending/success', async () => {
    const uploading = (await fixture(
      html`<lr-attachment-chip status="uploading" progress="30"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    expect(uploading.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('Uploading 30%');

    const error = (await fixture(html`<lr-attachment-chip status="error"></lr-attachment-chip>`)) as LyraAttachmentChip;
    const errorText = error.shadowRoot!.querySelector('[part="status-text"]') as HTMLElement;
    expect(errorText.hidden).to.be.false;
    expect(errorText.textContent).to.equal('Upload failed');

    const pending = (await fixture(html`<lr-attachment-chip status="pending"></lr-attachment-chip>`)) as LyraAttachmentChip;
    expect((pending.shadowRoot!.querySelector('[part="status-text"]') as HTMLElement).hidden).to.be.true;

    const success = (await fixture(html`<lr-attachment-chip status="success"></lr-attachment-chip>`)) as LyraAttachmentChip;
    expect((success.shadowRoot!.querySelector('[part="status-text"]') as HTMLElement).hidden).to.be.true;
  });

  it('leaves status-text as plain visible text -- no shadow live role for either state', async () => {
    const error = (await fixture(html`<lr-attachment-chip status="error"></lr-attachment-chip>`)) as LyraAttachmentChip;
    const errorText = error.shadowRoot!.querySelector('[part="status-text"]') as HTMLElement;
    // A live region inside a shadow root is not reliably announced, and a visible node must stay
    // readable, so the announcement moves to the shared light-DOM region instead of living here.
    expect(errorText.getAttribute('role')).to.equal(null);
    expect(errorText.getAttribute('aria-hidden')).to.equal(null);

    const uploading = (await fixture(
      html`<lr-attachment-chip status="uploading" progress="30"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const uploadingText = uploading.shadowRoot!.querySelector('[part="status-text"]') as HTMLElement;
    expect(uploadingText.hasAttribute('role')).to.be.false;
  });

  it('announces a transition into error through the shared assertive sink, but never a mount', async () => {
    const mounted = (await fixture(
      html`<lr-attachment-chip status="error"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    expect(
      sinkTexts('assertive'),
      'a chip that mounts already failed is history, not a fresh interruption',
    ).to.deep.equal([]);
    mounted.remove();

    const el = (await fixture(
      html`<lr-attachment-chip status="uploading"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    el.status = 'error';
    await el.updateComplete;
    expect(sinkTexts('assertive')).to.deep.equal(['Upload failed']);
  });

  it('announces a repeated failure again instead of silently rewriting one text node', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip status="uploading"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    el.status = 'error';
    await el.updateComplete;
    el.status = 'uploading';
    await el.updateComplete;
    el.status = 'error';
    await el.updateComplete;
    expect(
      sinkTexts('assertive'),
      'an identical repeat must be a second addition so assistive tech reads it again',
    ).to.deep.equal(['Upload failed', 'Upload failed']);
  });

  it('ref-counts the shared assertive sink away once the last chip disconnects', async () => {
    const first = (await fixture(
      html`<lr-attachment-chip></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const second = (await fixture(
      html`<lr-attachment-chip></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    expect(sinkElement('assertive') !== null, 'a connected chip holds the sink').to.be.true;
    first.remove();
    expect(sinkElement('assertive') !== null, 'a still-connected chip keeps it mounted').to.be.true;
    second.remove();
    expect(sinkElement('assertive') === null, 'the last disconnect unmounts it').to.be.true;
  });

  it('retargets its sink when adopted into another document and releases it there', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip status="uploading"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const targetDocument = frame.contentDocument!;

    try {
      targetDocument.body.append(targetDocument.adoptNode(el));
      await el.updateComplete;

      const targetSink = targetDocument.querySelector<HTMLElement>(
        `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`,
      );
      expect(targetSink?.ownerDocument === targetDocument).to.be.true;
      expect(sinkElement('assertive') === null, 'the old document released this chip handle').to.be.true;

      el.status = 'error';
      await el.updateComplete;
      expect(Array.from(targetSink?.children ?? [], (child) => child.textContent ?? '')).to.deep.equal([
        'Upload failed',
      ]);
      el.remove();
      expect(
        targetDocument.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`).length,
      ).to.equal(0);
    } finally {
      el.remove();
      frame.remove();
    }
  });
});

describe('uploadingLabel wiring', () => {
  it('wires uploadingLabel into the progressbar aria-label, not just the visible status text', async () => {
    const el = (await fixture(html`
      <lr-attachment-chip
        name="report.pdf"
        status="uploading"
        progress="42"
        uploading-label="Envoi de"
      ></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    const progress = el.shadowRoot!.querySelector('[part="progress"]')!;
    expect(progress.getAttribute('aria-label')).to.equal('Envoi de');
  });

  it('wires uploadingLabel into visible status text while the indeterminate spinner stays decorative', async () => {
    const el = (await fixture(html`
      <lr-attachment-chip name="report.pdf" status="uploading" uploading-label="Envoi de"></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    const spinner = el.shadowRoot!.querySelector('[part="spinner"]')!;
    expect(spinner.getAttribute('aria-hidden')).to.equal('true');
    expect(el.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('Envoi de');
  });
});

expectStaleAttribute('lr-attachment-chip', 'previewable');
