import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import {
  applyLyraStyleScope,
  getLyraStyle,
  resetLyraStyle,
  setLyraStyle,
  type LyraStyleChangeDetail,
} from '../../../theme/theme.js';
import '../../lr-style-panel.js';
import '../../media/flag/flag-peer.js';
import type { LyraIconButton } from '../../forms/icon-button/icon-button.class.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';
import type { LyraTooltip } from '../../overlays/overlay/tooltip.class.js';
import type { LyraStylePanel } from './style-panel.class.js';

let previousRecord: string | null;
let previousSheets: CSSStyleSheet[];
let sheets: CSSStyleSheet[];

before(async () => {
  sheets = await Promise.all(['theme.css', 'density.css', 'accents.css', 'surfaces/glass.css'].map(async (path) => {
    const response = await fetch(new URL(`../../../${path}`, import.meta.url));
    if (!response.ok) throw new Error(`Missing style fixture: ${path}`);
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(await response.text());
    return sheet;
  }));
});

async function settled(panel: LyraStylePanel): Promise<void> {
  await panel.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

describe('<lr-style-panel> accent null, compact row, tooltips, trigger and order options', () => {
  beforeEach(() => {
    previousRecord = localStorage.getItem('lyra-theme');
    previousSheets = document.adoptedStyleSheets;
    document.adoptedStyleSheets = [...previousSheets, ...sheets];
    resetLyraStyle();
    setLyraStyle({ mode: 'light' });
  });

  afterEach(async () => {
    await resetMouse();
    resetLyraStyle(['contrast', 'motion', 'shape', 'elevation', 'typography', 'chartPalette']);
    setLyraStyle({
      mode: 'unset', look: null, surface: null, density: null, accent: null, overrides: null,
      accentBackground: null, surfaceOpacity: null,
    });
    applyLyraStyleScope(document.documentElement, null);
    document.adoptedStyleSheets = previousSheets;
    if (previousRecord === null) localStorage.removeItem('lyra-theme');
    else localStorage.setItem('lyra-theme', previousRecord);
  });

  it('offers a clear-accent control even without custom-accent and localizes None and Custom in styleSelectedAccent', async () => {
    setLyraStyle({ accent: 'ruby' });
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="accent" without-reset></lr-style-panel>`);
    await settled(panel);
    const clear = panel.shadowRoot!.querySelector<HTMLElement>('[part="clear-accent"]');
    expect(clear !== null, 'clear-accent button renders without custom-accent').to.equal(true);
    const cleared = oneEvent(panel, 'lr-change');
    clear!.click();
    expect(((await cleared) as CustomEvent<LyraStyleChangeDetail>).detail.style.accent).to.equal(null);
    expect(getLyraStyle().accent).to.equal(null);

    const launcher = await fixture<LyraStylePanel>(html`
      <lr-style-panel layout="launcher" axes="accent" without-reset without-language></lr-style-panel>
    `);
    await settled(launcher);
    const trigger = launcher.shadowRoot!.querySelector<LyraIconButton>('#accent-trigger')!;
    expect(trigger.label).to.equal('Selected accent: No accent');

    setLyraStyle({ accent: '#1e5080' });
    await settled(launcher);
    expect(trigger.label).to.equal('Selected accent: Custom accent color');

    launcher.strings = {
      stylePanelNoAccent: 'Default tone',
      stylePanelCustomAccent: 'Custom hue',
      styleSelectedAccent: 'Accent = {name}',
    };
    await settled(launcher);
    expect(trigger.label).to.equal('Accent = Custom hue');

    setLyraStyle({ accent: null });
    await settled(launcher);
    expect(trigger.label).to.equal('Accent = Default tone');

    setLyraStyle({ accent: 'sapphire' });
    await settled(launcher);
    const popover = launcher.shadowRoot!.querySelector<LyraPopover>('.accent-popover')!;
    popover.open = true;
    await settled(launcher);
    const launcherClear = launcher.shadowRoot!.querySelector<HTMLElement>('[part="clear-accent"]');
    expect(launcherClear !== null).to.equal(true);
    launcherClear!.click();
    expect(getLyraStyle().accent).to.equal(null);
  });

  it('keeps the 9-swatch gemstone row single-row without overflow in a 320px panel and popover with halo clearance', async () => {
    const holder = await fixture<HTMLElement>(html`
      <div style="inline-size: 320px">
        <lr-style-panel axes="accent" without-reset></lr-style-panel>
      </div>
    `);
    const panel = holder.querySelector<LyraStylePanel>('lr-style-panel')!;
    await settled(panel);
    const picker = panel.shadowRoot!.querySelector<HTMLElement>('[part="accent-picker"]')!;
    const radios = () => Array.from(picker.shadowRoot!.querySelectorAll<HTMLElement>('[role="radio"]'));
    await waitUntil(() => radios().length === 9, '9 gemstone swatches render');
    const rowTops = new Set(radios().map((radio) => Math.round(radio.getBoundingClientRect().top)));
    expect(rowTops.size, 'all 9 swatches stay on one row at 320px').to.equal(1);
    expect(picker.scrollWidth, 'no horizontal overflow').to.be.at.most(Math.ceil(picker.clientWidth) + 1);
    expect(parseFloat(getComputedStyle(picker).paddingInlineStart), 'halo clearance padding').to.be.greaterThan(0);
    for (const radio of radios()) {
      expect(radio.getBoundingClientRect().width, 'target floor >= 24px').to.be.at.least(24);
    }

    // Narrower than 18rem hits the secondary compaction tier while still preserving >= 24px targets.
    holder.style.inlineSize = '260px';
    await settled(panel);
    const tightTops = new Set(radios().map((radio) => Math.round(radio.getBoundingClientRect().top)));
    expect(tightTops.size, 'all 9 swatches fit at 260px').to.equal(1);
    for (const radio of radios()) {
      expect(radio.getBoundingClientRect().width, '24px WCAG target floor held').to.be.at.least(24);
    }
  });

  it('replaces native title attributes on launcher buttons with keyboard-accessible lr-tooltip instances', async () => {
    const panel = await fixture<LyraStylePanel>(html`
      <lr-style-panel layout="launcher" axes="mode accent look" without-reset without-language></lr-style-panel>
    `);
    await settled(panel);
    const root = panel.shadowRoot!;
    const triggers = Array.from(root.querySelectorAll<HTMLElement>('#mode-trigger, #accent-trigger, #design-trigger'));
    expect(triggers.length).to.equal(3);
    for (const trigger of triggers) {
      expect(trigger.hasAttribute('title'), `${trigger.id} has no native title`).to.equal(false);
    }
    const tooltips = Array.from(root.querySelectorAll<LyraTooltip>('lr-tooltip.launcher-tooltip'));
    expect(tooltips.map((tip) => tip.getAttribute('for'))).to.deep.equal(['mode-trigger', 'accent-trigger', 'design-trigger']);
    await waitUntil(() => tooltips.every((tip) => tip.matches(':defined')), 'lazy tooltips register');

    const accentTrigger = root.querySelector<HTMLElement>('#accent-trigger')!;
    const accentTooltip = root.querySelector<LyraTooltip>('lr-tooltip[for="accent-trigger"]')!;
    accentTooltip.showDelay = 0;
    await focusByKeyboard(accentTrigger);
    await waitUntil(() => accentTooltip.open, 'keyboard focus opens the launcher tooltip');

    const popover = root.querySelector<LyraPopover>('.accent-popover')!;
    popover.open = true;
    await settled(panel);
    await waitUntil(() => !accentTooltip.open, 'opening the popover dismisses the launcher tooltip');
  });

  it('opts into the selected gemstone trigger glow via accent-glow without enabling it by default', async () => {
    setLyraStyle({ accent: 'ruby' });
    const panel = await fixture<LyraStylePanel>(html`
      <lr-style-panel layout="launcher" axes="accent" without-reset without-language></lr-style-panel>
    `);
    await settled(panel);
    const glyph = () => panel.shadowRoot!.querySelector<HTMLElement>('.accent-glyph')!;
    expect(glyph().hasAttribute('data-lr-gemstone-selected'), 'off by default').to.equal(false);

    panel.accentGlow = true;
    await settled(panel);
    expect(glyph().hasAttribute('data-lr-gemstone-selected'), 'on with accent-glow and active accent').to.equal(true);

    setLyraStyle({ accent: null });
    await settled(panel);
    expect(glyph().hasAttribute('data-lr-gemstone-selected'), 'off when accent is null').to.equal(false);
  });

  it('supports a labeled lr-button trigger under launcher-collapse="compact" and normalizes invalid values', async () => {
    const panel = await fixture<LyraStylePanel>(html`
      <lr-style-panel layout="launcher" launcher-collapse="compact" axes="mode accent" without-reset without-language></lr-style-panel>
    `);
    await settled(panel);
    const root = panel.shadowRoot!;
    expect(panel.launcherTrigger).to.equal('icon');
    expect(root.querySelector('[part="compact-trigger"]') === null).to.equal(true);
    expect(root.querySelector('#design-trigger')?.localName).to.equal('lr-icon-button');

    panel.launcherTrigger = 'button';
    await settled(panel);
    const button = root.querySelector<HTMLElement>('[part="compact-trigger"]');
    expect(button !== null, 'labeled lr-button renders').to.equal(true);
    expect(button!.localName).to.equal('lr-button');
    expect(button!.textContent?.trim()).to.equal('Appearance');
    expect(root.querySelector('lr-tooltip[for="design-trigger"]') === null, 'labeled button needs no duplicate tooltip').to.equal(true);

    button!.click();
    const popover = root.querySelector<LyraPopover>('.design-popover')!;
    await waitUntil(() => popover.open, 'clicking the labeled trigger opens the design dialog');

    panel.setAttribute('launcher-trigger', 'bogus');
    await settled(panel);
    expect(panel.launcherTrigger).to.equal('icon');
    expect(panel.getAttribute('launcher-trigger')).to.equal('icon');
  });

  it('reorders launcher items via launcher-order while keeping unknown tokens ignored and omitted items appended', async () => {
    const panel = await fixture<LyraStylePanel>(html`
      <lr-style-panel
        layout="launcher"
        axes="mode accent look"
        launcher-order="design accent bogus accent mode end"
        without-reset
      >
        <button slot="end" type="button">Account</button>
      </lr-style-panel>
    `);
    await settled(panel);
    const root = panel.shadowRoot!;
    const sequence = [
      root.querySelector('#design-trigger')!,
      root.querySelector('#accent-trigger')!,
      root.querySelector('#mode-trigger')!,
      root.querySelector('slot[name="end"]')!,
      root.querySelector('lr-locale-picker')!,
    ];
    for (let i = 1; i < sequence.length; i += 1) {
      expect(
        sequence[i - 1]!.compareDocumentPosition(sequence[i]!) & Node.DOCUMENT_POSITION_FOLLOWING,
        `item ${i} follows item ${i - 1}`,
      ).to.be.greaterThan(0);
    }
  });

  it('exposes per-axis axis-actions-{axis} slots that hide when empty and go inert when disabled', async () => {
    const panel = await fixture<LyraStylePanel>(html`
      <lr-style-panel axes="look accent" without-reset>
        <button slot="axis-actions-look" type="button">Retry look</button>
        <button slot="axis-actions-accent" type="button">Reset accent</button>
      </lr-style-panel>
    `);
    await settled(panel);
    const root = panel.shadowRoot!;
    const lookSlot = root.querySelector<HTMLSlotElement>('slot[name="axis-actions-look"]')!;
    const accentSlot = root.querySelector<HTMLSlotElement>('slot[name="axis-actions-accent"]')!;
    expect(lookSlot.parentElement!.hidden).to.equal(false);
    expect(accentSlot.parentElement!.hidden).to.equal(false);

    panel.disabled = true;
    await settled(panel);
    expect(lookSlot.parentElement!.inert).to.equal(true);
    expect(accentSlot.parentElement!.inert).to.equal(true);

    panel.querySelector('[slot="axis-actions-look"]')!.remove();
    await waitUntil(() => root.querySelector('slot[name="axis-actions-look"]') === null, 'empty axis-actions wrapper unmounts');
    expect(renderedTemplateWhitespace(panel)).to.deep.equal([]);
  });
});
