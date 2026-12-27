import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { expectLimitNoteStyle } from '../../../../test/limit-note.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-grounding-summary.js';
import type { LyraGroundingSummary } from '../../lr-grounding-summary.js';
import type { Citation, GroundingAssessment } from '../../../ai/types.js';

type Updatable = HTMLElement & { updateComplete: Promise<unknown> };

const ASSESSMENT: GroundingAssessment = {
  supportedClaims: 1,
  unsupportedClaims: 0,
  coverage: 0.9,
  confidence: 0.6,
  warnings: ['One warning'],
  claims: [{ id: 'claim-1', text: 'A claim', status: 'supported', citationIds: ['cite-1'] }],
};

const CITATIONS: Citation[] = [
  { id: 'cite-1', sourceId: 'doc-1' },
  { id: 'cite-2', sourceId: 'doc-2' },
  { id: 'cite-3', sourceId: 'doc-3' },
];

const badges = (el: LyraGroundingSummary): Updatable[] =>
  Array.from(el.shadowRoot!.querySelectorAll<Updatable>('[part="evidence-list"] lr-citation-badge'));
const badgeButton = (badge: Updatable): HTMLElement =>
  badge.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
/** Where focus sits, as a string so a failing assertion never carries a node. */
const focused = (el: LyraGroundingSummary): string => {
  const holder = el.shadowRoot!.activeElement;
  if (!holder) return 'none';
  if (holder.localName === 'lr-citation-badge') {
    return `badge@${badges(el).indexOf(holder as Updatable)}`;
  }
  return holder.getAttribute('part') ?? holder.localName;
};

describe('lr-grounding-summary hardening', () => {
  it('renders default tones for a revoked-proxy or throwing thresholds object', async () => {
    const { proxy, revoke } = Proxy.revocable({ high: 0.95, medium: 0.7 }, {});
    revoke();
    // Assigned directly: the static test html tag itself reads each bound value.
    const el = await fixture<LyraGroundingSummary>(html`<lr-grounding-summary
      .assessment=${ASSESSMENT}></lr-grounding-summary>`);
    el.thresholds = proxy as { high: number; medium: number };
    await el.updateComplete;
    const variants = (): (string | null)[] =>
      Array.from(el.shadowRoot!.querySelectorAll('[part="stats"] lr-stat'), (stat) => stat.getAttribute('variant'));
    expect(variants()).to.deep.equal(['success', 'neutral', 'success', 'warning']);
    el.thresholds = Object.defineProperty({ medium: 0.95 }, 'high', {
      get(): number { throw new Error('hostile'); },
    }) as { high: number; medium: number };
    await el.updateComplete;
    // `high` falls back to 0.8 and the inverted pair is reordered to 0.95 / 0.8.
    expect(variants()).to.deep.equal(['success', 'neutral', 'warning', 'danger']);
  });

  it('forwards .strings to the composed citation badges and claim evidence', async () => {
    const el = await fixture<LyraGroundingSummary>(html`<lr-grounding-summary
      .assessment=${ASSESSMENT} .citations=${CITATIONS}
      .strings=${{ citation: 'Quelle {index}', claimEvidenceLabel: 'Belege' }}></lr-grounding-summary>`);
    const badge = badges(el)[1]!;
    await badge.updateComplete;
    expect(badgeButton(badge).getAttribute('aria-label')).to.equal('Quelle 2');
    const claims = el.shadowRoot!.querySelector<Updatable>('lr-claim-evidence')!;
    await claims.updateComplete;
    expect(claims.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Belege');
  });

  it('caps rendered warnings at 500 with a localized notice and the full count', async () => {
    const warnings = Array.from({ length: 501 }, (_, index) => `Warning ${index}`);
    const el = await fixture<LyraGroundingSummary>(html`<lr-grounding-summary
      .assessment=${{ ...ASSESSMENT, warnings }}></lr-grounding-summary>`);
    expect(el.shadowRoot!.querySelectorAll('[part="warning"]').length).to.equal(500);
    expect(el.shadowRoot!.querySelector('[part="warnings-count"]')!.textContent).to.equal('501');
    const limit = el.shadowRoot!.querySelector('[part="warnings-limit"]');
    expect(limit?.textContent).to.equal('Only the first 500 warnings are shown.');
    expect(limit?.getAttribute('role')).to.equal('note');

    el.assessment = { ...ASSESSMENT, warnings: warnings.slice(0, 500) };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="warnings-limit"]').length).to.equal(0);
  });

  it('localizes the warnings limit through .strings', async () => {
    const warnings = Array.from({ length: 501 }, (_, index) => `Warning ${index}`);
    const el = await fixture<LyraGroundingSummary>(html`<lr-grounding-summary
      .assessment=${{ ...ASSESSMENT, warnings }}
      .strings=${{ groundingSummaryWarningsLimit: 'Erste {count}' }}></lr-grounding-summary>`);
    expect(el.shadowRoot!.querySelector('[part="warnings-limit"]')?.textContent).to.equal('Erste 500');
  });

  it('moves focus from a removed citation badge to the nearest badge, then the group', async () => {
    const el = await fixture<LyraGroundingSummary>(html`<lr-grounding-summary
      .assessment=${ASSESSMENT} .citations=${CITATIONS} without-claims></lr-grounding-summary>`);
    await Promise.all(badges(el).map((badge) => badge.updateComplete));
    await focusByKeyboard(badgeButton(badges(el)[2]!));
    expect(focused(el)).to.equal('badge@2');

    el.citations = CITATIONS.slice(0, 2);
    await waitUntil(() => focused(el) === 'badge@1', `focus repaired to badge@1, got ${focused(el)}`);

    el.assessment = null;
    await waitUntil(() => focused(el) === 'base', `focus repaired to base, got ${focused(el)}`);
  });

  it('moves focus out of claims detail hidden by without-claims', async () => {
    const el = await fixture<LyraGroundingSummary>(html`<lr-grounding-summary
      .assessment=${ASSESSMENT} .citations=${CITATIONS}></lr-grounding-summary>`);
    const claims = el.shadowRoot!.querySelector<Updatable>('lr-claim-evidence')!;
    await claims.updateComplete;
    await Promise.all(badges(el).map((badge) => badge.updateComplete));
    await focusByKeyboard(claims.shadowRoot!.querySelector<HTMLButtonElement>('button')!);
    expect(focused(el)).to.equal('claims');

    el.withoutClaims = true;
    await waitUntil(() => focused(el) === 'badge@0', `focus repaired to badge@0, got ${focused(el)}`);
  });

  it('leaves focus that moved outside the summary alone', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-grounding-summary
      .assessment=${ASSESSMENT} .citations=${CITATIONS}></lr-grounding-summary><button id="outside">Outside</button></div>`);
    const el = wrapper.querySelector<LyraGroundingSummary>('lr-grounding-summary')!;
    await Promise.all(badges(el).map((badge) => badge.updateComplete));
    await focusByKeyboard(badgeButton(badges(el)[0]!));
    await focusByKeyboard(wrapper.querySelector<HTMLButtonElement>('#outside')!);
    el.citations = [];
    await el.updateComplete;
    await el.updateComplete;
    expect(document.activeElement?.id).to.equal('outside');
  });

  it('keeps one tab stop on the citation that has focus', async () => {
    const el = await fixture<LyraGroundingSummary>(html`<lr-grounding-summary
      .assessment=${ASSESSMENT} .citations=${CITATIONS}></lr-grounding-summary>`);
    await Promise.all(badges(el).map((badge) => badge.updateComplete));
    const stops = (): number[] => badges(el).flatMap((badge, index) => badgeButton(badge).tabIndex === 0 ? [index] : []);
    for (const index of [0, 2, 1]) {
      badgeButton(badges(el)[index]!).focus();
      await waitUntil(() => stops().join() === String(index), `badge ${index} is the tab stop`);
      badges(el)[index]!.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
      await el.updateComplete;
      expect(stops()).to.deep.equal([index]);
    }
  });

  it('gives the warning limit notice its own full-width row', async () => {
    const el = await fixture<LyraGroundingSummary>(html`<lr-grounding-summary without-claims style="inline-size: 600px"
      .assessment=${{ supportedClaims: 1, unsupportedClaims: 0, coverage: 1, warnings: Array.from({ length: 501 }, (_, index) => `W${index}`) }}></lr-grounding-summary>`);
    const part = (name: string) => el.shadowRoot!.querySelector(`[part="${name}"]`)!;
    expectLimitNoteStyle(part('warnings-limit'));
    const heading = part('warnings-heading').getBoundingClientRect(), count = part('warnings-count').getBoundingClientRect();
    const list = part('warnings-list').getBoundingClientRect(), note = part('warnings-limit').getBoundingClientRect();
    expect(count.left - heading.right, 'the count stays beside its heading').to.be.below(20);
    expect(heading.width).to.be.below(200);
    expect(note.width, 'the note spans the list row apart from its own margins').to.be.above(list.width * 0.9);
  });
});

it('shows every citation quote of the claim activated last', async () => {
  const citations: Citation[] = Array.from({ length: 21 }, (_, index) => ({ id: `c${index}`, quote: `Quote ${index}` }));
  const citationIds = citations.map(({ id }) => id);
  const el = await fixture<LyraGroundingSummary>(html`<lr-grounding-summary .citations=${citations}
    .assessment=${{ supportedClaims: 2, unsupportedClaims: 0, coverage: 1, warnings: [], claims: ['a', 'b'].map((id) => ({ id, text: id, status: 'supported' as const, citationIds })) }}
  ></lr-grounding-summary>`);
  const claims = el.shadowRoot!.querySelector('lr-claim-evidence')!;
  await claims.updateComplete;
  const quotes = () => [...claims.shadowRoot!.querySelectorAll('[part="evidence"]')].map((evidence) => evidence.querySelectorAll('q').length);
  const triggers = [...claims.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="claim-trigger"]')];
  expect(quotes()).to.deep.equal([20, 20]);
  for (const [index, shown] of [[0, [21, 20]], [1, [20, 21]]] as const) {
    const selected = oneEvent(el, 'lr-claim-select');
    triggers[index]!.click();
    expect((await selected).detail.claim.id).to.equal(index ? 'b' : 'a');
    await el.updateComplete;
    await claims.updateComplete;
    expect(quotes()).to.deep.equal(shown);
    expect(triggers.map((trigger) => trigger.getAttribute('aria-pressed'))).to.deep.equal(index ? ['false', 'true'] : ['true', 'false']);
  }
});

it('forgets the selected claim after hiding, replacing or disconnecting, but keeps it through a reorder and a longer text', async () => {
  const citations: Citation[] = Array.from({ length: 21 }, (_, index) => ({ id: `c${index}`, quote: `Quote ${index}` }));
  const assess = (...ids: string[]) => ({
    supportedClaims: ids.length, unsupportedClaims: 0, coverage: 1, warnings: [],
    claims: ids.map((id) => ({ id, text: id, status: 'supported' as const, citationIds: citations.map((citation) => citation.id) })),
  });
  const el = await fixture<LyraGroundingSummary>(html`<lr-grounding-summary .citations=${citations} .assessment=${assess('a', 'b')}></lr-grounding-summary>`);
  const pressed = async () => {
    await el.updateComplete;
    const claims = el.shadowRoot!.querySelector('lr-claim-evidence');
    await claims?.updateComplete;
    return [...(claims?.shadowRoot!.querySelectorAll('[part="claim-trigger"]') ?? [])].map((trigger) => trigger.getAttribute('aria-pressed'));
  };
  const select = async () => {
    await pressed();
    const claims = el.shadowRoot!.querySelector('lr-claim-evidence')!;
    if (claims.selectedClaimId !== 'a') claims.shadowRoot!.querySelector<HTMLButtonElement>('[part="claim-trigger"]')!.click();
    expect((await pressed())[0]).to.equal('true');
  };

  await select();
  el.assessment = assess('b', 'a');
  expect(await pressed(), 'the same claim in new data').to.deep.equal(['false', 'true']);
  for (const hide of [
    () => { el.assessment = null; },
    () => { el.assessment = assess('x'); },
    () => { el.withoutClaims = true; },
  ]) {
    hide();
    el.withoutClaims = false;
    el.assessment = assess('a', 'b');
    expect(await pressed(), 'restored before the next render').to.deep.equal(['false', 'false']);
    await select();
  }
  const grown = assess('a', 'b');
  grown.claims[0]!.text = 'a claim whose text grows while it streams';
  el.assessment = grown;
  expect(await pressed(), 'the same ID with a longer text').to.deep.equal(['true', 'false']);
  const parent = el.parentElement!;
  el.remove();
  await Promise.resolve();
  parent.append(el);
  expect(await pressed(), 'after reconnect').to.deep.equal(['false', 'false']);

  for (const [label, hide] of [
    ['cleared', () => { el.assessment = null; }],
    ['replaced', () => { el.assessment = assess('x', 'y'); }],
    ['hidden', () => { el.withoutClaims = true; }],
  ] as const) {
    el.assessment = assess('a', 'b');
    await select();
    hide();
    await pressed();
    el.withoutClaims = false;
    el.assessment = assess('a', 'c');
    expect(await pressed(), label).to.deep.equal(['false', 'false']);
  }

  // The old button can still dispatch a click until the next render.
  const stale = el.shadowRoot!.querySelector('lr-claim-evidence')!.shadowRoot!.querySelector<HTMLButtonElement>('[part="claim-trigger"]')!;
  el.assessment = null;
  stale.click();
  await pressed();
  el.assessment = assess('a', 'b');
  expect(await pressed(), 'a click from the cleared assessment').to.deep.equal(['false', 'false']);

  // A listener that replaces the data during the event leaves nothing selected.
  el.addEventListener('lr-claim-select', () => { el.assessment = assess('x'); }, { once: true });
  el.shadowRoot!.querySelector('lr-claim-evidence')!.shadowRoot!.querySelector<HTMLButtonElement>('[part="claim-trigger"]')!.click();
  await pressed();
  el.assessment = assess('a', 'b');
  expect(await pressed(), 'replaced by a listener').to.deep.equal(['false', 'false']);
});

it('forgets the selected claim after it moves past the 500 shown claims', async () => {
  const citations: Citation[] = Array.from({ length: 21 }, (_, index) => ({ id: `c${index}`, quote: `Quote ${index}` }));
  const allCitationIds = citations.map((citation) => citation.id);
  const makeClaim = (id: string, citationIds: readonly string[]) => ({
    id,
    text: id,
    status: 'supported' as const,
    citationIds: [...citationIds],
  });
  const el = await fixture<LyraGroundingSummary>(html`<lr-grounding-summary
    .citations=${citations}
    .assessment=${{
      supportedClaims: 2,
      unsupportedClaims: 0,
      coverage: 1,
      warnings: [],
      claims: [makeClaim('a', allCitationIds), makeClaim('b', allCitationIds)],
    }}
  ></lr-grounding-summary>`);
  const pressed = async () => {
    await el.updateComplete;
    const claims = el.shadowRoot!.querySelector('lr-claim-evidence');
    await claims?.updateComplete;
    return [...(claims?.shadowRoot!.querySelectorAll('[part="claim-trigger"]') ?? [])].map((trigger) => trigger.getAttribute('aria-pressed'));
  };

  await pressed();
  el.shadowRoot!.querySelector('lr-claim-evidence')!.shadowRoot!.querySelector<HTMLButtonElement>('[part="claim-trigger"]')!.click();
  expect((await pressed())[0]).to.equal('true');

  // 500 filler claims push 'a' to index 500 (past MAX_RENDERED_CLAIMS); filler quotes are unrelated to the claim cap.
  const filler = Array.from({ length: 500 }, (_, index) => makeClaim(`other-${index}`, []));
  el.assessment = {
    supportedClaims: 501,
    unsupportedClaims: 0,
    coverage: 1,
    warnings: [],
    claims: [...filler, makeClaim('a', allCitationIds)],
  };
  await pressed();

  el.assessment = {
    supportedClaims: 2,
    unsupportedClaims: 0,
    coverage: 1,
    warnings: [],
    claims: [makeClaim('a', allCitationIds), makeClaim('c', allCitationIds)],
  };
  expect(await pressed(), 'past the shown claims').to.deep.equal(['false', 'false']);
});
