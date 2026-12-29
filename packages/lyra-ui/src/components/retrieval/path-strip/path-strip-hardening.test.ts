import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-path-strip.js';
import type { LyraPathStrip } from '../../lr-path-strip.js';
import type { LyraPathElement } from './path-strip.class.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';

const node = (id: string): LyraPathElement => ({ kind: 'node', node: { id, label: id.toUpperCase() } });

describe('lr-path-strip hardening', () => {
  it('keeps focus through clearing and repopulating the path', async () => {
    const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${[node('a')]}></lr-path-strip>`);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[part="node"]')!);
    el.path = [];
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'base', 'the empty base takes focus');
    el.path = [node('b')];
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'node', 'the repopulated node takes focus');
  });

  it('counts entries lost at the collection boundary in the disclosed total', async () => {
    expectDevWarning(collectionTruncationWarningKey('lr-path-strip', 'path'));
    const path = Array.from({ length: 10_005 }, (_, index) => ({ kind: 'node', node: { id: `n${index}` } }) as LyraPathElement);
    const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${path}></lr-path-strip>`);
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal('Showing 200 of 10,005 graph items.');
  });

  it('forwards strings overrides to its scroller', async () => {
    const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${[node('a')]}></lr-path-strip>`);
    el.strings = { noData: 'Keine Daten' };
    await el.updateComplete;
    const scroller = el.shadowRoot!.querySelector('lr-scroller') as HTMLElement & { strings: Record<string, unknown> };
    expect(scroller.strings['noData']).to.equal('Keine Daten');
  });

  it('moves focus once when arrow keys arrive faster than updates', async () => {
    const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${[node('a'), node('b'), node('c')]}></lr-path-strip>`);
    const nodes = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="node"]')];
    await focusByKeyboard(nodes[0]!);
    const press = () => nodes[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    const focused: (string | null)[] = [];
    el.shadowRoot!.addEventListener('focusin', event => focused.push((event.target as Element).textContent!.trim()));
    press();
    press();
    await waitUntil(() => el.shadowRoot!.activeElement === nodes[2], 'the last target takes focus');
    expect(focused).to.deep.equal(['C']);
  });
});

it('opens nothing from an empty path', async () => {
  const el = await fixture<LyraPathStrip>(html`<lr-path-strip></lr-path-strip>`);
  let prevented = false;
  el.shadowRoot!.querySelector('[part="base"]')!.addEventListener('keydown', (event) => { queueMicrotask(() => { prevented ||= event.defaultPrevented; }); });
  for (const key of ['Enter', 'ArrowRight', 'End']) {
    el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  }
  await Promise.resolve();
  expect(prevented).to.equal(false);
});

it('contains lr-scroll from its composed scroller so it does not leak onto the host', async () => {
  const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${[node('a'), node('b')]}></lr-path-strip>`);
  const scroller = el.shadowRoot!.querySelector('lr-scroller')!;
  let leaked = 0;
  el.addEventListener('lr-scroll', () => { leaked += 1; });
  scroller.dispatchEvent(new CustomEvent('lr-scroll', { detail: { atStart: true, atEnd: true }, bubbles: true, composed: true }));
  expect(leaked).to.equal(0);
});

it('discloses a valid entry dropped behind an entirely invalid prefix', async () => {
  expectDevWarning(collectionTruncationWarningKey('lr-path-strip', 'path'));
  const path = [
    ...Array.from({ length: 10_000 }, () => ({ kind: 'edge', relation: ' ' }) as LyraPathElement),
    { kind: 'node', node: { id: 'tail' } } as LyraPathElement,
  ];
  const el = await fixture<LyraPathStrip>(html`<lr-path-strip .path=${path}></lr-path-strip>`);
  const limit = () => el.shadowRoot!.querySelector('[part="limit"]')?.textContent;
  expect(limit()).to.equal('Showing 0 of 1 graph items.');
  el.path = [];
  await el.updateComplete;
  expect(limit()).to.equal(undefined);
});

it('creates no number format for an empty strip', async () => {
  const { NumberFormat } = Intl;
  let created = 0;
  Intl.NumberFormat = new Proxy(NumberFormat, {
    construct(target, args: ConstructorParameters<typeof NumberFormat>) { created += 1; return new target(...args); },
  });
  try {
    // A locale no other test uses, since formats are kept per locale.
    const el = await fixture<LyraPathStrip>(html`<lr-path-strip lang="en-u-nu-thai"></lr-path-strip>`);
    expect(created).to.equal(0);
    el.path = [node('a')];
    await el.updateComplete;
    expect(created).to.be.greaterThan(0);
  } finally {
    Intl.NumberFormat = NumberFormat;
  }
});
