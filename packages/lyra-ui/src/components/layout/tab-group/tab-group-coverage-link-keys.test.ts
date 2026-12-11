import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraTabGroup } from '../../lr-tab-group.js';
import '../../lr-tab-group.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';

const control = (group: LyraTabGroup, name: string): HTMLElement =>
  group.shadowRoot!.querySelector<HTMLElement>(`[part="tab"][data-slot="${name}"]`)!;

describe('lr-tab-group link tabs under automatic activation', () => {
  it('follows a focused link tab on Space through its own native activation', async () => {
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group>
      <lr-tab panel="a">Local</lr-tab><lr-tab panel="b" href="#b">Linked</lr-tab>
      <lr-tab-panel name="a">Local panel</lr-tab-panel><lr-tab-panel name="b">Linked panel</lr-tab-panel>
    </lr-tab-group>`);
    const clicks: string[] = [];
    // Keep the test page in place: record the native activation the tab group performs.
    group.addEventListener('click', (event) => {
      clicks.push((event.composedPath()[0] as HTMLElement).getAttribute('data-slot') ?? '');
      event.preventDefault();
    });
    const link = control(group, 'b');
    expect(link.localName).to.equal('a');
    await focusByKeyboard(link);
    await sendKeys({ press: 'Space' });
    await group.updateComplete;
    expect(clicks).to.deep.equal(['b']);
    expect(group.active).to.equal('b');
    expect(link.getAttribute('aria-selected')).to.equal('true');
  });

  it('leaves Shift+Enter on a link tab to the browser', async () => {
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group>
      <lr-tab panel="a">Local</lr-tab><lr-tab panel="b" href="#b">Linked</lr-tab>
    </lr-tab-group>`);
    const link = control(group, 'b');
    await focusByKeyboard(link);
    // A real Shift+Enter would open a browser window, so the keydown is dispatched directly.
    const event = new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, composed: true, cancelable: true });
    link.dispatchEvent(event);
    await group.updateComplete;
    expect([event.defaultPrevented, group.active]).to.deep.equal([false, 'a']);
    expect(group.shadowRoot!.activeElement === link).to.equal(true);
  });
});
