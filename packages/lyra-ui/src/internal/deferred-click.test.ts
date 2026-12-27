import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { COMPONENTS, createSample, settled, type SampleComponent } from '../../test/component-samples.js';
import type { LyraButton } from '../components/lr-button.js';
import type { LyraCheckbox } from '../components/lr-checkbox.js';
import { confirm } from '../components/overlays/dialog/confirm.js';
import { deferClick } from './deferred-click.js';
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

  // These open a popup, which takes the focus in some of them.
  const popups = ['lr-color-picker', 'lr-combobox', 'lr-help', 'lr-locale-picker', 'lr-model-select', 'lr-period-picker', 'lr-select',
    'lr-tree-select', 'lr-voice-picker'];
  // The click() of the others moves the focus into the component.
  for (const tag of [...popups, 'lr-chat-composer', 'lr-graph-query-builder', 'lr-otp-input', 'lr-prompt-input', 'lr-rubric-form',
    'lr-search-query-input', 'lr-signature-pad', 'lr-time-input', 'lr-token-input', 'lr-tool-param-form', 'lr-transfer-list']) {
    it(`focuses or opens ${tag} once it renders, unless the focus moved meanwhile`, async () => {
      for (const moved of [false, true]) {
        const box = await fixture<HTMLElement>(html`<div style="inline-size:600px"><button>Other</button></div>`);
        const el = create(tag);
        // These two render a control only for a field.
        if (tag === 'lr-rubric-form') Object.assign(el, { keys: [{ key: 'note', type: 'comment', label: 'Note' }] });
        if (tag === 'lr-tool-param-form') Object.assign(el, { schema: { type: 'object', properties: { size: { type: 'integer' } } } });
        box.append(el);
        el.click();
        // In the same task, before the first render.
        if (moved) box.querySelector('button')!.focus();
        await settled(el);
        await nextFrame();
        if (moved || !popups.includes(tag)) expect(document.activeElement?.localName, `moved: ${moved}`).to.equal(moved ? 'button' : tag);
        if (popups.includes(tag)) expect(Reflect.get(el, 'open'), `open, moved: ${moved}`).to.equal(!moved);
        el.remove();
      }
    });
  }

  it('only replays the clicks since focus moved to another field', async () => {
    for (const moved of [false, true]) {
      const box = await fixture<HTMLElement>(html`<div><label>Other<input></label></div>`);
      const select = create('lr-select');
      let clicks = 0;
      select.addEventListener('click', () => { clicks += 1; });
      box.append(select);
      select.click();
      if (moved) box.querySelector('label')!.click();
      select.click();
      await settled(select);
      await nextFrame();
      expect(clicks, `moved: ${moved}`).to.equal(moved ? 1 : 2);
      expect(Reflect.get(select, 'open'), `moved: ${moved}`).to.equal(moved);
      select.remove();
    }
  });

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

  /** Runs `act` on a new `tag` inside `box`, and counts the calls that get past `deferClick()`. */
  async function replays(tag: string, box: HTMLElement, act: (el: any) => void): Promise<number> {
    const el = create(tag) as any;
    let dispatched = 0;
    // Each of these forwards to the control in its shadow root or focuses it.
    for (const type of ['click', 'focusin']) el.addEventListener(type, () => { dispatched += 1; });
    box.append(el);
    expect(el.hasUpdated, 'acts before the first render').to.equal(false);
    act(el);
    await settled(el);
    await nextFrame();
    el.shadowRoot?.activeElement?.blur?.();
    return dispatched;
  }

  for (const [name, expected, act] of [
    ['is removed and inserted again', 0, (button, box) => { button.click(); button.remove(); box.append(button); }],
    ['is clicked again after its return', 1, (button, box) => { button.click(); button.click(); button.remove(); box.append(button); button.click(); }],
    ['moves to another parent', 0, (button, box) => { button.click(); box.appendChild(document.createElement('p')).append(button); }],
    ['returns twice', 1, (button, box) => { for (let turn = 0; turn < 3; turn += 1) { button.remove(); box.append(button); button.click(); } }],
  ] as [string, number, (button: HTMLElement, box: HTMLElement) => void][]) {
    it(`counts only the calls of the current connection when an lr-button ${name}`, async () => {
      const box = await fixture<HTMLElement>(html`<div></div>`);
      expect(await replays('lr-button', box, (button) => act(button, box))).to.equal(expected);
    });
  }

  it('drops the remaining calls when a listener moves the button', async () => {
    const box = await fixture<HTMLElement>(html`<div></div>`);
    let clicks = 0;
    await replays('lr-button', box, (button) => {
      button.addEventListener('click', () => { clicks += 1; button.remove(); box.append(button); });
      button.click();
      button.click();
    });
    expect(clicks).to.equal(1);
  });

  for (const [tag, bar] of [
    ['lr-time-zone-picker', 'fieldset'], ['lr-signature-pad', 'fieldset'], ['lr-graph-query-builder', 'fieldset'],
    ['lr-export-button', 'loading'], ['lr-zoomable-frame', 'withoutInteraction'],
  ] as const) {
    it(`ignores a call on ${tag} that ${bar} bars, also when it ends before the first render`, async () => {
      const box = await fixture<HTMLFieldSetElement>(html`<fieldset style="inline-size:600px"></fieldset>`);
      let calls = 0;
      await replays(tag, box, (el) => {
        const target = bar === 'fieldset' ? box : el;
        const property = bar === 'fieldset' ? 'disabled' : bar;
        target[property] = true;
        el.click();
        target[property] = false;
        // Only a replay calls it from here on.
        const click = el.click;
        el.click = () => { calls += 1; click.call(el); };
      });
      expect(calls).to.equal(0);
    });
  }

  it('reports the error of a throwing click() and still makes the next call', async () => {
    const box = await fixture<HTMLElement>(html`<div></div>`);
    const original = window.reportError;
    const reported: unknown[] = [];
    const rejected: unknown[] = [];
    const onRejection = (event: PromiseRejectionEvent): void => { event.preventDefault(); rejected.push(event.reason); };
    window.addEventListener('unhandledrejection', onRejection);
    window.reportError = (error) => { reported.push(error); };
    let calls = 0;
    try {
      await replays('lr-button', box, (button) => {
        button.click();
        button.click();
        button.click = () => { calls += 1; if (calls === 1) throw new Error('first'); };
      });
    } finally {
      window.reportError = original;
      window.removeEventListener('unhandledrejection', onRejection);
    }
    expect(reported.map(String)).to.deep.equal(['Error: first']);
    expect(rejected).to.deep.equal([]);
    expect(calls).to.equal(2);
  });

  const group = (names: string[]): HTMLElement & { active: string } => {
    const el = document.createElement('lr-tab-group') as HTMLElement & { active: string };
    for (const name of names) el.append(Object.assign(document.createElement('lr-tab'), { panel: name, textContent: name }));
    for (const name of names) el.append(Object.assign(document.createElement('lr-tab-panel'), { name, textContent: name }));
    return el;
  };
  for (const [name, expected, act] of [
    ['in a new group', 'b', (tab) => tab.click()],
    ['that is disabled', 'a', (tab) => { (tab as HTMLElement & { disabled: boolean }).disabled = true; tab.click(); }],
    ['whose group is removed and inserted again', 'a', (tab, box) => { const el = tab.parentElement!; tab.click(); el.remove(); box.append(el); }],
  ] as [string, string, (tab: HTMLElement, box: HTMLElement) => void][]) {
    it(`selects ${expected} after a call on an lr-tab ${name}`, async () => {
      const box = await fixture<HTMLElement>(html`<div></div>`);
      const el = group(['a', 'b']);
      box.append(el);
      act(el.children[1] as HTMLElement, box);
      await settled(el as unknown as SampleComponent);
      await nextFrame();
      expect(el.active).to.equal(expected);
    });
  }

  it('selects an lr-tab that is added to a rendered group and clicked at once', async () => {
    const box = await fixture<HTMLElement>(html`<div></div>`);
    const el = group(['a']);
    box.append(el);
    await settled(el as unknown as SampleComponent);
    const tab = Object.assign(document.createElement('lr-tab'), { panel: 'b', textContent: 'b' });
    el.append(tab, Object.assign(document.createElement('lr-tab-panel'), { name: 'b' }));
    tab.click();
    await waitUntil(() => el.active === 'b', 'the new tab is selected');
  });

  for (const moment of ['before', 'after'] as const) {
    it(`sends no click event from a disabled lr-tab ${moment} the first render`, async () => {
      const box = await fixture<HTMLElement>(html`<div></div>`);
      const el = group(['a', 'b']);
      const tab = Object.assign(el.querySelectorAll('lr-tab')[1]!, { disabled: true });
      let clicks = 0;
      tab.addEventListener('click', () => { clicks += 1; });
      box.append(el);
      if (moment === 'before') tab.click();
      await settled(el as unknown as SampleComponent);
      if (moment === 'after') tab.click();
      await settled(el as unknown as SampleComponent);
      expect([clicks, el.active]).to.deep.equal([0, 'a']);
    });
  }

  it('forgets the calls whose render fails, and keeps those made since', async () => {
    const box = await fixture<HTMLElement>(html`<div><lr-button>Save</lr-button></div>`);
    const button = box.querySelector<LyraButton>('lr-button')!;
    await button.updateComplete;
    const counts = { added: 0, removed: 0, clicks: 0 };
    const { addController, removeController } = button;
    button.addController = (controller) => { counts.added += 1; addController.call(button, controller); };
    button.removeController = (controller) => { counts.removed += 1; removeController.call(button, controller); };
    button.addEventListener('click', () => { counts.clicks += 1; });
    const owner = () => {
      let settle!: { resolve(): void; reject(error: Error): void };
      const updateComplete = new Promise<boolean>((resolve, reject) => { settle = { resolve: () => resolve(true), reject }; });
      return { hasUpdated: false, updateComplete, ...settle };
    };
    const failing = owner();
    const next = owner();
    deferClick(button, failing);
    button.remove();
    box.append(button);
    deferClick(button, next);
    failing.reject(new Error('not loaded'));
    await nextFrame();
    expect(counts).to.deep.equal({ added: 2, removed: 1, clicks: 0 });
    deferClick(button, next);
    next.hasUpdated = true;
    next.resolve();
    await nextFrame();
    expect(counts).to.deep.equal({ added: 2, removed: 2, clicks: 2 });
  });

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
