import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../lr-app-rail.js';
import '../lr-command-palette.js';
import '../lr-dialog.js';
import '../lr-multi-split.js';
import '../lr-page.js';
import '../lr-responsive-panel.js';
import '../lr-widget.js';
import type { LyraDialog } from '../lr-dialog.js';

type Overlay = HTMLElement & { updateComplete: Promise<unknown> } & Record<string, unknown>;

/** Each overlay with the property that opens it and what must hold before it can open. */
const OVERLAYS = [
  { markup: '<lr-app-rail mobile-breakpoint="2000px" label="Main"><a href="#a">A</a></lr-app-rail>', open: 'open', ready: ['mode', 'mobile'] },
  { markup: '<lr-command-palette></lr-command-palette>', open: 'open' },
  { markup: '<lr-multi-split collapse="start" style="inline-size:300px;block-size:200px"><div>One</div><div>Two</div></lr-multi-split>', open: 'open', ready: ['collapseState', 'floating'] },
  { markup: '<lr-page mobile-breakpoint="99999px"><a slot="navigation" href="#a">A</a>Main</lr-page>', open: 'navOpen', ready: ['view', 'mobile'] },
  { markup: '<lr-responsive-panel mode="overlay" label="Tools"><button>Apply</button></lr-responsive-panel>', open: 'open' },
  { markup: '<lr-widget expandable label="Sales">Body</lr-widget>', open: 'fullscreen' },
] as const;

describe('layout overlays while another overlay is open', () => {
  for (const { markup, open, ...rest } of OVERLAYS) {
    const name = /<([\w-]+)/.exec(markup)![1]!;
    const setup = async (): Promise<{ wrapper: HTMLElement; outer: HTMLDialogElement; overlay: Overlay; carrier: () => HTMLDialogElement | null }> => {
      const wrapper = await fixture<HTMLElement>(html`<div><dialog><button>Earlier dialog</button></dialog>
        <iframe title="Other page" style="inline-size:600px;block-size:300px"></iframe>
        <lr-dialog label="Later dialog"><button>Later action</button></lr-dialog><section .innerHTML=${markup}></section></div>`);
      const overlay = wrapper.querySelector('section')!.firstElementChild as Overlay;
      const ready = 'ready' in rest ? rest.ready : undefined;
      if (ready) await waitUntil(() => overlay[ready[0]] === ready[1]);
      const outer = wrapper.querySelector('dialog')!;
      outer.showModal();
      Object.assign(overlay, { [open]: true });
      await overlay.updateComplete;
      const carrier = (): HTMLDialogElement | null => overlay.shadowRoot!.querySelector('dialog[data-native-modal-carrier]');
      await waitUntil(() => carrier()?.matches(':modal') === true);
      return { wrapper, outer, overlay, carrier };
    };

    // The browser's own close always closes the palette, so it has nothing to return to.
    if (name !== 'lr-command-palette') it(`${name} waits behind a later dialog after the browser closed its own and returns when that one closes`, async () => {
      const { wrapper, outer, overlay, carrier } = await setup();
      const later = wrapper.querySelector<LyraDialog>('lr-dialog')!;
      try {
        later.open = true;
        await later.updateComplete;
        await nextFrame();
        const closed = new Promise(resolve => carrier()!.addEventListener('close', resolve, { once: true }));
        carrier()!.close();
        await closed;
        expect([overlay[open], later.open, carrier()!.matches(':modal')]).to.deep.equal([true, true, false]);
        later.open = false;
        await waitUntil(() => carrier()?.matches(':modal') === true);
        expect(overlay[open]).to.equal(true);
      } finally {
        later.open = false;
        await later.updateComplete;
        overlay.remove();
        outer.close();
      }
    });

    it(`${name} moves into another page while it is open and can close there`, async () => {
      const { wrapper, outer, overlay } = await setup();
      const page = wrapper.querySelector('iframe')!.contentDocument!;
      try {
        page.body.append(overlay);
        await overlay.updateComplete;
        await nextFrame();
        Object.assign(overlay, { [open]: false });
        await overlay.updateComplete;
        await waitUntil(() => page.querySelectorAll('dialog[open]').length === 0
          && overlay.shadowRoot!.querySelectorAll('dialog[open]').length === 0);
        expect(overlay[open]).to.equal(false);
        expect(document.documentElement.style.overflow).to.equal('');
      } finally {
        overlay.remove();
        outer.close();
      }
    });
  }
});
