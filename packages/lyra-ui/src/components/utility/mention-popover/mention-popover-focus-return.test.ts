import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-mention-popover.js';
import type { LyraMentionPopover } from '../../lr-mention-popover.js';
import { ignoreResizeObserverLoopErrors } from '../../../../test/resize-observer-noise.js';
import { type DeferredOperationHandle } from '../../../internal/anchored-overlay-runtime.js';
import { ITEMS, type ReflectedTextarea, MentionPopoverShadowHarness, listbox, openWithItems } from '../../../../test/mention-popover-fixtures.js';
import { waitFor } from '../../../../test/frames.js';

// Several tests here mount an <iframe> (to exercise cross-document anchors) and then remove it in
// a `finally`, tearing the frame down while Floating UI's `autoUpdate` ResizeObservers are still
// attached to nodes inside it. That is exactly the shape that leaves observations undelivered at
// the end of a frame. It reproduces on Chromium under load and not at all on WebKit, and the
// assertions themselves pass -- only the uncaught page error fails the run, taking the rest of the
// file with it.
ignoreResizeObserverLoopErrors('iframe teardown races Floating UI autoUpdate observers');

type MentionPopoverInternals = {
  cleanup?: DeferredOperationHandle;
};

customElements.define('mention-popover-shadow-harness', MentionPopoverShadowHarness);

function createPendingPlacement(): {
  readonly handle: DeferredOperationHandle;
  readonly resolve: (positioned: boolean) => void;
} {
  let settleReady!: (positioned: boolean) => void;
  let settled = false;
  const settle = (positioned: boolean): void => {
    if (settled) return;
    settled = true;
    settleReady(positioned);
  };
  const ready = new Promise<boolean>((resolve) => {
    settleReady = resolve;
  });
  const handle = (() => settle(false)) as DeferredOperationHandle;
  handle.ready = ready;
  return { handle, resolve: settle };
}

function replacePlacement(el: LyraMentionPopover, handle: DeferredOperationHandle): void {
  const internals = el as unknown as MentionPopoverInternals;
  internals.cleanup?.();
  internals.cleanup = handle;
}

expectLocaleFallback('tr', ['mentionResultCount', 'mentionResultPosition', 'mentionSuggestions']);

it('restores nonempty textarea string IDREFs on disconnect without rewriting their provenance', async () => {
  const el = (await fixture(html`<lr-mention-popover></lr-mention-popover>`)) as LyraMentionPopover;
  const textarea = document.createElement('textarea');
  const authoredActiveDescendant = document.createElement('span');
  const authoredControls = document.createElement('div');
  authoredActiveDescendant.id = 'mention-disconnect-active';
  authoredControls.id = 'mention-disconnect-controls';
  textarea.setAttribute('aria-activedescendant', authoredActiveDescendant.id);
  textarea.setAttribute('aria-controls', authoredControls.id);
  document.body.append(textarea, authoredActiveDescendant, authoredControls);
  try {
    el.anchor = textarea;
    el.items = ITEMS;
    el.open = true;
    await el.updateComplete;

    el.remove();

    expect(textarea.getAttribute('aria-activedescendant')).to.equal(authoredActiveDescendant.id);
    expect(textarea.getAttribute('aria-controls')).to.equal(authoredControls.id);
  } finally {
    textarea.remove();
    authoredActiveDescendant.remove();
    authoredControls.remove();
  }
});

it('restores a textarea session before a close listener mutates and reopens it', async () => {
  const el = (await fixture(html`<lr-mention-popover></lr-mention-popover>`)) as LyraMentionPopover;
  const textarea = document.createElement('textarea');
  const initialActiveDescendant = document.createElement('span');
  const initialControls = document.createElement('div');
  const reopenedActiveDescendant = document.createElement('span');
  const reopenedControls = document.createElement('div');
  initialActiveDescendant.id = 'mention-close-initial-active';
  initialControls.id = 'mention-close-initial-controls';
  reopenedActiveDescendant.id = 'mention-close-reopened-active';
  reopenedControls.id = 'mention-close-reopened-controls';
  const reflected = textarea as ReflectedTextarea;
  document.body.append(
    textarea,
    initialActiveDescendant,
    initialControls,
    reopenedActiveDescendant,
    reopenedControls,
  );

  let nativeEmptyAttributeAom = false;
  if ('ariaActiveDescendantElement' in textarea && 'ariaControlsElements' in textarea) {
    try {
      reflected.ariaActiveDescendantElement = initialActiveDescendant;
      reflected.ariaControlsElements = [initialControls];
      nativeEmptyAttributeAom =
        reflected.ariaActiveDescendantElement === initialActiveDescendant &&
        reflected.ariaControlsElements?.[0] === initialControls &&
        textarea.getAttribute('aria-activedescendant') === '' &&
        textarea.getAttribute('aria-controls') === '';
    } catch {
      // The ordinary serialized-IDREF assertions below cover engines without native reflection.
    }
  }
  if (!nativeEmptyAttributeAom) {
    textarea.setAttribute('aria-activedescendant', initialActiveDescendant.id);
    textarea.setAttribute('aria-controls', initialControls.id);
  }
  textarea.setAttribute('role', 'searchbox');
  const initialActiveAttribute = textarea.getAttribute('aria-activedescendant');
  const initialControlsAttribute = textarea.getAttribute('aria-controls');
  let reopenedActiveAttribute: string | null = null;
  let reopenedControlsAttribute: string | null = null;
  let closeCount = 0;
  el.addEventListener('lr-mention-close', () => {
    closeCount += 1;
    if (closeCount !== 1) return;
    expect(textarea.getAttribute('role')).to.equal('searchbox');
    expect(textarea.getAttribute('aria-activedescendant')).to.equal(initialActiveAttribute);
    expect(textarea.getAttribute('aria-controls')).to.equal(initialControlsAttribute);
    if (nativeEmptyAttributeAom) {
      expect(reflected.ariaActiveDescendantElement === initialActiveDescendant).to.equal(true);
      expect(reflected.ariaControlsElements?.[0] === initialControls).to.equal(true);
    }

    textarea.setAttribute('role', 'textbox');
    if (nativeEmptyAttributeAom) {
      reflected.ariaActiveDescendantElement = reopenedActiveDescendant;
      reflected.ariaControlsElements = [reopenedControls];
    } else {
      textarea.setAttribute('aria-activedescendant', reopenedActiveDescendant.id);
      textarea.setAttribute('aria-controls', reopenedControls.id);
    }
    reopenedActiveAttribute = textarea.getAttribute('aria-activedescendant');
    reopenedControlsAttribute = textarea.getAttribute('aria-controls');
    el.open = true;
  });

  try {
    el.anchor = textarea;
    el.items = ITEMS;
    el.open = true;
    await el.updateComplete;

    el.open = false;
    await el.updateComplete;
    await el.updateComplete;
    expect(closeCount).to.equal(1);
    expect(el.open).to.equal(true);

    el.open = false;
    await el.updateComplete;
    await el.updateComplete;

    expect(closeCount).to.equal(2);
    expect(textarea.getAttribute('role')).to.equal('textbox');
    expect(textarea.getAttribute('aria-activedescendant')).to.equal(reopenedActiveAttribute);
    expect(textarea.getAttribute('aria-controls')).to.equal(reopenedControlsAttribute);
    if (nativeEmptyAttributeAom) {
      expect(reflected.ariaActiveDescendantElement === reopenedActiveDescendant).to.equal(true);
      expect(reflected.ariaControlsElements?.[0] === reopenedControls).to.equal(true);
    }
  } finally {
    textarea.remove();
    initialActiveDescendant.remove();
    initialControls.remove();
    reopenedActiveDescendant.remove();
    reopenedControls.remove();
  }
});

it('restores a textarea session before a select listener authors replacement semantics', async () => {
  const el = (await fixture(html`<lr-mention-popover></lr-mention-popover>`)) as LyraMentionPopover;
  const textarea = document.createElement('textarea');
  const initialActiveDescendant = document.createElement('span');
  const initialControls = document.createElement('div');
  const selectedActiveDescendant = document.createElement('span');
  const selectedControls = document.createElement('div');
  initialActiveDescendant.id = 'mention-select-initial-active';
  initialControls.id = 'mention-select-initial-controls';
  selectedActiveDescendant.id = 'mention-select-authored-active';
  selectedControls.id = 'mention-select-authored-controls';
  const reflected = textarea as ReflectedTextarea;
  document.body.append(
    textarea,
    initialActiveDescendant,
    initialControls,
    selectedActiveDescendant,
    selectedControls,
  );

  let nativeEmptyAttributeAom = false;
  if ('ariaActiveDescendantElement' in textarea && 'ariaControlsElements' in textarea) {
    try {
      reflected.ariaActiveDescendantElement = initialActiveDescendant;
      reflected.ariaControlsElements = [initialControls];
      nativeEmptyAttributeAom =
        reflected.ariaActiveDescendantElement === initialActiveDescendant &&
        reflected.ariaControlsElements?.[0] === initialControls &&
        textarea.getAttribute('aria-activedescendant') === '' &&
        textarea.getAttribute('aria-controls') === '';
    } catch {
      // The serialized-IDREF fallback below covers engines without native element reflection.
    }
  }
  if (!nativeEmptyAttributeAom) {
    textarea.setAttribute('aria-activedescendant', initialActiveDescendant.id);
    textarea.setAttribute('aria-controls', initialControls.id);
  }
  textarea.value = '@a';
  textarea.setSelectionRange(2, 2);
  textarea.setAttribute('role', 'searchbox');
  textarea.setAttribute('aria-expanded', 'false');
  textarea.setAttribute('aria-haspopup', 'grid');
  textarea.setAttribute('aria-autocomplete', 'both');
  const initialActiveAttribute = textarea.getAttribute('aria-activedescendant');
  const initialControlsAttribute = textarea.getAttribute('aria-controls');
  let selectedActiveAttribute: string | null = null;
  let selectedControlsAttribute: string | null = null;
  let selectCount = 0;
  el.addEventListener('lr-mention-select', () => {
    selectCount += 1;
    expect(textarea.getAttribute('role')).to.equal('searchbox');
    expect(textarea.getAttribute('aria-expanded')).to.equal('false');
    expect(textarea.getAttribute('aria-haspopup')).to.equal('grid');
    expect(textarea.getAttribute('aria-autocomplete')).to.equal('both');
    expect(textarea.getAttribute('aria-activedescendant')).to.equal(initialActiveAttribute);
    expect(textarea.getAttribute('aria-controls')).to.equal(initialControlsAttribute);
    expect(document.activeElement === textarea).to.equal(true);
    expect(textarea.selectionStart).to.equal(2);
    expect(textarea.selectionEnd).to.equal(2);
    if (nativeEmptyAttributeAom) {
      expect(reflected.ariaActiveDescendantElement === initialActiveDescendant).to.equal(true);
      expect(reflected.ariaControlsElements?.[0] === initialControls).to.equal(true);
    }

    textarea.setAttribute('role', 'textbox');
    textarea.setAttribute('aria-expanded', 'true');
    textarea.setAttribute('aria-haspopup', 'menu');
    textarea.setAttribute('aria-autocomplete', 'none');
    if (nativeEmptyAttributeAom) {
      reflected.ariaActiveDescendantElement = selectedActiveDescendant;
      reflected.ariaControlsElements = [selectedControls];
    } else {
      textarea.setAttribute('aria-activedescendant', selectedActiveDescendant.id);
      textarea.setAttribute('aria-controls', selectedControls.id);
    }
    selectedActiveAttribute = textarea.getAttribute('aria-activedescendant');
    selectedControlsAttribute = textarea.getAttribute('aria-controls');
  });

  try {
    el.anchor = textarea;
    el.items = ITEMS;
    el.open = true;
    await el.updateComplete;
    textarea.focus();
    expect(await el.focusActiveOption()).to.equal(true);
    const active = el.shadowRoot!.activeElement as HTMLElement;
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    active.dispatchEvent(enter);
    await waitUntil(() => !el.open);
    await el.updateComplete;

    expect(enter.defaultPrevented).to.equal(true);
    expect(selectCount).to.equal(1);
    expect(textarea.getAttribute('role')).to.equal('textbox');
    expect(textarea.getAttribute('aria-expanded')).to.equal('true');
    expect(textarea.getAttribute('aria-haspopup')).to.equal('menu');
    expect(textarea.getAttribute('aria-autocomplete')).to.equal('none');
    expect(textarea.getAttribute('aria-activedescendant')).to.equal(selectedActiveAttribute);
    expect(textarea.getAttribute('aria-controls')).to.equal(selectedControlsAttribute);
    if (nativeEmptyAttributeAom) {
      expect(reflected.ariaActiveDescendantElement === selectedActiveDescendant).to.equal(true);
      expect(reflected.ariaControlsElements?.[0] === selectedControls).to.equal(true);
    }
  } finally {
    textarea.remove();
    initialActiveDescendant.remove();
    initialControls.remove();
    selectedActiveDescendant.remove();
    selectedControls.remove();
  }
});

it('retains the established single-line input route without applying textarea-only autocomplete', async () => {
  const el = await openWithItems();
  const input = document.createElement('input');
  input.type = 'search';
  input.setAttribute('aria-expanded', 'mixed-author-value');
  input.setAttribute('aria-autocomplete', 'both');
  document.body.appendChild(input);
  try {
    el.anchor = input;
    await el.updateComplete;
    expect(input.getAttribute('role')).to.equal('combobox');
    expect(input.getAttribute('aria-expanded')).to.equal('true');
    expect(input.getAttribute('aria-haspopup')).to.equal('listbox');
    expect(input.getAttribute('aria-autocomplete')).to.equal('both');

    el.open = false;
    await el.updateComplete;
    expect(input.hasAttribute('role')).to.be.false;
    expect(input.getAttribute('aria-expanded')).to.equal('mixed-author-value');
    expect(input.hasAttribute('aria-haspopup')).to.be.false;
    expect(input.getAttribute('aria-autocomplete')).to.equal('both');
  } finally {
    input.remove();
  }
});

it('focuses the active fallback option when nested inside another shadow root', async () => {
  const harness = await fixture<MentionPopoverShadowHarness>(
    html`<mention-popover-shadow-harness></mention-popover-shadow-harness>`,
  );
  const el = harness.shadowRoot!.querySelector('lr-mention-popover') as LyraMentionPopover;
  const textarea = document.createElement('textarea');
  document.body.appendChild(textarea);
  try {
    el.anchor = textarea;
    el.items = ITEMS;
    el.open = true;
    await el.updateComplete;

    textarea.focus();
    const active = el.activeDescendantElement!;
    await waitFor(
      () => getComputedStyle(active).visibility,
      (visibility) => visibility === 'visible',
    );
    expect(getComputedStyle(active).visibility).to.equal('visible');
    expect(active.tabIndex).to.equal(-1);
    expect(await el.focusActiveOption()).to.be.true;
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id']).to.equal('alice');
  } finally {
    textarea.remove();
  }
});

it('resolves false immediately from focusActiveOption when the popover is not open', async () => {
  const el = (await fixture(html`<lr-mention-popover></lr-mention-popover>`)) as LyraMentionPopover;
  el.items = ITEMS;
  await el.updateComplete;
  expect(el.open).to.be.false;
  expect(await el.focusActiveOption()).to.equal(false);
});

it('resolves false and never moves focus when the ownsFocus predicate throws', async () => {
  const el = await openWithItems();
  const textarea = document.createElement('textarea');
  document.body.appendChild(textarea);
  try {
    el.anchor = textarea;
    await el.updateComplete;
    textarea.focus();
    const result = await el.focusActiveOption({
      ownsFocus: () => {
        throw new Error('boom');
      },
    });
    expect(result).to.equal(false);
    expect(document.activeElement === textarea).to.be.true;
  } finally {
    textarea.remove();
  }
});

it('refuses a stale fallback focus transfer when caller ownership expires during its awaited render', async () => {
  const el = await openWithItems();
  const textarea = document.createElement('textarea');
  const outside = document.createElement('button');
  document.body.append(textarea, outside);
  try {
    el.anchor = textarea;
    await el.updateComplete;
    textarea.focus();

    // Leave a candidate render pending so focusActiveOption() must cross an actual await boundary.
    el.query = 'bob';
    let ownsFocus = true;
    const pending = el.focusActiveOption({ ownsFocus: () => ownsFocus });
    ownsFocus = false;
    outside.focus();

    expect(await pending).to.equal(false);
    expect(document.activeElement === outside).to.be.true;
    expect(el.shadowRoot!.activeElement === null).to.be.true;
  } finally {
    textarea.remove();
    outside.remove();
  }
});

it('does not restore an option after placement settles once real focus has left the textarea session', async () => {
  const el = await openWithItems();
  const textarea = document.createElement('textarea');
  const outside = document.createElement('button');
  const pendingPlacement = createPendingPlacement();
  document.body.append(textarea, outside);
  try {
    el.anchor = textarea;
    await el.updateComplete;
    textarea.focus();
    expect(await el.focusActiveOption()).to.equal(true);

    replacePlacement(el, pendingPlacement.handle);
    el.items = ITEMS.slice(0, 2);
    await el.updateComplete;
    outside.focus();
    pendingPlacement.resolve(true);
    await Promise.resolve();
    await Promise.resolve();

    expect(document.activeElement === outside).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[tabindex="0"]').length).to.equal(0);
  } finally {
    pendingPlacement.handle();
    textarea.remove();
    outside.remove();
  }
});

it('invalidates a pending fallback focus transfer on close, candidate replacement, and disconnect', async () => {
  for (const invalidate of [
    (el: LyraMentionPopover) => {
      el.open = false;
    },
    (el: LyraMentionPopover) => {
      el.items = [];
    },
    (el: LyraMentionPopover) => {
      el.remove();
    },
  ]) {
    const el = await openWithItems();
    const textarea = document.createElement('textarea');
    const outside = document.createElement('button');
    document.body.append(textarea, outside);
    try {
      el.anchor = textarea;
      await el.updateComplete;
      textarea.focus();
      el.query = 'bob';
      const pending = el.focusActiveOption({ ownsFocus: () => document.activeElement === textarea });
      outside.focus();
      invalidate(el);

      expect(await pending).to.equal(false);
      expect(document.activeElement === outside).to.be.true;
    } finally {
      el.remove();
      textarea.remove();
      outside.remove();
    }
  }
});

it('invalidates a textarea focus transfer when close/reopen, query, or anchor returns to its original snapshot', async () => {
  const invalidations: readonly {
    readonly name: string;
    readonly apply: (el: LyraMentionPopover, textarea: HTMLTextAreaElement, alternate: HTMLTextAreaElement) => void;
  }[] = [
    {
      name: 'close/reopen',
      apply: (el) => {
        el.open = false;
        el.open = true;
      },
    },
    {
      name: 'query roundtrip',
      apply: (el) => {
        el.query = 'bob';
        el.query = '';
      },
    },
    {
      name: 'anchor roundtrip',
      apply: (el, textarea, alternate) => {
        el.anchor = alternate;
        el.anchor = textarea;
      },
    },
  ];

  for (const { name, apply } of invalidations) {
    const el = await openWithItems();
    const textarea = document.createElement('textarea');
    const alternate = document.createElement('textarea');
    document.body.append(textarea, alternate);
    try {
      el.anchor = textarea;
      await el.updateComplete;
      await waitFor(
        () => getComputedStyle(listbox(el)).visibility,
        (visibility) => visibility === 'visible',
      );
      textarea.focus();
      // Schedule a render before starting the transfer. The later mutations return to this exact
      // snapshot before that render settles, which defeats value-only snapshot comparisons.
      el.query = 'bob';
      const pending = el.focusActiveOption({ ownsFocus: () => document.activeElement === textarea });
      if (name === 'query roundtrip') {
        el.query = '';
        el.query = 'bob';
      } else {
        apply(el, textarea, alternate);
      }
      await el.updateComplete;

      expect(await pending, `${name} must invalidate the stale textarea focus transfer`).to.equal(false);
      expect(document.activeElement === textarea).to.equal(true);
      expect(el.shadowRoot!.activeElement === null).to.equal(true);
    } finally {
      textarea.remove();
      alternate.remove();
    }
  }
});

it('keeps the fallback open when the host blur contract recognizes focus entering the popover', async () => {
  const el = await openWithItems();
  const textarea = document.createElement('textarea');
  document.body.appendChild(textarea);
  try {
    el.anchor = textarea;
    await el.updateComplete;
    let movedIntoPopover = false;
    textarea.addEventListener('blur', (event) => {
      movedIntoPopover = event.relatedTarget === el;
      if (!movedIntoPopover) el.open = false;
    });

    textarea.focus();
    expect(await el.focusActiveOption()).to.be.true;
    await el.updateComplete;
    expect(movedIntoPopover).to.be.true;
    expect(el.open).to.be.true;
  } finally {
    textarea.remove();
  }
});

it('drops fallback focus ownership on the next update once real focus has already left the shadow tree by any other means', async () => {
  const el = await openWithItems();
  const textarea = document.createElement('textarea');
  document.body.appendChild(textarea);
  const outside = document.createElement('button');
  document.body.appendChild(outside);
  try {
    el.anchor = textarea;
    await el.updateComplete;
    expect(await el.focusActiveOption()).to.be.true;
    expect(el.shadowRoot!.querySelectorAll('[tabindex="0"]').length).to.equal(1);

    // Focus leaves the shadow tree directly (not via blur/query/items/filter/open/disconnect --
    // e.g. some unrelated script on the page moving focus), so none of the other guarded paths
    // ever get a chance to notice.
    outside.focus();

    // A benign update that doesn't itself touch open/anchor/candidates-emptying.
    el.query = 'a';
    await el.updateComplete;

    expect(
      el.shadowRoot!.querySelectorAll('[tabindex="0"]').length,
      'ownership must have been dropped since focus already left the shadow tree',
    ).to.equal(0);
  } finally {
    textarea.remove();
    outside.remove();
  }
});

it('falls back to focusing the listbox itself when candidates empty out while the anchor is no longer connected', async () => {
  const el = await openWithItems();
  const textarea = document.createElement('textarea');
  document.body.appendChild(textarea);
  try {
    el.anchor = textarea;
    await el.updateComplete;
    expect(await el.focusActiveOption()).to.be.true;

    // Disconnect the anchor without closing the popover or touching candidates yet, so
    // willUpdate's own anchor-connected empty-candidates guard can no longer apply once
    // candidates do empty out below.
    textarea.remove();
    el.items = [];
    await el.updateComplete;

    expect(el.shadowRoot!.activeElement === listbox(el)).to.be.true;
  } finally {
    // textarea already removed above
  }
});

it('recovers real fallback focus when filtering invalidates the focused option', async () => {
  const el = await openWithItems();
  const textarea = document.createElement('textarea');
  textarea.id = 'mention-focus-return';
  document.body.appendChild(textarea);
  try {
    el.anchor = textarea;
    await el.updateComplete;
    expect(await el.focusActiveOption()).to.be.true;

    el.query = 'bob';
    await el.updateComplete;
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id']).to.equal('bob');

    el.query = 'no-match';
    await el.updateComplete;
    expect(document.activeElement?.id).to.equal(textarea.id);

    el.query = '';
    await el.updateComplete;
    expect(await el.focusActiveOption()).to.be.true;
    el.items = [];
    await el.updateComplete;
    expect(document.activeElement?.id).to.equal(textarea.id);
  } finally {
    textarea.remove();
  }
});

it('reacts to a filter-only change and leaves no stale internal Tab stop when results empty', async () => {
  const el = await openWithItems();
  const textarea = document.createElement('textarea');
  textarea.id = 'mention-filter-focus-return';
  document.body.appendChild(textarea);
  try {
    el.anchor = textarea;
    el.query = 'alice';
    await el.updateComplete;
    expect(await el.focusActiveOption()).to.be.true;

    el.filter = () => false;
    await el.updateComplete;
    await el.updateComplete;
    expect(document.activeElement?.id).to.equal(textarea.id);
    expect(listbox(el).getAttribute('tabindex')).to.equal('-1');
    expect(el.shadowRoot!.querySelectorAll('[tabindex="0"]').length).to.equal(0);
  } finally {
    textarea.remove();
  }
});

it('returns owned fallback focus to a surviving anchor before disconnecting', async () => {
  const el = await openWithItems();
  const textarea = document.createElement('textarea');
  textarea.id = 'mention-disconnect-focus-return';
  document.body.appendChild(textarea);
  try {
    el.anchor = textarea;
    await el.updateComplete;
    expect(await el.focusActiveOption()).to.be.true;

    el.remove();
    expect(document.activeElement?.id).to.equal(textarea.id);
  } finally {
    textarea.remove();
  }
});

it('positions the popup (position: fixed) against a plain non-text-control anchor', async () => {
  const wrap = await fixture(html`
    <div>
      <button id="trigger" style="position:absolute; top:120px; left:80px; width:40px; height:20px;">@</button>
      <lr-mention-popover></lr-mention-popover>
    </div>
  `);
  const trigger = wrap.querySelector('#trigger') as HTMLElement;
  const el = wrap.querySelector('lr-mention-popover') as LyraMentionPopover;
  el.anchor = trigger;
  el.items = ITEMS;
  el.open = true;
  await el.updateComplete;

  await waitFor(
    () => listbox(el).style.left,
    (left) => left !== '',
  );
  expect(listbox(el).style.position).to.equal('fixed');
});

it('anchors caret-precisely against a real <textarea>, tracking selectionStart as query changes', async () => {
  const wrap = await fixture(html`
    <div>
      <textarea
        id="ta"
        style="position:absolute; top:50px; left:50px; width:300px; height:80px; font: 16px monospace;"
      ></textarea>
      <lr-mention-popover></lr-mention-popover>
    </div>
  `);
  const textarea = wrap.querySelector('#ta') as HTMLTextAreaElement;
  const el = wrap.querySelector('lr-mention-popover') as LyraMentionPopover;

  textarea.value = 'hello @world';
  textarea.setSelectionRange(7, 7);
  el.anchor = textarea;
  el.items = ITEMS;
  el.query = 'w';
  el.open = true;
  await el.updateComplete;
  await waitFor(
    () => listbox(el).style.left,
    (left) => left !== '',
  );
  const firstLeft = parseFloat(listbox(el).style.left);

  textarea.setSelectionRange(12, 12);
  el.query = 'world';
  await el.updateComplete;
  await waitFor(
    () => parseFloat(listbox(el).style.left),
    (left) => left !== firstLeft,
  );
  const secondLeft = parseFloat(listbox(el).style.left);

  expect(secondLeft).to.not.equal(firstLeft);
});

for (const controlTag of ['textarea', 'input'] as const) {
  it(`keeps markup literal in the cached ${controlTag} caret mirror across value and selection changes`, async () => {
    const el = (await fixture(html`<lr-mention-popover></lr-mention-popover>`)) as LyraMentionPopover;
    const control = document.createElement(controlTag);
    control.style.cssText = 'width:300px; height:80px; font:16px monospace;';
    document.body.append(control);
    const mirrors: HTMLDivElement[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof HTMLDivElement && node.style.left === '-9999px') mirrors.push(node);
        }
      }
    });
    observer.observe(document.body, { childList: true });

    const before = '<img src="invalid:" onerror="this.remove()">&amp; @';
    const after = '</span><svg onload="this.remove()">&lt;</svg>';
    try {
      control.value = before + after;
      control.setSelectionRange(before.length, before.length);
      el.anchor = control;
      el.items = ITEMS;
      el.open = true;
      await el.updateComplete;
      await waitUntil(() => mirrors.length > 0);
      const mirror = mirrors[0]!;
      const prefix = mirror.firstChild!;
      const marker = mirror.lastElementChild!;
      const suffix = marker.firstChild!;
      expect(prefix.nodeType).to.equal(Node.TEXT_NODE);
      expect(suffix.nodeType).to.equal(Node.TEXT_NODE);
      expect(prefix.textContent).to.equal(before);
      expect(suffix.textContent).to.equal(after);
      expect(mirror.querySelectorAll('*').length).to.equal(1);
      expect(marker.localName).to.equal('span');
      expect(mirror.isConnected).to.equal(false);

      mirrors.length = 0;
      control.value = after + before;
      control.setSelectionRange(after.length, after.length);
      el.query = 'a';
      await el.updateComplete;
      await waitUntil(() => mirrors.length > 0);
      expect(mirrors[0] === mirror).to.equal(true);
      expect(mirror.firstChild === prefix).to.equal(true);
      expect(marker.firstChild === suffix).to.equal(true);
      expect(prefix.textContent).to.equal(after);
      expect(suffix.textContent).to.equal(before);
      expect(mirror.querySelectorAll('*').length).to.equal(1);

      mirrors.length = 0;
      control.setSelectionRange(control.value.length, control.value.length);
      el.query = 'al';
      await el.updateComplete;
      await waitUntil(() => mirrors.length > 0);
      expect(prefix.textContent).to.equal(control.value);
      expect(suffix.textContent).to.equal('\u200b');
      expect(mirror.querySelectorAll('*').length).to.equal(1);
    } finally {
      observer.disconnect();
      el.remove();
      control.remove();
    }
  });
}

it('anchors across documents via a live virtual caret without appending nodes to document.body', async () => {
  const textarea = document.createElement('textarea');
  textarea.style.cssText = 'position:absolute; width:300px; height:80px; font:16px monospace;';
  document.body.appendChild(textarea);
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameTextarea = frameDocument.createElement('textarea');
  frameTextarea.style.cssText = 'position:absolute; width:300px; height:80px; font:16px monospace;';
  frameDocument.body.append(frameTextarea);

  const el = await openWithItems();
  const bodyChildrenBefore = document.body.childElementCount;
  const frameChildrenBefore = frameDocument.body.childElementCount;
  try {
    el.anchor = textarea;
    await el.updateComplete;
    expect(document.body.childElementCount, 'no virtual anchor div appended to main body').to.equal(bodyChildrenBefore);

    el.anchor = frameTextarea;
    await el.updateComplete;
    expect(document.body.childElementCount).to.equal(bodyChildrenBefore);
    expect(frameDocument.body.childElementCount, 'no virtual anchor div appended to frame body').to.equal(frameChildrenBefore);
  } finally {
    textarea.remove();
    frame.remove();
  }
});

it('tracks scroll of an ancestor container and updates caret positioning without mutating body', async () => {
  const scroller = await fixture<HTMLDivElement>(html`
    <div style="height: 120px; overflow: auto; position: relative; border: 1px solid transparent">
      <div style="height: 20px"></div>
      <textarea aria-label="Scrollable composer" style="width: 240px; height: 60px; font: 16px monospace">hello @a</textarea>
      <div style="height: 360px"></div>
    </div>
  `);
  const textarea = scroller.querySelector('textarea')!;
  textarea.setSelectionRange(8, 8);
  const el = await fixture<LyraMentionPopover>(html`<lr-mention-popover></lr-mention-popover>`);
  const bodyChildrenAfterMount = document.body.childElementCount;
  el.anchor = textarea;
  el.items = ITEMS;
  el.open = true;
  await el.updateComplete;
  await waitUntil(() => listbox(el).getBoundingClientRect().top > 0, 'listbox positioned');
  const topBefore = listbox(el).getBoundingClientRect().top;
  expect(document.body.childElementCount, 'opening did not append a virtual anchor div to body').to.equal(
    bodyChildrenAfterMount,
  );

  scroller.scrollTop = 40;
  scroller.dispatchEvent(new Event('scroll'));
  await waitUntil(
    () => listbox(el).getBoundingClientRect().top < topBefore - 20,
    'listbox follows scrolled textarea caret',
  );
  expect(listbox(el).getBoundingClientRect().top).to.be.lessThan(topBefore - 20);
});

it('anchors an adopted mention popover in a foreign document without leaking body nodes', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const textarea = frameDocument.createElement('textarea');
  textarea.style.cssText = 'position:absolute; width:300px; height:80px; font:16px monospace;';
  textarea.value = 'hello @world';
  textarea.setSelectionRange(12, 12);
  frameDocument.body.append(textarea);
  const el = document.createElement('lr-mention-popover') as LyraMentionPopover;

  try {
    document.body.append(el);
    await el.updateComplete;
    frameDocument.body.append(frameDocument.adoptNode(el));
    const frameChildrenAfterAdopt = frameDocument.body.childElementCount;
    el.anchor = textarea;
    el.items = ITEMS;
    el.open = true;
    await el.updateComplete;
    expect(frameDocument.body.childElementCount).to.equal(frameChildrenAfterAdopt);
    expect(el.open).to.equal(true);
  } finally {
    el.remove();
    textarea.remove();
    frame.remove();
  }
});

it('defaults the listbox accessible name to "Suggestions", overridable via label', async () => {
  const el = await openWithItems();
  expect(listbox(el).getAttribute('aria-label')).to.equal('Suggestions');
  el.label = 'Mention someone';
  await el.updateComplete;
  expect(listbox(el).getAttribute('aria-label')).to.equal('Mention someone');
});

it('a host aria-label attribute overrides the label property and the localized default', async () => {
  const el = (await fixture(
    html`<lr-mention-popover label="Mention someone" aria-label="Custom name"></lr-mention-popover>`,
  )) as LyraMentionPopover;
  const anchor = document.createElement('div');
  document.body.appendChild(anchor);
  el.anchor = anchor;
  el.items = ITEMS;
  el.open = true;
  await el.updateComplete;
  expect(listbox(el).getAttribute('aria-label')).to.equal('Custom name');
});

it('forwards an explicitly empty host aria-label to the listbox owner', async () => {
  const wrapper = await fixture(html`
    <div>
      <div id="anchor"></div>
      <lr-mention-popover label="Mention someone" aria-label=""></lr-mention-popover>
    </div>
  `);
  const el = wrapper.querySelector('lr-mention-popover') as LyraMentionPopover;
  el.anchor = wrapper.querySelector('#anchor') as HTMLElement;
  el.items = ITEMS;
  el.open = true;
  await el.updateComplete;
  const owner = listbox(el);
  expect(owner.hasAttribute('aria-label')).to.equal(true);
  expect(owner.getAttribute('aria-label')).to.equal('');
});

it('keeps a dynamically emptied host aria-label on the listbox owner and restores the label fallback when absent', async () => {
  const wrapper = await fixture(html`
    <div>
      <div id="anchor"></div>
      <lr-mention-popover label="Mention someone" aria-label="Custom name"></lr-mention-popover>
    </div>
  `);
  const el = wrapper.querySelector('lr-mention-popover') as LyraMentionPopover;
  el.anchor = wrapper.querySelector('#anchor') as HTMLElement;
  el.items = ITEMS;
  el.open = true;
  await el.updateComplete;
  const owner = listbox(el);
  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(owner.hasAttribute('aria-label')).to.equal(true);
  expect(owner.getAttribute('aria-label')).to.equal('');

  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(owner.getAttribute('aria-label')).to.equal('Mention someone');
});

for (const attribute of ['label', 'empty-text']) {
  it(`restores localized mention copy when the ${attribute} attribute is removed`, async () => {
    const el = await openWithItems([]);
    const anchor = el.anchor;
    const read = (): string | null => attribute === 'label'
      ? listbox(el).getAttribute('aria-label')
      : el.shadowRoot!.querySelector('[part="empty"]')!.textContent;
    try {
      el.setAttribute(attribute, 'Authored copy');
      await el.updateComplete;
      expect(read()).to.equal('Authored copy');
      el.removeAttribute(attribute);
      await el.updateComplete;
      expect(read()).to.equal(attribute === 'label' ? 'Suggestions' : 'No matches');
      el.strings = { mentionSuggestions: 'Mention options', noMatches: 'No matching people' };
      await el.updateComplete;
      expect(read()).to.equal(attribute === 'label' ? 'Mention options' : 'No matching people');
      el.setAttribute(attribute, '');
      await el.updateComplete;
      expect(read()).to.equal('');
      el.setAttribute(attribute, 'Authored copy');
      await el.updateComplete;
      expect(read()).to.equal('Authored copy');
    } finally {
      el.remove();
      if (anchor instanceof HTMLElement) anchor.remove();
    }
  });
}

it('honors a strings override for mentionSuggestions/noMatches while label/emptyText are left at their defaults', async () => {
  const el = await openWithItems([]);
  el.strings = {
    mentionSuggestions: 'Suggestions de mention',
    noMatches: 'Aucun résultat',
  };
  await el.updateComplete;
  expect(listbox(el).getAttribute('aria-label')).to.equal('Suggestions de mention');
  const empty = el.shadowRoot!.querySelector('[part="empty"]') as HTMLElement;
  expect(empty.textContent).to.equal('Aucun résultat');
});
