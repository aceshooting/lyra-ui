import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraSplitPanel } from '../../src/components/lr-split-panel.js';
import type { LyraDetails } from '../../src/components/lr-details.js';

it('hydrates a split panel narrower than its stack breakpoint and then stacks it', async () => {
  const el = await ssrFixture<LyraSplitPanel>(html`<lr-split-panel stack-breakpoint="600px"
    style="inline-size:300px;block-size:100px"></lr-split-panel>`);
  await waitUntil(() => el.stacked, 'stacks after hydration');
  expect(el.hasAttribute('stacked')).to.equal(true);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part~="divider"]')!.hasAttribute('inert')).to.equal(true);
});

it('hydrates a closed lazy details panel without its body slot', async () => {
  const el = await ssrFixture<LyraDetails>(html`<lr-details lazy summary="Report"><p>Body</p></lr-details>`);
  expect(el.shadowRoot!.querySelector('[part="content"] slot:not([name])') === null).to.equal(true);
  await el.show();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="content"] slot:not([name])') === null).to.equal(false);
});
