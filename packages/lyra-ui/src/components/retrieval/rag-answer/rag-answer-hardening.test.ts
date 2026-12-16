import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-rag-answer.js';
import '../../lr-source-card.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { expectLimitNoteStyle } from '../../../../test/limit-note.js';
import type { LyraRagAnswer } from './rag-answer.class.js';
import type { LyraSourceCard } from '../source-card/source-card.class.js';
import type { Citation, DocumentRef, GroundingAssessment } from '../../../ai/types.js';

describe('lr-rag-answer hardening', () => {
  it('lets a consumer-slotted source card lr-toggle reach listeners on the host', async () => {
    const el = await fixture<LyraRagAnswer>(html`<lr-rag-answer answer="x"
      ><lr-source-card slot="sources" source-id="s1" heading="Guide"><span slot="full">Full text</span></lr-source-card
    ></lr-rag-answer>`);
    const card = el.querySelector<LyraSourceCard>('lr-source-card')!;
    await card.updateComplete;
    const toggles: unknown[] = [];
    el.addEventListener('lr-toggle', (event) => toggles.push((event as CustomEvent).detail));
    card.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!.click();
    expect(toggles).to.deep.equal([{ expanded: true, itemId: 's1' }]);
  });

  it('keeps the generated source list header toggle inside', async () => {
    const el = await fixture<LyraRagAnswer>(html`<lr-rag-answer answer="x" .sources=${[{ id: 'd1', name: 'guide.md' }]}></lr-rag-answer>`);
    let leaked = 0;
    el.addEventListener('lr-toggle', () => (leaked += 1));
    const list = el.shadowRoot!.querySelector('lr-source-list') as HTMLElement & { updateComplete: Promise<boolean> };
    await list.updateComplete;
    list.shadowRoot!.querySelector<HTMLButtonElement>('[part="header"]')!.click();
    expect(leaked).to.equal(0);
  });

  it('treats an assessment with none of its documented fields as no assessment', async () => {
    const el = await fixture<LyraRagAnswer>(html`<lr-rag-answer answer="x"></lr-rag-answer>`);
    el.assessment = {} as GroundingAssessment;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="grounding"]') === null).to.equal(true);
    el.assessment = { supportedClaims: 1, unsupportedClaims: 0, coverage: 1 };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="grounding"]') === null).to.equal(false);
  });

  it('renders a source mimeType only when it is text', async () => {
    const sources = [
      { id: 'a', name: 'A', mimeType: { kind: 'object' } },
      { id: 'b', name: 'B', mimeType: 'text/markdown' },
    ] as unknown as DocumentRef[];
    const el = await fixture<LyraRagAnswer>(html`<lr-rag-answer answer="x" .sources=${sources}></lr-rag-answer>`);
    const excerpts = [...el.shadowRoot!.querySelectorAll('lr-source-card [slot="excerpt"]')].map((node) => node.textContent);
    expect(excerpts).to.deep.equal(['text/markdown']);
  });

  it('caps answer citations and data-driven sources at 500 rows with localized notices', async () => {
    const citations: Citation[] = Array.from({ length: 501 }, (_, index) => ({ id: `c${index}`, sourceId: `s${index}` }) as Citation);
    const sources: DocumentRef[] = Array.from({ length: 501 }, (_, index) => ({ id: `s${index}`, name: `Source ${index}` }));
    const el = await fixture<LyraRagAnswer>(html`<lr-rag-answer answer="x" .citations=${citations} .sources=${sources}></lr-rag-answer>`);
    expect(el.shadowRoot!.querySelectorAll('lr-citation-badge').length).to.equal(500);
    expect(el.shadowRoot!.querySelectorAll('lr-source-card').length).to.equal(500);
    const notices = [...el.shadowRoot!.querySelectorAll('[part="limit"]')].map((node) => node.textContent);
    expect(notices).to.deep.equal(['Only the first 500 citations are shown.', 'Only the first 500 sources are shown.']);
    for (const note of el.shadowRoot!.querySelectorAll('[part="limit"]')) expectLimitNoteStyle(note);
    el.strings = { ragAnswerSourcesLimit: 'Erste {count} Quellen.' };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="limit"]')[1]?.textContent).to.equal('Erste 500 Quellen.');
  });

  it('forwards strings overrides to its composed children', async () => {
    const citations = [{ id: 'c1', sourceId: 's1' }] as Citation[];
    const el = await fixture<LyraRagAnswer>(html`<lr-rag-answer answer="x" .citations=${citations} .sources=${[{ id: 's1', name: 'S' }]}></lr-rag-answer>`);
    el.strings = { citation: 'Quelle {index}' };
    await el.updateComplete;
    const badge = el.shadowRoot!.querySelector('lr-citation-badge') as HTMLElement & { updateComplete: Promise<boolean> };
    await badge.updateComplete;
    expect(badge.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Quelle 1');
    const list = el.shadowRoot!.querySelector('lr-source-list') as HTMLElement & { strings: Record<string, unknown> };
    expect(list.strings['citation']).to.equal('Quelle {index}');
  });

  it('renders no summary for an assessment the collection boundary could not keep', async () => {
    const el = await fixture<LyraRagAnswer>(html`<lr-rag-answer answer="x"></lr-rag-answer>`);
    const groundings = () => el.shadowRoot!.querySelectorAll('[part="grounding"]').length;
    const counts = { supportedClaims: 3, unsupportedClaims: 0, coverage: 1 };
    class Assessment { supportedClaims = 3; unsupportedClaims = 0; coverage = 1; }
    const losses: [string, GroundingAssessment][] = [
      ['oversized warnings', { ...counts, warnings: Array.from({ length: 10_001 }, (_, index) => `Warning ${index}`) }],
      ['oversized claims', { ...counts, claims: Array.from({ length: 10_001 }, (_, index) => ({ id: `c${index}`, text: `Claim ${index}`, status: 'supported' as const, citationIds: [] })) }],
      ['class instance', new Assessment()],
    ];
    for (const [name, lost] of losses) {
      el.assessment = counts;
      await el.updateComplete;
      expect(groundings(), 'a plain assessment renders').to.equal(1);
      await captureDevWarnings(async () => { el.assessment = lost; await el.updateComplete; });
      expect(groundings(), name).to.equal(0);
    }
  });
});
