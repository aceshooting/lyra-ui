import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import '../../lr-segmented.js';
import type { LyraSegmented } from './segmented.class.js';
import { segmentButtons } from '../../../../test/segmented-fixtures.js';

const items = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }];

it('selects the value assigned just before the click and follows replaced items', async () => {
  const el = await fixture<LyraSegmented>(html`<lr-segmented layout="scroll" .items=${items} value="a"></lr-segmented>`);
  let changes = 0;
  el.addEventListener('lr-change', () => { changes += 1; });
  el.value = 'b';
  segmentButtons(el)[1]!.click();
  await el.updateComplete;
  expect([el.value, changes]).to.deep.equal(['b', 0]);
  for (const next of [items, [items[0]!, { value: 'b', label: 'B', disabled: true }], [items[0]!], items]) {
    el.items = next.map((item) => ({ ...item }));
    await el.updateComplete;
  }
  expect(el.value).to.equal('b');
});

it('releases scroll measurement across removal, layout changes and adoption', async () => {
  const el = await fixture<LyraSegmented>(html`<lr-segmented layout="scroll" style="inline-size: 60px" .items=${items}></lr-segmented>`);
  await nextFrame();
  await nextFrame();
  el.items = [...items];
  await el.updateComplete;
  const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Destination"></iframe>`);
  frame.contentDocument!.body.append(frame.contentDocument!.adoptNode(el));
  await el.updateComplete;
  el.items = [];
  await el.updateComplete;
  el.items = [...items];
  await el.updateComplete;
  el.remove();
  await nextFrame();
  await nextFrame();
  expect(segmentButtons(el)).to.have.lengthOf(2);
});
