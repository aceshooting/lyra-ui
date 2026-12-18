import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { promoteToTopLayer, TOP_LAYER_ATTRIBUTE } from './top-layer-escape.js';
import '../components/lr-dropdown.js';
import '../components/lr-dropdown-item.js';
import type { LyraDropdown } from '../components/overlays/overlay/dropdown.class.js';

/** Runs `body` with `CSS.supports('selector(:popover-open)')` answering false. */
async function withoutNativePopoverSelector(body: () => Promise<void> | void): Promise<void> {
  const original = CSS.supports;
  CSS.supports = function (this: typeof CSS, ...args: unknown[]) {
    if (args.length === 1 && args[0] === 'selector(:popover-open)') return false;
    return (original as (...a: unknown[]) => boolean).apply(this, args);
  } as typeof CSS.supports;
  try {
    await body();
  } finally {
    CSS.supports = original;
  }
}

// Floating UI remembers unsupported selectors for its module's lifetime. Keep these
// simulated unsupported environments apart from native top-layer tests.
describe('top-layer escape without native popovers', () => {
  const polyfillShapes: Array<[string, (original: typeof Element.prototype.matches) => typeof Element.prototype.matches]> = [
    [
      'matches answers :popover-open from a class',
      (original) =>
        function (this: Element, selector: string) {
          return original.call(this, selector.replace(/:popover-open/g, '.\\:popover-open'));
        } as typeof Element.prototype.matches,
    ],
    ['matches is not patched', (original) => original],
    [
      'matches throws for :popover-open',
      (original) =>
        function (this: Element, selector: string) {
          if (selector.includes(':popover-open')) throw new SyntaxError('unsupported');
          return original.call(this, selector);
        } as typeof Element.prototype.matches,
    ],
  ];
  for (const [label, patch] of polyfillShapes) {
    it(`does not promote under a polyfill (${label})`, async () => {
      const wrapper = await fixture<HTMLElement>(html`
        <div style="transform: translateY(0)">
          <lr-dropdown data-lr-theme-scope hoist style="--lr-transition-fast: 0ms">
            <button slot="trigger">Actions</button>
            <lr-dropdown-item value="a">A</lr-dropdown-item>
          </lr-dropdown>
          <div id="child" style="inline-size: 40px; block-size: 20px">child</div>
        </div>
      `);
      const child = wrapper.querySelector<HTMLElement>('#child')!;
      const dropdown = wrapper.querySelector('lr-dropdown') as LyraDropdown;
      const original = Element.prototype.matches;
      await withoutNativePopoverSelector(async () => {
        Element.prototype.matches = patch(original);
        try {
          let result: boolean | undefined;
          expect(() => (result = promoteToTopLayer(child))).to.not.throw();
          expect(result).to.equal(false);
          expect(child.hasAttribute('popover')).to.equal(false);
          expect(child.hasAttribute(TOP_LAYER_ATTRIBUTE)).to.equal(false);
          let shown = false;
          dropdown.addEventListener('lr-after-show', () => (shown = true), { once: true });
          await dropdown.show();
          await waitUntil(() => shown, 'the non-promoted path still opens');
          const popup = dropdown.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
          expect(popup.hasAttribute('popover')).to.equal(false);
          await dropdown.hide({ focusTrigger: false });
        } finally {
          Element.prototype.matches = original;
        }
      });
    });
  }
});
