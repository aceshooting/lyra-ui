import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-attachment-chip.js';
import type { LyraAttachmentChip } from '../../lr-attachment-chip.js';
import { makeFile } from '../../../../test/attachment-chip-fixtures.js';

expectLocaleFallback('ar-EG', ['attachmentRetryWithContext', 'attachmentUntitledFile', 'attachmentUploadFailed', 'attachmentUploadingProgress', 'attachmentUploadingWithContext', 'removeWithContext']);

describe('label overrides (i18n)', () => {
  for (const progress of [undefined, 30]) {
    it(`restores localized uploading copy after attribute removal with ${progress ?? 'indeterminate'} progress`, async () => {
      const el = await fixture<LyraAttachmentChip>(html`
        <lr-attachment-chip name="report.pdf" status="uploading" .progress=${progress}
          uploading-label="Sending {label}"></lr-attachment-chip>
      `);
      const status = (): string => el.shadowRoot!.querySelector('[part="status-text"]')!.textContent ?? '';
      expect(status()).to.equal('Sending report.pdf');
      el.removeAttribute('uploading-label');
      await el.updateComplete;
      expect(status()).to.equal(progress === undefined ? 'Uploading…' : 'Uploading 30%');
      el.strings = {
        attachmentUploadingProgress: 'Transferred {percent}%',
        attachmentUploadingIndeterminate: 'Transferring',
        attachmentUploadingWithContext: 'Transferring {label}',
      };
      await el.updateComplete;
      expect(status()).to.equal(progress === undefined ? 'Transferring' : 'Transferred 30%');
      if (progress !== undefined) {
        expect(el.shadowRoot!.querySelector('[part="progress"]')!.getAttribute('aria-label')).to.equal('Transferring report.pdf');
      }
      el.setAttribute('uploading-label', '');
      await el.updateComplete;
      expect(status()).to.equal('');
      el.setAttribute('uploading-label', 'Sending {label}');
      await el.updateComplete;
      expect(status()).to.equal('Sending report.pdf');
    });
  }

  it('never mistakes explicit old-English or empty labels for localization sentinels', async () => {
    const el = (await fixture(html`
      <lr-attachment-chip
        name="invoice.pdf"
        status="error"
        remove-label="Remove"
        retry-label="Retry"
        upload-failed-label="Upload failed"
        untitled-label="Untitled file"
        .strings=${{
          removeWithContext: 'Localized remove {label}',
          attachmentRetryWithContext: 'Localized retry {label}',
          attachmentUploadFailed: 'Localized failure',
          attachmentUntitledFile: 'Localized untitled',
        }}
      ></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    expect(el.shadowRoot!.querySelector('[part="remove-button"]')!.getAttribute('aria-label')).to.equal('Remove');
    expect(el.shadowRoot!.querySelector('[part="retry-button"]')!.getAttribute('aria-label')).to.equal('Retry');
    expect(el.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('Upload failed');

    el.removeLabel = '';
    el.retryLabel = '';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="remove-button"]')!.getAttribute('aria-label')).to.equal(
      'Localized remove invoice.pdf',
    );
    expect(el.shadowRoot!.querySelector('[part="retry-button"]')!.getAttribute('aria-label')).to.equal(
      'Localized retry invoice.pdf',
    );
  });

  it('fills {label} and {percent} in the button and progress overrides', async () => {
    const uploading = (await fixture(html`
      <lr-attachment-chip
        name="report.pdf"
        status="uploading"
        progress="30"
        uploading-label="Envoi de {label} ({percent} %)"
        remove-label="Supprimer {label}"
      ></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    expect(uploading.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal(
      'Envoi de report.pdf (30 %)',
    );
    expect(uploading.shadowRoot!.querySelector('[part="progress"]')!.getAttribute('aria-label')).to.equal(
      'Envoi de report.pdf (30 %)',
    );
    expect(uploading.shadowRoot!.querySelector('[part="remove-button"]')!.getAttribute('aria-label')).to.equal(
      'Supprimer report.pdf',
    );
    const failed = (await fixture(html`
      <lr-attachment-chip name="report.pdf" status="error" retry-label="Réessayer {label}"></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    expect(failed.shadowRoot!.querySelector('[part="retry-button"]')!.getAttribute('aria-label')).to.equal(
      'Réessayer report.pdf',
    );
  });

  it('keeps the progress bar named when uploading-label is explicitly empty', async () => {
    const el = (await fixture(html`
      <lr-attachment-chip name="report.pdf" status="uploading" progress="30" uploading-label=""></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    expect(el.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('');
    expect(el.shadowRoot!.querySelector('[part="progress"]')!.getAttribute('aria-label')).to.equal(
      'Uploading report.pdf',
    );
  });

  it('uses contextual message templates so translations control word order and punctuation', async () => {
    const uploading = (await fixture(html`
      <lr-attachment-chip
        name="report.pdf"
        status="uploading"
        progress="30"
        .strings=${{
          attachmentUploadingProgress: '{percent}% envoyé',
          attachmentUploadingWithContext: 'Envoi de {label}',
          removeWithContext: 'Supprimer « {label} »',
        }}
      ></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    expect(uploading.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('30% envoyé');
    expect(uploading.shadowRoot!.querySelector('[part="progress"]')!.getAttribute('aria-label')).to.equal(
      'Envoi de report.pdf',
    );
    expect(uploading.shadowRoot!.querySelector('[part="remove-button"]')!.getAttribute('aria-label')).to.equal(
      'Supprimer « report.pdf »',
    );

    const indeterminate = (await fixture(html`
      <lr-attachment-chip
        name="report.pdf"
        status="uploading"
        .strings=${{ attachmentUploadingIndeterminate: 'Envoi en cours' }}
      ></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    expect(indeterminate.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('Envoi en cours');

    const failed = (await fixture(html`
      <lr-attachment-chip
        name="report.pdf"
        status="error"
        .strings=${{ attachmentRetryWithContext: 'Réessayer « {label} »' }}
      ></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    expect(failed.shadowRoot!.querySelector('[part="retry-button"]')!.getAttribute('aria-label')).to.equal(
      'Réessayer « report.pdf »',
    );
  });

  it('lets an explicit remove label win verbatim', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip name="invoice.pdf" remove-label="Supprimer"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const btn = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement;
    expect(btn.getAttribute('aria-label')).to.equal('Supprimer');
  });

  it('defaults removeLabel to "Remove", matching today\'s hardcoded text exactly', async () => {
    const el = (await fixture(html`<lr-attachment-chip name="invoice.pdf"></lr-attachment-chip>`)) as LyraAttachmentChip;
    expect(el.removeLabel).to.be.undefined;
    const btn = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement;
    expect(btn.getAttribute('aria-label')).to.equal('Remove invoice.pdf');
  });

  it('lets an explicit retry label win verbatim', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip name="invoice.pdf" status="error" retry-label="Réessayer"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const btn = el.shadowRoot!.querySelector('[part="retry-button"]') as HTMLElement;
    expect(btn.getAttribute('aria-label')).to.equal('Réessayer');
  });

  it('defaults retryLabel to "Retry", matching today\'s hardcoded text exactly', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip name="invoice.pdf" status="error"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    expect(el.retryLabel).to.be.undefined;
    const btn = el.shadowRoot!.querySelector('[part="retry-button"]') as HTMLElement;
    expect(btn.getAttribute('aria-label')).to.equal('Retry invoice.pdf');
  });

  it('lets an explicit uploading label win verbatim', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip status="uploading" progress="30" uploading-label="Téléversement"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    expect(el.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('Téléversement');
  });

  it('overrides the indeterminate uploading status text verb (no numeric progress)', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip name="a.zip" status="uploading" uploading-label="Téléversement"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    expect(el.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('Téléversement');
  });

  it('defaults uploadingLabel to "Uploading", matching today\'s hardcoded text exactly', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip status="uploading" progress="30"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    expect(el.uploadingLabel).to.be.undefined;
    expect(el.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('Uploading 30%');
  });

  it('overrides the upload-failed status text', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip status="error" upload-failed-label="Échec de l'envoi"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    expect(el.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal("Échec de l'envoi");
  });

  it('defaults uploadFailedLabel to "Upload failed", matching today\'s hardcoded text exactly', async () => {
    const el = (await fixture(html`<lr-attachment-chip status="error"></lr-attachment-chip>`)) as LyraAttachmentChip;
    expect(el.uploadFailedLabel).to.be.undefined;
    expect(el.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('Upload failed');
  });
});

describe('untitledLabel', () => {
  it('overrides the empty-name fallback shown as the name and used as the title tooltip', async () => {
    const el = (await fixture(html`<lr-attachment-chip untitled-label="Fichier sans titre"></lr-attachment-chip>`)) as LyraAttachmentChip;
    const name = el.shadowRoot!.querySelector('[part="name"]')!;
    expect(name.textContent).to.equal('Fichier sans titre');
    expect(name.getAttribute('title')).to.equal('Fichier sans titre');
  });

  it('defaults to "Untitled file" (unchanged from before this property existed)', async () => {
    const el = (await fixture(html`<lr-attachment-chip></lr-attachment-chip>`)) as LyraAttachmentChip;
    expect(el.untitledLabel).to.be.undefined;
    const name = el.shadowRoot!.querySelector('[part="name"]')!;
    expect(name.textContent).to.equal('Untitled file');
  });
});

describe('file-size unit localization', () => {
  it('defaults to English unit abbreviations when no locale is set', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip .file=${makeFile('report.pdf', 'application/pdf', 2415919)}></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const size = el.shadowRoot!.querySelector('[part="size"]') as HTMLElement;
    expect(size.textContent).to.equal('2.3 MB');
  });

  it('formats numeric sizes and progress with the effective locale', async () => {
    const el = (await fixture(html`
      <lr-attachment-chip
        lang="ar-EG"
        name="report.pdf"
        bytes="2415919"
        status="uploading"
        progress="42"
      ></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    // File-size units are worded through Intl in the effective locale.
    expect(el.shadowRoot!.querySelector('[part="size"]')!.textContent).to.equal(
      new Intl.NumberFormat('ar-EG', { style: 'unit', unit: 'megabyte', unitDisplay: 'short', maximumFractionDigits: 1 }).format(2.3),
    );
    expect(el.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.contain('٤٢');
  });
});

expectStaleAttribute('lr-attachment-chip', 'previewable');

it('falls back to the localized untitled and failure text for blank overrides', async () => {
  const el = (await fixture(
    html`<lr-attachment-chip name="  " untitled-label="  " upload-failed-label=" " status="error"></lr-attachment-chip>`,
  )) as LyraAttachmentChip;
  expect(el.shadowRoot!.querySelector('[part="name"]')!.textContent!.trim()).to.equal('Untitled file');
  expect(el.shadowRoot!.textContent).to.contain('Upload failed');
});
