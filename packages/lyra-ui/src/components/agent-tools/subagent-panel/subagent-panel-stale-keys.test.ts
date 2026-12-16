import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-subagent-panel.js';
import type { LyraSubagentPanel, SubagentRun } from '../../lr-subagent-panel.js';

const runs: SubagentRun[] = [
  { id: 'research', label: 'Researcher', status: 'running' },
  { id: 'writer', parentId: 'research', label: 'Writer', status: 'running' },
];
const press = (target: Element, key: string): boolean => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
};

it('handles tree keys before any run was focused, and none from a removed run', async () => {
  const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel .runs=${runs}></lr-subagent-panel>`);
  const activated: string[] = [];
  el.addEventListener('lr-run-activate', (event) => { activated.push((event as CustomEvent<{ runId: string }>).detail.runId); });
  const item = el.shadowRoot!.querySelector('[data-run-id="writer"]')!;
  expect(press(item, 'ArrowLeft')).to.equal(true);
  expect(press(item, 'Enter')).to.equal(true);
  expect(activated).to.deep.equal(['writer']);

  const stale = item.cloneNode() as HTMLElement;
  stale.dataset['runId'] = 'gone';
  item.parentElement!.append(stale);
  expect(press(stale, 'Enter')).to.equal(false);
  const tree = item.parentElement!;
  stale.remove();
  el.runs = [];
  await el.updateComplete;
  expect(press(tree, 'ArrowDown')).to.equal(false);
  expect(activated).to.deep.equal(['writer']);
});
