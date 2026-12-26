import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-responsive-panel.js';
import '../../lr-drawer.js';
import '../../lr-dropdown.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import '../../lr-lightbox.js';
import '../../lr-document-viewer.js';
import '../../lr-dialog.js';
import type { LyraResponsivePanel } from '../../lr-responsive-panel.js';
import type { LyraDrawer } from '../../lr-drawer.js';
import type { LyraDropdown } from '../../lr-dropdown.js';
import type { LyraMenuItem } from '../../lr-menu-item.js';
import type { LyraLightbox } from '../../lr-lightbox.js';
import type { LyraDocumentViewer } from '../../lr-document-viewer.js';
import type { LyraDialog } from '../../lr-dialog.js';

describe('focus return across responsive panel, contained drawer, lightbox, document viewer, and close-listener moves', () => {
  beforeEach(() => setReducedMotion('reduce'));
  afterEach(() => setReducedMotion('no-preference'));

  it('returns focus when an inline lr-responsive-panel closes', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="inline-size: 900px;">
        <button id="opener">Open inspector</button>
        <lr-responsive-panel mode="inline" label="Inspector">
          <button id="inside">Inside action</button>
        </lr-responsive-panel>
      </div>
    `);
    const opener = wrapper.querySelector<HTMLButtonElement>('#opener')!;
    const panel = wrapper.querySelector<LyraResponsivePanel>('lr-responsive-panel')!;
    const inside = wrapper.querySelector<HTMLButtonElement>('#inside')!;

    opener.focus();
    panel.open = true;
    await panel.updateComplete;
    inside.focus();
    expect(document.activeElement === inside).to.equal(true);

    panel.open = false;
    await panel.updateComplete;
    expect(document.activeElement === opener).to.equal(true);
  });

  it('returns focus to the dropdown trigger when a contained lr-drawer opened from a menu closes', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="position: relative; inline-size: 500px; block-size: 400px;">
        <lr-dropdown id="dd">
          <button slot="trigger" id="trigger">Menu</button>
          <lr-menu>
            <lr-menu-item id="item" value="open">Open contained drawer</lr-menu-item>
          </lr-menu>
        </lr-dropdown>
        <lr-drawer contained label="Contained"><button id="inside">Inside</button></lr-drawer>
      </div>
    `);
    const dropdown = wrapper.querySelector<LyraDropdown>('#dd')!;
    const trigger = wrapper.querySelector<HTMLButtonElement>('#trigger')!;
    const item = wrapper.querySelector<LyraMenuItem>('#item')!;
    const drawer = wrapper.querySelector<LyraDrawer>('lr-drawer')!;

    item.addEventListener('click', () => {
      void drawer.show();
      dropdown.open = false;
    });

    trigger.focus();
    dropdown.open = true;
    await dropdown.updateComplete;
    item.focus();
    item.click();
    await waitUntil(() => drawer.open);
    await drawer.updateComplete;
    wrapper.querySelector<HTMLButtonElement>('#inside')!.focus();

    await drawer.close();
    await waitUntil(() => !drawer.open);
    expect(document.activeElement === trigger).to.equal(true);
  });

  it('rescues focus to an opener re-shown after lr-lightbox finishes closing', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button id="opener">Preview</button>
        <lr-lightbox .images=${[{ src: 'data:image/svg+xml,%3Csvg/%3E', alt: 'Sample' }]}></lr-lightbox>
      </div>
    `);
    const opener = wrapper.querySelector<HTMLButtonElement>('#opener')!;
    const lightbox = wrapper.querySelector<LyraLightbox>('lr-lightbox')!;

    opener.focus();
    await lightbox.show();
    opener.hidden = true;
    lightbox.addEventListener('lr-close', () => {
      requestAnimationFrame(() => {
        opener.hidden = false;
      });
    }, { once: true });

    await lightbox.close();
    await waitUntil(() => !opener.hidden && document.activeElement === opener);
    expect(document.activeElement === opener).to.equal(true);
  });

  it('captures the opener on lr-document-viewer open and rescues focus if the opener is removed', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button id="opener">View file</button>
        <button id="sibling">Next file</button>
        <lr-document-viewer name="doc.txt" mime-type="text/plain"></lr-document-viewer>
      </div>
    `);
    const opener = wrapper.querySelector<HTMLButtonElement>('#opener')!;
    const sibling = wrapper.querySelector<HTMLButtonElement>('#sibling')!;
    const viewer = wrapper.querySelector<LyraDocumentViewer>('lr-document-viewer')!;

    opener.focus();
    viewer.open = true;
    await viewer.updateComplete;
    const innerDialog = viewer.shadowRoot!.querySelector<LyraDialog>('lr-dialog')!;
    await innerDialog.updateComplete;

    viewer.open = false;
    await viewer.updateComplete;
    await waitUntil(() => document.activeElement === opener);

    opener.focus();
    viewer.open = true;
    await viewer.updateComplete;
    await innerDialog.updateComplete;
    opener.remove();
    viewer.open = false;
    await viewer.updateComplete;
    await waitUntil(() => document.activeElement === sibling);
  });

  it('preserves a synchronous focus move made inside a close listener across the deferred frame', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="position: relative; inline-size: 500px; block-size: 400px;">
        <button id="opener">Open</button>
        <button id="destination">Destination</button>
        <lr-drawer contained label="Move test"><button>Inside</button></lr-drawer>
        <lr-dialog label="Modal move test"><button>Inside modal</button></lr-dialog>
      </div>
    `);
    const opener = wrapper.querySelector<HTMLButtonElement>('#opener')!;
    const destination = wrapper.querySelector<HTMLButtonElement>('#destination')!;
    const drawer = wrapper.querySelector<LyraDrawer>('lr-drawer')!;
    const dialog = wrapper.querySelector<LyraDialog>('lr-dialog')!;

    opener.focus();
    await drawer.show();
    drawer.addEventListener('lr-close', () => {
      destination.focus();
    }, { once: true });

    await drawer.close();
    expect(document.activeElement === destination, 'contained drawer close keeps synchronous focus move').to.equal(true);
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    expect(document.activeElement === destination, 'deferred focus return does not steal focus back from contained close').to.equal(true);

    opener.focus();
    await dialog.show();
    dialog.addEventListener('lr-after-hide', () => {
      destination.focus();
    }, { once: true });

    await dialog.close();
    expect(document.activeElement === destination, 'modal after-hide focus move kept immediately').to.equal(true);
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    expect(document.activeElement === destination, 'deferred focus return does not steal focus back from modal close').to.equal(true);
  });
});
