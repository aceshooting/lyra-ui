import { expect, fixture, html } from '@open-wc/testing';
import type { LyraTokenInput } from './token-input.class.js';
import '../../lr-token-input.js';

const all = (el: LyraTokenInput, part: string) => [...el.shadowRoot!.querySelectorAll<HTMLElement>(`[part~="${part}"]`)];
const editor = (el: LyraTokenInput) => el.shadowRoot!.querySelector<HTMLInputElement>('[part="token-editor"]');
const mount = () => fixture<LyraTokenInput>(html`<lr-token-input label="Tags" editable clearable .value=${['one', 'two', 'three']}></lr-token-input>`);
async function edit(el: LyraTokenInput, text: string) {
  all(el, 'token-label')[0]!.click();
  await el.updateComplete;
  editor(el)!.value = text;
  editor(el)!.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
}

describe('lr-token-input listener changes', () => {
  for (const change of ['disabled', 'readonly', 'removed'] as const) {
    it(`keeps every token when a remove listener leaves the field ${change}`, async () => {
      for (const action of ['remove', 'clear-button']) {
        const el = await mount();
        let changes = 0;
        el.addEventListener('lr-change', () => { changes += 1; });
        el.addEventListener('lr-token-remove-request', () => {
          if (change === 'removed') el.remove();
          else el[change] = true;
        });
        all(el, action)[0]!.click();
        expect([el.value, changes], action).to.deep.equal([['one', 'two', 'three'], 0]);
      }
    });
  }

  it('keeps a vetoed edit open instead of starting another one', async () => {
    const el = await mount();
    el.addEventListener('lr-token-edit-request', event => event.preventDefault(), { once: true });
    await edit(el, 'uno');
    all(el, 'token-label').find(label => label.textContent!.includes('two'))!.click();
    await el.updateComplete;
    expect([editor(el)!.value, el.value[0]]).to.deep.equal(['uno', 'one']);
  });

  it('commits a draft on blur even when its change listener removes the field', async () => {
    const el = await mount();
    const blurs: string[] = [];
    el.addEventListener('blur', () => { blurs.push('blur'); });
    el.addEventListener('lr-change', () => { el.remove(); });
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    input.value = 'four';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    input.dispatchEvent(new FocusEvent('blur'));
    expect([el.value.at(-1), el.isConnected, blurs]).to.deep.equal(['four', false, []]);
  });

  it('stays usable when paging commits an edit whose listener empties the field', async () => {
    const el = await mount();
    el.maxTokensVisible = 2;
    await el.updateComplete;
    await edit(el, 'uno');
    el.addEventListener('lr-token-edit-request', () => { el.value = []; });
    all(el, 'next-page')[0]!.click();
    await el.updateComplete;
    expect([el.value, all(el, 'token').length]).to.deep.equal([[], 0]);
    el.value = ['four'];
    await el.updateComplete;
    expect(all(el, 'token').length).to.equal(1);
  });

  it('clears a custom error given a nullish message', async () => {
    const el = await mount();
    el.setCustomValidity('Taken');
    expect([el.checkValidity(), el.validationMessage]).to.deep.equal([false, 'Taken']);
    el.setCustomValidity(undefined as unknown as string);
    expect([el.checkValidity(), el.validationMessage]).to.deep.equal([true, '']);
  });
});
