import { accessibleName } from '../../../../test/accessible-name.js';
import { expectValidAriaRules } from '../../../../test/aria-rules.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-memory-panel.js';
import type { LyraMemoryPanel, LyraMemoryItem } from '../../lr-memory-panel.js';
import { deepActiveElementIn as deepActiveElement } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { settleFocus, readyConfirmBar, shortTermItems, longTermItems, populated } from '../../../../test/memory-panel-fixtures.js';

it('roves each section primary action while preserving secondary row buttons', async () => {
  const el = await populated();
  const short = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[data-scope="short-term"] [part="add-button"]')];
  const long = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[data-scope="long-term"] [part="remove-button"]')];
  expect(short.map((button) => button.tabIndex)).to.deep.equal([0, -1]);
  expect(long.map((button) => button.tabIndex)).to.deep.equal([0, -1]);
  await focusByKeyboard(short[0]!);
  short[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  expect(el.shadowRoot!.activeElement === short[1]).to.equal(true);
  await el.updateComplete;
  expect(short.map((button) => button.tabIndex)).to.deep.equal([-1, 0]);
  const shortRemove = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[data-scope="short-term"] [part="remove-button"]')];
  expect(shortRemove.map((button) => button.tabIndex)).to.deep.equal([-1, -1]);
  await focusByKeyboard(long[0]!);
  long[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  expect(el.shadowRoot!.activeElement === long[1]).to.equal(true);
  long[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  expect(el.shadowRoot!.activeElement === long[1]).to.equal(true);
});

it('keeps one short-term tab stop across the add and remove columns', async () => {
  const el = await populated();
  const add = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[data-scope="short-term"] [part="add-button"]')];
  const remove = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[data-scope="short-term"] [part="remove-button"]')];
  const stops = () => [...add, ...remove].filter((button) => button.tabIndex === 0).length;
  expect(stops()).to.equal(1);
  await focusByKeyboard(add[0]!);
  add[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  expect(el.shadowRoot!.activeElement === remove[0]).to.equal(true);
  await el.updateComplete;
  expect(remove.map((button) => button.tabIndex)).to.deep.equal([0, -1]);
  expect(stops()).to.equal(1);
  remove[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  expect(el.shadowRoot!.activeElement === remove[1]).to.equal(true);
  await el.updateComplete;
  expect(remove.map((button) => button.tabIndex)).to.deep.equal([-1, 0]);
  remove[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  expect(el.shadowRoot!.activeElement === remove[1]).to.equal(true);
  remove[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  expect(el.shadowRoot!.activeElement === add[1]).to.equal(true);
  await el.updateComplete;
  expect(add.map((button) => button.tabIndex)).to.deep.equal([-1, 0]);
  expect(stops()).to.equal(1);
});

it('swaps the short-term column arrows under RTL', async () => {
  const el = await populated();
  el.dir = 'rtl';
  await el.updateComplete;
  const add = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-scope="short-term"] [part="add-button"]')!;
  const remove = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-scope="short-term"] [part="remove-button"]')!;
  await focusByKeyboard(add);
  add.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  expect(el.shadowRoot!.activeElement === add).to.equal(true);
  add.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  expect(el.shadowRoot!.activeElement === remove).to.equal(true);
});

it('leaves modified and unrelated keys on a section primary action to the browser', async () => {
  const el = await populated();
  const short = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[data-scope="short-term"] [part="add-button"]')];
  await focusByKeyboard(short[0]!);
  for (const init of [{ key: 'ArrowDown', metaKey: true }, { key: 'PageDown' }]) {
    const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
    short[0]!.dispatchEvent(event);
    expect(event.defaultPrevented, init.key).to.equal(false);
    expect(el.shadowRoot!.activeElement === short[0], init.key).to.equal(true);
  }
});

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

it('formats the forget-all confirmation count with the effective locale', async () => {
  const el = (await fixture(
    html`<lr-memory-panel lang="ar-u-nu-arab"></lr-memory-panel>`
  )) as LyraMemoryPanel;
  el.longTerm = Array.from({ length: 12 }, (_, index) => ({
    id: `memory-${index}`,
    text: `Memory ${index}`,
  }));
  await el.updateComplete;
  (
    el.shadowRoot!.querySelector(
      '[part="forget-all-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;
  const section = el.shadowRoot!.querySelector(
    '[part="section"][data-scope="long-term"]'
  )!;
  expect((await readyConfirmBar(section)).textContent).to.include('١٢');
});

it('keeps focus when a controlled longTerm replacement closes an open forget-all confirmation', async () => {
  // The forget-all <lr-confirm-bar> renders outside every [part="item"] and had no `part`, so
  // `captureControlledFocus()` matched neither its row branch nor its forget-all-button branch.
  // A host reassigning `longTerm` while that confirmation was open unmounted the bar and dropped
  // focus to <body> -- a keyboard user was thrown back to the top of the page.
  const el = await populated();
  const section = el.shadowRoot!.querySelector(
    '[part="section"][data-scope="long-term"]'
  )!;
  const forgetAll = el.shadowRoot!.querySelector(
    '[part="forget-all-button"]'
  ) as HTMLButtonElement;
  forgetAll.focus();
  forgetAll.click(); // what Enter on the focused action dispatches
  await el.updateComplete;
  const bar = await readyConfirmBar(section);
  await settleFocus(el);

  expect(
    bar.getAttribute('part'),
    'the confirmation is addressable as a part'
  ).to.equal('forget-all-confirm');
  expect(
    composedContains(bar, deepActiveElement(document)),
    'focus starts in the bar'
  ).to.be.true;

  // Controlled replacement that still leaves long-term memories: the bar unmounts, the
  // "Forget all" action comes back, and focus must land on it rather than on <body>.
  el.longTerm = el.longTerm.slice(0, Math.max(1, el.longTerm.length - 1));
  await el.updateComplete;
  await settleFocus(el);

  expect(
    deepActiveElement(document)?.localName,
    'focus must not fall to body'
  ).to.not.equal('body');
  expect(
    (deepActiveElement(document) as HTMLElement | null)?.getAttribute('part'),
    'focus returns to the Forget all action'
  ).to.equal('forget-all-button');
});

it('moves focus to the stable base wrapper when a controlled longTerm clear empties the list while the forget-all confirmation holds focus', async () => {
  const el = await populated();
  const forgetAll = el.shadowRoot!.querySelector(
    '[part="forget-all-button"]'
  ) as HTMLButtonElement;
  forgetAll.focus();
  forgetAll.click();
  await el.updateComplete;
  const section = el.shadowRoot!.querySelector(
    '[part="section"][data-scope="long-term"]'
  )!;
  await readyConfirmBar(section);
  await settleFocus(el);

  // Unlike the "still has memories" case above, this controlled replacement empties longTerm
  // entirely -- the section itself loses its "Forget all" control, so focus has nowhere stable to
  // land but the root.
  el.longTerm = [];
  await settleFocus(el);

  expect(el.shadowRoot!.querySelector('[part="forget-all-button"]') == null).to
    .be.true;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
});

it('moves focus to the stable base wrapper when a controlled longTerm clear empties the list while the focused "Forget all" button itself disappears', async () => {
  const el = await populated();
  const forgetAll = el.shadowRoot!.querySelector(
    '[part="forget-all-button"]'
  ) as HTMLButtonElement;
  forgetAll.focus();
  el.longTerm = [];
  await settleFocus(el);
  expect(el.shadowRoot!.querySelector('[part="forget-all-button"]') == null).to
    .be.true;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
});

it('omits blank and later duplicate memory ids before rows, counts, and actions', async () => {
  const first = { id: 'same', text: 'First memory' };
  const el = (await fixture(
    html`<lr-memory-panel></lr-memory-panel>`
  )) as LyraMemoryPanel;
  el.shortTerm = [
    { id: '', text: 'Empty id' },
    { id: '   ', text: 'Blank id' },
    first,
    { id: 'same', text: 'Later duplicate' },
  ];
  await el.updateComplete;

  const rows = el.shadowRoot!.querySelectorAll('[part="item"]');
  expect(rows.length).to.equal(1);
  expect(rows[0]!.textContent).to.contain('First memory');
  expect(rows[0]!.textContent).not.to.contain('Later duplicate');

  const pending = oneEvent(el, 'lr-remove');
  (
    rows[0]!.querySelector('[part="remove-button"]') as HTMLButtonElement
  ).click();
  await el.updateComplete;
  const confirm = await readyConfirmBar(rows[0]!);
  (
    confirm.shadowRoot!.querySelector(
      '[part="approve-button"]'
    ) as HTMLButtonElement
  ).click();
  expect((await pending).detail).to.deep.equal({
    memoryId: 'same',
    scope: 'short-term',
  });
});

it('keeps admitted memory provenance opaque through the approved add event', async () => {
  const provenance = {
    entities: [{ id: 'entity', label: 'Opaque provenance', type: 'person' }],
  };
  const memory: LyraMemoryItem = {
    id: 'opaque-memory',
    text: 'The original memory identity must survive approval.',
    provenance,
  };
  const el = await fixture<LyraMemoryPanel>(html`
    <lr-memory-panel .shortTerm=${[memory]}></lr-memory-panel>
  `);
  const row = el.shadowRoot!.querySelector('[part="item"]')!;
  (row.querySelector('[part="add-button"]') as HTMLButtonElement).click();
  await el.updateComplete;
  const confirm = await readyConfirmBar(row);

  const added = oneEvent(el, 'lr-add');
  (
    confirm.shadowRoot!.querySelector(
      '[part="approve-button"]'
    ) as HTMLButtonElement
  ).click();
  const detail = (await added).detail.memory;
  expect(detail === memory).to.equal(true);
  expect(detail.provenance === provenance).to.equal(true);
});

it('uses the cached prior memory projection during controlled focus recovery', async () => {
  const first: LyraMemoryItem = { id: 'first', text: 'First memory' };
  const second: LyraMemoryItem = { id: 'second', text: 'Second memory' };
  const el = await fixture<LyraMemoryPanel>(html`
    <lr-memory-panel .shortTerm=${[first, second]}></lr-memory-panel>
  `);
  const secondRemove = el.shadowRoot!.querySelector(
    '[part="item"][data-id="second"] [part="remove-button"]'
  ) as HTMLButtonElement;
  secondRemove.focus();

  let idReads = 0;
  Object.defineProperty(second, 'id', {
    configurable: true,
    enumerable: true,
    get: () => {
      idReads += 1;
      throw new Error(
        'prior memory sources must not be reread during focus recovery'
      );
    },
  });
  el.shortTerm = [first];
  await settleFocus(el);

  expect(idReads).to.equal(0);
  expect(
    el
      .shadowRoot!.activeElement!.closest('[part="item"]')
      ?.getAttribute('data-id')
  ).to.equal('first');
});

it('never lets the inline confirm bar\'s own lr-decision-settled notification escape the panel', async () => {
  // The bar is composed internal machinery here, exactly like the nested lr-details/lr-json-viewer
  // events lr-confirm-bar itself already stops. lr-memory-panel documents lr-add/lr-remove/lr-forget
  // and nothing else, so a settled notification surfacing on this host would look like an
  // lr-memory-panel event that does not exist.
  const el = await populated();
  const leaked: string[] = [];
  el.addEventListener('lr-decision-settled', (event) => {
    leaked.push(event.type);
  });

  const row = el.shadowRoot!.querySelector('[part="item"][data-id="s1"]')!;
  (row.querySelector('[part="add-button"]') as HTMLButtonElement).click();
  await el.updateComplete;
  const confirmBar = await readyConfirmBar(row);
  const added = oneEvent(el, 'lr-add');
  (
    confirmBar.shadowRoot!.querySelector('[part="approve-button"]') as HTMLButtonElement
  ).click();
  await added;
  await el.updateComplete;
  await confirmBar.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));

  expect(leaked).to.deep.equal([]);
});

it('never lets the forget-all confirm bar\'s lr-decision-settled notification escape the panel', async () => {
  const el = await populated();
  const leaked: string[] = [];
  el.addEventListener('lr-decision-settled', (event) => {
    leaked.push(event.type);
  });

  (
    el.shadowRoot!.querySelector('[part="forget-all-button"]') as HTMLButtonElement
  ).click();
  await el.updateComplete;
  const section = el.shadowRoot!.querySelector('[part="section"][data-scope="long-term"]')!;
  const confirmBar = await readyConfirmBar(section);
  const forgotten = oneEvent(el, 'lr-forget');
  (
    confirmBar.shadowRoot!.querySelector('[part="approve-button"]') as HTMLButtonElement
  ).click();
  await forgotten;
  await el.updateComplete;
  await confirmBar.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));

  expect(leaked).to.deep.equal([]);
});

it('contains lr-decision-settled even when the confirm bar settles while still mounted', async () => {
  // The two tests above exercise the panel's own resolve path, where the panel's synchronous
  // re-render happens to unmount the bar before it can announce -- containment by accident of
  // update ordering, not by contract. lr-confirm-bar documents three paths to a settled decision,
  // and one of them is a host writing `.decision` directly, which leaves the bar mounted inside
  // this panel's shadow root. Without an explicit stop handler the notification escapes here.
  const el = await populated();
  const leaked: string[] = [];
  el.addEventListener('lr-decision-settled', (event) => {
    leaked.push(event.type);
  });

  const row = el.shadowRoot!.querySelector('[part="item"][data-id="s1"]')!;
  (row.querySelector('[part="add-button"]') as HTMLButtonElement).click();
  await el.updateComplete;
  const confirmBar = await readyConfirmBar(row);

  confirmBar.decision = 'approved';
  await confirmBar.updateComplete;

  expect(confirmBar.isConnected).to.equal(true);
  expect(confirmBar.decision).to.equal('approved');
  expect(leaked).to.deep.equal([]);
});

it('lr-memory-panel drops its card chrome under frame="plain" and tightens padding under a dense size', async () => {
  const el = (await fixture(html`<lr-memory-panel .shortTerm=${shortTermItems}></lr-memory-panel>`)) as LyraMemoryPanel;
  await el.updateComplete;
  const target = () => el.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!;
  expect(el.frame).to.equal('card');
  expect(getComputedStyle(target()).borderTopWidth).to.not.equal('0px');
  const padding = getComputedStyle(target()).paddingTop;
  el.size = 's';
  await el.updateComplete;
  expect(getComputedStyle(target()).paddingTop).to.not.equal(padding);
  el.frame = 'plain';
  await el.updateComplete;
  expect(getComputedStyle(target()).borderTopWidth).to.equal('0px');
});

it('names repeated memory promotion actions and retains the localized description', async () => {
  const el = await populated();
  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="add-button"]')];
  const first = buttons[0]!;
  await expectValidAriaRules(first, ['label-content-name-mismatch']);
  expect(buttons.map((button) => accessibleName(button))).to.deep.equal([
    'Add to long-term memory User is debugging a TypeScript build error.',
    'Add to long-term memory User prefers concise answers.',
  ]);
  expect(first.getAttribute('aria-description')).to.equal(
    'Add "User is debugging a TypeScript build error." to long-term memory',
  );
  el.strings = {
    memoryPanelAdd: 'Ajouter à la mémoire',
    memoryPanelAddWithContext: 'Archiver « {label} »',
  };
  await el.updateComplete;
  await expectValidAriaRules(first, ['label-content-name-mismatch']);
  expect(accessibleName(first)).to.equal('Ajouter à la mémoire User is debugging a TypeScript build error.');
  expect(first.getAttribute('aria-description')).to.equal('Archiver « User is debugging a TypeScript build error. »');

  el.shortTerm = [shortTermItems[0]!];
  await el.updateComplete;
  const sole = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="add-button"]')!;
  expect(accessibleName(sole)).to.equal('Ajouter à la mémoire');
  expect(sole.getAttribute('aria-description')).to.equal('Archiver « User is debugging a TypeScript build error. »');
});

it('distinguishes promotion actions when row text is repeated or blank', async () => {
  const el = await fixture<LyraMemoryPanel>(html`
    <lr-memory-panel
      .shortTerm=${[
        { id: 'a', text: 'Same text' },
        { id: 'b', text: '  Same   text ' },
        { id: 'c', text: '\u00ad' },
        { id: 'd', text: ' \u00ad ' },
      ]}
      .strings=${{ memoryPanelAdd: 'Promouvoir', memoryPanelAddPosition: 'ligne {index}' }}
    ></lr-memory-panel>
  `);
  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="add-button"]')];
  expect(buttons.map((button) => accessibleName(button))).to.deep.equal([
    'Promouvoir Same text ligne 1',
    'Promouvoir Same text ligne 2',
    'Promouvoir ligne 3',
    'Promouvoir ligne 4',
  ]);
});

it('distinguishes promotion actions whose row text differs only past the bounded context', async () => {
  const prefix = 'The user keeps a long running note about the deployment pipeline and its failing stage ';
  const el = await fixture<LyraMemoryPanel>(html`
    <lr-memory-panel
      .shortTerm=${[{ id: 'a', text: `${prefix}alpha` }, { id: 'b', text: `${prefix}beta` }]}
      .strings=${{ memoryPanelAdd: 'Promote', memoryPanelAddPosition: 'row {index}' }}
    ></lr-memory-panel>
  `);
  const names = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="add-button"]')].map((button) => accessibleName(button));
  expect(names).to.have.lengthOf(2);
  expect(names[0]!.endsWith('row 1'), names[0]).to.equal(true);
  expect(names[1]!.endsWith('row 2'), names[1]).to.equal(true);
});

it('leaves a populated panel to its host-authored name without a second shadow role or label', async () => {
  const el = await fixture<LyraMemoryPanel>(html`
    <lr-memory-panel
      aria-label="Authored memory name"
      .shortTerm=${shortTermItems}
      .longTerm=${longTermItems}
    ></lr-memory-panel>
  `);
  const base = el.shadowRoot!.querySelector('[part="base"]')!;

  expect(el.shadowRoot!.querySelectorAll('[part="item"]')).to.have.lengthOf(4);
  expect(base.getAttribute('role')).to.equal(null);
  expect(base.getAttribute('aria-label')).to.equal(null);
  expect(el.getAttribute('aria-label')).to.equal('Authored memory name');
});

it('delegates memory and nested provenance disclosures with their owning scope', async () => {
  const item = {
    id: 'm1', text: 'Memory',
    provenance: { chunks: [{ id: 'c1', text: 'Chunk', score: 0.8, sourceId: 's1' }] },
  };
  const el = await fixture<LyraMemoryPanel>(html`
    <lr-memory-panel .shortTerm=${[item]} .longTerm=${[item]}></lr-memory-panel>
  `);
  const seen: unknown[] = [];
  el.parentElement!.addEventListener('lr-retrieval-disclosure-change', (event) => {
    expect(event.composedPath()[0] === el).to.be.true;
    seen.push((event as CustomEvent).detail);
  });
  el.addEventListener('lr-retrieval-disclosure-change', (event) => {
    if (event.composedPath()[0] !== el) return;
    const { detail } = event;
    const id: string = detail.kind === 'chunk' ? detail.chunkId : detail.memoryId;
    expect(id).to.be.a('string');
  });

  const row = el.shadowRoot!.querySelector('[part="item"][data-scope="short-term"]')!;
  row.querySelector<HTMLButtonElement>('[part="expand-toggle"]')!.click();
  await el.updateComplete;
  const panel = row.querySelector('lr-provenance-panel')!;
  const inspector = panel.shadowRoot!.querySelector('lr-chunk-inspector')!;
  inspector.size = 'm';
  await inspector.updateComplete;
  inspector.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!.click();
  panel.shadowRoot!.querySelector<HTMLButtonElement>('[part="header"]')!.click();

  expect(seen).to.deep.equal([
    { kind: 'memory', memoryId: 'm1', scope: 'short-term', expanded: true },
    { kind: 'chunk', section: 'chunks', chunkId: 'c1', memoryId: 'm1', scope: 'short-term', expanded: true },
    { kind: 'section', section: 'chunks', memoryId: 'm1', scope: 'short-term', expanded: false },
  ]);

  const child = document.createElement('span');
  panel.append(child);
  const unrelated = new CustomEvent('lr-retrieval-disclosure-change', {
    bubbles: true, composed: true, detail: { kind: 'section', section: 'chunks', expanded: true },
  });
  const bubbled: boolean[] = [];
  el.addEventListener('lr-retrieval-disclosure-change', (event) => {
    bubbled.push(event === unrelated && event.composedPath()[0] === child);
    event.stopPropagation();
  });
  child.dispatchEvent(unrelated);
  expect(bubbled).to.deep.equal([true]);
  const unrelatedLegacy = new CustomEvent('lr-toggle', {
    bubbles: true, composed: true, detail: { section: 'chunks', expanded: true },
  });
  const legacy: boolean[] = [];
  el.addEventListener('lr-toggle', (event) => {
    legacy.push(event === unrelatedLegacy && event.composedPath()[0] === child);
  });
  child.dispatchEvent(unrelatedLegacy);
  expect(legacy).to.deep.equal([true]);
});
