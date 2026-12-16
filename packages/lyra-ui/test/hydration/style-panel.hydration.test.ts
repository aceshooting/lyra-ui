import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import { setColorScheme } from '../wtr-media.js';
import type { LyraStylePanel } from '../../src/components/lr-style-panel.js';
import type { LyraSelect } from '../../src/components/lr-select.js';

it('serves opt-in appearance controls and hydrates their labels and current values', async () => {
  const template = html`<lr-style-panel axes="contrast motion typography chart-palette"></lr-style-panel>`;
  const server = await ssrStaticDocument(template);
  const selector = 'lr-select[part="contrast"]';
  const root = server.querySelector('lr-style-panel')!.shadowRoot!;
  expect(root.querySelector(selector)?.shadowRoot?.textContent).to.include('Contrast');
  expect(root.querySelectorAll('[part="chart-palette-preview"] span').length).to.equal(8);

  const panel = await ssrFixture<LyraStylePanel>(template);
  const contrast = panel.shadowRoot!.querySelector<LyraSelect>(selector)!;
  await contrast.updateComplete;
  expect(contrast.label).to.equal('Contrast');
  expect(contrast.value).to.equal('system');
  expect(panel.shadowRoot!.querySelector<LyraSelect>('[part="chart-palette"]')?.value).to.equal('automatic');
});

it('preserves a host language control in the appearance launcher through hydration', async () => {
  const flags = '/dist/components/lr-flag.js';
  const peer = '/dist/components/media/flag/flag-peer.js';
  const { setFlagUrlResolver } = await import(flags) as typeof import('../../src/components/lr-flag.js');
  const { registerLyraFlagPeer } = await import(peer) as typeof import('../../src/components/media/flag/flag-peer.js');
  let finish!: (value: string | undefined) => void;
  const image = new Promise<string | undefined>(resolve => { finish = resolve; });
  // Keep the hidden fallback's optional image pending across both renders.
  setFlagUrlResolver(() => image);
  try {
    const template = html`<lr-style-panel layout="launcher" axes="mode" without-reset>
      <button slot="language">Choose language</button>
    </lr-style-panel>`;
    const server = await ssrStaticDocument(template);
    const host = server.querySelector('lr-style-panel')!;
    expect(host.shadowRoot!.querySelector('slot[name="language"] lr-locale-picker')).to.exist;
    expect(host.querySelector('[slot="language"]')?.textContent).to.equal('Choose language');

    const panel = await ssrFixture<LyraStylePanel>(template);
    const slot = panel.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="language"]')!;
    expect(slot.assignedElements().map(element => element.textContent)).to.deep.equal(['Choose language']);
  } finally {
    setFlagUrlResolver(registerLyraFlagPeer());
    finish(undefined);
  }
});

it('hydrates a single-language launcher with only the application end control after its launchers', async () => {
  const template = html`<lr-style-panel layout="launcher" axes="mode" without-language without-reset disabled>
    <button slot="end">Account</button>
  </lr-style-panel>`;
  const server = await ssrStaticDocument(template);
  const root = server.querySelector('lr-style-panel')!.shadowRoot!;
  expect(root.querySelectorAll('slot[name="language"], lr-locale-picker').length).to.equal(0);
  expect(root.querySelector('slot[name="end"]')?.parentElement?.hasAttribute('inert')).to.equal(true);
  const panel = await ssrFixture<LyraStylePanel>(template);
  const end = panel.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="end"]')!;
  expect(end.assignedElements()[0]?.textContent).to.equal('Account');
  expect(end.parentElement?.inert).to.equal(true);
});

it('hydrates the mode launcher of an unset mode on a dark system without a mismatch, then follows the system', async () => {
  await setColorScheme('dark');
  try {
    const panel = await ssrFixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" axes="mode" without-reset without-language></lr-style-panel>`);
    // After hydration the launcher offers the opposite of the dark system scheme.
    await waitUntil(() => panel.shadowRoot!.querySelector('lr-icon-button')?.getAttribute('label') === 'Light',
      'the mode launcher follows the dark system scheme after hydration');
  } finally {
    await setColorScheme('light');
  }
});
