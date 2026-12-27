import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-button.js';
import { setActionableCheckImportForTest } from './button-external-label.js';
import type { LyraButton } from './button.class.js';

const settle = async () => {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

async function labelled(): Promise<{ label: HTMLLabelElement; button: LyraButton; clicks: () => number }> {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <label for="label-activation-target">Save draft</label>
    <lr-button id="label-activation-target">Go</lr-button>
    <span id="label-activation-other"></span>
  </div>`);
  const button = wrapper.querySelector<LyraButton>('lr-button')!;
  await button.updateComplete;
  // The UA's own label-forwarded click targets the host and carries no activation behavior; the
  // button's label controller then activates the inner control, which is what counts here.
  let count = 0;
  button.addEventListener('click', (event) => { if (event.composedPath()[0] !== button) count += 1; });
  return { label: wrapper.querySelector('label')!, button, clicks: () => count };
}

describe('lr-button external label activation', () => {
  it('activates the button once from an associated label click', async () => {
    const { label, clicks } = await labelled();
    label.click();
    await settle();
    expect(clicks()).to.equal(1);
  });

  it('does not activate the button once the label points elsewhere, and drops the stale name', async () => {
    const { label, button, clicks } = await labelled();
    const base = button.shadowRoot!.querySelector('[part~="base"]')!;
    expect(base.getAttribute('aria-label')).to.equal('Save draft');

    label.htmlFor = 'label-activation-other';
    label.click();
    await settle();
    await button.updateComplete;

    expect(clicks()).to.equal(0);
    expect(base.hasAttribute('aria-label')).to.equal(false);
  });

  it('respects a label click whose default action was prevented', async () => {
    const { label, clicks } = await labelled();
    label.addEventListener('click', (event) => event.preventDefault());
    label.click();
    await settle();
    expect(clicks()).to.equal(0);
  });

  it('does not activate a button removed before the queued activation runs', async () => {
    const { label, button, clicks } = await labelled();
    label.click();
    button.remove();
    await settle();
    expect(clicks()).to.equal(0);
  });

  it('ignores clicks on nested native interactive controls, focus stops, and ARIA widgets inside an associated label', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <label for="label-nested-target">
        <span id="plain-text">Plain</span>
        <span id="role-note" role="note">Note</span>
        <span id="neg-tab" tabindex="-1">Neg</span>
        <a id="nested-link" href="#details">Details</a>
        <button id="nested-btn" type="button">Inner</button>
        <input id="nested-input" type="text" />
        <input id="nested-hidden" type="hidden" />
        <span id="nested-tab" tabindex="0">Stop</span>
        <span id="nested-editable" contenteditable="true">Edit</span>
        <span id="nested-role-btn" role="button">Widget</span>
        <audio id="nested-audio" controls></audio>
      </label>
      <lr-button id="label-nested-target">Submit</lr-button>
    </div>`);
    const button = wrapper.querySelector<LyraButton>('lr-button')!;
    await button.updateComplete;
    let count = 0;
    button.addEventListener('click', (event) => {
      if (event.composedPath()[0] !== button) count += 1;
    });
    wrapper.querySelector('#nested-link')!.addEventListener('click', (event) => event.preventDefault());

    // Interactive descendants (native controls, links, tabindex>=0, editing hosts, ARIA widgets, media controls)
    // must own their clicks instead of activating the labelled <lr-button>.
    for (const id of [
      'nested-link',
      'nested-btn',
      'nested-input',
      'nested-tab',
      'nested-editable',
      'nested-role-btn',
      'nested-audio',
    ]) {
      wrapper.querySelector<HTMLElement>(`#${id}`)!.click();
      // The first nested click may still be waiting for the actionability check. A timer alone
      // can run before that import, making a zero count pass before the click has been decided.
      if (id === 'nested-link') await import('./button-extras-runtime.js');
      await settle();
      expect(count, `#${id} must not activate the labelled button`).to.equal(0);
    }

    // Non-actionable descendants (plain span, non-widget ARIA role, tabindex=-1) still activate.
    for (const [id, expected] of [
      ['plain-text', 1],
      ['role-note', 2],
      ['neg-tab', 3],
    ] as const) {
      wrapper.querySelector<HTMLElement>(`#${id}`)!.click();
      await settle();
      expect(count, `#${id} activates the labelled button`).to.equal(expected);
    }
  });
});

it('leaves a nested link its click and still answers plain text when the actionable check cannot load', async () => {
  setActionableCheckImportForTest(() => Promise.reject(new Error('offline')));
  try {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <label for="label-offline-target"><span>Save</span> <a href="#label-help">help</a></label>
      <lr-button id="label-offline-target">Go</lr-button>
    </div>`);
    const button = wrapper.querySelector<LyraButton>('lr-button')!;
    await button.updateComplete;
    let count = 0;
    button.addEventListener('click', (event) => { if (event.composedPath()[0] !== button) count += 1; });
    wrapper.querySelector('a')!.click();
    await settle();
    expect(count).to.equal(0);
    wrapper.querySelector('span')!.click();
    await settle();
    expect(count).to.equal(1);
  } finally {
    setActionableCheckImportForTest();
  }
});

describe('lr-button type normalization', () => {
  it('falls back to a plain button for a non-string type', async () => {
    const button = await fixture<LyraButton>(html`<lr-button type="submit">Go</lr-button>`);
    (button as unknown as { type: unknown }).type = 7;
    expect(button.type).to.equal('button');
  });

  it('treats a submit button outside any form as inert', async () => {
    const button = await fixture<LyraButton>(html`<lr-button type="submit">Go</lr-button>`);
    let submits = 0;
    const onSubmit = () => { submits += 1; };
    document.addEventListener('submit', onSubmit, true);
    try {
      button.click();
      await settle();
    } finally {
      document.removeEventListener('submit', onSubmit, true);
    }
    expect(submits).to.equal(0);
  });
});
