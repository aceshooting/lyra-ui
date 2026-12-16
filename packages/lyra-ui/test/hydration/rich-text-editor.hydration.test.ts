import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraRichTextEditor } from '../../src/components/lr-rich-text-editor.js';

it('renders a busy frame on the server and mounts an editable, sanitized value after hydration', async () => {
  const template = html`<lr-rich-text-editor label="Notes" name="notes" value="<p>Hi <b>there</b></p>"></lr-rich-text-editor>`;
  const server = await ssrStaticDocument(template);
  const serverRoot = server.querySelector('lr-rich-text-editor')!.shadowRoot!;
  const serverContent = serverRoot.querySelector('[part="content"]')!;
  expect(serverContent.getAttribute('aria-busy')).to.equal('true');
  expect(serverContent.getAttribute('contenteditable')).to.equal(null);
  expect(serverRoot.querySelector('[part="form-control-label"]')?.textContent?.trim()).to.equal('Notes');
  const field = await ssrFixture<LyraRichTextEditor>(template);
  expect(await field.editorReady).to.equal(true);
  await field.updateComplete;
  const content = field.shadowRoot!.querySelector('[part="content"]')!;
  expect(content.getAttribute('contenteditable')).to.equal('true');
  expect(content.getAttribute('aria-busy')).to.equal('false');
  expect(field.value).to.equal('<p>Hi <strong>there</strong></p>');
  expect(field.applyFormat('undo')).to.equal(false);
});
