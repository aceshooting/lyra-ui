import { expect, fixture } from '@open-wc/testing';
import '../components/lr-chat-composer.js';
import '../components/lr-code-editor.js';
import '../components/lr-input.js';
import '../components/lr-markdown-editor.js';
import '../components/lr-number-input.js';
import '../components/lr-textarea.js';

// Text a password manager, an extension or a composition put into the native control without an
// `input` event yet: the host does not know it, and only a newer host value may replace it.
const controls = ['lr-input', 'lr-number-input', 'lr-textarea', 'lr-code-editor', 'lr-chat-composer', 'lr-markdown-editor'] as const;
type Control = HTMLElementTagNameMap[(typeof controls)[number]];
type Native = HTMLInputElement | HTMLTextAreaElement;

async function mount(tag: string, attributes = ''): Promise<{ form: HTMLFormElement; el: Control; native: Native }> {
  const form = await fixture<HTMLFormElement>(`<form><${tag} ${attributes}></${tag}></form>`);
  const el = form.firstElementChild as Control;
  await el.updateComplete;
  return { form, el, native: el.shadowRoot!.querySelector<Native>('textarea, input:not([type="hidden"])')! };
}

for (const tag of controls) {
  describe(`${tag} native text the host has not seen`, () => {
    it('survives a validity check, which still judges the host value', async () => {
      const { el, native } = await mount(tag, 'required');
      native.value = '12345';
      expect(el.checkValidity()).to.equal(false);
      expect(el.validity.valueMissing).to.equal(true);
      el.setCustomValidity('Wrong');
      el.setCustomValidity('');
      expect(el.validity.valueMissing).to.equal(true);
      expect(native.value).to.equal('12345');
    });

    it('survives a validity check of an optional control', async () => {
      const { el, native } = await mount(tag, 'value="7"');
      native.value = '12345';
      expect(el.checkValidity()).to.equal(true);
      native.value = '';
      expect(el.checkValidity(), 'emptied natively').to.equal(true);
      expect([el.value, native.value]).to.deep.equal(['7', '']);
    });

    it('yields to a newer host value and to a form reset', async () => {
      const { form, el, native } = await mount(tag, 'value="7"');
      native.value = '12345';
      el.value = '8';
      await el.updateComplete;
      expect(native.value, 'newer value').to.equal('8');
      el.value = '7';
      await el.updateComplete;
      native.value = '12345';
      form.reset();
      await el.updateComplete;
      expect([el.value, native.value], 'reset').to.deep.equal(['7', '7']);
    });

    if (tag !== 'lr-number-input') {
      it('is what a range edit works on, unless a newer host value is waiting', async () => {
        const { el, native } = await mount(tag);
        native.value = '12345';
        el.setRangeText('X', 0, 1);
        expect([el.value, native.value]).to.deep.equal(['X2345', 'X2345']);
        for (const readonly of [false, true]) {
          (el as Control & { readonly: boolean }).readonly = readonly;
          await el.updateComplete;
          el.value = 'hello';
          el.setRangeText('J', 0, 1);
          expect([el.value, native.value], `same task, readonly ${String(readonly)}`).to.deep.equal(['Jello', 'Jello']);
          el.value = 'world';
          el.setSelectionRange(1, 4);
          expect([el.selectionStart, el.selectionEnd, native.value]).to.deep.equal([1, 4, 'world']);
        }
      });
    }
  });
}

it('lr-textarea select() and setSelectionRange() keep native text the host has not seen', async () => {
  const { el, native } = await mount('lr-textarea');
  native.value = '12345';
  el.setSelectionRange(1, 4);
  expect([el.selectionStart, el.selectionEnd]).to.deep.equal([1, 4]);
  (el as HTMLElementTagNameMap['lr-textarea']).select();
  expect([el.selectionStart, el.selectionEnd, native.value]).to.deep.equal([0, 5, '12345']);
});

it('lr-markdown-editor formats native text the host has not seen', async () => {
  const { el, native } = await mount('lr-markdown-editor');
  native.value = 'word';
  native.setSelectionRange(0, 4);
  expect((el as HTMLElementTagNameMap['lr-markdown-editor']).applyFormat('bold')).to.equal(true);
  expect(el.value).to.equal('**word**');
});
