import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-tab-group.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';
import type { LyraTabGroup } from './tab-group.class.js';

const strip = (group: LyraTabGroup): string[] =>
  (group as unknown as { tabs: { slotName: string; label: string }[] }).tabs.map((tab) => `${tab.slotName}:${tab.label}`);

it('is not woken by changes inside a panel', async () => {
  const Native = window.MutationObserver;
  const delivered: Node[] = [];
  window.MutationObserver = class extends Native {
    constructor(callback: MutationCallback) {
      super((records, observer) => {
        delivered.push(...records.map((record) => record.target));
        callback(records, observer);
      });
    }
  };
  try {
    const outer = await fixture<LyraTabGroup>(html`<lr-tab-group>
      <lr-tab panel="live">Live</lr-tab>
      <lr-tab-panel name="live"><lr-tab-group>
        <lr-tab panel="deep">Deep</lr-tab>
        <lr-tab-panel name="deep"><p><span>0</span></p></lr-tab-panel>
      </lr-tab-group></lr-tab-panel>
    </lr-tab-group>`);
    await waitUntil(() => strip(outer).length === 1);
    const paragraph = outer.querySelector('p')!;
    const text = paragraph.firstElementChild!.firstChild as Text;
    delivered.length = 0;
    for (let tick = 1; tick <= 20; tick++) {
      text.data = `${tick}`;
      paragraph.className = `tick-${tick}`;
      paragraph.append(document.createElement('i'));
      await Promise.resolve();
    }
    await new Promise((resolve) => setTimeout(resolve));
    expect(delivered.filter((target) => paragraph.contains(target)).length).to.equal(0);
  } finally {
    window.MutationObserver = Native;
  }
});

it('still follows late tabs, their badges, renamed panels and nested groups', async () => {
  const outer = await fixture<LyraTabGroup>(html`<lr-tab-group>
    <lr-tab panel="one">One</lr-tab><lr-tab-panel name="one"></lr-tab-panel>
  </lr-tab-group>`);
  await waitUntil(() => strip(outer).length === 1);

  const late = document.createElement('lr-tab');
  late.setAttribute('panel', 'two');
  late.innerHTML = 'Two <span>1</span>';
  const panel = document.createElement('lr-tab-panel');
  outer.append(late, panel);
  await waitUntil(() => strip(outer)[1] === 'two:Two 1', 'the late tab');
  late.querySelector('span')!.firstChild!.nodeValue = '12';
  await waitUntil(() => strip(outer)[1] === 'two:Two 12', 'its new badge');
  panel.setAttribute('name', 'two');
  outer.show('two');
  await waitUntil(() => panel.hasAttribute('active') && panel.getClientRects().length > 0, 'the panel named later');

  const inner = document.createElement('lr-tab-group');
  inner.innerHTML = '<lr-tab panel="deep">Deep</lr-tab><lr-tab-panel name="deep">Text</lr-tab-panel>';
  panel.append(inner);
  await waitUntil(() => strip(inner)[0] === 'deep:Deep', 'the nested group');
  inner.querySelector('lr-tab')!.firstChild!.nodeValue = 'Deeper';
  await waitUntil(() => strip(inner)[0] === 'deep:Deeper', 'the nested label');

  late.remove();
  await waitUntil(() => strip(outer).length === 1, 'the removed tab');
  outer.querySelector('lr-tab')!.textContent = 'First';
  await waitUntil(() => strip(outer)[0] === 'one:First', 'the remaining tab');
});
