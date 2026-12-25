import { expect, fixture, html } from '@open-wc/testing';
import { html as litHtml } from 'lit';
import '../../lr-tool-result-view.js';
import type { LyraToolResultView } from '../../lr-tool-result-view.js';
import { clearToolRenderers, registerToolRenderer } from './registry.js';

afterEach(() => { clearToolRenderers(); });

const base = (el: LyraToolResultView): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;

it('renders the replacement tool after reconnection when a renderer retargets and removes the view', async () => {
  const el = document.createElement('lr-tool-result-view');
  let firstRuns = 0;
  registerToolRenderer('first', { render: () => {
    firstRuns += 1;
    el.toolName = 'second';
    el.remove();
    return litHtml`<p>first</p>`;
  } });
  registerToolRenderer('second', { render: () => litHtml`<p>second</p>` });
  const parent = await fixture<HTMLElement>(html`<div></div>`);
  el.toolName = 'first';
  parent.append(el);
  await el.updateComplete;
  expect(el.isConnected).to.equal(false);
  expect(firstRuns).to.equal(1);
  parent.append(el);
  await el.updateComplete;
  expect(base(el).textContent).to.contain('second');
  expect(firstRuns).to.equal(1);
});
