import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectLabelInName, reviewComponentLabels } from '../../../../test/reviewed-labels.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-neighbor-list.js';
// lr-neighbor-list registers its virtualizer lazily (see neighbor-list-lazy.test.ts); these cases need it now.
import '../../lr-virtual-list.js';
import type { LyraNeighborList, LyraNeighborRow } from '../../lr-neighbor-list.js';
import { hoverUntilMatched,  resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { sendKeys } from '@web/test-runner-commands';
import type { GraphSource } from '../graph/graph.class.js';

const rows: LyraNeighborRow[] = [
  {
    relation: 'works_for',
    direction: 'out',
    node: { id: 'org1', label: 'Acme Corp', type: 'org', degree: 3 },
  },
  {
    relation: 'married_to',
    direction: 'both',
    node: { id: 'p2', label: 'Pierre Curie' },
  },
  {
    relation: 'discovered',
    direction: 'in',
    node: { id: 'elem1', label: 'Polonium' },
  },
];

// Locale/numbering fixtures intentionally use English fallback text.
expectLocaleFallback('ar-u-nu-arab', [
  'neighborListLabel',
  'neighborDirectionOut',
  'neighborRowLabel',
  'neighborDirectionBoth',
  'neighborDirectionIn',
  'neighborGroupHeader',
]);
expectLocaleFallback('fr', [
  'neighborListLabel',
  'neighborDirectionOut',
  'neighborRowLabel',
]);
it('defaults to empty rows, groupByRelation=false, expandable=false, virtualizeAt=100', async () => {
  const el = (await fixture(
    html`<lr-neighbor-list></lr-neighbor-list>`
  )) as LyraNeighborList;
  expect(el.rows).to.deep.equal([]);
  expect(el.groupByRelation).to.be.false;
  expect(el.expandable).to.be.false;
  expect(el.virtualizeAt).to.equal(100);
});

it('names each node type by its label from types', async () => {
  const el = await fixture<LyraNeighborList>(html`<lr-neighbor-list
    .rows=${rows}
    .types=${[{ id: 'org', label: 'Organization' }]}
  ></lr-neighbor-list>`);
  const description = el.shadowRoot!.querySelector('[part="node-label"]')!.getAttribute('aria-description');
  expect(description).to.contain('Organization');
  expect(description).to.not.contain('org');
});

it('includes visible type and localized degree metadata in the row description', async () => {
  const el = (await fixture(
    html`<lr-neighbor-list
      lang="ar-u-nu-arab"
      .rows=${rows}
    ></lr-neighbor-list>`
  )) as LyraNeighborList;
  const button = el.shadowRoot!.querySelector('[part="node-label"]')!;
  expect(button.getAttribute('aria-description')).to.contain('org');
  expect(button.getAttribute('aria-description')).to.contain('٣');
});

it('formats relation-group counts with the effective locale', async () => {
  const el = (await fixture(
    html`<lr-neighbor-list
      lang="ar-u-nu-arab"
      group-by-relation
      .rows=${[
        rows[0]!,
        { ...rows[0]!, node: { ...rows[0]!.node, id: 'org2' } },
      ]}
    ></lr-neighbor-list>`
  )) as LyraNeighborList;
  expect(
    el.shadowRoot!.querySelector('[part="group-header"]')!.textContent
  ).to.contain('٢');
});

it('formats multi-value node metadata as a locale-aware list instead of fixed punctuation', async () => {
  const el = (await fixture(
    html`<lr-neighbor-list
      lang="fr"
      .rows=${[
        {
          relation: 'works_for',
          direction: 'out',
          node: { id: 'acme', label: 'Acme', type: 'organisation', degree: 3 },
        },
      ]}
    ></lr-neighbor-list>`
  )) as LyraNeighborList;
  const meta = el.shadowRoot!.querySelector('[part="node-meta"]')!;
  expect(meta.textContent).to.equal(
    new Intl.ListFormat('fr', { style: 'short', type: 'unit' }).format([
      'organisation',
      '3',
    ])
  );
});

it('omits a non-string node type instead of throwing from Intl.ListFormat', async () => {
  const el = await fixture<LyraNeighborList>(html`
    <lr-neighbor-list
      .rows=${[
        {
          relation: 'works_for',
          direction: 'out',
          node: { id: 'acme', label: 'Acme', type: { id: 42 }, degree: 3 },
        },
      ] as unknown as LyraNeighborRow[]}
    ></lr-neighbor-list>
  `);

  expect(el.shadowRoot!.querySelector('[part="node-label"]')).to.exist;
  expect(
    el.shadowRoot!.querySelector('[part="node-meta"]')?.textContent
  ).to.equal('3');
});

it('clamps node-meta to the row width so text-overflow:ellipsis actually triggers when an ancestor sizes the row intrinsically', async () => {
  const longType = 'x'.repeat(300);
  // A definite-width ancestor (e.g. a plain sized <div>) already lets node-meta shrink to fit
  // via the flexbox automatic-minimum-size rule (overflow != visible zeroes it) even without an
  // explicit min-inline-size -- so this reproduces the failure mode the file's row layout is
  // actually exposed to: lr-neighbor-list used as a flex item itself (a sidebar/toolbar row is
  // the common real layout), where the host's own width is resolved via *intrinsic* sizing.
  // There, node-meta's un-clamped (nowrap) content width becomes part of that intrinsic
  // calculation and the host grows past its flex container instead of eliding.
  const wrapper = await fixture(html`
    <div style="display: flex; width: 200px;">
      <lr-neighbor-list
        .rows=${[
          {
            relation: 'r',
            direction: 'out' as const,
            node: { id: 'n1', label: 'N', type: longType },
          },
        ]}
      ></lr-neighbor-list>
    </div>
  `);
  const el = wrapper.querySelector('lr-neighbor-list') as LyraNeighborList;
  await el.updateComplete;
  const meta = el.shadowRoot!.querySelector(
    '[part="node-meta"]'
  ) as HTMLElement;
  expect(getComputedStyle(meta).minInlineSize).to.equal('0px');
});

it('applies the min-inline-size: 0 clamp through lr-virtual-list::part(node-meta) too (virtualized path)', async () => {
  // Both the row's own file-header comment and the migrate-wa "both selectors" convention make
  // this load-bearing: dropping either one silently unstyles one of the two render paths, so this
  // proves the declaration actually reaches node-meta through the ::part() selector, not just the
  // plain-path rule.
  const el = (await fixture(html`<lr-neighbor-list
    virtualize-at="0"
    .rows=${[
      {
        relation: 'r',
        direction: 'out' as const,
        node: { id: 'n1', label: 'N', type: 'org' },
      },
    ]}
  ></lr-neighbor-list>`)) as LyraNeighborList;
  await el.updateComplete;
  const virtual = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await (virtual as unknown as { updateComplete: Promise<unknown> })
    .updateComplete;
  await new Promise<void>((r) =>
    requestAnimationFrame(() => requestAnimationFrame(() => r()))
  );
  const meta = virtual.shadowRoot!.querySelector(
    '[part="node-meta"]'
  ) as HTMLElement;
  expect(getComputedStyle(meta).minInlineSize).to.equal('0px');
});

it('renders one row per entry, each with the node label and relation text', async () => {
  const el = (await fixture(
    html`<lr-neighbor-list></lr-neighbor-list>`
  )) as LyraNeighborList;
  el.rows = rows;
  await el.updateComplete;
  const rendered = el.shadowRoot!.querySelectorAll('[part="row"]');
  expect(rendered.length).to.equal(3);
  expect(rendered[0]!.textContent).to.include('Acme Corp');
  expect(rendered[0]!.textContent).to.include('works_for');
});

it('emits lr-entity-select with the node id when a row is activated', async () => {
  const el = (await fixture(
    html`<lr-neighbor-list></lr-neighbor-list>`
  )) as LyraNeighborList;
  el.rows = rows;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector(
    '[part="node-label"]'
  ) as HTMLButtonElement;
  const listener = oneEvent(el, 'lr-entity-select');
  button.click();
  const event = await listener;
  expect(event.detail).to.deep.equal({ entityId: 'org1' });
});

it('fires lr-entity-select exactly once from one row activation', async () => {
  const el = (await fixture(
    html`<lr-neighbor-list></lr-neighbor-list>`
  )) as LyraNeighborList;
  el.rows = rows;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector(
    '[part="node-label"]'
  ) as HTMLButtonElement;
  let selectCount = 0;
  el.addEventListener('lr-entity-select', () => {
    selectCount++;
  });
  button.click();
  await el.updateComplete;
  expect(selectCount).to.equal(1);
});

it('shows a per-row expand button emitting lr-node-expand only when expandable', async () => {
  const el = (await fixture(
    html`<lr-neighbor-list></lr-neighbor-list>`
  )) as LyraNeighborList;
  el.rows = rows;
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelectorAll('[part="expand-button"]').length
  ).to.equal(0);

  el.expandable = true;
  await el.updateComplete;
  const buttons = el.shadowRoot!.querySelectorAll('[part="expand-button"]');
  expect(buttons.length).to.equal(3);
  const listener = oneEvent(el, 'lr-node-expand');
  (buttons[0] as HTMLButtonElement).click();
  const event = await listener;
  expect(event.detail).to.deep.equal({ nodeId: 'org1' });
});

it('groups rows by relation with a labeled, counted header when groupByRelation is set', async () => {
  const el = (await fixture(
    html`<lr-neighbor-list></lr-neighbor-list>`
  )) as LyraNeighborList;
  el.rows = [
    ...rows,
    {
      relation: 'works_for',
      direction: 'out',
      node: { id: 'org2', label: 'Sorbonne' },
    },
  ];
  el.groupByRelation = true;
  await el.updateComplete;
  const headers = el.shadowRoot!.querySelectorAll('[part="group-header"]');
  expect(headers.length).to.equal(3);
  const worksFor = Array.from(headers).find((h) =>
    h.textContent?.includes('works_for')
  )!;
  expect(worksFor.textContent).to.include('2');
});

it('renders group headers at the exact row position for a realistic multi-group dataset', async () => {
  // Five relations with differing, non-uniform row counts (15 rows total) -- large enough that a
  // linear groups.find() rescan per row would be doing real O(rows x groups) work, and varied
  // enough that a header landing one row off (or at the wrong relation boundary) shows up as a
  // mismatch below.
  const relations = ['alpha', 'beta', 'gamma', 'delta', 'epsilon'];
  const counts = [3, 1, 4, 2, 5];
  const manyRows: LyraNeighborRow[] = [];
  relations.forEach((relation, ri) => {
    for (let i = 0; i < counts[ri]!; i++) {
      manyRows.push({
        relation,
        direction: 'out',
        node: { id: `${relation}-${i}`, label: `${relation} ${i}` },
      });
    }
  });
  // Fed in reverse (not already grouped/sorted by relation) so the observed grouping can only
  // come from sortedRows()'s collator sort, not from input order happening to already be grouped.
  const shuffled = [...manyRows].reverse();

  const el = (await fixture(
    html`<lr-neighbor-list
      lang="en"
      group-by-relation
      .rows=${shuffled}
    ></lr-neighbor-list>`
  )) as LyraNeighborList;
  await el.updateComplete;

  const list = el.shadowRoot!.querySelector('[part="base"] > [role="list"]')!;
  const children = [...list.children];
  expect(children.length).to.equal(relations.length + manyRows.length);

  const sortedRelations = [...relations].sort((a, b) => a.localeCompare(b));
  let idx = 0;
  for (const relation of sortedRelations) {
    const count = counts[relations.indexOf(relation)]!;
    const header = children[idx]!;
    expect(header.getAttribute('part')).to.equal('group-header');
    expect(header.textContent).to.include(relation);
    expect(header.textContent).to.include(`(${count})`);
    idx += 1;
    for (let i = 0; i < count; i++) {
      const rowEl = children[idx]!;
      expect(rowEl.getAttribute('part')).to.equal('row');
      expect(rowEl.textContent).to.include(relation);
      idx += 1;
    }
  }
  expect(idx).to.equal(children.length);
});

it('renders through the internal virtual-list once rows exceeds virtualizeAt', async () => {
  const many: LyraNeighborRow[] = Array.from({ length: 5 }, (_, i) => ({
    relation: 'related_to',
    direction: 'out' as const,
    node: { id: `n${i}`, label: `Node ${i}` },
  }));
  const el = (await fixture(
    html`<lr-neighbor-list virtualize-at="3"></lr-neighbor-list>`
  )) as LyraNeighborList;
  el.rows = many;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('lr-virtual-list')).to.exist;
});

it('normalizes a NaN virtualizeAt to the default (100) instead of silently disabling virtualization', async () => {
  // A small row count (3, well below the real default of 100) -- proves the NaN falls back to a
  // real, non-negative default rather than an always-false comparison letting virtualization run
  // at any size: with the guard in place, 3 rows stay in the plain (non-virtualized) list.
  const el = (await fixture(
    html`<lr-neighbor-list virtualize-at="not-a-number"></lr-neighbor-list>`
  )) as LyraNeighborList;
  expect(Number.isNaN(el.virtualizeAt)).to.be.true;
  el.rows = rows;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('lr-virtual-list') == null).to.be.true;
  expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(
    rows.length
  );
});

it('gives the per-row expand button the shared minimum hit area', async () => {
  const el = (await fixture(
    html`<lr-neighbor-list></lr-neighbor-list>`
  )) as LyraNeighborList;
  el.rows = rows;
  el.expandable = true;
  await el.updateComplete;
  const expandButton = el.shadowRoot!.querySelector(
    '[part="expand-button"]'
  ) as HTMLElement;
  expect(getComputedStyle(expandButton).minInlineSize).to.equal('36px');
  expect(getComputedStyle(expandButton).minBlockSize).to.equal('36px');
});

it('renders the direction as an aria-hidden glyph plus localized text folded into the row name', async () => {
  const el = (await fixture(
    html`<lr-neighbor-list></lr-neighbor-list>`
  )) as LyraNeighborList;
  el.rows = rows;
  await el.updateComplete;
  const glyph = el.shadowRoot!.querySelector('[part="direction"]')!;
  expect(glyph.getAttribute('aria-hidden')).to.equal('true');
  const button = el.shadowRoot!.querySelector(
    '[part="node-label"]'
  ) as HTMLElement;
  expect(button.getAttribute('aria-label')).to.equal(
    'Acme Corp, works_for, Outgoing'
  );
});

it('keeps the direction glyph meaning fixed under RTL instead of mirroring it (out stays →, in stays ←)', async () => {
  // The arrow encodes the graph edge's actual direction (outgoing vs incoming) -- real semantic
  // data about which entity points to which -- not decorative chrome, so its meaning must survive
  // `dir="rtl"` unchanged. Only the row's overall layout (icon position, text order) may mirror;
  // per docs/agents/i18n-rtl-theming.md ("directional glyphs mirror via the wrapping part, not the
  // icon"), and this row's flex flow already reverses for free under `dir="rtl"` with no extra
  // code, so the glyph itself must never be swapped based on directionality.
  const ltr = (await fixture(
    html`<lr-neighbor-list .rows=${rows}></lr-neighbor-list>`
  )) as LyraNeighborList;
  await ltr.updateComplete;
  const ltrGlyphs = [
    ...ltr.shadowRoot!.querySelectorAll('[part="direction"]'),
  ].map((g) => g.textContent);
  expect(ltrGlyphs).to.deep.equal(['→', '↔', '←']);

  const rtl = (await fixture(
    html`<lr-neighbor-list dir="rtl" .rows=${rows}></lr-neighbor-list>`
  )) as LyraNeighborList;
  await rtl.updateComplete;
  const rtlGlyphs = [
    ...rtl.shadowRoot!.querySelectorAll('[part="direction"]'),
  ].map((g) => g.textContent);
  expect(rtlGlyphs).to.deep.equal(ltrGlyphs);
  // The symmetric ('both') row was never affected by the bug -- pin it explicitly so the fix
  // can't accidentally regress the one case that was already correct.
  expect(rtlGlyphs).to.deep.equal(['→', '↔', '←']);
});

it('shows neighborListEmpty when rows is empty', async () => {
  const el = (await fixture(
    html`<lr-neighbor-list></lr-neighbor-list>`
  )) as LyraNeighborList;
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="empty"]')!.textContent
  ).to.include('No relationships');
});

it('names the inner group from label or the localized default without duplicating a host name', async () => {
  const withDefault = (await fixture(
    html`<lr-neighbor-list .rows=${rows}></lr-neighbor-list>`
  )) as LyraNeighborList;
  await withDefault.updateComplete;
  expect(
    withDefault
      .shadowRoot!.querySelector('[part="base"]')!
      .getAttribute('aria-label')
  ).to.equal('Relationships');

  const withLabel = (await fixture(
    html`<lr-neighbor-list
      label="Family tree"
      .rows=${rows}
    ></lr-neighbor-list>`
  )) as LyraNeighborList;
  await withLabel.updateComplete;
  expect(
    withLabel
      .shadowRoot!.querySelector('[part="base"]')!
      .getAttribute('aria-label')
  ).to.equal('Family tree');

  const withAria = (await fixture(
    html`<lr-neighbor-list
      aria-label="Custom"
      label="Family tree"
      .rows=${rows}
    ></lr-neighbor-list>`
  )) as LyraNeighborList;
  await withAria.updateComplete;
  expect(
    withAria
      .shadowRoot!.querySelector('[part="base"]')!
      .getAttribute('aria-label')
  ).to.equal(null);
  expect(withAria.getAttribute('aria-label')).to.equal('Custom');
});

it('keeps an explicitly empty label genuinely empty instead of falling back to the localized default', async () => {
  const withUnsetLabel = (await fixture(
    html`<lr-neighbor-list .rows=${rows}></lr-neighbor-list>`
  )) as LyraNeighborList;
  await withUnsetLabel.updateComplete;
  expect(withUnsetLabel.label).to.be.undefined;

  const withEmptyLabel = (await fixture(
    html`<lr-neighbor-list label="" .rows=${rows}></lr-neighbor-list>`
  )) as LyraNeighborList;
  await withEmptyLabel.updateComplete;
  expect(withEmptyLabel.label).to.equal('');
  expect(
    withEmptyLabel
      .shadowRoot!.querySelector('[part="base"]')!
      .getAttribute('aria-label')
  ).to.equal('');
});

it('keeps exactly one stable owner across explicit-empty and dynamic host naming', async () => {
  const el = (await fixture(
    html`<lr-neighbor-list
      label="Family tree"
      aria-label=""
      .rows=${rows}
    ></lr-neighbor-list>`
  )) as LyraNeighborList;
  const list = () =>
    el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;

  expect(list().getAttribute('role')).to.equal('group');
  expect(el.hasAttribute('aria-label')).to.equal(true);
  expect(el.getAttribute('aria-label')).to.equal('');
  expect(list().getAttribute('aria-label')).to.equal('');

  el.rows = [];
  await el.updateComplete;
  expect(list().getAttribute('role')).to.equal('group');
  expect(list().getAttribute('aria-label')).to.equal('');

  el.setAttribute('aria-label', 'Author relationships');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Author relationships');
  expect(list().getAttribute('aria-label')).to.equal(null);
  expect(list().getAttribute('role')).to.equal(null);

  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal(null);
  expect(list().getAttribute('aria-label')).to.equal('Family tree');
  expect(list().getAttribute('role')).to.equal('group');
});

describe('localization', () => {
  it('localizes the empty state and a row accessible name via .strings', async () => {
    const empty = (await fixture(
      html`<lr-neighbor-list
        .strings=${{ neighborListEmpty: 'Aucune relation' }}
      ></lr-neighbor-list>`
    )) as LyraNeighborList;
    await empty.updateComplete;
    expect(
      empty.shadowRoot!.querySelector('[part="empty"]')!.textContent
    ).to.include('Aucune relation');

    const populated = (await fixture(
      html`<lr-neighbor-list
        .strings=${{
          neighborDirectionOut: 'Sortant',
          neighborRowLabel: '{label} · {relation} · {direction}',
        }}
        .rows=${rows}
      ></lr-neighbor-list>`
    )) as LyraNeighborList;
    await populated.updateComplete;
    const button = populated.shadowRoot!.querySelector(
      '[part="node-label"]'
    ) as HTMLElement;
    expect(button.getAttribute('aria-label')).to.equal(
      'Acme Corp · works_for · Sortant'
    );
  });
});

it('is accessible with grouped, expandable rows', async () => {
  const el = (await fixture(
    html`<lr-neighbor-list></lr-neighbor-list>`
  )) as LyraNeighborList;
  el.rows = rows;
  el.groupByRelation = true;
  el.expandable = true;
  await el.updateComplete;
  await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  await expectLabelInName(el, reviewComponentLabels(
    el, 'lr-neighbor-list', '[part="node-label"]', 'span:not([part])',
    'The entity name labels its action; relation, direction, type and degree describe the neighbor.',
  ));
});

it('paints node-label hover feedback under a real pointer', async () => {
  const el = await fixture<LyraNeighborList>(html`
    <lr-neighbor-list
      style="--lr-color-brand-quiet: rgb(1, 2, 3)"
      .rows=${rows}
    ></lr-neighbor-list>
  `);
  const target = el.shadowRoot!.querySelector<HTMLElement>('[part="node-label"]')!;
  target.scrollIntoView({ block: 'center' });
  const rect = target.getBoundingClientRect();
  try {
    await sendMouse({
      type: 'move',
      position: [
        Math.round(rect.left + rect.width / 2),
        Math.round(rect.top + rect.height / 2),
      ],
    });
    await waitUntil(
      () => getComputedStyle(target).backgroundColor === 'rgb(1, 2, 3)',
      'the neighbor node-label hover background never painted'
    );
  } finally {
    await resetMouse();
  }
});

describe('row part styling reaches both rendering paths', () => {
  const grouped: LyraNeighborRow[] = [
    ...rows,
    {
      relation: 'works_for',
      direction: 'out',
      node: { id: 'org2', label: 'Sorbonne', type: 'org' },
    },
  ];

  /** The shadow tree the rows actually live in: this component's own at/below `virtualize-at`,
   *  the internal `<lr-virtual-list>`'s above it. */
  function rowRoot(el: LyraNeighborList): ShadowRoot {
    const list = el.shadowRoot!.querySelector('lr-virtual-list');
    return list ? list.shadowRoot! : el.shadowRoot!;
  }

  async function list(virtualizeAt: number): Promise<LyraNeighborList> {
    const el = (await fixture(html`<lr-neighbor-list data-lr-theme-scope
      virtualize-at=${virtualizeAt}
      group-by-relation
      expandable
      style="--lr-theme-color-text-quiet: rgb(4, 5, 6); --lr-theme-color-text-normal: rgb(7, 8, 9)"
      .rows=${grouped}
    ></lr-neighbor-list>`)) as LyraNeighborList;
    await el.updateComplete;
    const virtual = el.shadowRoot!.querySelector('lr-virtual-list');
    if (virtual)
      await (virtual as unknown as { updateComplete: Promise<unknown> })
        .updateComplete;
    await new Promise<void>((r) =>
      requestAnimationFrame(() => requestAnimationFrame(() => r()))
    );
    return el;
  }

  // 1 => every fixture above virtualizes; 99 => every fixture stays on the plain path.
  for (const [label, virtualizeAt] of [
    ['virtualized', 1],
    ['plain', 99],
  ] as const) {
    it(`lays out [part="row"] and its node-label in the ${label} path`, async () => {
      const el = await list(virtualizeAt);
      expect(el.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(
        label === 'virtualized'
      );
      const rendered = [
        ...rowRoot(el).querySelectorAll('[part~="row"]'),
      ] as HTMLElement[];
      expect(rendered.length).to.equal(grouped.length);
      expect(getComputedStyle(rendered[0]!).display).to.equal('flex');
      expect(getComputedStyle(rendered[0]!).borderBlockEndStyle).to.equal(
        'solid'
      );
      // Exactly one bordered row box per row -- a nested second part="row" would be matched by
      // ::part(row) too and draw the divider twice.
      expect(rendered[0]!.querySelectorAll('[part~="row"]').length).to.equal(0);

      const button = rendered[0]!.querySelector(
        '[part="node-label"]'
      ) as HTMLElement;
      expect(getComputedStyle(button).flexGrow).to.equal('1');
      expect(getComputedStyle(button).cursor).to.equal('pointer');
      expect(getComputedStyle(button).color).to.equal('rgb(7, 8, 9)');
    });

    it(`styles the relation, direction and node-meta text in the ${label} path`, async () => {
      const el = await list(virtualizeAt);
      const root = rowRoot(el);
      const relation = root.querySelector('[part="relation"]') as HTMLElement;
      expect(getComputedStyle(relation).fontSize).to.equal('12px');
      expect(getComputedStyle(relation).color).to.equal('rgb(4, 5, 6)');
      expect(
        getComputedStyle(
          root.querySelector('[part="direction"]') as HTMLElement
        ).color
      ).to.equal('rgb(4, 5, 6)');
      const meta = root.querySelector('[part="node-meta"]') as HTMLElement;
      expect(getComputedStyle(meta).textOverflow).to.equal('ellipsis');
    });

    it(`gives the expand button the shared minimum hit area in the ${label} path`, async () => {
      const el = await list(virtualizeAt);
      const expand = rowRoot(el).querySelector(
        '[part="expand-button"]'
      ) as HTMLElement;
      expect(getComputedStyle(expand).minInlineSize).to.equal('36px');
      expect(getComputedStyle(expand).minBlockSize).to.equal('36px');
    });

    it(`inherits the host font through the expand button and its 1em glyph in the ${label} path`, async () => {
      const el = await list(virtualizeAt);
      el.style.fontSize = '20px';
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const expand = rowRoot(el).querySelector<HTMLButtonElement>(
        '[part="expand-button"]'
      )!;
      const glyph = expand.querySelector<SVGElement>('svg')!;

      expect(getComputedStyle(el).fontSize).to.equal('20px');
      expect(getComputedStyle(expand).fontSize).to.equal('20px');
      expect(glyph.getAttribute('width')).to.equal('1em');
      expect(glyph.getAttribute('height')).to.equal('1em');
      expect(getComputedStyle(glyph).fontSize).to.equal('20px');
      expect(getComputedStyle(glyph).width).to.equal('20px');
      expect(getComputedStyle(glyph).height).to.equal('20px');
    });

    it(`presents the group header identically in the ${label} path`, async () => {
      const el = await list(virtualizeAt);
      // Virtualized, the header is lr-virtual-list's own `group` part; plain, it is this
      // component's `group-header` element. Both must render the same typographic treatment.
      const root = rowRoot(el);
      const header = root.querySelector(
        label === 'virtualized' ? '[part="group"]' : '[part="group-header"]'
      ) as HTMLElement;
      expect(header.textContent!.trim().length).to.be.greaterThan(0);
      expect(getComputedStyle(header).textTransform).to.equal('uppercase');
      expect(getComputedStyle(header).fontSize).to.equal('12px');
      expect(getComputedStyle(header).color).to.equal('rgb(4, 5, 6)');
    });

    it(`is accessible in the ${label} path`, async () => {
      const el = await list(virtualizeAt);
      expect(
        rowRoot(el).querySelectorAll('[part~="row"]').length
      ).to.be.greaterThan(0);
      await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
      await expectLabelInName(el, reviewComponentLabels(
        el, 'lr-neighbor-list', '[part="node-label"]', 'span:not([part])',
        'The entity name labels its action; relation, direction, type and degree describe the neighbor.',
      ));
    });
  }

  it('exports the virtualized row and group parts so a consumer stylesheet can reach them', async () => {
    const wrapper = await fixture(html`
      <div>
        <style>
          lr-neighbor-list::part(node-label) {
            color: rgb(12, 34, 56);
          }
          lr-neighbor-list::part(group-header) {
            outline-color: rgb(21, 43, 65);
          }
        </style>
        <lr-neighbor-list
          virtualize-at="1"
          group-by-relation
          .rows=${grouped}
        ></lr-neighbor-list>
      </div>
    `);
    const el = wrapper.querySelector('lr-neighbor-list') as LyraNeighborList;
    await el.updateComplete;
    const virtual = el.shadowRoot!.querySelector('lr-virtual-list')!;
    await (virtual as unknown as { updateComplete: Promise<unknown> })
      .updateComplete;
    await new Promise<void>((r) =>
      requestAnimationFrame(() => requestAnimationFrame(() => r()))
    );
    expect(virtual.getAttribute('exportparts')).to.contain('row:row');
    expect(virtual.getAttribute('exportparts')).to.contain(
      'group:group-header'
    );
    const button = virtual.shadowRoot!.querySelector(
      '[part="node-label"]'
    ) as HTMLElement;
    const header = virtual.shadowRoot!.querySelector(
      '[part="group"]'
    ) as HTMLElement;
    expect(getComputedStyle(button).color).to.equal('rgb(12, 34, 56)');
    expect(getComputedStyle(header).outlineColor).to.equal('rgb(21, 43, 65)');
  });
});

it('keeps a stable items reference and keyFunction/group content on the composed lr-virtual-list across an unrelated re-render', async () => {
  const many: LyraNeighborRow[] = Array.from({ length: 5 }, (_, i) => ({
    relation: i % 2 === 0 ? 'related_to' : 'works_for',
    direction: 'out' as const,
    node: { id: `n${i}`, label: `Node ${i}` },
  }));
  const el = (await fixture(
    html`<lr-neighbor-list virtualize-at="3" group-by-relation></lr-neighbor-list>`
  )) as LyraNeighborList;
  el.rows = many;
  await el.updateComplete;
  const virtual = el.shadowRoot!.querySelector('lr-virtual-list') as unknown as HTMLElement & {
    items: unknown;
    keyFunction: unknown;
    groups: { key: string; label: string; startIndex: number }[];
  };
  const items = virtual.items;
  const keyFunction = virtual.keyFunction;
  const groups = virtual.groups.map((g) => ({ ...g }));
  expect(items, 'items should be populated').to.not.be.undefined;
  expect(groups.length, 'groups should be populated when grouping is on').to.be.greaterThan(0);

  // An unrelated reactive property (not rows/groupByRelation) must not rebind fresh
  // array/closure references, or the composed lr-virtual-list clears its measured row heights
  // and recomputes every offset even though the row data itself never changed. `items` has no
  // deep-equality `hasChanged` on lr-virtual-list, so it needs an actually-stable reference
  // (guard()); `groups` does (`virtualListGroupsChanged`), so content equality is the real
  // contract even though the owned-collection boundary still clones the array on every write.
  el.expandable = true;
  await el.updateComplete;

  expect(virtual.items, 'items reference').to.equal(items);
  expect(virtual.keyFunction, 'keyFunction reference').to.equal(keyFunction);
  expect(
    virtual.groups.map((g) => ({ key: g.key, label: g.label, startIndex: g.startIndex })),
    'groups content'
  ).to.deep.equal(groups);
});

it('lets a long node label shrink instead of widening its row', async () => {
  const long = 'W'.repeat(200);
  const el = await fixture<LyraNeighborList>(html`<div style="inline-size: 240px"><lr-neighbor-list .rows=${[{ node: { id: 'a', label: long }, relation: 'knows', direction: 'out' }]}></lr-neighbor-list></div>`).then((w) => w.querySelector<LyraNeighborList>('lr-neighbor-list')!);
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector<HTMLElement>('[part="node-label"]')!;
  expect(label.getBoundingClientRect().width).to.be.at.most(241);
});

it('shows one row per neighbor node by default, first-wins', async () => {
  const node = { id: 'same', label: 'Same' };
  const rows = [
    { node, relation: 'owns', direction: 'out' },
    { node, relation: 'uses', direction: 'in' },
    { node: { id: 'other', label: 'Other' }, relation: 'uses', direction: 'out' },
  ];
  const list = await fixture<LyraNeighborList>(html`<lr-neighbor-list .rows=${rows}></lr-neighbor-list>`);
  expect([...list.shadowRoot!.querySelectorAll('[part="relation"]')].map(el => el.textContent?.trim())).to.deep.equal(['owns', 'uses']);
  list.separateRelations = true;
  await list.updateComplete;
  expect([...list.shadowRoot!.querySelectorAll('[part="relation"]')].map(el => el.textContent?.trim())).to.deep.equal(['owns', 'uses', 'uses']);
});

it('retains each relation and direction to the same neighbor once with separate-relations', async () => {
  const node = { id: 'same', label: 'Same' };
  const rows = [
    { node, relation: 'owns', direction: 'out' },
    { node, relation: 'owns', direction: 'in' },
    { node, relation: 'uses', direction: 'out' },
    { node, relation: 'owns', direction: 'out' },
    { node: { id: ' ' }, relation: 'owns', direction: 'in' },
  ];
  const list = await fixture<LyraNeighborList>(html`<lr-neighbor-list group-by-relation separate-relations .rows=${rows}></lr-neighbor-list>`);
  expect([...list.shadowRoot!.querySelectorAll('[part="relation"]')].map(el => el.textContent?.trim())).to.deep.equal(['owns', 'owns', 'uses']);
  list.virtualizeAt = 0;
  await list.updateComplete;
  await customElements.whenDefined('lr-virtual-list');
  const virtual = list.shadowRoot!.querySelector('lr-virtual-list')!;
  expect(new Set(virtual.items.map((item, index) => virtual.keyFunction!(item, index))).size).to.equal(3);
});

it('falls back to a localized group name for whitespace and preserves an explicit empty label', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-neighbor-list']>(html`<lr-neighbor-list label="   "></lr-neighbor-list>`);
  const name = () => el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label');
  expect(name()).to.equal('Relationships');
  el.label = '';
  await el.updateComplete;
  expect(name()).to.equal('');
});

it('fits long relation and node text beside an expand button in a narrow row', async () => {
  const list = await fixture<LyraNeighborList>(html`<lr-neighbor-list expandable style="width:180px"
    .rows=${[{relation:'long'.repeat(30),direction:'out',node:{id:'id'.repeat(60)}}]}></lr-neighbor-list>`);
  const row = list.shadowRoot!.querySelector<HTMLElement>('[part="row"]')!;
  expect(row.scrollWidth).to.be.at.most(row.clientWidth + 1);
  expect(row.querySelector('button')!.getBoundingClientRect().width).to.be.at.least(24);
});

for (const virtualizeAt of [0, 100]) {
  it(`keeps one tab stop and reaches both actions in the last row at virtualize-at=${virtualizeAt}`, async () => {
    const el = await fixture<LyraNeighborList>(html`<lr-neighbor-list expandable .rows=${rows} .virtualizeAt=${virtualizeAt}></lr-neighbor-list>`);
    const virtual = el.shadowRoot!.querySelector('lr-virtual-list');
    if (virtual) { await customElements.whenDefined('lr-virtual-list'); await virtual.updateComplete; }
    const root = virtual?.shadowRoot ?? el.shadowRoot!;
    const buttons = () => [...root.querySelectorAll<HTMLButtonElement>('button[part]')];
    const stops = () => buttons().filter(b => b.tabIndex === 0);
    expect(stops().length).to.equal(1);
    stops()[0]!.dispatchEvent(new KeyboardEvent('keydown', {key:'End',bubbles:true,composed:true}));
    await waitUntil(() => root.activeElement === buttons().at(-2));
    buttons().at(-2)!.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowRight',bubbles:true,composed:true}));
    await waitUntil(() => root.activeElement === buttons().at(-1));
    expect(stops().length).to.equal(1);
  });
}

it('paints the configured hover fill on its node-label', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-neighbor-list']>(html`<lr-neighbor-list data-lr-theme-scope .rows=${rows} style="--lr-neighbor-list-node-hover-bg:rgb(32,74,96);--lr-transition-fast:0s"></lr-neighbor-list>`);
  const button = el.shadowRoot!.querySelector('[part="node-label"]')!;
  await hoverUntilMatched(button, 'hover the control');
  await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(32, 74, 96)', 'configured control hover fill');
});

it('preserves modified navigation and roves between actions in RTL', async () => {
  const el = await fixture<LyraNeighborList>(html`<lr-neighbor-list dir="rtl" expandable .rows=${rows}></lr-neighbor-list>`);
  const first = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="node-label"]')!;
  const expand = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="expand-button"]')!;
  const key = (target: HTMLElement, value: string, modified = false) => {
    const event = new KeyboardEvent('keydown', { key: value, ctrlKey: modified, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  expect(key(first, 'ArrowDown', true)).to.equal(false);
  expect(key(first, 'PageDown')).to.equal(false);
  expect(key(first, 'ArrowLeft')).to.equal(true);
  await waitUntil(() => el.shadowRoot!.activeElement === expand);
  expect(key(expand, 'ArrowRight')).to.equal(true);
  await waitUntil(() => el.shadowRoot!.activeElement === first);
  el.expandable = false;
  await el.updateComplete;
  expect(key(first, 'ArrowLeft')).to.equal(false);
  key(first, 'End');
  el.remove();
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});

it('keeps a tab stop in the visible virtual rows after scrolling in either direction', async () => {
  const items = Array.from({ length: 100 }, (_, i) => ({ node: { id: String(i) }, relation: 'knows', direction: 'out' }));
  const list = await fixture<LyraNeighborList>(html`<lr-neighbor-list virtualize-at="0" .rows=${items}></lr-neighbor-list>`);
  await customElements.whenDefined('lr-virtual-list');
  const virtual = list.shadowRoot!.querySelector('lr-virtual-list')!;
  await virtual.updateComplete;
  const active = () => Number(virtual.shadowRoot!.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.dataset['row']);
  expect(active()).to.equal(0);
  virtual.scrollToIndex(95, { align: 'start', behavior: 'auto' });
  await waitUntil(() => active() > 30, 'the tab stop follows the visible rows');
  virtual.scrollToIndex(0, { align: 'start', behavior: 'auto' });
  await waitUntil(() => active() === 0, 'the tab stop returns to the first row');
  const button = (row: number) => virtual.shadowRoot!.querySelector<HTMLButtonElement>(`button[data-row="${row}"]`);
  const end = items.length - 1;
  expect(button(end) === null).to.equal(true);
  button(0)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  await waitUntil(() => active() === end && virtual.shadowRoot!.activeElement === button(end), 'End focuses the newly mounted last row');
  button(end)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  await waitUntil(() => active() === 0 && virtual.shadowRoot!.activeElement === button(0), 'Home focuses the newly mounted first row');
});

it('mirrors the direction glyph under RTL so an outgoing arrow points toward the neighbour', async () => {
  for (const direction of ['ltr', 'rtl'] as const) {
    const el = await fixture<LyraNeighborList>(html`<lr-neighbor-list dir=${direction}
      .rows=${[{ relation: 'cites', direction: 'out', node: { id: 'n', label: 'Node' } }]}></lr-neighbor-list>`);
    const find = () => el.shadowRoot!.querySelector<HTMLElement>('[part="direction"]')
      ?? el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector<HTMLElement>('[part="direction"]')
      ?? null;
    await waitUntil(() => find() !== null, `${direction}: direction glyph renders`);
    const transform = getComputedStyle(find()!).transform;
    const a = transform === 'none' ? 1 : new DOMMatrixReadOnly(transform).a;
    expect(a, direction).to.equal(direction === 'rtl' ? -1 : 1);
  }
});

it('derives the neighbor control pressed fallback from its configured hover fill', async () => {
  const el = await fixture<HTMLElement>(html`<lr-neighbor-list .rows=${rows} style="--lr-transition-interactive:none; --lr-neighbor-list-node-hover-bg:rgb(8, 24, 40)"></lr-neighbor-list>`);
  const control = el.shadowRoot!.querySelector<HTMLElement>('[part="node-label"]')!;
  const pressed = resolvedInShadow(el,
    'background-color:color-mix(in oklab,var(--lr-neighbor-list-node-hover-bg),var(--lr-color-mix-partner) var(--lr-color-mix-active))',
    'background-color',
  );
  try {
    await hoverUntilMatched(control, 'the neighbor control receives the pointer');
    await sendMouse({ type: 'down' });
    await waitUntil(() => control.matches(':active'));
    expect(getComputedStyle(control).backgroundColor).to.equal(pressed);
  } finally {
    await resetMouse();
  }
});

describe('roving stop, focus continuity and source states', () => {
  const set = (prefix: string): LyraNeighborRow[] => Array.from({ length: 5 }, (_, i) => ({
    relation: 'knows', direction: 'out', node: { id: `${prefix}${i}`, label: `${prefix} ${i}` },
  }));
  const stops = (el: LyraNeighborList) => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="node-label"]')].map((button) => button.tabIndex);
  const mount = async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><button type="button">Outside</button><lr-neighbor-list .rows=${set('a')}></lr-neighbor-list></div>`);
    return { outside: wrapper.querySelector('button')!, el: wrapper.querySelector<LyraNeighborList>('lr-neighbor-list')! };
  };

  it('starts a replaced row set at its first row', async () => {
    const { outside, el } = await mount();
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="node-label"]')!);
    await sendKeys({ press: 'End' });
    await waitUntil(() => stops(el)[4] === 0, 'End moved the tab stop');
    outside.focus();
    el.rows = set('b');
    await el.updateComplete;
    expect(stops(el)).to.deep.equal([0, -1, -1, -1, -1]);
  });

  it('leaves focus where the user moved it while a roving move rendered', async () => {
    const { outside, el } = await mount();
    const first = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="node-label"]')!;
    await focusByKeyboard(first);
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    outside.focus();
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(document.activeElement === outside).to.equal(true);
  });

  it('renders no empty list while a source neighborhood has no rows, and pads its retry action', async () => {
    const failing: GraphSource = { revision: 1, records: { revision: 1,
      query: async () => null as never, lookup: async () => [], locate: async () => null },
      scene: async () => ({ nodes: [], edges: [], total: { nodes: 0, edges: 0 }, coverage: 'complete', worldBounds: null }) };
    const el = await fixture<LyraNeighborList>(html`<lr-neighbor-list style="--lr-space-s: 13px;" .graphSource=${failing}></lr-neighbor-list>`);
    expect(el.shadowRoot!.querySelector('[part="source-status"]') !== null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[role="list"]') === null).to.equal(true);
    expect(getComputedStyle(el).maxInlineSize).to.equal('100%');
    el.centerKey = 'node:a';
    await waitUntil(() => el.shadowRoot!.querySelector('[part="source-retry"]') !== null, 'the failed page offers a retry');
    expect(el.shadowRoot!.querySelector('[role="list"]') === null).to.equal(true);
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="source-retry"]')!).paddingInlineStart).to.equal('13px');
  });

  it('outlines a hovered row action under forced colors', async () => {
    const el = await fixture<LyraNeighborList>(html`<lr-neighbor-list .rows=${rows}></lr-neighbor-list>`);
    const control = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="node-label"]')!;
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      await hoverUntilMatched(control, 'pointer did not reach the row action');
      await waitUntil(() => getComputedStyle(control).outlineStyle === 'solid', 'hover drew no forced-colors outline');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('skips disabled or inert row controls during non-virtualized roving navigation', async () => {
    const el = await fixture<LyraNeighborList>(html`<lr-neighbor-list expandable .rows=${set('r')}></lr-neighbor-list>`);
    const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="node-label"]')];
    buttons[1]!.disabled = true;
    buttons[2]!.setAttribute('inert', '');
    await focusByKeyboard(buttons[0]!);
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => el.shadowRoot!.activeElement === buttons[3], 'ArrowDown skips disabled and inert rows');
    expect(el.shadowRoot!.activeElement === buttons[3]).to.equal(true);
    const expand = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="expand-button"]')!;
    const rect = expand.getBoundingClientRect();
    expect(rect.width).to.be.at.least(24);
    expect(rect.height).to.be.at.least(24);
  });

  it('avoids computed-style reads when mounting an empty neighbor list', async () => {
    const origGetComputedStyle = window.getComputedStyle;
    let styleReads = 0;
    window.getComputedStyle = ((...args: Parameters<typeof window.getComputedStyle>) => {
      styleReads += 1;
      return origGetComputedStyle.apply(window, args);
    }) as typeof window.getComputedStyle;
    try {
      const el = await fixture<LyraNeighborList>(html`<lr-neighbor-list></lr-neighbor-list>`);
      await el.updateComplete;
      const empty = el.shadowRoot!.querySelector<HTMLElement & { updateComplete?: Promise<unknown> }>('lr-empty');
      await empty?.updateComplete;
      await new Promise<void>((resolve) => queueMicrotask(resolve));
      expect(styleReads, 'empty neighbor list seeds its empty state without getComputedStyle').to.equal(0);
    } finally {
      window.getComputedStyle = origGetComputedStyle;
    }
  });
});

for (const mode of ['light', 'open', 'closed'] as const) {
  it(`keeps the last row in view and tabbable after End with variable row heights (${mode})`, async () => {
    const many = Array.from({ length: 500 }, (_, index): LyraNeighborRow => ({
      node: { id: String(index), label: `Node ${index} `.repeat(index % 3 ? 40 : 1) }, relation: 'knows', direction: 'out',
    }));
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const root = mode === 'light' ? host : host.attachShadow({ mode });
    const el = document.createElement('lr-neighbor-list');
    el.style.inlineSize = '240px';
    el.virtualizeAt = 0;
    el.rows = many;
    root.append(el);
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    const row = (index: number): HTMLElement | null => list.shadowRoot!.querySelector(`button[data-row="${index}"]`);
    await waitUntil(() => row(0), 'the first row');
    await focusByKeyboard(row(0)!);
    await sendKeys({ press: 'End' });
    const view = list.shadowRoot!.querySelector('[part="base"]')!;
    await waitUntil(() => {
      const box = row(499)?.getBoundingClientRect();
      const port = view.getBoundingClientRect();
      return box && box.bottom > port.top + 1 && box.top < port.bottom - 1;
    }, 'the last row is in view');
    // Allow measurements and the resulting range changes to settle after the initial jump.
    for (let frame = 0; frame < 6; frame++) await new Promise((resolve) => requestAnimationFrame(resolve));
    await el.updateComplete;
    await list.updateComplete;
    expect(list.shadowRoot!.activeElement === row(499)).to.equal(true);
    expect(row(499)!.tabIndex).to.equal(0);
    expect(list.shadowRoot!.querySelectorAll('button[data-row][tabindex="0"]').length).to.equal(1);
  });
}

it('keeps one row tabbable when focus leaves the list after it was scrolled away from the focused row', async () => {
  const many = Array.from({ length: 500 }, (_, index): LyraNeighborRow => ({ node: { id: String(index), label: `Node ${index}` }, relation: 'knows', direction: 'out' }));
  const page = await fixture<HTMLDivElement>(html`<div><lr-neighbor-list .virtualizeAt=${0} .rows=${many}></lr-neighbor-list><button>After</button></div>`);
  const root = page.querySelector('lr-neighbor-list')!.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!;
  // Focus and measured rows can still move the scroll position for some frames.
  const settle = async (): Promise<void> => { for (let frame = 0; frame < 10; frame++) await new Promise((resolve) => requestAnimationFrame(resolve)); };
  const tabbable = (): (string | null)[] => [...root.querySelectorAll('button[data-row][tabindex="0"]')].map((row) => row.getAttribute('data-row'));
  await waitUntil(() => root.querySelector('[data-row="0"]'), 'the first row');
  await focusByKeyboard(root.querySelector<HTMLElement>('[data-row="0"]')!);
  await settle();
  root.querySelector('[part="base"]')!.scrollTop = 6000;
  await settle();
  expect(tabbable(), 'while the first row has focus').to.deep.equal(['0']);
  page.querySelector('button')!.focus();
  await settle();
  expect(root.querySelector('[data-row="0"]') === null, 'the first row is unmounted').to.equal(true);
  expect(tabbable().length, 'after focus left').to.equal(1);
});
