import { expect, fixture, html } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraToolCallBlock } from './tool-call-block.class.js';
import '../../lr-tool-call-block.js';

const headerOf = (el: LyraToolCallBlock): HTMLButtonElement => el.shadowRoot!.querySelector('[part="header"]')!;

describe('tool call block toggle request', () => {
  it('focuses and blurs the disclosure button through the host', async () => {
    const el = await fixture<LyraToolCallBlock>(html`<lr-tool-call-block name="search"></lr-tool-call-block>`);
    await focusByKeyboard(el);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('header');
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it('lets a listener veto or resolve a header toggle before it commits', async () => {
    const el = await fixture<LyraToolCallBlock>(html`<lr-tool-call-block name="t" call-id="c1"></lr-tool-call-block>`);
    const log: string[] = [];
    const flags: boolean[] = [];
    let mode: 'veto' | 'resolve' | 'allow' = 'veto';
    el.addEventListener('lr-toggle-request', (event) => {
      flags.push(event.cancelable, event.bubbles, event.composed);
      log.push(`request:${JSON.stringify(event.detail)}:${String(el.expanded)}`);
      if (mode === 'veto') event.preventDefault();
      if (mode === 'resolve') el.expanded = false;
    });
    el.addEventListener('lr-toggle', (event) => log.push(`toggle:${String(event.detail.expanded)}`));

    el.click();
    await el.updateComplete;
    expect(el.expanded).to.equal(false);
    expect(el.hasAttribute('expanded')).to.equal(false);
    expect(flags).to.deep.equal([true, true, true]);
    expect(log).to.deep.equal(['request:{"expanded":true,"callId":"c1","invocationId":"c1"}:false']);

    log.length = 0;
    mode = 'resolve';
    headerOf(el).click();
    await el.updateComplete;
    expect(el.expanded, 'a listener write of the current value wins over the proposal').to.equal(false);
    expect(log).to.deep.equal(['request:{"expanded":true,"callId":"c1","invocationId":"c1"}:false']);

    log.length = 0;
    mode = 'allow';
    const clickTargets: string[] = [];
    el.addEventListener('click', (event) => {
      clickTargets.push((event.composedPath()[0] as HTMLElement).getAttribute('part') ?? '');
    });
    el.click();
    await el.updateComplete;
    expect(el.expanded).to.equal(true);
    expect(headerOf(el).getAttribute('aria-expanded')).to.equal('true');
    expect(log).to.deep.equal(['request:{"expanded":true,"callId":"c1","invocationId":"c1"}:false', 'toggle:true']);
    expect(clickTargets).to.deep.equal(['header']);
  });

  it('leaves a replacement call collapsed when the old call retires during the request', async () => {
    const el = await fixture<LyraToolCallBlock>(html`
      <lr-tool-call-block name="Search" call-id="old-call" .result=${'Old result'}></lr-tool-call-block>
    `);
    const requests: string[] = [];
    const toggles: string[] = [];
    el.addEventListener('lr-toggle-request', event => { requests.push(event.detail.callId); });
    el.addEventListener('lr-toggle-request', () => {
      el.callId = 'new-call';
      el.result = 'New result';
    }, { once: true });
    el.addEventListener('lr-toggle', event => { toggles.push(event.detail.callId); });

    headerOf(el).click();
    await el.updateComplete;
    expect(requests).to.deep.equal(['old-call']);
    expect(toggles).to.deep.equal([]);
    expect(el.expanded).to.equal(false);
    expect(headerOf(el).getAttribute('aria-expanded')).to.equal('false');

    headerOf(el).click();
    await el.updateComplete;
    expect(requests).to.deep.equal(['old-call', 'new-call']);
    expect(toggles).to.deep.equal(['new-call']);
    expect(el.expanded).to.equal(true);
  });
});

it('queues host focus until the disclosure renders without replaying an early click', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-tool-call-block');
  el.name = 'Search';
  const events: string[] = [];
  el.addEventListener('click', event => { events.push(event.composedPath()[0] === el ? 'host' : 'header'); });
  el.addEventListener('lr-toggle', event => events.push(String(event.detail.expanded)));
  el.click();
  wrapper.append(el);
  el.focus({ preventScroll: true });
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('header');
  expect(events).to.deep.equal(['host']);
  expect(el.expanded).to.equal(false);
  el.click();
  await el.updateComplete;
  expect(events).to.deep.equal(['host', 'true', 'header']);
  expect(el.expanded).to.equal(true);
});
