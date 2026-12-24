import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-button.js';
import '../../lr-dialog.js';
import '../../lr-drawer.js';
import '../../lr-dropdown.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import '../../lr-sheet.js';
import type { LyraDialog } from '../../lr-dialog.js';
import type { LyraDropdown } from '../../lr-dropdown.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const activeId = (): string => document.activeElement?.id || document.activeElement?.localName || 'none';

/** Opens the menu with Enter, activates its row with Enter, and runs `onSelect` from `lr-select`. */
async function chooseRow(
  tag: string,
  onSelect: (surface: LyraDialog, root: HTMLElement) => void,
): Promise<{ dropdown: LyraDropdown; surface: LyraDialog; root: HTMLElement }> {
  const root = await fixture<HTMLElement>(html`<div>
    <lr-dropdown><lr-button slot="trigger" id="trigger">Actions</lr-button>
      <lr-menu><lr-menu-item id="row" value="import">Import</lr-menu-item></lr-menu>
    </lr-dropdown>
    <input type="file" hidden><button id="elsewhere">Elsewhere</button>
  </div>`);
  const surface = document.createElement(tag) as LyraDialog;
  surface.innerHTML = '<button id="inside">Inside</button>';
  root.append(surface);
  await surface.updateComplete;
  const dropdown = root.querySelector<LyraDropdown>('lr-dropdown')!;
  dropdown.addEventListener('lr-select', () => onSelect(surface, root));
  await focusByKeyboard(root.querySelector<HTMLElement>('#trigger')!);
  await sendKeys({ press: 'Enter' });
  await waitUntil(() => activeId() === 'row', 'the menu row takes focus');
  await sendKeys({ press: 'Enter' });
  return { dropdown, surface, root };
}

async function escapeFrom(surface: LyraDialog): Promise<void> {
  await waitUntil(() => surface.open && surface.contains(document.activeElement), 'the surface takes focus');
  // wait-reason: the opening transition and its focus moves must be over before Escape
  await pause(300);
  await sendKeys({ press: 'Escape' });
  await waitUntil(() => !surface.open, 'Escape closes the surface');
  // wait-reason: a late focus return could still move focus after the surface reports closed
  await pause(400);
}

/** Opens the surface the way a file input's later `change` event does. */
const openFromPicker = (surface: LyraDialog, root: HTMLElement): void => {
  const input = root.querySelector('input')!;
  // Stands in for the native picker, which automation cannot drive.
  input.addEventListener('click', (event) => {
    event.preventDefault();
    setTimeout(() => input.dispatchEvent(new Event('change')), 50);
  });
  input.addEventListener('change', () => { surface.open = true; });
  input.click();
};

for (const tag of ['lr-dialog', 'lr-drawer', 'lr-sheet']) {
  describe(`${tag} opened from a dropdown row`, () => {
    it('returns focus to the trigger from the select handler, after a delay and from a file input change', async () => {
      const openings: Record<string, (surface: LyraDialog, root: HTMLElement) => void> = {
        direct: (surface) => { surface.open = true; },
        delayed: (surface) => { setTimeout(() => { surface.open = true; }, 100); },
        picker: openFromPicker,
      };
      for (const [name, open] of Object.entries(openings)) {
        const { surface, root } = await chooseRow(tag, open);
        await escapeFrom(surface);
        expect(`${name}: ${activeId()}`).to.equal(`${name}: trigger`);
        root.remove();
      }
    });

    it('returns focus again when the trigger is briefly disabled while the page reacts to the close', async () => {
      const { surface, root } = await chooseRow(tag, openFromPicker);
      const trigger = root.querySelector<HTMLElement & { disabled: boolean }>('#trigger')!;
      surface.addEventListener('lr-hide', () => {
        setTimeout(() => {
          trigger.disabled = true;
          setTimeout(() => { trigger.disabled = false; }, 5);
        }, 5);
      });
      await escapeFrom(surface);
      expect(activeId()).to.equal('trigger');
    });

    it('falls back to the trigger when the dropdown closed without returning focus or the row is gone', async () => {
      for (const removeRow of [false, true]) {
        const { surface, root } = await chooseRow(tag, (el, host) => {
          void host.querySelector<LyraDropdown>('lr-dropdown')!.hide({ focusTrigger: false });
          el.open = true;
        });
        await waitUntil(() => surface.open);
        await pause(50);
        if (removeRow) root.querySelector('#row')!.remove();
        await escapeFrom(surface);
        expect(`${removeRow}: ${activeId()}`).to.equal(`${removeRow}: trigger`);
        root.remove();
      }
    });

    it('leaves focus where the page moved it during the close', async () => {
      const { surface, root } = await chooseRow(tag, (el) => { el.open = true; });
      surface.addEventListener('lr-hide', () => {
        setTimeout(() => root.querySelector<HTMLElement>('#elsewhere')!.focus(), 5);
      });
      await escapeFrom(surface);
      expect(activeId()).to.equal('elsewhere');
    });
  });
}
