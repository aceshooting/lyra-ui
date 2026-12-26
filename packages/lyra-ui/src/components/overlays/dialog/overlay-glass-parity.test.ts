import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { toRgba } from '../../../../test/color-contrast.js';
import '../../lr-dialog.js';
import '../../lr-tool-approval-dialog.js';
import '../../lr-tool-select-dialog.js';
import '../../lr-tool-result-dialog.js';
import '../../lr-responsive-panel.js';
import '../../lr-app-rail.js';
import type { LyraDialog } from '../../lr-dialog.js';
import type { LyraToolApprovalDialog } from '../../lr-tool-approval-dialog.js';
import type { LyraToolSelectDialog } from '../../lr-tool-select-dialog.js';
import type { LyraToolResultDialog } from '../../lr-tool-result-dialog.js';
import type { LyraResponsivePanel } from '../../lr-responsive-panel.js';
import type { LyraAppRail } from '../../lr-app-rail.js';

const SUPPORTS_BACKDROP =
  CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)');

function backdropBlurOf(surface: HTMLElement): string {
  const layer = surface.querySelector<HTMLElement>(':scope > .glass-scroll-layer') ?? surface;
  const before = getComputedStyle(layer, '::before');
  if (before.content === 'none') return 'none';
  return before.backdropFilter || before.getPropertyValue('-webkit-backdrop-filter') || 'none';
}

describe('remaining modal overlay glass parity and independent roots', () => {
  it('paints Glass on lr-tool-approval-dialog panel, keeps it inside a modal dialog, and honors solid opt-out', async function () {
    if (!SUPPORTS_BACKDROP) this.skip();
    const outer = await fixture<LyraDialog>(html`
      <lr-dialog label="Outer modal">
        <lr-tool-approval-dialog tool-name="search" .arguments=${{ q: 'lyra' }}></lr-tool-approval-dialog>
      </lr-dialog>
    `);
    const approval = outer.querySelector<LyraToolApprovalDialog>('lr-tool-approval-dialog')!;
    try {
      await outer.show();
      approval.open = true;
      await approval.updateComplete;
      const panel = approval.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
      expect(toRgba(getComputedStyle(panel).backgroundColor)[3]).to.be.below(255);
      expect(backdropBlurOf(panel)).to.match(/blur\(/);

      approval.setAttribute('data-lr-surface', 'solid');
      expect(backdropBlurOf(panel)).to.equal('none');
      expect(toRgba(getComputedStyle(panel).backgroundColor)[3]).to.equal(255);
    } finally {
      approval.open = false;
      await outer.close('api');
    }
  });

  it('paints Glass on lr-tool-select-dialog panel and honors solid opt-out', async function () {
    if (!SUPPORTS_BACKDROP) this.skip();
    const selectDialog = await fixture<LyraToolSelectDialog>(html`
      <lr-tool-select-dialog
        .tools=${[{ toolId: 'search', name: 'Search', enabled: true }]}
      ></lr-tool-select-dialog>
    `);
    try {
      selectDialog.open = true;
      await selectDialog.updateComplete;
      const panel = selectDialog.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
      expect(toRgba(getComputedStyle(panel).backgroundColor)[3]).to.be.below(255);
      expect(backdropBlurOf(panel)).to.match(/blur\(/);

      selectDialog.setAttribute('data-lr-surface', 'solid');
      expect(backdropBlurOf(panel)).to.equal('none');
      expect(toRgba(getComputedStyle(panel).backgroundColor)[3]).to.equal(255);
    } finally {
      selectDialog.open = false;
      await selectDialog.updateComplete;
    }
  });

  it('paints Glass on lr-tool-result-dialog panel and honors solid opt-out', async function () {
    if (!SUPPORTS_BACKDROP) this.skip();
    const resultDialog = await fixture<LyraToolResultDialog>(html`
      <lr-tool-result-dialog tool-name="search" status="success" .result=${{ ok: true }}></lr-tool-result-dialog>
    `);
    try {
      resultDialog.open = true;
      await resultDialog.updateComplete;
      const panel = resultDialog.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
      expect(toRgba(getComputedStyle(panel).backgroundColor)[3]).to.be.below(255);
      expect(backdropBlurOf(panel)).to.match(/blur\(/);

      resultDialog.setAttribute('data-lr-surface', 'solid');
      expect(backdropBlurOf(panel)).to.equal('none');
      expect(toRgba(getComputedStyle(panel).backgroundColor)[3]).to.equal(255);
    } finally {
      resultDialog.open = false;
      await resultDialog.updateComplete;
    }
  });

  it('paints Glass on lr-responsive-panel overlay panel with glass-scroll-layer and honors solid opt-out', async function () {
    if (!SUPPORTS_BACKDROP) this.skip();
    const panelHost = await fixture<LyraResponsivePanel>(html`
      <lr-responsive-panel mode="overlay" shape="bottom-sheet" label="Filters">
        <p>Filter options</p>
      </lr-responsive-panel>
    `);
    try {
      panelHost.open = true;
      await panelHost.updateComplete;
      const panel = panelHost.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
      expect(panel.querySelector(':scope > .glass-scroll-layer')).to.not.equal(null);
      expect(toRgba(getComputedStyle(panel).backgroundColor)[3]).to.be.below(255);
      expect(backdropBlurOf(panel)).to.match(/blur\(/);

      panelHost.setAttribute('data-lr-surface', 'solid');
      expect(backdropBlurOf(panel)).to.equal('none');
      expect(toRgba(getComputedStyle(panel).backgroundColor)[3]).to.equal(255);
    } finally {
      panelHost.open = false;
      await panelHost.updateComplete;
    }
  });

  it('keeps lr-app-rail mobile modal panel Glass active inside a nested modal dialog', async function () {
    if (!SUPPORTS_BACKDROP) this.skip();
    const outer = await fixture<LyraDialog>(html`
      <lr-dialog label="Outer modal">
        <lr-app-rail mobile-breakpoint="2000px" label="Navigation"><a href="#home">Home</a></lr-app-rail>
      </lr-dialog>
    `);
    const rail = outer.querySelector<LyraAppRail>('lr-app-rail')!;
    try {
      await outer.show();
      await waitUntil(() => rail.mode === 'mobile');
      rail.open = true;
      await rail.updateComplete;
      const panel = rail.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
      expect(toRgba(getComputedStyle(panel).backgroundColor)[3]).to.be.below(255);
      expect(backdropBlurOf(panel)).to.match(/blur\(/);

      rail.setAttribute('data-lr-surface', 'solid');
      expect(backdropBlurOf(panel)).to.equal('none');
      expect(toRgba(getComputedStyle(panel).backgroundColor)[3]).to.equal(255);
    } finally {
      rail.open = false;
      await outer.close('api');
    }
  });
});
