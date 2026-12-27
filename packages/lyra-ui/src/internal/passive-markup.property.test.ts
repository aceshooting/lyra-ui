import { expect } from '@open-wc/testing';
import DOMPurify from 'dompurify';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { __svgRenderCostForTesting, sanitizePassiveMarkupFragment } from './passive-markup.js';
import { LyraResourceLimitError } from './resource-loader.js';

// Small random drawings, sanitized for real, then rendered by an independent oracle that asks the
// browser how each attribute value inherits and which href a <use> follows. The model may
// overcount, never undercount. Definitions are layered: level N references only lower levels, so
// drawings stay acyclic while each level multiplies the work below it.

const LEVELS = 3;
const PROPERTIES = ['fill', 'stroke', 'marker-start', 'marker-mid', 'marker-end'] as const;
type Property = typeof PROPERTIES[number];

interface Node { readonly tag: string; readonly attributes: Readonly<Record<string, string | undefined>>; readonly children: readonly Node[] }

const KEEP = ['inherit', 'unset', 'revert', '', 'bogus', 'rgb(1)', 'rgb(1, 2, 3)', 'color-mix(in srgb, red, blue)',
  '\u00a0none', '\u000bnone', 'blac\u212a'];
const levels = (level: number, prefix: string): string[] => Array.from({ length: level }, (_, index) => `${prefix}${index}`);

/** A node that may reference definitions below `level`; `open` also allows page variables. */
function node(level: number, open: boolean): fc.Arbitrary<Node> {
  const paint = fc.option(fc.oneof(
    { weight: 4, arbitrary: level > 0 ? fc.constantFrom(...levels(level, 'p')).map((id) => `url(#${id})`) : fc.constant('red') },
    { weight: 3, arbitrary: fc.constantFrom(...KEEP) },
    { weight: 1, arbitrary: fc.constantFrom('none', 'red', 'initial', 'url(#g0)', ...(open ? ['var(--paint)'] : [])) },
  ), { nil: undefined });
  const marker = fc.option(fc.oneof(
    { weight: 4, arbitrary: level > 0 ? fc.constantFrom(...levels(level, 'm')).map((id) => `url(#${id})`) : fc.constant('none') },
    { weight: 3, arbitrary: fc.constantFrom(...KEEP) },
    { weight: 1, arbitrary: fc.constantFrom('none', 'initial', ...(open ? ['var(--marker)'] : [])) },
  ), { nil: undefined });
  const shared = { fill: paint, stroke: paint, 'marker-start': marker, 'marker-mid': marker, 'marker-end': marker };
  const path = fc.array(fc.constantFrom('L1 1', 'h2', 'v3', 'H4', 'z'), { minLength: 2, maxLength: 6 }).map((segments) => ['M0 0', ...segments].join(' '));
  const leaf = fc.oneof(
    fc.record({ tag: fc.constant('rect'), attributes: fc.record(shared), children: fc.constant([]) }),
    fc.record({ tag: fc.constant('path'), attributes: fc.record({ ...shared, d: path }), children: fc.constant([]) }),
    fc.record({ tag: fc.constant('polyline'), attributes: fc.record({ ...shared, d: fc.constantFrom('', 'M0 0'),
      points: fc.array(fc.constantFrom('1,1', '2 2'), { minLength: 2, maxLength: 6 }).map((points) => points.join(' ')) }), children: fc.constant([]) }),
    ...(level > 0 ? [fc.record({ tag: fc.constant('use'), attributes: fc.record({ ...shared, href: fc.constantFrom(...levels(level, '#t'), '#missing'),
      'xlink:href': fc.option(fc.constantFrom(...levels(level, '#t')), { nil: undefined }) }), children: fc.constant([]) })] : []),
  ) as fc.Arbitrary<Node>;
  const group: fc.Arbitrary<Node> = fc.record({ tag: fc.constant('g'), attributes: fc.record(shared), children: fc.array(leaf, { minLength: 1, maxLength: 4 }) });
  return fc.oneof({ weight: 1, arbitrary: leaf }, { weight: 2, arbitrary: group });
}

const serialize = ({ tag, attributes, children }: Node): string => {
  const attrs = Object.entries(attributes).map(([name, value]) => (value === undefined ? '' : ` ${name}="${value}"`)).join('');
  return `<${tag}${attrs}>${children.map(serialize).join('')}</${tag}>`;
};

const layer = (level: number) => fc.record({
  pattern: fc.array(node(level, false), { minLength: 1, maxLength: 2 }),
  marker: fc.array(node(level, false), { minLength: 1, maxLength: 2 }),
  target: node(level, false),
  // A second element with the target's id: engines take one, the model must cover both.
  duplicate: fc.option(node(level, false), { nil: undefined }),
  duplicateFirst: fc.boolean(),
});

const drawing = fc.record({
  layers: fc.tuple(...Array.from({ length: LEVELS }, (_, level) => layer(level))),
  body: fc.array(node(LEVELS, true), { minLength: 1, maxLength: 3 }),
}).map(({ layers, body }) => {
  const defs = layers.map((one, level) => {
    const target = `<g id="t${level}">${serialize(one.target)}</g>`;
    const duplicate = one.duplicate ? `<g id="t${level}">${serialize(one.duplicate)}</g>` : '';
    return `<pattern id="p${level}">${one.pattern.map(serialize).join('')}</pattern><marker id="m${level}">${one.marker.map(serialize).join('')}</marker>`
      + (one.duplicateFirst ? duplicate + target : target + duplicate);
  });
  return `<svg><defs><linearGradient id="g0"><stop offset="0"/></linearGradient>${defs.join('')}</defs>${body.map(serialize).join('')}</svg>`;
});

const CAP = 1_000_000;
const PAINTED = new Set(['circle', 'ellipse', 'line', 'path', 'polygon', 'polyline', 'rect', 'text', 'tspan', 'textPath']);
const MARKED = new Set(['line', 'path', 'polygon', 'polyline']);
type Context = ReadonlyMap<Property, string | undefined>;

/** Counts the elements and marker instances the browser renders, following SVG's own rules. */
function oracle(container: HTMLElement): number {
  const svg = container.querySelector('svg')!;
  const byId = (id: string): Element | null => (id ? svg.querySelector(`[id="${CSS.escape(id)}"]`) : null);
  const probes = new Map<string, 'keep' | 'end' | string>();
  // Ask the browser what `value` does to an inherited reference.
  const meaning = (property: Property, value: string): 'keep' | 'end' | string => {
    const key = `${property}\0${value}`;
    let known = probes.get(key);
    if (known !== undefined) return known;
    const outer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    outer.setAttribute(property, 'url(#zz-inherited)');
    const inner = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    inner.setAttribute(property, value);
    outer.append(inner);
    svg.append(outer);
    const computed = getComputedStyle(inner).getPropertyValue(property);
    outer.remove();
    const id = /#([^"')]+)/.exec(computed)?.[1];
    known = id === 'zz-inherited' ? 'keep' : id ?? 'end';
    probes.set(key, known);
    return known;
  };
  const apply = (element: Element, context: Context): Context => {
    let next: Map<Property, string | undefined> | undefined;
    for (const property of PROPERTIES) {
      if (!element.hasAttribute(property)) continue;
      const result = meaning(property, element.getAttribute(property)!);
      if (result === 'keep') continue;
      next ??= new Map(context);
      next.set(property, result === 'end' ? undefined : result);
    }
    return next ?? context;
  };
  const documentContext = (element: Element): Context => {
    const chain: Element[] = [];
    for (let node = element.parentElement; node && node !== container; node = node.parentElement) chain.unshift(node);
    return chain.reduce<Context>((context, node) => apply(node, context), new Map());
  };
  const vertices = (element: Element): number => {
    if (element.localName === 'polyline') return (element as SVGPolylineElement).points.numberOfItems;
    if (element.localName !== 'path') return 2;
    return (element.getAttribute('d') ?? '').split(/(?=[A-Za-z])/).filter(Boolean).length;
  };
  let budget = CAP;
  const render = (element: Element, context: Context, depth: number): number => {
    if (depth > 64 || --budget < 0) return Infinity;
    const own = apply(element, context);
    let count = 1;
    for (const child of element.children) count += render(child, own, depth + 1);
    if (element.localName === 'use') {
      const target = byId((element as SVGUseElement).href.baseVal.replace(/^#/, ''));
      if (target) count += render(target, own, depth + 1);
    }
    if (PAINTED.has(element.localName)) {
      for (const property of ['fill', 'stroke'] as const) {
        const server = byId(own.get(property) ?? '');
        if (!server) continue;
        if (server.localName !== 'pattern') { count += 1; continue; }
        let content: Element | null = server;
        for (let hops = 0; content && content.children.length === 0 && hops < 8; hops++) {
          content = byId((content as SVGPatternElement).href.baseVal.replace(/^#/, ''));
        }
        for (const child of content?.children ?? []) count += render(child, documentContext(child), depth + 1);
      }
    }
    if (MARKED.has(element.localName)) {
      const drawn = vertices(element);
      for (const [property, times] of [['marker-start', 1], ['marker-mid', Math.max(0, drawn - 2)], ['marker-end', 1]] as const) {
        const marker = byId(own.get(property) ?? '');
        if (!marker || marker.localName !== 'marker') continue;
        for (let time = 0; time < times; time++) {
          for (const child of marker.children) count += render(child, documentContext(child), depth + 1);
        }
      }
    }
    return count;
  };
  let total = 0;
  for (const child of svg.children) {
    if (child.localName === 'defs') continue;
    total += render(child, new Map(), 0);
  }
  return total;
}

/** Compares the model with the browser for one drawing; `undefined` when the drawing was refused. */
function compare(markup: string): { readonly rendered: number; readonly elements: number } | undefined {
  let fragment: DocumentFragment;
  try {
    fragment = sanitizePassiveMarkupFragment(DOMPurify, markup, document, 'passive-svg');
  } catch (error) {
    // Refused outright: nothing renders, so the model cannot have undercounted it.
    if (error instanceof LyraResourceLimitError) return undefined;
    throw error;
  }
  const model = __svgRenderCostForTesting(fragment);
  // The model charges references only; the elements that render themselves are added back.
  const elements = [...fragment.querySelectorAll('*')].filter((element) => !element.closest('defs')).length;
  const container = document.createElement('div');
  container.style.setProperty('--paint', `url(#p${LEVELS - 1})`);
  container.style.setProperty('--marker', `url(#m${LEVELS - 1})`);
  document.body.append(container);
  try {
    container.append(fragment);
    const rendered = oracle(container);
    expect(model + elements >= rendered, `model ${model} + ${elements} elements < rendered ${rendered}`).to.equal(true);
    return { rendered, elements };
  } finally {
    container.remove();
  }
}

/** Laying out 200 drawings takes a busy machine longer than the default limit. */
const TIMEOUT = 30_000;

/** Runs `markups` and proves the property compared enough drawings whose references multiply work. */
async function assertNeverUndercounts(markups: fc.Arbitrary<string>): Promise<void> {
  let compared = 0;
  let multiplied = 0;
  await fc.assert(fc.property(markups, (markup) => {
    const result = compare(markup);
    if (!result) return;
    compared++;
    if (result.rendered > 1.5 * result.elements) multiplied++;
  }), propertyRuns());
  // A generator that only yields refused or flat drawings would prove nothing.
  expect(compared, 'drawings compared').to.be.greaterThan(60);
  expect(multiplied, 'drawings whose references multiply work').to.be.greaterThan(30);
}

const rects = (count: number): string => '<rect/>'.repeat(count);
const definitions = `<linearGradient id="g0"><stop offset="0"/></linearGradient>${
  levels(LEVELS, '').map((level) => `<pattern id="p${level}">${rects(3)}</pattern><marker id="m${level}">${rects(3)}</marker>`).join('')}`;

it('never charges less than the browser renders for a random drawing', async function () {
  this.timeout(TIMEOUT);
  await assertNeverUndercounts(drawing);
});

it('never charges less than the browser renders for paint and markers passed down a group', async function () {
  this.timeout(TIMEOUT);
  const paint = fc.constantFrom('url(#p0)', 'url(#g0)', 'none', 'red', 'initial', 'transparent', 'var(--paint)', ...KEEP, ...KEEP);
  const marker = fc.constantFrom('url(#m0)', 'none', 'initial', 'var(--marker)', ...KEEP, ...KEEP);
  const child = fc.record({ fill: paint, stroke: paint, mid: marker, segments: fc.integer({ min: 3, max: 8 }) })
    .map(({ fill, stroke, mid, segments }) => `<path fill="${fill}" stroke="${stroke}" marker-mid="${mid}" d="M0 0${'h1'.repeat(segments)}"/>`);
  await assertNeverUndercounts(fc.record({ fill: fc.constantFrom('url(#p1)', 'none'), mid: fc.constantFrom('url(#m1)', 'none'), nested: paint, children: fc.array(child, { minLength: 1, maxLength: 5 }) })
    .map(({ fill, mid, nested, children }) => `<svg><defs>${definitions}</defs><g fill="${fill}" marker-mid="${mid}"><g stroke="${nested}">${children.join('')}</g></g></svg>`));
});

it('never charges less than the browser renders for a <use> with two href targets', async function () {
  this.timeout(TIMEOUT);
  const shapes = fc.record({ plain: fc.integer({ min: 0, max: 6 }), paths: fc.integer({ min: 0, max: 4 }), segments: fc.integer({ min: 2, max: 8 }) })
    .map(({ plain, paths, segments }) => `${'<g></g>'.repeat(plain)}${`<path d="M0 0${'v1'.repeat(segments)}"/>`.repeat(paths)}`);
  await assertNeverUndercounts(fc.record({ first: shapes, second: shapes, fill: fc.constantFrom('url(#p0)', 'none'), mid: fc.constantFrom('url(#m0)', 'none'), swap: fc.boolean() })
    .map(({ first, second, fill, mid, swap }) => {
      const [href, xlink] = swap ? ['#b', '#a'] : ['#a', '#b'];
      return `<svg><defs>${definitions}<g id="a">${first}</g><g id="b">${second}</g></defs><use href="${href}" xlink:href="${xlink}" fill="${fill}" marker-mid="${mid}"/></svg>`;
    }));
});
