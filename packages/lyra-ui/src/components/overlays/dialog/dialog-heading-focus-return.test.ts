import { expect, fixture, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-dialog.js';
import '../../lr-drawer.js';
import type { LyraDialog } from '../../lr-dialog.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const motionless = '--lr-duration-base: 0ms; --lr-duration-fast: 0ms; --show-duration: 0ms; --hide-duration: 0ms';
const headingWrapper = (el: LyraDialog): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="heading"]')!;
const activeId = (): string => document.activeElement?.id ?? '';

for (const tag of ['lr-dialog', 'lr-drawer'] as const) for (const [removed, expected] of [['two', 'three'], ['three', 'two'], ['all', 'add']] as const) {
  it(`${tag} returns focus near an opener that is removed with the close (${removed})`, async () => {
    const wrapper = await fixture<HTMLElement>(`<main><section><button id="add">Add</button><ul>
      ${['one', 'two', 'three'].map(id => `<li><button id="${id}">Delete ${id}</button></li>`).join('')}</ul></section>
      <${tag} label="Delete" style="${motionless}"><button id="confirm">Confirm</button></${tag}></main>`);
    const el = wrapper.querySelector<LyraDialog>(tag)!;
    await focusByKeyboard(wrapper.querySelector<HTMLElement>(`#${removed === 'all' ? 'one' : removed}`)!);
    await el.show();
    const closed = el.hide();
    wrapper.querySelector(removed === 'all' ? 'ul' : `li:has(#${removed})`)!.remove();
    await closed;
    await waitUntil(() => activeId() === expected, `focus went to ${activeId() || document.activeElement?.localName}`);
  });
}

for (const tag of ['lr-dialog', 'lr-drawer'] as const) {
  describe(`${tag} label-slot heading semantics`, () => {
    it('renders a neutral block wrapper with the default heading semantics and unchanged type', async () => {
      const el = await fixture<LyraDialog>(`<${tag} open label="Settings" style="${motionless}"></${tag}>`);
      try {
        const wrapper = headingWrapper(el);
        expect(wrapper.localName).to.equal('div');
        expect(wrapper.getAttribute('role')).to.equal('heading');
        expect(wrapper.getAttribute('aria-level')).to.equal('3');
        const style = getComputedStyle(wrapper);
        expect(style.display).to.equal('block');
        expect(style.marginBlockStart).to.equal('0px');
        expect(style.flexGrow).to.equal('1');
      } finally {
        await el.hide();
      }
    });

    it('drops the wrapper role and level while the label slot holds a heading element', async () => {
      const el = await fixture<LyraDialog>(`<${tag} open style="${motionless}"><h2 slot="label">Settings</h2>Body</${tag}>`);
      const wrapper = headingWrapper(el);
      expect(wrapper.hasAttribute('role')).to.equal(false);
      expect(wrapper.hasAttribute('aria-level')).to.equal(false);
      const panel = el.shadowRoot!.querySelector('[part~="panel"]')!;
      expect(panel.getAttribute('aria-labelledby')).to.equal(wrapper.id);
      await expect(el).to.be.accessible();
      el.open = false;
    });

    it('updates the dialog name when the visible heading changes its aria-label', async () => {
      const el = await fixture<LyraDialog>(`<${tag} open style="${motionless}">
        <h2 aria-label="Project settings">Settings</h2>
      </${tag}>`);
      try {
        const panel = el.shadowRoot!.querySelector('[part~="panel"]')!;
        await waitUntil(() => panel.getAttribute('aria-label') === 'Project settings');
        expect(panel.hasAttribute('aria-labelledby')).to.equal(false);
        const heading = el.querySelector('h2')!;
        heading.setAttribute('aria-label', 'Workspace settings');
        await waitUntil(() => panel.getAttribute('aria-label') === 'Workspace settings');
        heading.removeAttribute('aria-label');
        await waitUntil(() => panel.getAttribute('aria-label') === 'Settings');
      } finally {
        await el.hide();
      }
    });

    it('uses the accessible name of a form heading even with controls named after element methods', async () => {
      const el = await fixture<LyraDialog>(`<${tag} open style="${motionless}">
        <form role="heading" aria-label="Settings" aria-labelledby="dialog-name">
          <input name="getAttribute" /><input name="getRootNode" />
          <span id="dialog-name">Profile</span>
        </form>
      </${tag}>`);
      try {
        const panel = el.shadowRoot!.querySelector('[part~="panel"]')!;
        await waitUntil(() => panel.getAttribute('aria-label') === 'Settings');
        el.querySelector('form')!.removeAttribute('aria-label');
        await waitUntil(() => panel.getAttribute('aria-label') === 'Profile');
        el.querySelector('#dialog-name')!.textContent = 'Notifications';
        await waitUntil(() => panel.getAttribute('aria-label') === 'Notifications');
      } finally {
        await el.hide();
      }
    });

    it('respects a form heading in the label slot when controls have the names of element members', async () => {
      const el = await fixture<LyraDialog>(`<${tag} open style="${motionless}">
        <form slot="label" role="heading" aria-level="2">
          Settings<input name="getAttribute" /><input name="localName" />
        </form>
      </${tag}>`);
      try {
        const wrapper = headingWrapper(el);
        expect(wrapper.hasAttribute('role')).to.equal(false);
        expect(wrapper.hasAttribute('aria-level')).to.equal(false);
        expect(el.shadowRoot!.querySelector('[part~="panel"]')!.getAttribute('aria-labelledby')).to.equal(wrapper.id);
      } finally {
        await el.hide();
      }
    });

    it('re-derives the wrapper semantics when the label content is swapped', async () => {
      const el = await fixture<LyraDialog>(`<${tag} open style="${motionless}"><span slot="label">Plain</span></${tag}>`);
      try {
        const wrapper = headingWrapper(el);
        expect(wrapper.getAttribute('role')).to.equal('heading');
        el.querySelector('span')!.remove();
        const heading = document.createElement('h2');
        heading.slot = 'label';
        heading.textContent = 'Real';
        el.append(heading);
        await waitUntil(() => !headingWrapper(el).hasAttribute('role'), 'role dropped for the slotted h2');
        heading.remove();
        const span = document.createElement('span');
        span.slot = 'label';
        span.textContent = 'Plain again';
        el.append(span);
        await waitUntil(() => headingWrapper(el).getAttribute('role') === 'heading', 'role restored');
      } finally {
        await el.hide();
      }
    });
  });

  describe(`${tag} returnFocusTo`, () => {
    async function scene(): Promise<{ root: HTMLElement; dialog: LyraDialog; opener: HTMLButtonElement; target: HTMLButtonElement }> {
      const root = await fixture<HTMLElement>(`<div>
        <button id="opener">Opener</button>
        <button id="target">Target</button>
        <${tag} label="Edit" style="${motionless}"><button id="inner">Inside</button></${tag}>
      </div>`);
      return {
        root,
        dialog: root.querySelector<LyraDialog>(tag)!,
        opener: root.querySelector<HTMLButtonElement>('#opener')!,
        target: root.querySelector<HTMLButtonElement>('#target')!,
      };
    }

    it('keeps returning focus to the opener when unset', async () => {
      const s = await scene();
      expect(s.dialog.returnFocusTo === null, 'unset by default').to.equal(true);
      await focusByKeyboard(s.opener, s.root);
      await s.dialog.show();
      await s.dialog.hide();
      await waitUntil(() => activeId() === 'opener', 'focus back on the opener');
    });

    it('returns focus to show({ returnFocusTo }) for that opening only', async () => {
      const s = await scene();
      await focusByKeyboard(s.opener, s.root);
      await s.dialog.show({ returnFocusTo: s.target });
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => !s.dialog.open, 'Escape closes');
      await waitUntil(() => activeId() === 'target', 'focus on the per-call target');

      await focusByKeyboard(s.opener, s.root);
      await s.dialog.show();
      await s.dialog.hide();
      await waitUntil(() => activeId() === 'opener', 'a bare show() forgets the per-call target');
    });

    it('retargets an open dialog without replaying its opening lifecycle', async () => {
      const s = await scene();
      let openings = 0;
      s.dialog.addEventListener('lr-show', () => { openings++; });
      await focusByKeyboard(s.opener, s.root);
      await s.dialog.show();
      s.dialog.returnFocusTo = s.target;
      await s.dialog.updateComplete;
      await s.dialog.hide();
      await waitUntil(() => activeId() === 'target', 'the open dialog honours a new property target');

      await focusByKeyboard(s.opener, s.root);
      await s.dialog.show();
      await s.dialog.show({ returnFocusTo: s.opener });
      expect(activeId()).to.equal('inner');
      await s.dialog.hide();
      await waitUntil(() => activeId() === 'opener', 'the active opening honours a new call target');
      expect(openings).to.equal(2);
    });

    it('honours a return target cleared in the same update as hide()', async () => {
      const s = await scene();
      let calls = 0;
      s.dialog.returnFocusTo = () => {
        calls++;
        return s.target;
      };
      await focusByKeyboard(s.opener, s.root);
      await s.dialog.show();
      s.dialog.returnFocusTo = null;
      await s.dialog.hide();
      expect(calls, 'the cleared resolver is never called').to.equal(0);
      expect(activeId()).to.equal('opener');
    });

    it('returns focus to the property, and to the opener when that target cannot take focus', async () => {
      const s = await scene();
      s.dialog.returnFocusTo = s.target;
      await focusByKeyboard(s.opener, s.root);
      await s.dialog.show();
      await s.dialog.hide();
      await waitUntil(() => activeId() === 'target', 'focus on the property target');

      await focusByKeyboard(s.opener, s.root);
      await s.dialog.show();
      s.target.hidden = true;
      await s.dialog.hide();
      await waitUntil(() => activeId() === 'opener', 'a hidden target falls back to the opener');
      expect(s.dialog.returnFocusTo === s.target, 'the property persists').to.equal(true);
    });

    it('resolves a replacement only at close and gives the per-call resolver precedence', async () => {
      const s = await scene();
      let calls = 0;
      s.dialog.returnFocusTo = () => s.target;
      await focusByKeyboard(s.opener, s.root);
      await s.dialog.show({
        returnFocusTo: () => {
          calls++;
          return s.root.querySelector<HTMLButtonElement>('#replacement');
        },
      });
      expect(calls).to.equal(0);

      const replacement = document.createElement('button');
      replacement.id = 'replacement';
      replacement.textContent = 'Replacement';
      s.target.replaceWith(replacement);
      await s.dialog.hide();
      await waitUntil(() => activeId() === 'replacement', 'focus on the replacement');

      s.dialog.returnFocusTo = () => replacement;
      await focusByKeyboard(s.opener, s.root);
      await s.dialog.show();
      await s.dialog.hide();
      await waitUntil(() => activeId() === 'replacement', 'focus on the persistent resolver target');
    });

    it('still returns focus when the host replaces the target after hide', async () => {
      const s = await scene();
      await focusByKeyboard(s.opener, s.root);
      await s.dialog.show({ returnFocusTo: () => s.root.querySelector<HTMLButtonElement>('#late-target') });
      s.dialog.addEventListener('lr-after-hide', () => {
        s.target.id = 'late-target';
      }, { once: true });
      await s.dialog.hide();
      await waitUntil(() => activeId() === 'late-target', 'the deferred return sees the host update');
    });

    it('leaves focus where the host moves it after hide', async () => {
      const s = await scene();
      const outside = document.createElement('button');
      outside.id = 'outside';
      outside.textContent = 'Outside';
      s.root.append(outside);
      await focusByKeyboard(s.opener, s.root);
      await s.dialog.show({ returnFocusTo: () => s.target });
      s.dialog.addEventListener('lr-after-hide', () => outside.focus(), { once: true });
      await s.dialog.hide();
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      expect(activeId()).to.equal('outside');
    });

    it('falls back to the opener when the winning resolver has no usable target', async () => {
      const s = await scene();
      s.dialog.returnFocusTo = s.target;
      for (const candidate of ['disabled', 'removed', 'missing', 'error'] as const) {
        const button = document.createElement('button');
        button.textContent = 'Replacement';
        s.root.append(button);
        await focusByKeyboard(s.opener, s.root);
        await s.dialog.show({
          returnFocusTo: () => {
            if (candidate === 'error') throw new Error('Resolver failed');
            return candidate === 'missing' ? undefined : button;
          },
        });
        if (candidate === 'disabled') button.disabled = true;
        if (candidate === 'removed') button.remove();
        await s.dialog.hide();
        await waitUntil(() => activeId() === 'opener', `focus on the opener for a ${candidate} target`);
        button.remove();
      }
    });

    it('rescues focus from a menu item hidden by the time the dialog closes', async () => {
      const s = await scene();
      const menu = document.createElement('div');
      const item = document.createElement('button');
      item.id = 'item';
      item.textContent = 'Rename';
      menu.append(item);
      s.root.prepend(menu);
      await focusByKeyboard(item, s.root);
      await s.dialog.show({ returnFocusTo: s.opener });
      menu.hidden = true;
      await s.dialog.hide();
      await waitUntil(() => activeId() === 'opener', 'focus on the explicit target, not the body');
    });
  });
}


it('routes a native carrier cancel through the dialog request and honours its veto', async () => {
  const root = await fixture<HTMLElement>(`<div>
    <dialog aria-label="Underlying dialog"><button>Original action</button></dialog>
    <lr-dialog label="Edit" style="${motionless}"><button>Save</button></lr-dialog>
  </div>`);
  const native = root.querySelector('dialog')!;
  const dialog = root.querySelector<LyraDialog>('lr-dialog')!;
  native.showModal();
  try {
    await dialog.show();
    const carrier = dialog.shadowRoot!.querySelector('dialog')!;
    expect(carrier.matches(':modal')).to.equal(true);
    dialog.addEventListener('lr-close-request', (event) => event.preventDefault(), { once: true });
    const vetoed = oneEvent(dialog, 'lr-close-request');
    const first = new Event('cancel', { cancelable: true });
    carrier.dispatchEvent(first);
    expect((await vetoed).detail.reason).to.equal('escape');
    expect(first.defaultPrevented).to.equal(true);
    expect(dialog.open).to.equal(true);

    const closed = oneEvent(dialog, 'lr-close');
    const hidden = oneEvent(dialog, 'lr-after-hide');
    carrier.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect((await closed).detail.reason).to.equal('escape');
    await hidden;
    expect(native.matches(':modal')).to.equal(true);
  } finally {
    await dialog.hide();
    native.close();
  }
});

it('ignores a native carrier cancel aimed at a dialog that a stacked dialog covers', async () => {
  const root = await fixture<HTMLElement>(`<div>
    <dialog aria-label="Underlying dialog"><button>Original action</button></dialog>
    <lr-dialog id="lower" label="Lower" style="${motionless}"><button>Lower action</button></lr-dialog>
    <lr-dialog id="upper" label="Upper" style="${motionless}"><button>Upper action</button></lr-dialog>
  </div>`);
  const native = root.querySelector('dialog')!;
  const lower = root.querySelector<LyraDialog>('#lower')!;
  const upper = root.querySelector<LyraDialog>('#upper')!;
  native.showModal();
  try {
    await lower.show();
    await upper.show();
    const requests: string[] = [];
    lower.addEventListener('lr-close-request', () => requests.push('lower'));
    upper.addEventListener('lr-close-request', () => requests.push('upper'));
    const cancel = new Event('cancel', { cancelable: true });
    lower.shadowRoot!.querySelector('dialog')!.dispatchEvent(cancel);
    expect(cancel.defaultPrevented, 'the carrier never closes itself natively').to.equal(true);
    expect(requests).to.deep.equal([]);
    expect([lower.open, upper.open]).to.deep.equal([true, true]);
    const closed = oneEvent(upper, 'lr-after-hide');
    upper.shadowRoot!.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }));
    await closed;
    expect(requests).to.deep.equal(['upper']);
    expect(lower.open).to.equal(true);
  } finally {
    await upper.hide();
    await lower.hide();
    native.close();
  }
});

it('returns focus to the first opener after a close listener reopened a contained drawer', async () => {
  const wrapper = await fixture<HTMLElement>(`<main><button id="opener">Open</button>
    <lr-drawer contained label="Edit" style="${motionless}"><button id="inside">Inside</button></lr-drawer></main>`);
  const drawer = wrapper.querySelector<LyraDialog>('lr-drawer')!;
  await focusByKeyboard(wrapper.querySelector<HTMLElement>('#opener')!);
  await drawer.show();
  await focusByKeyboard(wrapper.querySelector<HTMLElement>('#inside')!);
  drawer.addEventListener('lr-hide', () => void drawer.show(), { once: true });
  void drawer.hide();
  await drawer.updateComplete;
  expect(drawer.open).to.equal(true);
  await drawer.hide();
  await waitUntil(() => activeId() === 'opener', `focus went to ${activeId() || document.activeElement?.localName}`);
});
