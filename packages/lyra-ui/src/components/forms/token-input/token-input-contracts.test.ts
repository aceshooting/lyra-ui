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
});
