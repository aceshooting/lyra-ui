import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';

// A hydrated host moved in the same task as its hydrating update (a disconnect and reconnect
// before the post-hydration task runs) must still run its deferred browser-only seeds and the
// corrective render: these seeds run once, so nothing on reconnect would repeat them.

interface UpdatingHost extends HTMLElement {
  updateComplete: Promise<boolean>;
}

/** Waits for the host's hydrating update, then re-inserts it in place within the same task. */
const moveAfterHydratingUpdate = (selector: string) => async (container: HTMLElement): Promise<void> => {
  const host = container.querySelector<UpdatingHost>(selector)!;
  await host.updateComplete;
  host.parentNode!.insertBefore(host, host.nextSibling);
  expect(host.isConnected, `${selector} is back in the document after the move`).to.equal(true);
};

describe('hydrated host moved before its post-hydration corrections', () => {
  it('lr-widget still restores a persisted collapsed preference after a same-task move', async () => {
    const key = 'lr-widget:hydration-same-task-move';
    localStorage.setItem(key, JSON.stringify({ collapsed: true }));
    try {
      const widget = await ssrFixture<UpdatingHost & { collapsed: boolean }>(
        html`<lr-widget label="Sales" storage-key="hydration-same-task-move" collapsible>Body</lr-widget>`,
        { afterHydrate: moveAfterHydratingUpdate('lr-widget') },
      );
      expect(widget.collapsed).to.equal(true);
    } finally {
      localStorage.removeItem(key);
    }
  });

  it('lr-source-card still offers its show-more toggle after a same-task move', async () => {
    const card = await ssrFixture<UpdatingHost>(
      html`<lr-source-card heading="Handbook"><p slot="excerpt">Short excerpt</p><p slot="full">The complete passage</p></lr-source-card>`,
      { afterHydrate: moveAfterHydratingUpdate('lr-source-card') },
    );
    const toggle = card.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]');
    expect(toggle !== null, 'the toggle rendered after the corrective update').to.equal(true);
  });

  it('lr-details still collapses its fallback summary after a same-task move', async () => {
    const details = await ssrFixture<UpdatingHost>(
      html`<lr-details open><span slot="summary">Shipping</span>Ships in two days</lr-details>`,
      { afterHydrate: moveAfterHydratingUpdate('lr-details') },
    );
    const content = details.shadowRoot!.querySelector('.summary-content')!;
    expect([...content.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent!.trim()).join('')).to.equal('');
  });
});
