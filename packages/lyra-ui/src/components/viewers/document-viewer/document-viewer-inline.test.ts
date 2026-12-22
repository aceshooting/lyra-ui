import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-document-viewer.js';
import type { LyraDocumentViewer } from '../../lr-document-viewer.js';
import { createDocumentRendererRegistry } from './registry.js';

describe('inline document viewing', () => {
  it('renders a named inline region independently of open and keeps external focus', async () => {
    const button = await fixture<HTMLButtonElement>(html`<button>Previous</button>`);
    await focusByKeyboard(button);
    let renders = 0;
    const registry = createDocumentRendererRegistry([['application/example', {
      render(file) {
        renders++;
        return html`<p>${file.name}</p>`;
      },
    }]]);
    const viewer = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer inline name="Notes" mime-type="application/example" .registry=${registry}></lr-document-viewer>
    `);
    const root = viewer.shadowRoot!;
    expect(root.querySelectorAll('lr-dialog').length).to.equal(0);
    expect(root.querySelector('[role="region"]')?.getAttribute('aria-label')).to.equal('Notes');
    expect(root.querySelector('p')?.textContent).to.equal('Notes');
    viewer.open = true;
    await viewer.updateComplete;
    await sendKeys({ press: 'Escape' });
    expect(document.activeElement === button).to.equal(true);
    expect(viewer.open).to.equal(true);
    expect(renders).to.equal(1);
    await expect(viewer).to.be.accessible();
  });

  it('restores modal presentation when leaving inline mode with open set', async () => {
    const viewer = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer inline open .strings=${{ documentViewerLabel: 'Reading pane' }}></lr-document-viewer>
    `);
    const root = viewer.shadowRoot!;
    expect(root.querySelector('[role="region"]')?.getAttribute('aria-label')).to.equal('Reading pane');
    viewer.inline = false;
    await viewer.updateComplete;
    expect(root.querySelector('lr-dialog')?.hasAttribute('open')).to.equal(true);
    expect(root.querySelectorAll('lr-document-preview').length).to.equal(1);
    viewer.inline = true;
    await viewer.updateComplete;
    await sendKeys({ press: 'Escape' });
    expect(root.querySelectorAll('lr-dialog').length).to.equal(0);
    expect(viewer.open).to.equal(true);
  });

  it('leaves out every download action with suppress-download, in the page and in the dialog', async () => {
    const viewer = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer inline suppress-download name="data.bin" .data=${new Blob(['x'], { type: 'application/octet-stream' })}></lr-document-viewer>
    `);
    const links = () => [viewer, viewer.shadowRoot!.querySelector('lr-document-preview')!]
      .reduce((count, element) => count + element.shadowRoot!.querySelectorAll('a').length, 0);
    expect([viewer.suppressDownload, links()]).to.deep.equal([true, 0]);
    viewer.inline = false;
    viewer.open = true;
    await viewer.updateComplete;
    expect(links()).to.equal(0);
    viewer.suppressDownload = false;
    await viewer.updateComplete;
    expect(viewer.shadowRoot!.querySelectorAll('[part="download-link"]').length).to.equal(1);
  });

  it('switches between a closed modal and an inline fallback with its own accessible name', async () => {
    const viewer = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer aria-label="Attachment" name="Notes"></lr-document-viewer>
    `);
    const root = viewer.shadowRoot!;
    expect(viewer.inline).to.equal(false);
    expect(root.querySelector('lr-dialog')?.hasAttribute('open')).to.equal(false);
    viewer.inline = true;
    await viewer.updateComplete;
    expect(root.querySelector('[role="region"]')?.getAttribute('aria-label')).to.equal('Attachment');
    expect(root.querySelectorAll('lr-document-preview').length).to.equal(1);
    viewer.inline = false;
    await viewer.updateComplete;
    expect(root.querySelectorAll('lr-document-preview').length).to.equal(0);
    expect(root.querySelector('lr-dialog')?.hasAttribute('open')).to.equal(false);
  });
});
