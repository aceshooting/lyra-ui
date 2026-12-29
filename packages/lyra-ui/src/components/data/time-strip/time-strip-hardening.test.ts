import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-time-strip.js';
import type { LyraTimeStrip, TimeStripPositionFormatter } from './time-strip.class.js';

const segments = [
  { start: 0, end: 3, kind: 'active', label: 'Early operation' },
  { start: 6, end: 12, kind: 'standby', label: 'Standby' },
  { start: 12, end: 15, kind: 'unknown', label: 'Unknown interval' },
];

function allParts(strip: LyraTimeStrip, name: string): HTMLElement[] {
  return Array.from(strip.shadowRoot!.querySelectorAll<HTMLElement>(`[part~="${name}"]`));
}

function visibleTooltip(strip: LyraTimeStrip): string | undefined {
  const tooltip = strip.shadowRoot!.querySelector<HTMLElement>('[role="tooltip"]');
  return tooltip?.getClientRects().length ? tooltip.textContent?.trim() : undefined;
}

function renderedText(strip: LyraTimeStrip): string[] {
  const nodes = [...strip.shadowRoot!.querySelectorAll<HTMLElement>('*')];
  return [
    strip.shadowRoot!.textContent ?? '',
    ...nodes.flatMap(node => [node.getAttribute('aria-label') ?? '', node.getAttribute('title') ?? '']),
  ];
}

describe('<lr-time-strip> hardening', () => {
  it('formats negative zero positions as zero everywhere and passes zero to the formatter', async () => {
    const strip = await fixture<LyraTimeStrip>(html`<lr-time-strip table="hidden" mark-label-placement="top" .min=${-0} max="10"
      .segments=${[{ start: -0, end: 5, kind: 'active', label: 'Run' }]} .ticks=${[{ value: -0 }]} .marks=${[{ value: -0 }]}
      .bands=${[{ start: -0, end: 2, label: 'Band' }]}></lr-time-strip>`);
    expect(renderedText(strip).filter(text => text.includes('-0'))).to.deep.equal([]);
    const received: number[] = [];
    const formatter: TimeStripPositionFormatter = (value) => { received.push(value); return ''; };
    strip.positionFormatter = formatter;
    await strip.updateComplete;
    expect(received.length).to.be.greaterThan(0);
    expect(received.some(value => Object.is(value, -0))).to.equal(false);
    expect(renderedText(strip).filter(text => text.includes('-0'))).to.deep.equal([]);
  });

  it('shows the keyboard-focused segment, not a stale hovered one, after arrow navigation', async () => {
    const strip = await fixture<LyraTimeStrip>(html`<lr-time-strip max="25" .segments=${segments}></lr-time-strip>`);
    const targets = allParts(strip, 'segment');
    try {
      await focusByKeyboard(targets[0]!);
      await hoverUntilMatched(targets[2]!, 'pointer reaches the third segment');
      await waitUntil(() => visibleTooltip(strip)?.includes('Unknown interval'), 'hover details open');
      await sendKeys({ press: 'ArrowRight' });
      await waitUntil(() => strip.shadowRoot?.activeElement === targets[1], 'arrow focuses the second segment');
      await waitUntil(() => visibleTooltip(strip)?.includes('Standby'), 'keyboard focus replaces hover details');
    } finally {
      await resetMouse();
    }
  });

  it('opens no hover details for a touch contact', async () => {
    const strip = await fixture<LyraTimeStrip>(html`<lr-time-strip max="25" .segments=${segments}></lr-time-strip>`);
    allParts(strip, 'segment')[0]!.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }));
    await strip.updateComplete;
    expect(visibleTooltip(strip)).to.equal(undefined);
    allParts(strip, 'segment')[0]!.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    await strip.updateComplete;
    expect(visibleTooltip(strip)).to.contain('Early operation');
  });
});

it('says when an input limit left entries out, with and without intervals', async () => {
  const strip = await fixture<LyraTimeStrip>(html`<lr-time-strip max="25" .segments=${segments}></lr-time-strip>`);
  const notice = async () => {
    await strip.updateComplete;
    return allParts(strip, 'limit')[0]?.textContent;
  };
  expect(await notice()).to.equal(undefined);
  expectDevWarning('lyra-collection-truncated:lr-time-strip:kinds');
  strip.kinds = Array.from({ length: 10_001 }, () => ({ kind: 'active' }));
  expect(await notice()).to.contain('Some chart data was omitted');
  strip.segments = [];
  expect(await notice()).to.contain('Some chart data was omitted');
  strip.kinds = [];
  expect(await notice()).to.equal(undefined);
});
