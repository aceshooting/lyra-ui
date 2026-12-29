import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { withClipboard } from '../../../../test/clipboard.js';
import '../../lr-copy-button.js';
import type { LyraCopyButton } from './copy-button.class.js';

const busy = (el: LyraCopyButton): boolean => el.shadowRoot!.querySelector('[aria-busy="true"]') !== null ||
  el.shadowRoot!.querySelector('lr-icon-button')?.shadowRoot?.querySelector('[aria-busy="true"]') != null;

it('renders an initially undefined value with or without a provider', async () => {
  const written: string[] = [];
  await withClipboard({ writeText: async (text: string) => { written.push(text); } }, async () => {
    for (const provider of [undefined, () => 'provided']) {
      const el = await fixture<LyraCopyButton>(html`<lr-copy-button tooltip="none"
        .value=${undefined} .valueProvider=${provider}></lr-copy-button>`);
      expect(el.shadowRoot!.querySelector('[part~="base"]') !== null).to.equal(true);
      const outcome = oneEvent(el, provider ? 'lr-copy' : 'lr-error');
      el.click();
      await outcome;
    }
    expect(written).to.deep.equal(['provided']);
  });
});

it('returns to rest without reporting a copy when its provider is replaced while it works', async () => {
  const written: string[] = [];
  await withClipboard({ writeText: async (text: string) => { written.push(text); } }, async () => {
    let finish!: (text: string) => void;
    const el = await fixture<LyraCopyButton>(html`<lr-copy-button tooltip="none"
      .valueProvider=${() => new Promise<string>(resolve => { finish = resolve; })}></lr-copy-button>`);
    const reports: string[] = [];
    for (const name of ['lr-copy', 'lr-error']) el.addEventListener(name, () => reports.push(name));
    el.click();
    await waitUntil(() => busy(el), 'the pending provider was not shown');
    el.valueProvider = () => 'replacement';
    finish('obsolete');
    await waitUntil(() => !busy(el), 'the button stayed busy');
    expect(reports).to.deep.equal([]);
    expect(written).to.deep.equal([]);
    const copied = oneEvent(el, 'lr-copy');
    el.click();
    await copied;
    expect(written).to.deep.equal(['replacement']);
  });
});

it('reports an error when its provider returns no text', async () => {
  await withClipboard({ writeText: async () => {} }, async () => {
    const el = await fixture<LyraCopyButton>(html`<lr-copy-button tooltip="none"></lr-copy-button>`);
    for (const provider of [() => '', async () => '', async () => 7 as unknown as string]) {
      el.valueProvider = provider;
      const failed = oneEvent(el, 'lr-error');
      el.click();
      await failed;
      await waitUntil(() => !busy(el));
    }
    el.valueProvider = () => 'text';
    const copied = oneEvent(el, 'lr-copy');
    el.click();
    await copied;
  });
});

it('returns to rest without copying when the provider itself makes its request obsolete', async () => {
  const written: string[] = [];
  await withClipboard({ writeText: async (text: string) => { written.push(text); } }, async () => {
    const el = await fixture<LyraCopyButton>(html`<lr-copy-button tooltip="none"></lr-copy-button>`);
    const reports: string[] = [];
    for (const name of ['lr-copy', 'lr-error']) el.addEventListener(name, () => reports.push(name));
    for (const change of [() => { el.disabled = true; }, () => { el.value = 'fixed'; }]) {
      Object.assign(el, { disabled: false, value: '', valueProvider: () => { change(); return 'obsolete'; } });
      await el.updateComplete;
      el.click();
      await waitUntil(() => !busy(el));
      await el.updateComplete;
      expect([busy(el), reports, written]).to.deep.equal([false, [], []]);
    }
  });
});

for (const [name, assign] of [
  ['value', (el: LyraCopyButton) => { el.value = 'new'; }],
  ['value over a running copy', (el: LyraCopyButton) => { el.click(); el.value = 'new'; }],
  ['provider over a pending one', (el: LyraCopyButton) => {
    Object.assign(el, { value: '', valueProvider: () => new Promise<string>(() => {}) });
    el.click();
    el.valueProvider = () => 'new';
  }],
] as const) {
  it(`reports the copy of a source assigned just before the click: ${name}`, async () => {
    const settle: (() => void)[] = [];
    await withClipboard({ writeText: () => new Promise<void>((resolve) => { settle.push(resolve); }) }, async () => {
      const el = await fixture<LyraCopyButton>(html`<lr-copy-button tooltip="none" value="old"></lr-copy-button>`);
      const copied: string[] = [];
      el.addEventListener('lr-copy', (event) => copied.push(event.detail.text));
      assign(el);
      el.click();
      await el.updateComplete;
      await waitUntil(() => settle.length > 0);
      for (const resolve of settle) resolve();
      await waitUntil(() => copied.length > 0, 'the new copy is reported');
      expect(copied).to.deep.equal(['new']);
      expect(el.matches(':state(success)')).to.equal(true);
      el.value = 'later';
      await el.updateComplete;
      expect(el.matches(':state(success)'), 'a later source clears the feedback').to.equal(false);
    });
  });
}

it('keeps the failure of a missing source assigned just before the click', async () => {
  const el = await fixture<LyraCopyButton>(html`<lr-copy-button tooltip="none" value="old"></lr-copy-button>`);
  el.from = 'no-such-element';
  el.click();
  await el.updateComplete;
  expect(el.matches(':state(error)')).to.equal(true);
});
