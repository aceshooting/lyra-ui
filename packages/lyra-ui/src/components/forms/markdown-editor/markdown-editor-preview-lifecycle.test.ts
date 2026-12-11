import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraMarkdownEditor } from './markdown-editor.class.js';
import '../../lr-markdown-editor.js';

// Runs in a page where lr-markdown has not been registered yet, so the preview load is in flight.
it('finishes the preview after a disconnect and a mode change while the renderer loads', async () => {
  const host = await fixture<HTMLDivElement>(html`<div>
    <lr-markdown-editor mode="preview" value="**a**"></lr-markdown-editor>
    <lr-markdown-editor mode="preview" value="**b**"></lr-markdown-editor>
  </div>`);
  const [moved, toggled] = [...host.querySelectorAll<LyraMarkdownEditor>('lr-markdown-editor')];
  moved!.remove();
  toggled!.mode = 'write';
  await toggled!.updateComplete;
  toggled!.mode = 'preview';
  host.appendChild(moved!);
  for (const el of [moved!, toggled!]) {
    await waitUntil(() => el.shadowRoot!.querySelector('[part="preview-fallback"]') === null, 'renderer took over');
    expect(el.shadowRoot!.querySelector('[data-preview-renderer]')!.hasAttribute('hidden')).to.equal(false);
  }
});
