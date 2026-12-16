import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-responsive-panel.js';
import type { LyraResponsivePanel } from './responsive-panel.class.js';

const dialogOf = (el: LyraResponsivePanel): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>('[part="panel"][role="dialog"], [data-native-modal-carrier]')!;
const describedNodes = (el: LyraResponsivePanel): Element[] => {
  const dialog = dialogOf(el);
  const elements = (dialog as unknown as { ariaDescribedByElements?: Element[] | null }).ariaDescribedByElements ?? [];
  const ids = (dialog.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
  const root = dialog.getRootNode() as ShadowRoot;
  return [...elements, ...ids.map(id => root.getElementById(id)).filter(node => node !== null)];
};
const describes = (el: LyraResponsivePanel, text: string): boolean =>
  describedNodes(el).some(node => node.textContent?.includes(text));

async function describedPanel(): Promise<{ wrapper: HTMLElement; el: LyraResponsivePanel }> {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <p id="panel-note">Filters apply to every chart.</p>
    <lr-responsive-panel mode="overlay" open label="Filters" aria-describedby="panel-note">Body</lr-responsive-panel>
  </div>`);
  const el = wrapper.querySelector('lr-responsive-panel')!;
  await waitUntil(() => describes(el, 'Filters apply'), 'the open panel is described by its host reference');
  return { wrapper, el };
}

describe('responsive panel description', () => {
  it('drops its description when the host reference is removed while the panel is open', async () => {
    const { el } = await describedPanel();
    el.removeAttribute('aria-describedby');
    await waitUntil(() => describedNodes(el).length === 0, 'the description was not withdrawn');
    expect(el.open).to.equal(true);
    expect(dialogOf(el).getAttribute('aria-label')).to.equal('Filters');
  });

  it('restores the description when the host reference returns', async () => {
    const { el } = await describedPanel();
    el.removeAttribute('aria-describedby');
    await waitUntil(() => describedNodes(el).length === 0);
    el.setAttribute('aria-describedby', 'panel-note');
    await waitUntil(() => describes(el, 'Filters apply'), 'the description was not restored');
  });

  it('keeps resolving its description after it moves into another document', async () => {
    const { wrapper, el } = await describedPanel();
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const other = frame.contentDocument!;
      other.body.append(wrapper);
      await el.updateComplete;
      el.open = true;
      await waitUntil(() => describes(el, 'Filters apply'), 'the adopted panel lost its description');
      expect(el.ownerDocument === other).to.equal(true);
    } finally {
      document.adoptNode(wrapper);
      frame.remove();
    }
  });
});

describe('responsive panel closing while it moves', () => {
  for (const move of ['into another container', 'out of the document'] as const) {
    it(`stays open when a close request listener moves the panel ${move}`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div><section></section>
        <lr-responsive-panel mode="overlay" open label="Filters">Body</lr-responsive-panel></div>`);
      const el = wrapper.querySelector('lr-responsive-panel')!;
      await el.updateComplete;
      const closed: string[] = [];
      el.addEventListener('lr-close', event => closed.push((event as CustomEvent<{ reason: string }>).detail.reason));
      el.addEventListener('lr-close-request', () => {
        if (move === 'into another container') wrapper.querySelector('section')!.append(el);
        else el.remove();
      }, { once: true });
      el.close('api');
      expect(closed).to.deep.equal([]);
      expect(el.open).to.equal(true);
      if (move === 'out of the document') wrapper.append(el);
      await el.updateComplete;
      el.close('api');
      expect(closed).to.deep.equal(['api']);
      expect(el.open).to.equal(false);
    });
  }
});

it('names itself from a header added while it was being moved', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <lr-responsive-panel mode="overlay" open>Body</lr-responsive-panel></div>`);
  const el = wrapper.querySelector('lr-responsive-panel')!;
  await el.updateComplete;
  const heading = document.createElement('h2');
  heading.slot = 'header';
  heading.textContent = 'Saved filters';
  el.append(heading);
  el.remove();
  await new Promise(resolve => setTimeout(resolve));
  wrapper.append(el);
  el.remove();
  wrapper.append(el);
  await waitUntil(() => dialogOf(el).getAttribute('aria-label') === 'Saved filters', 'the header did not name the panel');
});
