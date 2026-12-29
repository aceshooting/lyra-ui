import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import type { LyraMarkdownEditor } from './markdown-editor.class.js';
import '../../lr-markdown-editor.js';

// Runs in a page where the preview renderer's module cannot be loaded.
let attempts = 0;
let online: Promise<unknown> = Promise.resolve();
const offline = { markdown: () => { attempts++; return online.then(() => { throw new Error('offline'); }); } };
defineLazyChildren('markdown-editor', offline);

it('shows plain text when the renderer cannot load, and tries again after a return to writing', async () => {
  const errors: string[] = [];
  const record = (event: Event): void => { errors.push(String((event as CustomEvent<{ error: unknown }>).detail.error)); };
  document.addEventListener('lr-preview-error', record);
  let pending: Promise<void> | undefined;
  const warnings = await captureDevWarnings(async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor mode="preview" .value=${'**raw**'}></lr-markdown-editor>`);
    await el.updateComplete;
    const text = (name: string): string | undefined =>
      el.shadowRoot!.querySelector(`[part="${name}"]`)?.textContent?.trim();
    expect(text('preview-fallback')).to.equal('**raw**');
    expect(text('preview-error')).to.equal('Preview unavailable. Showing plain text.');
    expect(errors.length).to.equal(1);
    expect(attempts).to.equal(1);

    el.mode = 'write';
    await el.updateComplete;
    expect(text('preview-error')).to.equal(undefined);
    el.mode = 'preview';
    await el.updateComplete;
    expect(attempts).to.equal(2);
    expect(errors.length).to.equal(2);

    // A load retired by a removal reports nothing for the detached editor.
    el.mode = 'write';
    await el.updateComplete;
    pending = new Promise<void>((resolve) => { defineLazyChildren('markdown-editor', { markdown: () => { resolve(); return Promise.reject(new Error('offline')); } }); });
    el.mode = 'preview';
    await pending;
    el.remove();
    await el.updateComplete;
    expect(errors.length).to.equal(2);
  });
  document.removeEventListener('lr-preview-error', record);
  expect(warnings.length).to.equal(3);
  for (const warning of warnings) expect(warning).to.contain('<lr-markdown> could not be registered');
});

it('says nothing about a renderer that fails after the return to writing', async () => {
  defineLazyChildren('markdown-editor', offline);
  let errors = 0;
  await captureDevWarnings(async () => {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor .value=${'raw'}></lr-markdown-editor>`);
    el.addEventListener('lr-preview-error', () => { errors++; });
    let fail!: () => void;
    online = new Promise<void>((resolve) => { fail = resolve; });
    const before = attempts;
    el.mode = 'preview';
    await waitUntil(() => attempts === before + 1);
    el.mode = 'write';
    fail();
    await el.updateComplete;
    expect(errors).to.equal(0);
    el.mode = 'preview';
    await waitUntil(() => attempts === before + 2, 'the next preview tries again');
    await waitUntil(() => errors === 1);
  });
});
