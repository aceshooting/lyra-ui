import { elementUpdated, expect, fixture, html } from '@open-wc/testing';
import '../../lr-split-panel.js';
import type { LyraSplitPanel, LyraSplitPanelSnapFunction } from '../../lr-split-panel.js';
// Registers the real shipped `ar` catalog's `layout` slice so the `lang="ar-EG"` tests below
// can render without tripping the dev-mode locale-fallback warning that strict-console platform
// lanes treat as fatal (each overrides only one of the two keys the component resolves).
import '../../../translations/ar/layout.js';
import { divider, pointer } from '../../../../test/split-panel-fixtures.js';

it('snaps pointer dragging to fixed, repeated, and functional snap points', async () => {
  const element = (await fixture(html`
    <lr-split-panel
      snap="25% repeat(100px)"
      snap-threshold="12"
      style="inline-size: 400px; block-size: 100px"
    ></lr-split-panel>
  `)) as LyraSplitPanel;

  pointer(divider(element), 'pointerdown', 7, 200);
  pointer(window, 'pointermove', 7, 294);
  await elementUpdated(element);
  expect(element.positionInPixels).to.be.closeTo(300, 1);
  pointer(window, 'pointerup', 7, 294);

  let functionOptions: { pos: number; size: number; snapThreshold: number } | undefined;
  const snap: LyraSplitPanelSnapFunction = (options) => {
    functionOptions = options;
    return options.pos < 220 ? 180 : options.pos;
  };
  element.snap = snap;
  element.snapThreshold = 7;
  element.positionInPixels = 200;
  await elementUpdated(element);
  pointer(divider(element), 'pointerdown', 8, 200);
  pointer(window, 'pointermove', 8, 210);
  await elementUpdated(element);
  expect(element.positionInPixels).to.be.closeTo(180, 1);
  expect(functionOptions).to.deep.include({ size: 400, snapThreshold: 7 });
  pointer(window, 'pointerup', 8, 210);

  element.snap = '300px';
  element.snapThreshold = 5;
  element.positionInPixels = 200;
  await elementUpdated(element);
  pointer(divider(element), 'pointerdown', 14, 200);
  pointer(window, 'pointermove', 14, 294);
  await elementUpdated(element);
  expect(element.positionInPixels).to.be.closeTo(294, 1);
  pointer(window, 'pointerup', 14, 294);

  element.snap = '';
  element.positionInPixels = 200;
  await elementUpdated(element);
  pointer(divider(element), 'pointerdown', 13, 200);
  pointer(window, 'pointermove', 13, 294);
  await elementUpdated(element);
  expect(element.positionInPixels).to.be.closeTo(294, 1);
  pointer(window, 'pointerup', 13, 294);
});

it('bounds snap source scanning before a valid million-character tail can affect layout', () => {
  const element = document.createElement('lr-split-panel') as LyraSplitPanel;
  const withSnapNormalizer = element as unknown as {
    applySnap(position: number, size: number): number;
  };
  element.snap = `${'x'.repeat(1_000_000)} 50%`;
  element.snapThreshold = 400;

  expect(withSnapNormalizer.applySnap(210, 400)).to.equal(210);
});

it('enforces the exact snap-source boundary', () => {
  const element = document.createElement('lr-split-panel') as LyraSplitPanel;
  const withSnapNormalizer = element as unknown as {
    applySnap(position: number, size: number): number;
  };
  element.snapThreshold = 400;

  element.snap = `${'x'.repeat(16_381)}50%`;
  expect(withSnapNormalizer.applySnap(210, 400)).to.equal(200);

  element.snap = `${'x'.repeat(16_382)}50%`;
  expect(withSnapNormalizer.applySnap(210, 400)).to.equal(210);
});

it('does not delegate a malformed numeric prefix to a bulk backtracking matcher', () => {
  const element = document.createElement('lr-split-panel') as LyraSplitPanel;
  const withSnapNormalizer = element as unknown as {
    readonly normalizedSnapTokens: readonly unknown[];
  };
  const source = '9'.repeat(16_384);
  const originalMatch = String.prototype.match;
  const originalExec = RegExp.prototype.exec;
  let bulkMatchCalls = 0;
  let bulkExecCalls = 0;
  try {
    String.prototype.match = function (this: string, expression: RegExp): RegExpMatchArray | null {
      if (String(this) === source) bulkMatchCalls += 1;
      return originalMatch.call(this, expression);
    };
    RegExp.prototype.exec = function (this: RegExp, value: string): RegExpExecArray | null {
      if (value === source) bulkExecCalls += 1;
      return originalExec.call(this, value);
    };
    element.snap = source;
    expect(withSnapNormalizer.normalizedSnapTokens).to.have.lengthOf(0);
  } finally {
    String.prototype.match = originalMatch;
    RegExp.prototype.exec = originalExec;
  }

  expect(bulkMatchCalls).to.equal(0);
  expect(bulkExecCalls).to.equal(0);
});

it('caps and caches the normalized snap-token projection', () => {
  const element = document.createElement('lr-split-panel') as LyraSplitPanel;
  const withSnapNormalizer = element as unknown as {
    readonly normalizedSnapTokens: readonly unknown[];
    applySnap(position: number, size: number): number;
  };
  element.snap = Array.from({ length: 300 }, (_, index) => `${index + 1}px`).join(' ');
  element.snapThreshold = 400;

  const first = withSnapNormalizer.normalizedSnapTokens;
  const second = withSnapNormalizer.normalizedSnapTokens;
  expect(first).to.have.lengthOf(256);
  expect(second).to.equal(first);
  expect(withSnapNormalizer.applySnap(300, 400)).to.equal(256);

  element.snap = '25% 50% 75%';
  expect(withSnapNormalizer.normalizedSnapTokens).to.not.equal(first);
});

it('normalizes decimal snap lengths and salvages a malformed repeat wrapper once', () => {
  const element = document.createElement('lr-split-panel') as LyraSplitPanel;
  const withSnapNormalizer = element as unknown as {
    readonly normalizedSnapTokens: ReadonlyArray<{
      repeated: boolean;
      value: number;
      unit: 'px' | '%';
    }>;
  };

  element.snap = '12.5px .25% repeat(.5px) repeat(7.5px';
  expect(withSnapNormalizer.normalizedSnapTokens).to.deep.equal([
    { repeated: false, value: 12.5, unit: 'px' },
    { repeated: false, value: 0.25, unit: '%' },
    { repeated: true, value: 0.5, unit: 'px' },
    { repeated: false, value: 7.5, unit: 'px' },
  ]);
});

it('recovers the pre-snap position when a custom snap function throws', async () => {
  const element = (await fixture(html`
    <lr-split-panel style="inline-size: 400px; block-size: 100px"></lr-split-panel>
  `)) as LyraSplitPanel;
  element.snap = () => {
    throw new Error('boom');
  };
  await elementUpdated(element);

  pointer(divider(element), 'pointerdown', 41, 200);
  pointer(window, 'pointermove', 41, 260);
  await elementUpdated(element);
  expect(element.positionInPixels).to.be.closeTo(260, 1);
  pointer(window, 'pointerup', 41, 260);
});

it('rejects a snap length that does not match the px/percent grammar', () => {
  const element = document.createElement('lr-split-panel') as LyraSplitPanel;
  const withPrivates = element as unknown as {
    readonly normalizedSnapTokens: readonly unknown[];
  };
  element.snap = 'bogus';
  expect(withPrivates.normalizedSnapTokens).to.have.lengthOf(0);
});

it('rejects a snap token whose numeric value overflows instead of treating it as zero', () => {
  const element = document.createElement('lr-split-panel') as LyraSplitPanel;
  const withPrivates = element as unknown as {
    readonly normalizedSnapTokens: readonly unknown[];
    applySnap(position: number, size: number): number;
  };
  const overflow = `${'9'.repeat(400)}px`;
  element.snap = overflow;
  element.snapThreshold = 400;
  expect(withPrivates.normalizedSnapTokens).to.have.lengthOf(0);
  expect(withPrivates.applySnap(210, 400)).to.equal(210);
});

it('discards repeat() snap candidates that land outside the resizable range', async () => {
  const element = (await fixture(html`
    <lr-split-panel
      snap="repeat(150px)"
      snap-threshold="200"
      style="inline-size: 400px; block-size: 100px"
    ></lr-split-panel>
  `)) as LyraSplitPanel;

  pointer(divider(element), 'pointerdown', 43, 200);
  pointer(window, 'pointermove', 43, 380);
  await elementUpdated(element);
  expect(element.positionInPixels).to.be.closeTo(300, 1);
  pointer(window, 'pointerup', 43, 380);
});
