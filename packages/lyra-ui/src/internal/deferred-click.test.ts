import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { COMPONENTS, createSample, settled, type SampleComponent } from '../../test/component-samples.js';
import type { LyraButton } from '../components/lr-button.js';
import type { LyraCheckbox } from '../components/lr-checkbox.js';
import { confirm } from '../components/overlays/dialog/confirm.js';
import { ROOT_BARREL_TAGS } from './root-registration-allowlist.js';

/** Opening a file chooser needs a user gesture, and its outcome cannot be observed from the page.
 *  lr-tree-item selects itself without its row, so before the first render there is no click event. */
const excluded = new Set(['lr-file-input', 'lr-attachment-trigger', 'lr-tree-item']);

const overridesClick = (tag: string): boolean =>
  (customElements.get(tag)!.prototype as HTMLElement).click !== HTMLElement.prototype.click;

const create = (tag: string): SampleComponent =>
  tag in COMPONENTS ? createSample(tag) : document.createElement(tag) as SampleComponent;

/** Events that report when an animation or a device request has ended, which may be after the test. */
const late = /^lr-(after-|record-error)/;

/** Every event that reaches the host or that the host dispatches, in alphabetical order. */
async function eventsOf(tag: string, clicked: 'before' | 'after' | 'never'): Promise<string[]> {
  const box = await fixture<HTMLElement>(html`<div style="inline-size:600px"></div>`);
  const el = create(tag);
  const seen: string[] = [];
  const dispatch = el.dispatchEvent.bind(el);
  el.dispatchEvent = (event) => { if (event.type.startsWith('lr-') && !late.test(event.type)) seen.push(event.type); return dispatch(event); };
  for (const type of ['click', 'change', 'input']) el.addEventListener(type, () => seen.push(type));
  box.append(el);
  if (clicked === 'before') el.click();
  await settled(el);
  if (clicked === 'after') el.click();
  await settled(el);
  await nextFrame();
  if (Reflect.get(el, 'open') === true) seen.push('is open');
  el.remove();
  return seen.sort();
}

describe('click() before the first render', () => {
  const tags = ROOT_BARREL_TAGS.filter((tag) => overridesClick(tag) && !excluded.has(tag));

  it('covers the components that forward click()', () => {
    expect(tags.length).to.be.greaterThan(70);
  });

  for (const tag of tags) {
    it(`does in ${tag} what a click after it does`, async () => {
      expect(await eventsOf(tag, 'before')).to.deep.equal(await eventsOf(tag, 'after'));
    });
  }

  for (const tag of ['lr-button', 'lr-icon-button']) {
    it(`reaches ${tag} listeners once for each call`, async () => {
      const box = await fixture<HTMLElement>(html`<div></div>`);
      const button = document.createElement(tag) as LyraButton;
      let clicks = 0;
      button.addEventListener('click', () => { clicks += 1; });
      box.append(button);
      button.click();
      button.click();
      await button.updateComplete;
      expect(clicks).to.equal(2);
      await settled(button);
      expect(clicks).to.equal(2);
    });

    for (const [name, change] of [
      ['disabled at the call', (button: LyraButton) => { button.disabled = true; button.click(); button.disabled = false; }],
      ['disabled before it renders', (button: LyraButton) => { button.click(); button.disabled = true; }],
      ['removed before it renders', (button: LyraButton) => { button.click(); button.remove(); }],
    ] as const) {
      it(`does nothing on an ${tag} that is ${name}`, async () => {
        const box = await fixture<HTMLElement>(html`<div></div>`);
        const button = document.createElement(tag) as LyraButton;
        let clicks = 0;
        button.addEventListener('click', () => { clicks += 1; });
        box.append(button);
        change(button);
        await settled(button);
        expect(clicks).to.equal(0);
      });
    }
  }

  it('submits the form of an lr-button once', async () => {
    const form = await fixture<HTMLFormElement>(html`<form></form>`);
    let submits = 0;
    form.addEventListener('submit', (event) => { event.preventDefault(); submits += 1; });
    const button = Object.assign(document.createElement('lr-button'), { type: 'submit' as const });
    form.append(button);
    button.click();
    await settled(button);
    expect(submits).to.equal(1);
  });

  it('checks an lr-checkbox, and two calls uncheck it again', async () => {
    for (const calls of [1, 2]) {
      const box = await fixture<HTMLElement>(html`<div></div>`);
      const checkbox = document.createElement('lr-checkbox') as LyraCheckbox;
      let changes = 0;
      checkbox.addEventListener('change', () => { changes += 1; });
      box.append(checkbox);
      for (let call = 0; call < calls; call += 1) checkbox.click();
      await settled(checkbox);
      expect([checkbox.checked, changes]).to.deep.equal([calls === 1, calls]);
    }
  });

  for (const action of ['confirm', 'cancel']) {
    it(`answers confirm() when ${action} is clicked as soon as it is in the page`, async () => {
      let rendered: boolean | undefined;
      const observer = new MutationObserver(() => {
        const button = document.querySelector<LyraButton>(`[data-lr-confirm-action="${action}"]`);
        if (!button || rendered !== undefined) return;
        rendered = button.hasUpdated;
        button.click();
      });
      observer.observe(document.body, { childList: true });
      try {
        expect(await confirm({ title: 'Continue?' })).to.equal(action === 'confirm');
      } finally {
        observer.disconnect();
      }
      expect(rendered, 'clicked before the first render').to.equal(false);
      await waitUntil(() => !document.querySelector('lr-dialog'), 'the dialog is removed');
    });
  }
});
