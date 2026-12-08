import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-callout.js';
import type { LyraCallout } from '../../lr-callout.js';

async function settle(el: LyraCallout): Promise<void> {
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  await el.updateComplete;
}

it('keeps an inline accent callout legible on the page instead of painting on-solid text', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-callout inline appearance="accent" variant="danger">Retry failed</lr-callout>
    <lr-callout inline appearance="outlined" variant="danger">Retry failed</lr-callout>
    <lr-callout appearance="accent" variant="danger">Retry failed</lr-callout>
  </div>`);
  const [inlineAccent, inlineOutlined, panelAccent] = Array.from(wrapper.querySelectorAll<LyraCallout>('lr-callout'));
  await Promise.all([inlineAccent!, inlineOutlined!, panelAccent!].map((el) => el.updateComplete));
  const quiet = (el: LyraCallout): string =>
    getComputedStyle(el.shadowRoot!.querySelector('[part="base"]')!).getPropertyValue('--lr-color-text-quiet');
  expect(getComputedStyle(inlineAccent!).color).to.equal(getComputedStyle(inlineOutlined!).color);
  expect(getComputedStyle(panelAccent!).color === getComputedStyle(inlineAccent!).color, 'the panel keeps on-solid text').to.equal(false);
  expect(quiet(inlineAccent!)).to.equal(quiet(inlineOutlined!));
});

it('keeps untinted quiet text on transparent inline callouts', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-callout inline variant="brand">Inline default</lr-callout>
    <lr-callout inline appearance="filled" variant="brand">Inline filled</lr-callout>
    <lr-callout inline appearance="outlined" variant="brand">Inline outlined</lr-callout>
    <lr-callout variant="brand">Panel default</lr-callout>
  </div>`);
  const [inlineDefault, inlineFilled, inlineOutlined, panelDefault] = Array.from(
    wrapper.querySelectorAll<LyraCallout>('lr-callout'),
  );
  await Promise.all([inlineDefault!, inlineFilled!, inlineOutlined!, panelDefault!].map((el) => el.updateComplete));
  const quiet = (el: LyraCallout): string =>
    getComputedStyle(el.shadowRoot!.querySelector('[part="base"]')!).getPropertyValue('--lr-color-text-quiet').trim();
  expect(quiet(inlineDefault!)).to.equal(quiet(inlineOutlined!));
  expect(quiet(inlineFilled!)).to.equal(quiet(inlineOutlined!));
  expect(quiet(panelDefault!) === quiet(inlineDefault!), 'tinted panels keep tinted quiet text').to.equal(false);
});

it('hands focus on to the next target when closable is revoked from a focused close button', async () => {
  const host = await fixture<HTMLDivElement>(html`<div>
    <lr-callout closable>Message</lr-callout>
    <button id="after-callout">After</button>
  </div>`);
  const el = host.querySelector<LyraCallout>('lr-callout')!;
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!);
  el.closable = false;
  await el.updateComplete;
  expect(document.activeElement?.id).to.equal('after-callout');
  expect(el.open).to.equal(true);
});

it('does not announce on a reconnect when the first mount was closed', async () => {
  const el = document.createElement('lr-callout') as LyraCallout;
  el.announce = true;
  el.open = false;
  el.textContent = 'Nothing new';
  document.body.append(el);
  try {
    await settle(el);
    const added: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if ((record.target as Element).hasAttribute?.(ANNOUNCEMENT_SINK_ATTRIBUTE)) {
          for (const node of record.addedNodes) added.push(node.textContent ?? '');
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    el.remove();
    el.open = true;
    document.body.append(el);
    await settle(el);
    await settle(el);
    for (const record of observer.takeRecords()) {
      if ((record.target as Element).hasAttribute?.(ANNOUNCEMENT_SINK_ATTRIBUTE)) {
        for (const node of record.addedNodes) added.push(node.textContent ?? '');
      }
    }
    observer.disconnect();
    expect(added).to.deep.equal([]);
  } finally {
    el.remove();
  }
});

it('keeps the server heading semantics through a hydrating first render, then defers to a slotted heading', async () => {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-callout') as LyraCallout;
  // A pre-existing shadow root is the hydration signal LyraElement reads on first connect.
  el.attachShadow({ mode: 'open' });
  el.innerHTML = '<h2 slot="heading">Update</h2>Message';
  host.append(el);
  await el.updateComplete;
  const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part="heading"]')!;
  expect(wrapper.getAttribute('role'), 'the server cannot see the slotted heading').to.equal('heading');
  await waitUntil(() => !wrapper.hasAttribute('role') && !wrapper.hasAttribute('aria-level'), 'the corrective update drops the wrapper heading');
});

it('keeps long actions within the callout body at a narrow allocation', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 240px">
    <lr-callout><span>Saved</span><span slot="actions">${'W'.repeat(80)}</span></lr-callout>
  </div>`);
  const el = wrapper.querySelector<LyraCallout>('lr-callout')!;
  await el.updateComplete;
  const body = el.shadowRoot!.querySelector('[part="body"]')!.getBoundingClientRect();
  const actions = el.shadowRoot!.querySelector('[part="actions"]')!.getBoundingClientRect();
  expect(actions.width <= body.width + 0.5, `actions ${actions.width} within body ${body.width}`).to.equal(true);
});
