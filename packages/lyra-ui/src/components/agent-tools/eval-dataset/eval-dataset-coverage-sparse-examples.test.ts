import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-eval-dataset.js';
import type { EvalExample, LyraEvalDataset } from '../../lr-eval-dataset.js';
import type { LyraChip } from '../../overlays/chip/chip.class.js';
import type { LyraInput } from '../../forms/input/input.class.js';

function sparseExamples(): EvalExample[] {
  return [
    { id: 'add', input: 'Add two numbers', expectedOutput: 'Four', tags: ['math', 7, 'easy'] as unknown as string[] },
    { id: 'color', input: 'Name a color' },
    { id: 'cat', input: 'Translate cat', expectedOutput: 'Chat', tags: ['language'] },
  ];
}

const table = (el: LyraEvalDataset): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('lr-table')!;
const firstColumn = (el: LyraEvalDataset): string[] =>
  [...table(el).shadowRoot!.querySelectorAll('tbody tr[part="row"]')].map((row) =>
    (row.querySelector('td')?.textContent ?? '').trim());
const chips = (el: LyraEvalDataset): LyraChip[] => [...el.shadowRoot!.querySelectorAll<LyraChip>('lr-chip')];

describe('<lr-eval-dataset> examples without optional fields', () => {
  it('drops non-string tags and filters untagged examples out of an active tag filter', async () => {
    const el = await fixture<LyraEvalDataset>(html`<lr-eval-dataset .examples=${sparseExamples()}></lr-eval-dataset>`);
    expect(chips(el).map((chip) => chip.value).sort()).to.deep.equal(['easy', 'language', 'math']);
    chips(el).find((chip) => chip.value === 'math')!.click();
    await el.updateComplete;
    await (table(el) as HTMLElement & { updateComplete: Promise<boolean> }).updateComplete;
    expect(firstColumn(el)).to.deep.equal(['Add two numbers']);
  });

  it('searches and sorts examples that have no expected output', async () => {
    const el = await fixture<LyraEvalDataset>(html`<lr-eval-dataset searchable .examples=${sparseExamples()}></lr-eval-dataset>`);
    const search = el.shadowRoot!.querySelector<LyraInput>('[part="search-input"]')!;
    await search.updateComplete;
    await focusByKeyboard(search.shadowRoot!.querySelector<HTMLInputElement>('input')!);
    await sendKeys({ type: 'chat' });
    await el.updateComplete;
    await (table(el) as HTMLElement & { updateComplete: Promise<boolean> }).updateComplete;
    expect(firstColumn(el)).to.deep.equal(['Translate cat']);
    await sendKeys({ press: 'Control+a' });
    await sendKeys({ press: 'Backspace' });
    await el.updateComplete;
    const tableEl = table(el) as HTMLElement & { updateComplete: Promise<boolean> };
    await tableEl.updateComplete;
    expect(firstColumn(el)).to.have.length(3);
    tableEl.shadowRoot!.querySelectorAll<HTMLElement>('th[data-sortable]')[1]!.click();
    await tableEl.updateComplete;
    expect(firstColumn(el)).to.deep.equal(['Name a color', 'Translate cat', 'Add two numbers']);
  });
});
