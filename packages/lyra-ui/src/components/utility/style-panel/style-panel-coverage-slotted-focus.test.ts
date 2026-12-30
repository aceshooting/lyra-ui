import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setColorScheme } from '../../../../test/wtr-media.js';
import { setLyraStyle } from '../../../theme/theme.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';
import type { LyraStylePanel } from './style-panel.class.js';
import '../../lr-button.js';
import '../../lr-style-panel.js';
import '../../media/flag/flag-peer.js';

async function settled(el: LyraStylePanel): Promise<void> {
  await el.updateComplete;
  for (const child of el.shadowRoot!.querySelectorAll<HTMLElement & { updateComplete?: Promise<unknown> }>('*')) {
    await child.updateComplete;
  }
}

describe('<lr-style-panel> focus() with application controls', () => {
  it('lands on an application control in the language slot of a launcher panel', async () => {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" axes="mode">
      <button slot="language" type="button">Language</button>
    </lr-style-panel>`);
    await settled(panel);
    panel.focus();
    expect(document.activeElement?.textContent).to.equal('Language');
  });

  it('skips a hidden language control and its replaced fallback for the first launcher', async () => {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" axes="mode">
      <button slot="language" type="button" hidden>Language</button>
    </lr-style-panel>`);
    await settled(panel);
    panel.focus();
    expect(document.activeElement === panel).to.equal(true);
    expect(panel.shadowRoot!.activeElement?.localName ?? '').to.equal('lr-icon-button');
  });

  it('focuses the first control once a re-enabled panel has rendered its controls enabled', async () => {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="mode look" disabled></lr-style-panel>`);
    await settled(panel);
    panel.disabled = false;
    panel.focus();
    await settled(panel);
    expect(panel.shadowRoot!.activeElement?.getAttribute('part') ?? '').to.contain('mode');
  });
});

it('lands inside a slotted wrapper, past plain text and an inert application control', async () => {
  const panel = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" axes="mode">
    <span slot="language">Language:</span>
    <span slot="language" inert><button type="button">Inert</button></span>
    <span slot="language"><button type="button">Nested</button></span>
  </lr-style-panel>`);
  await settled(panel);
  panel.focus();
  expect(document.activeElement?.textContent).to.equal('Nested');
  (document.activeElement as HTMLElement).blur();
});

it('handles detail-less style-change events, pre-render slotted lr-button focus, pre-hydration typography, compact clear-accent visibility, DSD dark deferral, and descendant lr-show', async () => {
  const prevSheets = document.adoptedStyleSheets;
  const themeRes = await fetch(new URL('../../../theme.css', import.meta.url));
  const themeSheet = new CSSStyleSheet();
  themeSheet.replaceSync(await themeRes.text());
  document.adoptedStyleSheets = [...prevSheets, themeSheet];
  try {
    // 1. Detail-less lr-style-change on window is ignored without corrupting current mode (L526).
    setLyraStyle({ mode: 'light', typography: 'automatic', accent: null });
    const modePanel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="mode"></lr-style-panel>`);
    await settled(modePanel);
    window.dispatchEvent(new CustomEvent('lr-style-change', { detail: {} }));
    window.dispatchEvent(new CustomEvent('lr-style-change'));
    await modePanel.updateComplete;
    expect((modePanel.shadowRoot!.querySelector('[part="mode"]') as { value?: string } | null)?.value).to.equal('light');

    // 2. firstControl() returns a slotted defined lr-button synchronously before its shadow DOM renders (L699).
    const launcher = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" axes="mode"></lr-style-panel>`);
    await settled(launcher);
    const btn = document.createElement('lr-button');
    btn.slot = 'language';
    btn.textContent = 'Lang';
    launcher.append(btn);
    launcher.focus();
    await (btn as HTMLElement & { updateComplete?: Promise<unknown> }).updateComplete;
    expect(document.activeElement === btn).to.equal(true);
    btn.blur();

    // 3. Before typography select hydration, only the active non-default typography option renders (L1077).
    setLyraStyle({ typography: 'japanese' });
    const typoPanel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="typography" without-reset></lr-style-panel>`);
    await typoPanel.updateComplete;
    const optionValues = [...typoPanel.shadowRoot!.querySelectorAll('[part="typography"] lr-option')]
      .map((option) => option.getAttribute('value'));
    expect(optionValues).to.deep.equal(['japanese']);

    // 4. Launcher with accent + custom-accent shows clear-accent in accent popover when non-compact, and only once in compact design popover (L1156).
    const accentLauncher = await fixture<LyraStylePanel>(
      html`<lr-style-panel layout="launcher" without-language without-reset axes="accent custom-accent"></lr-style-panel>`,
    );
    await settled(accentLauncher);
    const accentPopover = accentLauncher.shadowRoot!.querySelector<LyraPopover>('.accent-popover')!;
    accentPopover.open = true;
    await settled(accentLauncher);
    expect(accentLauncher.shadowRoot!.querySelector('[part="accent"] [part="clear-accent"]') !== null).to.equal(true);
    accentPopover.open = false;
    await settled(accentLauncher);
    accentLauncher.launcherCollapse = 'compact';
    await settled(accentLauncher);
    const designPopover = accentLauncher.shadowRoot!.querySelector<LyraPopover>('.design-popover')!;
    designPopover.open = true;
    await settled(accentLauncher);
    expect(accentLauncher.shadowRoot!.querySelector('[part="accent"] [part="clear-accent"]') === null).to.equal(true);
    expect(accentLauncher.shadowRoot!.querySelectorAll('[part="clear-accent"]').length).to.equal(1);
    designPopover.open = false;
    await settled(accentLauncher);

    // 5. Bubbling lr-show from a descendant slotted inside design-popover does not build the lazy design controls (L1361).
    const lazyLauncher = await fixture<LyraStylePanel>(html`
      <lr-style-panel layout="launcher" without-language axes="look">
        <button slot="design-actions" type="button">Action</button>
      </lr-style-panel>
    `);
    await settled(lazyLauncher);
    lazyLauncher.querySelector('button')!.dispatchEvent(new CustomEvent('lr-show', { bubbles: true, composed: true }));
    await lazyLauncher.updateComplete;
    expect(lazyLauncher.shadowRoot!.querySelector('[part="look"]') === null).to.equal(true);

    // 6. Declarative Shadow DOM hydration defers OS dark scheme during first render, then corrects post-hydration (L1245).
    setLyraStyle({ mode: 'unset', typography: 'automatic', accent: null });
    await setColorScheme('dark');
    const host = document.createElement('div');
    host.setHTMLUnsafe(
      '<lr-style-panel layout="launcher" without-language axes="mode"><template shadowrootmode="open"></template></lr-style-panel>',
    );
    const dsdPanel = host.querySelector<LyraStylePanel>('lr-style-panel')!;
    const oldLabels: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if ((record.target as Element).id === 'mode-trigger' && record.oldValue !== null) {
          oldLabels.push(record.oldValue);
        }
      }
    });
    observer.observe(dsdPanel.shadowRoot!, {
      subtree: true,
      attributes: true,
      attributeFilter: ['label'],
      attributeOldValue: true,
    });
    document.body.append(host);
    try {
      await waitUntil(() => dsdPanel.shadowRoot!.querySelector('#mode-trigger')?.getAttribute('label') === 'Light');
      expect(oldLabels).to.deep.equal(['Dark']);
    } finally {
      observer.disconnect();
      host.remove();
    }
  } finally {
    await setColorScheme('no-preference');
    setLyraStyle({ mode: 'unset', typography: 'automatic', accent: null });
    document.adoptedStyleSheets = prevSheets;
  }
});
