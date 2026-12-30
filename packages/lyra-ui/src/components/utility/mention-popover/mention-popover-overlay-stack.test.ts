import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-dialog.js';
import '../../lr-mention-popover.js';
import type { LyraDialog } from '../../lr-dialog.js';
import type { LyraMentionPopover } from '../../lr-mention-popover.js';

describe('lr-mention-popover overlay stack integration', () => {
  beforeEach(() => setReducedMotion('reduce'));
  afterEach(() => setReducedMotion('no-preference'));

  it('stays interactive above an open lr-dialog, claims Escape first, and yields to a higher modal', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-dialog id="outer" label="Composer">
          <textarea id="input">@a</textarea>
          <lr-mention-popover
            id="mentions"
            .items=${[
              { suggestionId: 'ada', label: 'Ada Lovelace' },
              { suggestionId: 'alan', label: 'Alan Turing' },
            ]}
          ></lr-mention-popover>
        </lr-dialog>
        <lr-dialog id="nested" label="Confirm"><button>OK</button></lr-dialog>
      </div>
    `);
    const outer = wrapper.querySelector<LyraDialog>('#outer')!;
    const nested = wrapper.querySelector<LyraDialog>('#nested')!;
    const input = wrapper.querySelector<HTMLTextAreaElement>('#input')!;
    const popover = wrapper.querySelector<LyraMentionPopover>('#mentions')!;
    popover.anchor = input;

    try {
      await outer.show();
      await outer.updateComplete;

      popover.open = true;
      await popover.updateComplete;
      await waitUntil(() => popover.open);

      expect(popover.inert, 'open mention popover inside a modal is not inerted').to.equal(false);
      const outerIndex = Number(getComputedStyle(outer).getPropertyValue('--lr-overlay-stack-index').trim());
      const popoverIndex = Number(getComputedStyle(popover).getPropertyValue('--lr-overlay-stack-index').trim());
      expect(popoverIndex).to.be.greaterThan(outerIndex);

      // A higher modal opened above the mention popover receives Escape before the popover does.
      await nested.show();
      await nested.updateComplete;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
      await waitUntil(() => !nested.open);
      expect(popover.open, 'higher modal consumed Escape first').to.equal(true);
      expect(outer.open).to.equal(true);

      // Next Escape closes the mention popover while leaving the enclosing dialog open.
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
      await waitUntil(() => !popover.open);
      expect(outer.open, 'enclosing dialog stays open when mention popover handles Escape').to.equal(true);
    } finally {
      popover.open = false;
      await nested.close();
      await outer.close();
    }
  });

  it('rebases focus restoration to its anchor when closed under a higher modal and ignores direct Escape while covered', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <textarea id="composer">@a</textarea>
        <button id="other" type="button">Other</button>
        <lr-mention-popover
          id="mentions"
          data-lr-theme-scope
          style="--lr-transition-fast:0s"
          .items=${[{ suggestionId: 'ada', label: 'Ada Lovelace' }]}
        ></lr-mention-popover>
        <lr-dialog id="higher" label="Higher"><button>OK</button></lr-dialog>
      </div>
    `);
    const other = wrapper.querySelector<HTMLButtonElement>('#other')!;
    const composer = wrapper.querySelector<HTMLTextAreaElement>('#composer')!;
    const popover = wrapper.querySelector<LyraMentionPopover>('#mentions')!;
    const higher = wrapper.querySelector<LyraDialog>('#higher')!;
    popover.anchor = composer;

    try {
      other.focus();
      popover.open = true;
      await popover.updateComplete;
      expect(await popover.focusActiveOption()).to.equal(true);

      await higher.show();
      await higher.updateComplete;

      // Direct handleKeyDown('Escape') returns false while higher modal is above the popover (L1181).
      const escape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
      expect(popover.handleKeyDown(escape)).to.equal(false);
      expect(escape.defaultPrevented).to.equal(false);
      expect(popover.open).to.equal(true);

      // Closing popover under higher modal rebases higher's focus return target to the connected anchor (L508-509).
      popover.open = false;
      await popover.updateComplete;
      await higher.close();
      await higher.updateComplete;
      await waitUntil(() => document.activeElement === composer, 'rebased focus returned to composer');

      // Repeating with a detached anchor resolves null without throwing or focusing the detached node (L510).
      popover.open = true;
      await popover.updateComplete;
      expect(await popover.focusActiveOption()).to.equal(true);
      await higher.show();
      await higher.updateComplete;
      popover.open = false;
      await popover.updateComplete;
      composer.remove();
      await higher.close();
      await higher.updateComplete;
      expect(document.activeElement === composer).to.equal(false);
    } finally {
      popover.open = false;
      await higher.close();
    }
  });
});
