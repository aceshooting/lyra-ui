import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import '../../lr-tile-map.js';
import type { LyraTileMap } from '../../lr-tile-map.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

it('renders equal squares, negative values and a localized ranked table without a renderer', async () => {
  const map = await fixture<LyraTileMap>(html`<lr-tile-map label="Regional change" value-label="Change"
    .regions=${[{ code: 'fr', value: -7 }, { code: 'LU', value: -2 }]}>
  </lr-tile-map>`);
  const root = map.shadowRoot!;
  const min = root.querySelector<SVGRectElement>('[data-code="FR"]')!;
  const max = root.querySelector<SVGRectElement>('[data-code="LU"]')!;
  expect(min.width.baseVal.value).to.equal(max.height.baseVal.value);
  expect(getComputedStyle(min).fill).not.to.equal(getComputedStyle(max).fill);
  expect(root.querySelector('thead')!.textContent).to.contain('Change');
  expect(root.querySelector('tbody th')!.textContent).to.equal('Luxembourg');
  expect(getComputedStyle(root.querySelector('table')!.parentElement!).position).to.equal('absolute');
  map.withDataTable = true;
  map.valueFormatter = value => `${value} units`;
  await map.updateComplete;
  expect(getComputedStyle(root.querySelector('table')!.parentElement!).position).not.to.equal('absolute');
  expect(root.querySelector('tbody td')!.textContent).to.equal('-2 units');
  expect(root.querySelector('[part="legend"]')!.textContent).to.contain('-7 units');
  await expect(map).to.be.accessible();
});

it('reuses each formatted region value in its tile, legend and table', async () => {
  const calls: number[] = [];
  const map = await fixture<LyraTileMap>(html`<lr-tile-map locale="en"
    .regions=${[{ code: 'JP', value: 100 }, { code: 'FR', value: 3 }, { code: 'DE', value: 7 }]}
    .valueFormatter=${(value: number) => {
      calls.push(value);
      return `Sample ${calls.length}`;
    }}></lr-tile-map>`);
  const root = map.shadowRoot!;
  expect(calls).to.deep.equal([100, 3, 7]);
  expect([...root.querySelectorAll('tbody td')].map(cell => cell.textContent))
    .to.deep.equal(['Sample 1', 'Sample 3', 'Sample 2']);
  expect([...root.querySelectorAll('[part="legend"] bdi')].map(label => label.textContent))
    .to.deep.equal(['Sample 2', 'Sample 3']);
  expect(root.querySelector('[data-code="DE"]')!.parentElement!.querySelector('title')!.textContent)
    .to.equal('Germany: Sample 3');
});

it('supports world, state and caller-defined positions and preserves rows without a tile', async () => {
  const map = await fixture<LyraTileMap>(html`<lr-tile-map layout="world" label="Counts"
    .regions=${[{ code: 'JP', value: 5 }]}>
  </lr-tile-map>`);
  const root = map.shadowRoot!;
  expect(root.querySelector('tbody th')!.textContent).to.equal('Japan');
  map.layout = 'us-states';
  map.regions = [{ code: 'CA', value: 5 }];
  await map.updateComplete;
  expect(root.querySelector('tbody th')!.textContent).to.equal('California');
  map.tiles = { A: [1, 0], B: [1, 0], C: [64, 0] };
  map.regions = [{ code: 'A', label: 'First region', value: 4 }, { code: 'B', value: 3 }, { code: 'C', value: 2 }, { code: 'a', value: 90 }];
  await map.updateComplete;
  expect(root.querySelectorAll('[part="tile"]').length).to.equal(1);
  expect(root.querySelectorAll('tbody tr').length).to.equal(3);
  expect(root.querySelector('tbody th')!.textContent).to.equal('First region');
  expect(root.querySelector('[part="legend"]')!.textContent).not.to.contain('90');
});

it('localizes a region name through the effective locale and preserves a caller name', async () => {
  const map = await fixture<LyraTileMap>(html`<lr-tile-map locale="de" label="Bestellungen" value-label="Anzahl"
    .strings=${{ chartTableName: 'Name', noData: 'Keine Daten', chartValueLabel: '{label}: {value}' }}
    .regions=${[{ code: 'DE', value: 12 }, { code: 'LU', value: 3, label: 'Grand-Duché' }]}>
  </lr-tile-map>`);
  const names = [...map.shadowRoot!.querySelectorAll('tbody th')].map(cell => cell.textContent);
  expect(names).to.deep.equal(['Deutschland', 'Grand-Duché']);
});

it('keeps the numeric alternative visible in forced colors', async () => {
  await setForcedColors('active');
  try {
    const map = await fixture<LyraTileMap>(html`<lr-tile-map .regions=${[{ code: 'FR', value: 3 }]}></lr-tile-map>`);
    const table = map.shadowRoot!.querySelector('table')!;
    expect(getComputedStyle(table.parentElement!).position).not.to.equal('absolute');
    expect(table.getBoundingClientRect().width).to.be.greaterThan(1);
  } finally {
    await setForcedColors('none');
  }
});

it('uses the localized empty message, including a host override', async () => {
  const map = await fixture<LyraTileMap>(html`<lr-tile-map></lr-tile-map>`);
  expect(map.shadowRoot!.querySelector('p')!.textContent).to.equal('No data');
  expect([map.shadowRoot!.querySelector('p')!.getAttribute('part'), getComputedStyle(map.shadowRoot!.querySelector('p')!).marginTop]).to.deep.equal(['empty', '0px']);
  map.strings = { noData: 'No regions recorded' };
  await map.updateComplete;
  expect(map.shadowRoot!.querySelector('p')!.textContent).to.equal('No regions recorded');
  await expect(map).to.be.accessible();
});

it('titles each square natively without a prohibited group name', async () => {
  const map = await fixture<LyraTileMap>(html`<lr-tile-map .regions=${[{ code: 'FR', value: 3 }]}></lr-tile-map>`);
  const group = map.shadowRoot!.querySelector('[data-code="FR"]')!.parentElement!;
  expect([group.hasAttribute('aria-label'), group.querySelector('title')!.textContent]).to.deep.equal([false, 'France: 3']);
  const unvalued = map.shadowRoot!.querySelector('[data-code="DE"]')!.parentElement!;
  expect(unvalued.querySelector('title')!.textContent).to.equal('Germany: No data');
});

it('draws every caller-placed square and names custom codes by locale whatever the layout', async () => {
  const map = await fixture<LyraTileMap>(html`<lr-tile-map layout="us-states"
    .tiles=${{ DE: [0, 0], CA: [1, 0], IT: [2, 0], lower: [3, 0] }} .regions=${[{ code: 'CA', value: 2 }, { code: 'DE', value: 1 }]}>
  </lr-tile-map>`);
  const root = map.shadowRoot!;
  expect([...root.querySelectorAll('tbody th')].map(cell => cell.textContent)).to.deep.equal(['Canada', 'Germany']);
  expect([...root.querySelectorAll('[part="tile"]')].map(tile => `${tile.getAttribute('data-code')}:${tile.hasAttribute('data-valued')}`))
    .to.deep.equal(['CA:true', 'DE:true', 'IT:false']);
  expect(root.querySelector('[data-code="IT"]')!.parentElement!.querySelector('title')!.textContent).to.equal('Italy: No data');
});

it('keeps tile codes inside their squares at an enlarged root text size', async () => {
  const map = await fixture<LyraTileMap>(html`<lr-tile-map .tiles=${{ ABC: [0, 0] }} .regions=${[{ code: 'ABC', value: 1 }]}></lr-tile-map>`);
  const text = map.shadowRoot!.querySelector('text')!;
  const root = document.documentElement;
  const previous = root.style.fontSize;
  try {
    root.style.fontSize = '32px';
    await nextFrame();
    expect(text.getBBox().width).to.be.below(22);
  } finally {
    root.style.fontSize = previous;
  }
});

it('contains the hidden table in the figure and wraps long names at 320px', async () => {
  const name = 'Averyveryverylongregionnamewithoutanybreakopportunitywhatsoeverinsideit';
  const wrapper = await fixture<HTMLElement>(html`<div style="margin-block-start: 200px; inline-size: 320px">
    <lr-tile-map label="Orders" .regions=${[{ code: 'FR', value: 3, label: name }]}></lr-tile-map>
  </div>`);
  const map = wrapper.querySelector('lr-tile-map')!;
  const root = map.shadowRoot!;
  const figure = root.querySelector('figure')!.getBoundingClientRect();
  expect(root.querySelector('.accessible-table')!.getBoundingClientRect().top).to.be.at.least(figure.top);
  map.withDataTable = true;
  await map.updateComplete;
  expect(root.querySelector('table')!.getBoundingClientRect().width).to.be.at.most(320);
});

it('memoizes row and layout projection across unrelated updates and clears it on disconnect', async () => {
  let calls = 0;
  const formatter = (value: number) => {
    calls += 1;
    return `${value}k`;
  };
  const regions = [{ code: 'FR', value: 12 }, { code: 'DE', value: 8 }];
  const map = await fixture<LyraTileMap>(html`<lr-tile-map label="Orders" .regions=${regions} .valueFormatter=${formatter}
    .strings=${{ chartTableName: 'Name', chartTableValue: 'Value', chartValueLabel: '{label}: {value}', map: 'Map', noData: 'None' }}></lr-tile-map>`);
  const initialCalls = calls;
  expect(initialCalls).to.be.greaterThan(0);

  map.label = 'Updated orders';
  map.valueLabel = 'Volume';
  map.withDataTable = true;
  await map.updateComplete;
  expect(calls, 'non-projection properties reuse cached projection').to.equal(initialCalls);

  map.locale = 'de';
  await map.updateComplete;
  expect(calls, 'changing locale recomputes projection').to.be.greaterThan(initialCalls);

  const beforeDisconnect = calls;
  const parent = map.parentNode!;
  map.remove();
  parent.append(map);
  map.requestUpdate();
  await map.updateComplete;
  expect(calls, 'disconnecting clears the memoized projection').to.be.greaterThan(beforeDisconnect);
});

it('renders subtle cell rules and keeps narrow 320px tables free of horizontal overflow', async () => {
  const longName = 'VeryLongUnbreakableRegionIdentifierWithoutSpaces1234567890';
  const longHeading = 'SuperLongUnbreakableValueHeadingIdentifier1234567890';
  const wrapper = await fixture<HTMLElement>(html`<div style="inline-size: 320px">
    <lr-tile-map
      with-data-table
      label="NarrowTableOverflowProtectionCheckWithoutAnySpacesAtAll"
      value-label=${longHeading}
      .regions=${[{ code: 'FR', value: 987654321, label: longName }]}
      .valueFormatter=${(v: number) => `SuperLongUnbreakableFormattedValue_${v}_Units`}
    ></lr-tile-map>
  </div>`);
  const map = wrapper.querySelector<LyraTileMap>('lr-tile-map')!;
  await map.updateComplete;
  const root = map.shadowRoot!;
  const th = root.querySelector<HTMLElement>('tbody th')!;
  const td = root.querySelector<HTMLElement>('tbody td')!;
  expect(getComputedStyle(th).borderBottomStyle).to.equal('solid');
  expect(parseFloat(getComputedStyle(th).borderBottomWidth)).to.be.greaterThan(0);
  expect(getComputedStyle(td).overflowWrap).to.equal('anywhere');
  expect(root.querySelector('table')!.getBoundingClientRect().width).to.be.at.most(320);
  expect(wrapper.scrollWidth).to.be.at.most(320);
});

describe('bounded custom tile enumeration', () => {
  it('inspects no more keys than the grid has cells for a huge custom record', async () => {
    const record: Record<string, unknown> = {};
    for (let index = 0; index < 20_000; index++) record[`K${index}`] = [index % 64, Math.floor(index / 64) % 64];
    let inspected = 0;
    const tiles = new Proxy(record, {
      getOwnPropertyDescriptor(target, key) { inspected++; return Reflect.getOwnPropertyDescriptor(target, key); },
    });
    const map = await fixture<LyraTileMap>(html`<lr-tile-map .tiles=${tiles as never} .regions=${[{ code: 'K0', value: 1 }]}></lr-tile-map>`);
    expect(map.shadowRoot!.querySelectorAll('[part="tile"]').length).to.equal(64 * 64);
    // Engines whose for-in reads proxy descriptors lazily stop at the cap: each admitted code is
    // then checked once while enumerating and once while placing. An eager engine has already
    // inspected every key the proxy listed before the first iteration, and the component adds
    // only the bounded placement reads.
    let probed = 0;
    const probe = new Proxy({ a: 1, b: 2, c: 3 }, {
      getOwnPropertyDescriptor(target, key) { probed++; return Reflect.getOwnPropertyDescriptor(target, key); },
    });
    for (const key in probe) { void key; break; }
    const lazy = probed < 3;
    expect(inspected).to.be.at.most((lazy ? 64 * 64 : 20_000) + 64 * 64 + 8);
  });
});

describe('blank names', () => {
  const plot = (map: LyraTileMap) => map.shadowRoot!.querySelector('svg[part="plot"]')!;
  const regions = [{ code: 'FR', value: 3 }];

  it('falls back to a real map name for a whitespace-only label and hides the blank caption', async () => {
    const map = await fixture<LyraTileMap>(html`<lr-tile-map label="   " value-label="  " .regions=${regions}></lr-tile-map>`);
    const root = map.shadowRoot!;
    expect(plot(map).getAttribute('aria-label')).to.equal('Map');
    expect(root.querySelector('caption')!.textContent).to.equal('Map');
    expect(getComputedStyle(root.querySelector('figcaption')!).display).to.equal('none');
    expect(root.querySelector('thead th:last-child')!.textContent).to.equal('Value');
    await expect(map).to.be.accessible();
  });

  it('treats an authored empty aria-label as a decorative plot while the table keeps a caption', async () => {
    const map = await fixture<LyraTileMap>(html`<lr-tile-map aria-label="" label="Orders" .regions=${regions}></lr-tile-map>`);
    expect(plot(map).hasAttribute('role')).to.equal(false);
    expect(plot(map).hasAttribute('aria-label')).to.equal(false);
    expect(plot(map).getAttribute('aria-hidden')).to.equal('true');
    expect(map.shadowRoot!.querySelector('caption')!.textContent).to.equal('Orders');
    await expect(map).to.be.accessible();
  });
});

it('re-reads in-place region changes after a keyless requestUpdate()', async () => {
  const regions = [{ code: 'FR', value: 3 }];
  const map = await fixture<LyraTileMap>(html`<lr-tile-map with-data-table .regions=${regions}></lr-tile-map>`);
  regions.push({ code: 'DE', value: 5 });
  map.requestUpdate();
  await map.updateComplete;
  expect(map.shadowRoot!.querySelectorAll('tbody tr').length).to.equal(2);
});

it('flips the legend ramp under dir="rtl" so low values stay at the inline start', async () => {
  const rampTransform = async (dir: 'ltr' | 'rtl'): Promise<string> => {
    const wrapper = await fixture<HTMLDivElement>(html`<div dir=${dir}><lr-tile-map label="Change"
      .regions=${[{ code: 'fr', value: -7 }, { code: 'LU', value: 4 }]}></lr-tile-map></div>`);
    const map = wrapper.querySelector('lr-tile-map') as LyraTileMap;
    await map.updateComplete;
    const ramp = map.shadowRoot!.querySelector<HTMLElement>('.ramp');
    expect(ramp != null, 'the legend renders a ramp').to.equal(true);
    return getComputedStyle(ramp!).transform;
  };
  expect(await rampTransform('ltr')).to.equal('none');
  expect(await rampTransform('rtl')).to.equal('matrix(-1, 0, 0, 1, 0, 0)');
});

it('omits the empty heading span inside [part="legend"] when value-label is explicitly empty', async () => {
  const map = await fixture<LyraTileMap>(html`<lr-tile-map
    value-label=""
    .regions=${[{ code: 'FR', value: 1 }, { code: 'DE', value: 5 }]}
  ></lr-tile-map>`);
  await map.updateComplete;
  const legend = map.shadowRoot!.querySelector('[part="legend"]')!;
  const spans = Array.from(legend.querySelectorAll('span'));
  expect(spans.length).to.equal(1);
  expect(spans[0]!.classList.contains('ramp')).to.equal(true);
  expect(Array.from(legend.querySelectorAll('bdi'), (node) => node.textContent?.trim())).to.deep.equal(['1', '5']);
});

it('reflects without-legend and omits the scale legend while keeping tiles and table intact', async () => {
  const map = await fixture<LyraTileMap>(html`<lr-tile-map
    .regions=${[{ code: 'FR', value: 1 }, { code: 'DE', value: 5 }]}
  ></lr-tile-map>`);
  await map.updateComplete;
  expect(map.withoutLegend).to.equal(false);
  expect(map.hasAttribute('without-legend')).to.equal(false);
  expect(map.shadowRoot!.querySelector('[part="legend"]') !== null).to.equal(true);

  map.withoutLegend = true;
  await map.updateComplete;
  expect(map.hasAttribute('without-legend')).to.equal(true);
  expect(map.shadowRoot!.querySelector('[part="legend"]') === null).to.equal(true);
  expect(map.shadowRoot!.querySelectorAll('[part="tile"]').length).to.be.greaterThan(0);
  expect(map.shadowRoot!.querySelector('[part="table"]') !== null).to.equal(true);

  map.withoutLegend = false;
  await map.updateComplete;
  expect(map.hasAttribute('without-legend')).to.equal(false);
  expect(map.shadowRoot!.querySelector('[part="legend"]') !== null).to.equal(true);
});

it('reflects with-data-table and data-table-toggle and toggles the ranked table cleanly', async () => {
  const map = await fixture<LyraTileMap>(html`<lr-tile-map
    label="Orders"
    .regions=${[{ code: 'FR', value: 12 }, { code: 'DE', value: 8 }]}
  ></lr-tile-map>`);
  await map.updateComplete;
  const root = map.shadowRoot!;
  expect(map.withDataTable).to.equal(false);
  expect(map.hasAttribute('with-data-table')).to.equal(false);
  expect(map.dataTableToggle).to.equal(false);
  expect(map.hasAttribute('data-table-toggle')).to.equal(false);
  expect(root.querySelector('[part="data-table-toggle"]') === null).to.equal(true);

  map.dataTableToggle = true;
  await map.updateComplete;
  expect(map.hasAttribute('data-table-toggle')).to.equal(true);
  const toggle = root.querySelector<HTMLButtonElement>('[part="data-table-toggle"]')!;
  expect(toggle !== null).to.equal(true);
  expect(toggle.textContent?.trim()).to.equal('Chart data');
  expect(toggle.getAttribute('aria-expanded')).to.equal('false');
  const tableWrap = root.querySelector<HTMLElement>(`#${toggle.getAttribute('aria-controls')!}`)!;
  expect(tableWrap !== null).to.equal(true);
  expect(getComputedStyle(tableWrap).position).to.equal('absolute');

  toggle.click();
  await map.updateComplete;
  expect(toggle.getAttribute('aria-expanded')).to.equal('true');
  expect(getComputedStyle(tableWrap).position).not.to.equal('absolute');

  map.strings = { chartData: 'Region table' };
  await map.updateComplete;
  expect(toggle.textContent?.trim()).to.equal('Region table');

  map.withDataTable = true;
  await map.updateComplete;
  expect(map.hasAttribute('with-data-table')).to.equal(true);
  expect(toggle.getAttribute('aria-expanded')).to.equal('true');
  toggle.click();
  await map.updateComplete;
  expect(toggle.getAttribute('aria-expanded')).to.equal('false');
  expect(getComputedStyle(tableWrap).position).to.equal('absolute');

  map.withDataTable = false;
  map.dataTableToggle = false;
  await map.updateComplete;
  expect(map.hasAttribute('with-data-table')).to.equal(false);
  expect(map.hasAttribute('data-table-toggle')).to.equal(false);
  expect(root.querySelector('[part="data-table-toggle"]') === null).to.equal(true);
  await expect(map).to.be.accessible();
});

it('hides the table disclosure while forced colors always show the table', async () => {
  for (const expanded of [false, true]) {
    const map = await fixture<LyraTileMap>(html`<lr-tile-map data-table-toggle .withDataTable=${expanded}
      .regions=${[{ code: 'FR', value: 3 }]}></lr-tile-map>`);
    const toggle = map.shadowRoot!.querySelector<HTMLElement>('[part="data-table-toggle"]')!;
    const table = map.shadowRoot!.querySelector<HTMLElement>(`#${toggle.getAttribute('aria-controls')!}`)!;
    expect(toggle.getBoundingClientRect().width).to.be.greaterThan(1);
    await setForcedColors('active');
    try {
      expect(getComputedStyle(toggle).display).to.equal('none');
      expect(table.getBoundingClientRect().width).to.be.greaterThan(1);
    } finally {
      await setForcedColors('none');
    }
    expect(getComputedStyle(toggle).display).not.to.equal('none');
    expect(table.getBoundingClientRect().width > 1).to.equal(expanded);
  }
});
