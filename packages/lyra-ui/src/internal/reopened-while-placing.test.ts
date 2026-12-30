import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import '../components/lr-combobox.js';
import '../components/lr-select.js';
import { __setAnchoredOverlayRuntimeLoaderForTesting, type AnchoredOverlayRuntime } from './anchored-overlay-runtime.js';

type Host = HTMLElement & { updateComplete: Promise<boolean>; open: boolean; inputValue: string; show(): Promise<void> };
type Place = AnchoredOverlayRuntime['place'];

const templates = {
  combobox: html`<lr-combobox label="Fruit"><lr-option value="a">Apple</lr-option></lr-combobox>`,
  select: html`<lr-select label="Fruit"><lr-option value="a">Apple</lr-option></lr-select>`,
};

/** Closes the list for a moment: every way ends with an open list after the pending update. */
const interruptions: Record<string, (host: Host) => void> = {
  'reopened before the update': (host) => {
    queueMicrotask(() => { host.open = true; });
    host.open = false;
  },
  'kept open by a cancelled lr-hide': (host) => {
    host.addEventListener('lr-hide', (event) => event.preventDefault(), { once: true });
    host.open = false;
  },
  'reopened by an lr-hide listener': (host) => {
    host.addEventListener('lr-hide', () => { host.open = true; }, { once: true });
    host.open = false;
  },
};

/** Opens a list whose positioning code is held back until the returned `load` is called. */
async function openWhileLoading(host: Host, wrap: (place: Place) => Place | PropertyDescriptor) {
  const { placeAnchoredSurface, trackRect } = await import('./positioner.js');
  let load!: () => void;
  const held = new Promise<void>((resolve) => { load = resolve; });
  const wrapped = wrap(placeAnchoredSurface);
  const runtime = Object.defineProperty(
    { trackRect }, 'place', typeof wrapped === 'function' ? { value: wrapped } : wrapped,
  ) as AnchoredOverlayRuntime;
  __setAnchoredOverlayRuntimeLoaderForTesting(() => held.then(() => runtime));
  const events: string[] = [];
  for (const name of ['lr-show', 'lr-after-show']) host.addEventListener(name, () => events.push(name));
  const shown = host.show();
  await host.updateComplete;
  return { load, shown, events };
}

const listbox = (host: Host): HTMLElement => host.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;

async function expectVisible(host: Host): Promise<void> {
  await waitUntil(() => listbox(host).hasAttribute('data-positioned'), 'the open list is placed');
  await waitUntil(() => getComputedStyle(listbox(host)).visibility === 'visible', 'the open list is visible');
  expect(host.open).to.equal(true);
}

describe('a list that is closed and open again while it is being placed', () => {
  afterEach(() => {
    fixtureCleanup();
    __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
  });

  for (const name of ['combobox', 'select'] as const) {
    for (const [how, interrupt] of Object.entries(interruptions)) {
      it(`shows an lr-${name} ${how}`, async () => {
        const host = await fixture<Host>(templates[name]);
        let interrupted = false;
        const once = (): void => {
          if (!interrupted) interrupt(host);
          interrupted = true;
        };
        // The list is closed at the moment when each component continues after the wait.
        const { load, shown, events } = await openWhileLoading(host, (place) => name === 'combobox'
          ? { get: () => { once(); return place; } }
          : (anchor, popup, options) => place(anchor, popup, {
              ...options,
              onPlaced: (result) => { options?.onPlaced?.(result); once(); },
            }));
        load();
        await waitUntil(() => interrupted);
        await expectVisible(host);
        await shown;
        expect(events).to.deep.equal(['lr-show', 'lr-after-show']);
      });
    }

    it(`places an lr-${name} again that is reopened after a failed placement`, async () => {
      const host = await fixture<Host>(templates[name]);
      let attempts = 0;
      const { load, shown, events } = await openWhileLoading(host, (place) => (anchor, popup, options) => {
        if (attempts++ > 0) return place(anchor, popup, options);
        // The select reads the failure one microtask later, so its list closes after the report.
        if (name === 'select') options?.onFailed?.();
        interruptions['reopened before the update']!(host);
        if (name === 'combobox') options?.onFailed?.();
        return () => undefined;
      });
      load();
      await waitUntil(() => attempts > 0);
      await expectVisible(host);
      await shown;
      expect(attempts).to.equal(2);
      expect(events.filter((event) => event === 'lr-show').length).to.equal(1);
    });
  }

  it('shows an lr-combobox whose query was too short for a moment', async () => {
    const host = await fixture<Host>(html`<lr-combobox label="Fruit" min-query-length="2" .inputValue=${'ap'}>
      <lr-option value="a">Apple</lr-option></lr-combobox>`);
    const { load, shown, events } = await openWhileLoading(host, (place) => place);
    load();
    await shown;
    host.inputValue = 'a';
    expect(host.open).to.equal(false);
    host.inputValue = 'ap';
    host.open = true;
    await host.updateComplete;
    await expectVisible(host);
    expect(events).to.deep.equal(['lr-show', 'lr-after-show']);
  });
});
