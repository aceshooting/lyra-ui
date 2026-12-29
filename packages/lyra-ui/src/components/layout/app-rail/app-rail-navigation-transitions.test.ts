import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-app-rail.js';
import '../../lr-app-rail-group.js';
import '../../lr-app-rail-item.js';

afterEach(() => resetMouse());

it('keeps a mobile rail open for modified link navigation and closes it for ordinary activation', async () => {
  const rail = await fixture<HTMLElementTagNameMap['lr-app-rail']>(html`
    <lr-app-rail mobile-breakpoint="2000px" label="Navigation">
      <lr-app-rail-item href="#details">Details</lr-app-rail-item>
    </lr-app-rail>`);
  await waitUntil(() => rail.mode === 'mobile');
  rail.open = true;
  await rail.updateComplete;
  const item = rail.querySelector('lr-app-rail-item')!;
  const link = item.shadowRoot!.querySelector('a')!;
  const actions: string[] = [];
  link.addEventListener('click', event => {
    event.preventDefault();
    actions.push(event.ctrlKey ? 'modified' : 'ordinary');
  });
  item.addEventListener('lr-activate', () => actions.push('activate'));
  rail.addEventListener('lr-toggle', event => actions.push(String(event.detail.expanded)));
  const clickLink = async () => {
    const rect = link.getBoundingClientRect();
    await sendMouse({ type: 'click', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
  };
  await waitUntil(() => {
    const rect = link.getBoundingClientRect();
    return item.shadowRoot!.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2) === link ||
      link.contains(item.shadowRoot!.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
  });
  // A click aimed at a drawer that still slides in can land beside the link.
  await Promise.all(rail.shadowRoot!.getAnimations().map(animation => animation.finished));
  await sendKeys({ down: 'Control' });
  try {
    await clickLink();
  } finally {
    await sendKeys({ up: 'Control' });
  }
  expect(actions).to.deep.equal(['modified']);
  expect(rail.open).to.equal(true);
  await clickLink();
  expect(actions).to.have.members(['modified', 'ordinary', 'activate', 'false']);
  expect(rail.open).to.equal(false);
});

it('applies the destination rail presentation to a moved group and its nested item labels', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <lr-app-rail force-mode="full"><lr-app-rail-group heading="Navigation">
      <lr-app-rail-item>Reports</lr-app-rail-item>
    </lr-app-rail-group></lr-app-rail>
    <lr-app-rail force-mode="icon-only"></lr-app-rail>
  </div>`);
  const [full, compact] = [...wrapper.querySelectorAll('lr-app-rail')];
  const group = wrapper.querySelector('lr-app-rail-group')!;
  const item = group.querySelector('lr-app-rail-item')!;
  const label = item.shadowRoot!.querySelector('[part="label"]')!;
  await waitUntil(() => full!.mode === 'full' && compact!.mode === 'icon-only');
  expect(getComputedStyle(label).position).not.to.equal('absolute');
  compact!.append(group);
  await waitUntil(() => group.hasAttribute('icon-only') && getComputedStyle(label).position === 'absolute');
  full!.append(group);
  await waitUntil(() => !group.hasAttribute('icon-only') && getComputedStyle(label).position !== 'absolute');
  expect(item.closest('lr-app-rail') === full).to.equal(true);
});
