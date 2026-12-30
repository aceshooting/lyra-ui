import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-icon-button.js';
import '../../lr-style-panel.js';
import '../../media/flag/flag-peer.js';
import type { LyraStylePanel } from './style-panel.class.js';

it('omits language on request and keeps application controls in launcher order and size scope', async () => {
  const panel = await fixture<LyraStylePanel>(html`
    <lr-style-panel layout="launcher" axes="mode" without-reset without-language>
      <button slot="language">Language</button>
      <button slot="end">Currency</button><button slot="end">Account</button>
    </lr-style-panel>
  `);
  const root = panel.shadowRoot!;
  const end = root.querySelector<HTMLSlotElement>('slot[name="end"]')!;
  const buttons = Array.from(panel.querySelectorAll('button[slot="end"]'));
  expect(root.querySelectorAll('slot[name="language"], lr-locale-picker').length).to.equal(0);
  expect(panel.querySelector('button[slot="language"]')!.getClientRects().length).to.equal(0);
  expect(end.assignedElements().map(element => element.textContent)).to.deep.equal(['Currency', 'Account']);
  const group = root.querySelector<HTMLElement>('[role="group"]')!;
  group.style.setProperty('--_lr-touch-target-min', '43px');
  expect(getComputedStyle(buttons[0]!).getPropertyValue('--lr-theme-icon-button-size').trim()).to.equal('43px');
  expect(getComputedStyle(end.parentElement!).display).to.equal('contents');
  expect(buttons[0]!.getBoundingClientRect().right).to.be.at.most(buttons[1]!.getBoundingClientRect().left);

  panel.withoutLanguage = false;
  await panel.updateComplete;
  const language = root.querySelector<HTMLSlotElement>('slot[name="language"]')!;
  expect(language.assignedElements()[0]?.textContent).to.equal('Language');
  expect(language.compareDocumentPosition(end) & Node.DOCUMENT_POSITION_FOLLOWING).to.be.greaterThan(0);
  expect(panel.hasAttribute('without-language')).to.equal(false);
  panel.layout = 'panel';
  await panel.updateComplete;
  expect(root.querySelectorAll('slot[name="end"], slot[name="language"]').length).to.equal(0);
});

it('forwards panel focus through application slots to the first enabled visible control', async () => {
  const panel = await fixture<LyraStylePanel>(html`
    <lr-style-panel layout="launcher" axes="" without-reset>
      <button slot="language" hidden>Hidden</button>
      <button slot="language" disabled>Disabled</button>
      <span slot="language" inert><button>Unavailable</button></span>
      <span slot="language"><button id="account">Account</button></span>
    </lr-style-panel>
  `);
  await focusByKeyboard(panel);
  expect(document.activeElement?.id).to.equal('account');
});

it('preserves application activation and skips disabled launcher contents in keyboard order', async () => {
  const holder = await fixture<HTMLElement>(html`
    <div><button id="before">Before</button>
      <lr-style-panel layout="launcher" axes="accent" without-reset without-language>
        <button slot="end">Account</button>
      </lr-style-panel><button id="after">After</button>
    </div>
  `);
  const panel = holder.querySelector('lr-style-panel')!;
  await panel.updateComplete;
  const button = panel.querySelector('button')!;
  let clicks = 0;
  button.addEventListener('click', () => { clicks += 1; });
  await focusByKeyboard(button);
  await sendKeys({ press: 'Enter' });
  expect(clicks).to.equal(1);
  await sendKeys({ press: 'Tab' });
  expect(document.activeElement?.id).to.equal('after');
  panel.disabled = true;
  await panel.updateComplete;
  await focusByKeyboard(holder.querySelector<HTMLButtonElement>('#before')!);
  await sendKeys({ press: 'Tab' });
  expect(document.activeElement?.id).to.equal('after');
  expect(button.disabled).to.equal(false);
  panel.disabled = false;
  await panel.updateComplete;
  await focusByKeyboard(button);
  await sendKeys({ press: 'Enter' });
  expect(clicks).to.equal(2);
});

it('lets host icon-button colour tokens reach the launcher buttons and sizes their glyphs with --lr-icon-size', async () => {
  const panel = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" axes="mode" without-reset without-language></lr-style-panel>`);
  const button = panel.shadowRoot!.querySelector<HTMLElement>('lr-icon-button')!;
  const glyph = button.querySelector<SVGElement>('svg')!;
  const fontSize = parseFloat(getComputedStyle(glyph).fontSize);
  expect(glyph.getBoundingClientRect().width).to.be.closeTo(fontSize, 0.5);
  panel.style.setProperty('--lr-icon-size', '30px');
  panel.style.setProperty('--lr-icon-button-bg', 'rgb(1, 2, 3)');
  const native = button.shadowRoot!.querySelector<HTMLElement>('button, a')!;
  await waitUntil(() => getComputedStyle(native).backgroundColor === 'rgb(1, 2, 3)', `background ${getComputedStyle(native).backgroundColor}`);
  expect(glyph.getBoundingClientRect().width).to.be.closeTo(30, 0.5);
  expect(glyph.getBoundingClientRect().height).to.be.closeTo(30, 0.5);
});

it('sizes the accent popover to keep every default gemstone on one row, under an author cap', async () => {
  // A topbar launcher sits at the inline end and its popover opens toward the start.
  const bar = await fixture<HTMLElement>(html`
    <div style="display:flex;justify-content:flex-end;inline-size:100%">
      <lr-style-panel layout="launcher" axes="accent" without-reset without-language></lr-style-panel>
    </div>
  `);
  const panel = bar.querySelector('lr-style-panel')!;
  await panel.updateComplete;
  const root = panel.shadowRoot!;
  const popover = root.querySelector('lr-popover')!;
  popover.open = true;
  await waitUntil(() => root.querySelector('lr-swatch-picker') !== null, 'the accent popover builds on open');
  const picker = root.querySelector('lr-swatch-picker')!;
  const rows = () => new Set(Array.from(picker.shadowRoot!.querySelectorAll('[role="radio"]'))
    .map(radio => Math.round(radio.getBoundingClientRect().top))).size;
  await waitUntil(() => picker.shadowRoot?.querySelectorAll('[role="radio"]').length === 9 && picker.getBoundingClientRect().width > 0,
    'the accent popover renders its gemstones');
  await waitUntil(() => rows() === 1, 'every gemstone fits one row once the popover is positioned');
  panel.style.setProperty('--lr-style-panel-accent-max-inline-size', '12rem');
  await waitUntil(() => rows() > 1, 'the author cap wraps the gemstones');
});

it('orders the launchers language, mode, accent, design, then application controls', async () => {
  const panel = await fixture<LyraStylePanel>(html`
    <lr-style-panel layout="launcher" axes="accent mode density" without-reset>
      <button slot="end">Account</button>
    </lr-style-panel>
  `);
  const root = panel.shadowRoot!;
  const group = root.querySelector('[role="group"]')!;
  const picker = root.querySelector('lr-locale-picker')!;
  const [mode, accent, design] = Array.from(group.querySelectorAll('lr-icon-button'));
  const sequence = [picker, mode!, accent!, design!, root.querySelector('slot[name="end"]')!];
  for (let i = 1; i < sequence.length; i += 1) {
    expect(sequence[i - 1]!.compareDocumentPosition(sequence[i]!) & Node.DOCUMENT_POSITION_FOLLOWING, `launcher ${i}`).to.be.greaterThan(0);
  }
  expect(mode!.getAttribute('label')).to.match(/dark|light/i);
  expect(accent!.closest('lr-popover')?.classList.contains('accent-popover')).to.equal(true);
  expect(design!.querySelector(':scope > svg'), 'the design trigger draws its own palette glyph').to.not.equal(null);
});

for (const [name, outer, own, size] of [
  ['the touch-target minimum', '', '', 44],
  ['the touch-target minimum in place of a theme size', '--lr-theme-icon-button-size: 30px', '', 44],
  ['the size set around the panel', '--lr-icon-button-size-scope: 60px', '', 60],
  ['its own launcher size', '--lr-icon-button-size-scope: 60px', '--lr-style-panel-launcher-size: 52px', 52],
] as const) {
  it(`gives icon buttons of the application the size of the built-in ones: ${name}`, async () => {
    const around = await fixture<HTMLElement>(html`<div style=${outer}>
      <lr-style-panel layout="launcher" axes="mode" without-reset without-language style=${own}>
        <lr-icon-button slot="end" label="Account">A</lr-icon-button>
      </lr-style-panel></div>`);
    const panel = around.querySelector('lr-style-panel')!;
    await panel.updateComplete;
    const sizes = [panel.shadowRoot!.querySelector('lr-icon-button')!, panel.querySelector('lr-icon-button')!].map(button => {
      const { width, height } = button.getBoundingClientRect();
      return [Math.round(width), Math.round(height)];
    });
    expect(sizes).to.deep.equal([[size, size], [size, size]]);
  });
}
