import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { LyraSubagentPanel, type SubagentRun } from '../../lr-subagent-panel.js';

class DeferredRunPanel extends LyraSubagentPanel {
  navigationReady?: Promise<void>;

  protected override async getUpdateComplete(): Promise<boolean> {
    const updated = await super.getUpdateComplete();
    await this.navigationReady;
    return updated;
  }
}
customElements.define('deferred-run-panel', DeferredRunPanel);

const runs: readonly SubagentRun[] = [
  { id: 'first', label: 'First run', status: 'running' },
  { id: 'second', label: 'Second run', status: 'done' },
];

it('preserves application focus transferred while a run-tree arrow move is pending', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <deferred-run-panel .runs=${runs}></deferred-run-panel>
    <button type="button">Continue outside the run tree</button>
  </div>`);
  const panel = wrapper.querySelector<DeferredRunPanel>('deferred-run-panel')!;
  const outside = wrapper.querySelector<HTMLButtonElement>('button')!;
  const item = (id: string) => panel.shadowRoot!.querySelector<HTMLElement>(`[role="treeitem"][data-run-id="${id}"]`)!;
  await focusByKeyboard(item('first'));
  let release!: () => void;
  panel.navigationReady = new Promise<void>((resolve) => { release = resolve; });
  let navigationHandled = false;
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown') return;
    navigationHandled = event.isTrusted && event.defaultPrevented;
    // The host application can deliberately redirect focus after the inner tree handles the key.
    outside.focus({ preventScroll: true });
  }, { once: true });
  try {
    await sendKeys({ press: 'ArrowDown' });
    expect(navigationHandled).to.equal(true);
    expect(document.activeElement === outside).to.equal(true);
  } finally {
    release();
    panel.navigationReady = undefined;
  }
  await panel.updateComplete;
  expect(document.activeElement === outside).to.equal(true);

  let continued = 0;
  outside.addEventListener('click', () => { continued++; });
  await sendKeys({ press: 'Enter' });
  expect(continued).to.equal(1);

  await focusByKeyboard(item('first'));
  await sendKeys({ press: 'ArrowDown' });
  await waitUntil(() => panel.shadowRoot!.activeElement === item('second'), 'fresh navigation still moves focus');
  const activated: string[] = [];
  panel.addEventListener('lr-run-activate', (event) => { activated.push(event.detail.runId); });
  await sendKeys({ press: 'Enter' });
  expect(activated).to.deep.equal(['second']);
});
