import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import '../components/lr-app-rail-item.js';
import '../components/lr-citation-badge.js';
import '../components/lr-entity-chip.js';
import '../components/lr-model-select.js';
import '../components/lr-popup.js';
import '../components/lr-tool-call-chip.js';
import '../components/lr-usage-badge.js';
import '../components/lr-voice-picker.js';
import { __setAnchoredOverlayRuntimeLoaderForTesting } from './anchored-overlay-runtime.js';

type Host = HTMLElement & { updateComplete: Promise<boolean>; open: boolean; active: boolean };
const part = (host: Host, selector: string): HTMLElement | null => host.shadowRoot!.querySelector<HTMLElement>(selector);
const hidden = (selector: string) => (host: Host): boolean => part(host, selector)?.hidden !== false;
const enter = (selector: string, type: string) => (host: Host): void => {
  part(host, selector)!.dispatchEvent(type.startsWith('pointer') ? new PointerEvent(type) : new MouseEvent(type));
};
const leave = enter;
const nothingToDo = (): void => {};
const models = [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }];

const cases: ReadonlyArray<readonly [name: string, template: TemplateResult, open: (host: Host) => void, closed: (host: Host) => boolean, rest: (host: Host) => void]> = [
  ['model-select', html`<lr-model-select .catalog=${models}></lr-model-select>`, host => { host.open = true; }, host => !host.open, nothingToDo],
  ['voice-picker', html`<lr-voice-picker .catalog=${models}></lr-voice-picker>`, host => { host.open = true; }, host => !host.open, nothingToDo],
  ['citation-badge', html`<lr-citation-badge index="1"><p>preview</p></lr-citation-badge>`,
    enter('.wrapper', 'pointerenter'), hidden('[part="popover"]'), leave('.wrapper', 'pointerleave')],
  ['entity-chip', html`<lr-entity-chip entity-id="e" text="Marie Curie"><p>Physicist</p></lr-entity-chip>`,
    enter('.wrapper', 'pointerenter'), hidden('[part="popover"]'), leave('.wrapper', 'pointerleave')],
  ['tool-call-chip', html`<lr-tool-call-chip name="search"><p>Detail</p></lr-tool-call-chip>`,
    enter('[part="base"]', 'mouseenter'), hidden('[part="tooltip"]'), leave('[part="base"]', 'mouseleave')],
  ['usage-badge', html`<lr-usage-badge tokens-in="12"></lr-usage-badge>`,
    enter('[part="base"]', 'mouseenter'), hidden('[part="tooltip"]'), leave('[part="base"]', 'mouseleave')],
  ['app-rail-item', html`<lr-app-rail-item icon-only tooltip href="#x">Inbox</lr-app-rail-item>`,
    enter('[part~="base"]', 'mouseenter'), host => part(host, '[part="tooltip"]') === null, leave('[part~="base"]', 'mouseleave')],
  ['popup', html`<lr-popup><button slot="anchor">Anchor</button><p>Body</p></lr-popup>`,
    host => { host.active = true; }, hidden('[part~="popup"]'), host => { host.active = false; }],
];

describe('popups whose positioning code cannot be loaded', () => {
  afterEach(() => {
    fixtureCleanup();
    __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
  });

  for (const [name, template, open, closed, rest] of cases) {
    it(`lr-${name} closes instead of staying open and invisible, and opens on the next use`, async () => {
      const runtime = await import('./positioner.js');
      let attempts = 0;
      let online = false;
      __setAnchoredOverlayRuntimeLoaderForTesting(async () => {
        attempts += 1;
        if (!online) throw new Error('Positioning chunk unavailable');
        return { trackRect: runtime.trackRect, place: runtime.placeAnchoredSurface, placeSession: runtime.placeAnchoredSurfaceSession };
      });
      const host = await fixture<Host>(template);
      open(host);
      await waitUntil(() => attempts > 0, 'the popup asks for its position');
      await waitUntil(() => closed(host), 'the popup closes');
      await host.updateComplete;
      expect(closed(host)).to.equal(true);

      rest(host);
      await host.updateComplete;
      online = true;
      open(host);
      await waitUntil(() => !closed(host), 'the popup opens again');
      // wait-reason: the popup must stay open, so there is no event to wait for.
      await new Promise(resolve => setTimeout(resolve, 100));
      expect(closed(host), 'it stays open once it can be placed').to.equal(false);
    });
  }
});
