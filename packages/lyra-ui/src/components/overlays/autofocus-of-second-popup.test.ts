import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../lr-color-picker.js';
import '../lr-period-picker.js';
import '../lr-popover.js';
import '../lr-sheet.js';
import type { LyraPopover } from '../lr-popover.js';

type Surface = HTMLElement & { show(): Promise<void> };

const focused = (): string => document.activeElement?.id || document.activeElement!.localName;
/** The groups let both popovers be open at the same time. */
const popover = (id: string) => html`<lr-popover id=${id} group=${id}><button slot="trigger" id="${id}-trigger">Open</button>
  <input id="${id}-input" autofocus></lr-popover>`;
const settle = async (): Promise<void> => { for (let i = 0; i < 4; i += 1) await nextFrame(); };

describe('autofocus of a popup that opens while another overlay moves the focus', () => {
  it('goes to the popover that lr-hide of another one opens', async () => {
    const root = await fixture<HTMLElement>(html`<div>${popover('one')}${popover('two')}</div>`);
    const [one, two] = root.querySelectorAll<LyraPopover>('lr-popover');
    await one!.show();
    await waitUntil(() => focused() === 'one-input');
    one!.addEventListener('lr-hide', () => { void two!.show(); });
    void one!.hide();
    await waitUntil(() => focused() === 'two-input', 'the second popover has the focus');
    await settle();
    expect([one!.open, two!.open, focused()]).to.deep.equal([false, true, 'two-input']);
  });

  it('goes to the popover opened right after a sheet', async () => {
    const root = await fixture<HTMLElement>(html`<div><lr-sheet non-modal label="Sheet"><input id="sheet-input" autofocus></lr-sheet>
      ${popover('two')}</div>`);
    void root.querySelector<Surface>('lr-sheet')!.show();
    void root.querySelector<Surface>('lr-popover')!.show();
    await waitUntil(() => focused() === 'two-input', 'the popover has the focus');
    await settle();
    expect(focused()).to.equal('two-input');
  });

  for (const tag of ['lr-color-picker', 'lr-period-picker'] as const) {
    it(`goes to the ${tag} opened right after a sheet`, async () => {
      const root = await fixture<HTMLElement>(html`<div><lr-sheet non-modal label="Sheet"><input id="sheet-input" autofocus></lr-sheet></div>`);
      const picker = document.createElement(tag);
      picker.setAttribute('aria-label', 'Picker');
      root.append(picker);
      await picker.updateComplete;
      void root.querySelector<Surface>('lr-sheet')!.show();
      picker.shadowRoot!.querySelector<HTMLElement>('[aria-haspopup]')!.click();
      await waitUntil(() => document.activeElement === picker, 'the picker has the focus');
      await settle();
      expect(document.activeElement === picker).to.equal(true);
    });
  }

  it('does not take the focus from a control that the user chose meanwhile', async () => {
    const root = await fixture<HTMLElement>(html`<div>${popover('one')}${popover('two')}<button id="other">Other</button></div>`);
    const [one, two] = root.querySelectorAll<LyraPopover>('lr-popover');
    await one!.show();
    await waitUntil(() => focused() === 'one-input');
    one!.addEventListener('lr-hide', () => { void two!.show(); });
    void one!.hide();
    root.querySelector<HTMLElement>('#other')!.focus();
    await two!.updateComplete;
    await settle();
    expect([two!.open, focused()]).to.deep.equal([true, 'other']);
  });
});
