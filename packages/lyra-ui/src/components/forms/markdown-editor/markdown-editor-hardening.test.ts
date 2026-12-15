import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import type { LyraMarkdownEditor } from './markdown-editor.class.js';
import '../../lr-markdown-editor.js';

const renderer = (el: LyraMarkdownEditor) =>
  el.shadowRoot!.querySelector<HTMLElement & { locale: string; strings: unknown }>('[data-preview-renderer]');

it('hands its message locale and string overrides to the preview renderer', async () => {
  registerLyraLocale('x-mde-catalog', { ...LYRA_DEFAULT_STRINGS, markdownEditorPreview: 'Aperçu X' });
  const strings = { markdownEditorPreviewUnavailable: 'Indisponible' };
  const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor locale="x-mde-catalog" mode="preview"
    .strings=${strings} value="**hi**"></lr-markdown-editor>`);
  await el.updateComplete;
  const preview = renderer(el)!;
  expect(preview.localName).to.equal('lr-markdown');
  expect(preview.locale).to.equal('x-mde-catalog');
  expect(preview.strings).to.deep.equal(strings);
});

it('shows an upgraded preview after adoption into a document whose registry lacks the renderer', async () => {
  await import('../../lr-markdown.js');
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  try {
    const owner = iframe.contentDocument!;
    const el = document.createElement('lr-markdown-editor');
    el.value = '**adopted**';
    document.body.append(el);
    await el.updateComplete;
    let errors = 0;
    el.addEventListener('lr-preview-error', () => { errors++; });
    owner.body.append(el);
    el.mode = 'preview';
    await el.updateComplete;
    await waitUntil(() => renderer(el)?.hidden === false, 'the renderer is shown');
    expect(errors).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="preview-error"]') === null).to.equal(true);
  } finally {
    iframe.remove();
  }
});

it('paints aria-invalid and data-invalid for changed length limits in the same render', async () => {
  const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor label="Notes" value="ab" minlength="5"></lr-markdown-editor>`);
  el.reportValidity();
  await el.updateComplete;
  const field = el.input!;
  expect(field.getAttribute('aria-invalid')).to.equal('true');
  el.minlength = 1;
  await el.updateComplete;
  expect(el.validity.valid).to.equal(true);
  expect(field.getAttribute('aria-invalid')).to.equal('false');
  expect(el.hasAttribute('data-invalid')).to.equal(false);
  el.maxlength = 1;
  await el.updateComplete;
  expect(el.validity.tooLong).to.equal(true);
  expect(field.getAttribute('aria-invalid')).to.equal('true');
  expect(el.hasAttribute('data-invalid')).to.equal(true);
});

it('revalidates as soon as readonly changes, before the next render', async () => {
  const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor label="Notes" required></lr-markdown-editor>`);
  el.reportValidity();
  el.readonly = true;
  expect(el.checkValidity()).to.equal(true);
  await el.updateComplete;
  expect(el.input!.getAttribute('aria-invalid')).to.equal('false');
  el.readonly = false;
  expect(el.checkValidity()).to.equal(false);
  await el.updateComplete;
  expect(el.input!.getAttribute('aria-invalid')).to.equal('true');
});

it('treats a formatting action that would not change the text as no edit', async () => {
  const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor .value=${'a\n\n\n\nb'}></lr-markdown-editor>`);
  const seen: string[] = [];
  el.input!.addEventListener('beforeinput', () => seen.push('beforeinput'));
  el.addEventListener('input', () => seen.push('input'));
  el.input!.setSelectionRange(2, 4);
  expect(el.applyFormat('bulleted-list')).to.equal(false);
  expect(seen).to.deep.equal([]);
  expect(el.value).to.equal('a\n\n\n\nb');
});

it('drops an edit when a beforeinput listener makes the editor read-only or previews it', async () => {
  for (const lock of [(el: LyraMarkdownEditor) => { el.readonly = true; },
    (el: LyraMarkdownEditor) => { el.mode = 'preview'; }]) {
    const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor value="text"></lr-markdown-editor>`);
    el.input!.setSelectionRange(0, 4);
    el.input!.addEventListener('beforeinput', () => lock(el), { once: true });
    let inputs = 0;
    el.addEventListener('input', () => { inputs++; });
    expect(el.applyFormat('bold')).to.equal(false);
    expect(el.value).to.equal('text');
    expect(inputs).to.equal(0);
  }
});

it('keeps a controlled input listener\'s revert instead of re-applying the edit', async () => {
  const el = await fixture<LyraMarkdownEditor>(html`<lr-markdown-editor value="text"></lr-markdown-editor>`);
  el.input!.setSelectionRange(0, 4);
  let inputs = 0;
  el.addEventListener('input', () => {
    inputs++;
    el.value = 'text';
    el.input!.value = 'text';
  });
  el.applyFormat('bold');
  await el.updateComplete;
  expect(inputs).to.equal(1);
  expect(el.value).to.equal('text');
  expect(el.input!.value).to.equal('text');
});
