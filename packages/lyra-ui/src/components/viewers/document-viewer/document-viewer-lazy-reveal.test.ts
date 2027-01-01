import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-document-viewer.js';
import type { LyraDocumentViewer } from './document-viewer.class.js';
import type { LyraDialog } from '../../overlays/dialog/dialog.class.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { oncePerPage } from '../../../../test/once-per-page.js';

// Its own file: lr-dialog and lr-document-preview register once per page, and must start undefined here.
describe('lr-document-viewer deferred dialog and preview reveal', () => {
  it('conceals undefined lr-dialog and waits for lr-document-preview before opening the dialog', async function () {
    oncePerPage(this);
    let releaseDialog!: () => void;
    let releasePreview!: () => void;
    let dialogRequests = 0;
    let previewRequests = 0;
    const heldDialog = new Promise<void>((resolve) => { releaseDialog = resolve; });
    const heldPreview = new Promise<void>((resolve) => { releasePreview = resolve; });
    defineLazyChildren('document-viewer', {
      dialog: () => {
        dialogRequests += 1;
        return heldDialog.then(() => import('../../lr-dialog.js'));
      },
      'document-preview': () => {
        previewRequests += 1;
        return heldPreview.then(() => import('../../lr-document-preview.js'));
      },
    });
    expect(customElements.get('lr-dialog') === undefined, 'lr-dialog starts undefined').to.equal(true);
    expect(customElements.get('lr-document-preview') === undefined, 'lr-document-preview starts undefined').to.equal(true);

    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const el = document.createElement('lr-document-viewer') as LyraDocumentViewer;
    el.open = true;
    el.name = 'sample.bin';
    el.mimeType = 'application/octet-stream';
    el.src = 'https://example.test/sample.bin';
    host.append(el);

    await waitUntil(() => dialogRequests === 1, 'dialog import requested');
    const dialogEl = (): LyraDialog => el.shadowRoot!.querySelector<LyraDialog>('lr-dialog')!;
    // While lr-dialog is undefined, its content must not leak inline into page flow.
    expect(getComputedStyle(dialogEl()).display, 'undefined lr-dialog is hidden').to.equal('none');

    // Release lr-dialog while lr-document-preview is still pending.
    releaseDialog();
    await waitUntil(() => customElements.get('lr-dialog') !== undefined, 'lr-dialog defined');
    await waitUntil(() => previewRequests === 1, 'document-preview import requested');
    // wait-reason: confirm the dialog does not open with an undefined preview child while pending.
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(dialogEl().open, 'dialog stays closed while lr-document-preview is pending').to.equal(false);

    // Closing or disconnecting while pending cancels the reveal cleanly, then reopening opens once resolved.
    el.open = false;
    await el.updateComplete;
    el.open = true;
    el.remove();
    host.append(el);
    releasePreview();
    await el.updateComplete;
    await waitUntil(() => dialogEl().open === true, 'dialog opens once lr-document-preview is defined');
    const preview = el.shadowRoot!.querySelector('lr-document-preview')!;
    expect(preview !== null && preview.matches(':defined'), 'lr-document-preview is defined when dialog reveals').to.equal(true);
  });
});
