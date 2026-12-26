import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-memory-panel.js';
import type { LyraMemoryPanel, LyraMemoryItem } from '../../lr-memory-panel.js';
import type { LyraConfirmBar } from '../../agent-tools/confirm-bar/confirm-bar.class.js';
import { deepActiveElementIn as deepActiveElement } from '../../../internal/active-element.js';
import { settleFocus, readyConfirmBar, shortTermItems, longTermItems, populated } from '../../../../test/memory-panel-fixtures.js';

// Locale/numbering fixtures intentionally use English fallback text.
expectLocaleFallback('ar-u-nu-arab', [
  'memoryPanelLabel',
  'noData',
  'memoryPanelShortTermHeading',
  'memoryPanelLongTermHeading',
  'memoryPanelForgetAll',
  'removeWithContext',
  'remove',
  'memoryPanelConfirmForgetHeading',
  'memoryPanelConfirmForgetBody',
  'deny',
  'approve',
]);

describe('lr-memory-panel controlled-list focus restoration', () => {
  const shortTerm: LyraMemoryItem[] = [
    { id: 's1', text: 'First short-term memory.' },
    { id: 's2', text: 'Second short-term memory.' },
    { id: 's3', text: 'Third short-term memory.' },
  ];
  const longTerm: LyraMemoryItem[] = [{ id: 'l1', text: 'Long-term memory.' }];

  async function controlled(): Promise<LyraMemoryPanel> {
    const el = (await fixture(
      html`<lr-memory-panel></lr-memory-panel>`
    )) as LyraMemoryPanel;
    el.shortTerm = [...shortTerm];
    el.longTerm = [...longTerm];
    await el.updateComplete;
    return el;
  }

  function focusRowAction(el: LyraMemoryPanel, id: string): void {
    const row = el.shadowRoot!.querySelector(`[part="item"][data-id="${id}"]`)!;
    (row.querySelector('[part="remove-button"]') as HTMLButtonElement).focus();
  }

  it('keeps focus in the same section when the focused row disappears', async () => {
    const el = await controlled();
    focusRowAction(el, 's2');
    expect(el.shadowRoot!.activeElement != null).to.equal(true);

    el.shortTerm = [shortTerm[0]!, shortTerm[2]!];
    await settleFocus(el);
    const focused = el.shadowRoot!.activeElement!;
    expect(focused.closest('[part="item"]')?.getAttribute('data-id')).to.equal(
      's3'
    );
  });

  it('follows a surviving row to its new position when an earlier sibling is removed', async () => {
    const el = await controlled();
    focusRowAction(el, 's3');
    el.shortTerm = [shortTerm[1]!, shortTerm[2]!]; // drop s1; s3 survives, shifting index 2 -> 1
    await settleFocus(el);
    expect(
      el
        .shadowRoot!.activeElement!.closest('[part="item"]')
        ?.getAttribute('data-id')
    ).to.equal('s3');
  });

  it('clamps to the last surviving row when the tail is removed', async () => {
    const el = await controlled();
    focusRowAction(el, 's3');
    el.shortTerm = [shortTerm[0]!];
    await settleFocus(el);
    expect(
      el
        .shadowRoot!.activeElement!.closest('[part="item"]')
        ?.getAttribute('data-id')
    ).to.equal('s1');
  });

  it('leaves focus alone when the focused row keeps its position', async () => {
    const el = await controlled();
    focusRowAction(el, 's2');
    el.shortTerm = [...shortTerm];
    await settleFocus(el);
    expect(
      el
        .shadowRoot!.activeElement!.closest('[part="item"]')
        ?.getAttribute('data-id')
    ).to.equal('s2');
  });

  it('parks focus on the panel itself once every memory is gone', async () => {
    const el = await controlled();
    focusRowAction(el, 's1');
    el.shortTerm = [];
    el.longTerm = [];
    await settleFocus(el);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
  });

  it('ignores a replacement of the other section entirely', async () => {
    const el = await controlled();
    focusRowAction(el, 's2');
    const before = el.shadowRoot!.activeElement;
    el.longTerm = [];
    await settleFocus(el);
    expect(el.shadowRoot!.activeElement === before).to.equal(true);
  });
});

describe('lr-memory-panel render cap', () => {
  it('caps rendered item rows at 500 PER SECTION and shows a localized truncation notice', async () => {
    const manyShortTerm: LyraMemoryItem[] = Array.from({ length: 520 }, (_unused, index) => ({
      id: `s-${index}`,
      text: `Short-term memory ${index}`,
    }));
    const el = (await fixture(html`<lr-memory-panel></lr-memory-panel>`)) as LyraMemoryPanel;
    el.shortTerm = manyShortTerm;
    el.longTerm = longTermItems;
    await el.updateComplete;

    const shortTermSection = [...el.shadowRoot!.querySelectorAll('[part="section"]')].find(
      (section) => section.getAttribute('data-scope') === 'short-term'
    )!;
    expect(
      shortTermSection.querySelectorAll('[part="item"]').length,
      'the short-term projection stays capped'
    ).to.equal(500);
    const limit = shortTermSection.querySelector('[part="limit"]');
    expect(limit, 'a localized truncation notice is shown').to.exist;
    expect(limit!.textContent).to.contain('500');

    // The unaffected long-term section renders every item and shows no truncation notice.
    const longTermSection = [...el.shadowRoot!.querySelectorAll('[part="section"]')].find(
      (section) => section.getAttribute('data-scope') === 'long-term'
    )!;
    expect(longTermSection.querySelectorAll('[part="item"]').length).to.equal(
      longTermItems.length
    );
    expect(longTermSection.querySelector('[part="limit"]') === null).to.equal(true);
  });

  it('renders no truncation notice at or under the render cap', async () => {
    const el = await populated();
    expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
  });
});

describe('lr-memory-panel disclosure events', () => {
  it('fires only lr-retrieval-disclosure-change, never the removed lr-toggle, lr-memory-toggle, lr-chunk-toggle or lr-expand', async () => {
    const el = await populated();
    const toggle = el.shadowRoot!.querySelector(
      '[part="item"][data-id="l1"] [part="expand-toggle"]'
    ) as HTMLButtonElement;
    const seen: { type: string; detail: unknown; cancelable: boolean }[] = [];
    for (const type of ['lr-retrieval-disclosure-change', 'lr-toggle', 'lr-memory-toggle', 'lr-chunk-toggle', 'lr-expand']) {
      el.addEventListener(type, (event) => {
        const custom = event as CustomEvent;
        seen.push({ type, detail: { ...custom.detail }, cancelable: custom.cancelable });
      });
    }
    toggle.click();
    await el.updateComplete;
    const detail = { kind: 'memory', memoryId: 'l1', scope: 'long-term', expanded: true };
    expect(seen).to.deep.equal([{ type: 'lr-retrieval-disclosure-change', detail, cancelable: false }]);
  });
});

describe('lr-memory-panel heading level', () => {
  it('keeps level 3 by default, takes heading-level, and drops heading semantics for none', async () => {
    const el = await fixture<LyraMemoryPanel>(html`<lr-memory-panel .shortTerm=${[{ id: 's', text: 'note' }]}></lr-memory-panel>`);
    const heading = (): Element => el.shadowRoot!.querySelector('[part="heading"]')!;
    expect([heading().getAttribute('role'), heading().getAttribute('aria-level')]).to.deep.equal(['heading', '3']);
    el.setAttribute('heading-level', '5');
    await el.updateComplete;
    expect(heading().getAttribute('aria-level')).to.equal('5');
    el.setAttribute('heading-level', 'none');
    await el.updateComplete;
    expect([heading().getAttribute('role'), heading().getAttribute('aria-level')]).to.deep.equal([null, null]);
  });
});

describe('lr-memory-panel hostile memory rows', () => {
  it('omits rows that are not records, cannot be read, or hide a field behind an accessor', async () => {
    const unreadable = Proxy.revocable({ id: 'revoked', text: 'Revoked memory' }, {});
    unreadable.revoke();
    const accessor = { id: 'accessor', text: 'Accessor memory' } as LyraMemoryItem;
    Object.defineProperty(accessor, 'confidence', {
      enumerable: true,
      get: () => {
        throw new Error('confidence accessor must not run');
      },
    });
    const el = await fixture<LyraMemoryPanel>(html`
      <lr-memory-panel
        .shortTerm=${[
          null,
          'text',
          ['array'],
          unreadable.proxy,
          accessor,
          { id: 'valid', text: 'Valid memory' },
        ] as unknown as LyraMemoryItem[]}
      ></lr-memory-panel>
    `);

    expect(
      [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')].map(
        (row) => row.dataset['id']
      )
    ).to.deep.equal(['valid']);
  });

  it('treats collections that are not objects as empty', async () => {
    const el = await fixture<LyraMemoryPanel>(html`
      <lr-memory-panel
        .shortTerm=${undefined as unknown as LyraMemoryItem[]}
        .longTerm=${'memories' as unknown as LyraMemoryItem[]}
      ></lr-memory-panel>
    `);

    expect(el.shadowRoot!.querySelectorAll('[part="item"]')).to.have.lengthOf(0);
    expect(el.shadowRoot!.querySelector('lr-empty') === null).to.equal(false);
  });
});

describe('per-item control names', () => {
  it('names the expand toggle with the item text', async () => {
    const el = await populated();
    const toggle = el.shadowRoot!.querySelector('[part="item"][data-id="l1"] [part="expand-toggle"]')!;
    expect(toggle.getAttribute('aria-label')).to.equal(`Show more: ${longTermItems[0]!.text}`);
  });
});

describe('lr-memory-panel focus continuity and pointer paint', () => {
  it('returns focus to the row action when a clone at the same position closes its focused confirmation', async () => {
    const item: LyraMemoryItem = { id: 'same', text: 'Same memory' };
    const el = (await fixture(html`<lr-memory-panel .shortTerm=${[item]}></lr-memory-panel>`)) as LyraMemoryPanel;
    const remove = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!;
    await focusByKeyboard(remove);
    remove.click();
    await settleFocus(el);
    expect(el.shadowRoot!.activeElement?.localName).to.equal('lr-confirm-bar');
    el.shortTerm = [{ ...item }];
    await settleFocus(el);
    expect(el.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(0);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('remove-button');
  });

  it('returns focus to the row when a replacement at the same position drops the focused disclosure', async () => {
    const grounded: LyraMemoryItem = { id: 'g', text: 'Grounded', provenance: { entities: [{ id: 'e1', label: 'Alex', type: 'person' }] } };
    const el = (await fixture(html`<lr-memory-panel .shortTerm=${[grounded]}></lr-memory-panel>`)) as LyraMemoryPanel;
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="expand-toggle"]')!);
    el.shortTerm = [{ id: 'g', text: 'Grounded' }];
    await settleFocus(el);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('item');
  });

  it('leaves focus where the user moved it while a confirmation was opening', async () => {
    const el = (await fixture(html`<div><input aria-label="Elsewhere" /><lr-memory-panel .shortTerm=${shortTermItems}></lr-memory-panel></div>`)) as HTMLDivElement;
    const panel = el.querySelector('lr-memory-panel') as LyraMemoryPanel;
    const elsewhere = el.querySelector('input')!;
    const remove = panel.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!;
    await focusByKeyboard(remove);
    remove.click();
    elsewhere.focus();
    await settleFocus(panel);
    expect(panel.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(1);
    expect(document.activeElement === elsewhere).to.equal(true);
  });

  it('ignores navigation keys on an action that was replaced by its confirmation', async () => {
    const el = (await fixture(html`<lr-memory-panel .shortTerm=${shortTermItems}></lr-memory-panel>`)) as LyraMemoryPanel;
    const remove = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!;
    remove.click();
    await el.updateComplete;
    expect(remove.isConnected).to.equal(false);
    for (const key of ['ArrowLeft', 'ArrowDown']) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      remove.dispatchEvent(event);
      expect(event.defaultPrevented, key).to.equal(false);
    }
  });

  it('wraps long headings and toggles, rings a focused root, and outlines pointer targets under forced colors', async () => {
    const grounded: LyraMemoryItem = { id: 'g', text: 'Grounded', provenance: { entities: [{ id: 'e1', label: 'Alex', type: 'person' }] } };
    const wrapper = (await fixture(html`<div style="inline-size: 320px"><lr-memory-panel data-lr-theme-scope
      style="--lr-focus-ring-width: 3px;" .shortTerm=${[grounded]}
      .strings=${{ memoryPanelShortTermHeading: 'W'.repeat(120) }}
    ></lr-memory-panel></div>`)) as HTMLDivElement;
    const el = wrapper.querySelector('lr-memory-panel') as LyraMemoryPanel;
    expect(getComputedStyle(el).maxInlineSize).to.equal('100%');
    const heading = el.shadowRoot!.querySelector<HTMLElement>('[part="heading"]')!;
    expect(heading.getBoundingClientRect().width).to.be.at.most(320);
    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="expand-toggle"]')!;
    expect(getComputedStyle(toggle).textAlign).to.equal('start');
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await focusByKeyboard(base);
    expect(getComputedStyle(base).outlineWidth).to.equal('3px');
    const add = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="add-button"]')!;
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      await hoverUntilMatched(add, 'pointer did not reach the add action');
      await waitUntil(() => getComputedStyle(add).outlineStyle === 'solid', 'hover drew no forced-colors outline');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});

describe('hardening', () => {
  async function openRemoveConfirmation(el: LyraMemoryPanel, id = 's1'): Promise<LyraConfirmBar> {
    const row = el.shadowRoot!.querySelector<HTMLElement>(`[part="item"][data-id="${id}"]`)!;
    const initiator = row.querySelector<HTMLButtonElement>('[part="remove-button"]')!;
    await focusByKeyboard(initiator);
    initiator.click();
    await el.updateComplete;
    const bar = await readyConfirmBar(row);
    await settleFocus(el);
    return bar;
  }

  it('does not pull focus back after it moved outside while a closed confirmation recovers', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-memory-panel></lr-memory-panel><button id="outside">Outside</button></div>`);
    const el = wrapper.querySelector<LyraMemoryPanel>('lr-memory-panel')!;
    el.shortTerm = shortTermItems; el.longTerm = longTermItems; await el.updateComplete;
    await openRemoveConfirmation(el);
    const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
    el.shortTerm = [{ ...shortTermItems[0]! }, shortTermItems[1]!];
    await el.updateComplete;
    outside.focus();
    await settleFocus(el);
    expect(document.activeElement?.id).to.equal('outside');
  });

  it('closes a pending confirmation when disconnected', async () => {
    const el = await populated();
    await openRemoveConfirmation(el);
    const parent = el.parentNode!;
    el.remove();
    parent.appendChild(el);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(0);
  });

  it('leaves the confirmation open for a composing or already-handled Escape', async () => {
    const el = await populated();
    await openRemoveConfirmation(el);
    const target = deepActiveElement(document) as HTMLElement;
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(1);
    const veto = (event: Event) => event.preventDefault();
    el.shadowRoot!.addEventListener('keydown', veto, { capture: true });
    try {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
      await el.updateComplete;
    } finally { el.shadowRoot!.removeEventListener('keydown', veto, { capture: true }); }
    expect(el.shadowRoot!.querySelectorAll('lr-confirm-bar').length).to.equal(1);
  });

  it('does not rove on an arrow key another handler already claimed', async () => {
    const el = await populated();
    const adds = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[data-scope="short-term"] [part="add-button"]')];
    await focusByKeyboard(adds[0]!);
    const veto = (event: Event) => event.preventDefault();
    el.shadowRoot!.addEventListener('keydown', veto, { capture: true });
    try {
      adds[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
    } finally { el.shadowRoot!.removeEventListener('keydown', veto, { capture: true }); }
    expect(el.shadowRoot!.activeElement === adds[0]).to.equal(true);
  });

  it('normalizes removed or invalid size and frame attributes to their defaults', async () => {
    const el = await fixture<LyraMemoryPanel>(html`<lr-memory-panel size="s" frame="plain"></lr-memory-panel>`);
    el.removeAttribute('size'); el.removeAttribute('frame');
    await el.updateComplete;
    expect(el.size).to.equal('m');
    expect(el.frame).to.equal('card');
    el.setAttribute('size', 'huge'); el.setAttribute('frame', 'glass');
    await el.updateComplete;
    expect([el.size, el.getAttribute('size'), el.frame, el.getAttribute('frame')]).to.deep.equal(['m', 'm', 'card', 'card']);
  });

  it('forwards .strings to its confirmation bars and provenance panels', async () => {
    const el = await populated();
    el.strings = { deny: 'Non merci', provenanceEntities: 'Entités liées' };
    await el.updateComplete;
    const bar = await openRemoveConfirmation(el);
    await bar.updateComplete;
    expect(bar.shadowRoot!.querySelector('[part="deny-button"]')!.textContent).to.include('Non merci');
    await settleFocus(el);
    bar.shadowRoot!.querySelector<HTMLElement>('[part="deny-button"]')!.click();
    await settleFocus(el);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-id="l1"] [part="expand-toggle"]')!.click();
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('lr-provenance-panel')!;
    await panel.updateComplete;
    expect(panel.shadowRoot!.textContent).to.include('Entités liées');
  });

  it('renders with thresholds whose tier getters throw, using the default tiers', async () => {
    const el = await populated();
    el.thresholds = { get high(): number { throw new Error('hostile'); }, get medium(): number { throw new Error('hostile'); } };
    await el.updateComplete;
    const tones = [...el.shadowRoot!.querySelectorAll('[part="confidence"]')].map(node => node.getAttribute('data-tone'));
    expect(tones.length).to.equal(3);
  });
});
