import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { oncePerPage } from '../../../../test/once-per-page.js';
import '../../lr-style-panel.js';
import type { LyraStylePanel } from '../../lr-style-panel.js';

// The controls must not be registered before the panel is in the frame, so this file imports nothing else.
it('upgrades controls that arrive after a panel was placed in a frame', async function () {
  oncePerPage(this);
  const frame = await fixture<HTMLIFrameElement>(html`<iframe style="inline-size:480px;block-size:320px"></iframe>`);
  const doc = frame.contentDocument!;
  const panel = document.createElement('lr-style-panel') as LyraStylePanel;
  panel.axes = 'mode look';
  doc.body.append(panel);
  expect(customElements.get('lr-segmented')).to.equal(undefined);
  await panel.updateComplete;
  await waitUntil(() => customElements.get('lr-segmented') && customElements.get('lr-select'), 'the controls are registered');
  await panel.updateComplete;

  const root = panel.shadowRoot!;
  const controls = [...root.querySelectorAll<HTMLElement>('[part="mode"], [part="look"]')];
  expect(controls.map((control) => control.localName)).to.deep.equal(['lr-segmented', 'lr-select']);
  for (const control of controls) {
    expect(control.matches(':defined'), control.localName).to.equal(true);
    expect(control.shadowRoot !== null, control.localName).to.equal(true);
    expect(control.ownerDocument === doc, control.localName).to.equal(true);
  }
  expect((controls[0] as HTMLElement & { items: unknown[] }).items.length, 'keeps the properties given before').to.be.greaterThan(1);
  expect(root.querySelectorAll('lr-option:not(:defined)').length).to.equal(0);

  panel.focus();
  await waitUntil(() => root.activeElement !== null, 'the panel takes the focus');
  const before = doc.documentElement.getAttribute('data-lr-mode');
  const option = controls[0]!.shadowRoot!.querySelectorAll<HTMLElement>('[role="radio"], button');
  option[option.length - 1]!.click();
  await panel.updateComplete;
  expect(doc.documentElement.getAttribute('data-lr-mode')).not.to.equal(before);

  panel.remove();
  doc.body.append(panel);
  await panel.updateComplete;
  expect(controls.every((control) => control.isConnected && control.matches(':defined'))).to.equal(true);
});
