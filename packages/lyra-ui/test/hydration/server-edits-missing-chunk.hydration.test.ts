import { html, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import { inNewPage } from '../new-page.js';

const EDITS = 'internal/server-control-edits';
const HYDRATION = 'internal/lyra-element-hydration';
/** Markup of a server-rendered form, with its shadow roots, as a page would receive it. */
const servedMarkup = async (template: unknown): Promise<string> => {
  const served = await ssrStaticDocument(template as Parameters<typeof ssrStaticDocument>[0]);
  return served.body.getHTML({
    serializableShadowRoots: true,
    shadowRoots: [...served.querySelectorAll('*')].flatMap((node) => node.shadowRoot ?? []),
  });
};
const template = html`<form>
  <lr-input name="text" label="Text" value="server" required></lr-input>
  <lr-input name="cleared" label="Cleared" value="server"></lr-input>
  <lr-input name="own" label="Own" value="server"></lr-input>
  <lr-input name="untouched" label="Untouched" value="server"></lr-input>
  <lr-textarea name="area" label="Area" value="server"></lr-textarea>
</form>`;

// A chunk can be missing after a deploy or offline while the component itself still arrives.
describe('text entered before hydration when a module cannot be loaded', () => {
  for (const blocked of [[], [EDITS], [HYDRATION], [EDITS, HYDRATION]]) {
    it(`is kept without ${blocked.length ? blocked.map((path) => path.split('/')[1]).join(' and ') : 'a missing module'}`, async () => {
      const markup = await servedMarkup(template);
      const result = await inNewPage<Record<string, unknown>>(`
        const page = Document.parseHTMLUnsafe(${JSON.stringify(`<!doctype html><body>${markup}`)});
        const form = document.adoptNode(page.querySelector('form'));
        document.body.append(form);
        const host = (name) => form.querySelector('[name="' + name + '"]');
        const native = (name) => host(name).shadowRoot.querySelector('input, textarea');
        native('text').value = 'typed';
        native('text').focus();
        native('text').setSelectionRange(2, 2);
        native('cleared').value = '';
        native('own').value = 'typed';
        native('area').value = 'typed';
        host('own').value = 'application';
        await load('hydration.ts');
        await Promise.all([load('components/lr-input.ts'), load('components/lr-textarea.ts')]);
        for (const field of form.children) await settle(field);
        const focused = document.activeElement === host('text') && host('text').shadowRoot.activeElement === native('text');
        const caret = native('text').selectionStart;
        const before = Object.fromEntries(new FormData(form));
        const shown = [...form.children].map((field) => native(field.getAttribute('name')).value);
        host('text').value = 'later';
        await settle(host('text'));
        return { before, shown, focused, caret, valid: form.checkValidity(), later: native('text').value };
      `, { blocked });
      expect(result).to.deep.equal({
        before: { text: 'typed', cleared: '', own: 'application', untouched: 'server', area: 'typed' },
        shown: ['typed', '', 'application', 'server', 'typed'],
        focused: true,
        caret: 2,
        valid: true,
        later: 'later',
      });
    });
  }
});

// These render native fields without being form controls themselves.
describe('edits of other server-rendered components when a module cannot be loaded', () => {
  const widgets = html`<form>
    <lr-date-picker value="2026-06-15" caption-layout="dropdown"></lr-date-picker>
    <lr-command-palette open></lr-command-palette>
    <lr-sequence-playback item-count="10" current-index="2" with-rate></lr-sequence-playback>
  </form>`;
  for (const blocked of [[], [EDITS], [HYDRATION]]) {
    it(`are kept without ${blocked[0]?.split('/').at(-1) ?? 'a missing module'}`, async () => {
      const markup = await servedMarkup(widgets);
      const result = await inNewPage<Record<string, unknown>>(`
        const page = Document.parseHTMLUnsafe(${JSON.stringify(`<!doctype html><body>${markup}`)});
        const form = document.adoptNode(page.querySelector('form'));
        document.body.append(form);
        const [picker, palette, playback] = form.children;
        const part = (host, name) => host.shadowRoot.querySelector('[part="' + name + '"]');
        part(picker, 'month-select').value = '8';
        part(palette, 'input').value = 'billing';
        part(playback, 'slider').value = '7';
        part(playback, 'rate').value = '2';
        await load('hydration.ts');
        await Promise.all(['date-picker', 'command-palette', 'sequence-playback'].map((name) => load('components/lr-' + name + '.ts')));
        for (const host of form.children) await settle(host);
        return {
          month: part(picker, 'month-select').value,
          query: [palette.query, part(palette, 'input').value],
          playback: [playback.currentIndex, playback.playbackRate, part(playback, 'rate').value],
        };
      `, { blocked });
      expect(result).to.deep.equal({ month: '8', query: ['billing', 'billing'], playback: [6, 2, '2'] });
    });
  }
});

describe('the module that keeps edits', () => {
  const loaded = `performance.getEntriesByType('resource').some(({ name }) => name.includes('${EDITS}'))`;

  it('is not requested by a client-rendered page', async () => {
    expect(await inNewPage<boolean>(`
      await load('components/lr-pagination.ts');
      const host = document.createElement('lr-pagination');
      document.body.append(host);
      await settle(host);
      return ${loaded};
    `)).to.equal(false);
  });

  it('is requested with the definition on a hydrating page, before any element connects', async () => {
    expect(await inNewPage<boolean>(`
      await load('hydration.ts');
      await load('components/lr-pagination.ts');
      for (let turn = 0; turn < 40 && !${loaded}; turn += 1) await new Promise((resolve) => setTimeout(resolve, 50));
      return ${loaded};
    `)).to.equal(true);
  });
});

describe('masked text entered before the first component of a page hydrates', () => {
  const masked = html`<form>
    <lr-input name="typed" label="Typed" mask="999-999" value="123456"></lr-input>
    <lr-input name="cleared" label="Cleared" mask="999-999" value="123456"></lr-input>
    <lr-input name="untouched" label="Untouched" mask="999-999" value="123456"></lr-input>
  </form>`;
  for (const blocked of [[], ['components/forms/input/input-staged-keypad-runtime'], [EDITS], [HYDRATION]]) {
    it(`is kept without ${blocked[0]?.split('/').at(-1) ?? 'a missing module'}`, async () => {
      const markup = await servedMarkup(masked);
      const result = await inNewPage<Record<string, unknown>>(`
        const page = Document.parseHTMLUnsafe(${JSON.stringify(`<!doctype html><body>${markup}`)});
        const form = document.adoptNode(page.querySelector('form'));
        document.body.append(form);
        const native = (field) => field.shadowRoot.querySelector('input');
        native(form.children[0]).value = '654321';
        native(form.children[1]).value = '';
        await load('hydration.ts');
        await load('components/lr-input.ts');
        for (const field of form.children) await settle(field);
        return {
          submitted: Object.fromEntries(new FormData(form)),
          shown: [...form.children].map((field) => native(field).value.replace('-', '')),
        };
      `, { blocked });
      expect(result).to.deep.equal({
        submitted: { typed: '654321', cleared: '', untouched: '123456' },
        shown: ['654321', '', '123456'],
      });
    });
  }
});

describe('masked text that starts like a literal of the mask, entered before the first component hydrates', () => {
  const masked = html`<form>
    <lr-input name="letters" label="Letters" mask="ID-aaa"></lr-input>
    <lr-input name="digits" label="Digits" mask="1999"></lr-input>
    <lr-input name="edited" label="Edited" mask="1999" value="456"></lr-input>
  </form>`;
  for (const blocked of [[], ['components/forms/input/input-staged-keypad-runtime'], [EDITS]]) {
    it(`is submitted as typed without ${blocked[0]?.split('/').at(-1) ?? 'a missing module'}`, async () => {
      const served = await ssrStaticDocument(masked);
      const markup = served.body.getHTML({
        serializableShadowRoots: true,
        shadowRoots: [...served.querySelectorAll('*')].flatMap((node) => node.shadowRoot ?? []),
      });
      const result = await inNewPage<Record<string, unknown>[]>(`
        const page = Document.parseHTMLUnsafe(${JSON.stringify(`<!doctype html><body>${markup}`)});
        const form = document.adoptNode(page.querySelector('form'));
        document.body.append(form);
        const native = (field) => field.shadowRoot.querySelector('input');
        ['IDx', '112', '123'].forEach((text, index) => { native(form.children[index]).value = text; });
        await load('hydration.ts');
        await load('components/lr-input.ts');
        for (const field of form.children) await settle(field);
        const hydrated = Object.fromEntries(new FormData(form));
        for (const field of form.children) {
          native(field).dispatchEvent(new Event('change', { bubbles: true }));
          native(field).dispatchEvent(new FocusEvent('blur'));
          await settle(field);
        }
        return [hydrated, Object.fromEntries(new FormData(form))];
      `, { blocked });
      const typed = { letters: 'IDx', digits: '112', edited: '123' };
      expect(result).to.deep.equal([typed, typed]);
    });
  }
});
