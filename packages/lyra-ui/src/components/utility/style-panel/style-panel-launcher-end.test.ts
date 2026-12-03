import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-style-panel.js';
import '../../media/flag/flag-peer.js';
import type { LyraStylePanel } from './style-panel.class.js';

it('omits language on request and keeps application controls in launcher order and size scope', async () => {
  const panel = await fixture<LyraStylePanel>(html`
    <lr-style-panel layout="launcher" axes="mode" without-reset without-language>
      <button slot="language">Language</button>
      <button slot="end">Currency</button><button slot="end">Account</button>
    </lr-style-panel>
  `);
  const root = panel.shadowRoot!;
  const end = root.querySelector<HTMLSlotElement>('slot[name="end"]')!;
  const buttons = Array.from(panel.querySelectorAll('button[slot="end"]'));
  expect(root.querySelectorAll('slot[name="language"], lr-locale-picker').length).to.equal(0);
  expect(panel.querySelector('button[slot="language"]')!.getClientRects().length).to.equal(0);
  expect(end.assignedElements().map(element => element.textContent)).to.deep.equal(['Currency', 'Account']);
  const group = root.querySelector<HTMLElement>('[role="group"]')!;
  group.style.setProperty('--_lr-touch-target-min', '43px');
  expect(getComputedStyle(buttons[0]!).getPropertyValue('--lr-icon-button-size-scope').trim()).to.equal('43px');
  expect(getComputedStyle(end.parentElement!).display).to.equal('contents');
  expect(buttons[0]!.getBoundingClientRect().right).to.be.at.most(buttons[1]!.getBoundingClientRect().left);

  panel.withoutLanguage = false;
  await panel.updateComplete;
  const language = root.querySelector<HTMLSlotElement>('slot[name="language"]')!;
  expect(language.assignedElements()[0]?.textContent).to.equal('Language');
  expect(language.compareDocumentPosition(end) & Node.DOCUMENT_POSITION_FOLLOWING).to.be.greaterThan(0);
  expect(panel.hasAttribute('without-language')).to.equal(false);
  panel.layout = 'panel';
  await panel.updateComplete;
  expect(root.querySelectorAll('slot[name="end"], slot[name="language"]').length).to.equal(0);
});

it('preserves application activation and skips disabled launcher contents in keyboard order', async () => {
  const holder = await fixture<HTMLElement>(html`
    <div><button id="before">Before</button>
      <lr-style-panel layout="launcher" axes="accent" without-reset without-language>
        <button slot="end">Account</button>
      </lr-style-panel><button id="after">After</button>
    </div>
  `);
  const panel = holder.querySelector('lr-style-panel')!;
  await panel.updateComplete;
  const button = panel.querySelector('button')!;
  let clicks = 0;
  button.addEventListener('click', () => { clicks += 1; });
  await focusByKeyboard(button);
  await sendKeys({ press: 'Enter' });
  expect(clicks).to.equal(1);
  await sendKeys({ press: 'Tab' });
  expect(document.activeElement?.id).to.equal('after');
  panel.disabled = true;
  await panel.updateComplete;
  await focusByKeyboard(holder.querySelector<HTMLButtonElement>('#before')!);
  await sendKeys({ press: 'Tab' });
  expect(document.activeElement?.id).to.equal('after');
  expect(button.disabled).to.equal(false);
  panel.disabled = false;
  await panel.updateComplete;
  await focusByKeyboard(button);
  await sendKeys({ press: 'Enter' });
  expect(clicks).to.equal(2);
});
