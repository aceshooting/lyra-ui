import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { setReducedMotion } from '../../test/wtr-media.js';
import '../components/lr-document-viewer.js';
import '../components/lr-responsive-panel.js';
import '../components/lr-widget.js';

type Surface = HTMLElement & { open: boolean; fullscreen: boolean; updateComplete: Promise<boolean>; close(): void };

interface Case {
  template: TemplateResult;
  event: string;
  state: 'open' | 'fullscreen';
  close(el: Surface): void;
  /** When the opener cannot take the focus: during the first close, or until just after the last one. */
  disabled: 'never' | 'first' | 'last';
}

const cases: Record<string, Case> = {
  'an inline lr-responsive-panel': {
    template: html`<lr-responsive-panel mode="inline" label="Filters"><button>Inside</button></lr-responsive-panel>`,
    event: 'lr-close', state: 'open', close: (el) => el.close(), disabled: 'never',
  },
  'an overlay lr-responsive-panel': {
    template: html`<lr-responsive-panel mode="overlay" label="Filters"><button>Inside</button></lr-responsive-panel>`,
    event: 'lr-close', state: 'open', close: (el) => el.close(), disabled: 'last',
  },
  'a fullscreen lr-widget': {
    template: html`<lr-widget label="Revenue" expandable><button>Inside</button></lr-widget>`,
    event: 'lr-fullscreen-change', state: 'fullscreen', disabled: 'last',
    close: (el) => el.shadowRoot!.querySelector<HTMLElement>('[part="fullscreen-button"]')!.click(),
  },
  'an lr-document-viewer': {
    template: html`<lr-document-viewer name="notes.bin"></lr-document-viewer>`,
    event: 'lr-close', state: 'open', disabled: 'first',
    close: (el) => { void el.shadowRoot!.querySelector<HTMLElement & { close(): Promise<void> }>('lr-dialog')!.close(); },
  },
};

afterEach(() => setReducedMotion('no-preference'));

for (const [name, { template, event, state, close, disabled }] of Object.entries(cases)) {
  it(`${name} reopened by a listener of its own close still returns focus to its opener`, async () => {
    await setReducedMotion('reduce');
    const page = await fixture<HTMLElement>(html`<div><button>Open</button>${template}</div>`);
    const opener = page.querySelector('button')!;
    const el = page.lastElementChild as Surface;
    const inside = (): boolean => el.contains(document.activeElement);
    await focusByKeyboard(opener);
    el[state] = true;
    await el.updateComplete;
    if (disabled === 'never') await focusByKeyboard(el.querySelector('button')!);
    await waitUntil(inside, 'focus is inside');

    let closes = 0;
    el.addEventListener(event, () => {
      if (el[state]) return;
      closes += 1;
      if (closes === 1) el[state] = true;
      else void el.updateComplete.then(() => { opener.disabled = false; });
    });
    opener.disabled = disabled === 'first';
    close(el);
    await waitUntil(() => closes === 1 && el[state], 'reopened');
    await el.updateComplete;
    await waitUntil(inside, 'focus is inside again');

    opener.disabled = disabled === 'last';
    close(el);
    await waitUntil(() => closes === 2, 'closed');
    await waitUntil(() => document.activeElement === opener, 'focus is back on the opener');
    expect(el[state]).to.equal(false);
  });
}

for (const [name, { template, state, close, disabled }] of Object.entries(cases)) {
  it(`${name} opened and closed in one task forgets the control that had the focus`, async () => {
    await setReducedMotion('reduce');
    const page = await fixture<HTMLElement>(html`<div><button>Unrelated</button>${template}</div>`);
    const unrelated = page.querySelector('button')!;
    const el = page.lastElementChild as Surface;
    await focusByKeyboard(unrelated);
    el[state] = true;
    el[state] = false;
    await el.updateComplete;
    unrelated.blur();
    el[state] = true;
    await el.updateComplete;
    if (disabled === 'never') await focusByKeyboard(el.querySelector('button')!);
    await waitUntil(() => el.contains(document.activeElement), 'focus is inside');
    close(el);
    await waitUntil(() => !el[state], 'closed');
    await el.updateComplete;
    // The focus return of a close ends within a frame after the update.
    for (let frame = 0; frame < 4; frame += 1) await nextFrame();
    expect(document.activeElement === unrelated).to.equal(false);
  });
}
