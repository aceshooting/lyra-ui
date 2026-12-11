import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import type { LyraMarkdownEditor } from './markdown-editor.class.js';
import '../../lr-markdown-editor.js';

// Simulates an entry that registers the editor but nothing that can register `lr-markdown`.
defineLazyChildren('markdown-editor', {});

it('fails closed to plain text with a notice, then upgrades when the renderer is registered later', async () => {
  const errors: unknown[] = [];
  const record = (event: Event): void => { errors.push((event as CustomEvent<{ error: unknown }>).detail.error); };
  document.addEventListener('lr-preview-error', record);
  const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor mode="preview" .value=${'<b>raw</b> text'}></lr-markdown-editor>`);
  document.removeEventListener('lr-preview-error', record);
  await el.updateComplete;
  const root = el.shadowRoot!;
  const fallback = root.querySelector<HTMLElement>('[part="preview-fallback"]')!;
  expect(fallback.textContent).to.equal('<b>raw</b> text');
  expect(fallback.querySelector('b') === null).to.equal(true);
  expect(root.querySelector('[part="preview-error"]')!.textContent!.trim()).to.equal('Preview unavailable. Showing plain text.');
  expect(errors.length).to.equal(1);
  await waitUntil(() => sinkTexts('assertive').includes('Preview unavailable. Showing plain text.'), 'announced');
  await expect(el).to.be.accessible();

  // A re-parent while failed must keep the late-registration recovery armed.
  const parent = el.parentNode!;
  el.remove();
  parent.appendChild(el);
  await el.updateComplete;
  await import('../../lr-markdown.js');
  await waitUntil(() => root.querySelector('[part="preview-fallback"]') === null, 'renderer took over');
  expect(root.querySelector('[part="preview-error"]') === null).to.equal(true);
  expect(root.querySelector('[data-preview-renderer]')!.hasAttribute('hidden')).to.equal(false);
});
