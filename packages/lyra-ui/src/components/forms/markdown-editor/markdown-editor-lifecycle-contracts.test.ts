import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-markdown-editor.js';
import type { LyraMarkdownEditor } from './markdown-editor.class.js';

it('refits automatic height after moving allocations and retires it when native resizing resumes', async () => {
  const value = 'A selection toolbar needs room for readable Markdown text. '.repeat(24);
  const mount = await fixture<HTMLElement>(html`<div>
    <div style="width: 480px"><lr-markdown-editor resize="auto" rows="2" .value=${value}></lr-markdown-editor></div>
    <div data-narrow style="width: 210px"></div>
  </div>`);
  const editor = mount.querySelector('lr-markdown-editor')!;
  const narrow = mount.querySelector('[data-narrow]')!;
  const field = editor.input!;
  const height = () => field.getBoundingClientRect().height;
  await waitUntil(() => height() > 100, 'initial width yields several lines');
  const wideHeight = height();

  editor.remove();
  narrow.append(editor);
  await waitUntil(() => height() > wideHeight * 1.4, 'reconnected editor refits to narrower allocation');
  const grownHeight = height();

  editor.resize = 'vertical';
  await editor.updateComplete;
  await waitUntil(() => getComputedStyle(field).resize === 'vertical' && height() < grownHeight / 2);
  const nativeHeight = height();
  editor.value += '\n' + value;
  await editor.updateComplete;
  expect(height()).to.be.closeTo(nativeHeight, 1);
  expect(field.value).to.equal(value + '\n' + value);
});

it('reports caret and range geometry while writing and no source geometry in preview', async () => {
  const mounted = await fixture<HTMLFormElement>(html`<form>
    <lr-markdown-editor name="draft" value="Readable Markdown"></lr-markdown-editor>
  </form>`);
  const editor = mounted.querySelector<LyraMarkdownEditor>('lr-markdown-editor')!;
  expect(document.createElement('lr-markdown-editor').selectionRect()).to.equal(null);
  await focusByKeyboard(editor.input!);
  editor.setSelectionRange(0, 0);
  const caret = editor.selectionRect();
  expect(caret?.height).to.be.greaterThan(0);

  await sendKeys({ press: 'Shift+ArrowRight' });
  await sendKeys({ press: 'Shift+ArrowRight' });
  expect(editor.selectionStart).to.equal(0);
  expect(editor.selectionEnd).to.equal(2);
  const selected = editor.selectionRect();
  expect(selected?.width).to.be.greaterThan(caret!.width);
  expect(selected?.left).to.be.closeTo(caret!.left, 1);

  const preview = editor.shadowRoot!.querySelector<HTMLButtonElement>('[data-mode="preview"]')!;
  await focusByKeyboard(preview);
  await sendKeys({ press: 'Enter' });
  await editor.updateComplete;
  expect(editor.mode).to.equal('preview');
  expect(preview.getAttribute('aria-pressed')).to.equal('true');
  expect(editor.selectionRect()).to.equal(null);
  expect(new FormData(mounted).get('draft')).to.equal('Readable Markdown');
});

it('renders the latest draft after a pending preview module settles across reconnection', async () => {
  const iframe = document.createElement('iframe');
  iframe.title = 'Isolated Markdown preview';
  const registration = new URL('../../lr-markdown-editor.ts', import.meta.url).href;
  const previewModule = new URL('../../lr-markdown.ts', import.meta.url);
  const resumedModule = new URL(previewModule);
  resumedModule.searchParams.set('preview-reconnection', '1');
  const release = 'resume-preview-module';
  const delayedModule = `data:text/javascript,${encodeURIComponent(`
    await new Promise(resolve => {
      addEventListener(${JSON.stringify(release)}, resolve, { once: true });
      document.documentElement.setAttribute('data-preview-module-pending', '');
    });
    await import(${JSON.stringify(resumedModule.href)});
  `)}`;
  iframe.srcdoc = `<!doctype html><html><head><script type="importmap">${JSON.stringify({
    imports: {
      [previewModule.href]: delayedModule,
      [previewModule.href.replace(/\.ts$/, '.js')]: delayedModule,
    },
  })}</script><script type="module" src="${registration}"></script></head><body></body></html>`;
  document.body.append(iframe);
  const releasePreview = () => iframe.contentWindow?.dispatchEvent(new Event(release));
  try {
    await waitUntil(() => !!iframe.contentWindow?.customElements.get('lr-markdown-editor'), 'editor registers', { timeout: 5000 });
    const owner = iframe.contentDocument!;
    const editor = owner.createElement('lr-markdown-editor');
    let previewErrors = 0;
    editor.addEventListener('lr-preview-error', () => { previewErrors++; });
    editor.value = '**Earlier draft**';
    editor.mode = 'preview';
    owner.body.append(editor);
    const fallback = () => editor.shadowRoot?.querySelector('[part="preview-fallback"]')?.textContent;
    await waitUntil(() => owner.documentElement.hasAttribute('data-preview-module-pending') && fallback() === '**Earlier draft**');

    editor.remove();
    editor.mode = 'write';
    owner.body.append(editor);
    await waitUntil(() => editor.input?.hidden === false, 'source is visible again');
    editor.setRangeText('**Current draft**', 0, editor.value.length);
    editor.mode = 'split';
    await waitUntil(() => fallback() === '**Current draft**', 'latest draft appears in preview fallback');
    releasePreview();
    await editor.updateComplete;
    await waitUntil(() => editor.shadowRoot?.querySelector('[data-preview-renderer]')?.shadowRoot?.querySelector('strong')
      ?.textContent === 'Current draft', 'renderer shows the current draft after reconnection');
    expect(fallback()).to.equal(undefined);
    expect(editor.input?.value).to.equal('**Current draft**');
    expect(previewErrors).to.equal(0);
  } finally {
    releasePreview();
    iframe.remove();
  }
});

it('supports label-placement="start" form-control chrome', async () => {
  const editor = await fixture<HTMLElementTagNameMap['lr-markdown-editor']>(html`
    <lr-markdown-editor style="inline-size: 40rem" label="Notes" hint="Markdown supported" label-placement="start"></lr-markdown-editor>
  `);
  await editor.updateComplete;
  expect(editor.labelPlacement).to.equal('start');
  expect(editor.getAttribute('label-placement')).to.equal('start');
  const control = editor.shadowRoot!.querySelector<HTMLElement>('[part="form-control"]')!;
  expect(getComputedStyle(control).flexDirection).to.equal('row');
});
