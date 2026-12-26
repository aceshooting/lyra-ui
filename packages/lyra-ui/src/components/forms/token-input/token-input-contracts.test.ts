import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-token-input.js';
import type { LyraTokenInput } from '../../lr-token-input.js';

describe('lr-token-input draft commit, clear reentrancy, and reflected attrs', () => {
  it('clears inputValue before emitting lr-change on commit and preserves listener writes to inputValue', async () => {
    const el = await fixture<LyraTokenInput>(html`<lr-token-input label="Tags"></lr-token-input>`);
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('#input')!;

    let seenDuringChange = 'unobserved';
    el.addEventListener('lr-change', () => {
      seenDuringChange = el.inputValue;
      el.inputValue = 'preset';
    });

    input.value = 'alpha';
    input.dispatchEvent(new InputEvent('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await el.updateComplete;

    expect(seenDuringChange).to.equal('');
    expect(el.value).to.deep.equal(['alpha']);
    expect(el.inputValue).to.equal('preset');
    expect(input.value).to.equal('preset');
  });

  it('aborts clearTokens mid-loop when an lr-token-remove-request listener disables or mutates value', async () => {
    const el = await fixture<LyraTokenInput>(html`
      <lr-token-input label="Tags" with-clear .value=${['a', 'b', 'c']}></lr-token-input>
    `);
    await el.updateComplete;

    const requested: string[] = [];
    el.addEventListener('lr-token-remove-request', (event) => {
      requested.push(event.detail.value);
      el.disabled = true;
    });

    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
    clearBtn.click();
    await el.updateComplete;

    expect(requested).to.deep.equal(['a']);
    expect(el.value).to.deep.equal(['a', 'b', 'c']);
  });

  it('skips lr-clear and avoids focusing draft input when a change listener disables the fieldset', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`
      <fieldset>
        <lr-token-input label="Tags" with-clear .value=${['a']}></lr-token-input>
      </fieldset>
    `);
    const el = fieldset.querySelector<LyraTokenInput>('lr-token-input')!;
    await el.updateComplete;

    let clearEvents = 0;
    el.addEventListener('change', () => {
      fieldset.disabled = true;
    });
    el.addEventListener('lr-clear', () => {
      clearEvents++;
    });

    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
    clearBtn.focus();
    clearBtn.click();

    expect(clearEvents).to.equal(0);
    expect(el.shadowRoot!.activeElement?.id === 'input').to.equal(false);
  });

  it('restores defaults on attribute removal and normalizes invalid reflected closed-set attributes', async () => {
    const el = await fixture<LyraTokenInput>(html`
      <lr-token-input
        label="Tags"
        size="bogus"
        appearance="bogus"
        label-display="bogus"
        label-placement="bogus"
      ></lr-token-input>
    `);
    await el.updateComplete;
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');
    expect(el.appearance).to.equal('outlined');
    expect(el.getAttribute('appearance')).to.equal('outlined');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.getAttribute('label-display')).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
    expect(el.getAttribute('label-placement')).to.equal('top');

    el.size = 'l';
    el.appearance = 'filled';
    el.labelDisplay = 'hidden';
    el.labelPlacement = 'start';
    await el.updateComplete;
    el.removeAttribute('size');
    el.removeAttribute('appearance');
    el.removeAttribute('label-display');
    el.removeAttribute('label-placement');
    await el.updateComplete;
    expect(el.size).to.equal('m');
    expect(el.appearance).to.equal('outlined');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
  });

  it('commits or aborts inline edits when paging visible token windows and handles pointerdown and disabled buttons', async () => {
    const el = await fixture<LyraTokenInput>(html`
      <lr-token-input
        label="Tags"
        editable
        max-tokens-visible="3"
        .value=${['t0', 't1', 't2', 't3', 't4', 't5']}
      ></lr-token-input>
    `);
    await el.updateComplete;

    const prevBtn = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="previous-page"]')!;
    const nextBtn = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-page"]')!;

    // Pointerdown when not editing is not prevented, and clicking an aria-disabled previous button is a no-op.
    const idleDown = new PointerEvent('pointerdown', { bubbles: true, cancelable: true });
    nextBtn().dispatchEvent(idleDown);
    expect(idleDown.defaultPrevented).to.equal(false);
    prevBtn().click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part~="token-label"]')!.textContent?.trim()).to.equal('t0');

    // Open inline editor on t0, edit it, then pointerdown + click next-page to commit, advance page, and focus button.
    el.shadowRoot!.querySelector<HTMLElement>('[part~="token-label"]')!.click();
    await el.updateComplete;
    const editor = el.shadowRoot!.querySelector<HTMLInputElement>('[part="token-editor"]')!;
    editor.value = 't0-edited';
    editor.dispatchEvent(new InputEvent('input', { bubbles: true }));
    const editDown = new PointerEvent('pointerdown', { bubbles: true, cancelable: true });
    nextBtn().dispatchEvent(editDown);
    expect(editDown.defaultPrevented).to.equal(true);
    nextBtn().click();
    await el.updateComplete;
    expect(el.value[0]).to.equal('t0-edited');
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part~="token-label"]')!.textContent?.trim()).to.equal('t3');
    expect(el.shadowRoot!.activeElement === nextBtn()).to.equal(true);

    // Vetoing lr-token-edit-request during previous-page click keeps the editor open and blocks paging.
    el.shadowRoot!.querySelector<HTMLElement>('[part~="token-label"]')!.click();
    await el.updateComplete;
    const editor2 = el.shadowRoot!.querySelector<HTMLInputElement>('[part="token-editor"]')!;
    editor2.value = 't3-vetoed';
    editor2.dispatchEvent(new InputEvent('input', { bubbles: true }));
    el.addEventListener('lr-token-edit-request', (event) => { event.preventDefault(); }, { once: true });
    prevBtn().click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="token-editor"]') !== null).to.equal(true);
    expect(el.value[3]).to.equal('t3');
  });

  it('defers pre-render focus, ignores pre-render setRangeText, isolates slotted token-part nodes, and repairs focus on controlled shrink', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const pre = document.createElement('lr-token-input') as LyraTokenInput;
    pre.setRangeText('ignored-before-render');
    host.append(pre);
    pre.focus();
    await pre.updateComplete;
    expect(pre.shadowRoot!.activeElement?.id).to.equal('input');
    expect(pre.inputValue).to.equal('');

    // Slotted element carrying part="token" is not tracked in tokenIndices and must be ignored cleanly.
    const slotted = await fixture<LyraTokenInput>(html`
      <lr-token-input label="Tags" .value=${['a', 'b']}>
        <span slot="start" part="token" tabindex="0">prefix</span>
      </lr-token-input>
    `);
    await slotted.updateComplete;
    const prefix = slotted.querySelector<HTMLElement>('[slot="start"]')!;
    prefix.click();
    prefix.focus();
    slotted.value = ['a'];
    await slotted.updateComplete;
    expect(slotted.value).to.deep.equal(['a']);

    // Controlled value shrink while a removed token's remove button has focus repairs focus to the surviving remove button.
    slotted.value = ['first', 'second'];
    await slotted.updateComplete;
    const removes = slotted.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="remove"]');
    removes[1]!.focus();
    expect(slotted.shadowRoot!.activeElement === removes[1]).to.equal(true);
    slotted.value = ['first'];
    await slotted.updateComplete;
    const survivingRemove = slotted.shadowRoot!.querySelector<HTMLButtonElement>('[part~="remove"]')!;
    expect(slotted.shadowRoot!.activeElement === survivingRemove).to.equal(true);
  });
});
