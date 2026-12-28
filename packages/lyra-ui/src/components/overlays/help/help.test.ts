import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraHelp } from './help.class.js';
import type { LyraPopover } from '../../lr-popover.js';
import { registerLyraLocale } from '../../../internal/localization.js';
import { focusAfterPointer, focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-help.js';
import '../../lr-stat.js';
import { restoreLyraLocaleAfterEach } from '../../../../test/active-locale.js';

function parts(el: LyraHelp) {
  const popover = el.shadowRoot!.querySelector<LyraPopover>('[part~="popover"]')!;
  const trigger = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('[part~="trigger"]')!;
  const control = (): HTMLButtonElement => trigger.shadowRoot!.querySelector('button')!;
  return { popover, trigger, control };
}

async function mount(markup = html`<lr-help>Distinct accounts in the last 30 days.</lr-help>`): Promise<LyraHelp> {
  const el = await fixture<LyraHelp>(markup);
  const { popover, trigger } = parts(el);
  await Promise.all([popover.updateComplete, trigger.updateComplete]);
  return el;
}

// A test that switches the page locale must not leave it switched for the next one.
restoreLyraLocaleAfterEach();

it('lets an instance .strings override name the trigger and reach the DOM, and falls back once cleared', async () => {
  const el = await mount();
  const { control } = parts(el);
  el.strings = { details: 'Plus de détails' };
  await el.updateComplete;
  await parts(el).trigger.updateComplete;
  expect(control().getAttribute('aria-label')).to.equal('Plus de détails');
  el.strings = {};
  await el.updateComplete;
  await parts(el).trigger.updateComplete;
  expect(control().getAttribute('aria-label')).to.equal('Details');
});

it('names the trigger with the localized default, a registered catalog, or label', async () => {
  const el = await mount();
  const { control } = parts(el);
  expect(control().getAttribute('aria-label')).to.equal('Details');

  registerLyraLocale('x-test-help', { details: 'Détails', popover: 'Fenêtre' });
  el.locale = 'x-test-help';
  await el.updateComplete;
  await parts(el).trigger.updateComplete;
  expect(control().getAttribute('aria-label')).to.equal('Détails');

  el.label = 'About monthly users';
  await el.updateComplete;
  await parts(el).trigger.updateComplete;
  expect(control().getAttribute('aria-label')).to.equal('About monthly users');
});

it('names the popup with the same resolved name as the trigger', async () => {
  const el = await mount();
  const popupName = async (): Promise<string | null> => {
    const { popover } = parts(el);
    await el.updateComplete;
    await popover.updateComplete;
    return popover.shadowRoot!.querySelector('[part~="popup"]')!.getAttribute('aria-label');
  };
  expect(await popupName()).to.equal('Details');
  el.label = 'About monthly users';
  expect(await popupName()).to.equal('About monthly users');
});

it('opens on click, pins until a second click, and is accessible while open', async () => {
  const el = await mount();
  const { popover, control } = parts(el);
  const shown = oneEvent(popover, 'lr-after-show');
  control().click();
  await shown;
  expect(popover.open).to.equal(true);
  expect(control().getAttribute('aria-expanded')).to.equal('true');
  await expect(el).to.be.accessible();
  const hidden = oneEvent(popover, 'lr-after-hide');
  control().click();
  await hidden;
  expect(popover.open).to.equal(false);
});

it('reveals on keyboard focus only and Escape closes it with focus kept on the trigger', async () => {
  const el = await mount();
  const { popover, control } = parts(el);
  let shows = 0;
  popover.addEventListener('lr-show', () => shows++);
  await focusAfterPointer(control());
  // lr-help keeps the default zero show delay, so a reveal would be requested within the focus
  // task; two frames are ample for a deferred one to surface.
  await nextFrame();
  await nextFrame();
  expect(shows, 'pointer focus requests no reveal').to.equal(0);
  expect(popover.open, 'pointer focus does not open').to.equal(false);
  control().blur();

  await focusByKeyboard(control());
  await waitUntil(() => popover.open, 'keyboard focus reveals the explanation');
  await sendKeys({ press: 'Escape' });
  await waitUntil(() => !popover.open, 'Escape closes it');
  expect(el.shadowRoot!.activeElement === parts(el).trigger).to.equal(true);
});

it('forwards placement and sits in the lr-stat actions slot without entering a stat link', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <lr-stat label="Uptime" value="99.9" href="#uptime"><lr-help slot="actions" placement="bottom">Probe share.</lr-help></lr-stat>
    <lr-stat label="Errors" value="3"></lr-stat>
  </div>`);
  const [linked, plain] = [...wrapper.querySelectorAll('lr-stat')];
  const help = wrapper.querySelector<LyraHelp>('lr-help')!;
  await Promise.all([linked!.updateComplete, plain!.updateComplete, help.updateComplete]);
  expect(parts(help).popover.placement).to.equal('bottom');
  const actions = linked!.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!;
  expect(actions.hidden).to.equal(false);
  expect(actions.closest('a') === null).to.equal(true);
  expect(plain!.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!.hidden, 'empty slot collapses').to.equal(true);
  const label = linked!.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
  expect(Math.abs(actions.getBoundingClientRect().top - label.getBoundingClientRect().top)).to.be.lessThan(8);
  help.remove();
  await waitUntil(() => actions.hidden, 'removing the action collapses the slot');
});

it('forwards focus, blur, and click to its trigger button, including before first render', async () => {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-help') as LyraHelp;
  el.textContent = 'Explanation text.';
  host.append(el);
  el.focus();
  await waitUntil(() => {
    const trigger = el.shadowRoot?.querySelector<HTMLElement>('[part~="trigger"]');
    const button = trigger?.shadowRoot?.querySelector('button');
    return Boolean(trigger && button && trigger.shadowRoot!.activeElement === button);
  }, 'deferred host focus lands on the inner trigger button');

  el.blur();
  expect(document.activeElement === el).to.equal(false);

  const { popover } = parts(el);
  await popover.updateComplete;
  const shown = oneEvent(popover, 'lr-after-show');
  el.click();
  await shown;
  expect(popover.open).to.equal(true);

  const hidden = oneEvent(popover, 'lr-after-hide');
  el.click();
  await hidden;
  expect(popover.open).to.equal(false);
});

it('forwards aria-label, strings, and --lr-help-trigger-size while preserving host --lr-icon-button-size-scope', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="--lr-icon-button-size-scope: 38px">
      <lr-help aria-label="Metric help">Explanation text.</lr-help>
    </div>
  `);
  const el = wrapper.querySelector<LyraHelp>('lr-help')!;
  await el.updateComplete;
  const { popover, trigger } = parts(el);
  expect(popover.getAttribute('aria-label')).to.equal('Metric help');
  expect(Math.round(trigger.getBoundingClientRect().width), 'preserves ancestor --lr-icon-button-size-scope').to.equal(38);

  el.style.setProperty('--lr-help-trigger-size', '30px');
  await el.updateComplete;
  expect(Math.round(trigger.getBoundingClientRect().width)).to.equal(30);

  el.strings = { close: 'Dismiss help', details: 'Info' };
  await el.updateComplete;
  expect((popover as unknown as { strings?: Record<string, unknown> }).strings?.['close']).to.equal('Dismiss help');
});

it('resets inherited header typography inside its popover prose container', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="text-transform: uppercase; white-space: nowrap; font-weight: 700; letter-spacing: 0.2em; text-align: right">
      <lr-help>Distinct accounts active during the last 30 days.</lr-help>
    </div>
  `);
  const el = wrapper.querySelector<LyraHelp>('lr-help')!;
  const { popover, control } = parts(el);
  await Promise.all([popover.updateComplete, el.updateComplete]);
  const shown = oneEvent(popover, 'lr-after-show');
  control().click();
  await shown;
  const popup = popover.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
  const style = getComputedStyle(popup);
  expect(style.whiteSpace).to.equal('normal');
  expect(style.overflowWrap).to.equal('break-word');
  expect(style.textTransform).to.equal('none');
  expect(style.letterSpacing).to.equal('normal');
  expect(style.fontWeight).to.equal('400');
  expect(style.textAlign).to.equal('start');
  await popover.hide({ focusTrigger: false });
});

it('forwards locale and strings to both its popover and trigger icon-button', async () => {
  registerLyraLocale('x-help-forward', { details: 'Aide', popover: 'Info', close: 'Fermer' });
  const strings = { close: 'Dismiss', iconLoadError: 'Failed glyph' };
  const el = await mount(html`<lr-help locale="x-help-forward" .strings=${strings}>Body</lr-help>`);
  const { popover, trigger } = parts(el);
  const triggerEl = trigger as HTMLElement & { locale?: string; strings?: Record<string, unknown> };
  expect(popover.locale).to.equal('x-help-forward');
  expect(triggerEl.locale).to.equal('x-help-forward');
  expect(popover.strings).to.deep.equal(strings);
  expect(triggerEl.strings).to.deep.equal(strings);
});

it('exposes open, show(), hide(), toggle(), disabled, and typed lr-show/lr-hide lifecycle events', async () => {
  const el = await mount();
  const { popover, trigger, control } = parts(el);
  const seen: string[] = [];
  el.addEventListener('lr-show', () => seen.push('show'));
  el.addEventListener('lr-after-show', () => seen.push('after-show'));
  el.addEventListener('lr-hide', () => seen.push('hide'));
  el.addEventListener('lr-after-hide', () => seen.push('after-hide'));

  await el.show();
  expect(el.open).to.equal(true);
  expect(el.hasAttribute('open')).to.equal(true);
  expect(popover.open).to.equal(true);
  expect(seen).to.deep.equal(['show', 'after-show']);

  await el.toggle();
  expect(el.open).to.equal(false);
  expect(el.hasAttribute('open')).to.equal(false);
  expect(popover.open).to.equal(false);
  expect(seen).to.deep.equal(['show', 'after-show', 'hide', 'after-hide']);

  // Vetoing lr-show keeps open false on both host and popover.
  const vetoShow = (event: Event) => event.preventDefault();
  el.addEventListener('lr-show', vetoShow, { once: true });
  el.open = true;
  await el.updateComplete;
  expect(el.open).to.equal(false);
  expect(el.hasAttribute('open')).to.equal(false);

  // Opening and closing via open property after first render syncs the popover.
  const openedByProp = oneEvent(el, 'lr-after-show');
  el.open = true;
  await openedByProp;
  expect(el.open).to.equal(true);
  const closedByProp = oneEvent(el, 'lr-after-hide');
  el.open = false;
  await closedByProp;
  expect(el.open).to.equal(false);

  // Opening via property and disabling closes the explanation and disables the trigger.
  await el.toggle();
  expect(el.open).to.equal(true);
  const hidden = oneEvent(el, 'lr-after-hide');
  el.disabled = true;
  await hidden;
  await el.updateComplete;
  await trigger.updateComplete;
  expect(el.open).to.equal(false);
  expect(el.hasAttribute('disabled')).to.equal(true);
  expect(popover.disabled).to.equal(true);
  expect(control().disabled).to.equal(true);

  el.open = true;
  await el.show();
  el.click();
  await el.updateComplete;
  expect(el.open).to.equal(false);
});

it('handles pre-render show/hide and initial open with disabled cleanly', async () => {
  const disabledOpen = await mount(html`<lr-help open disabled>Body</lr-help>`);
  expect(disabledOpen.open).to.equal(false);
  expect(parts(disabledOpen).popover.open).to.equal(false);

  const detached = document.createElement('lr-help') as LyraHelp;
  detached.open = true;
  await detached.hide();
  expect(detached.open).to.equal(false);

  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  const fresh = document.createElement('lr-help') as LyraHelp;
  fresh.textContent = 'Early show.';
  host.append(fresh);
  await fresh.show();
  expect(fresh.open).to.equal(true);
  await fresh.hide({ focusTrigger: false });
  expect(fresh.open).to.equal(false);

  const earlyHide = document.createElement('lr-help') as LyraHelp;
  earlyHide.open = true;
  earlyHide.textContent = 'Early hide.';
  host.append(earlyHide);
  await earlyHide.hide({ focusTrigger: false });
  expect(earlyHide.open).to.equal(false);
});

it('removes or restores the open attribute when the change is refused', async () => {
  const el = await mount(html`<lr-help disabled>Body</lr-help>`);
  el.setAttribute('open', '');
  await el.updateComplete;
  expect([el.open, el.hasAttribute('open')]).to.deep.equal([false, false]);

  el.disabled = false;
  await el.updateComplete;
  const veto = (event: Event): void => event.preventDefault();
  el.addEventListener('lr-show', veto);
  el.setAttribute('open', '');
  await waitUntil(() => !el.hasAttribute('open'), 'a vetoed opening clears the attribute');
  expect(el.open).to.equal(false);
  el.removeEventListener('lr-show', veto);

  await el.show();
  el.addEventListener('lr-hide', veto);
  el.removeAttribute('open');
  await waitUntil(() => el.hasAttribute('open'), 'a vetoed closing restores the attribute');
  expect(el.open).to.equal(true);
  el.removeEventListener('lr-hide', veto);
  await el.hide();
  expect(el.hasAttribute('open')).to.equal(false);
});

describe('requests before the first render', () => {
  const open = (setup: (el: LyraHelp) => void, act: (el: LyraHelp) => void): Promise<LyraHelp> =>
    fixture<HTMLElement>(html`<div></div>`).then(async (host) => {
      const el = document.createElement('lr-help') as LyraHelp;
      el.textContent = 'Body';
      setup(el);
      host.append(el);
      act(el);
      await el.updateComplete;
      await parts(el).popover.updateComplete;
      await nextFrame();
      return el;
    });

  it('run only the latest one, with its options', async () => {
    const first = document.createElement('button');
    document.body.append(first);
    try {
      const shown = await open(() => {}, (el) => { void el.show({ returnFocusTo: first }); void el.hide(); void el.show(); });
      expect(shown.open).to.equal(true);
      await shown.hide({ focusTrigger: true });
      expect(document.activeElement === first, 'the target of the replaced call is not used').to.equal(false);
    } finally { first.remove(); }
    const popover = customElements.get('lr-popover')!.prototype as LyraPopover;
    const { hide } = popover;
    const options: unknown[] = [];
    popover.hide = function (this: LyraPopover, value) { options.push(value); return hide.call(this, value); };
    try {
      const hidden = await open((el) => { el.open = true; }, (el) => { void el.hide({ focusTrigger: false }); void el.hide({ focusTrigger: true }); });
      expect([hidden.open, options]).to.deep.equal([false, [{ focusTrigger: true }]]);
    } finally { popover.hide = hide; }
  });

  it('drop a waiting show() when disabled is set, and settle every call', async () => {
    const calls: Promise<void>[] = [];
    const el = await open(() => {}, (help) => { calls.push(help.show(), help.show()); help.disabled = true; help.disabled = false; });
    await Promise.all(calls);
    expect(el.open).to.equal(false);
    await el.show();
    expect(el.open).to.equal(true);
  });
});

for (const [calls, open] of [[1, true], [2, false], [3, true]] as const) {
  it(`is ${open ? 'open' : 'closed'} after ${calls} toggle() calls before the first render`, async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const el = document.createElement('lr-help') as LyraHelp;
    el.textContent = 'Explanation.';
    host.append(el);
    await Promise.all(Array.from({ length: calls }, () => el.toggle()));
    expect(el.open).to.equal(open);
    await el.toggle();
    expect(el.open).to.equal(!open);
  });
}
