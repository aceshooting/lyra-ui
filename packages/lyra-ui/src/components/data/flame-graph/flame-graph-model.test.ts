import { expect } from '@open-wc/testing';
import {
  FLAME_ROW_PITCH,
  buildFlameTree,
  buildFlameZoomView,
  buildSummaryTableRows,
  flameGraphModeConverter,
  frameHorizontalBounds,
  frameRowY,
  hashFrameSeed,
  hitTestFlameFrame,
  navigateFlameTree,
  toFrameDetail,
  type LyraFlameNode,
} from './flame-graph-model.js';

const SAMPLE_TREE: LyraFlameNode = {
  id: 'root',
  name: 'main',
  value: 100,
  baselineValue: 80,
  category: 'app',
  detail: 'Entry point',
  children: [
    {
      id: 'parse',
      name: 'parseJson',
      value: 40,
      selfValue: 15,
      baselineValue: 40,
      category: 'io',
      children: [
        { id: 'lex', name: 'lexTokens', value: 25, baselineValue: 50, category: 'parser' },
      ],
    },
    {
      id: 'render',
      name: 'renderDom',
      value: 50,
      baselineValue: 0,
      category: 'ui',
      detail: 'Shadow paint',
      children: [
        { id: 'layout', name: 'computeLayout', value: 20, category: 'ui' },
        { id: 'paint', name: 'paintCanvas', value: 30, category: 'gpu' },
      ],
    },
  ],
};

describe('flame-graph-model', () => {
  it('keeps keyboard navigation on a visible row when a tiny zoom target rounds to zero width', () => {
    const tree = buildFlameTree({
      name: 'root', value: 1, children: [
        { name: 'large', value: 1 },
        { id: 'tiny', name: 'tiny', value: 1e-20 },
      ],
    }).tree!;
    const view = buildFlameZoomView(tree, 'tiny', '');
    for (const key of ['Home', 'End']) {
      expect(navigateFlameTree(tree, view, view.focusIndex, key, 'flame', false)).to.equal(tree.rootIndex);
    }
    expect(view.focusEnd).to.be.greaterThan(view.focusStart);
  });

  it('leaves rounded-to-zero frames out of navigation, search totals and the visible table', () => {
    const tree = buildFlameTree({
      name: 'root', value: 1, children: [
        { id: 'first', name: 'first', value: 0.5 },
        { id: 'tiny', name: 'tiny', value: 1e-20 },
        { id: 'last', name: 'last', value: 0.5 },
      ],
    }).tree!;
    const view = buildFlameZoomView(tree, undefined, 'tiny');
    const first = tree.byId.get('first')!;
    const tiny = tree.byId.get('tiny')!;
    const last = tree.byId.get('last')!;
    expect(tree.frames[tiny]!.start).to.equal(tree.frames[tiny]!.end);
    expect(hitTestFlameFrame(tree, view, 250, FLAME_ROW_PITCH + 5, 500, 'icicle', false)).to.equal(last);
    expect(navigateFlameTree(tree, view, first, 'ArrowRight', 'flame', false)).to.equal(last);
    expect(navigateFlameTree(tree, view, last, 'ArrowRight', 'flame', true)).to.equal(first);
    expect(view.matchCount).to.equal(0);
    expect(buildSummaryTableRows(tree, view).rows.map(({ id }) => id)).not.to.include('tiny');
  });

  it('reserves explicit IDs before generating defaults or resolving duplicates', () => {
    const tree = buildFlameTree({
      name: 'root', value: 3, children: [
        { name: 'first', id: 'frame-0', value: 1 },
        { name: 'second', id: 'frame-0', value: 1 },
        { name: 'third', id: 'frame-1', value: 1 },
      ],
    }).tree!;
    expect(tree.frames.map(frame => frame.id)).to.deep.equal(['frame-2', 'frame-0', 'frame-3', 'frame-1']);
  });

  it('normalizes mode values through flameGraphModeConverter', () => {
    expect(flameGraphModeConverter.normalize('flame')).to.equal('flame');
    expect(flameGraphModeConverter.normalize('icicle')).to.equal('icicle');
    expect(flameGraphModeConverter.normalize('invalid')).to.equal('flame');
    expect(flameGraphModeConverter.normalize(null)).to.equal('flame');
  });

  it('builds a canonical normalized tree with selfValue, deltas, and sorted rows', () => {
    const parsed = buildFlameTree(SAMPLE_TREE);
    expect(parsed.invalid).to.equal(false);
    expect(parsed.truncated).to.equal(false);
    expect(parsed.tree !== null).to.equal(true);

    const tree = parsed.tree!;
    expect(tree.frames.length).to.equal(6);
    expect(tree.totalValue).to.equal(100);
    expect(tree.maxDepth).to.equal(2);
    expect(tree.rows.length).to.equal(3);

    const root = tree.frames[tree.byId.get('root')!]!;
    expect(root.selfValue).to.equal(10);
    expect(root.delta).to.equal(0.25);
    expect(root.start).to.equal(0);
    expect(root.end).to.equal(1);
    expect(root.subtreeSize).to.equal(6);

    const parse = tree.frames[tree.byId.get('parse')!]!;
    expect(parse.selfValue).to.equal(15);
    expect(parse.delta).to.equal(0);

    const lex = tree.frames[tree.byId.get('lex')!]!;
    expect(lex.delta).to.equal(-0.5);

    const render = tree.frames[tree.byId.get('render')!]!;
    expect(render.delta).to.equal(1);

    const detail = toFrameDetail(root, tree.totalValue);
    expect(Object.isFrozen(detail)).to.equal(true);
    expect(detail.share).to.equal(1);
    expect(detail.category).to.equal('app');
    expect(detail.detail).to.equal('Entry point');

    const zeroShareDetail = toFrameDetail(root, 0);
    expect(zeroShareDetail.share).to.equal(0);

    const minimalNode = buildFlameTree({ id: 'm', name: 'minimal', value: 10 }).tree!.frames[0]!;
    const minimalDetail = toFrameDetail(minimalNode, 10);
    expect('baselineValue' in minimalDetail).to.equal(false);
    expect('category' in minimalDetail).to.equal(false);
    expect('detail' in minimalDetail).to.equal(false);
  });

  it('returns empty for null/undefined and handles hostile, cyclic, duplicate-id, and invalid inputs', () => {
    expect(buildFlameTree(undefined).tree).to.equal(null);
    expect(buildFlameTree(null).invalid).to.equal(false);

    const nonObject = buildFlameTree('not-a-node');
    expect(nonObject.tree).to.equal(null);
    expect(nonObject.invalid).to.equal(true);

    const { proxy: revokedProxy, revoke } = Proxy.revocable({ name: 'x', value: 10 }, {});
    revoke();
    const revokedResult = buildFlameTree(revokedProxy);
    expect(revokedResult.tree).to.equal(null);
    expect(revokedResult.invalid).to.equal(true);

    const throwingGetter: Record<string, unknown> = { name: 'boom', value: 10 };
    Object.defineProperty(throwingGetter, 'detail', {
      enumerable: true,
      get() {
        throw new Error('hostile getter');
      },
    });
    const getterResult = buildFlameTree(throwingGetter);
    expect(getterResult.tree).to.equal(null);
    expect(getterResult.invalid).to.equal(true);

    const cyclic: Record<string, unknown> = { id: 'cyc', name: 'cycleRoot', value: 50 };
    cyclic['children'] = [cyclic];
    const cyclicResult = buildFlameTree(cyclic);
    expect(cyclicResult.invalid).to.equal(true);
    expect(cyclicResult.tree !== null).to.equal(true);
    expect(cyclicResult.tree!.frames.length).to.equal(1);

    const nullProto = Object.create(null) as Record<string, unknown>;
    nullProto['__proto__'] = { polluted: true };
    nullProto['name'] = '   ';
    nullProto['id'] = 'frame-0';
    nullProto['value'] = 10;
    nullProto['baselineValue'] = -5;
    nullProto['selfValue'] = Number.NaN;
    nullProto['children'] = [
      { id: 'frame-0', name: '', value: 5 },
      { name: '', value: 3 },
      { name: 'zero', value: 0 },
      { name: 'neg', value: -1 },
      { name: 'badChildren', value: 10, children: 'oops' },
    ];
    const mixed = buildFlameTree(nullProto);
    expect(mixed.invalid).to.equal(true);
    expect(mixed.tree !== null).to.equal(true);
    expect(mixed.tree!.frames[0]!.name).to.equal('frame-0');
    expect(mixed.tree!.frames[1]!.id).to.equal('frame-1');
    expect(mixed.tree!.frames[1]!.name).to.equal('frame-0');
    expect(mixed.tree!.frames[2]!.id).to.equal('frame-2');
    expect(mixed.tree!.frames[2]!.name).to.equal('frame');
    expect(mixed.tree!.frames[0]!.value).to.equal(18);

    const zeroRoot = buildFlameTree({ name: 'empty', value: 0 });
    expect(zeroRoot.tree).to.equal(null);
    expect(zeroRoot.invalid).to.equal(false);

    const badChildArray = buildFlameTree({ name: 'root', value: 10, children: 42 });
    expect(badChildArray.invalid).to.equal(true);

    const throwingLenArray = new Proxy<unknown[]>([], {
      getOwnPropertyDescriptor() {
        throw new Error('length trap');
      },
    });
    const throwingLenResult = buildFlameTree({ name: 'root', value: 10, children: throwingLenArray });
    expect(throwingLenResult.invalid).to.equal(true);

    const sparse = new Array<unknown>(10_000_000);
    sparse[0] = { id: 'first', name: 'first', value: 10 };
    const sparseResult = buildFlameTree({ name: 'root', value: 20, children: sparse }, { maxFrames: 5 });
    expect(sparseResult.truncated).to.equal(true);
    expect(sparseResult.tree !== null).to.equal(true);
    expect(sparseResult.tree!.frames.length).to.equal(2);

    const getterElementArray: unknown[] = [];
    Object.defineProperty(getterElementArray, '0', {
      enumerable: true,
      get() {
        throw new Error('element getter');
      },
    });
    const getterElemResult = buildFlameTree({ name: 'root', value: 10, children: getterElementArray });
    expect(getterElemResult.invalid).to.equal(true);
    expect(getterElemResult.tree!.frames.length).to.equal(1);

    const depthTrunc = buildFlameTree(SAMPLE_TREE, { maxDepth: 1 });
    expect(depthTrunc.truncated).to.equal(true);
    expect(depthTrunc.tree!.maxDepth).to.equal(1);

    const frameTrunc = buildFlameTree(SAMPLE_TREE, { maxFrames: 2 });
    expect(frameTrunc.truncated).to.equal(true);
    expect(frameTrunc.tree!.frames.length).to.equal(2);
  });

  it('computes non-overlapping search match shares and disjoint intervals accurately', () => {
    const tree = buildFlameTree(SAMPLE_TREE).tree!;

    // Both render (50) and layout (20) have category 'ui'; matched share must be 50%, not 70%!
    const nestedView = buildFlameZoomView(tree, undefined, 'ui');
    expect(nestedView.matchCount).to.equal(2);
    expect(nestedView.matchedFraction).to.be.closeTo(0.5, 1e-6);
    expect(nestedView.matchedValue).to.be.closeTo(50, 1e-6);

    // Disjoint matches: parseJson (40) + paintCanvas (30) = 70%
    const disjointTree = buildFlameTree({
      id: 'r',
      name: 'root',
      value: 100,
      children: [
        { id: 'a', name: 'matchA', value: 30 },
        { id: 'b', name: 'other', value: 40 },
        { id: 'c', name: 'matchC', value: 20 },
      ],
    }).tree!;
    const disjointView = buildFlameZoomView(disjointTree, undefined, 'match');
    expect(disjointView.matchCount).to.equal(2);
    expect(disjointView.matchedFraction).to.be.closeTo(0.5, 1e-6);
    const elsewhere = buildFlameZoomView(disjointTree, 'b', 'match');
    expect([elsewhere.matchCount, elsewhere.matchedFraction, elsewhere.matches.size]).to.deep.equal([0, 0, 2]);

    // Adjacent touching siblings: a (30) + b (40) = 70%
    const adjacentTree = buildFlameTree({
      id: 'r',
      name: 'root',
      value: 100,
      children: [
        { id: 'a', name: 'adjA', value: 30 },
        { id: 'b', name: 'adjB', value: 40 },
        { id: 'c', name: 'other', value: 30 },
      ],
    }).tree!;
    const adjacentView = buildFlameZoomView(adjacentTree, undefined, 'adj');
    expect(adjacentView.matchCount).to.equal(2);
    expect(adjacentView.matchedFraction).to.be.closeTo(0.7, 1e-6);

    // Search by detail text when zoomed into render (50ms)
    const zoomedDetailView = buildFlameZoomView(tree, 'render', 'shadow paint');
    expect(zoomedDetailView.isZoomed).to.equal(true);
    expect(zoomedDetailView.matchedFraction).to.be.closeTo(1, 1e-6);

    // Unknown focusedId falls back to root
    const fallbackView = buildFlameZoomView(tree, 'non-existent', 'no-such-term');
    expect(fallbackView.isZoomed).to.equal(false);
    expect(fallbackView.matchCount).to.equal(0);
    expect(fallbackView.matchedFraction).to.equal(0);
  });

  it('computes LTR and RTL bounds, O(log N) binary-search hit testing, and mode row Y', () => {
    const tree = buildFlameTree(SAMPLE_TREE).tree!;
    const view = buildFlameZoomView(tree, undefined, '');

    expect(frameHorizontalBounds(tree.frames[0]!, view, 0, false)).to.equal(null);
    const parseFrame = tree.frames[tree.byId.get('parse')!]!;
    const ltrBounds = frameHorizontalBounds(parseFrame, view, 500, false)!;
    const rtlBounds = frameHorizontalBounds(parseFrame, view, 500, true)!;
    expect(ltrBounds.x).to.be.closeTo(0, 1e-6);
    expect(ltrBounds.w).to.be.closeTo(200, 1e-6);
    expect(rtlBounds.x).to.be.closeTo(300, 1e-6);
    expect(rtlBounds.w).to.be.closeTo(200, 1e-6);

    expect(frameRowY(0, 2, 'flame')).to.equal(2 * FLAME_ROW_PITCH);
    expect(frameRowY(0, 2, 'icicle')).to.equal(0);

    // Hit testing in icicle mode LTR
    const hitRootIcicle = hitTestFlameFrame(tree, view, 100, 5, 500, 'icicle', false);
    expect(hitRootIcicle).to.equal(0);
    const hitParseIcicle = hitTestFlameFrame(tree, view, 100, FLAME_ROW_PITCH + 5, 500, 'icicle', false);
    expect(hitParseIcicle).to.equal(tree.byId.get('parse'));
    const hitRenderIcicle = hitTestFlameFrame(tree, view, 350, FLAME_ROW_PITCH + 5, 500, 'icicle', false);
    expect(hitRenderIcicle).to.equal(tree.byId.get('render'));
    // Gap at x=480 on depth 1 (children sum 90 of 100) misses
    expect(hitTestFlameFrame(tree, view, 480, FLAME_ROW_PITCH + 5, 500, 'icicle', false)).to.equal(null);

    // Hit testing in flame mode RTL (parse is on physical right [300..500], render is [50..300])
    const hitParseFlameRtl = hitTestFlameFrame(tree, view, 420, FLAME_ROW_PITCH + 5, 500, 'flame', true);
    expect(hitParseFlameRtl).to.equal(tree.byId.get('parse'));
    const hitRenderFlameRtl = hitTestFlameFrame(tree, view, 150, FLAME_ROW_PITCH + 5, 500, 'flame', true);
    expect(hitRenderFlameRtl).to.equal(tree.byId.get('render'));

    // Hit testing across 3+ siblings exercises left-half binary search (`t < frame.start`)
    const threeSiblingsTree = buildFlameTree({
      id: 'r',
      name: 'root',
      value: 90,
      children: [
        { id: 'c0', name: 'first', value: 30 },
        { id: 'c1', name: 'second', value: 30 },
        { id: 'c2', name: 'third', value: 30 },
      ],
    }).tree!;
    const threeView = buildFlameZoomView(threeSiblingsTree, undefined, '');
    expect(hitTestFlameFrame(threeSiblingsTree, threeView, 10, FLAME_ROW_PITCH + 5, 300, 'icicle', false)).to.equal(
      threeSiblingsTree.byId.get('c0'),
    );

    // Zoomed ancestor row hit test
    const zoomed = buildFlameZoomView(tree, 'render', '');
    expect(frameHorizontalBounds(tree.frames[0]!, zoomed, 500, false)).to.deep.equal({ x: 0, w: 500 });
    expect(frameHorizontalBounds(parseFrame, zoomed, 500, false)).to.equal(null);
    const hitAncestor = hitTestFlameFrame(tree, zoomed, 100, 5, 500, 'icicle', false);
    expect(hitAncestor).to.equal(0);

    // Out of bounds / invalid coordinates
    expect(hitTestFlameFrame(tree, view, -1, 5, 500, 'icicle', false)).to.equal(null);
    expect(hitTestFlameFrame(tree, view, 501, 5, 500, 'icicle', false)).to.equal(null);
    expect(hitTestFlameFrame(tree, view, 10, -5, 500, 'icicle', false)).to.equal(null);
    expect(hitTestFlameFrame(tree, view, 10, 500, 500, 'icicle', false)).to.equal(null);
    expect(hitTestFlameFrame(tree, view, Number.NaN, 5, 500, 'icicle', false)).to.equal(null);
    expect(hitTestFlameFrame(tree, view, 10, 5, 0, 'icicle', false)).to.equal(null);
  });

  it('navigates the tree in flame/icicle and LTR/RTL modes and builds capped summary rows', () => {
    const tree = buildFlameTree(SAMPLE_TREE).tree!;
    const view = buildFlameZoomView(tree, undefined, 'paint');
    const rootIdx = tree.byId.get('root')!;
    const parseIdx = tree.byId.get('parse')!;
    const renderIdx = tree.byId.get('render')!;
    const lexIdx = tree.byId.get('lex')!;

    // Flame mode: ArrowUp goes deeper, ArrowDown goes shallower
    expect(navigateFlameTree(tree, view, rootIdx, 'ArrowUp', 'flame', false)).to.equal(parseIdx);
    expect(navigateFlameTree(tree, view, rootIdx, 'ArrowDown', 'flame', false)).to.equal(rootIdx);
    expect(navigateFlameTree(tree, view, parseIdx, 'ArrowDown', 'flame', false)).to.equal(rootIdx);
    expect(navigateFlameTree(tree, view, lexIdx, 'ArrowUp', 'flame', false)).to.equal(lexIdx);

    // Icicle mode: ArrowDown goes deeper, ArrowUp goes shallower
    expect(navigateFlameTree(tree, view, rootIdx, 'ArrowDown', 'icicle', false)).to.equal(parseIdx);
    expect(navigateFlameTree(tree, view, parseIdx, 'ArrowUp', 'icicle', false)).to.equal(rootIdx);

    // Horizontal arrows LTR vs RTL
    expect(navigateFlameTree(tree, view, parseIdx, 'ArrowRight', 'flame', false)).to.equal(renderIdx);
    expect(navigateFlameTree(tree, view, renderIdx, 'ArrowLeft', 'flame', false)).to.equal(parseIdx);
    expect(navigateFlameTree(tree, view, parseIdx, 'ArrowLeft', 'flame', true)).to.equal(renderIdx);
    expect(navigateFlameTree(tree, view, renderIdx, 'ArrowRight', 'flame', true)).to.equal(parseIdx);

    // Home / End and single-item row
    expect(navigateFlameTree(tree, view, renderIdx, 'Home', 'flame', false)).to.equal(parseIdx);
    expect(navigateFlameTree(tree, view, parseIdx, 'End', 'flame', false)).to.equal(renderIdx);
    expect(navigateFlameTree(tree, view, rootIdx, 'ArrowRight', 'flame', false)).to.equal(rootIdx);
    expect(navigateFlameTree(tree, view, rootIdx, 'Tab', 'flame', false)).to.equal(null);

    // Zoomed ancestor steps down into zoomed child and handles ancestor row navigation
    const zoomed = buildFlameZoomView(tree, 'render', '');
    expect(navigateFlameTree(tree, zoomed, rootIdx, 'ArrowUp', 'flame', false)).to.equal(renderIdx);
    expect(navigateFlameTree(tree, zoomed, rootIdx, 'ArrowLeft', 'flame', false)).to.equal(rootIdx);
    expect(navigateFlameTree(tree, zoomed, rootIdx, 'Home', 'flame', false)).to.equal(rootIdx);
    expect(navigateFlameTree(tree, zoomed, rootIdx, 'End', 'flame', false)).to.equal(rootIdx);
    // Out-of-range currentIndex falls back to focusIndex
    expect(navigateFlameTree(tree, zoomed, 999, 'ArrowUp', 'flame', false)).to.equal(tree.byId.get('layout'));

    // Frame shallower than focusDepth that is not an ancestor returns null bounds
    const zoomedDeep = buildFlameZoomView(tree, 'layout', '');
    expect(frameHorizontalBounds(tree.frames[parseIdx]!, zoomedDeep, 500, false)).to.equal(null);

    // Equal-value tie-breakers in buildSummaryTableRows (depth + index)
    const equalTree = buildFlameTree({
      id: 'eq-root',
      name: 'eqRoot',
      value: 50,
      children: [
        { id: 'eq-a', name: 'eqA', value: 25 },
        { id: 'eq-b', name: 'eqB', value: 25 },
      ],
    }).tree!;
    const eqSummary = buildSummaryTableRows(equalTree, buildFlameZoomView(equalTree, undefined, ''), 10);
    expect(eqSummary.rows.map((r) => r.id)).to.deep.equal(['eq-root', 'eq-a', 'eq-b']);

    // Summary table rows while zoomed skip ancestors and out-of-zoom siblings
    const zoomedSummary = buildSummaryTableRows(tree, zoomed, 10);
    expect(zoomedSummary.rows.map((r) => r.id)).to.deep.equal(['render', 'paint', 'layout']);

    // Summary table rows sorted descending and capped
    const summary = buildSummaryTableRows(tree, view, 3);
    expect(summary.totalVisible).to.equal(6);
    expect(summary.rows.length).to.equal(3);
    expect(summary.rows[0]!.id).to.equal('root');
    expect(summary.rows[1]!.id).to.equal('render');
    expect(summary.rows[2]!.id).to.equal('parse');

    // Hash determinism
    expect(hashFrameSeed('alpha')).to.equal(hashFrameSeed('alpha'));
    expect(hashFrameSeed('alpha')).to.not.equal(hashFrameSeed('beta'));
  });

  it('keeps child sums, self values, geometry spans, and differential deltas finite on extreme values', () => {
    const parsed = buildFlameTree({
      id: 'huge-root',
      name: 'hugeRoot',
      value: 1e308,
      baselineValue: 1e-300,
      children: [
        { id: 'c1', name: 'c1', value: 1e308, baselineValue: 1e-300 },
        { id: 'c2', name: 'c2', value: 1e308, baselineValue: 1e308 },
        { id: 'c3', name: 'c3', value: 1e308, baselineValue: 0 },
      ],
    });
    expect(parsed.tree !== null).to.equal(true);
    const tree = parsed.tree!;
    expect(Number.isFinite(tree.totalValue)).to.equal(true);
    expect(tree.frames.length).to.equal(4);
    for (const frame of tree.frames) {
      expect(Number.isFinite(frame.value)).to.equal(true);
      expect(Number.isFinite(frame.selfValue)).to.equal(true);
      expect(frame.selfValue).to.be.at.least(0);
      expect(Number.isFinite(frame.start)).to.equal(true);
      expect(Number.isFinite(frame.end)).to.equal(true);
      expect(frame.end).to.be.greaterThan(frame.start);
      if (frame.delta !== undefined) {
        expect(Number.isFinite(frame.delta)).to.equal(true);
      }
    }
    // All three equal-value overflowing children divide the parent span evenly instead of collapsing.
    const [c1, c2, c3] = [tree.frames[1]!, tree.frames[2]!, tree.frames[3]!];
    expect(c1.end - c1.start).to.be.closeTo(1 / 3, 1e-6);
    expect(c2.end - c2.start).to.be.closeTo(1 / 3, 1e-6);
    expect(c3.end - c3.start).to.be.closeTo(1 / 3, 1e-6);
    expect(c3.end).to.be.closeTo(1, 1e-6);
  });
});
