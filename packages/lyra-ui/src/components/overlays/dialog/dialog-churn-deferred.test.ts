import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { confirm } from './confirm.js';
import { prompt } from './prompt.js';
import '../../lr-dialog.js';
import '../../lr-drawer.js';
import '../../lr-lightbox.js';
import '../../lr-tool-approval-dialog.js';
import '../../lr-tool-select-dialog.js';
import '../../lr-tool-result-dialog.js';
import type { LyraDialog } from '../../lr-dialog.js';
import type { LyraDrawer } from '../../lr-drawer.js';
import type { LyraLightbox } from '../../lr-lightbox.js';
import type { LyraToolApprovalDialog } from '../../lr-tool-approval-dialog.js';
import type { LyraToolSelectDialog } from '../../lr-tool-select-dialog.js';
import type { LyraToolResultDialog } from '../../lr-tool-result-dialog.js';
import type { LyraButton } from '../../lr-button.js';

describe('dialog toggle churn and deferred closed mount', () => {
  it('reuses document observers and skips TreeWalker scans across repeated dialog toggles', async () => {
    await setReducedMotion('reduce');
    const NativeMutationObserver = window.MutationObserver;
    const NativeResizeObserver = window.ResizeObserver;
    const origTreeWalker = document.createTreeWalker.bind(document);
    let subtreeObserves = 0;
    let subtreeDisconnected = 0;
    let resizeConstructed = 0;
    let treeWalkers = 0;

    class CountingMutationObserver extends NativeMutationObserver {
      private watchedSubtree = false;
      override observe(target: Node, options?: MutationObserverInit): void {
        if (options?.subtree) {
          this.watchedSubtree = true;
          subtreeObserves += 1;
        }
        super.observe(target, options);
      }
      override disconnect(): void {
        if (this.watchedSubtree) {
          this.watchedSubtree = false;
          subtreeDisconnected += 1;
        }
        super.disconnect();
      }
    }
    class CountingResizeObserver extends NativeResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        super(callback);
        resizeConstructed += 1;
      }
    }

    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button id="opener">Open</button>
        <lr-dialog label="Churn"><p>Body</p></lr-dialog>
      </div>
    `);
    const opener = wrapper.querySelector<HTMLButtonElement>('#opener')!;
    const dialog = wrapper.querySelector<LyraDialog>('lr-dialog')!;

    window.MutationObserver = CountingMutationObserver;
    window.ResizeObserver = CountingResizeObserver;
    document.createTreeWalker = ((...args: Parameters<Document['createTreeWalker']>) => {
      treeWalkers += 1;
      return origTreeWalker(...args);
    }) as Document['createTreeWalker'];

    try {
      opener.focus();
      await dialog.show();
      const subtreeAfterFirst = subtreeObserves;
      const resizesAfterFirst = resizeConstructed;
      expect(treeWalkers, 'no native modal scan when no native dialog is open').to.equal(0);

      for (let cycle = 0; cycle < 8; cycle += 1) {
        await dialog.close();
        expect(document.activeElement === opener).to.equal(true);
        await dialog.show();
      }
      expect(subtreeObserves, 'churn toggles attach zero extra subtree MutationObservers').to.equal(subtreeAfterFirst);
      expect(resizeConstructed, 'churn toggles allocate zero extra ResizeObservers').to.equal(resizesAfterFirst);
      expect(treeWalkers, 'churn toggles run zero TreeWalker scans').to.equal(0);

      await dialog.close();
      // wait-reason: allow idle macrotask timers on document observer hubs to dispose cleanly
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
      expect(subtreeDisconnected).to.be.greaterThan(0);
    } finally {
      window.MutationObserver = NativeMutationObserver;
      window.ResizeObserver = NativeResizeObserver;
      document.createTreeWalker = origTreeWalker;
      await setReducedMotion('no-preference');
    }
  });

  it('defers heavy shadow trees for closed-by-default modal surfaces until first open', async () => {
    const dialog = await fixture<LyraDialog>(html`<lr-dialog label="Deferred"><p>Body</p></lr-dialog>`);
    expect(dialog.shadowRoot!.querySelector('[part~="panel"]') === null).to.equal(true);
    expect(dialog.shadowRoot!.querySelector('[part~="close-button"]') === null).to.equal(true);
    expect(dialog.shadowRoot!.querySelector('slot') !== null, 'default slot stays projected').to.equal(true);
    dialog.open = true;
    await dialog.updateComplete;
    expect(dialog.shadowRoot!.querySelector('[part~="panel"]') !== null).to.equal(true);
    dialog.open = false;
    await dialog.updateComplete;

    const ssrHinted = await fixture<LyraDialog>(html`<lr-dialog with-label with-footer label="Hinted">Body</lr-dialog>`);
    expect(ssrHinted.shadowRoot!.querySelector('[part~="panel"]') !== null).to.equal(true);

    const lightbox = await fixture<LyraLightbox>(html`
      <lr-lightbox .images=${[{ src: 'data:image/svg+xml,%3Csvg/%3E', alt: 'Sample' }]}></lr-lightbox>
    `);
    expect(lightbox.shadowRoot!.querySelector('[part~="panel"]') === null).to.equal(true);
    expect(lightbox.shadowRoot!.querySelector('lr-pan-zoom') === null).to.equal(true);
    lightbox.open = true;
    await lightbox.updateComplete;
    expect(lightbox.shadowRoot!.querySelector('lr-pan-zoom') !== null).to.equal(true);
    lightbox.open = false;
    await lightbox.updateComplete;

    const approval = await fixture<LyraToolApprovalDialog>(html`
      <lr-tool-approval-dialog tool-name="search" .args=${{ query: 'hello' }}></lr-tool-approval-dialog>
    `);
    expect(approval.shadowRoot!.querySelector('[part="panel"]') === null).to.equal(true);
    expect(approval.shadowRoot!.querySelector('lr-json-viewer') === null).to.equal(true);
    expect(approval.shadowRoot!.querySelector('lr-button') === null).to.equal(true);
    approval.open = true;
    await approval.updateComplete;
    expect(approval.shadowRoot!.querySelector('lr-json-viewer') !== null).to.equal(true);
    approval.open = false;
    await approval.updateComplete;

    const select = await fixture<LyraToolSelectDialog>(html`
      <lr-tool-select-dialog .tools=${[{ id: 'a', name: 'Alpha' }]}></lr-tool-select-dialog>
    `);
    expect(select.shadowRoot!.querySelector('[part="panel"]') === null).to.equal(true);
    expect(select.shadowRoot!.querySelector('lr-switch') === null).to.equal(true);
    expect(select.shadowRoot!.querySelector('lr-checkbox') === null).to.equal(true);
    expect(select.shadowRoot!.querySelector('input') === null).to.equal(true);
    select.open = true;
    await select.updateComplete;
    expect(select.shadowRoot!.querySelector('lr-checkbox') !== null).to.equal(true);
    select.open = false;
    await select.updateComplete;

    const result = await fixture<LyraToolResultDialog>(html`
      <lr-tool-result-dialog tool-name="run" status="success"></lr-tool-result-dialog>
    `);
    expect(result.shadowRoot!.querySelector('[part="panel"]') === null).to.equal(true);
    result.open = true;
    await result.updateComplete;
    expect(result.shadowRoot!.querySelector('[part="panel"]') !== null).to.equal(true);
    result.open = false;
    await result.updateComplete;
  });

  it('rescues focus to a sibling when the opener row is removed right after confirm() or prompt() resolves', async () => {
    await setReducedMotion('reduce');
    const list = await fixture<HTMLDivElement>(html`
      <div>
        <button id="first">Row 1</button>
        <button id="victim">Row 2</button>
        <button id="next">Row 3</button>
      </div>
    `);
    const victim = list.querySelector<HTMLButtonElement>('#victim')!;
    const next = list.querySelector<HTMLButtonElement>('#next')!;
    try {
      victim.focus();
      const confirmed = confirm({ title: 'Delete row?' });
      await waitUntil(() => document.querySelector<LyraDialog>('lr-dialog')?.open === true);
      const confirmDialog = document.querySelector<LyraDialog>('lr-dialog')!;
      const confirmButtons = confirmDialog.querySelectorAll<LyraButton>('lr-button[slot="footer"]');
      await confirmButtons[1]!.updateComplete;
      confirmButtons[1]!.click();
      expect(await confirmed).to.equal(true);
      victim.remove();
      await waitUntil(() => !confirmDialog.isConnected);
      await waitUntil(() => document.activeElement === next, 'confirm() rescued focus to the surviving sibling');

      const promptVictim = next;
      const survivor = list.querySelector<HTMLButtonElement>('#first')!;
      promptVictim.focus();
      const prompted = prompt({ title: 'Rename', label: 'New name', value: 'Item' });
      await waitUntil(() => document.querySelector<LyraDialog>('lr-dialog')?.open === true);
      const promptDialog = document.querySelector<LyraDialog>('lr-dialog')!;
      const promptButtons = promptDialog.querySelectorAll<LyraButton>('lr-button[slot="footer"]');
      await promptButtons[1]!.updateComplete;
      promptButtons[1]!.click();
      expect(await prompted).to.equal('Item');
      promptVictim.remove();
      await waitUntil(() => !promptDialog.isConnected);
      await waitUntil(() => document.activeElement === survivor, 'prompt() rescued focus to the surviving sibling');
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('updates dialog and drawer accessible names when ariaLabelledByElements targets mutate or disconnect', async () => {
    for (const tagName of ['lr-dialog', 'lr-drawer'] as const) {
      const el = await fixture<LyraDialog | LyraDrawer>(
        tagName === 'lr-dialog'
          ? html`<lr-dialog open><h2 id="h"></h2><span id="ref">Initial name</span></lr-dialog>`
          : html`<lr-drawer open><h2 id="h"></h2><span id="ref">Initial name</span></lr-drawer>`,
      );
      const heading = el.querySelector<HTMLElement>('#h')!;
      const ref = el.querySelector<HTMLElement>('#ref')!;
      if (!('ariaLabelledByElements' in heading)) {
        el.open = false;
        await el.updateComplete;
        continue;
      }
      try {
        (heading as HTMLElement & { ariaLabelledByElements: Element[] | null }).ariaLabelledByElements = [ref];
        el.open = false;
        await el.updateComplete;
        el.open = true;
        await el.updateComplete;
        const panel = el.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
        expect(panel.getAttribute('aria-label')).to.equal('Initial name');

        ref.textContent = 'Renamed via property';
        await waitUntil(() => panel.getAttribute('aria-label') === 'Renamed via property');

        ref.remove();
        await waitUntil(() => panel.getAttribute('aria-label') !== 'Renamed via property');
      } finally {
        el.open = false;
        await el.updateComplete;
      }
    }
  });

  it('paints a forced-colors active cue on the native close button in lr-dialog and lr-drawer', async () => {
    await setForcedColors('active');
    try {
      if (!window.matchMedia('(forced-colors: active)').matches) return;
      for (const tagName of ['lr-dialog', 'lr-drawer'] as const) {
        const el = await fixture<LyraDialog | LyraDrawer>(
          tagName === 'lr-dialog'
            ? html`<lr-dialog open label="Forced"><p>Body</p></lr-dialog>`
            : html`<lr-drawer open label="Forced"><p>Body</p></lr-drawer>`,
        );
        const close = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="close-button"]')!;
        close.style.transition = 'none';
        const rect = close.getBoundingClientRect();
        const x = Math.round(rect.left + rect.width / 2);
        const y = Math.round(rect.top + rect.height / 2);
        try {
          await sendMouse({ type: 'move', position: [x, y] });
          await sendMouse({ type: 'down' });
          await waitUntil(() => close.matches(':active'));
          const activeStyle = getComputedStyle(close);
          expect(activeStyle.outlineStyle).to.equal('double');
          expect(activeStyle.outlineColor).to.not.equal(activeStyle.backgroundColor);
          if ('forcedColorAdjust' in activeStyle) {
            expect(activeStyle.forcedColorAdjust).to.equal('none');
          }
        } finally {
          await sendMouse({ type: 'up' });
          await resetMouse();
          el.open = false;
          await el.updateComplete;
        }
      }
    } finally {
      await setForcedColors('none');
    }
  });
});
